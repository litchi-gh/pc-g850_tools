using System.Text;
using G850Transfer;

namespace G850Transfer.Tests;

/// <summary>
/// The transfers run against the PC-G850 emulator's core (g850core.dll) on the real ROMs: the machine is worked by its
/// keys as the window's steps say, and the bytes go through the same Sender, HexReceiver and TextCollector as on a COM
/// port. Skipped when the core or the ROMs are not found (they are not in this repository).
///   G850_CORE     the g850core.dll to use (otherwise Emulator/app/g850core.dll beside pc-g850_tools)
///   G850_ROM_DIR  the folder of the ROMs (otherwise Emulator/app/rom)
///   G850_E220_ROM the PC-E220 ROM (otherwise PC-E220.ROM in the ROM folder)
/// </summary>
internal static class EndToEnd
{
    internal static string? FindUp(string relative)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            string path = Path.Combine(dir.FullName, relative);
            if (File.Exists(path) || Directory.Exists(path)) return path;
        }
        return null;
    }

    /// <summary>
    /// A machine run here: its ROM files, the key that opens TEXT in the emulator, and the settings its ROM starts with.
    /// The window's choice (PC-G850 series or the others) is found from the name as the window finds it.
    /// </summary>
    sealed record TestMachine(string Name, string[] RomFiles, string TextKey, SioSettings StartsWith, string? RomVariable = null)
    {
        public PocketModel Choice => PocketModel.Find(Name) ?? throw new InvalidOperationException("no choice for " + Name);
    }

    static readonly SioSettings Clear8 = new(1200, 8, 1, Parity.None, LineEnd.CRLF);
    static readonly TestMachine[] Machines =
    [
        new("PC-G850V", ["PC-G850V.ROM", "PC-G850VS.ROM"], "TEXT", Clear8),
        new("PC-G850", ["PC-G850.ROM", "PC-G850S.ROM"], "TEXT", Clear8),
        new("PC-E220", ["PC-E220.ROM"], "SHIFT+BASIC", Clear8, "G850_E220_ROM"),   // SHIFT + CAL (the G850's BASIC place)
        new("PC-E200", ["PC-E200.ROM"], "TEXT", new(1200, 7, 1, Parity.None, LineEnd.CR)),
        new("PC-G815", ["PC-G815.ROM"], "TEXT", Clear8),
        new("PC-G813", ["PC-G813.ROM"], "TEXT", Clear8),
        new("PC-G802", ["PC-G802.ROM"], "TEXT", Clear8),
    ];

    internal static int Run(string asmPath, byte[] code, Action<bool, string> check)
    {
        string? core = Environment.GetEnvironmentVariable("G850_CORE") is { Length: > 0 } c ? c : FindUp(Path.Combine("Emulator", "app", "g850core.dll"));
        string? romDir = Environment.GetEnvironmentVariable("G850_ROM_DIR") is { Length: > 0 } d ? d : FindUp(Path.Combine("Emulator", "app", "rom"));
        if (core is null || !File.Exists(core) || romDir is null) { Console.WriteLine("Emulator tests skipped: g850core.dll or the ROM folder was not found (G850_CORE, G850_ROM_DIR)"); return 0; }
        Native.Load(core);
        var rows = new List<string>();
        int ran = 0;
        foreach (var model in Machines)
        {
            string? rom = model.RomFiles.Select(f => Path.Combine(romDir, f)).FirstOrDefault(File.Exists);
            if (model.RomVariable is not null && Environment.GetEnvironmentVariable(model.RomVariable) is { Length: > 0 } e && File.Exists(e)) rom = e;
            if (rom is null) { rows.Add($"| {model.Name} | ROM なし（飛ばした） | | | | | | |"); continue; }
            try
            {
                rows.Add(OneModel(model, rom, asmPath, code, check));
                ran++;
            }
            catch (NotSupportedException x) { rows.Add($"| {model.Name} | {x.Message}（飛ばした） | | | | | | |"); }
        }
        Console.WriteLine("| 機種 | 画面の選択 | R（.asm） | G | CALL | W | BASIC を送る | BASIC を受ける | ソース（アセンブラ・C） |");
        foreach (var row in rows) Console.WriteLine(row);
        return ran;
    }

    static string OneModel(TestMachine machine, string rom, string asmPath, byte[] code, Action<bool, string> check)
    {
        using var m = new Machine(rom);
        int hz = m.CpuHz;
        var model = machine.Choice;   // what the window sends and tells, as for the user's choice
        string name = $"{machine.Name} ({Path.GetFileName(rom)}, {model.ShortName})";
        string textKey = machine.TextKey;
        m.Boot();

        // The settings right after the memory clear: the window's first values, but 7 bits and CR on the PC-E200. The
        // machine code goes first with them as they are (the PC set the same).
        var work = m.Read(0x78ed, 3);
        var starts = machine.StartsWith;
        check(work[0] == starts.SpeedByte && work[1] == starts.FormByte && work[2] == starts.EndOfFile,
            $"{name}: the ROM's settings {work[0]:X2} {work[1]:X2} {work[2]:X2} are not those expected");
        check(machine.Name == "PC-E200" || starts == model.Defaults, $"{name}: the window's first values differ from the ROM's");
        var settings = starts;

        using var link = new EmulatorLink(m);
        var hex = new HexReceiver();
        var text = new TextCollector(settings.EndOfFile);
        HexTransfer? got = null;
        hex.Completed += t => got = t;
        bool hexMode = true;
        link.Received += b => { if (hexMode) hex.Feed(Encoding.Latin1.GetString(b)); else text.Feed(b); };
        bool Until(Func<bool> condition, double seconds)
        {
            ulong limit = m.Cycles + (ulong)(seconds * hz);
            while (m.Cycles < limit) { m.Run(hz / 50); link.Pump(); if (condition()) return true; }
            return false;
        }
        string Screen() => m.ScreenText().Replace("\n", " / ");

        // Machine code: MON, USER, R and the Intel HEX of the assembled source, as the steps say.
        var image = MachineImage.FromAsm(asmPath, []);
        m.Type("MON\n"); m.Settle();
        m.Type(image.UserCommand + "\n"); m.Settle();
        check(m.ScreenText().Contains($"FREE:0100-{image.UserEnd:X4}"), $"{name}: USER: {Screen()}");
        m.Type("R\n"); m.Settle(0.3);
        // The PC-G850 series ends R only at the end-of-file code; the others end at the end record and must not get it.
        Sender.SendAsync(link, Encoding.Latin1.GetBytes(image.MonitorHex(settings.LineEndString)), model.MonitorReadTail(settings), settings, null, CancellationToken.None).Wait();
        check(Until(() => m.ScreenText().Contains(image.InfoText), 60), $"{name}: R did not show {image.InfoText} ({link.Pending} bytes not taken, {link.Errors} errors, 0100h: {Convert.ToHexString(m.Read(0x100, 10))}, typing {m.Typing}): {Screen()}");
        check(m.Read(0x100, code.Length).SequenceEqual(code), $"{name}: R put other bytes");
        check(link.Pending == 0, $"{name}: {link.Pending} bytes left unread after R");

        // G (the address of END) in the monitor.
        m.Write(0x180, [0]);
        m.Type(image.RunCommand + "\n");
        check(Until(() => m.Read(0x180, 1)[0] == 0x22, 10), $"{name}: {image.RunCommand} did not run: {Screen()}");

        // W back to the PC.
        m.Settle();
        m.Type($"W{image.Low:X},{image.High:X}\n");
        check(Until(() => got is not null, 60), $"{name}: W sent nothing: {Screen()}");
        check(got!.TryImage(out int at, out var back, out var problem) && at == image.Low && back.SequenceEqual(code), $"{name}: W: {problem}");

        // CALL from BASIC.
        m.Write(0x180, [0]);
        m.Tap(m.BasicKey); m.Settle(1);
        m.Type(image.CallCommand + "\n");
        check(Until(() => m.Read(0x180, 1)[0] == 0x22, 10), $"{name}: {image.CallCommand} did not run: {Screen()}");
        m.Settle();

        // BASIC to TEXT's Sio Load, then Basic ← text and RUN. The katakana need 8 data bits: as the steps tell, the
        // PC-E200's Format is set to 8 bits and CR LF (written to its work byte, as the Format screen would) and the PC
        // to the window's first values.
        if (settings != model.Defaults)
        {
            m.Write(0x78ee, [model.Defaults.FormByte]);
            settings = model.Defaults;
        }
        // The program POKEs into the machine-code area (0100h-): the BASIC program itself starts right after it.
        const string program = "10 REM TRANSFER ﾃｽﾄ\r\n20 POKE &H100,77\r\n\r\n30 A$=\"ｱｲｳ\"\r\n40 POKE &H101,ASC(A$)\r\n";
        hexMode = false;
        m.Tap(textKey); m.Settle(1);
        m.Type("S"); m.Settle(0.3); m.Type("L");
        check(Until(() => !m.Typing && m.ScreenText().Contains("RECEIVING"), 3), $"{name}: Load: {Screen()}");
        var basic = BasicText.ToMachine(program, settings.LineEndBytes);
        Sender.SendAsync(link, basic.Bytes, [settings.EndOfFile], settings, null, CancellationToken.None).Wait();
        // "<< SIO >>" stays at the top while receiving: the end is when RECEIVING goes and the Sio menu comes back.
        check(Until(() => link.Pending == 0 && !m.ScreenText().Contains("RECEIVING") && m.ScreenText().Contains("Load"), 60), $"{name}: Load did not end: {Screen()}");
        // What TEXT holds now, sent straight back with Save: the bytes sent, unchanged.
        m.Settle(1);
        m.Type("S");
        check(Until(() => text.Ended, 60), $"{name}: Save after Load sent no end-of-file code: {Screen()}");
        check(text.Data.SequenceEqual(basic.Bytes), $"{name}: TEXT holds {Convert.ToHexString(text.Data)}");
        text.Clear();
        m.Settle(1);
        // BREAK back to the TEXT menu (once more if the ROM is still busy), Basic ← text, then RUN.
        for (int i = 0; i < 3 && !m.ScreenText().Contains("TEXT EDITOR"); i++) { m.Tap("ON"); m.Settle(0.5); }
        m.Type("B"); m.Settle(0.3); m.Type("B"); m.Settle(2);
        m.Tap(m.BasicKey); m.Settle(1);
        m.Write(0x100, [0, 0]);
        m.Type("RUN\n");
        check(Until(() => m.Read(0x100, 1)[0] == 77 && m.Read(0x101, 1)[0] != 0, 10), $"{name}: the program sent did not run: {Screen()}");
        check(m.Read(0x101, 1)[0] == 0xb1, $"{name}: the katakana came as {m.Read(0x101, 1)[0]:X2}");
        m.Settle();

        // And back: Text ← basic, then Sio Save.
        m.Tap(textKey); m.Settle(1);
        for (int i = 0; i < 3 && !m.ScreenText().Contains("TEXT EDITOR"); i++) { m.Tap("ON"); m.Settle(0.5); }
        m.Type("B"); m.Settle(0.3); m.Type("T"); m.Settle(2);
        if (m.ScreenText().Contains("DELETE")) { m.Type("Y"); m.Settle(2); }
        m.Type("S"); m.Settle(0.3); m.Type("S");
        check(Until(() => text.Ended, 60), $"{name}: Save sent no end-of-file code: {Screen()}");
        var (received, unknown) = BasicText.FromMachine(text.Data, settings.EndOfFile);
        static string Squeeze(string s) => string.Join("\n", s.Replace("\r\n", "\n").Split('\n').Where(l => l.Trim().Length != 0).Select(l => l.Replace(" ", "")));
        check(unknown == 0 && Squeeze(received) == Squeeze(program), $"{name}: Save sent {received}");
        // Sources for the machine's own assembler and C (PC-G850 series: their keys were tried there): no line
        // numbers, so the Format's line number goes to no (792Fh bit 0, as the Format screen sets it), TEXT's Sio
        // Load, then 2ndF BASIC, A, A assembles and G runs it; 2ndF TEXT, G compiles and runs the C.
        if (model.Family == PocketFamily.G850)
        {
            m.Settle(1);
            for (int i = 0; i < 4 && !m.ScreenText().Contains("TEXT EDITOR"); i++) { m.Tap("ON"); m.Settle(0.5); }
            m.Write(SourceText.LineNumberSetting, [(byte)(m.Read(SourceText.LineNumberSetting, 1)[0] | 1)]);
            bool Load(SourceText.Result src)
            {
                for (int i = 0; i < 4 && !m.ScreenText().Contains("TEXT EDITOR"); i++) { m.Tap("ON"); m.Settle(0.5); }
                m.Type("S"); m.Settle(0.3); m.Type("L");
                if (!Until(() => !m.Typing && m.ScreenText().Contains("RECEIVING"), 3)) return false;
                Sender.SendAsync(link, src.Bytes, [settings.EndOfFile], settings, null, CancellationToken.None).Wait();
                return Until(() => link.Pending == 0 && !m.ScreenText().Contains("RECEIVING") && m.ScreenText().Contains("Load"), 60);
            }
            const string asm = "        ORG 100H\r\nSTART:  LD A,5AH\r\n        LD (0180H),A\r\n        RET\r\n        END\r\n";
            var asmSource = SourceText.ToMachine(asm, settings.LineEndBytes, false);
            check(!asmSource.Numbered && Load(asmSource), $"{name}: the assembler source did not go in: {Screen()}");
            m.Tap("ON"); m.Settle(0.5); m.Tap("ON"); m.Settle(0.5);
            m.Tap(m.BasicKey); m.Settle(1);
            m.Tap("2ndF"); m.Tap("BASIC"); m.Settle(1);
            if (m.ScreenText().Contains("Casl")) { m.Type("A"); m.Settle(1); }
            m.Type("A");
            check(Until(() => m.ScreenText().Contains("complete"), 20), $"{name}: the built-in assembler: {Screen()}");
            m.Write(0x180, [0]);
            m.Tap("CLS"); m.Settle(1);
            m.Type("G100\n");
            check(Until(() => m.Read(0x180, 1)[0] == 0x5a, 10), $"{name}: the assembled code did not run: {Screen()}");
            m.Tap(m.BasicKey); m.Settle(1);

            const string c = "main()\r\n{\r\n    int i;\r\n    for(i=1;i<=3;i++) printf(\"%d \",i*i);\r\n}\r\n";
            m.Tap(textKey); m.Settle(1);
            check(Load(SourceText.ToMachine(c, settings.LineEndBytes, true)), $"{name}: the C source did not go in: {Screen()}");
            m.Tap("ON"); m.Settle(0.5); m.Tap("ON"); m.Settle(0.5);
            m.Tap(m.BasicKey); m.Settle(1);
            m.Tap("2ndF"); m.Tap("TEXT"); m.Settle(1);
            m.Type("G");
            check(Until(() => m.ScreenText().Contains("*EXIT"), 20) && m.ScreenText().Contains("1 4 9"), $"{name}: the built-in C: {Screen()}");
            m.Tap("ON"); m.Settle(0.5); m.Tap(m.BasicKey); m.Settle(1);
        }
        check(link.Errors == 0, $"{name}: {link.Errors} framing errors");
        return $"| {machine.Name} | {(model.Family == PocketFamily.G850 ? "PC-G850 系" : "それ以外")} | ○ | ○ | ○ | ○ | ○ | ○ | {(model.Family == PocketFamily.G850 ? "○" : "−")} |";
    }
}
