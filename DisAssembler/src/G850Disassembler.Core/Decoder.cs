using G850Assembler;

namespace G850Disassembler;

public sealed record DecodedLine(int Address, byte[] Bytes, string Mnemonic, string[] Operands, string Note = "", int? BranchTarget = null)
{
    public bool IsData => Mnemonic == "DB";
}

/// <summary>
/// Z80 decoding by the fields of the opcode, x = bits 7-6, y = bits 5-3 (p = y/2, q = y%2), z = bits 2-0.
/// Every line it makes is checked by the assembler: a line that does not give back the same bytes becomes DB.
/// </summary>
internal sealed class Decoder(byte[] data, int origin)
{
    private static readonly string[] R = ["B", "C", "D", "E", "H", "L", "(HL)", "A"];
    private static readonly string[] RP = ["BC", "DE", "HL", "SP"];
    private static readonly string[] RP2 = ["BC", "DE", "HL", "AF"];
    private static readonly string[] CC = ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"];
    private static readonly string[] Rot = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"];
    private static readonly string[] Fixed7 = ["RLCA", "RRCA", "RLA", "RRA", "DAA", "CPL", "SCF", "CCF"];
    private static readonly string[,] Block = { { "LDI", "CPI", "INI", "OUTI" }, { "LDD", "CPD", "IND", "OUTD" }, { "LDIR", "CPIR", "INIR", "OTIR" }, { "LDDR", "CPDR", "INDR", "OTDR" } };
    private sealed class EndOfInput : Exception;
    private sealed class InvalidEncoding(string message) : Exception(message);
    private int cursor, start, prefix;

    private static string Hex(int n, int width = 2) => "$" + n.ToString("X" + width);
    private static bool IsIndex(int op) => op is 0xdd or 0xfd;
    private int Byte() => cursor < data.Length ? data[cursor++] : throw new EndOfInput();
    private string Imm8() => Hex(Byte());
    private string Imm16() { int lo = Byte(); return Hex(lo | Byte() << 8, 4); }
    private string Mem16() => "(" + Imm16() + ")";
    private string Index => prefix == 0xdd ? "IX" : "IY";
    private string HL => prefix == 0 ? "HL" : Index;
    private string Rp(int p) => p == 2 ? HL : RP[p];
    private string Rp2(int p) => p == 2 ? HL : RP2[p];
    private string Indexed(int d) => $"({Index}{(d < 0 ? "-" : "+")}{Hex(Math.Abs(d))})";
    /// <summary>An 8-bit operand. With an index prefix (HL) is (IX+d), whose d is the next byte; H and L are IXH and IXL unless the instruction also has (IX+d).</summary>
    private string Reg(int code, bool memory)
    {
        if (prefix == 0) return R[code];
        if (code == 6) return Indexed((sbyte)Byte());
        if (code is 4 or 5 && !memory) return Index + (code == 4 ? "H" : "L");
        return R[code];
    }
    private DecodedLine Line(string m, params string[] args) => new(origin + start, data[start..cursor], m, args);
    private DecodedLine Jump(string m, string? condition, int target)
    {
        var line = condition == null ? Line(m, Hex(target, 4)) : Line(m, condition, Hex(target, 4));
        return line with { BranchTarget = target };
    }
    private DecodedLine Absolute(string m, string? condition) { int lo = Byte(); return Jump(m, condition, lo | Byte() << 8); }
    private DecodedLine Relative(string m, string? condition)
    {
        int d = (sbyte)Byte();
        return Jump(m, condition, (origin + cursor + d) & 0xffff);
    }

    private DecodedLine DecodeAt(int offset)
    {
        start = offset; cursor = offset; prefix = 0;
        int op = Byte();
        if (IsIndex(op))
        {
            prefix = op; op = Byte();
            if (IsIndex(op) || op == 0xed) throw new InvalidEncoding("index prefix without effect");
        }
        if (op == 0xcb) return prefix == 0 ? Cb() : IndexedCb();
        if (op == 0xed) return Ed();
        return Main(op);
    }
    private DecodedLine Main(int op)
    {
        int x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
        switch (x)
        {
            case 0:
                switch (z)
                {
                    case 0: return y switch { 0 => Line("NOP"), 1 => Line("EX", "AF", "AF'"), 2 => Relative("DJNZ", null), 3 => Relative("JR", null), _ => Relative("JR", CC[y - 4]) };
                    case 1: return q == 0 ? Line("LD", Rp(p), Imm16()) : Line("ADD", HL, Rp(p));
                    case 2:
                        return (q, p) switch
                        {
                            (0, 0) => Line("LD", "(BC)", "A"), (0, 1) => Line("LD", "(DE)", "A"), (0, 2) => Line("LD", Mem16(), HL), (0, _) => Line("LD", Mem16(), "A"),
                            (_, 0) => Line("LD", "A", "(BC)"), (_, 1) => Line("LD", "A", "(DE)"), (_, 2) => Line("LD", HL, Mem16()), _ => Line("LD", "A", Mem16()),
                        };
                    case 3: return Line(q == 0 ? "INC" : "DEC", Rp(p));
                    case 4: return Line("INC", Reg(y, y == 6));
                    case 5: return Line("DEC", Reg(y, y == 6));
                    case 6: { string target = Reg(y, y == 6); return Line("LD", target, Imm8()); }
                    default: return Line(Fixed7[y]);
                }
            case 1:
            {
                if (y == 6 && z == 6) return Line("HALT");
                bool memory = y == 6 || z == 6;
                string target = Reg(y, memory); return Line("LD", target, Reg(z, memory));
            }
            case 2: return Alu(y, Reg(z, z == 6));
            default:
                switch (z)
                {
                    case 0: return Line("RET", CC[y]);
                    case 1: return q == 0 ? Line("POP", Rp2(p)) : p switch { 0 => Line("RET"), 1 => Line("EXX"), 2 => Line("JP", "(" + HL + ")"), _ => Line("LD", "SP", HL) };
                    case 2: return Absolute("JP", CC[y]);
                    case 3:
                        return y switch
                        {
                            0 => Absolute("JP", null), 2 => Line("OUT", "(" + Imm8() + ")", "A"), 3 => Line("IN", "A", "(" + Imm8() + ")"),
                            4 => Line("EX", "(SP)", HL), 5 => Line("EX", "DE", "HL"), 6 => Line("DI"), 7 => Line("EI"),
                            _ => throw new InvalidEncoding("CB prefix"),
                        };
                    case 4: return Absolute("CALL", CC[y]);
                    case 5: return q == 0 ? Line("PUSH", Rp2(p)) : p == 0 ? Absolute("CALL", null) : throw new InvalidEncoding("prefix");
                    case 6: return Alu(y, Imm8());
                    default: return Line("RST", Hex(y * 8));
                }
        }
    }
    private DecodedLine Alu(int y, string source) => y switch
    {
        0 => Line("ADD", "A", source), 1 => Line("ADC", "A", source), 2 => Line("SUB", source), 3 => Line("SBC", "A", source),
        4 => Line("AND", source), 5 => Line("XOR", source), 6 => Line("OR", source), _ => Line("CP", source),
    };
    private DecodedLine Cb()
    {
        int op = Byte(), x = op >> 6, y = (op >> 3) & 7, z = op & 7;
        return x switch { 0 => Line(Rot[y], R[z]), 1 => Line("BIT", y.ToString(), R[z]), 2 => Line("RES", y.ToString(), R[z]), _ => Line("SET", y.ToString(), R[z]) };
    }
    /// <summary>DD CB d op: the displacement comes before the opcode. Other registers than (HL) also get a copy of the result (undocumented).</summary>
    private DecodedLine IndexedCb()
    {
        string memory = Indexed((sbyte)Byte());
        int op = Byte(), x = op >> 6, y = (op >> 3) & 7, z = op & 7;
        string[] copy = z == 6 || x == 1 ? [] : [R[z]];
        return x switch
        {
            0 => Line(Rot[y], [memory, .. copy]),
            1 => Line("BIT", y.ToString(), memory),
            2 => Line("RES", [y.ToString(), memory, .. copy]),
            _ => Line("SET", [y.ToString(), memory, .. copy]),
        };
    }
    private DecodedLine Ed()
    {
        int op = Byte(), x = op >> 6, y = (op >> 3) & 7, z = op & 7, p = y >> 1, q = y & 1;
        if (x == 2 && z <= 3 && y >= 4) return Line(Block[y - 4, z]);
        if (x != 1) throw new InvalidEncoding("undefined ED opcode");
        switch (z)
        {
            case 0: return y == 6 ? Line("IN", "F", "(C)") : Line("IN", R[y], "(C)");
            case 1: return y == 6 ? Line("OUT", "(C)", "0") : Line("OUT", "(C)", R[y]);
            case 2: return Line(q == 0 ? "SBC" : "ADC", "HL", RP[p]);
            case 3: return q == 0 ? Line("LD", Mem16(), RP[p]) : Line("LD", RP[p], Mem16());
            case 4: return Line("NEG");
            case 5: return Line(y == 1 ? "RETI" : "RETN");
            case 6: return Line("IM", new[] { "0", "0", "1", "2", "0", "0", "1", "2" }[y]);
            default:
                return y switch
                {
                    0 => Line("LD", "I", "A"), 1 => Line("LD", "R", "A"), 2 => Line("LD", "A", "I"), 3 => Line("LD", "A", "R"),
                    4 => Line("RRD"), 5 => Line("RLD"), _ => throw new InvalidEncoding("undefined ED opcode"),
                };
        }
    }

    private static bool Matches(DecodedLine line)
    {
        try { return Assembler.EncodeInstruction(line.Mnemonic, line.Operands, line.Address).AsSpan().SequenceEqual(line.Bytes); }
        catch (AssemblyException) { return false; }
    }
    private static string Text(DecodedLine line) => (line.Mnemonic + " " + string.Join(",", line.Operands)).Trim();
    private DecodedLine Raw(int offset, int count, string note) => new(origin + offset, data[offset..(offset + count)], "DB", data[offset..(offset + count)].Select(b => Hex(b)).ToArray(), note);
    public List<DecodedLine> Decode(CancellationToken token)
    {
        var result = new List<DecodedLine>();
        for (int offset = 0; offset < data.Length;)
        {
            token.ThrowIfCancellationRequested();
            DecodedLine line;
            bool indexed = IsIndex(data[offset]);
            try
            {
                line = DecodeAt(offset);
                if (!Matches(line))
                {
                    // An index prefix the instruction does not use (DD 00, DD EB ...) is a byte of its own; what follows is read again.
                    // DD CB d op, whose four bytes belong together, stays whole.
                    if (indexed && data[offset + 1] != 0xcb) line = Raw(offset, 1, "index prefix without effect on the next instruction");
                    else line = Raw(offset, line.Bytes.Length, "byte-preserving fallback; decoded: " + Text(line));
                }
            }
            catch (EndOfInput) { line = Raw(offset, data.Length - offset, "truncated instruction at end of input"); }
            catch (InvalidEncoding e) { line = indexed ? Raw(offset, 1, e.Message) : Raw(offset, Math.Max(1, cursor - offset), e.Message); }
            result.Add(line); offset += line.Bytes.Length;
        }
        return result;
    }
}
