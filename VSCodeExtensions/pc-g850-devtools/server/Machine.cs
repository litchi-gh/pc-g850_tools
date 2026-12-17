// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/server/Machine.cs (2026-12-01) and made over for
// the PC-G850 series (Z80, g850core.dll).
using System.Numerics;
using System.Runtime.InteropServices;

namespace G850DebugServer;

/// <summary>Stop reasons of <see cref="Machine.Run"/> (the values g850_debug_run returns).</summary>
internal enum StopReason { None = 0, Breakpoint = 2, Depth = 3, Read = 4 }

/// <summary>
/// One emulated PC-G850 (or PC-E200/E220, G802, G813, G815): the core, the keys still to be
/// typed (each held for a while, as a person would), and the screen read as text.
/// エミュレータ1台分。コア、打ち込み待ちのキー（押している時間つき）、画面の文字の読み取り。
/// </summary>
internal sealed class Machine : IDisposable
{
    /// <summary>Register ids of g850_reg.</summary>
    internal static readonly Dictionary<string, int> RegisterIds = new(StringComparer.OrdinalIgnoreCase)
    {
        ["A"] = 0, ["F"] = 1, ["BC"] = 2, ["DE"] = 3, ["HL"] = 4, ["IX"] = 5, ["IY"] = 6, ["SP"] = 7, ["PC"] = 8,
        ["AF'"] = 9, ["BC'"] = 10, ["DE'"] = 11, ["HL'"] = 12, ["I"] = 13, ["R"] = 14
    };
    /// <summary>The registers that are only read (IFF1, IM, HALT, the ROM page).</summary>
    internal static readonly Dictionary<string, int> ReadOnlyIds = new(StringComparer.OrdinalIgnoreCase) { ["IFF1"] = 15, ["IM"] = 16, ["HALT"] = 17, ["PAGE"] = 18 };

    // The key numbers of g800 (GKEY_*), the order of the core: 1-80 the matrix, 81 ON/BREAK, 82 SHIFT.
    static readonly string[] Names =
    [
        "",
        "OFF", "Q", "W", "E", "R", "T", "Y", "U", "A", "S", "D", "F", "G", "H", "J", "K",
        "Z", "X", "C", "V", "B", "N", "M", ",", "BASIC", "TEXT", "CAPS", "KANA", "TAB", "SPACE",
        "DOWN", "UP", "LEFT", "RIGHT", "ANS", "0", ".", "=", "+", "ENTER", "L", ";",
        "CONST", "1", "2", "3", "-", "M+", "I", "O", "INS", "4", "5", "6", "*", "R-CM",
        "P", "BS", "PI", "7", "8", "9", "/", ")", "NPR", "DEG", "SQRT", "x²", "^",
        "(", "1/x", "MDF", "2ndF", "SIN", "COS", "LN", "LOG", "TAN", "FSE", "CLS", "ON/BRK", "SHIFT"
    ];
    internal static readonly Dictionary<string, int> KeyCodes = Names.Select((name, code) => (name, code))
        .Where(x => x.name != "").ToDictionary(x => x.name, x => x.code, StringComparer.OrdinalIgnoreCase);
    // Characters typed with SHIFT, and the key under them (as printed on the case).
    static readonly Dictionary<char, string> Shifted = new()
    {
        ['!'] = "Q", ['"'] = "W", ['#'] = "E", ['$'] = "R", ['%'] = "T", ['&'] = "Y", ['\''] = "U",
        ['<'] = "I", ['>'] = "O", ['@'] = "P", ['['] = "A", [']'] = "S", ['{'] = "D", ['}'] = "F",
        ['\\'] = "G", ['|'] = "H", ['~'] = "J", ['_'] = "K", [':'] = ";", ['?'] = ","
    };

    readonly Queue<(int Code, bool Down, int Cycles)> keys = new();
    int keyWait;
    readonly Dictionary<ulong, char> glyphs = [];
    readonly string[] symbolNames;

    internal IntPtr Handle { get; }
    internal byte[] Rom { get; }
    /// <summary>The family the core runs: 0 PC-G850, 1 PC-E200/E220/G802/G813, 2 PC-G815.</summary>
    internal int Kind { get; }
    internal string Family { get; }
    /// <summary>CPU cycles in one emulated second (8 MHz on the PC-G850 series, 4 MHz on the others).</summary>
    internal int CpuHz { get; }
    internal int Rows => Native.g850_lcd_height(Handle);
    /// <summary>The key that brings BASIC (RUN, PRO): on the PC-E220 it sits where the PC-G850 has TEXT.</summary>
    internal string BasicKey { get; }
    internal ulong Cycles => Native.g850_cycles(Handle);
    /// <summary>Keys still waiting to be pressed or released.</summary>
    internal bool Typing => keys.Count > 0 || keyWait > 0;
    // In cycles, as the emulator with a window holds its keys: the ROM looks at the keys by
    // instructions, so a 4 MHz machine needs them held as many cycles as an 8 MHz one, not as long.
    // 画面のあるエミュレータと同じサイクル数だけ押す（4 MHz の機種でも、時間でなくサイクルで同じにする）。
    const int KeyDownCycles = 270000, KeyUpCycles = 270000, ShiftCycles = 180000, ModeSettleCycles = 1800000, EnterSettleCycles = 900000;

    internal Machine(string romPath)
    {
        var rom = File.ReadAllBytes(romPath);
        if (rom.Length < 0x4000 || rom.Length > 64 * 0x4000 + 64 || rom.Length % 0x4000 is not (0 or 64))
            throw new InvalidDataException(Lang.L("ROM は 16KB の頁を並べたイメージ（先頭に 64 バイトが付いていてもよい）を指定してください。", "Give a ROM image of 16KB pages (64 bytes in front are allowed)."));
        Rom = rom;
        // The family by what the ROM says of itself, as the emulator decides it.
        int banks = rom.Length / 0x4000;
        (Kind, Family) = rom.AsSpan().IndexOf("PC-G815"u8) >= 0 ? (2, "G815") : rom.AsSpan().IndexOf("PC-G813"u8) >= 0 ? (1, "G813")
            : banks <= 16 ? (1, banks > 8 ? "G802" : "E200/E220") : (0, banks >= 22 ? "G850V/VS" : "G850/G850S");
        BasicKey = rom.AsSpan().IndexOf("<CAL>"u8) >= 0 ? "TEXT" : "BASIC";
        Handle = Native.g850_create(rom, rom.Length, Kind);
        if (Handle == IntPtr.Zero) throw new InvalidOperationException(Lang.L("エミュレータを作れません（ROM の形が違います）。", "Cannot create the emulator (the ROM is not in the right form)."));
        CpuHz = (int)Native.g850_clock(Handle);
        symbolNames = [.. Enumerable.Range(0, Native.g850_symbol_count()).Select(i => Marshal.PtrToStringAnsi(Native.g850_symbol_name(i)) ?? "")];
        int fontAt = FindFont(rom);
        if (fontAt >= 0)
        {
            for (int code = 0x20; code < 0xe0; code++)
            {
                char? c = code switch { >= 0x20 and <= 0x7e => (char)code, >= 0xa1 and <= 0xdf => (char)(0xff61 + code - 0xa1), _ => null };
                if (c is null) continue;
                ulong pattern = 0;
                for (int x = 0; x < 5; x++) pattern |= (ulong)rom[fontAt + (code - 0x20) * 5 + x] << (x * 8);
                glyphs.TryAdd(pattern, c.Value);
            }
        }
    }

    public void Dispose() => Native.g850_destroy(Handle);

    // The ROM's 5x7 font (five column bytes a code from 20h) is found by the shapes of 0-3.
    static int FindFont(byte[] rom)
    {
        byte[] digits = [0x3e, 0x51, 0x49, 0x45, 0x3e, 0x00, 0x42, 0x7f, 0x40, 0x00, 0x42, 0x61, 0x51, 0x49, 0x46, 0x41, 0x49, 0x4d, 0x4b, 0x31];
        int at = rom.AsSpan().IndexOf(digits);
        if (at < 0) at = rom.AsSpan().IndexOf(digits.AsSpan(0, 5));
        int fontAt = at - 16 * 5;
        return at < 0 || fontAt < 0 || fontAt + (0xe0 - 0x20) * 5 > rom.Length ? -1 : fontAt;
    }

    /// <summary>
    /// Runs up to <paramref name="cycles"/> CPU cycles, pressing and releasing the queued keys on
    /// time. Breakpoints stop it (not on the first instruction when <paramref name="resume"/>), and
    /// so does a return below <paramref name="depth"/> frames.
    /// </summary>
    internal (StopReason Reason, int Ran) Run(int cycles, bool resume, int depth = -1)
    {
        ulong start = Cycles;
        bool first = true;
        while (true)
        {
            int ran = (int)(Cycles - start);
            int left = cycles - ran;
            if (left <= 0) return (StopReason.None, ran);
            if (keyWait <= 0 && keys.TryDequeue(out var key))
            {
                Native.g850_key(Handle, key.Code, key.Down ? 1 : 0);
                keyWait = key.Cycles;
            }
            int slice = keyWait > 0 ? Math.Min(left, keyWait) : left;
            ulong before = Cycles;
            int result = Native.g850_debug_run(Handle, slice, first && resume ? 1 : 0, depth);
            first = false;
            keyWait = Math.Max(0, keyWait - (int)(Cycles - before));
            if (result > 0) return ((StopReason)result, (int)(Cycles - start));
        }
    }

    /// <summary>Runs one instruction.</summary>
    internal void Step() => Native.g850_debug_step(Handle);

    static int Code(string name) => KeyCodes.TryGetValue(name, out int code) ? code
        : name.ToUpperInvariant() switch { "BREAK" or "BRK" or "ON" => KeyCodes["ON/BRK"], "RETURN" => KeyCodes["ENTER"], _ => throw new ArgumentException(Lang.L($"キー {name} はありません。", $"There is no key {name}.")) };

    /// <summary>Presses (or releases) one key now.</summary>
    internal void Key(string name, bool down) => Native.g850_key(Handle, Code(name), down ? 1 : 0);

    /// <summary>Queues one press and release of a key.</summary>
    internal void Tap(string name)
    {
        int code = Code(name);
        keys.Enqueue((code, true, KeyDownCycles));
        keys.Enqueue((code, false, code == KeyCodes["BASIC"] || code == KeyCodes["TEXT"] ? ModeSettleCycles : KeyUpCycles));
        // After ENTER the ROM files the line; a key pressed meanwhile is missed on the 4 MHz machines.
        if (code == KeyCodes["ENTER"]) keys.Enqueue((code, false, EnterSettleCycles));
    }

    /// <summary>Queues text as key presses (a newline is ENTER; letters as capitals). Returns the characters that have no key.</summary>
    internal string Type(string text)
    {
        var skipped = new System.Text.StringBuilder();
        foreach (char raw in text.Replace("\r\n", "\n"))
        {
            if (raw == '\n') { Tap("ENTER"); continue; }
            // The PC-E200 and E220 have = over L (SHIFT+L; the PC-G850's = place is Exp there); only the
            // E220 has y^x where the PC-G850 has its square root. The G802 is as the G850 (as the emulator's Core.EqualsOnL / PowerOnSqrt).
            if (raw == '=' && Family == "E200/E220")
            {
                keys.Enqueue((KeyCodes["SHIFT"], true, ShiftCycles)); Tap("L"); keys.Enqueue((KeyCodes["SHIFT"], false, ShiftCycles));
                continue;
            }
            if (raw == '^' && BasicKey == "TEXT") { Tap("SQRT"); continue; }
            string name = raw == ' ' ? "SPACE" : char.ToUpperInvariant(raw).ToString();
            if (KeyCodes.ContainsKey(name) && name.Length == 1 || name == "SPACE") { Tap(name); continue; }
            if (Shifted.TryGetValue(raw, out var under))
            {
                keys.Enqueue((KeyCodes["SHIFT"], true, ShiftCycles));
                Tap(under);
                keys.Enqueue((KeyCodes["SHIFT"], false, ShiftCycles));
                continue;
            }
            skipped.Append(raw);
        }
        return skipped.ToString();
    }

    /// <summary>Drops the keys still to be typed and lets go of every key.</summary>
    internal void ReleaseKeys()
    {
        keys.Clear(); keyWait = 0;
        Native.g850_release_keys(Handle);
    }

    /// <summary>The 144 x 48 dots (the rows below <see cref="Rows"/> are dark).</summary>
    internal byte[] Pixels()
    {
        var pixels = new byte[144 * 48];
        Native.g850_pixels(Handle, pixels);
        return pixels;
    }

    /// <summary>
    /// How dark each of the 144 x 48 dots is, 0-255, for the time since the call before: the share of
    /// time it was lit ("smooth"), or of the LCD's scans of its row it was lit at ("real").
    /// </summary>
    internal byte[] Shades(bool scan)
    {
        var shades = new byte[144 * 48];
        if (scan) Native.g850_pixels_scan(Handle, shades); else Native.g850_pixels_duty(Handle, shades);
        return shades;
    }

    internal uint SymbolBits() => Native.g850_symbols(Handle);
    /// <summary>The names of the symbols lit.</summary>
    internal List<string> Symbols()
    {
        uint s = SymbolBits();
        return [.. symbolNames.Where((_, i) => (s >> i & 1) != 0)];
    }

    /// <summary>The 24 characters a line on the LCD (6 lines, 4 on the char-cell glasses), matched against the ROM's font (□ where none matches).</summary>
    internal string ScreenText(byte[]? pixels = null)
    {
        pixels ??= Pixels();
        if (glyphs.Count == 0) return "";
        int rows = Rows / 8;
        var lines = new string[rows];
        for (int row = 0; row < rows; row++)
        {
            var text = new char[24];
            for (int col = 0; col < 24; col++)
            {
                ulong pattern = 0;
                for (int x = 0; x < 5; x++)
                {
                    byte bits = 0;
                    for (int y = 0; y < 8; y++) if (pixels[(row * 8 + y) * 144 + col * 6 + x] != 0) bits |= (byte)(1 << y);
                    pattern |= (ulong)bits << (x * 8);
                }
                ulong inverse = ~pattern & ((1UL << 40) - 1);
                if (pattern == 0 || inverse == 0) { text[col] = ' '; continue; }
                if (glyphs.TryGetValue(pattern, out char c) || glyphs.TryGetValue(inverse, out c)) { text[col] = c; continue; }
                int best = 3; c = '□';
                foreach (var (glyph, ch) in glyphs)
                {
                    int d = Math.Min(BitOperations.PopCount(pattern ^ glyph), BitOperations.PopCount(inverse ^ glyph));
                    if (d < best) { best = d; c = ch; }
                }
                text[col] = c;
            }
            lines[row] = new string(text).TrimEnd();
        }
        return string.Join("\n", lines).TrimEnd('\n');
    }

    static int Id(string name) => RegisterIds.TryGetValue(name, out int id) ? id : ReadOnlyIds.TryGetValue(name, out id) ? id
        : throw new ArgumentException(Lang.L($"レジスタ {name} はありません。", $"There is no register {name}."));
    internal uint Register(string name) => Native.g850_reg(Handle, Id(name));
    internal void SetRegister(string name, uint value)
    {
        if (!RegisterIds.TryGetValue(name, out int id)) throw new ArgumentException(Lang.L($"レジスタ {name} は書き換えられません。", $"The register {name} cannot be set."));
        Native.g850_set_reg(Handle, id, value);
    }

    internal byte[] Read(int address, int length)
    {
        address &= 0xffff;
        length = Math.Clamp(length, 0, 0x10000 - address);
        var data = new byte[length];
        if (length > 0 && Native.g850_dump(Handle, address, data, length) == 0) throw new InvalidOperationException(Lang.L("メモリを読めません。", "Cannot read the memory."));
        return data;
    }

    /// <summary>Writes RAM (0000h-7FFFh); false when the range goes past it.</summary>
    internal bool Write(int address, byte[] data) => data.Length == 0 || address >= 0 && address + data.Length <= 0x8000 && Native.g850_write(Handle, address, data, data.Length) != 0;

    /// <summary>Call frames, oldest first: (call site, target, SP after the push, interrupt).</summary>
    internal List<(uint Site, uint Target, uint Sp, bool Interrupt)> Frames()
    {
        int n = Native.g850_debug_frames(Handle, null, 0);
        var raw = new uint[n * 4];
        n = Math.Min(n, Native.g850_debug_frames(Handle, raw, n));
        var list = new List<(uint, uint, uint, bool)>(n);
        for (int i = 0; i < n; i++) list.Add((raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2], raw[i * 4 + 3] != 0));
        return list;
    }

    /// <summary>The whole machine, RAM included.</summary>
    internal byte[] SaveState()
    {
        var data = new byte[Native.g850_state_size(Handle)];
        if (Native.g850_save(Handle, data, data.Length) == 0) throw new InvalidOperationException(Lang.L("今は状態を保存できません。", "The state cannot be saved now."));
        return data;
    }

    internal void LoadState(byte[] data)
    {
        if (Native.g850_load(Handle, data, data.Length) == 0) throw new InvalidOperationException(Lang.L("この状態は読み込めません（別の ROM のものなど）。", "This state cannot be loaded (it is of another ROM, for example)."));
        ReleaseKeys();
        Native.g850_debug_clear_frames(Handle);
    }

    /// <summary>Clears the RAM (all zero), so that the ROM asks "MEMORY CLEAR O.K.?" when it starts.</summary>
    internal void ClearRam() => Native.g850_memory(Handle, new byte[0x8000], 0x8000, 1);

    /// <summary>The machine-code area from 0100h, to the address the pointer at 7FFEh gives (null when RAM is not set up).</summary>
    internal (int Start, int Size)? MachineCodeArea()
    {
        var b = Read(0x7ffe, 2);
        int end = b[0] | b[1] << 8;
        return end < 0x100 || end >= 0x7700 ? null : (0x100, end - 0x100);
    }

    /// <summary>Mode lamps: BUSY (a program running), RUN, PRO.</summary>
    internal (bool Busy, bool Run, bool Pro) Mode()
    {
        uint s = SymbolBits();
        return ((s & 1u << 15) != 0, (s & 1) != 0, (s & 2) != 0);
    }
}
