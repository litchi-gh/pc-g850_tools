using System.Text.RegularExpressions;

namespace G850Assembler;

/// <summary>
/// One Z80 instruction in Zilog mnemonics. The length of every form is fixed by its operands' kinds, never by their values,
/// so the passes of the assembler settle at once.
/// builtin: as the assembler built into the PC-G850 takes them (BuiltinAssembler): no undocumented forms (IXH ... are
/// names, no SLL, IN F,(C), IN (C), OUT (C),0, no copy of a DD CB result), ADD ADC SBC with two operands and SUB AND XOR
/// OR CP with one, no #, and a byte, a word or an index displacement takes the low bits of its value with no check.
/// </summary>
internal sealed class InstructionEncoder(Func<string, long> evaluate, int pc, bool strict, bool builtin = false)
{
    private static readonly string[] Conditions = ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"];
    private static readonly string[] Alu = ["ADD", "ADC", "SUB", "SBC", "AND", "XOR", "OR", "CP"];
    private static readonly string[] Rotates = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"];
    private static readonly Dictionary<string, int[]> Fixed = new()
    {
        ["NOP"] = [0x00], ["HALT"] = [0x76], ["DI"] = [0xf3], ["EI"] = [0xfb], ["EXX"] = [0xd9], ["DAA"] = [0x27], ["CPL"] = [0x2f],
        ["SCF"] = [0x37], ["CCF"] = [0x3f], ["RLCA"] = [0x07], ["RRCA"] = [0x0f], ["RLA"] = [0x17], ["RRA"] = [0x1f],
        ["NEG"] = [0xed, 0x44], ["RETN"] = [0xed, 0x45], ["RETI"] = [0xed, 0x4d], ["RRD"] = [0xed, 0x67], ["RLD"] = [0xed, 0x6f],
        ["LDI"] = [0xed, 0xa0], ["CPI"] = [0xed, 0xa1], ["INI"] = [0xed, 0xa2], ["OUTI"] = [0xed, 0xa3],
        ["LDD"] = [0xed, 0xa8], ["CPD"] = [0xed, 0xa9], ["IND"] = [0xed, 0xaa], ["OUTD"] = [0xed, 0xab],
        ["LDIR"] = [0xed, 0xb0], ["CPIR"] = [0xed, 0xb1], ["INIR"] = [0xed, 0xb2], ["OTIR"] = [0xed, 0xb3],
        ["LDDR"] = [0xed, 0xb8], ["CPDR"] = [0xed, 0xb9], ["INDR"] = [0xed, 0xba], ["OTDR"] = [0xed, 0xbb],
    };
    public static bool IsMnemonic(string m) => Fixed.ContainsKey(m) || Alu.Contains(m) || Rotates.Contains(m) || m is "SL1" or "LD" or "PUSH" or "POP" or "EX" or "INC" or "DEC"
        or "BIT" or "RES" or "SET" or "JP" or "JR" or "DJNZ" or "CALL" or "RET" or "RST" or "IM" or "IN" or "OUT";

    private enum Kind { R8, M, I, R, RP, AF, AFX, Ind, Mem, Imm }
    /// <summary>
    /// R8: B C D E H L A (Code 0..7) and IXH IXL IYH IYL (Code 4/5 with Prefix). M: (HL), (IX+d), (IY+d) (Code 6).
    /// RP: BC DE HL SP (Code 0..3), IX IY (Code 2 with Prefix). Ind: (BC) (DE) (SP) (C). Mem: (nn). Imm: nn.
    /// </summary>
    private sealed record Operand(Kind Kind, string Text, int Code = 0, int Prefix = 0, string? Expr = null, bool HasDisplacement = false);
    private readonly List<byte> bytes = [];
    private void Emit(params int[] values) { foreach (int v in values) bytes.Add((byte)v); }

    private long Value(string s, long min, long max, string what)
    {
        long v = evaluate(s);
        if (strict && (v < min || v > max) && !(builtin && what is "Value" or "Index displacement")) throw new AssemblyException($"{what} {v} outside {min}..{max}");
        return v;
    }
    private void Byte(string s) => Emit((int)(Value(s, -128, 255, "Value") & 0xff));
    private void Word(string s) { long v = Value(s, -32768, 65535, "Value"); Emit((int)(v & 0xff), (int)((v >> 8) & 0xff)); }
    private void Displacement(Operand m) => Emit((int)(Value(m.Expr!, -128, 127, "Index displacement") & 0xff));
    private void Relative(string s)
    {
        long target = Value(s, 0, 0xffff, "Jump target");
        // The program counter wraps at 64 KiB, and so does the reach of JR.
        int d = (int)((target - (pc + 2)) & 0xffff);
        if (d >= 0x8000) d -= 0x10000;
        if (strict && d is < -128 or > 127) throw new AssemblyException($"Relative jump out of range ({d})");
        Emit(d & 0xff);
    }

    /// <summary>Whether text is in one pair of parentheses from the first character to the last: (nn) and not (1+2)*3.</summary>
    private bool Wrapped(string t)
    {
        if (t.Length < 2 || t[0] != '(' || t[^1] != ')') return false;
        int depth = 0; char quote = '\0';
        for (int i = 0; i < t.Length; i++)
        {
            char c = t[i];
            // The built-in assembler's strings have no escapes: '\' is the one character.
            if (quote != '\0') { if (c == '\\' && !builtin) i++; else if (c == quote) quote = '\0'; continue; }
            if (c is '\'' or '"') { if (!Syntax.IsAfQuote(t, i)) quote = c; }
            else if (c == '(') depth++;
            else if (c == ')' && --depth == 0) return i == t.Length - 1;
        }
        return false;
    }
    private Operand Parse(string text)
    {
        string t = text.Trim(), u = Regex.Replace(t.ToUpperInvariant(), @"\s+", "");
        if (builtin && u is "IXH" or "IXL" or "IYH" or "IYL") return new(Kind.Imm, t, Expr: t);
        switch (u)
        {
            case "B": return new(Kind.R8, t, 0); case "C": return new(Kind.R8, t, 1); case "D": return new(Kind.R8, t, 2); case "E": return new(Kind.R8, t, 3);
            case "H": return new(Kind.R8, t, 4); case "L": return new(Kind.R8, t, 5); case "A": return new(Kind.R8, t, 7);
            case "IXH": return new(Kind.R8, t, 4, 0xdd); case "IXL": return new(Kind.R8, t, 5, 0xdd);
            case "IYH": return new(Kind.R8, t, 4, 0xfd); case "IYL": return new(Kind.R8, t, 5, 0xfd);
            case "I": return new(Kind.I, t); case "R": return new(Kind.R, t);
            case "BC": return new(Kind.RP, t, 0); case "DE": return new(Kind.RP, t, 1); case "HL": return new(Kind.RP, t, 2); case "SP": return new(Kind.RP, t, 3);
            case "IX": return new(Kind.RP, t, 2, 0xdd); case "IY": return new(Kind.RP, t, 2, 0xfd);
            case "AF": return new(Kind.AF, t); case "AF'": return new(Kind.AFX, t);
        }
        if (Wrapped(t))
        {
            string inner = t[1..^1].Trim(), ui = Regex.Replace(inner.ToUpperInvariant(), @"\s+", "");
            if (ui == "HL") return new(Kind.M, t, 6);
            if (ui is "BC" or "DE" or "SP" or "C") return new(Kind.Ind, ui);
            var m = Regex.Match(inner, @"^(I[XY])\s*([+-].*)?$", RegexOptions.IgnoreCase);
            if (m.Success)
                return new(Kind.M, t, 6, m.Groups[1].Value.ToUpperInvariant() == "IX" ? 0xdd : 0xfd, m.Groups[2].Success ? m.Groups[2].Value : "0", m.Groups[2].Success);
            if (ui is "A" or "B" or "D" or "E" or "H" or "L" or "I" or "R" or "AF" or "IXH" or "IXL" or "IYH" or "IYL")
                throw new AssemblyException($"Invalid indirect register: {t}");
            return new(Kind.Mem, t, Expr: inner);
        }
        return new(Kind.Imm, t, Expr: t.StartsWith('#') && !builtin ? t[1..] : t);
    }
    private static bool Is8(Operand o) => o.Kind is Kind.R8 or Kind.M;
    private static bool IsA(Operand o) => o.Kind == Kind.R8 && o.Code == 7;
    private static bool IsPlain(Operand o) => o.Kind == Kind.R8 && o.Prefix == 0;
    private static int Condition(Operand o, int count)
    {
        int c = Array.IndexOf(Conditions, Regex.Replace(o.Text.ToUpperInvariant(), @"\s+", ""));
        if (c < 0 || c >= count) throw new AssemblyException($"Invalid condition: {o.Text}");
        return c;
    }
    /// <summary>The index prefix of two 8-bit operands of one instruction, or an error for a pair the Z80 has no code for.</summary>
    private static int Prefix(Operand a, Operand b)
    {
        if (a.Kind == Kind.M && b.Kind == Kind.M) throw new AssemblyException("Two memory operands");
        var memory = a.Kind == Kind.M ? a : b.Kind == Kind.M ? b : null;
        if (memory != null)
        {
            if ((memory == a ? b : a).Prefix != 0) throw new AssemblyException("IXH/IXL/IYH/IYL cannot be used with (HL), (IX+d) or (IY+d)");
            return memory.Prefix;
        }
        if (a.Prefix != 0 && b.Prefix != 0 && a.Prefix != b.Prefix) throw new AssemblyException("Cannot mix halves of IX and IY");
        int prefix = a.Prefix | b.Prefix;
        if (prefix != 0 && (a.Prefix == 0 && a.Code is 4 or 5 || b.Prefix == 0 && b.Code is 4 or 5)) throw new AssemblyException("Cannot mix H/L with halves of IX or IY");
        return prefix;
    }
    /// <summary>prefix, opcode and the displacement of an (IX+d) operand.</summary>
    private void Indexed(int prefix, int opcode, Operand? memory)
    {
        if (prefix != 0) Emit(prefix);
        Emit(opcode);
        if (memory is { Kind: Kind.M, Prefix: not 0 }) Displacement(memory);
    }
    private static Operand? MemoryOf(params Operand[] operands) => operands.FirstOrDefault(o => o.Kind == Kind.M);
    private static void Count(Operand[] o, int min, int? max = null)
    {
        if (o.Length < min || o.Length > (max ?? min)) throw new AssemblyException($"Expected {(max == null ? min.ToString() : $"{min}..{max}")} operand(s)");
    }
    private static AssemblyException Invalid(string m, Operand[] o) => new($"Invalid operands for {m}: {string.Join(",", o.Select(x => x.Text))}");

    public byte[] Encode(string mnemonic, string[] arguments)
    {
        string m = mnemonic.ToUpperInvariant();
        if (builtin) Builtin(m, arguments);
        if (m == "SL1") m = "SLL";
        // IN F,(C) names F only here; it is not a register of any other operand.
        if (m == "IN" && arguments.Length == 2 && arguments[0].Trim().Equals("F", StringComparison.OrdinalIgnoreCase)) arguments = [arguments[1]];
        var o = arguments.Select(Parse).ToArray();
        if (Fixed.TryGetValue(m, out int[]? code)) { Count(o, 0); Emit(code); return bytes.ToArray(); }
        int alu = Array.IndexOf(Alu, m), rotate = Array.IndexOf(Rotates, m);
        if (alu >= 0) Arithmetic(m, alu, o);
        else if (rotate >= 0) Rotate(m, rotate, o);
        else switch (m)
        {
            case "LD": Count(o, 2); Load(o[0], o[1], o); break;
            case "PUSH": case "POP":
                Count(o, 1);
                if (o[0].Kind == Kind.AF) Emit(m == "PUSH" ? 0xf5 : 0xf1);
                else if (o[0].Kind == Kind.RP && o[0].Code != 3) Indexed(o[0].Prefix, (m == "PUSH" ? 0xc5 : 0xc1) + 16 * o[0].Code, null);
                else throw Invalid(m, o);
                break;
            case "EX":
                Count(o, 2);
                if (o[0] is { Kind: Kind.RP, Code: 1 } && o[1] is { Kind: Kind.RP, Code: 2, Prefix: 0 }) Emit(0xeb);
                else if (o[0].Kind == Kind.AF && o[1].Kind is Kind.AFX or Kind.AF) Emit(0x08);
                else if (o[0] is { Kind: Kind.Ind, Text: "SP" } && o[1] is { Kind: Kind.RP, Code: 2 }) Indexed(o[1].Prefix, 0xe3, null);
                else throw Invalid(m, o);
                break;
            case "INC": case "DEC":
                Count(o, 1);
                if (Is8(o[0])) Indexed(o[0].Prefix, (m == "INC" ? 0x04 : 0x05) + 8 * o[0].Code, o[0]);
                else if (o[0].Kind == Kind.RP) Indexed(o[0].Prefix, (m == "INC" ? 0x03 : 0x0b) + 16 * o[0].Code, null);
                else throw Invalid(m, o);
                break;
            case "BIT": case "RES": case "SET":
            {
                Count(o, 2, m == "BIT" ? 2 : 3);
                if (o[0].Kind != Kind.Imm || !Is8(o[1])) throw Invalid(m, o);
                int bit = (int)(Value(o[0].Expr!, 0, 7, "Bit number") & 7), baseCode = m == "BIT" ? 0x40 : m == "RES" ? 0x80 : 0xc0;
                BitOperation(m, baseCode + 8 * bit, o[1], o.Length == 3 ? o[2] : null, o);
                break;
            }
            case "JP":
                Count(o, 1, 2);
                if (o.Length == 1 && o[0].Kind == Kind.M && !o[0].HasDisplacement) Indexed(o[0].Prefix, 0xe9, null);
                else if (o.Length == 1 && o[0].Kind == Kind.Imm) { Emit(0xc3); Word(o[0].Expr!); }
                else if (o.Length == 2 && o[1].Kind == Kind.Imm) { Emit(0xc2 + 8 * Condition(o[0], 8)); Word(o[1].Expr!); }
                else throw Invalid(m, o);
                break;
            case "CALL":
                Count(o, 1, 2);
                if (o[^1].Kind != Kind.Imm) throw Invalid(m, o);
                Emit(o.Length == 1 ? 0xcd : 0xc4 + 8 * Condition(o[0], 8)); Word(o[^1].Expr!);
                break;
            case "JR": case "DJNZ":
                Count(o, 1, m == "JR" ? 2 : 1);
                if (o[^1].Kind != Kind.Imm) throw Invalid(m, o);
                Emit(m == "DJNZ" ? 0x10 : o.Length == 1 ? 0x18 : 0x20 + 8 * Condition(o[0], 4)); Relative(o[^1].Expr!);
                break;
            case "RET":
                Count(o, 0, 1);
                Emit(o.Length == 0 ? 0xc9 : 0xc0 + 8 * Condition(o[0], 8));
                break;
            case "RST":
            {
                Count(o, 1);
                if (o[0].Kind != Kind.Imm) throw Invalid(m, o);
                long v = evaluate(o[0].Expr!);
                if (strict && (v is < 0 or > 0x38 || (v & 7) != 0)) throw new AssemblyException($"RST address must be 00h, 08h .. 38h: {v}");
                Emit(0xc7 + (int)(v & 0x38));
                break;
            }
            case "IM":
            {
                Count(o, 1);
                if (o[0].Kind != Kind.Imm) throw Invalid(m, o);
                long v = Value(o[0].Expr!, 0, 2, "Interrupt mode");
                Emit(0xed, v == 1 ? 0x56 : v == 2 ? 0x5e : 0x46);
                break;
            }
            case "IN":
                Count(o, 1, 2);
                if (o.Length == 1 && o[0] is { Kind: Kind.Ind, Text: "C" }) Emit(0xed, 0x70);
                else if (o.Length == 2 && IsA(o[0]) && o[1].Kind == Kind.Mem) { Emit(0xdb); Byte(o[1].Expr!); }
                else if (o.Length == 2 && IsPlain(o[0]) && o[1] is { Kind: Kind.Ind, Text: "C" }) Emit(0xed, 0x40 + 8 * o[0].Code);
                else throw Invalid(m, o);
                break;
            case "OUT":
                Count(o, 2);
                if (o[0].Kind == Kind.Mem && IsA(o[1])) { Emit(0xd3); Byte(o[0].Expr!); }
                else if (o[0] is { Kind: Kind.Ind, Text: "C" } && IsPlain(o[1])) Emit(0xed, 0x41 + 8 * o[1].Code);
                else if (o[0] is { Kind: Kind.Ind, Text: "C" } && o[1].Kind == Kind.Imm)
                {
                    if (strict && evaluate(o[1].Expr!) != 0) throw new AssemblyException("OUT (C) takes a register or 0");
                    Emit(0xed, 0x71);
                }
                else throw Invalid(m, o);
                break;
            default: throw new AssemblyException($"Unknown instruction: {mnemonic}");
        }
        return bytes.ToArray();
    }

    /// <summary>What the built-in assembler does not take (tried on the PC-G850V ROM; docs/manual/10_ASSEMBLER.md).</summary>
    private static void Builtin(string m, string[] a)
    {
        string Squeezed(int i) => Regex.Replace(a[i].ToUpperInvariant(), @"\s+", "");
        if (m is "SLL" or "SL1") throw new AssemblyException($"Not an instruction of the built-in assembler: {m} (the machine: OPECODE ERROR)");
        if (m is "ADD" or "ADC" or "SBC" && a.Length != 2) throw new AssemblyException($"{m} takes two operands in the built-in assembler: {m} A,{(a.Length > 0 ? a[0] : "n")} (the machine: FORMAT ERROR (3))");
        if (m is "SUB" or "AND" or "XOR" or "OR" or "CP" && a.Length != 1) throw new AssemblyException($"{m} takes one operand in the built-in assembler: {m} {(a.Length > 0 ? a[^1] : "n")} (the machine: FORMAT ERROR (3))");
        if (m == "IN" && a.Length == 1) throw new AssemblyException("IN (C) is not in the built-in assembler (the machine: FORMAT ERROR (3))");
        if (m == "IN" && a.Length == 2 && Squeezed(0) == "F") throw new AssemblyException("IN F,(C) is not in the built-in assembler (the machine: QUESTIONABLE OPERAND (1))");
        if (m == "OUT" && a.Length == 2 && Squeezed(0) == "(C)" && !Regex.IsMatch(Squeezed(1), "^[ABCDEHL]$")) throw new AssemblyException("OUT (C) takes a register in the built-in assembler (the machine: QUESTIONABLE OPERAND (1))");
        if (m == "EX" && a.Length == 2 && Squeezed(0) == "AF" && Squeezed(1) == "AF") throw new AssemblyException("Write EX AF,AF' (the machine: QUESTIONABLE OPERAND (1))");
        if (m is "BIT" or "RES" or "SET" && a.Length > 2 || Array.IndexOf(Rotates, m) >= 0 && a.Length > 1) throw new AssemblyException($"{m} cannot copy its result to a register in the built-in assembler (the machine: FORMAT ERROR (3))");
    }

    private void Load(Operand a, Operand b, Operand[] o)
    {
        if (Is8(a) && Is8(b)) { Indexed(Prefix(a, b), 0x40 + 8 * a.Code + b.Code, MemoryOf(a, b)); return; }
        if (Is8(a) && b.Kind == Kind.Imm) { Indexed(a.Prefix, 0x06 + 8 * a.Code, a); Byte(b.Expr!); return; }
        if (IsA(a) && a.Prefix == 0)
        {
            switch (b.Kind)
            {
                case Kind.Ind when b.Text == "BC": Emit(0x0a); return;
                case Kind.Ind when b.Text == "DE": Emit(0x1a); return;
                case Kind.Mem: Emit(0x3a); Word(b.Expr!); return;
                case Kind.I: Emit(0xed, 0x57); return;
                case Kind.R: Emit(0xed, 0x5f); return;
            }
        }
        if (IsA(b) && b.Prefix == 0)
        {
            switch (a.Kind)
            {
                case Kind.Ind when a.Text == "BC": Emit(0x02); return;
                case Kind.Ind when a.Text == "DE": Emit(0x12); return;
                case Kind.Mem: Emit(0x32); Word(a.Expr!); return;
                case Kind.I: Emit(0xed, 0x47); return;
                case Kind.R: Emit(0xed, 0x4f); return;
            }
        }
        if (a.Kind == Kind.RP)
        {
            if (b.Kind == Kind.Imm) { Indexed(a.Prefix, 0x01 + 16 * a.Code, null); Word(b.Expr!); return; }
            if (b.Kind == Kind.Mem)
            {
                if (a.Code == 2) Indexed(a.Prefix, 0x2a, null); else Emit(0xed, 0x4b + 16 * a.Code);
                Word(b.Expr!); return;
            }
            if (a.Code == 3 && b is { Kind: Kind.RP, Code: 2 }) { Indexed(b.Prefix, 0xf9, null); return; }
        }
        if (a.Kind == Kind.Mem && b.Kind == Kind.RP)
        {
            if (b.Code == 2) Indexed(b.Prefix, 0x22, null); else Emit(0xed, 0x43 + 16 * b.Code);
            Word(a.Expr!); return;
        }
        throw Invalid("LD", o);
    }

    private void Arithmetic(string m, int alu, Operand[] o)
    {
        Count(o, 1, 2);
        if (o.Length == 2 && o[0].Kind == Kind.RP && o[0].Code == 2 && m is "ADD" or "ADC" or "SBC")
        {
            var (a, b) = (o[0], o[1]);
            if (b.Kind != Kind.RP || b.Code == 2 && b.Prefix != a.Prefix) throw Invalid(m, o);
            if (m == "ADD") Indexed(a.Prefix, 0x09 + 16 * b.Code, null);
            else if (a.Prefix != 0) throw Invalid(m, o);
            else Emit(0xed, (m == "ADC" ? 0x4a : 0x42) + 16 * b.Code);
            return;
        }
        // ADD A,B and SUB B are the usual ways; SUB A,B and ADD B mean the same.
        if (o.Length == 2 && !(IsA(o[0]) && o[0].Prefix == 0)) throw Invalid(m, o);
        var source = o[^1];
        if (Is8(source)) Indexed(source.Prefix, 0x80 + 8 * alu + source.Code, source);
        else if (source.Kind == Kind.Imm) { Emit(0xc6 + 8 * alu); Byte(source.Expr!); }
        else throw Invalid(m, o);
    }

    private void Rotate(string m, int rotate, Operand[] o)
    {
        Count(o, 1, 2);
        if (!Is8(o[0])) throw Invalid(m, o);
        BitOperation(m, 8 * rotate, o[0], o.Length == 2 ? o[1] : null, o);
    }
    /// <summary>The CB page. An (IX+d) operand puts the displacement before the opcode: DD CB d op. A third register (undocumented) gets a copy of the result.</summary>
    private void BitOperation(string m, int opcode, Operand target, Operand? copy, Operand[] o)
    {
        if (target.Kind == Kind.R8 && target.Prefix != 0) throw Invalid(m, o);
        if (copy != null && (target.Prefix == 0 || !IsPlain(copy))) throw Invalid(m, o);
        if (target.Prefix == 0) { Emit(0xcb, opcode + target.Code); return; }
        Emit(target.Prefix, 0xcb); Displacement(target); Emit(opcode + (copy?.Code ?? 6));
    }
}
