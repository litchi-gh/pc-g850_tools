using System.Globalization;
using System.Text;

namespace G850RomDump;

/// <summary>One Intel HEX record. Type 00 is data, 01 is the end.</summary>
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

    /// <summary>Writes blocks as data records and an end record, with CR LF.</summary>
    public static string Format(IEnumerable<(int Address, byte[] Data)> blocks, int perLine = 16)
    {
        var text = new StringBuilder();
        foreach (var (address, data) in blocks)
            for (int i = 0; i < data.Length; i += perLine)
            {
                int n = Math.Min(perLine, data.Length - i), at = address + i;
                int sum = n + (at >> 8 & 0xff) + (at & 0xff);
                text.Append(':').Append(n.ToString("X2")).Append((at & 0xffff).ToString("X4")).Append("00");
                for (int k = 0; k < n; k++) { text.Append(data[i + k].ToString("X2")); sum += data[i + k]; }
                text.Append((-sum & 0xff).ToString("X2")).Append("\r\n");
            }
        return text.Append(":00000001FF\r\n").ToString();
    }

    public static string Format(int address, byte[] data, int perLine = 16) => Format([(address, data)], perLine);
}
