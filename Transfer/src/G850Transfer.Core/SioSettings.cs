namespace G850Transfer;

public enum Parity { None, Even, Odd }
public enum FlowControl { RtsCts, XonXoff, None }
public enum LineEnd { CR, LF, CRLF }

/// <summary>
/// The SIO settings, as TEXT → Sio → Format sets them on the pocket computer and the PC has to match them
/// (pc-g850_tools docs/manual/14_11PIN.md §14.2.3). The ROM keeps them at 78EDh (the speed), 78EEh (the form) and
/// 78EFh (the end-of-file code) on every model here (docs/analysis/23_SIO.md §23.2.2; the same addresses on the
/// PC-E200, E220, G802, G813 and G815 ROMs, read in the emulator).
/// </summary>
public sealed record SioSettings(int Baud = 1200, int DataBits = 8, int StopBits = 1, Parity Parity = Parity.None,
    LineEnd LineEnd = LineEnd.CRLF, byte EndOfFile = 0x1A, FlowControl Flow = FlowControl.RtsCts)
{
    public static readonly int[] AllBauds = [300, 600, 1200, 2400, 4800, 9600];

    public byte[] LineEndBytes => LineEnd switch { LineEnd.CR => [0x0d], LineEnd.LF => [0x0a], _ => [0x0d, 0x0a] };
    public string LineEndString => LineEnd switch { LineEnd.CR => "\r", LineEnd.LF => "\n", _ => "\r\n" };

    /// <summary>The names the pocket computer shows on the Format screen.</summary>
    public string LineEndName => LineEnd switch { LineEnd.CR => "CR", LineEnd.LF => "LF", _ => "CR LF" };
    public string ParityName => Parity switch { Parity.Even => "even", Parity.Odd => "odd", _ => "none" };
    public string FlowName => Flow switch { FlowControl.XonXoff => "Xon/Xoff", FlowControl.None => "none", _ => "RS/CS" };

    /// <summary>The bits of one character on the wire: start, data, parity, stop.</summary>
    public int BitsPerChar => 1 + DataBits + (Parity == Parity.None ? 0 : 1) + StopBits;
    /// <summary>The time the characters take on the wire at this speed.</summary>
    public TimeSpan WireTime(int chars) => TimeSpan.FromSeconds((double)chars * BitsPerChar / Baud);

    /// <summary>78EDh: one bit of bits 0-5 for 300 to 9600.</summary>
    public byte SpeedByte => (byte)(1 << Math.Max(0, Array.IndexOf(AllBauds, Baud)));
    /// <summary>78EEh: bit 7 eight bits, bit 6 parity, bit 5 even, bit 4 two stop bits, bit 2 CR, bit 1 CR LF, bit 0 LF.</summary>
    public byte FormByte => (byte)((DataBits == 8 ? 0x80 : 0) | (Parity != Parity.None ? 0x40 : 0) | (Parity == Parity.Even ? 0x20 : 0)
        | (StopBits == 2 ? 0x10 : 0) | LineEnd switch { LineEnd.CR => 4, LineEnd.LF => 1, _ => 2 });

    /// <summary>The settings the ROM's work bytes (78EDh, 78EEh, 78EFh) say; the flow is not in them.</summary>
    public static SioSettings FromWork(byte speed, byte form, byte endOfFile, FlowControl flow = FlowControl.RtsCts)
    {
        int baud = 1200;
        for (int i = 5; i >= 0; i--) if ((speed >> i & 1) != 0) { baud = AllBauds[i]; break; }
        var parity = (form & 0x40) == 0 ? Parity.None : (form & 0x20) != 0 ? Parity.Even : Parity.Odd;
        var lineEnd = (form & 4) != 0 ? LineEnd.CR : (form & 1) != 0 ? LineEnd.LF : LineEnd.CRLF;
        return new SioSettings(baud, (form & 0x80) != 0 ? 8 : 7, (form & 0x10) != 0 ? 2 : 1, parity, lineEnd, endOfFile, flow);
    }

    public override string ToString() => $"{Baud} bps、{DataBits} ビット、ストップ {StopBits}、パリティ {ParityName}、行の終わり {LineEndName}、ファイルの終わり {EndOfFile:X2}h、フロー制御 {FlowName}";
}
