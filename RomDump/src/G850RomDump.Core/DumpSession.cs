using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace G850RomDump;

/// <summary>One part of the dump: a page (or a 4 KiB part of it on the 8 KiB models), or the 64 bytes at 0000h.</summary>
public readonly record struct UnitKey(int Page, int Chunk)
{
    public static UnitKey Base => new(-1, 0);
    public bool IsBase => Page < 0;
}

public enum UnitState { Missing, Once, Verified, Conflict }

/// <summary>One content received for a unit, and how many times it came.</summary>
public sealed class Candidate(byte[] data)
{
    public byte[] Data { get; } = data;
    public int Count { get; internal set; }
}

public sealed record AcceptResult(bool Ok, UnitKey? Unit, string Message, bool Warning = false);

public sealed record SessionSettings(string Model, int Pages);

/// <summary>
/// The pages received so far, kept in a folder. Every accepted transfer is saved as it came (received/*.hex), and
/// opening the folder again reads them back, so the work can stop and go on later.
/// </summary>
public sealed partial class DumpSession
{
    private readonly Dictionary<UnitKey, List<Candidate>> units = [];

    public string Folder { get; }
    public PocketModel Model { get; }
    /// <summary>The pages the ROM image has. Pages after these are kept but not used.</summary>
    public int PageCount { get; }
    public string ReceivedFolder => Path.Combine(Folder, "received");
    public string RejectedFolder => Path.Combine(Folder, "rejected");
    private string SettingsFile => Path.Combine(Folder, "session.json");

    private DumpSession(string folder, PocketModel model, int pageCount)
    {
        if (pageCount < 1 || pageCount > model.MaxPages) throw new ArgumentOutOfRangeException(nameof(pageCount), $"{model.Name} の頁数は 1〜{model.MaxPages} にしてください");
        Folder = folder; Model = model; PageCount = pageCount;
    }

    /// <summary>A session that only lives in memory (tests).</summary>
    public static DumpSession InMemory(PocketModel model, int pageCount) => new("", model, pageCount);

    /// <summary>Opens a folder (made when missing) and reads back what was received before.</summary>
    public static DumpSession Open(string folder, PocketModel model, int pageCount, List<string>? log = null)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Path.IsPathFullyQualified(folder))
            throw new ArgumentException($"保存先はドライブから書いてください（例: C:\\Users\\…\\G850RomDump）: {folder}");
        var session = new DumpSession(folder, model, pageCount);
        // One folder holds one model: the pages of another model would be read as this one's.
        var saved = ReadSettings(folder);
        if (saved is not null && saved.Model != model.Name && session.HasReceived())
            throw new InvalidOperationException($"このフォルダには {saved.Model} の受け取ったものが入っています。{model.Name} は別のフォルダにしてください");
        if (saved is null && session.HasReceived())
            log?.Add($"△ session.json がないので、このフォルダの受け取ったものが {model.Name} のものかは確かめていません");
        Directory.CreateDirectory(folder);
        File.WriteAllText(session.SettingsFile, JsonSerializer.Serialize(new SessionSettings(model.Name, pageCount)));
        if (Directory.Exists(session.ReceivedFolder))
            foreach (var file in Directory.GetFiles(session.ReceivedFolder, "*.hex").Order(StringComparer.Ordinal))
            {
                var transfer = new HexReceiverReader(File.ReadAllText(file)).Transfer;
                var result = session.Accept(transfer, session.UnitFromName(Path.GetFileName(file)), save: false);
                log?.Add($"{Path.GetFileName(file)}: {result.Message}");
            }
        return session;
    }

    private bool HasReceived() => Directory.Exists(ReceivedFolder) && Directory.EnumerateFiles(ReceivedFolder, "*.hex").Any();

    /// <summary>The settings saved in a folder by an earlier session, or null.</summary>
    public static SessionSettings? ReadSettings(string folder)
    {
        if (string.IsNullOrWhiteSpace(folder)) return null;
        try { return JsonSerializer.Deserialize<SessionSettings>(File.ReadAllText(Path.Combine(folder, "session.json"))) is { Model: not null } s ? s : null; }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return null; }
    }

    public IEnumerable<UnitKey> RequiredUnits()
    {
        for (int p = 0; p < PageCount; p++)
            for (int c = 0; c < Model.ChunksPerPage; c++) yield return new(p, c);
    }

    /// <summary>The first page part not received yet, then the base; null when everything is there.</summary>
    public UnitKey? NextMissing()
    {
        foreach (var u in RequiredUnits()) if (!units.ContainsKey(u)) return u;
        return units.ContainsKey(UnitKey.Base) ? null : UnitKey.Base;
    }

    public UnitState State(UnitKey unit)
    {
        if (!units.TryGetValue(unit, out var list)) return UnitState.Missing;
        if (list.Count > 1) return UnitState.Conflict;
        return list[0].Count >= 2 ? UnitState.Verified : UnitState.Once;
    }

    public int Count(UnitKey unit) => units.TryGetValue(unit, out var list) ? list.Sum(c => c.Count) : 0;

    /// <summary>The content received most often; null when missing or when two contents came equally often.</summary>
    public Candidate? Best(UnitKey unit)
    {
        if (!units.TryGetValue(unit, out var list)) return null;
        var top = list.MaxBy(c => c.Count)!;
        return list.Count(c => c.Count == top.Count) == 1 ? top : null;
    }

    /// <summary>A whole page, or null when a part of it is missing or undecided.</summary>
    public byte[]? Page(int page)
    {
        var data = new byte[RomImage.PageSize];
        for (int c = 0; c < Model.ChunksPerPage; c++)
        {
            var best = Best(new(page, c));
            if (best is null) return null;
            best.Data.CopyTo(data, c * Model.ChunkSize);
        }
        return data;
    }

    /// <summary>
    /// The pages for the automatic helper: those with a part missing or undecided, or every page when nothing is
    /// missing (to check them again). With twice, the list goes round two times so that each page can be compared.
    /// </summary>
    public List<int> PagesToSend(bool twice)
    {
        var pages = Enumerable.Range(0, PageCount).Where(p => Enumerable.Range(0, Model.ChunksPerPage).Any(c => Best(new(p, c)) is null)).ToList();
        if (pages.Count == 0) pages = [.. Enumerable.Range(0, PageCount)];
        return twice ? [.. pages, .. pages] : pages;
    }

    /// <summary>The pages kept beyond PageCount (received with a larger page number than the setting).</summary>
    public IEnumerable<int> ExtraPages() => units.Keys.Where(u => u.Page >= PageCount).Select(u => u.Page).Distinct().Order();

    public string Describe(UnitKey unit) =>
        unit.IsBase ? "base（0000h〜003Fh）" :
        Model.ChunksPerPage == 1 ? $"頁 {unit.Page:X2}" : $"頁 {unit.Page:X2} の {0xC000 + unit.Chunk * Model.ChunkSize:X4}h〜";

    /// <summary>Decides what a transfer is, keeps it, and saves it to the folder.</summary>
    /// <param name="assumed">
    /// The unit for a transfer without a tag: only when it is known for sure (the name of a saved or imported file).
    /// Never a guess such as the next missing page: a tag line lost on the way would put a page under another number.
    /// </param>
    /// <exception cref="IOException">The transfer could not be saved; nothing is kept then.</exception>
    public AcceptResult Accept(HexTransfer transfer, UnitKey? assumed = null, bool save = true)
    {
        var result = Classify(transfer, assumed, out var data);
        if (save && Folder.Length != 0)
        {
            string dir = result.Ok ? ReceivedFolder : RejectedFolder;
            Directory.CreateDirectory(dir);
            string stamp = transfer.Started.ToString("yyyyMMdd-HHmmss-fff", CultureInfo.InvariantCulture);
            string unitName = "_" + (result.Ok ? NameOf(result.Unit!.Value) : "x") + ".hex";
            string path = Path.Combine(dir, stamp + unitName);
            for (int i = 1; File.Exists(path); i++) path = Path.Combine(dir, $"{stamp}-{i}{unitName}");
            using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write))
            using (var writer = new StreamWriter(file, Encoding.ASCII))
                writer.Write(transfer.Raw.ToString());
        }
        if (!result.Ok) return result;
        var unit = result.Unit!.Value;
        if (!units.TryGetValue(unit, out var list)) units[unit] = list = [];
        var same = list.FirstOrDefault(c => c.Data.AsSpan().SequenceEqual(data));
        string message;
        bool warning = result.Warning;
        if (same is null)
        {
            list.Add(same = new Candidate(data));
            message = list.Count == 1 ? $"{Describe(unit)} を受け取りました" : $"{Describe(unit)} が前に受け取ったものと違います（もう一度吸い出して、多いほうを使います）";
            warning |= list.Count > 1;
        }
        else message = $"{Describe(unit)} が前と一致しました（{same.Count + 1} 回目）";
        same.Count++;
        message += $"。CRC32 {RomImage.Crc32(data):X8}";
        if (result.Message.Length != 0) message += "。" + result.Message;
        if (!unit.IsBase && unit.Page > 0 && Page(unit.Page) is { } page)
        {
            if (page.All(b => b == 0xff)) { message += "。すべて FFh（空き）です。頁数を超えているかもしれません"; warning = true; }
            else if (Enumerable.Range(0, unit.Page).FirstOrDefault(q => Page(q) is { } other && page.AsSpan().SequenceEqual(other), -1) is int twin and >= 0)
            { message += $"。頁 {twin:X2} と同じ中身です。頁数を超えているかもしれません"; warning = true; }
        }
        return new AcceptResult(true, unit, message, warning);
    }

    private AcceptResult Classify(HexTransfer transfer, UnitKey? assumed, out byte[] data)
    {
        data = [];
        if (!transfer.TryImage(out int start, out var image, out var problem))
            return new(false, null, $"受け取ったデータに誤りがあります（{problem}）。もう一度 W を実行してください", true);
        int end = start + image.Length - 1;
        string range = $"{start:X4}h〜{end:X4}h";
        if (start == 0 && image.Length == RomImage.BaseSize) { data = image; return new(true, UnitKey.Base, ""); }

        int buffer = Model.Buffer, size = Model.ChunkSize, tag = Model.Tag;
        if (start == tag && end >= buffer + size - 1)
        {
            if (!HelperProgram.ReadTag(image.AsSpan(tag - start, 4), out int page, out int high))
                return new(false, null, $"{range} を受け取りましたが、頁の番号（{tag:X4}h〜{buffer - 1:X4}h）が読めません。{PocketModel.RunCommand} で頁を写してから {Model.DumpCommand} を実行してください", true);
            int offset = (high - 0xC0) << 8;
            if (offset < 0 || offset % size != 0 || offset >= RomImage.PageSize)
                return new(false, null, $"頁の番号の中のアドレス {high:X2}00h が合いません。機種の設定を確かめてください", true);
            data = image[(buffer - start)..(buffer - start + size)];
            var unit = new UnitKey(page, offset / size);
            return new(true, unit, page >= PageCount ? $"設定の頁数 {PageCount} を超える頁です（ROM には入りません）" : "", page >= PageCount);
        }
        if (start == buffer && image.Length == size)
        {
            if (assumed is not { IsBase: false } guess)
                return new(false, null, $"{range} には頁の番号がありません。{Model.DumpCommand} で番号ごと送ってください", true);
            data = image;
            return new(true, guess, "頁の番号がないので、この頁として扱いました", true);
        }
        return new(false, null, $"{range} を受け取りましたが、吸い出しには使いません（頁は {Model.DumpCommand}、base は {PocketModel.BaseCommand}）", true);
    }

    private string NameOf(UnitKey unit) => unit.IsBase ? "base" : Model.ChunksPerPage == 1 ? $"p{unit.Page:x2}" : $"p{unit.Page:x2}-{0xC000 + unit.Chunk * Model.ChunkSize:x4}";

    private UnitKey? UnitFromName(string name)
    {
        var m = NameRegex().Match(name);
        if (!m.Success) return null;
        if (m.Groups["base"].Success) return UnitKey.Base;
        int page = int.Parse(m.Groups["page"].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture);
        int chunk = m.Groups["at"].Success ? (int.Parse(m.Groups["at"].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture) - 0xC000) / Model.ChunkSize : 0;
        return new UnitKey(page, chunk);
    }

    /// <summary>Guesses the unit from the name of a file saved by another tool: rom05.txt, rom05-d000.ihx, base.txt.</summary>
    public UnitKey? GuessFromFileName(string path)
    {
        var name = Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
        if (name == "base") return UnitKey.Base;
        var m = FileRegex().Match(name);
        if (!m.Success) return null;
        int page = int.Parse(m.Groups["page"].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture);
        int chunk = m.Groups["at"].Success ? (int.Parse(m.Groups["at"].Value, NumberStyles.HexNumber, CultureInfo.InvariantCulture) - 0xC000) / Model.ChunkSize : 0;
        return chunk >= 0 && chunk < Model.ChunksPerPage ? new UnitKey(page, chunk) : null;
    }

    [GeneratedRegex(@"_(?:(?<base>base)|p(?<page>[0-9a-f]{2})(?:-(?<at>[0-9a-f]{4}))?)\.hex$", RegexOptions.IgnoreCase)]
    private static partial Regex NameRegex();
    [GeneratedRegex(@"^rom(?<page>[0-9a-f]{2})(?:-(?<at>[c-f][0-9a-f]{3}))?$")]
    private static partial Regex FileRegex();

    /// <summary>What still keeps the ROM image from being made; empty when it can be made.</summary>
    public List<string> Missing()
    {
        var problems = new List<string>();
        foreach (var u in RequiredUnits())
        {
            var state = State(u);
            if (state == UnitState.Missing) problems.Add($"{Describe(u)} がまだありません");
            else if (Best(u) is null) problems.Add($"{Describe(u)} は違う中身が同じ回数ずつ来ています。もう一度吸い出してください");
        }
        // The base may be left out, but not when it came twice with different contents (then which is right is unknown).
        if (State(UnitKey.Base) != UnitState.Missing && Best(UnitKey.Base) is null)
            problems.Add($"{Describe(UnitKey.Base)} は違う中身が同じ回数ずつ来ています。もう一度吸い出してください");
        return problems;
    }

    /// <summary>The ROM image the emulator reads: the base (when received) and the pages in order.</summary>
    public byte[] BuildRom(bool withBase = true)
    {
        var missing = Missing();
        if (missing.Count != 0) throw new InvalidOperationException(missing[0]);
        var rom = new MemoryStream();
        if (withBase && Best(UnitKey.Base) is { } b) rom.Write(b.Data);
        for (int p = 0; p < PageCount; p++) rom.Write(Page(p)!);
        return rom.ToArray();
    }

    /// <summary>Writes base.txt and rom00.txt... as g800 takes them (Intel HEX as the W command makes them).</summary>
    public List<string> ExportG800(string folder)
    {
        var missing = Missing();
        if (missing.Count != 0) throw new InvalidOperationException(missing[0]);
        Directory.CreateDirectory(folder);
        var written = new List<string>();
        if (Best(UnitKey.Base) is { } b)
        {
            File.WriteAllText(Path.Combine(folder, "base.txt"), IntelHex.Format(0, b.Data), Encoding.ASCII);
            written.Add("base.txt");
        }
        // The 32 KiB models were sent with W1000,4FFF and the 8 KiB ones put together at 0000h (the references do so).
        int origin = Model.SmallRam ? 0x0000 : 0x1000;
        for (int p = 0; p < PageCount; p++)
        {
            string name = $"rom{p:x2}.txt";
            File.WriteAllText(Path.Combine(folder, name), IntelHex.Format(origin, Page(p)!), Encoding.ASCII);
            written.Add(name);
        }
        return written;
    }
}

/// <summary>Reads a saved transfer (or any Intel HEX file) back into a transfer.</summary>
public sealed class HexReceiverReader
{
    public HexTransfer Transfer { get; }

    public HexReceiverReader(string text)
    {
        HexTransfer? done = null;
        var receiver = new HexReceiver();
        receiver.Completed += t => done ??= t;
        receiver.Feed(text);
        Transfer = done ?? receiver.Flush() ?? new HexTransfer();
        if (done is null && Transfer.Records.Count == 0) Transfer.Errors.Add("Intel HEX の行がない");
    }
}
