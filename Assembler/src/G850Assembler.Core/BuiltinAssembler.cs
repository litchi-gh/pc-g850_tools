using System.Text;
using System.Text.RegularExpressions;

namespace G850Assembler;

/// <summary>How a source is written: as for g850asm, or as for the assembler built into the PC-G850 (ASMBL); Auto tells it from the source.</summary>
public enum SourceSyntax { Auto, G850asm, Builtin }

/// <summary>
/// Which syntax a source is in (docs/tools/33_BUILTIN_ASM.md): a comment "; syntax: builtin" (or "g850asm") says it;
/// otherwise a source whose every line that is not blank starts with a line number is for the built-in assembler.
/// </summary>
public static class BuiltinSyntax
{
    private static readonly Regex Marker = new(@"^\s*\d*\s*;\s*syntax\s*[:=]\s*(builtin|g850asm)\b", RegexOptions.IgnoreCase);
    public static SourceSyntax Detect(IEnumerable<string> lines)
    {
        bool any = false, numbered = true;
        foreach (string line in lines)
        {
            var m = Marker.Match(line);
            if (m.Success) return m.Groups[1].Value.Equals("builtin", StringComparison.OrdinalIgnoreCase) ? SourceSyntax.Builtin : SourceSyntax.G850asm;
            if (line.Trim(' ', '\t', '\u001a').Length == 0) continue;
            any = true;
            if (!char.IsAsciiDigit(line[0])) numbered = false;
        }
        return any && numbered ? SourceSyntax.Builtin : SourceSyntax.G850asm;
    }
    public static SourceSyntax Resolve(SourceSyntax syntax, IReadOnlyList<string> lines) => syntax == SourceSyntax.Auto ? Detect(lines) : syntax;
    public static string[] Lines(string text)
    {
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
        return lines.Length > 0 && lines[^1].Length == 0 ? lines[..^1] : lines;
    }
}

/// <summary>
/// Expressions of the built-in assembler (tried on the PC-G850V ROM): + - * / from left to right with no precedence and
/// no parentheses, a sign before any value, 16-bit values that wrap (/ divides them as signed numbers), numbers 123, 0BCH,
/// 1010B (not above 65535), characters 'A' and 'AB' (= 4142H), and names of up to 6 characters of A-Z 0-9 @ ? [ ] _.
/// </summary>
internal sealed class BuiltinExpression(string text, Func<string, long> symbol)
{
    private int pos;
    public static bool NameStart(char c) => char.IsAsciiLetter(c) || c is '@' or '?' or '[' or ']' or '_';
    public static bool NamePart(char c) => NameStart(c) || char.IsAsciiDigit(c);
    public long Evaluate()
    {
        long value = Term();
        while (true)
        {
            Space();
            if (pos >= text.Length) return value;
            char op = text[pos];
            if (op is not ('+' or '-' or '*' or '/')) throw new AssemblyException($"Not an operator of the built-in assembler: {text[pos..]} (it has + - * / only; the machine: FORMAT ERROR (1))");
            pos++;
            long right = Term();
            short a = (short)value, b = (short)right;
            value = op switch
            {
                '+' => value + right,
                '-' => value - right,
                '*' => value * right,
                _ => b == 0 ? throw new AssemblyException("Division by zero (the machine: QUESTIONABLE OPERAND (5))") : a / b,
            } & 0xffff;
        }
    }
    private void Space() { while (pos < text.Length && text[pos] is ' ' or '\t') pos++; }
    private long Term()
    {
        Space();
        if (pos >= text.Length) throw new AssemblyException("Value expected (the machine: QUESTIONABLE OPERAND (6))");
        char c = text[pos];
        if (c is '+' or '-') { pos++; long v = Term(); return c == '-' ? -v & 0xffff : v; }
        if (c == '\'')
        {
            var s = BuiltinAssembler.ReadString(text, ref pos);
            if (s.Length > 2) throw new AssemblyException("A value is up to 2 characters: write a string alone in DB (the machine: QUESTIONABLE OPERAND (4))");
            return s.Length == 0 ? 0 : s.Length == 1 ? s[0] : s[0] << 8 | s[1];
        }
        if (char.IsAsciiDigit(c))
        {
            int start = pos;
            while (pos < text.Length && char.IsAsciiLetterOrDigit(text[pos])) pos++;
            string raw = text[start..pos], u = raw.ToUpperInvariant();
            long? v = null;
            if (u.EndsWith('H') && u.Length > 1 && u[..^1].All(char.IsAsciiHexDigit)) v = ToNumber(u[..^1], 16);
            else if (u.EndsWith('B') && u.Length > 1 && u[..^1].All(x => x is '0' or '1')) v = ToNumber(u[..^1], 2);
            else if (u.All(char.IsAsciiDigit)) v = ToNumber(u, 10);
            if (v is not long n) throw new AssemblyException($"Not a number of the built-in assembler: {raw} (123, 0BCH or 1010B; the machine: QUESTIONABLE OPERAND (6))");
            if (n > 0xffff) throw new AssemblyException($"A number above 65535: {raw} (the machine: QUESTIONABLE OPERAND (6))");
            return n;
        }
        if (NameStart(c))
        {
            int start = pos;
            while (pos < text.Length && NamePart(text[pos])) pos++;
            return symbol(text[start..pos].ToUpperInvariant()) & 0xffff;
        }
        throw new AssemblyException($"Not a value of the built-in assembler: {text[pos..]} (no $, &H, 0x, \"...\", # or parentheses; the machine: QUESTIONABLE OPERAND (6))");
    }
    private static long? ToNumber(string digits, int radix)
    {
        long n = 0;
        foreach (char d in digits) { n = n * radix + Convert.ToInt32(d.ToString(), 16); if (n > 0xffff) return 0x10000; }
        return n;
    }
}

/// <summary>
/// The assembler built into the PC-G850 (2ndF BASIC, then A), as its ROM was seen to work on the PC-G850V
/// (docs/tools/33_BUILTIN_ASM.md, docs/manual/10_ASSEMBLER.md): the same bytes from the same source.
/// - A line is a line number (or none, when no line of the file has one), then a label right after it with ':' (or a
///   name and EQU, without ':'), or blanks and an instruction. ';' starts a comment.
/// - It reads the source twice. The first time it gives each label its address and works out EQU, and ORG and DS to
///   move on, with a name not yet defined taken as 0; the second time it makes the bytes, from 0100H when there is no
///   ORG. ORG cannot go back. END ends it and has no address: the program starts at its first byte.
/// - Values wrap to 16 bits and their low byte is taken where a byte goes, but for BIT, RST, IM and JR.
/// - Only the documented Z80 instructions; the directives ORG EQU DB DEFB DM DEFM DW DEFW DS DEFS END.
/// </summary>
internal static class BuiltinAssembler
{
    public const int Origin = 0x0100;
    public const int MaxLineNumber = 65279;
    private static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
        { "A", "B", "C", "D", "E", "H", "L", "I", "R", "AF", "BC", "DE", "HL", "IX", "IY", "SP", "NZ", "Z", "NC", "PO", "PE", "P", "M" };
    public static readonly HashSet<string> Directives = new(StringComparer.OrdinalIgnoreCase) { "ORG", "EQU", "DB", "DEFB", "DM", "DEFM", "DW", "DEFW", "DS", "DEFS", "END" };
    private sealed record Statement(SourceLine Source, string? Label, string Op, string[] Args);

    private static AssemblyException At(SourceLine line, string message) => new($"{line.File}({line.Number}): error: {message}");

    /// <summary>A string 'AB' at s[pos] ('' is a quote), as the machine's character codes; pos goes past it.</summary>
    public static string ReadString(string s, ref int pos)
    {
        var result = new StringBuilder();
        for (pos++; pos < s.Length; pos++)
        {
            char c = s[pos];
            if (c == '\'')
            {
                if (pos + 1 < s.Length && s[pos + 1] == '\'') { result.Append('\''); pos++; continue; }
                pos++;
                return result.ToString();
            }
            result.Append(c switch
            {
                <= '\x7f' => c,
                >= '｡' and <= 'ﾟ' => (char)(c - 0xff61 + 0xa1),
                _ => throw new AssemblyException($"'{c}' is not a character of the PC-G850"),
            });
        }
        throw new AssemblyException("The string is not closed with ' (the machine: FORMAT ERROR (6))");
    }
    /// <summary>The part before a ';' comment (not one in a string; the quote of AF' opens none).</summary>
    private static string Code(string s)
    {
        for (int i = 0; i < s.Length; i++)
        {
            if (s[i] == ';') return s[..i];
            if (s[i] == '\'' && !Syntax.IsAfQuote(s, i)) { int at = i; ReadString(s, ref at); i = at - 1; }
        }
        return s;
    }
    /// <summary>The operands, split at the commas outside strings.</summary>
    private static string[] Split(string s)
    {
        if (s.Trim().Length == 0) return [];
        var parts = new List<string>(); int start = 0;
        for (int i = 0; i < s.Length; i++)
        {
            if (s[i] == ',') { parts.Add(s[start..i].Trim()); start = i + 1; }
            else if (s[i] == '\'' && !Syntax.IsAfQuote(s, i)) { int at = i; ReadString(s, ref at); i = at - 1; }
        }
        parts.Add(s[start..].Trim());
        if (parts.Any(p => p.Length == 0)) throw new AssemblyException("An operand is missing (the machine: FORMAT ERROR (1))");
        return parts.ToArray();
    }
    public static void CheckLabel(string name)
    {
        if (name.Length == 0 || !BuiltinExpression.NameStart(name[0]) || !name.All(BuiltinExpression.NamePart))
            throw new AssemblyException($"Not a label of the built-in assembler: {name} (A-Z, 0-9, @ ? [ ] _, not starting with a digit; the machine: FORMAT ERROR (4))");
        if (name.Length > 6) throw new AssemblyException($"A label of the built-in assembler is up to 6 characters: {name} (the machine: FORMAT ERROR (5))");
        if (Reserved.Contains(name)) throw new AssemblyException($"The name of a register or condition is not a label: {name} (the machine: FORMAT ERROR (4))");
    }
    private static Statement? Parse(SourceLine source, string body)
    {
        string code = Code(body).TrimEnd(' ', '\t');
        if (code.Trim(' ', '\t').Length == 0) return null;
        string? label = null; string rest = code; bool colon = false;
        if (code[0] is not (' ' or '\t'))
        {
            int j = 0; while (j < code.Length && code[j] is not (' ' or '\t' or ':')) j++;
            string name = code[..j];
            int k = j; while (k < code.Length && code[k] is ' ' or '\t') k++;
            if (k < code.Length && code[k] == ':') { colon = true; rest = code[(k + 1)..]; }
            else
            {
                rest = code[k..];
                if (!Regex.IsMatch(rest, @"^EQU(?:[ \t]|$)", RegexOptions.IgnoreCase))
                    throw new AssemblyException($"A label needs ':' after it, and an instruction a blank before it: {name} (the machine: FORMAT ERROR (4))");
            }
            CheckLabel(name);
            label = name.ToUpperInvariant();
        }
        rest = rest.Trim(' ', '\t');
        if (rest.Length == 0) return new(source, label, "", []);
        int end = 0; while (end < rest.Length && rest[end] is not (' ' or '\t')) end++;
        string op = rest[..end].ToUpperInvariant();
        string[] args = Split(rest[end..]);
        if (!Directives.Contains(op) && (!InstructionEncoder.IsMnemonic(op) || op is "SLL" or "SL1"))
            throw new AssemblyException($"Not an instruction or directive of the built-in assembler: {op} (the machine: OPECODE ERROR)");
        switch (op)
        {
            case "EQU":
                if (label == null || colon) throw new AssemblyException("EQU needs a name in front, without ':' (the machine: FORMAT ERROR (4))");
                break;
            case "ORG": case "END":
                if (label != null) throw new AssemblyException($"{op} cannot have a label (the machine: FORMAT ERROR (4))");
                break;
        }
        if (op is "EQU" or "ORG" or "DS" or "DEFS" && args.Length != 1) throw new AssemblyException($"{op} takes one operand (the machine: FORMAT ERROR ({(args.Length == 0 ? 3 : 1)}))");
        if (op == "END" && args.Length != 0) throw new AssemblyException("END takes no address in the built-in assembler: the program starts at its first byte (the machine: FORMAT ERROR (3))");
        if (op is "DB" or "DEFB" or "DM" or "DEFM" or "DW" or "DEFW" && args.Length == 0) throw new AssemblyException($"{op} needs data (the machine: FORMAT ERROR (3))");
        return new(source, label, op, args);
    }

    /// <summary>The statements of a file's lines, with their line numbers taken off.</summary>
    private static List<Statement> Read(string file, IReadOnlyList<string> lines)
    {
        bool numbered = lines.Any(l => l.Trim(' ', '\t', '\u001a').Length != 0) && lines.Where(l => l.Trim(' ', '\t', '\u001a').Length != 0).All(l => char.IsAsciiDigit(l[0]));
        var statements = new List<Statement>(); int last = 0;
        for (int n = 0; n < lines.Count; n++)
        {
            string text = lines[n].TrimEnd('\u001a');
            var source = new SourceLine(file, n + 1, text);
            if (text.Trim(' ', '\t').Length == 0) continue;
            string body = text;
            if (numbered)
            {
                int digits = 0; while (digits < text.Length && char.IsAsciiDigit(text[digits])) digits++;
                if (digits > 5 || int.Parse(text[..digits]) is < 1 or > MaxLineNumber) throw At(source, $"A line number is 1 to {MaxLineNumber} (the machine: LINE NO. ERROR)");
                int number = int.Parse(text[..digits]);
                if (number <= last) throw At(source, $"The line numbers must rise: {number} comes after {last}");
                last = number; body = text[digits..];
            }
            try { if (Parse(source, body) is { } s) { statements.Add(s); if (s.Op == "END") break; } }
            catch (AssemblyException e) { throw At(source, e.Message); }
        }
        return statements;
    }

    private static bool LoneString(string arg) => arg.Length >= 3 && arg[0] == '\'' && Regex.IsMatch(arg, @"^'(?:[^']|'')+'$");

    public static AssemblyResult Assemble(string file, IReadOnlyList<string> lines, AssemblerOptions options)
    {
        var statements = Read(file, lines);
        var symbols = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
        var warnings = new List<string>();
        // First pass: the labels' addresses, and EQU, ORG and DS with the names defined so far (others are 0).
        int pc = Origin;
        foreach (var s in statements)
        {
            try
            {
                string? forward = null;
                long Early(string expression) => new BuiltinExpression(expression, name =>
                {
                    if (symbols.TryGetValue(name, out long v)) return v;
                    forward ??= name;
                    return 0;
                }).Evaluate();
                if (s.Label != null)
                {
                    if (symbols.ContainsKey(s.Label)) throw new AssemblyException($"The label {s.Label} is defined twice (the machine: MULTI DEFINE SYMBOL)");
                    symbols[s.Label] = s.Op == "EQU" ? 0 : pc;
                }
                switch (s.Op)
                {
                    case "EQU": symbols[s.Label!] = Early(s.Args[0]); break;
                    case "ORG": pc = (int)Early(s.Args[0]); break;
                    case "DS": case "DEFS": pc += (int)Early(s.Args[0]); break;
                    case "": case "END": break;
                    default: pc += Bytes(s, pc, _ => 0, false).Length; break;
                }
                if (forward != null && s.Op is "EQU" or "ORG" or "DS" or "DEFS")
                    warnings.Add($"{s.Source.File}({s.Source.Number}): warning: {forward} is defined further on: the built-in assembler takes it as 0 here (EQU, ORG and DS are worked out on its first pass)");
            }
            catch (AssemblyException e) { throw At(s.Source, e.Message); }
        }
        // Second pass: the bytes.
        pc = Origin;
        var listing = new List<ListingLine>();
        foreach (var s in statements)
        {
            try
            {
                long Final(string name) => symbols.TryGetValue(name, out long v) ? v : throw new AssemblyException($"Undefined symbol: {name} (the machine: UNDEFINED SYMBOL)");
                int address = pc; byte[] data = [];
                switch (s.Op)
                {
                    case "ORG":
                    {
                        long to = new BuiltinExpression(s.Args[0], Final).Evaluate();
                        if (to < pc) throw new AssemblyException($"ORG cannot go back: {to:X4}H is before {pc:X4}H (the machine: QUESTIONABLE OPERAND (3))");
                        pc = address = (int)to; break;
                    }
                    case "DS": case "DEFS": data = new byte[new BuiltinExpression(s.Args[0], Final).Evaluate()]; break;
                    case "": case "EQU": case "END": break;
                    default: data = Bytes(s, pc, Final, true); break;
                }
                if (pc + data.Length > 0x10000) throw new AssemblyException("Output exceeds the 16-bit address space (FFFFh)");
                listing.Add(new(s.Source, address, data)); pc += data.Length;
            }
            catch (AssemblyException e) { throw At(s.Source, e.Message); }
        }
        var emitted = listing.Where(x => x.Bytes.Length != 0).ToArray();
        int origin = emitted.Length == 0 ? Math.Min(pc, 0xffff) : emitted[0].Address;
        int end = emitted.Length == 0 ? origin : emitted[^1].Address + emitted[^1].Bytes.Length;
        var binary = new byte[end - origin]; Array.Fill(binary, options.Fill);
        foreach (var line in emitted) line.Bytes.CopyTo(binary, line.Address - origin);
        return new(origin, binary, symbols, listing) { InputFiles = [file], Start = emitted.Length == 0 ? null : origin, Warnings = warnings, Syntax = SourceSyntax.Builtin };
    }

    /// <summary>The bytes of DB, DW or an instruction at pc (strict: with the names' final values, and its checks).</summary>
    private static byte[] Bytes(Statement s, int pc, Func<string, long> symbol, bool strict)
    {
        long Value(string expression) => new BuiltinExpression(expression, symbol).Evaluate();
        switch (s.Op)
        {
            case "DB": case "DEFB": case "DM": case "DEFM":
            {
                var bytes = new List<byte>();
                foreach (string arg in s.Args)
                {
                    if (LoneString(arg))
                    {
                        int at = 0; string text = ReadString(arg, ref at);
                        if (text.Length > 32) throw new AssemblyException("A string is up to 32 characters (the machine: QUESTIONABLE OPERAND (4))");
                        bytes.AddRange(text.Select(c => (byte)c));
                    }
                    else bytes.Add((byte)Value(arg));
                }
                return bytes.ToArray();
            }
            case "DW": case "DEFW":
                return s.Args.SelectMany(a => { long v = Value(a); return new[] { (byte)v, (byte)(v >> 8) }; }).ToArray();
            default:
                return new InstructionEncoder(Value, pc, strict, builtin: true).Encode(s.Op, s.Args);
        }
    }
}
