using System.Text;
using G850Assembler;
using G850Transfer;
using G850Transfer.Tests;

int checks = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception(message); checks++; }
string temp = Path.Combine(Path.GetTempPath(), "g850transfer-tests-" + Environment.ProcessId);
Directory.CreateDirectory(temp);

// The program used here and on the emulator: three bytes of data, then code that copies the second to 0180h.
// The start (END START) is not the first address, so that the run address is seen to come from END.
const string Source = """
; G850Transfer test
        ORG     0100H
DATA:   DB      11H,22H,33H
START:  LD      A,(DATA+1)
        LD      (0180H),A
        RET
        END     START
""";
string asmPath = Path.Combine(temp, "t.asm");
File.WriteAllText(asmPath, Source);
byte[] code = [0x11, 0x22, 0x33, 0x3A, 0x01, 0x01, 0x32, 0x80, 0x01, 0xC9];

// ---- Intel HEX ----
{
    Check(IntelHex.Format(0x0100, [0x06, 0x0A]) == ":02010000060AED\r\n:00000001FF\r\n", "format");
    Check(IntelHex.Format(0x0100, [0x06, 0x0A], 16, "\r") == ":02010000060AED\r:00000001FF\r", "format with CR");
    Check(IntelHex.TryParse(" :02010000060aed ", out var r, out _) && r!.Address == 0x100 && r.Data.SequenceEqual(new byte[] { 6, 10 }), "parse lower case and spaces");
    Check(!IntelHex.TryParse(":02010000060AEC", out _, out var e) && e.Contains("チェックサム"), "bad checksum");
    var (data, start) = IntelHex.ReadFile(":02010000060AED\r\n:0400000500000103F3\r\n:00000001FF\r\n\x1a");
    Check(data.Count == 1 && start == 0x103, "type 05 gives the start");
    (_, start) = IntelHex.ReadFile(":0400000300000103F5\n:00000001FF\n");
    Check(start == 0x103, "type 03 gives the start (IP)");
    (data, _) = IntelHex.ReadFile(":020000040000FA\n:02010000060AED\n:00000001FF\n:0101000000FE\n");
    Check(data.Count == 1, "type 04 of zero is allowed, nothing after the end is read");
    try { IntelHex.ReadFile(":020000040001F9\n"); Check(false, "type 04 above 64 KB"); } catch (FormatException) { checks++; }
}

// ---- Machine code: .asm, Intel HEX with a start record, BIN ----
{
    var image = MachineImage.FromAsm(asmPath, []);
    Check(image.Low == 0x100 && image.High == 0x109 && image.Size == 10 && image.Blocks[0].Data.SequenceEqual(code), "assembled bytes");
    Check(image.Start == 0x103 && image.Run == 0x103, "END START is the run address");
    Check(image.UserCommand == "USER109" && image.RunCommand == "G103" && image.CallCommand == "CALL &H103" && image.InfoText == "INFO:0100-0109", "commands " + image.UserCommand);
    string hex = image.MonitorHex("\r\n");
    Check(hex == IntelHex.Format(0x100, code) && hex.StartsWith(":0A010000112233", StringComparison.Ordinal), "monitor hex");
    Check(image.Warnings().Count == 0, "no warnings");

    var withStart = new Assembler().AssembleText(Source).IntelHex(startRecord: true);
    Check(withStart.Contains(":04000005"), "g850asm wrote a start record");
    var fromHex = MachineImage.FromHex(withStart);
    Check(fromHex.Start == 0x103 && fromHex.Blocks[0].Data.SequenceEqual(code), "HEX with a start record");
    Check(!fromHex.MonitorHex("\r\n").Contains(":04000005") && fromHex.MonitorHex("\r\n") == hex, "the start record is not sent to R");

    var bin = MachineImage.FromBin(code, 0x200);
    Check(bin.Start is null && bin.Run == 0x200 && bin.UserCommand == "USER209", "BIN at 0200h");
    var low = MachineImage.FromBin([1, 2], 0x80);
    Check(low.UserCommand == "USER100" && low.Warnings().Any(w => w.Contains("0100h")), "below the area");
    Check(MachineImage.FromBin([1], 0x7000).Warnings().Count == 1 && MachineImage.FromBin([1], 0x8000).Warnings().Any(w => w.Contains("ROM")), "high addresses");
    var gap = MachineImage.FromHex(IntelHex.Format([(0x100, new byte[] { 1 }), (0x110, new byte[] { 2, 3 })]));
    Check(gap.Blocks.Count == 2 && gap.Low == 0x100 && gap.High == 0x111 && gap.Size == 3, "blocks with a gap");
    Check(MachineImage.IsBin("a.BIN") && !MachineImage.IsBin("a.asm") && !MachineImage.IsBin("a.HEX") && !MachineImage.IsBin("a.ihx"), "file kinds");
    File.WriteAllText(Path.Combine(temp, "w.txt"), IntelHex.Format(0x100, code) + "\x1a");
    File.WriteAllBytes(Path.Combine(temp, "b.txt"), code);
    Check(!MachineImage.IsBin(Path.Combine(temp, "w.txt")) && MachineImage.IsBin(Path.Combine(temp, "b.txt")), "a .txt of Intel HEX");
    Check(MachineImage.FromFile(Path.Combine(temp, "w.txt"), 0, []).Low == 0x100 && MachineImage.FromFile(Path.Combine(temp, "b.txt"), 0x300, []).Low == 0x300, "a .txt read by its content");
    try { MachineImage.FromAsm(Path.Combine(temp, "missing.asm"), []); Check(false, "missing file"); } catch (Exception x) when (x is IOException or AssemblyException) { checks++; }
    File.WriteAllText(Path.Combine(temp, "bad.asm"), " LD A,\n");
    try { MachineImage.FromAsm(Path.Combine(temp, "bad.asm"), []); Check(false, "bad source"); } catch (AssemblyException) { checks++; }
}

// ---- BASIC text (docs/tools/24_BASIC_FILES.md) ----
{
    var r = BasicText.ToMachine("﻿10 PRINT \"ｱｲｳ¥\"\r\n\r\nREM no number\n20\tEND\n30 PRINT \"漢\"", [0x0d, 0x0a]);
    Check(Encoding.Latin1.GetString(r.Bytes) == "10 PRINT \"±²³\\\"\r\n20 END\r\n30 PRINT \"\"\r\n", "to machine: " + Encoding.Latin1.GetString(r.Bytes));
    Check(r.Lines == 3 && r.Notes.Any(n => n.Contains('漢')) && r.Notes.Any(n => n.Contains("1 行")), "notes");
    Check(BasicText.ToMachine("10 A=1\n20 B=2\n", [0x0d]).Bytes.SequenceEqual("10 A=1\r20 B=2\r"u8.ToArray()), "CR line end");
    var sjis = Encoding.GetEncoding(932).GetBytes("10 PRINT \"ｶﾅ\"\r\n");
    var (text, encoding) = BasicText.Decode(sjis);
    Check(encoding == BasicText.MachineEncoding && text == "10 PRINT \"ｶﾅ\"\r\n", "machine-code file");
    byte[] asCame = [.. "10 A$=\""u8, 0xe9, .. "AB\"\r\n20 A=1:"u8, 0x9a, .. "20\r\n30 PRINT \""u8, 0xe9, .. "\"\r\n"u8];
    (text, encoding) = BasicText.Decode(asCame);
    var again = BasicText.ToMachine(text, [0x0d, 0x0a]);
    Check(encoding == BasicText.MachineEncoding && again.Bytes.SequenceEqual(asCame) && again.Notes.Any(n => n.Contains("3 個")), "machine text back unchanged: " + Convert.ToHexString(again.Bytes));
    byte[] kana = [.. "10 PRINT \""u8, 0xc3, 0xbd, .. "\"\r\n"u8];
    (text, encoding) = BasicText.Decode(kana);
    Check(encoding.StartsWith(BasicText.MachineEncoding) && encoding.Contains("UTF-8 としても") && BasicText.ToMachine(text, [0x0d, 0x0a]).Bytes.SequenceEqual(kana), "katakana that look like UTF-8: " + text);
    (text, encoding) = BasicText.Decode(Encoding.UTF8.GetBytes("10 PRINT \"ﾃｽ\" ' テスト\n"));
    Check(encoding == "UTF-8" && text.Contains("ﾃｽ"), "UTF-8 katakana");
    (text, encoding) = BasicText.Decode([0xef, 0xbb, 0xbf, .. Encoding.UTF8.GetBytes("10 PRINT \"é\"\n")]);
    Check(encoding == "UTF-8", "a BOM keeps UTF-8");
    (text, encoding) = BasicText.Decode(Encoding.GetEncoding(932).GetBytes("10 REM かな漢字 ｶﾅ\r\n20 END\r\n"));
    var sjisSent = BasicText.ToMachine(text, [0x0d, 0x0a]);
    Check(encoding == "Shift JIS" && sjisSent.Bytes.SequenceEqual((byte[])[.. "10 REM  "u8, 0xb6, 0xc5, 0x0d, 0x0a, .. "20 END\r\n"u8]) && !sjisSent.Notes.Any(n => n.Contains("そのまま")), "Shift JIS with kanji: " + Convert.ToHexString(sjisSent.Bytes));
    // Round 2: UTF-8 with Latin letters and signs, and Shift JIS without hiragana or with second-level kanji.
    (text, encoding) = BasicText.Decode(Encoding.UTF8.GetBytes("10 PRINT \"¥100 ×\"\r\n"));
    var latin = BasicText.ToMachine(text, [0x0d, 0x0a]);
    Check(encoding.StartsWith("UTF-8") && latin.Bytes.SequenceEqual((byte[])[.. "10 PRINT\"\\100 \"\r\n"u8]) && latin.Notes.Any(n => n.Contains("省きました")), "UTF-8 with NBSP, yen and times: " + encoding + " " + Convert.ToHexString(latin.Bytes));
    foreach (var comment in new[] { "初期化", "得点表", "ひらがな 濱", "ソ" })
    {
        (text, encoding) = BasicText.Decode(Encoding.GetEncoding(932).GetBytes($"10 REM {comment}\r\n20 END\r\n"));
        var sent = BasicText.ToMachine(text, [0x0d, 0x0a]);
        Check(encoding.StartsWith("Shift JIS") && sent.Bytes.SequenceEqual((byte[])[.. "10 REM "u8, .. (comment == "ひらがな 濱" ? " "u8 : ""u8), 0x0d, 0x0a, .. "20 END\r\n"u8]), $"Shift JIS {comment}: {encoding} {Convert.ToHexString(sent.Bytes)}");
    }
    (text, encoding) = BasicText.Decode([0xef, 0xbb, 0xbf, .. "10 END"u8]);
    Check(encoding == "UTF-8" && text == "10 END", "UTF-8 with BOM");
    // Round 3: a file saved as it came whose graphics are also Shift JIS (8F 8F, E8 41) goes back as it came when
    // read as said; a reading the bytes are not of is told.
    byte[] graphics = [.. "10 PRINT \""u8, 0x8f, 0x8f, 0x8f, 0x8f, .. "\"\r\n20 PRINT \""u8, 0xe8, .. "A\"\r\n"u8];
    (text, encoding) = BasicText.Decode(graphics);
    Check(encoding.StartsWith("Shift JIS") && encoding.Contains("読み方"), "graphics read as Shift JIS say how to read them otherwise: " + encoding);
    (text, encoding) = BasicText.Decode(graphics, BasicText.Reading.Machine);
    Check(encoding.StartsWith(BasicText.MachineEncoding) && BasicText.ToMachine(text, [0x0d, 0x0a]).Bytes.SequenceEqual(graphics), "graphics read in the machine's codes go back as they came");
    Check(BasicText.Decode(kana, BasicText.Reading.Utf8).Text.Contains('ý') && BasicText.Decode(graphics, BasicText.Reading.Auto).Encoding == BasicText.Decode(graphics).Encoding, "UTF-8 and Auto as said");
    bool told = false;
    try { BasicText.Decode(graphics, BasicText.Reading.Utf8); } catch (FormatException e) { told = e.Message.Contains("UTF-8"); }
    Check(told && BasicText.ReadingNames.Length == Enum.GetValues<BasicText.Reading>().Length, "bytes that are not UTF-8, read as UTF-8, are told");
    var (back, unknown) = BasicText.FromMachine([.. "10A=1\r20B$=\""u8, 0xb1, 0x5c, 0xec, .. "\"\n30END\r\n"u8, 0x1a, .. "junk"u8]);
    Check(back == "10A=1\r\n20B$=\"ｱ\\?\"\r\n30END\r\n" && unknown == 1, "from machine: " + back);
    Check(BasicText.FromMachine("10\tA\r\n"u8) == ("10\tA\r\n", 0), "a tab from the machine stays a tab");
}

// ---- Sources for the machine's assembler and C (TEXT's Sio Load) ----
{
    var r = SourceText.ToMachine("﻿main()\r\n{\r\n\r\n\tputs(\"ｱ\"); /* 漢 */\r\n}\x1a junk", [0x0d, 0x0a], true);
    Check(Encoding.Latin1.GetString(r.Bytes) == "main()\r\n{\r\n\tputs(\"\xb1\"); /*  */\r\n}\r\n", "source to machine: " + Encoding.Latin1.GetString(r.Bytes));
    Check(r.Lines == 4 && !r.Numbered && r.IsC && r.Notes.Any(n => n.Contains('漢')), "source: lines, no numbers, C, the kanji told");
    var n = SourceText.ToMachine("10 ORG 100H\n20START: LD A,1\n30 RET\n", [0x0d], false);
    Check(n.Numbered && !n.IsC && n.Lines == 3 && Encoding.Latin1.GetString(n.Bytes) == "10 ORG 100H\r20START: LD A,1\r30 RET\r", "numbered assembler source, a label right after the number");
    Check(!SourceText.IsNumbered(["10 A", "10 B"]) && !SourceText.IsNumbered(["10 A", " B"]) && SourceText.IsNumbered(["5main()", "10{"]), "line numbers rise on every line");
    Check(SourceText.IsCFile("a.C") && !SourceText.IsCFile("a.asm"), "C by its extension");
    var g850 = PocketModel.G850;
    string steps = Guide.Steps(g850, Operation.SendSource, new SioSettings(), null, null, r);
    Check(steps.Contains("line number を no") && steps.Contains("2ndF → TEXT") && steps.Contains("置き換わります"), "source steps for C: " + steps);
    string asmSteps = Guide.Steps(g850, Operation.SendSource, new SioSettings(), null, null, n);
    Check(asmSteps.Contains("line number を yes") && asmSteps.Contains("2ndF → BASIC → A（Assembler）→ A") && asmSteps.Contains("G100"), "source steps for the assembler");
    Check(Guide.Next(g850, Operation.SendSource, new SioSettings(), Phase.Ready, null, null, null, r).Contains("line number = no"), "next for a source");
}

// ---- Settings ----
{
    var g850 = PocketModel.G850;
    var other = PocketModel.Other;
    Check(PocketModel.All.Count == 2, "two choices");
    Check(g850.Defaults.SpeedByte == 0x04 && g850.Defaults.FormByte == 0x82 && other.Defaults == g850.Defaults, "first values: 78EDh = 04h, 78EEh = 82h (8 bits, CR LF) on both");
    // Names kept in the settings before the list had two choices, and model names, go to the right side.
    foreach (var old in new[] { "PC-G850V・G850VS", "PC-G850・G850S", "PC-G850VS", "PC-G850S" })
        Check(PocketModel.Find(old) == g850, old + " is a PC-G850");
    foreach (var old in new[] { "PC-E220", "PC-E200", "PC-G815", "PC-G813", "PC-G802" })
        Check(PocketModel.Find(old) == other, old + " is one of the others");
    Check(PocketModel.Find(g850.Name) == g850 && PocketModel.Find(other.Name) == other && PocketModel.Find("PC-1500") is null && PocketModel.Find(null) is null, "names");
    var s = new SioSettings(9600, 7, 2, Parity.Even, LineEnd.LF, 0x1b);
    Check(SioSettings.FromWork(s.SpeedByte, s.FormByte, s.EndOfFile) == s, "work bytes round trip");
    Check(s.BitsPerChar == 11 && Math.Abs(new SioSettings(1200).WireTime(120).TotalSeconds - 1.0) < 1e-9, "wire time");
    Check(g850.Bauds.Contains(9600) && !other.Bauds.Contains(9600) && other.Bauds[^1] == 4800, "speeds");
}

// ---- Sending and collecting ----
{
    Check(Sender.Lines("A\r\nB\r\nC"u8.ToArray(), [0x0d, 0x0a]).Select(l => Encoding.ASCII.GetString(l)).SequenceEqual(["A\r\n", "B\r\n", "C"]), "lines");
    var fake = new FakeLink();
    Sender.SendAsync(fake, "1\r2\r"u8.ToArray(), [0x1a], new SioSettings(LineEnd: LineEnd.CR), null, CancellationToken.None).Wait();
    Check(fake.Writes.Count == 3 && fake.Writes[2].SequenceEqual(new byte[] { 0x1a }), "lines and the end-of-file code");
    var c = new TextCollector(0x1a);
    int done = 0; c.Completed += () => done++;
    c.Feed("10A"u8); c.Feed("=1\r\n\x1a!!"u8); c.Feed("more"u8);
    Check(c.Ended && done == 1 && Encoding.ASCII.GetString(c.Data) == "10A=1\r\n", "collector stops at the end-of-file code");
    var receiver = new HexReceiver();
    HexTransfer? got = null; receiver.Completed += t => got = t;
    receiver.Feed(IntelHex.Format(0x100, code, 16, "\r") + "\x1a");
    Check(got is not null && got.TryImage(out int at, out var bytes, out _) && at == 0x100 && bytes.SequenceEqual(code), "W output with CR only");
}

// ---- What the window says (keys and items of each model) ----
{
    var settings = new SioSettings();
    var image = MachineImage.FromAsm(asmPath, []);
    foreach (var m in PocketModel.All)
        foreach (var op in Enum.GetValues<Operation>())
        {
            string steps = Guide.Steps(m, op, settings, image, (0x100, 0x109));
            Check(steps.Contains(m.TextKey) && steps.Contains(m.HasFlowSetting ? "flow RS/CS" : "end of file 1A にする"), $"{m.Name} {op}: Format");
            Check(m.HasFlowSetting == steps.Contains("、flow "), $"{m.Name}: flow item");
            foreach (var phase in Enum.GetValues<Phase>()) Check(Guide.Next(m, op, settings, phase, image, (0x100, 0x109)).Length > 0, "next");
        }
    var other = PocketModel.Other;
    Check(Guide.Next(other, Operation.SendBasic, settings, Phase.Ready, null, null).Contains("TEXT（PC-E220 は SHIFT ＋ CAL）"), "the E220 opens TEXT with SHIFT + CAL");
    string otherSteps = Guide.Steps(other, Operation.SendBasic, settings, null, null);
    Check(otherSteps.Contains("PC-E200 はメモリを消した直後が data bit 7") && otherSteps.Contains("4800"), "the others: the E200's 7 bits and the speeds are told");
    Check(!Guide.Steps(PocketModel.G850, Operation.SendBasic, settings, null, null).Contains("PC-E200"), "the PC-G850 steps do not tell of the others");
    Check(Guide.Next(other, Operation.SendBasic, settings, Phase.NotConnected, null, null).Contains("8 ビット"), "the yellow line tells to set the E200 to 8 bits");
    string mc = Guide.Steps(PocketModel.All[0], Operation.SendMachineCode, settings, image, null);
    Check(mc.Contains("MON ↵") && mc.Contains("USER109 ↵") && mc.Contains("FREE:0100-0109") && mc.Contains("R ↵") && mc.Contains("INFO:0100-0109") && mc.Contains("G103 ↵") && mc.Contains("CALL &H103") && mc.Contains("END の番地"), "machine-code steps");
    Check(Guide.Next(PocketModel.All[0], Operation.SendMachineCode, settings, Phase.Ready, image, null).Contains("USER109 ↵  R ↵"), "next for R");
    // R: the PC-G850 series waits for the end-of-file code after the end record, the others end at the end record.
    foreach (var m in PocketModel.All)
    {
        Check(m.MonitorReadTail(settings).SequenceEqual(m.Family == PocketFamily.G850 ? new byte[] { 0x1a } : []), $"{m.Name}: what follows the Intel HEX for R");
        Check(Guide.Steps(m, Operation.SendMachineCode, settings, image, null).Contains("（1Ah）") == (m.Family == PocketFamily.G850), $"{m.Name}: the R step");
    }
    Check(Guide.Next(PocketModel.All[0], Operation.SendMachineCode, settings, Phase.Ready, image, null).Contains("G103 ↵"), "next tells how to run");
    Check(Guide.Next(PocketModel.All[0], Operation.ReceiveMachineCode, settings, Phase.Waiting, null, (0x100, 0x1ff)).Contains("W100,1FF ↵"), "next for W");
    Check(Guide.SettingNotes(other, settings with { Baud = 9600 }, Operation.SendBasic).Any(n => n.Contains("4800")), "the others have no 9600");
    Check(Guide.SettingNotes(other, settings with { DataBits = 7 }, Operation.SendBasic).Any(n => n.Contains("半角カナ")), "7 bits and katakana");
    Check(Guide.SettingNotes(other, settings with { Flow = FlowControl.None }, Operation.SendBasic).Any(n => n.Contains("CTS")), "the others always wait for CTS");
}

Console.WriteLine($"G850Transfer unit tests passed ({checks} checks)");

// ---- Through the emulator: the ROMs' own SIO on the other end ----
int e2e = EndToEnd.Run(asmPath, code, Check);
// ---- z88dk's .ihx (zcc +g800) through R and G (skipped without zcc) ----
bool z88dk = Z88dk.Run(temp, Check);
try { Directory.Delete(temp, true); } catch (IOException) { }
Console.WriteLine($"G850Transfer tests passed ({checks} checks{(e2e > 0 ? $", {e2e} models on the emulator" : ", the emulator was skipped")}{(z88dk ? ", z88dk's .ihx" : ", z88dk skipped")})");

sealed class FakeLink : ISioLink
{
    public List<byte[]> Writes { get; } = [];
    public string Name => "fake";
    public bool Paced => false;
    public event Action<byte[]>? Received;
    public Task WriteAsync(byte[] data, CancellationToken cancel) { Writes.Add(data); return Task.CompletedTask; }
    public void Dispose() => Received?.Invoke([]);
}
