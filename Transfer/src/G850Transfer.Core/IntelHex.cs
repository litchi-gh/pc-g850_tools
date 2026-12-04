// Copied from pc-g850_tools/RomDump/src/G850RomDump.Core/IntelHex.cs (2026-12-03), with the start address records
// (types 03 and 05) and the reading of a whole file added for G850Transfer.
using System.Globalization;
using System.Text;

namespace G850Transfer;

/// <summary>One Intel HEX record. Type 00 is data, 01 is the end, 05 (and 03) the start address.</summary>
public sealed record HexRecord(int Type, int Address, byte[] Data);

public static class IntelHex
{
    /// <summary>Reads one line such as ":10010000...CC". Spaces around it are allowed; letters may be either case.</summary>
    public static bool TryParse(string line, out HexRecord? record, out string error)
    {
        record = null; error = "";
        var text = line.Trim();
        if (text.Length == 0 || text[0] != ':') { error = "「:」で始まっていない"; return false; }
        if (text.Length < 11 || (text.Length - 1) % 2 != 0) { error = "長さが合わない"; return false; }
        var bytes = new byte[(text.Length - 1) / 2];
        for (int i = 0; i < bytes.Length; i++)
            if (!byte.TryParse(text.AsSpan(1 + i * 2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out bytes[i])) { error = "16 進でない文字がある"; return false; }
        int length = bytes[0];
        if (bytes.Length != length + 5) { error = "長さが合わない"; return false; }
        if (bytes.Aggregate(0, (sum, b) => sum + b) % 256 != 0) { error = "チェックサムが合わない"; return false; }
        record = new HexRecord(bytes[3], bytes[1] << 8 | bytes[2], bytes[4..(4 + length)]);
        return true;
    }

    /// <summary>
    /// Writes blocks as data records and an end record. The letters are capitals and only types 00 and 01 are written,
    /// as the monitor's R takes them (it stops at the start address records 03 and 05; pc-g850_tools docs/tools/11_TRANSFER.md §11.4.2).
    /// </summary>
    public static string Format(IEnumerable<(int Address, byte[] Data)> blocks, int perLine = 16, string lineEnd = "\r\n")
    {
        var text = new StringBuilder();
        foreach (var (address, data) in blocks)
            for (int i = 0; i < data.Length; i += perLine)
            {
                int n = Math.Min(perLine, data.Length - i), at = address + i;
                int sum = n + (at >> 8 & 0xff) + (at & 0xff);
                text.Append(':').Append(n.ToString("X2")).Append((at & 0xffff).ToString("X4")).Append("00");
                for (int k = 0; k < n; k++) { text.Append(data[i + k].ToString("X2")); sum += data[i + k]; }
                text.Append((-sum & 0xff).ToString("X2")).Append(lineEnd);
            }
        return text.Append(":00000001FF").Append(lineEnd).ToString();
    }

    public static string Format(int address, byte[] data, int perLine = 16, string lineEnd = "\r\n") => Format([(address, data)], perLine, lineEnd);

    /// <summary>
    /// Reads a whole Intel HEX file: the data records, and the start address of a type 05 (or 03) record. Lines that are
    /// not records (blank lines, the end-of-file code 1Ah) are skipped; nothing after the end record is read.
    /// </summary>
    /// <exception cref="FormatException">A record is broken, or of a type that has no meaning for 64 KB (02 or 04 with a value)</exception>
    public static (List<HexRecord> Data, int? Start) ReadFile(string text)
    {
        var data = new List<HexRecord>();
        int? start = null;
        int number = 0;
        foreach (var raw in text.Replace("\x1a", "\n").Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            number++;
            var line = raw.Trim();
            if (line.Length == 0) continue;
            if (!TryParse(line, out var record, out var error)) throw new FormatException($"{number} 行目: {error}");
            switch (record!.Type)
            {
                case 0: if (record.Data.Length != 0) data.Add(record); break;
                case 1: return (data, start);
                case 3: if (record.Data.Length == 4) start = (record.Data[2] << 8 | record.Data[3]) & 0xffff; break;   // CS:IP; the Z80 uses IP
                case 5: if (record.Data.Length == 4) start = (record.Data[2] << 8 | record.Data[3]) & 0xffff; break;
                case 2 or 4:
                    if (record.Data.Any(b => b != 0)) throw new FormatException($"{number} 行目: 64KB より上の番地の行（種類 {record.Type:X2}）は使えません");
                    break;
                default: throw new FormatException($"{number} 行目: 知らない種類の行 {record.Type:X2}");
            }
        }
        return (data, start);
    }
}
