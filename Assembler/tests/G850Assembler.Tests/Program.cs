using G850Assembler;

var assembler = new Assembler(); int passed = 0;
void Check(bool condition, string message) { if (!condition) throw new Exception(message); passed++; }
byte[] Assemble(string source) => assembler.AssembleText(source).Binary;
void Golden(string source, string hex, int org = 0x1000)
{
    byte[] actual = Assemble($"ORG ${org:X4}\n{source}");
    Check(Convert.ToHexString(actual) == hex.Replace(" ", "").ToUpperInvariant(), $"{source}: expected {hex}, got {Convert.ToHexString(actual)}");
}
void Reject(string source, string message)
{
    try { assembler.AssembleText(source); } catch (AssemblyException e) { Check(e.Message.Contains(message, StringComparison.OrdinalIgnoreCase), $"Wrong diagnostic for {source}: {e.Message}"); return; }
    throw new Exception($"Expected rejection: {source}");
}

// Independent table of the Z80 main page (Zilog Z80 CPU User Manual), written out rather than worked out from the bit fields.
// n = $12, nn = $3456, e = $1014 (a relative jump at 1000h to 1014h is 12h). CB, DD, ED, FD are prefixes.
string[] main =
[
    "NOP","LD BC,nn","LD (BC),A","INC BC","INC B","DEC B","LD B,n","RLCA","EX AF,AF'","ADD HL,BC","LD A,(BC)","DEC BC","INC C","DEC C","LD C,n","RRCA",
    "DJNZ e","LD DE,nn","LD (DE),A","INC DE","INC D","DEC D","LD D,n","RLA","JR e","ADD HL,DE","LD A,(DE)","DEC DE","INC E","DEC E","LD E,n","RRA",
    "JR NZ,e","LD HL,nn","LD (nn),HL","INC HL","INC H","DEC H","LD H,n","DAA","JR Z,e","ADD HL,HL","LD HL,(nn)","DEC HL","INC L","DEC L","LD L,n","CPL",
    "JR NC,e","LD SP,nn","LD (nn),A","INC SP","INC (HL)","DEC (HL)","LD (HL),n","SCF","JR C,e","ADD HL,SP","LD A,(nn)","DEC SP","INC A","DEC A","LD A,n","CCF",
    "LD B,B","LD B,C","LD B,D","LD B,E","LD B,H","LD B,L","LD B,(HL)","LD B,A","LD C,B","LD C,C","LD C,D","LD C,E","LD C,H","LD C,L","LD C,(HL)","LD C,A",
    "LD D,B","LD D,C","LD D,D","LD D,E","LD D,H","LD D,L","LD D,(HL)","LD D,A","LD E,B","LD E,C","LD E,D","LD E,E","LD E,H","LD E,L","LD E,(HL)","LD E,A",
    "LD H,B","LD H,C","LD H,D","LD H,E","LD H,H","LD H,L","LD H,(HL)","LD H,A","LD L,B","LD L,C","LD L,D","LD L,E","LD L,H","LD L,L","LD L,(HL)","LD L,A",
    "LD (HL),B","LD (HL),C","LD (HL),D","LD (HL),E","LD (HL),H","LD (HL),L","HALT","LD (HL),A","LD A,B","LD A,C","LD A,D","LD A,E","LD A,H","LD A,L","LD A,(HL)","LD A,A",
    "ADD A,B","ADD A,C","ADD A,D","ADD A,E","ADD A,H","ADD A,L","ADD A,(HL)","ADD A,A","ADC A,B","ADC A,C","ADC A,D","ADC A,E","ADC A,H","ADC A,L","ADC A,(HL)","ADC A,A",
    "SUB B","SUB C","SUB D","SUB E","SUB H","SUB L","SUB (HL)","SUB A","SBC A,B","SBC A,C","SBC A,D","SBC A,E","SBC A,H","SBC A,L","SBC A,(HL)","SBC A,A",
    "AND B","AND C","AND D","AND E","AND H","AND L","AND (HL)","AND A","XOR B","XOR C","XOR D","XOR E","XOR H","XOR L","XOR (HL)","XOR A",
    "OR B","OR C","OR D","OR E","OR H","OR L","OR (HL)","OR A","CP B","CP C","CP D","CP E","CP H","CP L","CP (HL)","CP A",
    "RET NZ","POP BC","JP NZ,nn","JP nn","CALL NZ,nn","PUSH BC","ADD A,n","RST $00","RET Z","RET","JP Z,nn","CB","CALL Z,nn","CALL nn","ADC A,n","RST $08",
    "RET NC","POP DE","JP NC,nn","OUT (n),A","CALL NC,nn","PUSH DE","SUB n","RST $10","RET C","EXX","JP C,nn","IN A,(n)","CALL C,nn","DD","SBC A,n","RST $18",
    "RET PO","POP HL","JP PO,nn","EX (SP),HL","CALL PO,nn","PUSH HL","AND n","RST $20","RET PE","JP (HL)","JP PE,nn","EX DE,HL","CALL PE,nn","ED","XOR n","RST $28",
    "RET P","POP AF","JP P,nn","DI","CALL P,nn","PUSH AF","OR n","RST $30","RET M","LD SP,HL","JP M,nn","EI","CALL M,nn","FD","CP n","RST $38",
];
// The ED page: everything the Zilog manual documents, and IN F,(C) / OUT (C),0, which every Z80 runs.
var ed = new Dictionary<int, string>
{
    [0x40]="IN B,(C)",[0x41]="OUT (C),B",[0x42]="SBC HL,BC",[0x43]="LD (nn),BC",[0x44]="NEG",[0x45]="RETN",[0x46]="IM 0",[0x47]="LD I,A",
    [0x48]="IN C,(C)",[0x49]="OUT (C),C",[0x4A]="ADC HL,BC",[0x4B]="LD BC,(nn)",[0x4D]="RETI",[0x4F]="LD R,A",
    [0x50]="IN D,(C)",[0x51]="OUT (C),D",[0x52]="SBC HL,DE",[0x53]="LD (nn),DE",[0x56]="IM 1",[0x57]="LD A,I",
    [0x58]="IN E,(C)",[0x59]="OUT (C),E",[0x5A]="ADC HL,DE",[0x5B]="LD DE,(nn)",[0x5E]="IM 2",[0x5F]="LD A,R",
    [0x60]="IN H,(C)",[0x61]="OUT (C),H",[0x62]="SBC HL,HL",[0x67]="RRD",[0x68]="IN L,(C)",[0x69]="OUT (C),L",[0x6A]="ADC HL,HL",[0x6F]="RLD",
    [0x70]="IN F,(C)",[0x71]="OUT (C),0",[0x72]="SBC HL,SP",[0x73]="LD (nn),SP",[0x78]="IN A,(C)",[0x79]="OUT (C),A",[0x7A]="ADC HL,SP",[0x7B]="LD SP,(nn)",
    [0xA0]="LDI",[0xA1]="CPI",[0xA2]="INI",[0xA3]="OUTI",[0xA8]="LDD",[0xA9]="CPD",[0xAA]="IND",[0xAB]="OUTD",
    [0xB0]="LDIR",[0xB1]="CPIR",[0xB2]="INIR",[0xB3]="OTIR",[0xB8]="LDDR",[0xB9]="CPDR",[0xBA]="INDR",[0xBB]="OTDR",
};
string Fill(string text) => text.Replace("(nn)", "($3456)").Replace(",nn", ",$3456").Replace(" nn", " $3456").Replace("(n)", "($12)").Replace(",n", ",$12").Replace(" n", " $12").Replace(",e", ",$1014").Replace(" e", " $1014");
for (int op = 0; op < 256; op++)
{
    if (main[op] is "CB" or "DD" or "ED" or "FD") continue;
    string operands = main[op].Contains("nn") ? "5634" : main[op].EndsWith(",n") || main[op].EndsWith(" n") || main[op].Contains("(n)") ? "12" : main[op].EndsWith(" e") || main[op].EndsWith(",e") ? "12" : "";
    Golden(Fill(main[op]), $"{op:X2}{operands}");
}
foreach (var (op, text) in ed) Golden(Fill(text), $"ED{op:X2}{(text.Contains("nn") ? "5634" : "")}");

// The CB page is regular: rotations and shifts, then BIT, RES, SET, each over B C D E H L (HL) A.
string[] r8 = ["B", "C", "D", "E", "H", "L", "(HL)", "A"], rot = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"];
for (int op = 0; op < 256; op++)
{
    string head = op < 0x40 ? rot[op >> 3] + " " : $"{new[] { "", "BIT", "RES", "SET" }[op >> 6]} {(op >> 3) & 7},";
    Golden(head + r8[op & 7], $"CB{op:X2}");
    if ((op & 7) == 6) { Golden(head + "(IX+5)", $"DDCB05{op:X2}"); Golden(head + "(IY-2)", $"FDCBFE{op:X2}"); }
    // Undocumented: the result is also copied to a register.
    else if (op is < 0x40 or >= 0x80) Golden(head + "(IX+5)," + r8[op & 7], $"DDCB05{op:X2}");
}

// Index registers (Zilog manual, and the undocumented halves IXH IXL IYH IYL).
foreach (var (src, hex) in new (string, string)[]
{
    ("LD IX,$3456","DD215634"),("LD IY,$3456","FD215634"),("LD ($3456),IX","DD225634"),("LD IX,($3456)","DD2A5634"),
    ("INC IX","DD23"),("DEC IY","FD2B"),("ADD IX,BC","DD09"),("ADD IX,DE","DD19"),("ADD IX,IX","DD29"),("ADD IY,IY","FD29"),("ADD IX,SP","DD39"),
    ("INC (IX+5)","DD3405"),("DEC (IY-1)","FD35FF"),("LD (IX+5),$12","DD360512"),("LD (IX),$12","DD360012"),
    ("LD B,(IX+5)","DD4605"),("LD (IY+127),A","FD777F"),("LD A,(IX-128)","DD7E80"),("LD H,(IX+1)","DD6601"),("LD (IX+1),L","DD7501"),
    ("ADD A,(IX+5)","DD8605"),("SUB (IY+5)","FD9605"),("CP (IX+5)","DDBE05"),("AND (IX)","DDA600"),
    ("POP IX","DDE1"),("PUSH IY","FDE5"),("EX (SP),IX","DDE3"),("JP (IX)","DDE9"),("JP (IY)","FDE9"),("LD SP,IX","DDF9"),
    ("INC IXH","DD24"),("DEC IXL","DD2D"),("LD IXH,$12","DD2612"),("LD IYL,$12","FD2E12"),("LD B,IXH","DD44"),("LD IXL,A","DD6F"),
    ("LD IXH,IXL","DD65"),("LD IYL,IYH","FD6C"),("ADD A,IXH","DD84"),("CP IYL","FDBD"),
    // Other ways of writing the same thing.
    ("SUB A,B","90"),("ADD B","80"),("CP A,$12","FE12"),("EX AF,AF","08"),("SL1 B","CB30"),("IN (C)","ED70"),("LD A, ( IX + 5 )","DD7E05"),
    ("LD A,(1+2)*3","3E09"),("LD A,(3)","3A0300"),("LD HL,(2+3)*4","211400"),("JP $","C30010"),("JR $","18FE"),("DJNZ $+2","1000"),
    ("LD A,'A'","3E41"),("LD A,0FFh","3EFF"),("LD A,&HFF","3EFF"),("LD A,0b101","3E05"),("LD A,-1","3EFF"),("LD HL,-1","21FFFF"),
    ("LD A,LOW($1234)","3E34"),("LD A,HIGH($1234)","3E12"),("RST 38h","FF"),("RST 0","C7"),
})
    Golden(src, hex);
// JR wraps around the 64 KiB address space.
Golden("JR $0002", "1802", 0xfffe); Golden("JR $FFF0", "18EE", 0x0000);

// Data and directives.
Golden("DB 1,2,\"AB\",'C'\nDW $1234,label\nlabel: DS 3,$FF\nDEFM \"x\"", "010241424334120910FFFFFF78");
Golden("DEFB \"ｱｲ\",\"\\x80\"", "B1B280");
Golden("COUNT EQU 5\nLD B,COUNT*2\nVALUE = COUNT+1\nLD C,VALUE", "060A0E06");
Golden("LD HL,later\nlater: NOP", "21031000");
Golden("NOP\nALIGN 4\nNOP", "0000000000");
Check(assembler.AssembleText("ORG $100\nNOP\nORG $110\nNOP").Binary.Length == 0x11, "gap between ORG is filled");
Check(assembler.AssembleText("ORG $100\nNOP\nORG $110\nNOP").IntelHex() == string.Join(Environment.NewLine, ":0101000000FE", ":0101100000EE", ":00000001FF", ""), "Intel HEX leaves out the gap");
// END address: kept as Start, and written as a type 05 record only when asked for (the monitor's R refuses it).
var started = assembler.AssembleText("ORG $100\nDB 1\nstart: NOP\nEND start");
Check(started.Start == 0x101 && started.StartError == null, "END address is the start");
Check(started.IntelHex() == string.Join(Environment.NewLine, ":020100000100FC", ":00000001FF", ""), "no start record unless asked for");
Check(started.IntelHex(true) == string.Join(Environment.NewLine, ":020100000100FC", ":0400000500000101F5", ":00000001FF", ""), "start record (type 05)");
Check(assembler.AssembleText("ORG $100\nNOP\nEND").Start == null && assembler.AssembleText("ORG $100\nNOP\nEND").IntelHex(true) == string.Join(Environment.NewLine, ":0101000000FE", ":00000001FF", ""), "END without an address");
var unknownEnd = assembler.AssembleText("ORG $100\nNOP\nEND nowhere");
Check(unknownEnd.Start == null && unknownEnd.StartError != null && unknownEnd.StartError.Contains("nowhere"), "a mistake in the END address is kept, not thrown");
Check(assembler.AssembleText("ORG $100\nNOP\nEND $12345").StartError != null, "END address outside 0000h..FFFFh");
Check(assembler.AssembleText("ORG $100\nstart: NOP").SymbolText().StartsWith("start EQU $0100"), "symbol table");
Check(assembler.AssembleText("ORG $100\nNOP").ListingText().Contains("0100     00"), "listing");
Check(Assembler.ParseAddress("C000") == 0xC000 && Assembler.ParseAddress("&HC000") == 0xC000 && Assembler.ParseAddress("0C000h") == 0xC000, "addresses");

// Errors.
Reject("LD (HL),(HL)", "memory");
Reject("LD H,IXL", "H/L");
Reject("LD IXH,IYL", "IX and IY");
Reject("LD IXH,(IX+1)", "IXH");
Reject("C EQU 5\nLD A,C", "register");
Reject("I: NOP\nLD A,I", "register");
try { assembler.AssembleText("NOP\n", new AssemblerOptions { Defines = new Dictionary<string, long> { ["HL"] = 1 } }); throw new Exception("-D HL"); }
catch (AssemblyException e) { Check(e.Message.Contains("Invalid symbol"), e.Message); }
Reject("LD A,(IX+128)", "displacement");
Reject("ORG $1000\nJR $1100", "out of range");
Reject("RST 3", "RST");
Reject("IM 3", "Interrupt mode");
Reject("BIT 8,A", "Bit number");
Reject("EX DE,IX", "Invalid operands");
Reject("ADD IX,HL", "Invalid operands");
Reject("ADC IX,BC", "Invalid operands");
Reject("ADD B,C", "Invalid operands");
Reject("OUT (C),1", "OUT (C)");
Reject("JP (IX+1)", "Invalid operands");
Reject("JR PO,$", "condition");
Reject("RLC IXH", "Invalid operands");
Reject("BIT 0,(IX+1),A", "operand");
Reject("SET 0,B,A", "Invalid operands");
Reject("LD A,(B)", "indirect");
Reject("LD A,256", "outside");
Reject("PUSH SP", "Invalid operands");
Reject("FOO A", "Unknown instruction");
Reject("LD A,undefined", "Undefined symbol");
Reject("x: NOP\nx: NOP", "Duplicate");
Reject("ORG $FFFF\nLD HL,0", "16-bit");
Reject("ORG $100\nNOP\nORG $100\nNOP", "Overlapping");
Reject("DB \"あ\"", "not a character");
Reject("ORG $10000", "outside");

// The built-in assembler's syntax (--syntax builtin): the bytes the PC-G850V ROM's assembler made of the same lines
// (the lines and bytes come from tries in the emulator; docs/tools/33_BUILTIN_ASM.md).
var builtinSyntax = new AssemblerOptions { Syntax = SourceSyntax.Builtin };
AssemblyResult Builtin(string source) => assembler.AssembleText(source, builtinSyntax);
void BuiltinGolden(string source, string hex, int origin = 0x100)
{
    var result = Builtin(source);
    Check(Convert.ToHexString(result.Binary) == hex.Replace(" ", "").ToUpperInvariant() && result.Origin == origin, $"builtin {source.Replace("\n", " / ")}: expected {hex} at {origin:X4}, got {Convert.ToHexString(result.Binary)} at {result.Origin:X4}");
}
void BuiltinReject(string source, string message)
{
    try { Builtin(source); } catch (AssemblyException e) { Check(e.Message.Contains(message, StringComparison.OrdinalIgnoreCase), $"Wrong diagnostic for builtin {source}: {e.Message}"); return; }
    throw new Exception($"Expected rejection (builtin): {source}");
}
// The example of the manual (docs/manual/10_ASSEMBLER.md 10.1), with and without line numbers.
string sumNumbered = "10 ORG 0100H\n20START: LD B,10\n30 XOR A\n40LOOP: ADD A,B\n50 DJNZ LOOP\n60 LD (RESULT),A\n70 RET\n80RESULT: DB 0\n90 END\n";
BuiltinGolden(sumNumbered, "060AAF8010FD320A01C900");
BuiltinGolden(" ORG 0100H\nSTART: LD B,10\n XOR A\nLOOP: ADD A,B\n DJNZ LOOP\n LD (RESULT),A\n RET\nRESULT: DB 0\n END\n", "060AAF8010FD320A01C900");
var sum = Builtin(sumNumbered);
Check(sum.Symbols["START"] == 0x100 && sum.Symbols["LOOP"] == 0x103 && sum.Symbols["RESULT"] == 0x10A && sum.Symbols.Count == 3, "builtin labels");
Check(sum.Start == 0x100 && sum.Syntax == SourceSyntax.Builtin, "builtin start: the first byte");
Check(sum.Listing.First(l => l.Bytes.Length > 0).Source.Number == 2, "builtin listing lines are the file's lines");
// No ORG: 0100H. A label alone, a comment, a blank after the number, small letters.
BuiltinGolden("5;comment\n6 \n10 ORG 0100H\n20START:\n30 LD B,10\n40lbl: ret\n50 JP LBL\n60 JP start\n", "060AC9C30201C30001");
BuiltinGolden("10 NOP\n", "00");
// Numbers, signs, left to right, 16 bits that wrap, signed division.
BuiltinGolden("20 DB 0B\n30 DB 1BH\n40 DB 101B\n50 DB 0FFH\n80 DB 1010b\n90 db 0ffh\n", "001B05FF0AFF");
BuiltinGolden("10 DB 2*-3\n20 DB -2*3\n30 DW -1/2\n40 DW 0-1/2\n50 DW 65535/2\n60 DW -6/-2\n70 DB +5\n80 DB 2--3\n90 DW 7/2*2\n", "FAFA0000000000000300050506 00");
BuiltinGolden("10 DW 65535\n20 DW 0FFFFH\n50 DW 0-65535\n60 DB 'AB'-'A'\n70 DW -32768/-1\n80 DW 7FFFH*2\n90 DW 0-7/2\n", "FFFFFFFF010001 0080FEFF FDFF");
BuiltinGolden("10 LD A,(IX+256)\n30 JP 65535+2\n40 LD A,-129\n50 DW 300*300\n70 DS 2\n80 DEFS 1\n90 DEFM 'A'\n100 DEFW 1\n110 DEFB 2\n120 DM 'Z'\n", "DD7E00C301003E7F905F00000041010002 5A");
BuiltinGolden("10 LD A,4142H\n20 DB 4142H\n30 DB 256\n40 DB -1\n50 DB 100/7\n60 LD A,(IX+200)\n70 DB 2+3*4\n80 DB 10-2*3\n", "3E424200FF0EDD7EC81418");
// Strings: alone in DB its characters, else a value of 1 or 2 characters; '' is a quote.
BuiltinGolden("10 DB 'AB'+1\n20 LD A,'AB'\n40 DB ''''\n50 DB 'A;B'\n60 DB 'AB',1,'C'\n70 DW 'A'\n80 DB 'a'\n90 LD HL,'AB'\n100 DW 'AB','CD',5678H\n110 DB ''\n120 DB 'ｱｲ'\n", "433E42274 13B42414201434100612142414241444378 5600B1B2");
// Operands, spaces, tabs, labels with @ ? [ ] _, names of instructions as labels.
// No escapes in the built-in syntax's strings: '\' is the one character, in parentheses too.
BuiltinGolden("10 LD A,(';')\n20 LD A,('\\')\n", "3A3B003A5C00");
BuiltinGolden("10 LD A, B\n20 LD A , B\n30 DB 1 + 2\n40\tLD\tA,C\n50LBL :NOP\n60LB2:NOP\n70 LD A,(LB2+1)\n80 LD A,(2+3)\n", "7878037900003A06013A0500");
BuiltinGolden("10NOP: NOP\n20LD: NOP\n50A1: NOP\n60@?[]_: NOP\n70 JP @?[]_\n100END: NOP\n110ORG: NOP\n120DB: NOP\n", "00000000C303010000 00");
BuiltinGolden("10 LD A,(IX)\n20 JP (IX)\n40 IN A,(C)\n50 OUT (C),A\n60 IN A,(10H)\n70 OUT (11H),A\n90 LD (IY+-3),5\n", "DD7E00DDE9ED78ED79DB10D311FD36FD05");
BuiltinGolden("10 RST 38H\n20 IM 2\n30 RST 8\n40 IM 1\n50 EX AF,AF'\n60 LD A,(IX-5)\n70 OR (HL)\n80 SBC HL,DE\n90 ADC A,(IY+1)\n100 RL (IX+2)\n110 SET 1,(IY-1)\n", "FFED5ECFED5608DD7EFBB6ED52FD8E01DDCB0216FDCBFFCE");
// The first pass: EQU, ORG and DS with names further on take them as 0 (and say so); the labels keep the first pass's addresses.
var forward = Builtin("10 DW VAL,X2,Z3,W4\n20VAL EQU X2+1\n30X2 EQU LBL\n40LBL: NOP\n50Z3 EQU W4*2\n60W4 EQU 7\n70 DW VAL,X2,Z3,W4\n");
Check(Convert.ToHexString(forward.Binary) == "0100000000000700" + "00" + "0100000000000700", $"builtin forward EQU: {Convert.ToHexString(forward.Binary)}");
Check(forward.Warnings.Count == 3 && forward.Warnings[0].Contains("X2"), $"builtin forward warnings: {string.Join(" | ", forward.Warnings)}");
BuiltinGolden("10 DS LEN\n20 NOP\n30LEN EQU 3\n40LB: DW LB\n", "000000000101");
BuiltinGolden("10 ORG BASE\n20 NOP\n30BASE EQU 200H\n40 DW BASE\n", "000002", 0x200);
BuiltinGolden("10 LD A,(IX+LB)\n80LB EQU 3\n", "DD7E03");
// ORG goes on, never back; the gap keeps what is in memory (not in the HEX), END ends the source.
var gap = Builtin("10 NOP\n20 ORG 104H\n30 NOP\n40 END\n50 DB 2\n");
Check(Convert.ToHexString(gap.Binary) == "0000000000" && gap.IntelHex() == string.Join(Environment.NewLine, ":0101000000FE", ":0101040000FA", ":00000001FF", ""), "builtin ORG and END");
// Auto: every line numbered, or a comment "; syntax: builtin".
var auto = new AssemblerOptions { Syntax = SourceSyntax.Auto };
Check(assembler.AssembleText(sumNumbered, auto).Syntax == SourceSyntax.Builtin, "auto: numbered lines");
Check(assembler.AssembleText("; syntax: builtin\n ORG 0100H\n DB 1010B\n", auto).Binary.SequenceEqual(new byte[] { 0x0a }), "auto: the comment");
Check(assembler.AssembleText("        ORG $100\n        NOP\n", auto).Syntax == SourceSyntax.G850asm, "auto: g850asm");
Check(BuiltinSyntax.Detect(["10 ; syntax: g850asm", "20 NOP"]) == SourceSyntax.G850asm, "auto: the comment for g850asm");
// What the machine does not take (its messages: docs/manual/10_ASSEMBLER.md 10.6).
BuiltinReject("10 DB 12B\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 DW 70000\n", "65535");
BuiltinReject("10 DW 10000H\n", "65535");
BuiltinReject("10 DB FFH\n", "UNDEFINED SYMBOL");
BuiltinReject("10 DW 'ABC'\n", "QUESTIONABLE OPERAND (4)");
BuiltinReject("10 DB 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456'\n", "32");
BuiltinReject("10 DW 'A''\n", "FORMAT ERROR (6)");
BuiltinReject("10 BIT 8,A\n", "Bit number");
BuiltinReject("10 RST 1\n", "RST");
BuiltinReject("10 IM 3\n", "Interrupt mode");
BuiltinReject("10 EX AF,AF\n", "AF'");
BuiltinReject("10 IN (C)\n", "IN (C)");
BuiltinReject("10 IN F,(C)\n", "IN F");
BuiltinReject("10 OUT (C),0\n", "OUT (C)");
BuiltinReject("10 SLL B\n", "OPECODE ERROR");
BuiltinReject("10 LD A,IXH\n", "Undefined symbol: IXH");
BuiltinReject("10 SUB A,B\n", "one operand");
BuiltinReject("10 ADD B\n", "two operands");
BuiltinReject("10 CP A,5\n", "one operand");
BuiltinReject("10 EX HL,DE\n", "Invalid operands");
BuiltinReject("10 DB 5%2\n", "FORMAT ERROR (1)");
BuiltinReject("10 DB 1<<2\n", "FORMAT ERROR (1)");
BuiltinReject("10 DB 3&1\n", "FORMAT ERROR (1)");
BuiltinReject("10 LD A,#5\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 DB $\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 DB (2+3)\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 DB \"AB\"\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 DB &H10\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 LD HL,(2+3)*2\n", "QUESTIONABLE OPERAND (6)");
BuiltinReject("10 INCLUDE 'A'\n", "OPECODE ERROR");
BuiltinReject("10 BYTE 1\n", "OPECODE ERROR");
BuiltinReject("10X = 5\n", "FORMAT ERROR (4)");
BuiltinReject("10ABCDEFG: NOP\n", "FORMAT ERROR (5)");
BuiltinReject("10Y: EQU 5\n", "FORMAT ERROR (4)");
BuiltinReject("10 EQU 5\n", "FORMAT ERROR (4)");
BuiltinReject("10ST: ORG 200H\n", "FORMAT ERROR (4)");
BuiltinReject("10LBL: END\n", "FORMAT ERROR (4)");
BuiltinReject("10 END START\n", "FORMAT ERROR (3)");
BuiltinReject("10 DS 3,0FFH\n", "FORMAT ERROR (1)");
BuiltinReject("10AF: NOP\n", "FORMAT ERROR (4)");
BuiltinReject("10C: NOP\n", "FORMAT ERROR (4)");
BuiltinReject("10IX: NOP\n", "FORMAT ERROR (4)");
BuiltinReject("10NZ: NOP\n", "FORMAT ERROR (4)");
BuiltinReject("30RET\n", "FORMAT ERROR (4)");
BuiltinReject("100Y DB 1\n", "FORMAT ERROR (4)");
BuiltinReject("20 START: LD B,10\n", "OPECODE ERROR");
BuiltinReject("10LBL: NOP\n20LBL: NOP\n", "MULTI DEFINE SYMBOL");
BuiltinReject("10 ORG 0\n", "QUESTIONABLE OPERAND (3)");
BuiltinReject("10 NOP\n20 ORG 200H\n30 NOP\n40 ORG 180H\n", "QUESTIONABLE OPERAND (3)");
BuiltinReject("10 ORG 100H\n20 JR LBL\n30 DS 200\n40LBL: NOP\n", "Relative jump");
BuiltinReject("10 DB 1/0\n", "QUESTIONABLE OPERAND (5)");
BuiltinReject("10 NOP\n5 NOP\n", "rise");
BuiltinReject("65280 NOP\n", "LINE NO. ERROR");
BuiltinReject(" NOP\nNOP\n", "FORMAT ERROR (4)");
try { assembler.AssembleText("10 NOP\n", new AssemblerOptions { Syntax = SourceSyntax.Builtin, Defines = new Dictionary<string, long> { ["X"] = 1 } }); throw new Exception("-D with builtin"); }
catch (AssemblyException e) { Check(e.Message.Contains("-D"), "-D is not for builtin"); }

Console.WriteLine($"PASS: {passed} checks");
