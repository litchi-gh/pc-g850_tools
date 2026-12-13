using G850RomDump;

int checks = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception(message); checks++; }

var random = new Random(850);
byte[] Bytes(int n) { var b = new byte[n]; random.NextBytes(b); return b; }
PocketModel Model(string name) => PocketModel.Find(name) ?? throw new Exception("no model " + name);

// What the monitor's W sends after the helper copied a part of a page: the tag, then the buffer.
string WOutput(PocketModel model, int page, int chunk, byte[] rom)
{
    var data = HelperProgram.MakeTag(page, 0xC0 + (chunk * model.ChunkSize >> 8)).Concat(rom.Skip(page * RomImage.PageSize + chunk * model.ChunkSize).Take(model.ChunkSize)).ToArray();
    return IntelHex.Format(model.Tag, data) + "\x1a";
}
// Feeds text in pieces of random size, as the serial port gives it.
List<HexTransfer> Receive(string text)
{
    var done = new List<HexTransfer>();
    var receiver = new HexReceiver();
    receiver.Completed += done.Add;
    for (int i = 0; i < text.Length;) { int n = Math.Min(random.Next(1, 300), text.Length - i); receiver.Feed(text.Substring(i, n)); i += n; }
    return done;
}

// Intel HEX: format and read back, checksum.
{
    Check(IntelHex.Format(0x0100, [0x06, 0x0A]) == ":02010000060AED\r\n:00000001FF\r\n", "format");
    Check(IntelHex.TryParse(" :02010000060aed ", out var r, out _) && r!.Address == 0x100 && r.Data.SequenceEqual(new byte[] { 6, 10 }), "parse lower case and spaces");
    Check(!IntelHex.TryParse(":02010000060AEC", out _, out var e) && e.Contains("チェックサム"), "bad checksum");
    Check(!IntelHex.TryParse(":0201000006", out _, out _), "short");
}

// The helper assembles for every model and fits in front of its tag.
foreach (var model in PocketModel.All)
{
    var asm = HelperProgram.Assemble(model);
    Check(asm.Origin == HelperProgram.Origin, "origin " + model.Name);
    Check(HelperProgram.Origin + asm.Binary.Length <= model.Tag, $"{model.Name}: helper ends at {HelperProgram.Origin + asm.Binary.Length:X4}");
    Check(asm.Binary.Contains((byte)model.BankPort), "port in code");
    Check(HelperProgram.IntelHex(model).EndsWith(":00000001FF\r\n"), "helper hex");
    Check(HelperProgram.TypingList(model).StartsWith("0100: "), "typing list");
    Check(model.DumpCommand == (model.SmallRam ? "W01FC,11FF" : "W0FFC,4FFF"), "dump command " + model.DumpCommand);
}

// The automatic helper fits under USER0300 with the longest list, for every model, and carries its list.
foreach (var model in PocketModel.All)
{
    var longest = HelperProgram.AssembleAuto(model, [.. Enumerable.Range(0, HelperProgram.MaxAutoPages).Select(i => i % model.MaxPages)], true);
    Check(HelperProgram.Origin + longest.Binary.Length <= Convert.ToInt32(PocketModel.AutoUserCommand[4..], 16) + 1, $"{model.Name}: automatic helper ends at {HelperProgram.Origin + longest.Binary.Length:X4}");
    var two = HelperProgram.AssembleAuto(model, [3, 0x0E], false).Binary;
    Check(two.AsSpan().IndexOf(new byte[] { 3, 0x0E, 0xff }) > 0, "list in the helper");
    Check(HelperProgram.AutoIntelHex(model, [0], true).EndsWith(":00000001FF\r\n"), "auto hex");
}
try { HelperProgram.AutoSource(PocketModel.All[0], [.. Enumerable.Range(0, HelperProgram.MaxAutoPages + 1)], true); throw new Exception("too many pages"); }
catch (ArgumentException) { checks++; }

// Port 19h picks 16 pages at most (bits 4-6 are the EX bank, which hides the ROM's SIO routines): page counts and
// page numbers past that are refused, and the helpers keep only the low 4 bits when they write the port.
{
    var e220 = Model("PC-E220");
    Check(e220.MaxPages == 16 && Model("PC-G850VS").MaxPages == 64, "max pages");
    try { DumpSession.InMemory(e220, 17); throw new Exception("17 pages on port 19h"); } catch (ArgumentOutOfRangeException) { checks++; }
    try { HelperProgram.AssembleAuto(e220, [0x10], true); throw new Exception("page 10h on port 19h"); } catch (ArgumentException) { checks++; }
    Check(HelperProgram.AssembleAuto(e220, [3], true).Binary.AsSpan().IndexOf(new byte[] { 0xE6, 0x0F }) > 0, "auto helper masks the page");
    Check(HelperProgram.Assemble(e220).Binary.AsSpan().IndexOf(new byte[] { 0xE6, 0x0F }) > 0, "manual helper masks the page");
}

// The first line of the automatic helper names its pages; the broken one says NG.
Check(HelperProgram.ReadIdLine(" #ROMDUMP 13 14 15 ")!.SequenceEqual([0x13, 0x14, 0x15]), "id line");
Check(HelperProgram.ReadIdLine("#ROMDUMP")!.Count == 0, "id line, base only");
Check(HelperProgram.ReadIdLine(HelperProgram.NgLine) is null && HelperProgram.ReadIdLine("hello") is null, "not an id line");

// The end-of-file code after the last transfer says the pocket computer has finished.
{
    var receiver = new HexReceiver();
    int ended = 0, done = 0;
    receiver.FileEnded += () => ended++;
    receiver.Completed += _ => done++;
    receiver.Feed(IntelHex.Format(0, new byte[64]) + "\x1a");
    Check(done == 1 && ended == 1, "file ended");
}

// A whole PC-G850V dump: every page in order, then the base. The ROM comes out as it went in.
{
    var model = Model("PC-G850V");
    var rom = Bytes(model.Pages * RomImage.PageSize);
    var baseRam = Bytes(RomImage.BaseSize);
    var session = DumpSession.InMemory(model, model.Pages);
    Check(session.NextMissing() == new UnitKey(0, 0), "first missing");
    Check(session.PagesToSend(false).Count == model.Pages && session.PagesToSend(true).Count == model.Pages * 2, "all pages to send");
    for (int p = 0; p < model.Pages; p++)
    {
        var got = Receive("*\r\n" + WOutput(model, p, 0, rom));
        Check(got.Count == 1 && got[0].Ended, "one transfer per W");
        var result = session.Accept(got[0], session.NextMissing());
        Check(result.Ok && result.Unit == new UnitKey(p, 0) && !result.Warning, result.Message);
    }
    Check(session.NextMissing() == UnitKey.Base, "base is last");
    Check(session.Accept(Receive(IntelHex.Format(0, baseRam))[0]).Unit == UnitKey.Base, "base");
    Check(session.NextMissing() is null && session.Missing().Count == 0, "complete");
    Check(session.BuildRom().SequenceEqual(baseRam.Concat(rom)), "ROM with base");
    Check(session.BuildRom(false).SequenceEqual(rom), "ROM without base");
    Check(session.State(new(3, 0)) == UnitState.Once, "once");

    // The same page again: verified. A different content: conflict, decided by a third dump.
    var again = session.Accept(Receive(WOutput(model, 3, 0, rom))[0]);
    Check(again.Ok && session.State(new(3, 0)) == UnitState.Verified && again.Message.Contains("一致"), again.Message);
    var broken = (byte[])rom.Clone(); broken[5 * RomImage.PageSize + 100] ^= 1;
    var differ = session.Accept(Receive(WOutput(model, 5, 0, broken))[0]);
    Check(differ.Ok && differ.Warning && session.State(new(5, 0)) == UnitState.Conflict && session.Missing().Count == 1, differ.Message);
    session.Accept(Receive(WOutput(model, 5, 0, rom))[0]);
    Check(session.Missing().Count == 0 && session.BuildRom(false).SequenceEqual(rom), "majority wins");
    session.Accept(Receive(WOutput(model, 7, 0, broken.Select((b, i) => i == 7 * RomImage.PageSize ? (byte)(b ^ 1) : b).ToArray()))[0]);
    Check(session.PagesToSend(false).SequenceEqual([7]), "only the undecided page is sent again");
    try { session.ExportG800(Path.GetTempPath()); throw new Exception("export with an undecided page"); }
    catch (InvalidOperationException) { checks++; }
    session.Accept(Receive(WOutput(model, 7, 0, rom))[0]);

    // g800 files.
    var dir = Path.Combine(Path.GetTempPath(), "g850romdump-test-" + Environment.ProcessId);
    try
    {
        var files = session.ExportG800(dir);
        Check(files.Count == model.Pages + 1 && files.Contains("rom15.txt"), "g800 files");
        var page21 = new HexReceiverReader(File.ReadAllText(Path.Combine(dir, "rom15.txt"))).Transfer;
        Check(page21.TryImage(out int at, out var data, out _) && at == 0x1000 && data.SequenceEqual(rom.Skip(21 * RomImage.PageSize).Take(RomImage.PageSize)), "rom15.txt");
    }
    finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
}

// Errors: a bad checksum, a missing line, no end, no tag, another range. Nothing is kept.
{
    var model = Model("PC-G850");
    var rom = Bytes(model.Pages * RomImage.PageSize);
    var session = DumpSession.InMemory(model, model.Pages);
    var lines = WOutput(model, 1, 0, rom).Split("\r\n").ToList();
    var bad = lines.ToList(); bad[10] = bad[10][..20] + (bad[10][20] == '0' ? '1' : '0') + bad[10][21..];
    var r1 = session.Accept(Receive(string.Join("\r\n", bad))[0]);
    Check(!r1.Ok && r1.Message.Contains("チェックサム"), r1.Message);
    var gap = lines.ToList(); gap.RemoveAt(500);
    var r2 = session.Accept(Receive(string.Join("\r\n", gap))[0]);
    Check(!r2.Ok && r2.Message.Contains("抜けて"), r2.Message);
    var receiver = new HexReceiver();
    receiver.Feed(string.Join("\r\n", lines.Take(100)) + "\r\n");
    Check(receiver.Active, "still receiving");
    var cut = receiver.Flush()!;
    Check(!session.Accept(cut).Ok && cut.Errors.Any(e => e.Contains("終わりの行")), "no end");
    var noTag = IntelHex.Format(model.Tag, new byte[4].Concat(rom.Take(RomImage.PageSize)).ToArray());
    var r3 = session.Accept(Receive(noTag)[0]);
    Check(!r3.Ok && r3.Message.Contains("読めません"), r3.Message);
    var r4 = session.Accept(Receive(IntelHex.Format(0x2000, Bytes(32)))[0]);
    Check(!r4.Ok && r4.Message.Contains("使いません"), r4.Message);
    Check(session.NextMissing() == new UnitKey(0, 0), "nothing kept");

    // Without the tag (W1000,4FFF as the references do): taken as the page the caller says.
    var plain = session.Accept(Receive(IntelHex.Format(0x1000, rom.Take(RomImage.PageSize).ToArray()))[0], session.NextMissing());
    Check(plain.Ok && plain.Unit == new UnitKey(0, 0) && plain.Warning, plain.Message);
    Check(!session.Accept(Receive(IntelHex.Format(0x1000, rom.Take(RomImage.PageSize).ToArray()))[0]).Ok, "plain needs a page");

    // A page past the setting is kept but not used; a page equal to page 0 is pointed out.
    var extra = session.Accept(Receive(WOutput(model, 18, 0, rom.Concat(rom.Take(RomImage.PageSize)).ToArray()))[0]);
    Check(extra.Ok && extra.Warning && extra.Message.Contains("頁 00 と同じ") && session.ExtraPages().SequenceEqual([18]), extra.Message);
}

// The 8 KiB models: four 4 KiB parts per page, put together at 0000h for g800.
{
    var model = Model("PC-G801（RAM 8KB）");
    var rom = Bytes(model.Pages * RomImage.PageSize);
    var session = DumpSession.InMemory(model, model.Pages);
    Check(model.ChunksPerPage == 4 && model.Tag == 0x01FC, "small layout");
    var order = session.RequiredUnits().ToList();
    Check(order.Count == 16 && order[1] == new UnitKey(0, 1), "parts in order");
    foreach (var u in order.AsEnumerable().Reverse())
        Check(session.Accept(Receive(WOutput(model, u.Page, u.Chunk, rom))[0]).Unit == u, "part " + u);
    Check(session.BuildRom().SequenceEqual(rom), "small ROM without base");
    Check(session.Describe(new(2, 3)) == "頁 02 の F000h〜", session.Describe(new(2, 3)));
    Check(session.GuessFromFileName(@"x\rom02-d000.ihx") == new UnitKey(2, 1) && session.GuessFromFileName("base.txt") == UnitKey.Base && session.GuessFromFileName("rom0a.txt") == new UnitKey(10, 0), "file names");
}

// A folder keeps the transfers, and opening it again gives the same state.
{
    var model = Model("PC-E220");
    var rom = Bytes(model.Pages * RomImage.PageSize);
    var dir = Path.Combine(Path.GetTempPath(), "g850romdump-session-" + Environment.ProcessId);
    try
    {
        var first = DumpSession.Open(dir, model, model.Pages);
        for (int p = 0; p < model.Pages; p++) first.Accept(Receive(WOutput(model, p, 0, rom))[0]);
        first.Accept(Receive(WOutput(model, 2, 0, rom))[0]);
        first.Accept(Receive(IntelHex.Format(0x1000, rom.Skip(3 * RomImage.PageSize).Take(RomImage.PageSize).ToArray()))[0], new UnitKey(3, 0));
        first.Accept(Receive(IntelHex.Format(0x2000, Bytes(16)))[0]);
        Check(Directory.GetFiles(Path.Combine(dir, "rejected")).Length == 1, "rejected kept apart");
        Check(DumpSession.ReadSettings(dir) == new SessionSettings(model.Name, model.Pages), "settings");
        var log = new List<string>();
        var second = DumpSession.Open(dir, model, model.Pages, log);
        Check(log.Count == model.Pages + 2, "files read back");
        Check(second.State(new(2, 0)) == UnitState.Verified && second.State(new(3, 0)) == UnitState.Verified, "counts read back");
        Check(second.BuildRom().SequenceEqual(rom), "ROM after reopening");
        try { DumpSession.Open(dir, Model("PC-G850V"), 22); throw new Exception("opened another model's folder"); }
        catch (InvalidOperationException e) { Check(e.Message.Contains("PC-E220"), e.Message); }
        Check(DumpSession.ReadSettings(dir)!.Model == model.Name, "the folder still says PC-E220");
        // Transfers with the same time (many in one imported file) are all kept, none written over.
        var stamp = new DateTime(2026, 12, 1, 12, 0, 0, 123);
        var third = DumpSession.Open(dir, model, model.Pages);
        int before = Directory.GetFiles(Path.Combine(dir, "received")).Length;
        foreach (var text in new[] { WOutput(model, 1, 0, rom), WOutput(model, 1, 0, rom) })
        {
            var t = Receive(text)[0];
            var copy = new HexTransfer { Started = stamp };
            copy.Records.AddRange(t.Records); copy.Raw.Append(t.Raw);
            Check(third.Accept(copy).Ok, "same time accepted");
        }
        Check(Directory.GetFiles(Path.Combine(dir, "received")).Length == before + 2, "both saved");
        Check(DumpSession.Open(dir, model, model.Pages).Count(new(1, 0)) == 3, "both counted after reopening");
    }
    finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
}

// The end-of-file code without the end record is an error, the same as when the data stops (so that a file read
// again later is judged the same way).
{
    var lines = IntelHex.Format(0x0FFC, new byte[20]).Replace(":00000001FF\r\n", "") + "\x1a";
    var got = Receive(lines);
    Check(got.Count == 1 && got[0].Errors.Any(e => e.Contains("終わりの行")), "1Ah without the end record");
}

// The helper's first line in the middle of a transfer (BREAK, then G100 again) ends the cut transfer first.
{
    var receiver = new HexReceiver();
    var done = new List<HexTransfer>(); var other = new List<string>();
    receiver.Completed += done.Add; receiver.Ignored += other.Add;
    receiver.Feed(string.Join("\r\n", IntelHex.Format(0x0FFC, new byte[64]).Split("\r\n").Take(2)) + "\r\n#ROMDUMP 03\r\n" + IntelHex.Format(0, new byte[64]));
    Check(done.Count == 2 && done[0].Errors.Count == 1 && done[1].Errors.Count == 0 && other.SequenceEqual(["#ROMDUMP 03"]), "cut transfer ended by the first line");
}

// A base that came twice with different contents keeps the ROM from being made (it is not silently left out).
{
    var model = Model("PC-E220");
    var session = DumpSession.InMemory(model, 1);
    session.Accept(Receive(WOutput(model, 0, 0, Bytes(RomImage.PageSize)))[0]);
    session.Accept(Receive(IntelHex.Format(0, Bytes(64)))[0]);
    Check(session.Missing().Count == 0, "pages and a base");
    session.Accept(Receive(IntelHex.Format(0, Bytes(64)))[0]);
    Check(session.Missing().Count == 1 && session.Missing()[0].Contains("base"), "undecided base");
}

// Every model has its own default folder (named after its ROM file).
Check(PocketModel.All.Select(m => m.RomFile).Distinct().Count() == PocketModel.All.Count, "ROM file names differ");
Check(PocketModel.All.All(m => m.MonitorReadTakesEndOfFile == m.Name.StartsWith("PC-G850")), "1Ah after the helper only to the PC-G850 series");

// A folder must be written from the drive (a relative one moves with the current directory); broken folder texts
// read as "no settings" instead of throwing.
try { DumpSession.Open("dump", Model("PC-E220"), 8); throw new Exception("relative folder opened"); } catch (ArgumentException) { checks++; }
Check(DumpSession.ReadSettings("") is null && DumpSession.ReadSettings("a\0b") is null, "broken folder texts");

// The tag is read only at the start: a whole 16 KiB at 0000h on an 8 KiB model (g800's rom00.txt) is not a tagged
// part even when its bytes at 01FCh happen to look like a tag.
{
    var model = Model("PC-G801（RAM 8KB）");
    var page = Bytes(RomImage.PageSize);
    HelperProgram.MakeTag(2, 0xD0).CopyTo(page, model.Tag);
    var session = DumpSession.InMemory(model, model.Pages);
    var r = session.Accept(Receive(IntelHex.Format(0, page))[0]);
    Check(!r.Ok && session.State(new(2, 1)) == UnitState.Missing, r.Message);
}

// The end-of-file code after a cut transfer still says the sender has finished.
{
    var receiver = new HexReceiver();
    int ended = 0, done = 0;
    receiver.FileEnded += () => ended++;
    receiver.Completed += _ => done++;
    receiver.Feed(string.Join("\r\n", IntelHex.Format(0x0FFC, new byte[64]).Split("\r\n").Take(2)) + "\r\n\x1a");
    Check(done == 1 && ended == 1, "file ended after a cut transfer");
}

// Lines that are not records outside a transfer are only reported.
{
    var receiver = new HexReceiver();
    var ignored = new List<string>();
    receiver.Ignored += ignored.Add;
    receiver.Feed("hello\r\n\r\n*\n");
    Check(ignored.SequenceEqual(["hello", "*"]) && !receiver.Active, "ignored lines");
}

Console.WriteLine($"G850RomDump tests passed ({checks} checks)");
