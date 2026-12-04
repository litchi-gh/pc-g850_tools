namespace G850Transfer;

/// <summary>The two groups of models the window offers: they are sent to differently (the monitor's R).</summary>
public enum PocketFamily
{
    /// <summary>PC-G850, G850S, G850V, G850VS: Format has a flow item; 300 to 9600 bps; R waits for the end-of-file code.</summary>
    G850,
    /// <summary>
    /// PC-E200, E220, G815, G813, G802: no flow item, 300 to 4800 bps, R ends at the end record. They differ among
    /// themselves only in what the steps tell: TEXT is SHIFT + CAL on the E220, the E200 starts with 7 bits and CR.
    /// </summary>
    Other,
}

/// <summary>
/// A choice in the window's model list. All the values were read off the ROMs in the PC-G850 emulator (TEXT → Sio →
/// Format right after a memory clear, the monitor's R).
/// </summary>
/// <param name="Name">The name shown in the list.</param>
/// <param name="Family">The group.</param>
public sealed record PocketModel(string Name, PocketFamily Family)
{
    public static PocketModel G850 { get; } = new("PC-G850 系（G850・G850S・G850V・G850VS）", PocketFamily.G850);
    public static PocketModel Other { get; } = new("それ以外（PC-E200・E220・G815・G813・G802 など）", PocketFamily.Other);
    public static IReadOnlyList<PocketModel> All { get; } = [G850, Other];

    /// <summary>
    /// The choice for a name: one of the two in the list, a model's name (PC-G850VS, PC-E220 ...), or a name of the
    /// list before it had two choices (kept in old settings, such as "PC-G850V・G850VS" or "PC-E200"). Null when unknown.
    /// </summary>
    public static PocketModel? Find(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return null;
        if (All.FirstOrDefault(m => m.Name == name) is { } exact) return exact;
        string n = name.ToUpperInvariant().Replace(" ", "");
        if (n.Contains("G850")) return G850;
        string[] others = ["E200", "E220", "G815", "G813", "G802"];   // the models checked in the emulator
        return others.Any(n.Contains) || name.StartsWith("それ以外", StringComparison.Ordinal) ? Other : null;
    }

    /// <summary>Only the PC-G850 series has the flow item on its Format screen. The others always wait for CTS before they send.</summary>
    public bool HasFlowSetting => Family == PocketFamily.G850;
    /// <summary>The speeds the Format screen offers: 300 to 9600 on the PC-G850 series, 300 to 4800 on the others.</summary>
    public int[] Bauds => Family == PocketFamily.G850 ? SioSettings.AllBauds : SioSettings.AllBauds[..5];
    /// <summary>
    /// The settings the window starts with: those of a memory clear, 1200 bps, 8 bits, CR LF. (The PC-E200 alone starts
    /// with 7 bits and CR; the steps tell to set it to 8 bits and CR LF.)
    /// </summary>
    public SioSettings Defaults => new(1200, 8, 1, Parity.None, LineEnd.CRLF);
    /// <summary>
    /// Whether the monitor's R waits for the end-of-file code after the end record. On the PC-G850 series R stays busy
    /// until it comes; the others end at the end record and leave it unread, so that it would end the next TEXT Sio Load
    /// at once. Seen on the ROMs in the emulator.
    /// </summary>
    public bool MonitorReadTakesEndOfFile => Family == PocketFamily.G850;
    /// <summary>What to send after the Intel HEX for the monitor's R.</summary>
    public byte[] MonitorReadTail(SioSettings s) => MonitorReadTakesEndOfFile ? [s.EndOfFile] : [];
    /// <summary>The keys that open TEXT, as printed on the case.</summary>
    public string TextKey => Family == PocketFamily.G850 ? "TEXT" : "TEXT（PC-E220 は SHIFT ＋ CAL）";
    /// <summary>The key that brings BASIC (RUN and PRO). On the PC-E220 it sits where the PC-G850 has TEXT, but it is printed BASIC.</summary>
    public string BasicKey => "BASIC";

    /// <summary>The group in a few words, for sentences.</summary>
    public string ShortName => Family == PocketFamily.G850 ? "PC-G850 系" : "PC-E200・E220・G815 など";

    public override string ToString() => Name;
}
