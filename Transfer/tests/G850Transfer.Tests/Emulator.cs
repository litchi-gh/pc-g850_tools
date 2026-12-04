// Copied from pc-g850_tools/VSCodeExtensions/pc-g850-devtools/server/Native.cs and Machine.cs (2026-12-03): the key
// typing and the reading of the screen, with the SIO functions of the core added. The debugger parts are left out.
using System.Numerics;
using System.Reflection;
using System.Runtime.InteropServices;
using G850Transfer;

namespace G850Transfer.Tests;

/// <summary>
/// The PC-G850 emulator core (g850core.dll of the PC-G850 emulator, GPL-2.0-or-later). It is not part of this program:
/// it is loaded at run time from the emulator's folder, as g850dbg does.
/// </summary>
internal static class Native
{
    const string Dll = "g850core";
    static IntPtr library;

    internal static void Load(string path)
    {
        if (library != IntPtr.Zero) return;   // once: the resolver can be set only once
        library = NativeLibrary.Load(path);
        NativeLibrary.SetDllImportResolver(Assembly.GetExecutingAssembly(), (name, _, _) => name == Dll ? library : IntPtr.Zero);
    }

    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern IntPtr g850_create(byte[] rom, int size, int kind);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_destroy(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_reset(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_run(IntPtr m, int cycles);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern uint g850_clock(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern ulong g850_cycles(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_key(IntPtr m, int code, int down);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_release_keys(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_lcd_height(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern void g850_pixels(IntPtr m, [Out] byte[] pixels);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern uint g850_symbols(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_dump(IntPtr m, int address, [Out] byte[] data, int length);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_write(IntPtr m, int address, byte[] data, int length);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_memory(IntPtr m, byte[] data, int size, int write);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_sio_connect(IntPtr m, int on);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_sio_send(IntPtr m, byte[] data, int length);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_sio_receive(IntPtr m, [Out] byte[] data, int max);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_sio_pending(IntPtr m);
    [DllImport(Dll, CallingConvention = CallingConvention.Cdecl)] internal static extern int g850_sio_errors(IntPtr m);
}

/// <summary>One emulated pocket computer: the core, the keys still to be typed, and the screen read as text.</summary>
internal sealed class Machine : IDisposable
{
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
    static readonly Dictionary<string, int> KeyCodes = Names.Select((name, code) => (name, code))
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

    internal IntPtr Handle { get; }
    /// <summary>The family the core runs: 0 PC-G850, 1 PC-E200/E220/G802/G813, 2 PC-G815.</summary>
    internal int Kind { get; }
    internal string Family { get; }
    internal int CpuHz { get; }
    internal int Rows => Native.g850_lcd_height(Handle);
    /// <summary>The key that brings BASIC (RUN, PRO): on the PC-E220 it sits where the PC-G850 has TEXT.</summary>
    internal string BasicKey { get; }
    internal ulong Cycles => Native.g850_cycles(Handle);
    internal bool Typing => keys.Count > 0 || keyWait > 0;
    const int KeyDownCycles = 270000, KeyUpCycles = 270000, ShiftCycles = 180000, ModeSettleCycles = 1800000, EnterSettleCycles = 900000;

    internal Machine(string romPath)
    {
        var rom = File.ReadAllBytes(romPath);
        int banks = rom.Length / 0x4000;
        (Kind, Family) = rom.AsSpan().IndexOf("PC-G815"u8) >= 0 ? (2, "G815") : rom.AsSpan().IndexOf("PC-G813"u8) >= 0 ? (1, "G813")
            : banks <= 16 ? (1, banks > 8 ? "G802" : "E200/E220") : (0, banks >= 22 ? "G850V/VS" : "G850/G850S");
        BasicKey = rom.AsSpan().IndexOf("<CAL>"u8) >= 0 ? "TEXT" : "BASIC";
        Handle = Native.g850_create(rom, rom.Length, Kind);
        if (Handle == IntPtr.Zero) throw new InvalidOperationException("cannot create the emulator for " + romPath);
        CpuHz = (int)Native.g850_clock(Handle);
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

    /// <summary>Runs <paramref name="cycles"/> CPU cycles, pressing and releasing the queued keys on time.</summary>
    internal void Run(int cycles)
    {
        ulong start = Cycles;
        while (true)
        {
            int left = cycles - (int)(Cycles - start);
            if (left <= 0) return;
            if (keyWait <= 0 && keys.TryDequeue(out var key))
            {
                Native.g850_key(Handle, key.Code, key.Down ? 1 : 0);
                keyWait = key.Cycles;
            }
            int slice = Math.Min(left, keyWait > 0 ? keyWait : 100000);
            ulong before = Cycles;
            Native.g850_run(Handle, slice);
            keyWait = Math.Max(0, keyWait - (int)(Cycles - before));
        }
    }

    static int Code(string name) => KeyCodes.TryGetValue(name, out int code) ? code
        : name.ToUpperInvariant() switch { "BREAK" or "BRK" or "ON" => KeyCodes["ON/BRK"], "RETURN" => KeyCodes["ENTER"], _ => throw new ArgumentException($"no key {name}") };

    /// <summary>Queues one press and release of a key; "SHIFT+X" holds SHIFT with it.</summary>
    internal void Tap(string name)
    {
        if (name.StartsWith("SHIFT+", StringComparison.OrdinalIgnoreCase))
        {
            keys.Enqueue((KeyCodes["SHIFT"], true, ShiftCycles)); Tap(name[6..]); keys.Enqueue((KeyCodes["SHIFT"], false, ShiftCycles));
            return;
        }
        int code = Code(name);
        keys.Enqueue((code, true, KeyDownCycles));
        keys.Enqueue((code, false, code == KeyCodes["BASIC"] || code == KeyCodes["TEXT"] ? ModeSettleCycles : KeyUpCycles));
        // After ENTER the ROM files the line; a key pressed meanwhile is missed on the 4 MHz machines.
        if (code == KeyCodes["ENTER"]) keys.Enqueue((code, false, EnterSettleCycles));
    }

    /// <summary>Queues text as key presses (a newline is ENTER; letters as capitals).</summary>
    internal void Type(string text)
    {
        foreach (char raw in text.Replace("\r\n", "\n"))
        {
            if (raw == '\n') { Tap("ENTER"); continue; }
            // The PC-E200 and E220 have = over L (SHIFT+L); only the E220 has y^x where the PC-G850 has its square root.
            if (raw == '=' && Family == "E200/E220") { Tap("SHIFT+L"); continue; }
            if (raw == '^' && BasicKey == "TEXT") { Tap("SQRT"); continue; }
            string name = raw == ' ' ? "SPACE" : char.ToUpperInvariant(raw).ToString();
            if (KeyCodes.ContainsKey(name) && name.Length == 1 || name == "SPACE") { Tap(name); continue; }
            if (Shifted.TryGetValue(raw, out var under)) { Tap("SHIFT+" + under); continue; }
            throw new ArgumentException($"no key for {raw}");
        }
    }

    /// <summary>Runs until the queued keys are typed, then a little more.</summary>
    internal void Settle(double seconds = 0.5)
    {
        int guard = 0;
        while (Typing && guard++ < 100000) Run(CpuHz / 100);
        Run((int)(CpuHz * seconds));
    }

    /// <summary>The 24 characters a line on the LCD, matched against the ROM's font (□ where none matches).</summary>
    internal string ScreenText()
    {
        var pixels = new byte[144 * 48];
        Native.g850_pixels(Handle, pixels);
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

    internal byte[] Read(int address, int length)
    {
        var data = new byte[length];
        if (length > 0 && Native.g850_dump(Handle, address, data, length) == 0) throw new InvalidOperationException("cannot read the memory");
        return data;
    }

    internal void Write(int address, byte[] data)
    {
        if (Native.g850_write(Handle, address, data, data.Length) == 0) throw new InvalidOperationException("cannot write the memory");
    }

    /// <summary>Clears the RAM (all zero), so that the ROM asks "MEMORY CLEAR O.K.?" when it starts.</summary>
    internal void ClearRam() => Native.g850_memory(Handle, new byte[0x8000], 0x8000, 1);

    /// <summary>Mode lamps: BUSY (a program running), RUN, PRO.</summary>
    internal (bool Busy, bool Run, bool Pro) Mode()
    {
        uint s = Native.g850_symbols(Handle);
        return ((s & 1u << 15) != 0, (s & 1) != 0, (s & 2) != 0);
    }

    // From a cold start (RAM cleared) to BASIC's RUN mode prompt, as g850dbg's boot does: the ROM asks
    // "MEMORY CLEAR O.K.?" (answered Y), then the BASIC key brings RUN.
    internal void Boot()
    {
        keys.Clear(); keyWait = 0;
        Native.g850_release_keys(Handle);
        ClearRam();
        Native.g850_reset(Handle);
        Run(CpuHz * 2);
        for (int attempt = 0; attempt < 10; attempt++)
        {
            var (busy, run, _) = Mode();
            string text = ScreenText();
            if (run && !busy && text.Contains('>')) return;
            if (text.Contains("MEMORY CLEAR", StringComparison.Ordinal)) Type("Y");
            else if (run && !busy) Tap("CLS");
            else Tap(BasicKey);
            Settle(1);
        }
        throw new InvalidOperationException("BASIC's RUN mode was not reached: " + ScreenText());
    }
}

/// <summary>
/// The emulator's 11-pin SIO as a link: what is written goes into the core's queue (the core puts it on RXD when the
/// ROM waits for a byte), and what the ROM sends on TXD is handed out by <see cref="Pump"/>.
/// </summary>
internal sealed class EmulatorLink : ISioLink
{
    readonly Machine machine;
    internal EmulatorLink(Machine machine)
    {
        this.machine = machine;
        if (Native.g850_sio_connect(machine.Handle, 1) == 0) throw new NotSupportedException("this g850core.dll has no SIO for " + machine.Family);
    }
    public string Name => "emulator";
    public bool Paced => false;
    public event Action<byte[]>? Received;
    public Task WriteAsync(byte[] data, CancellationToken cancel)
    {
        if (Native.g850_sio_send(machine.Handle, data, data.Length) != data.Length) throw new IOException("the core's queue is full");
        return Task.CompletedTask;
    }
    internal int Pending => Native.g850_sio_pending(machine.Handle);
    internal int Errors => Native.g850_sio_errors(machine.Handle);
    /// <summary>Hands out the bytes the ROM sent since the last call.</summary>
    internal void Pump()
    {
        var buffer = new byte[4096];
        int n;
        while ((n = Native.g850_sio_receive(machine.Handle, buffer, buffer.Length)) > 0) Received?.Invoke(buffer[..n]);
    }
    public void Dispose() => Native.g850_sio_connect(machine.Handle, 0);
}
