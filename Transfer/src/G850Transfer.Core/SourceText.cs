using System.Text.RegularExpressions;

namespace G850Transfer;

/// <summary>
/// A source for the machine's own assembler or C, sent to TEXT's Sio Load as it is: every line kept (with its number
/// or without), a TAB kept as 09h (SIO keeps it), empty lines left out (SIO leaves them out), the machine's codes for the
/// characters. Lines without numbers are numbered by the ROM when the Format's line number is no (792Fh bit 0), by the
/// step at 78E3h (10). Load puts the lines in place of what TEXT held. Tried on the PC-G850V ROM in the emulator:
/// a source with no numbers came in as 10, 20 ..., then assembled (2ndF BASIC, A, A) and compiled and ran (2ndF TEXT, G).
/// </summary>
public static partial class SourceText
{
    /// <summary>The text for the machine, its lines, whether it has its own line numbers, whether it is C, and what was changed.</summary>
    public sealed record Result(byte[] Bytes, int Lines, bool Numbered, bool IsC, List<string> Notes);

    /// <summary>Where the Format's line number is kept: bit 0 set for no (docs/analysis/23_SIO.md, the table of 792Fh).</summary>
    public const int LineNumberSetting = 0x792f;
    /// <summary>The most characters a line of TEXT holds.</summary>
    public const int MaxLineLength = 254;

    [GeneratedRegex(@"^(\d{1,5})(?=\D|$)")]
    private static partial Regex Number();

    /// <summary>Whether every line starts with a line number (digits, then anything but a digit), the numbers rising, 1-65279.</summary>
    public static bool IsNumbered(IReadOnlyList<string> lines)
    {
        int last = 0;
        foreach (var l in lines)
        {
            var m = Number().Match(l);
            if (!m.Success || !int.TryParse(m.Groups[1].Value, out int n) || n < 1 || n > 65279 || n <= last) return false;
            last = n;
        }
        return lines.Count != 0;
    }

    /// <summary>Whether a file is C for the machine (.c), else assembler or plain text.</summary>
    public static bool IsCFile(string path) => Path.GetExtension(path).Equals(".c", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Makes the text TEXT's Sio Load takes: the line ending given, empty lines left out, the rest as it is (characters the
    /// machine does not have left out, told in the notes). No end-of-file code is added (the sender adds it).
    /// </summary>
    public static Result ToMachine(string text, byte[] lineEnd, bool isC)
    {
        if (text.Length != 0 && text[0] == '﻿') text = text[1..];
        int eof = text.IndexOf('\x1a');
        if (eof >= 0) text = text[..eof];
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n').Where(l => l.Length != 0).ToList();
        var bytes = new List<byte>();
        var notes = new List<string>();
        var missing = new SortedSet<char>();
        int longLines = 0, raw = 0;
        foreach (var line in lines)
        {
            int start = bytes.Count;
            foreach (char c in line)
                if (c == '\t') bytes.Add(0x09);
                else if (BasicText.Code(c) is byte b) { bytes.Add(b); if (BasicText.IsRaw(c)) raw++; }
                else missing.Add(c);
            if (bytes.Count - start > MaxLineLength) longLines++;
            bytes.AddRange(lineEnd);
        }
        bool numbered = IsNumbered(lines);
        if (BasicText.RawNote(raw) is string rawNote) notes.Add(rawNote);
        if (missing.Count != 0) notes.Add($"本体の文字にない文字を省きました: {string.Concat(missing.Take(20))}{(missing.Count > 20 ? "…" : "")}（コメントの漢字なども省きます）");
        if (longLines != 0) notes.Add($"{MaxLineLength} 文字を超える行が {longLines} 行あります。本体はそこで切ります");
        if (numbered && lines.Count * 10 > 65279) notes.Add("行が多すぎます");
        else if (!numbered && lines.Count * 10 > 65279) notes.Add($"行番号のない行が {lines.Count} 行あり、10 ずつでは 65279 を超えます");
        return new Result([.. bytes], lines.Count, numbered, isC, notes);
    }
}
