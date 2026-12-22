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

    /// <summary>The name <see cref="Decode"/> gives a file read a byte at a time in the machine's codes.</summary>
    public const string MachineEncoding = "本体の文字コード";

    /// <summary>
    /// Reads a file, and names how it was read (with a word when another reading was possible too):
    /// <list type="bullet">
    /// <item>UTF-8 with a BOM, or valid UTF-8 with a character at or above U+0800 (Japanese) or none the machine lacks.</item>
    /// <item>Valid UTF-8 whose characters the machine lacks are all below U+0800 (é, °, ×) could also be the machine's
    /// katakana in pairs (ﾃｽ = C3 BD): read in the machine's codes when every byte above 7Fh is katakana (A1h-DFh),
    /// else as UTF-8.</item>
    /// <item>Valid Shift JIS with a two-byte character: Shift JIS (its kanji are then left out as characters the
    /// machine lacks). Without hiragana it could also be the machine's graphics before letters.</item>
    /// <item>Else a byte at a time in the machine's codes: ASCII, the katakana at A1h-DFh, and the other bytes (the
    /// graphics such as the card suits) kept as they are, so that they go back to the machine unchanged
    /// (<see cref="Code"/>).</item>
    /// </list>
    /// </summary>
    public static (string Text, string Encoding) Decode(byte[] file)
    {
        var span = file.AsSpan();
        bool bom = span.StartsWith((ReadOnlySpan<byte>)[0xef, 0xbb, 0xbf]);
        if (bom) span = span[3..];
        string? utf8 = null;
        try { utf8 = StrictUtf8.GetString(span); } catch (DecoderFallbackException) { }
        if (utf8 is not null)
        {
            if (bom || utf8.Any(c => c >= 0x800) || !utf8.Any(c => c >= 0x80 && Code(c) is null)) return (utf8, "UTF-8");
            bool kana = true;
            foreach (byte b in span) if (b >= 0x80 && b is not (>= 0xa1 and <= 0xdf)) kana = false;
            return kana ? (PerByte(span), MachineEncoding + "（UTF-8 としても読めます。UTF-8 なら「読み方」で UTF-8 を選んでください）")
                : (utf8, "UTF-8（本体の文字コードとしても読めます。「読み方」で選び直せます）");
        }
        bool twoByte = false;
        foreach (byte b in span) if (b is >= 0x81 and <= 0x9f or >= 0xe0 and <= 0xfc) twoByte = true;
        if (twoByte)
        {
            try
            {
                string sjis = StrictSjis.GetString(span);
                return (sjis, sjis.Any(c => c is >= '\u3041' and <= '\u3096') ? "Shift JIS"
                    : "Shift JIS（本体から受けたままのテキストなら、本体の記号を漢字として読んでいます。そのときは「読み方」で本体の文字コードを選んでください）");
            }
            catch (DecoderFallbackException) { }
        }
        return (PerByte(span), MachineEncoding);
    }

    /// <summary>How a file is read: as <see cref="Decode(byte[])"/> judges, or as the user says.</summary>
    public enum Reading { Auto, Utf8, ShiftJis, Machine }

    /// <summary>The names of <see cref="Reading"/>, in its order.</summary>
    public static readonly string[] ReadingNames = ["自動", "UTF-8", "Shift JIS", MachineEncoding];

    /// <summary>
    /// Reads a file as said (a file the app saved as it came, whose graphics are also Shift JIS kanji, goes back as
    /// it came when read in the machine's codes). A FormatException when the bytes are not of that encoding.
    /// </summary>
    public static (string Text, string Encoding) Decode(byte[] file, Reading reading)
    {
        if (reading == Reading.Auto) return Decode(file);
        var span = file.AsSpan();
        const string chosen = "（選んだ読み方）";
        switch (reading)
        {
            case Reading.Utf8:
                if (span.StartsWith((ReadOnlySpan<byte>)[0xef, 0xbb, 0xbf])) span = span[3..];
                try { return (StrictUtf8.GetString(span), "UTF-8" + chosen); }
                catch (DecoderFallbackException) { throw new FormatException("UTF-8 として読めないバイトがあります。「読み方」を変えてください"); }
            case Reading.ShiftJis:
                try { return (StrictSjis.GetString(span), "Shift JIS" + chosen); }
                catch (DecoderFallbackException) { throw new FormatException("Shift JIS として読めないバイトがあります。「読み方」を変えてください"); }
            default:
                return (PerByte(span), MachineEncoding + chosen);
        }
    }

    /// <summary>The bytes in the machine's codes, those without a PC character as <see cref="IsRaw"/> characters.</summary>
    static string PerByte(ReadOnlySpan<byte> span)
    {
        var chars = new char[span.Length];
        for (int i = 0; i < span.Length; i++)
        {
            byte b = span[i];
            chars[i] = b < 0x80 ? (char)b : b is >= 0xa1 and <= 0xdf ? (char)('｡' + b - 0xa1) : (char)(RawBase + b);
        }
        return new string(chars);
    }

    static Encoding StrictSjis => Encoding.GetEncoding(932, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback);

    /// <summary>Characters U+F780-U+F7FF (private use) stand for the machine's bytes 80h-FFh that have no PC character.</summary>
    private const char RawBase = '\uf700';

    /// <summary>True for a character <see cref="Decode"/> made of a machine byte that has no PC character.</summary>
    public static bool IsRaw(char c) => c >= RawBase + 0x80 && c <= RawBase + 0xff;

    /// <summary>The machine's code for a character (null when the machine has none).</summary>
    public static byte? Code(char c) => c switch
    {
        >= ' ' and <= '~' => (byte)c,
        '¥' => 0x5c,
        >= '｡' and <= 'ﾟ' => (byte)(0xa1 + c - '｡'),
        _ when IsRaw(c) => (byte)(c - RawBase),
        _ => null,
    };

    /// <summary>The note for the machine's bytes kept as they are (null when there are none).</summary>
    public static string? RawNote(int count) => count == 0 ? null : $"PC の文字にない本体のコード（トランプの記号など）{count} 個は、そのまま送ります";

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
        int unnumbered = 0, lines = 0, rawCount = 0;
        if (text.Length != 0 && text[0] == '﻿') text = text[1..];
        foreach (var raw in text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
        {
            var line = raw.Replace('\t', ' ').TrimEnd(' ', '\x1a');
            if (line.Trim().Length == 0) continue;
            if (!Numbered().IsMatch(line)) { unnumbered++; continue; }
            foreach (char c in line)
                if (Code(c) is byte b) { bytes.Add(b); if (IsRaw(c)) rawCount++; } else missing.Add(c);
            bytes.AddRange(lineEnd);
            lines++;
        }
        if (RawNote(rawCount) is string rawNote) notes.Add(rawNote);
        if (missing.Count != 0) notes.Add($"本体の文字にない文字を省きました: {string.Concat(missing.Take(20))}{(missing.Count > 20 ? "…" : "")}");
        if (unnumbered != 0) notes.Add($"行番号のない行を {unnumbered} 行省きました");
        return new Result([.. bytes], lines, notes);
    }

    /// <summary>
    /// Makes PC text of what the machine sent: CR LF, CR or LF as CR LF, a tab as a tab, ¥ (5Ch) as \, the katakana as half-width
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
            else if (x == 0x09) text.Append('\t');
            else if (x is >= 0x20 and <= 0x7e) text.Append((char)x);
            else if (x is >= 0xa1 and <= 0xdf) text.Append((char)('｡' + x - 0xa1));
            else if (x == 0x00) { }
            else { text.Append('?'); unknown++; }
        }
        return (text.ToString(), unknown);
    }
}
