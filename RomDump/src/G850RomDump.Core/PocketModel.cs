namespace G850RomDump;

/// <summary>A pocket computer the dump works on.</summary>
/// <param name="Name">The name shown in the list.</param>
/// <param name="BankPort">The I/O port that picks the ROM page shown at C000h (69h on the PC-G850 series, 19h on the others).</param>
/// <param name="Pages">The number of 16 KiB ROM pages, or 0 when it is not known.</param>
/// <param name="SmallRam">True for the 8 KiB RAM models: the helper copies 4 KiB at a time to 0200h.</param>
/// <param name="RomFile">The name suggested for the ROM image.</param>
public sealed record PocketModel(string Name, int BankPort, int Pages, bool SmallRam, string RomFile)
{
    /// <summary>The models in the list. Page counts are from the references in README.md; 0 means not checked.</summary>
    public static IReadOnlyList<PocketModel> All { get; } =
    [
        new("PC-G850VS", 0x69, 22, false, "PC-G850VS.ROM"),
        new("PC-G850V", 0x69, 22, false, "PC-G850V.ROM"),
        new("PC-G850S", 0x69, 19, false, "PC-G850S.ROM"),
        new("PC-G850", 0x69, 18, false, "PC-G850.ROM"),
        new("PC-E220", 0x19, 8, false, "PC-E220.ROM"),
        new("PC-E200", 0x19, 5, false, "PC-E200.ROM"),
        new("PC-G805・G811・G812・G813・G815・G830", 0x19, 0, false, "PC-G800.ROM"),
        new("PC-G801（RAM 8KB）", 0x19, 4, true, "PC-G801.ROM"),
        new("PC-G802・G803・G820（RAM 8KB）", 0x19, 0, true, "PC-G802.ROM"),
    ];

    public static PocketModel? Find(string name) => All.FirstOrDefault(m => m.Name == name);

    /// <summary>Where the helper copies the ROM: 1000h (16 KiB) or 0200h (4 KiB) on the 8 KiB models.</summary>
    public int Buffer => SmallRam ? 0x0200 : 0x1000;
    /// <summary>The bytes copied by one run of the helper.</summary>
    public int ChunkSize => SmallRam ? 0x1000 : 0x4000;
    public int ChunksPerPage => RomImage.PageSize / ChunkSize;
    /// <summary>The four bytes before the buffer that say which page (and which 4 KiB) the buffer holds.</summary>
    public int Tag => Buffer - 4;
    /// <summary>
    /// The most pages the port can pick: port 19h has 4 bits for the page (bits 4-6 are the EX bank, which also changes
    /// what is seen at 8000h-BFFFh, where the ROM's SIO routines are), so 16; port 69h takes the whole byte.
    /// </summary>
    public int MaxPages => BankPort == 0x19 ? 16 : 64;
    /// <summary>The bits of the page number written to the port.</summary>
    public int BankMask => BankPort == 0x19 ? 0x0f : 0xff;
    /// <summary>The bits of the old port value kept while the page is switched (the EX ROM bank on port 19h).</summary>
    public int KeepBits => BankPort == 0x19 ? 0xf0 : 0x00;
    /// <summary>
    /// Whether the monitor's R waits for the end-of-file code after the end record. On the PC-G850 series R stays busy
    /// until it comes; the others end at the end record and leave it unread, so that the next R would end at once on
    /// it (as in G850Transfer's PocketModel). Seen on the ROMs in the emulator.
    /// </summary>
    public bool MonitorReadTakesEndOfFile => BankPort == 0x69;

    /// <summary>The monitor command that reserves room for the helper and the buffer.</summary>
    public string UserCommand => SmallRam ? "USER1200" : "USER5000";
    /// <summary>The monitor command that reserves room for the automatic helper (it copies nothing).</summary>
    public const string AutoUserCommand = "USER0400";
    /// <summary>The monitor command that sends the tag and the buffer.</summary>
    public string DumpCommand => $"W{Tag:X4},{Buffer + ChunkSize - 1:X4}";
    /// <summary>The monitor command that sends the 64 bytes at 0000h (g800's base.txt).</summary>
    public const string BaseCommand = "W0000,003F";
    public const string RunCommand = "G100";

    public override string ToString() => Name;
}
