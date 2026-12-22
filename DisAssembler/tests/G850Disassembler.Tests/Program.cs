using System.Text;
using G850Assembler;
using G850Disassembler;

int checks = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception(message); checks++; }
void Reject(Action action, string expected)
{
    try { action(); } catch (DisassemblyException e) { Check(e.Message.Contains(expected, StringComparison.OrdinalIgnoreCase), "wrong error: " + e.Message); return; }
    throw new Exception("expected rejection: " + expected);
}
DisassemblyResult Disassemble(InputImage image, DisassemblerOptions? options = null) => new Disassembler().Disassemble(image, options);
// Disassemble, assemble again, and compare every block byte for byte.
DisassemblyResult RoundTrip(InputImage image)
{
    var disassembled = Disassemble(image);
    var assembled = new Assembler().AssembleText(disassembled.Source);
    var blocks = assembled.Blocks();
    var expected = image.Segments.Where(s => s.Data.Length != 0).ToArray();
    Check(blocks.Count == expected.Length, $"block count {blocks.Count} vs {expected.Length}");
    for (int i = 0; i < expected.Length; i++)
    {
        Check(blocks[i].Address == expected[i].Origin, $"origin mismatch: {blocks[i].Address:X4} vs {expected[i].Origin:X4}");
        if (!blocks[i].Data.AsSpan().SequenceEqual(expected[i].Data))
        {
            int at = Enumerable.Range(0, Math.Min(blocks[i].Data.Length, expected[i].Data.Length)).FirstOrDefault(k => blocks[i].Data[k] != expected[i].Data[k]);
            throw new Exception($"round trip mismatch at {expected[i].Origin + at:X4}\n" + string.Join("\n", disassembled.Source.Split('\n').Where(l => l.Contains($"; {expected[i].Origin + at:X4}") || l.Contains($"; {expected[i].Origin + at - 1:X4}"))));
        }
    }
    checks++;
    return disassembled;
}
InputImage Raw(byte[] bytes, int origin) => InputImage.Read(bytes, InputFormat.Raw, origin);
string Line(byte[] bytes, int origin = 0x1000)
{
    var line = Disassemble(Raw(bytes, origin), new() { GenerateLabels = false }).Lines.First();
    return line.IsData ? "DB" : (line.Mnemonic + " " + string.Join(",", line.Operands)).Trim();
}

// A known program comes back as instructions, with labels.
byte[] known = new Assembler().AssembleText("""
        ORG $0100
start:  LD HL,data
        LD B,4
        XOR A
loop:   ADD A,(HL)
        INC HL
        DJNZ loop
        LD (result),A
        LD IX,data
        LD A,(IX+2)
        SET 3,(IY-1)
        JR NZ,start
        CALL Z,sub
        JP start
sub:    RET
data:   DB 1,2,3,4
result: DB 0
""").Binary;
var program = RoundTrip(Raw(known, 0x100));
Check(program.Source.Contains("L0106:") && program.Source.Contains("DJNZ   L0106") && program.Source.Contains("CALL   Z,L"), "labels for branch targets\n" + program.Source);
Check(program.Source.Contains("LD     A,(IX+$02)") && program.Source.Contains("SET    3,(IY-$01)"), "index operands\n" + program.Source);

// A default output replaces only what this disassembler wrote (with a BOM too), never a source of the user's.
string mine = Path.Combine(Path.GetTempPath(), $"g850dasm-{Guid.NewGuid():N}.asm");
try
{
    Check(Disassembler.MayReplace(mine), "a missing file may be written");
    File.WriteAllText(mine, program.Source, new UTF8Encoding(true));
    Check(Disassembler.MayReplace(mine), "an output of ours (BOM) may be replaced");
    File.WriteAllText(mine, "        ORG 100h\n");
    Check(!Disassembler.MayReplace(mine), "a source of the user's must be kept");
}
finally { File.Delete(mine); }

// What the decoder says each documented opcode is (independent of the encoder: Zilog mnemonics written out).
foreach (var (bytes, text) in new (byte[], string)[]
{
    ([0x00], "NOP"), ([0x01,0x34,0x12], "LD BC,$1234"), ([0x08], "EX AF,AF'"), ([0x10,0xfe], "DJNZ $1000"), ([0x18,0x00], "JR $1002"),
    ([0x20,0x80], "JR NZ,$0F82"), ([0x22,0x34,0x12], "LD ($1234),HL"), ([0x2a,0x34,0x12], "LD HL,($1234)"), ([0x32,0x34,0x12], "LD ($1234),A"),
    ([0x36,0x12], "LD (HL),$12"), ([0x76], "HALT"), ([0x7e], "LD A,(HL)"), ([0x86], "ADD A,(HL)"), ([0x96], "SUB (HL)"), ([0x9e], "SBC A,(HL)"),
    ([0xbf], "CP A"), ([0xc3,0x34,0x12], "JP $1234"), ([0xd3,0x12], "OUT ($12),A"), ([0xdb,0x12], "IN A,($12)"), ([0xe3], "EX (SP),HL"),
    ([0xe9], "JP (HL)"), ([0xeb], "EX DE,HL"), ([0xf9], "LD SP,HL"), ([0xff], "RST $38"), ([0xcb,0x30], "SLL B"), ([0xcb,0x7e], "BIT 7,(HL)"),
    ([0xed,0x4b,0x34,0x12], "LD BC,($1234)"), ([0xed,0x70], "IN F,(C)"), ([0xed,0x71], "OUT (C),0"), ([0xed,0x5e], "IM 2"), ([0xed,0xb0], "LDIR"),
    ([0xdd,0x21,0x34,0x12], "LD IX,$1234"), ([0xdd,0x36,0x05,0x12], "LD (IX+$05),$12"), ([0xfd,0x7e,0x80], "LD A,(IY-$80)"), ([0xdd,0x66,0x01], "LD H,(IX+$01)"),
    ([0xdd,0x65], "LD IXH,IXL"), ([0xfd,0x84], "ADD A,IYH"), ([0xdd,0xe9], "JP (IX)"), ([0xdd,0xcb,0x05,0x46], "BIT 0,(IX+$05)"),
    ([0xdd,0xcb,0x05,0x00], "RLC (IX+$05),B"), ([0xfd,0xcb,0xff,0xc7], "SET 0,(IY-$01),A"),
})
    Check(Line(bytes) == text, $"{Convert.ToHexString(bytes)}: expected {text}, got {Line(bytes)}");

// Codes the assembler does not make come back as DB, and their meaning in the note.
foreach (var (bytes, note) in new (byte[], string)[]
{
    ([0xed,0x63,0x34,0x12], "LD ($1234),HL"),   // the long form of 22 nn
    ([0xed,0x4c], "NEG"), ([0xed,0x55], "RETN"), ([0xed,0x4e], "IM 0"),
    ([0xdd,0xcb,0x05,0x47], "BIT 0,(IX+$05)"),   // BIT with a register field other than (HL)
})
{
    var line = Disassemble(Raw(bytes, 0x1000)).Lines.First();
    Check(line.IsData && line.Bytes.Length == bytes.Length && line.Note.Contains(note), $"{Convert.ToHexString(bytes)}: expected DB with {note}, got {line.Mnemonic} {line.Note}");
}
var unused = Disassemble(Raw([0xdd, 0x00, 0xfd, 0xeb, 0xed, 0x00], 0x1000)).Lines;
Check(unused.Select(x => x.Mnemonic).SequenceEqual(["DB", "NOP", "DB", "EX", "DB"]) && unused[0].Bytes.Length == 1 && unused[4].Bytes.Length == 2, "unused prefixes and undefined ED");

// Every opcode of every page, with operand bytes after it.
var everything = new List<byte>();
for (int op = 0; op < 256; op++) everything.AddRange([(byte)op, 0x44, 0x23, 0x56, 0x78]);
foreach (int page in new[] { 0xcb, 0xed, 0xdd, 0xfd })
    for (int op = 0; op < 256; op++) everything.AddRange([(byte)page, (byte)op, 0x05, 0x34, 0x12, 0x00]);
foreach (int index in new[] { 0xdd, 0xfd })
    for (int op = 0; op < 256; op++) everything.AddRange([(byte)index, 0xcb, 0xfb, (byte)op, 0x00]);
var all = RoundTrip(Raw(everything.ToArray(), 0x0000));
Check(all.InstructionCount > 1500, $"most of every page decodes: {all.InstructionCount}");

// Arbitrary bytes: misaligned starts, chains of prefixes, truncation.
var random = new Random(850); byte[] arbitrary = new byte[0xC000]; random.NextBytes(arbitrary);
RoundTrip(Raw(arbitrary, 0x4000));
RoundTrip(Raw([0xc3, 0x12], 0x1000)); // truncated jump
RoundTrip(Raw([0xdd], 0x1000)); RoundTrip(Raw([0xdd, 0xcb, 0x05], 0x1000)); RoundTrip(Raw([0xdd, 0xdd, 0xdd, 0x21, 0, 0], 0x1000));
RoundTrip(Raw([0x18, 0x02], 0xfffe)); // JR across FFFFh
Check(Line([0x18, 0x02], 0xfffe) == "JR $0002", "JR wraps");
RoundTrip(Raw([], 0x1000));
Check(Disassemble(Raw([0x18, 0xfe], 0x1000), new() { GenerateLabels = false, ShowAddresses = false, ShowBytes = false }).Source.Contains("        JR     $1000\n".Replace("\n", Environment.NewLine)), "display options");

// Intel HEX: blocks, checksums, records.
byte[] Hex(string text) => System.Text.Encoding.ASCII.GetBytes(text);
var hex = InputImage.Read(Hex(":03010000210034A7\n:01011000C925\n:00000001FF\n"), InputFormat.IntelHex);
Check(hex.Segments.Count == 2 && hex.Segments[0].Origin == 0x100 && hex.Segments[1].Origin == 0x110, "Intel HEX blocks");
var hexSource = RoundTrip(hex).Source;
Check(new Assembler().AssembleText(hexSource).IntelHex().Replace("\r", "") == ":03010000210034A7\n:01011000C925\n:00000001FF\n", "Intel HEX comes back the same\n" + new Assembler().AssembleText(hexSource).IntelHex());
var monitorHex = InputImage.Read(Hex(":03010000210034A7\r:01011000C925\r:00000001FF\r\x1a"), InputFormat.IntelHex);
Check(monitorHex.Segments.Count == 2 && monitorHex.Length == 4, "Intel HEX as the PC-G850 monitor writes it (CR, then 1Ah after the end record)");
Reject(() => InputImage.Read(Hex(":00000001FF\n:01010000C935\n"), InputFormat.IntelHex), "after the end");
Reject(() => InputImage.Read(Hex(":03010000210034A8\n"), InputFormat.IntelHex), "checksum");
Reject(() => InputImage.Read(Hex(":01010000C935\n:01010000C935\n"), InputFormat.IntelHex), "twice");
Reject(() => InputImage.Read(Hex("hello\n"), InputFormat.IntelHex), "not a record");
Reject(() => InputImage.Read(Hex(":00000001FF\n"), InputFormat.IntelHex), "no data");
Reject(() => InputImage.Read(Hex(":020000040001F9\n:01000000C936\n"), InputFormat.IntelHex), "beyond");
Reject(() => InputImage.Read(Hex(":0200000480007A\n:0300000021341296\n"), InputFormat.IntelHex), "beyond"); // 8000h << 16 does not wrap to a negative address
Reject(() => InputImage.Read(Hex(":01010000C935\n"), InputFormat.IntelHex, 0x100), "--org");

// ROM images: 16 KiB pages, page 0 at 8000h and the others at C000h; with or without the 64-byte RAM header of g800.
foreach (int header in new[] { 0, 64 })
{
    byte[] rom = new byte[header + 3 * 0x4000]; new Random(header).NextBytes(rom);
    rom[header + 0x4000] = 0xc3; rom[header + 0x4001] = 0x00; rom[header + 0x4002] = 0xc0; // page 1 starts with JP C000h
    Check(InputImage.RomLayout(rom.Length) == (3, header), "ROM layout");
    for (int page = 0; page < 3; page++)
    {
        var image = InputImage.Read(rom, InputFormat.Rom, page: page);
        Check(image.Origin == (page == 0 ? 0x8000 : 0xC000) && image.Length == 0x4000 && image.Segments[0].Data.AsSpan().SequenceEqual(rom.AsSpan(header + page * 0x4000, 0x4000)), $"ROM page {page}");
        var source = RoundTrip(image).Source;
        Check(source.Contains($"ROM page {page} of 3"), "ROM page description");
        if (page == 1) Check(source.Contains("LC000:") && source.Contains("JP     LC000"), "label in a ROM page");
    }
    Check(InputImage.Read(rom, InputFormat.Rom, 0x4000, 2).Origin == 0x4000, "ROM page at another address");
    Reject(() => InputImage.Read(rom, InputFormat.Rom), "--page");
    Reject(() => InputImage.Read(rom, InputFormat.Rom, page: 3), "does not exist");
}
Reject(() => InputImage.RomLayout(0x4000 + 1), "16 KiB pages");
Reject(() => InputImage.Read(new byte[0x4000], InputFormat.Raw, 0x1000, 0), "--page");
Reject(() => InputImage.Read([1, 2], InputFormat.Raw), "start address");
Reject(() => InputImage.Read([1, 2], InputFormat.Raw, 0xffff), "fit");
Check(InputImage.Guess("a.HEX") == InputFormat.IntelHex && InputImage.Guess("a.ihx") == InputFormat.IntelHex &&InputImage.Guess("PC-G850.rom") == InputFormat.Rom && InputImage.Guess("a.bin") == InputFormat.Raw, "format from the name");

Console.WriteLine($"PASS: {checks} checks");
