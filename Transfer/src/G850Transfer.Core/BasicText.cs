using System.Text;
using System.Text.RegularExpressions;

namespace G850Transfer;

/// <summary>
/// BASIC as text between the PC and the pocket computer, in the form of pc-g850_tools docs/tools/24_BASIC_FILES.md
/// (§24.3, §24.4): one byte a character in the machine's codes (ASCII, ¥ at 5Ch, the half-width katakana at A1h-DFh),
/// a line ending as the Format screen sets it, no empty lines, every line with its number.
/// </summary>
public static partial class BasicText
{
    /// <summary>The text for the machine and what was changed on the way.</summary>
    public sealed record Result(byte[] Bytes, int Lines, List<string> Notes);

    static BasicText() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    static readonly UTF8Encoding StrictUtf8 = new(false, true);

    /// <summary>Reads a file as UTF-8 (a BOM is dropped), or as Shift JIS when it is not UTF-8 (the machine's text saved as it came, or such a file).</summary>
    public static (string Text, string Encoding) Decode(byte[] file)
    {
        var span = file.AsSpan();
        if (span.StartsWith((ReadOnlySpan<byte>)[0xef, 0xbb, 0xbf])) span = span[3..];
        try { return (StrictUtf8.GetString(span), "UTF-8"); }
        catch (DecoderFallbackException) { return (Encoding.GetEncoding(932).GetString(span), "Shift JIS"); }
    }

    /// <summary>The machine's code for a character (null when the machine has none).</summary>
    public static byte? Code(char c) => c switch
    {
        >= ' ' and <= '~' => (byte)c,
        '¥' => 0x5c,
        >= '｡' and <= 'ﾟ' => (byte)(0xa1 + c - '｡'),
        _ => null,
    };

    [GeneratedRegex(@"^\s*\d")]
    private static partial Regex Numbered();

    /// <summary>
    /// Makes the text the pocket computer takes in TEXT's Sio Load: the line ending given, empty lines and lines with no
    /// number left out, a tab as a space, ¥ and half-width katakana as the machine's bytes, characters the machine does
    /// not have left out. No end-of-file code is added (the sender adds it).
    /// </summary>
    public static Result ToMachine(string text, byte[] lineEnd)
    {
        var bytes = new List<byte>();
        var notes = new List<string>();
        var missing = new SortedSet<char>();
        int unnumbered = 0, lines = 0;
        if (text.Length != 0 && text[0] == '﻿') text = text[1..];
        foreach (var raw in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            var line = raw.Replace('\t', ' ').TrimEnd(' ', '\x1a');
            if (line.Trim().Length == 0) continue;
            if (!Numbered().IsMatch(line)) { unnumbered++; continue; }
            foreach (char c in line)
                if (Code(c) is byte b) bytes.Add(b); else missing.Add(c);
            bytes.AddRange(lineEnd);
            lines++;
        }
        if (missing.Count != 0) notes.Add($"本体の文字にない文字を省きました: {string.Concat(missing.Take(20))}{(missing.Count > 20 ? "…" : "")}");
        if (unnumbered != 0) notes.Add($"行番号のない行を {unnumbered} 行省きました");
        return new Result([.. bytes], lines, notes);
    }

    /// <summary>
    /// Makes PC text of what the machine sent: CR LF, CR or LF as CR LF, ¥ (5Ch) as \, the katakana as half-width
    /// katakana, and the bytes that have no character on the PC (graphics such as the card suits) as ?. The end-of-file
    /// code at the end is dropped.
    /// </summary>
    public static (string Text, int Unknown) FromMachine(ReadOnlySpan<byte> data, byte endOfFile = 0x1a)
    {
        int end = data.IndexOf(endOfFile);
        if (end >= 0) data = data[..end];
        var text = new StringBuilder();
        int unknown = 0;
        for (int i = 0; i < data.Length; i++)
        {
            byte x = data[i];
            if (x == 0x0d) { text.Append("\r\n"); if (i + 1 < data.Length && data[i + 1] == 0x0a) i++; }
            else if (x == 0x0a) text.Append("\r\n");
            else if (x is >= 0x20 and <= 0x7e) text.Append((char)x);
            else if (x is >= 0xa1 and <= 0xdf) text.Append((char)('｡' + x - 0xa1));
            else if (x == 0x00) { }
            else { text.Append('?'); unknown++; }
        }
        return (text.ToString(), unknown);
    }
}
