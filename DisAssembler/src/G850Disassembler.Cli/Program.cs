using System.Globalization;
using System.Text;
using G850Assembler;
using G850Disassembler;

Console.OutputEncoding = new UTF8Encoding(false);
try { return Run(args); }
catch (Exception e) when (e is DisassemblyException or IOException or UnauthorizedAccessException or ArgumentException or OverflowException)
{ Console.Error.WriteLine(e is DisassemblyException ? e.Message : "error: " + e.Message); return 1; }

static int Run(string[] args)
{
    string? input = null, output = null, pageText = null; InputFormat? format = null; int? origin = null;
    bool labels = true, addresses = true, bytes = true, force = false;
    for (int i = 0; i < args.Length; i++)
    {
        string Next() => ++i < args.Length ? args[i] : throw new DisassemblyException($"Missing value for {args[i - 1]}");
        switch (args[i].ToLowerInvariant())
        {
            case "-h": case "--help": Help(); return 0;
            case "--version": Console.WriteLine("g850dasm 0.1.0 (Z80)"); return 0;
            case "-o": case "--output": output = Next(); break;
            case "-f": case "--format":
                string f = Next().ToLowerInvariant();
                format = f switch { "raw" or "bin" => InputFormat.Raw, "hex" or "ihex" => InputFormat.IntelHex, "rom" => InputFormat.Rom, _ => throw new DisassemblyException("Format must be raw, hex or rom") }; break;
            case "--org": origin = Number(Next()); break;
            case "--page": pageText = Next(); break;
            case "--force": force = true; break;
            case "--no-labels": labels = false; break;
            case "--no-addresses": addresses = false; break;
            case "--no-bytes": bytes = false; break;
            default:
                if (args[i].StartsWith('-')) throw new DisassemblyException($"Unknown option: {args[i]}");
                if (input != null) throw new DisassemblyException("Specify one input file"); input = args[i]; break;
        }
    }
    if (input == null) { Help(); return args.Length == 0 ? 0 : 1; }
    format ??= pageText != null ? InputFormat.Rom : InputImage.Guess(input);
    // A ROM saved as .bin is told by its size: whole 16 KiB pages and more than the 64 KiB a Z80 BIN can be.
    if (format == InputFormat.Raw && origin == null && File.Exists(input) && new FileInfo(input).Length > 0x10000)
        try { InputImage.RomLayout(new FileInfo(input).Length); format = InputFormat.Rom; } catch (DisassemblyException) { }
    var settings = new DisassemblerOptions { GenerateLabels = labels, ShowAddresses = addresses, ShowBytes = bytes };
    string inputPath = Path.GetFullPath(input);
    // Windows と macOS の標準のファイルシステムは大文字小文字を区別しない。Linux では a.asm と A.ASM は別のファイル
    StringComparison pathComparison = OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;

    // What to write: one file, or for a whole ROM one file for each page.
    var jobs = new List<(string Path, int? Page, bool Named)>();
    if (format == InputFormat.Rom && (pageText == null || pageText.Equals("all", StringComparison.OrdinalIgnoreCase)))
    {
        if (origin != null) throw new DisassemblyException("--org with ROM input needs one page (--page N)");
        int pages = InputImage.RomLayout(new FileInfo(inputPath).Length).Pages;
        string basePath = Path.ChangeExtension(output ?? input, null);
        for (int page = 0; page < pages; page++) jobs.Add(($"{basePath}_p{page:D2}.asm", page, false));
    }
    else
    {
        int? page = null;
        if (pageText != null)
            page = int.TryParse(pageText, NumberStyles.None, CultureInfo.InvariantCulture, out int number) ? number : throw new DisassemblyException("--page takes a page number (0, 1, 2 ...) or all");
        jobs.Add((output ?? (page == null ? Path.ChangeExtension(input, ".asm") : Path.ChangeExtension(input, null) + $"_p{page:D2}.asm"), page, output != null));
    }
    foreach (var job in jobs)
    {
        string outputPath = Path.GetFullPath(job.Path);
        if (string.Equals(inputPath, outputPath, pathComparison)) throw new DisassemblyException("Output would overwrite the input file");
        // HELLO.BIN made from hello.asm leads back to hello.asm: a source must not be lost to a default name.
        if (!job.Named && !force && !Disassembler.MayReplace(outputPath)) throw new DisassemblyException($"{outputPath} exists and was not written by g850dasm. Name the output with -o, or replace it with --force");
    }
    foreach (var job in jobs)
    {
        string outputPath = Path.GetFullPath(job.Path);
        var result = new Disassembler().DisassembleFile(inputPath, format.Value, origin, job.Page, settings);
        Directory.CreateDirectory(Path.GetDirectoryName(outputPath)!);
        string temp = outputPath + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try { File.WriteAllText(temp, result.Source, new UTF8Encoding(false)); File.Move(temp, outputPath, true); }
        finally { if (File.Exists(temp)) File.Delete(temp); }
        Console.WriteLine($"OK: {result.Image.Length} bytes, origin={result.Image.Origin:X4}h, {result.InstructionCount} instructions, {result.DataByteCount} DB bytes -> {outputPath}");
    }
    return 0;
}

static int Number(string text)
{
    try
    {
        int value = Assembler.ParseAddress(text);
        return value is >= 0 and <= 0xffff ? value : throw new DisassemblyException($"Address must be 0000h..FFFFh: {text}");
    }
    catch (AssemblyException e) { throw new DisassemblyException(e.Message); }
}

static void Help() => Console.WriteLine("""
g850dasm 0.1.0 - SHARP PC-G850 series / Z80 disassembler
Usage: g850dasm input-file [options]
  -f, --format raw|hex|rom  raw: Z80 machine code (BIN), hex: Intel HEX, rom: PC-G850 ROM image
                            (default: .hex = hex, .rom = rom, anything else raw)
  --org ADDRESS             RAW load address (required for RAW); for one ROM page, overrides 8000h/C000h
  --page N|all              ROM page (default: all, one file for each page: NAME_p00.asm ...)
  -o, --output PATH         Assembly output (default: input-file.asm; for all ROM pages, the base name)
  --force                   Replace an existing source with the default output
  --no-labels               Keep branch targets numeric
  --no-addresses            Hide addresses in comments
  --no-bytes                Hide machine bytes in comments
  -h, --help                Show this help
  --version                 Show version
ROM page 0 is disassembled at 8000h, the other pages at C000h, where the Z80 sees them.
Addresses are hexadecimal: 100, $100, &H100, 0x100 or 100h.
Exit code: 0 success, 1 error.
""");
