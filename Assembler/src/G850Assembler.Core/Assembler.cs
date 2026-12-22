using System.Text;
using System.Text.RegularExpressions;

namespace G850Assembler;

public sealed record SourceLine(string File, int Number, string Text);
public sealed record ListingLine(SourceLine Source, int Address, byte[] Bytes);
public sealed record AssemblyResult(int Origin, byte[] Binary, IReadOnlyDictionary<string, long> Symbols, IReadOnlyList<ListingLine> Listing)
{
    public IReadOnlyList<string> InputFiles { get; init; } = [];
    /// <summary>The address of END address (0000h..FFFFh), where to run the program; null when END has none or it is not a value.</summary>
    public int? Start { get; init; }
    /// <summary>Why the address of END is not a value (it is only an error with --start-record).</summary>
    public string? StartError { get; init; }
    /// <summary>What the source was read as (G850asm or Builtin).</summary>
    public SourceSyntax Syntax { get; init; } = SourceSyntax.G850asm;
    /// <summary>"file(line): warning: ..." for what is not an error but may not be what was meant.</summary>
    public IReadOnlyList<string> Warnings { get; init; } = [];
    /// <summary>The blocks of bytes the source puts out, in address order. The gaps between ORG are not in them.</summary>
    public IReadOnlyList<(int Address, byte[] Data)> Blocks()
    {
        var blocks = new List<(int, List<byte>)>();
        foreach (var line in Listing.Where(x => x.Bytes.Length != 0).OrderBy(x => x.Address))
        {
            if (blocks.Count != 0 && blocks[^1].Item1 + blocks[^1].Item2.Count == line.Address) blocks[^1].Item2.AddRange(line.Bytes);
            else blocks.Add((line.Address, [.. line.Bytes]));
        }
        return blocks.Select(x => (x.Item1, x.Item2.ToArray())).ToArray();
    }
    /// <summary>Intel HEX of the bytes the source puts out. The gaps between ORG are left out, so that they keep what is in memory.
    /// With startRecord, a start linear address record (type 05) of Start goes before the end record. The monitor's R
    /// takes only types 00 and 01 (it stops with I/O DEVICE ERROR at 05 and 03), so it is not written unless asked for.</summary>
    public string IntelHex(bool startRecord = false)
    {
        var output = new StringBuilder();
        static string Record(int address, int type, byte[] data)
        {
            byte[] record = [(byte)data.Length, (byte)(address >> 8), (byte)address, (byte)type, .. data];
            return ":" + Convert.ToHexString(record) + ((byte)-record.Sum(x => x)).ToString("X2");
        }
        foreach (var (address, data) in Blocks())
            for (int offset = 0; offset < data.Length; offset += 16)
                output.AppendLine(Record(address + offset, 0, data[offset..Math.Min(data.Length, offset + 16)]));
        if (startRecord && Start is int start) output.AppendLine(Record(0, 5, [0, 0, (byte)(start >> 8), (byte)start]));
        output.AppendLine(Record(0, 1, [])); return output.ToString();
    }
    public string ListingText()
    {
        var output = new StringBuilder().AppendLine("Address  Machine code              Source");
        foreach (var line in Listing)
        {
            string source = $"{Path.GetFileName(line.Source.File)}({line.Source.Number}): {line.Source.Text}";
            if (line.Bytes.Length == 0) output.AppendLine($"{line.Address:X4}                               {source}");
            for (int i = 0; i < line.Bytes.Length; i += 8)
            {
                string data = string.Join(" ", line.Bytes.Skip(i).Take(8).Select(x => x.ToString("X2")));
                output.AppendLine($"{(line.Address + i) & 0xffff:X4}     {data,-23}   {(i == 0 ? source : "")}");
            }
        }
        return output.ToString();
    }
    public string SymbolText() => string.Join(Environment.NewLine, Symbols.OrderBy(x => x.Key, StringComparer.OrdinalIgnoreCase).Select(x => x.Value is >= 0 and <= 0xffff ? $"{x.Key} EQU ${x.Value:X4}" : $"{x.Key} EQU {x.Value}")) + Environment.NewLine;
}

public sealed class AssemblerOptions
{
    public int Origin { get; init; }
    public byte Fill { get; init; }
    public Encoding SourceEncoding { get; init; } = new UTF8Encoding(false, true);
    public IReadOnlyList<string> IncludeDirectories { get; init; } = [];
    public IReadOnlyDictionary<string, long> Defines { get; init; } = new Dictionary<string, long>();
    /// <summary>How the source is written: g850asm's way (the default), the built-in assembler's (BuiltinAssembler), or Auto (BuiltinSyntax.Detect).
    /// The built-in syntax starts at 0100H (Origin is not used) and has no INCLUDE, INCBIN or -D.</summary>
    public SourceSyntax Syntax { get; init; } = SourceSyntax.G850asm;
}

public sealed class Assembler
{
    private sealed record Statement(SourceLine Source, string? Label, string Op, string[] Args);
    // File names differ by case on Linux.
    private static readonly StringComparer FileNames = OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal;
    private static readonly HashSet<string> Directives = new(StringComparer.OrdinalIgnoreCase) { "ORG", "EQU", "DB", "DEFB", "DEFM", "BYTE", "DW", "DEFW", "WORD", "DS", "DEFS", "SPACE", "ALIGN", "INCLUDE", "INCBIN", "END", "ASSERT" };
    public static long EvaluateExpression(string text) => new Expression(text, s => throw new AssemblyException($"Unknown symbol: {s}"), 0).Evaluate();
    /// <summary>Parse a command-line address. Always hexadecimal: 100, $100, &amp;100, &amp;H100, 0x100 or 100h.</summary>
    public static int ParseAddress(string text)
    {
        string n = text.Trim().Replace("_", "");
        if (n.StartsWith("&H", StringComparison.OrdinalIgnoreCase)) n = n[2..];
        else if (n.StartsWith('$') || n.StartsWith('&')) n = n[1..];
        else if (n.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) n = n[2..];
        else if (n.EndsWith('h') || n.EndsWith('H')) n = n[..^1];
        if (n.Length == 0 || !n.All(Uri.IsHexDigit)) throw new AssemblyException($"Invalid address: {text}");
        try { return Convert.ToInt32(n, 16); }
        catch (Exception e) when (e is FormatException or OverflowException or ArgumentException) { throw new AssemblyException($"Invalid address: {text}"); }
    }
    /// <summary>Encode a single instruction with numeric operands, without assembly passes.</summary>
    public static byte[] EncodeInstruction(string mnemonic, string[] operands, int address = 0)
    {
        if (address is < 0 or > 0xffff) throw new AssemblyException("Address must be 0000h..FFFFh");
        long Eval(string text) => new Expression(text, s => throw new AssemblyException($"Unknown symbol: {s}"), address).Evaluate();
        return new InstructionEncoder(Eval, address, true).Encode(mnemonic, operands);
    }
    private static readonly HashSet<string> Registers = new(StringComparer.OrdinalIgnoreCase)
        { "A", "B", "C", "D", "E", "H", "L", "I", "R", "AF", "BC", "DE", "HL", "SP", "IX", "IY", "IXH", "IXL", "IYH", "IYL" };
    private static bool Name(string s) => Regex.IsMatch(s, @"^[A-Za-z_\.][A-Za-z_0-9\.]*$");
    private static Statement Parse(SourceLine line)
    {
        string s = Syntax.StripComment(line.Text).Trim(); string? label = null;
        var match = Regex.Match(s, @"^([A-Za-z_\.][A-Za-z_0-9\.]*)\s*:");
        if (match.Success) { label = match.Groups[1].Value; s = s[match.Length..].Trim(); }
        else
        {
            match = Regex.Match(s, @"^([A-Za-z_\.][A-Za-z_0-9\.]*)\s+(?:\.?EQU\b|=)\s*(.*)$", RegexOptions.IgnoreCase);
            if (match.Success) return new(line, match.Groups[1].Value, "EQU", [match.Groups[2].Value]);
        }
        if (s.Length == 0) return new(line, label, "", []);
        int end = 0; while (end < s.Length && !char.IsWhiteSpace(s[end])) end++;
        string op = s[..end].ToUpperInvariant();
        if (op.StartsWith('.') && Directives.Contains(op[1..])) op = op[1..];
        return new(line, label, op, Syntax.Split(s[end..]));
    }
    public AssemblyResult AssembleFile(string path, AssemblerOptions? options = null)
    {
        options ??= new();
        if (options.Syntax != SourceSyntax.G850asm)
        {
            string full = Path.GetFullPath(path);
            var lines = BuiltinSyntax.Lines(File.ReadAllText(full, options.SourceEncoding));
            if (BuiltinSyntax.Resolve(options.Syntax, lines) == SourceSyntax.Builtin) return Builtin(full, lines, options);
        }
        var statements = new List<Statement>(); var active = new HashSet<string>(FileNames); var inputFiles = new HashSet<string>(FileNames); bool ended = false;
        void Read(string file)
        {
            file = Path.GetFullPath(file);
            inputFiles.Add(file);
            if (active.Count >= 64 || !active.Add(file)) throw new AssemblyException($"Recursive INCLUDE: {file}");
            try
            {
                int number = 0;
                foreach (string text in File.ReadLines(file, options.SourceEncoding))
                {
                    if (ended) break;
                    var source = new SourceLine(file, ++number, text);
                    try
                    {
                        var statement = Parse(source);
                        if (statement.Op == "INCLUDE")
                        {
                            RequireCount(statement, 1);
                            if (statement.Label != null) throw new AssemblyException("INCLUDE cannot have a label");
                            Read(FindFile(Syntax.String(statement.Args[0]), file, options));
                        }
                        else { statements.Add(statement); if (statement.Op == "END") ended = true; }
                    }
                    catch (Exception e) when (e is AssemblyException or IOException or DecoderFallbackException) { throw At(source, e.Message); }
                }
            }
            finally { active.Remove(file); }
        }
        Read(path); var result = Assemble(statements, options); return result with { InputFiles = result.InputFiles.Concat(inputFiles).Distinct(FileNames).ToArray() };
    }
    public AssemblyResult AssembleText(string text, AssemblerOptions? options = null, string fileName = "<input>")
    {
        options ??= new();
        if (options.Syntax != SourceSyntax.G850asm)
        {
            var lines = BuiltinSyntax.Lines(text);
            if (BuiltinSyntax.Resolve(options.Syntax, lines) == SourceSyntax.Builtin) return Builtin(fileName, lines, options);
        }
        var statements = new List<Statement>(); int n = 0;
        foreach (string line in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            var source = new SourceLine(fileName, ++n, line);
            try { var statement = Parse(source); statements.Add(statement); if (statement.Op == "END") break; }
            catch (AssemblyException e) { throw At(source, e.Message); }
        }
        return Assemble(statements, options);
    }
    private static AssemblyResult Builtin(string file, string[] lines, AssemblerOptions options)
    {
        if (options.Defines.Count != 0) throw new AssemblyException("-D is not for the built-in assembler's syntax");
        return BuiltinAssembler.Assemble(file, lines, options);
    }
    private static AssemblyException At(SourceLine line, string message) => new($"{line.File}({line.Number}): error: {message}");
    private static void RequireCount(Statement s, int min, int? max = null)
    {
        if (s.Args.Length < min || s.Args.Length > (max ?? min)) throw new AssemblyException($"{s.Op} requires {(max == null ? min.ToString() : $"{min}..{max}")} operand(s)");
    }
    private static string FindFile(string path, string source, AssemblerOptions options)
    {
        // Windows で書いたソースの "inc\\defs.inc" も、ほかの OS で開けるようにする
        if (Path.DirectorySeparatorChar == '/') path = path.Replace('\\', '/');
        var candidates = new[] { Path.Combine(Path.GetDirectoryName(source) ?? ".", path) }.Concat(options.IncludeDirectories.Select(d => Path.Combine(d, path)));
        return candidates.FirstOrDefault(File.Exists) is string result ? Path.GetFullPath(result) : throw new AssemblyException($"File not found: {path}");
    }
    private sealed class NeededException(string name) : Exception { public string Name => name; }
    private static AssemblyResult Assemble(List<Statement> statements, AssemblerOptions options)
    {
        if (options.Origin is < 0 or > 0xffff) throw new AssemblyException("Origin must be 0000h..FFFFh");
        var knownNames = new HashSet<string>(options.Defines.Keys, StringComparer.OrdinalIgnoreCase);
        foreach (string name in knownNames) if (!Name(name) || Registers.Contains(name)) throw new AssemblyException($"Invalid symbol: {name}");
        foreach (var s in statements)
        {
            // An operand C is the register, so a symbol C would never be used: say so.
            if (s.Label != null && Registers.Contains(s.Label)) throw At(s.Source, $"The name of a register is not a symbol: {s.Label}");
            if (s.Label != null && !knownNames.Add(s.Label)) throw At(s.Source, $"Duplicate symbol: {s.Label}");
            if (s.Op == "EQU" && s.Label == null) throw At(s.Source, "EQU requires a label");
        }
        var previous = new Dictionary<string, long>(options.Defines, StringComparer.OrdinalIgnoreCase);
        var binaryFiles = new Dictionary<Statement, byte[]>();
        var binaryPaths = new HashSet<string>(FileNames);
        var previousLayout = Array.Empty<(int, int)>();
        List<ListingLine> listing = []; Dictionary<string, long> symbols = []; int finalPc = options.Origin; bool converged = false;
        int? start = null; string? startError = null;
        for (int pass = 0; pass < 65; pass++)
        {
            bool strict = converged;
            symbols = new(options.Defines, StringComparer.OrdinalIgnoreCase); listing = []; var layout = new List<(int, int)>();
            int pc = options.Origin; start = null; startError = null;
            var equs = statements.Select((s, i) => (s, i)).Where(x => x.s.Op == "EQU" && x.s.Label != null).ToDictionary(x => x.s.Label!, StringComparer.OrdinalIgnoreCase);
            var resolving = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var equValues = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
            long Known(string name)
            {
                if (equValues.TryGetValue(name, out long cached)) return cached;
                if (equs.ContainsKey(name)) throw new NeededException(name);
                return previous.TryGetValue(name, out long value) ? value : throw new AssemblyException($"Undefined symbol: {name}");
            }
            // An EQU needs other EQUs: these are worked out first, from a list and not by recursion, which a long chain would overflow.
            long ResolveFinal(string name)
            {
                if (!equs.ContainsKey(name) || equValues.ContainsKey(name)) return Known(name);
                var waiting = new Stack<string>([name]); resolving.Clear(); resolving.Add(name);
                while (waiting.TryPeek(out string? top))
                {
                    var equ = equs[top]; RequireCount(equ.s, 1);
                    try { equValues[top] = new Expression(equ.s.Args[0], Known, previousLayout[equ.i].Item1).Evaluate(); resolving.Remove(waiting.Pop()); }
                    catch (NeededException e)
                    {
                        if (!resolving.Add(e.Name)) throw new AssemblyException($"Cyclic EQU definition: {e.Name}");
                        waiting.Push(e.Name);
                    }
                }
                return equValues[name];
            }
            foreach (var s in statements)
            {
                try
                {
                    long Eval(string expression)
                    {
                        long Symbol(string name)
                        {
                            if (strict) return ResolveFinal(name);
                            if (symbols.TryGetValue(name, out long v) || previous.TryGetValue(name, out v)) return v;
                            return 0;
                        }
                        try { return new Expression(expression, Symbol, pc).Evaluate(); }
                        catch (ValueException) when (!strict) { return 0; }
                    }
                    int Range(string expression, int min, int max)
                    {
                        long v = Eval(expression);
                        if (v < min || v > max) { if (strict) throw new AssemblyException($"Value {v} outside {min}..{max}"); return min; }
                        return (int)v;
                    }
                    if (s.Label != null && s.Op != "EQU") symbols[s.Label] = pc;
                    int address = pc; byte[] data = [];
                    switch (s.Op)
                    {
                        case "": break;
                        case "EQU": RequireCount(s, 1); symbols[s.Label!] = Eval(s.Args[0]); break;
                        case "ORG": RequireCount(s, 1); pc = Range(s.Args[0], 0, 0xffff); address = pc; break;
                        case "DB": case "DEFB": case "DEFM": case "BYTE": case "DW": case "DEFW": case "WORD":
                        {
                            if (s.Args.Length == 0) throw new AssemblyException($"{s.Op} requires data");
                            int width = s.Op is "DW" or "DEFW" or "WORD" ? 2 : 1;
                            var values = new List<byte>();
                            foreach (string arg in s.Args)
                            {
                                if (arg.StartsWith('"'))
                                {
                                    if (width != 1) throw new AssemblyException("Strings are only valid in DB");
                                    foreach (char c in Syntax.Bytes(arg)) values.Add((byte)c);
                                }
                                else
                                {
                                    int v = Range(arg, -(1 << (width * 8 - 1)), (1 << (width * 8)) - 1);
                                    for (int i = 0; i < width; i++) values.Add((byte)(v >> (8 * i)));
                                }
                            }
                            data = values.ToArray(); break;
                        }
                        case "DS": case "DEFS": case "SPACE": case "ALIGN":
                        {
                            RequireCount(s, 1, 2); int count = Range(s.Args[0], s.Op == "ALIGN" ? 1 : 0, 0x10000);
                            if (s.Op == "ALIGN") count = (count - pc % count) % count;
                            byte fill = s.Args.Length == 2 ? (byte)Range(s.Args[1], 0, 255) : options.Fill;
                            data = new byte[count]; if (fill != 0) Array.Fill(data, fill); break;
                        }
                        case "INCBIN":
                        {
                            RequireCount(s, 1, 3);
                            if (!binaryFiles.TryGetValue(s, out byte[]? raw))
                            {
                                string path = FindFile(Syntax.String(s.Args[0]), s.Source.File, options); binaryPaths.Add(path);
                                if (new FileInfo(path).Length > 0x10000) throw new AssemblyException($"INCBIN file is larger than 64 KiB: {path}");
                                binaryFiles[s] = raw = File.ReadAllBytes(path);
                            }
                            int offset = s.Args.Length >= 2 ? Range(s.Args[1], 0, raw.Length) : 0;
                            int length = s.Args.Length >= 3 ? Range(s.Args[2], 0, raw.Length - offset) : raw.Length - offset;
                            data = raw[offset..(offset + length)]; break;
                        }
                        case "ASSERT": RequireCount(s, 1); if (Eval(s.Args[0]) == 0 && strict) throw new AssemblyException("ASSERT failed"); break;
                        case "END":
                            RequireCount(s, 0, 1);
                            // The address is kept for the start record; a mistake in it is only an error when that is asked for.
                            if (s.Args.Length == 1 && strict)
                                try { start = Range(s.Args[0], 0, 0xffff); }
                                catch (Exception e) when (e is AssemblyException or OverflowException or DivideByZeroException) { startError = e.Message; }
                            break;
                        case "INCLUDE": throw new AssemblyException("INCLUDE requires AssembleFile");
                        default: data = new InstructionEncoder(Eval, pc, strict).Encode(s.Op, s.Args); break;
                    }
                    // Before the last pass the layout is provisional, and may reach too far for a while.
                    if ((long)pc + data.Length > (strict ? 0x10000 : 0x20000)) throw new AssemblyException("Output exceeds the 16-bit address space (FFFFh)");
                    listing.Add(new(s.Source, address, data)); layout.Add((address, data.Length)); pc += data.Length;
                }
                catch (Exception e) when (e is AssemblyException or OverflowException or DivideByZeroException or IOException or UnauthorizedAccessException) { throw At(s.Source, e.Message); }
            }
            finalPc = pc;
            bool same = previousLayout.SequenceEqual(layout) && previous.Count == symbols.Count && previous.All(x => symbols.TryGetValue(x.Key, out long v) && v == x.Value);
            if (strict)
            {
                if (!same) throw new AssemblyException("Assembly layout changed during final pass");
                break;
            }
            // A stable pass with missing names must still run strictly to diagnose them.
            converged = same;
            if (!same && pass == 63) throw new AssemblyException("Assembly layout did not converge (cyclic EQU/ORG)");
            previous = symbols; previousLayout = layout.ToArray();
        }
        var emitted = listing.Where(x => x.Bytes.Length != 0).ToArray();
        int origin = emitted.Length == 0 ? Math.Min(finalPc, 0xffff) : emitted.Min(x => x.Address);
        int endAddress = emitted.Length == 0 ? origin : emitted.Max(x => x.Address + x.Bytes.Length);
        var binary = new byte[endAddress - origin]; Array.Fill(binary, options.Fill); var occupied = new bool[binary.Length];
        foreach (var line in emitted)
            for (int i = 0; i < line.Bytes.Length; i++)
            {
                int index = line.Address + i - origin;
                if (occupied[index]) throw At(line.Source, $"Overlapping output at {line.Address + i:X4}h");
                occupied[index] = true; binary[index] = line.Bytes[i];
            }
        return new(origin, binary, symbols, listing) { InputFiles = binaryPaths.ToArray(), Start = start, StartError = startError };
    }
}
