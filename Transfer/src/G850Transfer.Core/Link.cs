namespace G850Transfer;

/// <summary>
/// The other end of the cable as the transfer sees it: a COM port (the window's SerialPortLink) or the PC-G850
/// emulator's core (the tests' EmulatorLink). Everything above it works the same on both.
/// </summary>
public interface ISioLink : IDisposable
{
    /// <summary>What it is, for the log (COM3, the emulator ...).</summary>
    string Name { get; }
    /// <summary>
    /// True when the bytes go out on a wire at the settings' speed, so that the sender waits for each line to leave
    /// before the next; false when the other end takes them only when it is ready (the emulator holds them until the
    /// ROM waits for a byte).
    /// </summary>
    bool Paced { get; }
    /// <summary>Hands the bytes over. Returns once they are gone or queued.</summary>
    Task WriteAsync(byte[] data, CancellationToken cancel);
    /// <summary>Bytes from the pocket computer, raised on any thread.</summary>
    event Action<byte[]>? Received;
}

/// <summary>Sending: line by line, as the monitor's R and TEXT's Sio Load read them.</summary>
public static class Sender
{
    /// <summary>
    /// The time to wait after each line on a paced link, on top of the line's time on the wire. The ROM reads the SIO by
    /// program and works on a line (R writes it into memory) with RTS down; RomDump waits 150 ms the same way.
    /// </summary>
    public static readonly TimeSpan LineGap = TimeSpan.FromMilliseconds(150);

    /// <summary>Cuts bytes into lines that end with the line end (the rest, with no line end, is the last piece).</summary>
    public static List<byte[]> Lines(byte[] data, byte[] lineEnd)
    {
        var lines = new List<byte[]>();
        int start = 0;
        for (int i = 0; i + lineEnd.Length <= data.Length; i++)
            if (data.AsSpan(i, lineEnd.Length).SequenceEqual(lineEnd))
            {
                lines.Add(data[start..(i + lineEnd.Length)]);
                start = i + lineEnd.Length;
                i += lineEnd.Length - 1;
            }
        if (start < data.Length) lines.Add(data[start..]);
        return lines;
    }

    /// <summary>Sends <paramref name="data"/> line by line, then <paramref name="tail"/> (the end-of-file code, or nothing).</summary>
    public static async Task SendAsync(ISioLink link, byte[] data, byte[] tail, SioSettings settings, IProgress<(int Done, int Total)>? progress, CancellationToken cancel)
    {
        var lines = Lines(data, settings.LineEndBytes);
        if (tail.Length != 0) lines.Add(tail);
        for (int i = 0; i < lines.Count; i++)
        {
            cancel.ThrowIfCancellationRequested();
            await link.WriteAsync(lines[i], cancel).ConfigureAwait(false);
            progress?.Report((i + 1, lines.Count));
            if (link.Paced) await Task.Delay(settings.WireTime(lines[i].Length) + LineGap, cancel).ConfigureAwait(false);
        }
    }
}

/// <summary>Text from TEXT's Sio Save (or PRINT #1): the bytes up to the end-of-file code.</summary>
public sealed class TextCollector(byte endOfFile)
{
    private readonly List<byte> bytes = [];
    public byte EndOfFile { get; } = endOfFile;
    /// <summary>True once the end-of-file code came.</summary>
    public bool Ended { get; private set; }
    public int Count => bytes.Count;
    public byte[] Data => [.. bytes];
    public event Action? Completed;

    /// <summary>Takes bytes; what comes after the end-of-file code is left out.</summary>
    public void Feed(ReadOnlySpan<byte> data)
    {
        if (Ended) return;
        int end = data.IndexOf(EndOfFile);
        bytes.AddRange((end >= 0 ? data[..end] : data).ToArray());
        if (end >= 0) { Ended = true; Completed?.Invoke(); }
    }

    public void Clear() { bytes.Clear(); Ended = false; }
}
