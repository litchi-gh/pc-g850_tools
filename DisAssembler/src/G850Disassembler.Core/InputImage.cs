using System.Text;

namespace G850Disassembler;

public enum InputFormat { Raw, IntelHex, Rom }
public sealed class DisassemblyException(string message) : Exception(message);
/// <summary>Bytes that sit at one address after another.</summary>
public sealed record Segment(int Origin, byte[] Data);

/// <summary>What is disassembled: one or more blocks of a 64 KiB Z80 address space.</summary>
public sealed record InputImage(IReadOnlyList<Segment> Segments, InputFormat Format, string Description)
{
    public const int PageSize = 0x4000;
    /// <summary>The 64 bytes of RAM a g800 ROM image may carry before its pages.</summary>
    public const int RamHeaderSize = 64;
    public int Origin => Segments.Count == 0 ? 0 : Segments[0].Origin;
    public int Length => Segments.Sum(x => x.Data.Length);

    /// <summary>
    /// The address the Z80 sees a ROM page at: page 0 sits at 8000h..BFFFh all the time, the others come in at C000h..FFFFh when port 69h selects them.
    /// </summary>
    public static int RomPageAddress(int page) => page == 0 ? 0x8000 : 0xC000;
    /// <summary>Whether a .bin is a ROM saved under that name: whole 16 KiB pages and more than the 64 KiB a Z80 BIN can be.</summary>
    public static bool RomBySize(string path)
    {
        try { long length = new FileInfo(path).Length; if (length <= 0x10000) return false; RomLayout(length); return true; }
        catch (Exception e) when (e is DisassemblyException or IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return false; }
    }
    /// <summary>The source of one page of a ROM: NAME_p00.asm, NAME_p01.asm ...</summary>
    public static string PageSource(string path, int page) => Path.ChangeExtension(path, null) + $"_p{page:D2}.asm";
    /// <summary>The number of 16 KiB pages in a ROM image, and the length of the RAM header before them (0 or 64).</summary>
    public static (int Pages, int Header) RomLayout(long fileLength)
    {
        int header = fileLength % PageSize == RamHeaderSize ? RamHeaderSize : 0;
        if ((fileLength - header) % PageSize != 0 || fileLength - header < PageSize)
            throw new DisassemblyException($"A ROM image is 16 KiB pages (optionally after a {RamHeaderSize}-byte RAM header); {fileLength} bytes is not");
        long pages = (fileLength - header) / PageSize;
        if (pages > 64) throw new DisassemblyException($"A ROM image has at most 64 pages; this one would have {pages}");
        return ((int)pages, header);
    }

    public static InputImage Read(byte[] file, InputFormat format, int? origin = null, int? page = null)
    {
        if (page != null && format != InputFormat.Rom) throw new DisassemblyException("--page is for ROM input only");
        switch (format)
        {
            case InputFormat.Raw:
                if (origin == null) throw new DisassemblyException("RAW input requires a start address (--org)");
                ValidateRange(origin.Value, file.Length);
                return new([new(origin.Value, (byte[])file.Clone())], format, $"RAW, {file.Length} bytes");
            case InputFormat.IntelHex:
                if (origin != null) throw new DisassemblyException("Intel HEX input carries its addresses; --org is for RAW and ROM only");
                return ParseIntelHex(file);
            case InputFormat.Rom:
            {
                var (pages, header) = RomLayout(file.Length);
                if (page == null) throw new DisassemblyException($"Select a ROM page with --page (0..{pages - 1})");
                if (page < 0 || page >= pages) throw new DisassemblyException($"ROM page {page} does not exist (this image has 0..{pages - 1})");
                int address = origin ?? RomPageAddress(page.Value), offset = header + page.Value * PageSize;
                ValidateRange(address, PageSize);
                string where = header == 0 ? $"file offset {offset:X5}h" : $"file offset {offset:X5}h, after the {header}-byte RAM header";
                return new([new(address, file[offset..(offset + PageSize)])], format, $"ROM page {page} of {pages} ({where}), {PageSize} bytes");
            }
            default: throw new DisassemblyException("Unknown input format");
        }
    }
    public static InputImage ReadFile(string path, InputFormat format, int? origin = null, int? page = null)
    {
        long length = new FileInfo(path).Length;
        long limit = format switch { InputFormat.Raw => 0x10000, InputFormat.Rom => 64L * PageSize + RamHeaderSize, _ => 0x10000 * 4 + 0x10000 };
        if (length > limit) throw new DisassemblyException(format == InputFormat.Raw ? "RAW input exceeds the Z80 64 KiB address space" : "Input file is too large");
        return Read(File.ReadAllBytes(path), format, origin, page);
    }
    /// <summary>The format a file name suggests when none is given: .hex is Intel HEX, .rom is a ROM image, anything else RAW.</summary>
    public static InputFormat Guess(string path) => Path.GetExtension(path).ToLowerInvariant() switch { ".hex" or ".ihx" => InputFormat.IntelHex, ".rom" => InputFormat.Rom, _ => InputFormat.Raw };

    private static InputImage ParseIntelHex(byte[] file)
    {
        var memory = new SortedDictionary<int, byte>(); long upper = 0; int number = 0; bool ended = false;
        // Lines may end in CR LF, LF or CR alone; the PC-G850 monitor's W command ends the file with 1Ah (EOF).
        foreach (string raw in Encoding.ASCII.GetString(file).Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            number++;
            string line = raw.Trim().TrimEnd('\x1a');
            if (line.Length == 0) continue;
            if (ended) throw new DisassemblyException($"Intel HEX line {number}: data after the end record");
            if (line[0] != ':' || line.Length < 11 || line.Length % 2 == 0 || !line[1..].All(Uri.IsHexDigit)) throw new DisassemblyException($"Intel HEX line {number}: not a record");
            byte[] record = Convert.FromHexString(line[1..]);
            if (record.Length != record[0] + 5) throw new DisassemblyException($"Intel HEX line {number}: length does not match");
            if ((byte)record.Sum(x => x) != 0) throw new DisassemblyException($"Intel HEX line {number}: checksum error");
            int address = record[1] << 8 | record[2], type = record[3];
            byte[] data = record[4..^1];
            switch (type)
            {
                case 0:
                    for (int i = 0; i < data.Length; i++)
                    {
                        long far = upper + address + i;
                        if (far > 0xffff) throw new DisassemblyException($"Intel HEX line {number}: address {far:X}h is beyond FFFFh");
                        int at = (int)far;
                        if (!memory.TryAdd(at, data[i])) throw new DisassemblyException($"Intel HEX line {number}: address {at:X4}h is given twice");
                    }
                    break;
                case 1: ended = true; break;
                case 2: case 4:
                    if (data.Length != 2) throw new DisassemblyException($"Intel HEX line {number}: bad address record");
                    upper = (long)(data[0] << 8 | data[1]) << (type == 2 ? 4 : 16); // long: 8000h and up do not wrap
                    break;
                case 3: case 5: break; // start address: the Z80 has none to keep
                default: throw new DisassemblyException($"Intel HEX line {number}: unknown record type {type:X2}");
            }
        }
        if (memory.Count == 0) throw new DisassemblyException("Intel HEX file has no data");
        var segments = new List<Segment>(); int start = -1, previous = -2; var bytes = new List<byte>();
        foreach (var (address, value) in memory)
        {
            if (address != previous + 1) { if (bytes.Count != 0) segments.Add(new(start, bytes.ToArray())); bytes.Clear(); start = address; }
            bytes.Add(value); previous = address;
        }
        segments.Add(new(start, bytes.ToArray()));
        string blocks = segments.Count == 1 ? "1 block" : $"{segments.Count} blocks";
        return new(segments, InputFormat.IntelHex, $"Intel HEX, {memory.Count} bytes in {blocks}");
    }
    internal static void ValidateRange(int origin, int length)
    {
        if (origin is < 0 or > 0xffff || length < 0 || (long)origin + length > 0x10000)
            throw new DisassemblyException("Image must fit in addresses 0000h..FFFFh");
    }
}
