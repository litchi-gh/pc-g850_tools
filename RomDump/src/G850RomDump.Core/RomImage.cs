namespace G850RomDump;

public static class RomImage
{
    public const int PageSize = 0x4000;
    /// <summary>The RAM image at 0000h-003Fh that g800 keeps as base.txt. The emulator takes it in front of the pages.</summary>
    public const int BaseSize = 0x40;

    public static uint Crc32(ReadOnlySpan<byte> data)
    {
        uint crc = 0xffffffff;
        foreach (byte b in data)
        {
            crc ^= b;
            for (int k = 0; k < 8; k++) crc = (crc >> 1) ^ (0xedb88320 & (uint)-(int)(crc & 1));
        }
        return ~crc;
    }
}
