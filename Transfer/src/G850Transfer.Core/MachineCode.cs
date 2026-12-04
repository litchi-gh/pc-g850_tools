using System.Text;
using G850Assembler;

namespace G850Transfer;

/// <summary>
/// Machine code to send to the monitor's R: the blocks of bytes, where they go, and where to run them. Made from a BIN
/// (with its address), an Intel HEX, or a source that G850Assembler.Core assembles.
/// </summary>
public sealed class MachineImage
{
    /// <summary>The first address of the machine-code area that USER reserves (docs/tools/11_TRANSFER.md §11.1).</summary>
    public const int AreaStart = 0x0100;

    public IReadOnlyList<(int Address, byte[] Data)> Blocks { get; }
    /// <summary>The address of END (g850asm) or of a start address record (type 05 or 03); null when there is none.</summary>
    public int? Start { get; }
    /// <summary>Where it came from, for the log.</summary>
    public string Origin { get; }

    public MachineImage(IEnumerable<(int Address, byte[] Data)> blocks, int? start, string origin)
    {
        Blocks = [.. blocks.Where(b => b.Data.Length != 0).OrderBy(b => b.Address)];
        if (Blocks.Count == 0) throw new FormatException("機械語のバイトがありません");
        foreach (var (address, data) in Blocks)
            if (address < 0 || address + data.Length > 0x10000) throw new FormatException($"{address:X4}h からの {data.Length} バイトが FFFFh を超えます");
        for (int i = 1; i < Blocks.Count; i++)
            if (Blocks[i].Address < Blocks[i - 1].Address + Blocks[i - 1].Data.Length) throw new FormatException($"{Blocks[i].Address:X4}h が重なっています");
        Start = start;
        Origin = origin;
    }

    /// <summary>The lowest address.</summary>
    public int Low => Blocks[0].Address;
    /// <summary>The highest address (the last byte).</summary>
    public int High => Blocks.Max(b => b.Address + b.Data.Length - 1);
    public int Size => Blocks.Sum(b => b.Data.Length);
    /// <summary>Where to run it: the start address, or the lowest address when there is none.</summary>
    public int Run => Start ?? Low;

    /// <summary>The end address to give USER so that the area 0100h.. holds all of it.</summary>
    public int UserEnd => Math.Max(High, AreaStart);
    public string UserCommand => $"USER{UserEnd:X}";
    public string RunCommand => $"G{Run:X}";
    public string CallCommand => $"CALL &H{Run:X}";
    /// <summary>What the monitor's R shows when it has taken the lines (seen in the emulator for one block).</summary>
    public string InfoText => $"INFO:{Low:X4}-{High:X4}";

    /// <summary>Things to tell before sending: places the area does not cover, ROM, a start outside the bytes.</summary>
    public List<string> Warnings()
    {
        var list = new List<string>();
        if (Low < AreaStart) list.Add($"{Low:X4}h は機械語の領域（0100h〜）の外です。本体のシステムが使う所を書き換えます");
        if (High >= 0x8000) list.Add($"{High:X4}h は ROM の範囲（8000h〜）です。R はそこに書きません");
        else if (High >= 0x7000) list.Add($"{High:X4}h まで使います。USER で取れる大きさを超えるかもしれません（本体の RAM の残りしだい）");
        if (Start is int s && !Blocks.Any(b => s >= b.Address && s < b.Address + b.Data.Length)) list.Add($"実行の番地 {s:X4}h は送るバイトの外です");
        return list;
    }

    /// <summary>The Intel HEX for the monitor's R: capitals, 16 bytes a line, types 00 and 01 only, the line end of the settings.</summary>
    public string MonitorHex(string lineEnd) => IntelHex.Format(Blocks, 16, lineEnd);

    public static MachineImage FromBin(byte[] data, int address, string name = "BIN")
    {
        if (address is < 0 or > 0xffff) throw new FormatException("置く番地は 0000h〜FFFFh です");
        return new MachineImage([(address, data)], null, $"{name}（{address:X4}h から）");
    }

    /// <summary>An Intel HEX file. Data records next to each other become one block.</summary>
    public static MachineImage FromHex(string text, string name = "HEX")
    {
        var (records, start) = IntelHex.ReadFile(text);
        var blocks = new List<(int Address, List<byte> Data)>();
        foreach (var r in records.OrderBy(r => r.Address))
        {
            if (blocks.Count != 0 && blocks[^1].Address + blocks[^1].Data.Count == r.Address) blocks[^1].Data.AddRange(r.Data);
            else blocks.Add((r.Address, [.. r.Data]));
        }
        return new MachineImage(blocks.Select(b => (b.Address, b.Data.ToArray())), start, name);
    }

    /// <summary>Assembles a source with g850asm's core. The address of END is where to run it.</summary>
    /// <exception cref="AssemblyException">The source has an error</exception>
    public static MachineImage FromAsm(string path, IEnumerable<string> includeDirectories)
    {
        var result = new Assembler().AssembleFile(path, new AssemblerOptions { IncludeDirectories = [.. includeDirectories] });
        return new MachineImage(result.Blocks(), result.Start, Path.GetFileName(path) + "（g850asm でアセンブル）");
    }

    /// <summary>
    /// Reads a file: .asm/.s/.z80 assembled, .hex/.ihx Intel HEX, a .txt that holds only Intel HEX lines (as a terminal
    /// saves W) also Intel HEX, anything else a BIN at <paramref name="address"/>.
    /// </summary>
    public static MachineImage FromFile(string path, int address, IEnumerable<string> includeDirectories)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (ext is ".asm" or ".s" or ".z80") return FromAsm(path, includeDirectories);
        var bytes = File.ReadAllBytes(path);
        if (ext is ".hex" or ".ihx" || ext == ".txt" && LooksLikeHex(bytes)) return FromHex(Encoding.Latin1.GetString(bytes), Path.GetFileName(path));
        return FromBin(bytes, address, Path.GetFileName(path));
    }

    /// <summary>True when every line that is not empty starts with a colon (the end-of-file code may follow).</summary>
    public static bool LooksLikeHex(byte[] bytes)
    {
        var lines = Encoding.Latin1.GetString(bytes).Split('\n').Select(l => l.Trim('\r', ' ', '\t', '\x1a', '\0')).Where(l => l.Length != 0).ToList();
        return lines.Count != 0 && lines.All(l => l[0] == ':');
    }

    /// <summary>True for the files FromFile reads as BIN (they need an address).</summary>
    public static bool IsBin(string path)
    {
        string ext = Path.GetExtension(path).ToLowerInvariant();
        if (ext is ".asm" or ".s" or ".z80" or ".hex" or ".ihx") return false;
        if (ext != ".txt") return true;
        try { return !LooksLikeHex(File.ReadAllBytes(path)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return true; }
    }

    /// <summary>The folders searched for INCLUDE besides the source's: Assembler/include of pc-g850_tools, found from <paramref name="from"/> upwards.</summary>
    public static List<string> DefaultIncludeDirectories(string from)
    {
        var list = new List<string>();
        for (var dir = new DirectoryInfo(from); dir is not null; dir = dir.Parent)
        {
            string candidate = Path.Combine(dir.FullName, "Assembler", "include");
            if (Directory.Exists(candidate)) { list.Add(candidate); break; }
        }
        return list;
    }
}
