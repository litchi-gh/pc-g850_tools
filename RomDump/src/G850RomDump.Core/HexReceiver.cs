using System.Text;

namespace G850RomDump;

/// <summary>What one W command sent: the records, the problems found, and the text as it came.</summary>
public sealed class HexTransfer
{
    public List<HexRecord> Records { get; } = [];
    public List<string> Errors { get; } = [];
    public StringBuilder Raw { get; } = new();
    /// <summary>True when the end record (:00000001FF) came.</summary>
    public bool Ended { get; internal set; }
    public DateTime Started { get; init; } = DateTime.Now;
    public int ByteCount => Records.Sum(r => r.Data.Length);

    /// <summary>Puts the data records together. Fails when a record is bad, the data has a gap, or two records overlap.</summary>
    public bool TryImage(out int start, out byte[] data, out string problem)
    {
        start = 0; data = []; problem = "";
        if (Errors.Count != 0) { problem = Errors[0] + (Errors.Count > 1 ? $" ほか {Errors.Count - 1} 件" : ""); return false; }
        var records = Records.Where(r => r.Type == 0 && r.Data.Length != 0).OrderBy(r => r.Address).ToList();
        if (records.Count == 0) { problem = "データがない"; return false; }
        start = records[0].Address;
        int end = start;
        foreach (var r in records)
        {
            if (r.Address < end) { problem = $"{r.Address:X4}h が重なっている"; return false; }
            if (r.Address > end) { problem = $"{end:X4}h〜{r.Address - 1:X4}h が抜けている"; return false; }
            end = r.Address + r.Data.Length;
        }
        if (end > 0x10000) { problem = "アドレスが FFFFh を超えている"; return false; }
        data = new byte[end - start];
        foreach (var r in records) r.Data.CopyTo(data, r.Address - start);
        return true;
    }
}

/// <summary>
/// Cuts the text from the serial port into lines and groups the Intel HEX records into transfers. A transfer starts at
/// the first record and ends at the end record or at the end-of-file code (1Ah).
/// </summary>
public sealed class HexReceiver
{
    private readonly StringBuilder line = new();
    private HexTransfer? current;

    public event Action<HexTransfer>? Completed;
    public event Action<HexTransfer>? Progress;
    /// <summary>The end-of-file code (1Ah) came after the last transfer: the pocket computer has sent everything.</summary>
    public event Action? FileEnded;
    /// <summary>A line that is not part of a transfer (shown in the log).</summary>
    public event Action<string>? Ignored;

    public bool Active => current is not null;
    public HexTransfer? Current => current;

    public void Feed(string text)
    {
        foreach (char c in text)
        {
            if (c is '\r' or '\n' or '\x1a')
            {
                if (line.Length != 0) { Line(line.ToString()); line.Clear(); }
                if (c == '\x1a')
                {
                    if (current is not null)
                    {
                        if (!current.Ended) current.Errors.Add("終わりの行（:00000001FF）が来なかった");
                        Finish();
                    }
                    FileEnded?.Invoke();
                }
                continue;
            }
            if (c == '\0') continue;
            line.Append(c);
            if (line.Length > 600) { Line(line.ToString()); line.Clear(); }   // no end of line: do not grow without end
        }
    }

    /// <summary>Ends the transfer now (no data for a while, or the user stopped it).</summary>
    public HexTransfer? Flush()
    {
        if (line.Length != 0) { Line(line.ToString()); line.Clear(); }
        var t = current;
        if (t is not null)
        {
            if (!t.Ended) t.Errors.Add("終わりの行（:00000001FF）が来なかった");
            Finish();
        }
        return t;
    }

    private void Line(string text)
    {
        var trimmed = text.Trim();
        if (trimmed.Length == 0) return;
        if (!trimmed.StartsWith(':'))
        {
            if (current is not null && trimmed.StartsWith('#'))
            {
                // The helper's first line: the last transfer was cut (BREAK, then G100 again). End it, then report.
                current.Errors.Add("終わりの行（:00000001FF）が来なかった");
                Finish();
            }
            if (current is null) Ignored?.Invoke(trimmed);
            else { current.Raw.Append(text).Append("\r\n"); current.Errors.Add($"読めない行: {Shorten(trimmed)}"); }
            return;
        }
        current ??= new HexTransfer();
        current.Raw.Append(trimmed).Append("\r\n");
        if (!IntelHex.TryParse(trimmed, out var record, out var error)) { current.Errors.Add($"{error}: {Shorten(trimmed)}"); Progress?.Invoke(current); return; }
        current.Records.Add(record!);
        if (record!.Type == 1) { current.Ended = true; Finish(); return; }
        if (record.Type != 0) current.Errors.Add($"使わない種類の行 {record.Type:X2}");
        Progress?.Invoke(current);
    }

    private void Finish()
    {
        var t = current!;
        current = null;
        Completed?.Invoke(t);
    }

    private static string Shorten(string s) => s.Length <= 48 ? s : s[..48] + "…";
}
