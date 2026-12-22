using System.IO.Ports;
using System.Media;
using System.Text;
using System.Text.Json;

namespace G850RomDump.Gui;

internal sealed class MainForm : Form
{
    private static readonly int[] Bauds = [1200, 2400, 4800, 9600];
    private static readonly string[] Flows = ["RS/CS（RTS/CTS）", "Xon/Xoff", "なし"];
    /// <summary>A transfer with no data for this long is ended (the user pressed BREAK, or the cable came off).</summary>
    private static readonly TimeSpan Silence = TimeSpan.FromSeconds(8);

    private readonly ComboBox model = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 300 };
    private readonly NumericUpDown pages = new() { Minimum = 1, Maximum = 64, Width = 60 };
    private readonly Label pagesNote = new() { AutoSize = true, Anchor = AnchorStyles.Left, ForeColor = Color.DimGray };
    private readonly TextBox folder = new() { Dock = DockStyle.Fill };
    private readonly ComboBox port = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 110 };
    private readonly ComboBox baud = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 80 };
    private readonly ComboBox flow = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 140 };
    private readonly Button browse;
    private readonly Button connect = new() { Text = "接続", AutoSize = true, Padding = new(10, 2, 10, 2) };
    private readonly Label next = new() { Dock = DockStyle.Top, AutoSize = false, Height = 92, Padding = new(10, 8, 10, 8), Font = new Font("Yu Gothic UI", 12f, FontStyle.Bold), BackColor = Color.FromArgb(255, 250, 225), BorderStyle = BorderStyle.FixedSingle };
    private readonly TextBox guide = new() { TabStop = false, Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Font = new Font("Yu Gothic UI", 9.5f), BackColor = SystemColors.Window };
    private readonly ListView units = new() { Dock = DockStyle.Fill, View = View.Details, FullRowSelect = true, GridLines = true, HeaderStyle = ColumnHeaderStyle.Nonclickable };
    private readonly ProgressBar progress = new() { Dock = DockStyle.Fill, Maximum = 1000 };
    private readonly Label progressText = new() { AutoSize = true, Anchor = AnchorStyles.Left, Text = "待っています" };
    private readonly TextBox log = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Font = new Font("Consolas", 9.5f), BackColor = SystemColors.Window };
    private readonly RadioButton autoMode = new() { Text = "おまかせ（G100 を 1 回打てば全部送る）", AutoSize = true, Checked = true, Margin = new(0, 5, 12, 0) };
    private readonly RadioButton manualMode = new() { Text = "1 頁ずつ（頁ごとに W を打つ）", AutoSize = true, Margin = new(0, 5, 24, 0) };
    private readonly CheckBox twice = new() { Text = "2 回送って照合する（時間は 2 倍）", AutoSize = true, Margin = new(0, 5, 4, 0) };
    private readonly Button sendHelper = new() { Text = "補助プログラムを送る（R）", AutoSize = true, Font = new Font(SystemFonts.MessageBoxFont!, FontStyle.Bold) };
    private readonly Button showList = new() { Text = "打ち込み用の一覧", AutoSize = true };
    private readonly Button import = new() { Text = "ファイルから読み込む...", AutoSize = true };
    private readonly Button buildRom = new() { Text = "ROM ファイルを作る...", AutoSize = true, Font = new Font(SystemFonts.MessageBoxFont!, FontStyle.Bold) };
    private readonly Button exportG800 = new() { Text = "g800 用に書き出す...", AutoSize = true };
    private readonly Button openFolder = new() { Text = "フォルダを開く", AutoSize = true };
    private readonly Button clear = new() { Text = "受け取ったものを消す...", AutoSize = true };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 500 };

    private readonly HexReceiver receiver = new();
    private SerialPort? serial;
    private DumpSession? session;
    private DateTime lastData;
    private bool sending, loading;
    /// <summary>The pages in the automatic helper last sent (null when none is waiting to run), and the parts received since.</summary>
    private List<int>? sentPages;
    private int sentParts, receivedParts;
    private string expectedInfo = "INFO:0100-…";

    public MainForm()
    {
        Text = "PC-G850 / PC-E200 ROM 吸い出し"; Width = 1100; Height = 820; MinimumSize = new(900, 640);
        // The icon of the exe (app.ico, made by scripts/app-icons.js), for the title bar and the taskbar.
        using (var icon = typeof(MainForm).Assembly.GetManifestResourceStream("app.ico")) if (icon != null) Icon = new Icon(icon);
        Font = new Font("Yu Gothic UI", 9f);
        AllowDrop = true;

        model.Items.AddRange([.. PocketModel.All]);
        baud.Items.AddRange([.. Bauds.Select(b => (object)b.ToString())]);
        flow.Items.AddRange(Flows);
        units.Columns.Add("部分", 170); units.Columns.Add("状態", 120); units.Columns.Add("回数", 50, HorizontalAlignment.Right); units.Columns.Add("CRC32", 90);

        // Settings at the top.
        var top = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 3, Padding = new Padding(8, 8, 8, 4) };
        top.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize)); top.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100)); top.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddRow(top, 0, "機種", Flow(model, new Label { Text = "頁数", AutoSize = true, Margin = new(16, 7, 4, 0) }, pages, pagesNote), new Panel { Width = 1, Height = 1 });
        browse = Button("参照...", BrowseFolder);
        AddRow(top, 1, "保存先", folder, browse);
        AddRow(top, 2, "通信", Flow(new Label { Text = "COM ポート", AutoSize = true, Margin = new(0, 7, 4, 0) }, port, Button("更新", (_, _) => RefreshPorts()),
            new Label { Text = "速さ", AutoSize = true, Margin = new(16, 7, 4, 0) }, baud, new Label { Text = "bps（8 ビット・ストップ 1・パリティなし）", AutoSize = true, Margin = new(2, 7, 4, 0) },
            new Label { Text = "フロー制御", AutoSize = true, Margin = new(16, 7, 4, 0) }, flow, connect), new Panel { Width = 1, Height = 1 });
        AddRow(top, 3, "方法", Flow(autoMode, manualMode, twice), new Panel { Width = 1, Height = 1 });

        // Middle: what to do (left) and the parts received (right).
        var left = new Panel { Dock = DockStyle.Fill, Padding = new(0, 0, 4, 0) };
        left.Controls.Add(guide); left.Controls.Add(new Label { Text = "手順", Dock = DockStyle.Top, Height = 20, Padding = new(0, 4, 0, 0) }); left.Controls.Add(next);
        var right = new Panel { Dock = DockStyle.Fill, Padding = new(4, 0, 0, 0) };
        right.Controls.Add(units); right.Controls.Add(new Label { Text = "受け取ったもの", Dock = DockStyle.Top, Height = 20, Padding = new(0, 4, 0, 0) });
        var middle = new SplitContainer { Dock = DockStyle.Fill };
        middle.Panel1.Controls.Add(left); middle.Panel2.Controls.Add(right);
        // The sizes can be set only once the container has its width.
        Load += (_, _) => { middle.Panel1MinSize = 300; middle.Panel2MinSize = 280; middle.SplitterDistance = Math.Clamp(ClientSize.Width * 55 / 100, 300, Math.Max(300, middle.Width - 290)); };

        var progressRow = new TableLayoutPanel { Dock = DockStyle.Top, Height = 30, ColumnCount = 2, Padding = new(8, 2, 8, 2) };
        progressRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 45)); progressRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 55));
        progressRow.Controls.Add(progress, 0, 0); progressRow.Controls.Add(progressText, 1, 0);
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new(6, 2, 6, 2) };
        buttons.Controls.AddRange([sendHelper, showList, import, buildRom, exportG800, openFolder, clear]);
        var logPanel = new Panel { Dock = DockStyle.Bottom, Height = 170, Padding = new(8, 0, 8, 8) };
        logPanel.Controls.Add(log);

        var body = new Panel { Dock = DockStyle.Fill, Padding = new(8, 4, 8, 4) };
        body.Controls.Add(middle);
        Controls.Add(body); Controls.Add(progressRow); Controls.Add(buttons); Controls.Add(logPanel); Controls.Add(top);

        receiver.Completed += Completed;
        receiver.Progress += Progressed;
        receiver.Ignored += OtherLine;
        receiver.FileEnded += FileEnded;
        autoMode.CheckedChanged += (_, _) => { if (!loading) { sentPages = null; UpdateAll(); } };
        twice.CheckedChanged += (_, _) => { if (!loading) UpdateAll(); };
        timer.Tick += (_, _) => Tick();
        model.SelectedIndexChanged += (_, _) => ModelChanged();
        pages.ValueChanged += (_, _) => { if (!loading) OpenSession(); };
        folder.Leave += (_, _) => { if (session?.Folder != folder.Text.Trim()) FolderChanged(); };
        baud.SelectedIndexChanged += (_, _) => UpdateGuide();
        flow.SelectedIndexChanged += (_, _) => UpdateGuide();
        connect.Click += (_, _) => ToggleConnection();
        sendHelper.Click += async (_, _) => await SendHelperAsync();
        showList.Click += (_, _) => ShowTypingList();
        import.Click += (_, _) => ImportFiles();
        buildRom.Click += (_, _) => BuildRom();
        exportG800.Click += (_, _) => ExportG800();
        clear.Click += (_, _) => ClearReceived();
        openFolder.Click += (_, _) => { if (session is not null) System.Diagnostics.Process.Start("explorer.exe", session.Folder); };
        DragEnter += (_, e) => { if (e.Data?.GetDataPresent(DataFormats.FileDrop) == true) e.Effect = DragDropEffects.Copy; };
        DragDrop += (_, e) => { if (e.Data?.GetData(DataFormats.FileDrop) is string[] files) Import(files); };
        FormClosing += (_, _) => { SaveSettings(); CloseSerial(); };

        LoadSettings();
        ActiveControl = connect;
        timer.Start();
    }

    // ---- layout helpers ----
    private static void AddRow(TableLayoutPanel table, int row, string title, Control field, Control action)
    {
        table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        table.Controls.Add(new Label { Text = title, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(3, 7, 8, 3) }, 0, row);
        table.Controls.Add(field, 1, row); table.Controls.Add(action, 2, row);
    }
    private static FlowLayoutPanel Flow(params Control[] controls)
    {
        var panel = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, WrapContents = false, Margin = new(0) };
        panel.Controls.AddRange(controls);
        return panel;
    }
    private static Button Button(string text, EventHandler click) { var b = new Button { Text = text, AutoSize = true }; b.Click += click; return b; }

    private PocketModel Model => (PocketModel)model.SelectedItem!;

    // ---- settings ----
    private sealed record AppSettings(string? Model, int Pages, string? Folder, string? Port, int Baud, int Flow, bool Manual = false, bool Twice = false, Dictionary<string, string>? Folders = null);
    /// <summary>The folder last used for each model, so that switching models goes back to that model's folder.</summary>
    private Dictionary<string, string> folders = [];
    /// <summary>G850ROMDUMP_HOME puts the settings and the default folders somewhere else (for --shot).</summary>
    private static string? Home => Environment.GetEnvironmentVariable("G850ROMDUMP_HOME") is { Length: > 0 } h ? h : null;
    private static string SettingsPath => Path.Combine(Home ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "G850RomDump"), "settings.json");

    private void LoadSettings()
    {
        AppSettings? s = null;
        try { if (File.Exists(SettingsPath)) s = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(SettingsPath)); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
        loading = true;
        model.SelectedItem = PocketModel.Find(s?.Model ?? "") ?? PocketModel.All[0];
        SetPages(s?.Pages ?? Model.Pages);
        folders = (s?.Folders ?? []).Where(kv => kv.Key is not null && UsableFolder(kv.Value)).ToDictionary(kv => kv.Key, kv => kv.Value);
        folder.Text = UsableFolder(s?.Folder) ? s!.Folder! : FolderFor(Model);
        baud.SelectedIndex = Math.Max(0, Array.IndexOf(Bauds, s?.Baud ?? 4800));
        flow.SelectedIndex = Math.Clamp(s?.Flow ?? 0, 0, Flows.Length - 1);
        manualMode.Checked = s?.Manual ?? false; autoMode.Checked = !manualMode.Checked;
        twice.Checked = s?.Twice ?? false;
        RefreshPorts(s?.Port);
        loading = false;
        FolderChanged();
    }

    private void SaveSettings()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(SettingsPath)!);
            File.WriteAllText(SettingsPath, JsonSerializer.Serialize(new AppSettings(Model.Name, (int)pages.Value, folder.Text.Trim(), port.SelectedItem as string, Bauds[baud.SelectedIndex], flow.SelectedIndex, manualMode.Checked, twice.Checked, folders)));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>The folder last used for the model; a new folder named after the model when none, or when that one now holds another model.</summary>
    private string FolderFor(PocketModel m)
    {
        if (folders.TryGetValue(m.Name, out var f) && UsableFolder(f) && (DumpSession.ReadSettings(f) is not { } saved || saved.Model == m.Name)) return f;
        return DefaultFolder(m);
    }

    /// <summary>Sets the page count within what the model's port can pick (16 on port 19h).</summary>
    private void SetPages(int value)
    {
        pages.Maximum = Model.MaxPages;
        pages.Value = Math.Clamp(value <= 0 ? Model.MaxPages : value, 1, Model.MaxPages);
    }

    /// <summary>A folder written in full from the drive, with no characters a path cannot have.</summary>
    private static bool UsableFolder(string? path)
    {
        if (string.IsNullOrWhiteSpace(path) || path.IndexOfAny(Path.GetInvalidPathChars()) >= 0) return false;
        try { return Path.IsPathFullyQualified(path); } catch (ArgumentException) { return false; }
    }

    private static string DefaultFolder(PocketModel m) =>
        Path.Combine(Home ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "G850RomDump"), Path.GetFileNameWithoutExtension(m.RomFile));

    private void RefreshPorts(string? wanted = null)
    {
        wanted ??= port.SelectedItem as string;
        port.Items.Clear();
        var names = SerialPort.GetPortNames().Distinct().OrderBy(n => n.Length).ThenBy(n => n, StringComparer.Ordinal).ToArray();
        port.Items.AddRange(names);
        if (wanted is not null && names.Contains(wanted)) port.SelectedItem = wanted;
        else if (names.Length != 0) port.SelectedIndex = names.Length - 1;
    }

    // ---- session ----
    private void ModelChanged()
    {
        if (loading) return;
        loading = true;
        SetPages(Model.Pages != 0 ? Model.Pages : Math.Min((int)pages.Value, Model.MaxPages));
        folder.Text = FolderFor(Model);
        if (DumpSession.ReadSettings(folder.Text) is { } saved && saved.Model == Model.Name) SetPages(saved.Pages);
        loading = false;
        OpenSession();
    }

    private void BrowseFolder(object? sender, EventArgs e)
    {
        using var dialog = new FolderBrowserDialog { Description = "受け取ったものを置くフォルダ（機種ごとに分けてください）", SelectedPath = folder.Text, UseDescriptionForTitle = true };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        folder.Text = dialog.SelectedPath;
        FolderChanged();
    }

    /// <summary>A folder used before brings back its model and page count.</summary>
    private void FolderChanged()
    {
        var saved = DumpSession.ReadSettings(folder.Text.Trim());
        if (saved is not null && PocketModel.Find(saved.Model) is { } m)
        {
            loading = true;
            model.SelectedItem = m; SetPages(saved.Pages);
            loading = false;
        }
        OpenSession();
    }

    private void OpenSession()
    {
        var path = folder.Text.Trim();
        if (path.Length == 0) return;
        try
        {
            var lines = new List<string>();
            session = DumpSession.Open(path, Model, (int)pages.Value, lines);
            folders[Model.Name] = path;
            sentPages = null;
            int read = lines.Count(l => !l.StartsWith('△'));
            Log($"フォルダ {path}（{Model.Name}、{pages.Value} 頁）を開きました" + (read != 0 ? $"。前に受け取った {read} 個を読み直しました" : ""));
            foreach (var warning in lines.Where(l => l.StartsWith('△'))) Log(warning);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or InvalidOperationException)
        {
            session = null;
            Log("フォルダを開けません: " + e.Message);
            if (e is InvalidOperationException or ArgumentException && !loading) MessageBox.Show(this, e.Message + "。\n［参照...］でほかのフォルダを選んでください。", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        pagesNote.Text = Model.Pages == 0 ? "この機種の頁数は確かめていません。頁 00 と同じ中身が来たら、そこまでです" : Model.SmallRam ? "1 頁を 4KB ずつ 4 回に分けて吸い出します" : "";
        UpdateAll();
    }

    // ---- serial ----
    private void ToggleConnection()
    {
        if (serial is not null) { CloseSerial(); Log("切断しました"); UpdateAll(); return; }
        if (port.SelectedItem is not string name) { MessageBox.Show(this, "COM ポートがありません。USB シリアルのケーブルをつないで［更新］を押してください。", Text); return; }
        try
        {
            var p = new SerialPort(name, Bauds[baud.SelectedIndex], Parity.None, 8, StopBits.One)
            {
                Encoding = Encoding.Latin1,
                Handshake = flow.SelectedIndex switch { 0 => Handshake.RequestToSend, 1 => Handshake.XOnXOff, _ => Handshake.None },
                DtrEnable = true,
                ReadTimeout = 500,
                WriteTimeout = 15000,
            };
            if (p.Handshake != Handshake.RequestToSend) p.RtsEnable = true;
            p.DataReceived += (_, _) =>
            {
                string text;
                try { text = p.ReadExisting(); } catch (Exception e) when (e is IOException or InvalidOperationException or TimeoutException) { return; }
                if (text.Length == 0 || IsDisposed || !IsHandleCreated) return;
                try { BeginInvoke(() => { lastData = DateTime.Now; receiver.Feed(text); }); }
                catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException) { }   // the window is closing
            };
            p.Open();
            serial = p;
            Log($"{name} を開きました（{Bauds[baud.SelectedIndex]} bps、フロー制御 {Flows[flow.SelectedIndex]}）");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException)
        {
            MessageBox.Show(this, $"{name} を開けません。\n{e.Message}", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        UpdateAll();
    }

    private void CloseSerial()
    {
        var p = serial; serial = null;
        if (p is null) return;
        // A removed USB adapter makes Close and Dispose throw (IOException, UnauthorizedAccessException and others).
        try { p.Close(); } catch (Exception e) { Log("ポートを閉じるときの誤り（無視しました）: " + e.Message); }
        try { p.Dispose(); } catch (Exception) { }
    }

    private void Tick()
    {
        if (DateTime.Now - lastData <= Silence) return;
        if (receiver.Active)
        {
            Log($"{Silence.TotalSeconds:0} 秒データが来ないので、受信を打ち切りました");
            receiver.Flush();
        }
        // BREAK on the machine stops the automatic helper before its end-of-file code: the run is over all the same.
        if (sentPages is not null && receivedParts > 0)
        {
            Log("本体からのデータが止まりました（本体の BREAK で止めたようです）。足りない分は、もう一度 R ↵ →［補助プログラムを送る］→ G100 ↵ で送れます");
            sentPages = null;
            UpdateAll();
        }
    }

    private void Progressed(HexTransfer t)
    {
        int expected = ExpectedBytes(t);
        int got = t.ByteCount;
        progress.Value = Math.Clamp(got * 1000 / Math.Max(1, expected), 0, 1000);
        var elapsed = DateTime.Now - t.Started;
        string eta = got > 256 && got < expected ? $"、残り約 {TimeSpan.FromSeconds(elapsed.TotalSeconds * (expected - got) / got):m\\:ss}" : "";
        progressText.Text = (sentPages is not null ? $"全体 {receivedParts + 1} / {sentParts}　" : "") + $"受信中 {got:N0} / {expected:N0} バイト（{elapsed:m\\:ss}{eta}）" + (t.Errors.Count != 0 ? $"　誤り {t.Errors.Count} 行" : "");
    }

    private int ExpectedBytes(HexTransfer t) =>
        t.Records.Count != 0 && t.Records[0].Address < 0x40 ? RomImage.BaseSize : Model.ChunkSize + 4;

    private void Completed(HexTransfer t)
    {
        if (session is null) { Log("保存先が開けていないので、受け取ったものを捨てました"); return; }
        AcceptResult result;
        try { result = session.Accept(t); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            result = new AcceptResult(false, null, $"受け取ったものを保存できませんでした（{e.Message}）。保存先を確かめて、その頁をもう一度送ってください", true);
        }
        Log((result.Ok ? (result.Warning ? "△ " : "○ ") : "× ") + result.Message);
        progress.Value = result.Ok ? 1000 : 0;
        progressText.Text = result.Ok ? $"受け取りました: {session.Describe(result.Unit!.Value)}" : "受け取れませんでした（ログを見てください）";
        if (sentPages is not null)
        {
            receivedParts++;
            if (!result.Ok || result.Warning) SystemSounds.Exclamation.Play();   // the automatic run goes on by itself
        }
        else (result.Ok && !result.Warning ? SystemSounds.Asterisk : SystemSounds.Exclamation).Play();
        UpdateAll();
    }

    /// <summary>A line outside the Intel HEX: the automatic helper's first line, its NG, or anything else.</summary>
    private void OtherLine(string text)
    {
        if (text.Trim() == HelperProgram.NgLine)
        {
            Log($"× 本体の補助プログラムが正しく入っていません（R の途中で止まったようです）。R ↵ →［補助プログラムを送る］で入れ直し、{expectedInfo} と出てから {PocketModel.RunCommand} ↵ と打ってください");
            sentPages = null;
            SystemSounds.Hand.Play();
            string info = expectedInfo;
            BeginInvoke(() => MessageBox.Show(this, $"本体の補助プログラムが正しく入っていませんでした。何も送っていません。\n\nR ↵ と打ってから［補助プログラムを送る］で入れ直し、本体に {info} と出たのを確かめてから {PocketModel.RunCommand} ↵ と打ってください。", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning));
            UpdateAll();
            return;
        }
        if (HelperProgram.ReadIdLine(text) is { } pages)
        {
            string names = pages.Count == 0 ? "base だけ" : string.Join(" ", pages.Select(p => p.ToString("X2")));
            if (sentPages is not null && !pages.SequenceEqual(sentPages))
            {
                Log($"△ 本体の補助プログラムは、PC が今送ったものと違います（本体: {names}）。R が途中で止まって前のものが残っている、などが考えられます。このまま受け取り、終わったら足りない頁を数えます");
                SystemSounds.Exclamation.Play();
            }
            else Log($"本体が送り始めました（{names}）");
            sentPages = pages; sentParts = pages.Count * Model.ChunksPerPage + 1; receivedParts = 0;
            UpdateAll();
            return;
        }
        Log($"（受信）{text}");
    }

    /// <summary>The automatic helper has sent everything (the end-of-file code came).</summary>
    private void FileEnded()
    {
        if (sentPages is null || session is null) return;
        sentPages = null;
        var missing = session.Missing();
        bool baseMissing = session.State(UnitKey.Base) == UnitState.Missing;
        Log(missing.Count == 0 ? "本体が送り終えました。すべてそろいました" : $"本体が送り終えました。足りないものが {missing.Count} 個あります。もう一度 R ↵ →［補助プログラムを送る］→ G100 ↵ で、その分だけ送ります");
        progressText.Text = "本体が送り終えました"; progress.Value = missing.Count == 0 ? 1000 : progress.Value;
        (missing.Count == 0 && !baseMissing ? SystemSounds.Asterisk : SystemSounds.Exclamation).Play();
        UpdateAll();
    }

    /// <summary>The pages for the automatic helper: the missing ones, nothing when only the base is missing, or all again to check.</summary>
    private List<int> AutoList()
    {
        var s = session!;
        if (s.RequiredUnits().All(u => s.Best(u) is not null) && s.Best(UnitKey.Base) is null) return [];
        return s.PagesToSend(twice.Checked);
    }

    /// <summary>About how long the parts take: 16 bytes make a line of 45 characters, 10 bits each.</summary>
    private double Minutes(int parts) => parts * ((Model.ChunkSize + 4) / 16.0 * 45 + 20) * 10 / Bauds[Math.Max(0, baud.SelectedIndex)] / 60;

    private async Task SendHelperAsync()
    {
        if (serial is not { IsOpen: true } p) { MessageBox.Show(this, "先に［接続］してください。", Text); return; }
        if (session is null) return;
        bool auto = autoMode.Checked;
        var list = auto ? AutoList() : null;
        string what = auto ? $"「おまかせ」の補助プログラム（{(list!.Count == 0 ? "base だけ" : $"{list.Count} 頁と base")}を送る）" : "補助プログラム";
        if (MessageBox.Show(this, $"本体のモニタで {(auto ? PocketModel.AutoUserCommand : Model.UserCommand)} ↵ のあと R ↵ を打ちましたか？\n［OK］で {Model.Name} 用の{what}を送ります。", Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return;
        var hex = auto ? HelperProgram.AutoIntelHex(Model, list!) : HelperProgram.IntelHex(Model);
        int size = auto ? HelperProgram.AssembleAuto(Model, list!).Binary.Length : HelperProgram.Assemble(Model).Binary.Length;
        var lines = hex.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        sending = true; UpdateAll();
        try
        {
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i];
                await Task.Run(() => p.Write(line + "\r\n"));
                progressText.Text = $"補助プログラムを送っています {i + 1} / {lines.Length} 行";
                progress.Value = (i + 1) * 1000 / lines.Length;
                // The pocket computer reads the SIO by program and loses what comes while it handles a line: wait
                // for the line to leave (Write returns once the driver has it) and then a little more.
                int lineMs = (line.Length + 2) * 10 * 1000 / Bauds[Math.Max(0, baud.SelectedIndex)];
                await Task.Delay(lineMs + 150);
            }
            // The end-of-file code only where R waits for it: elsewhere it would end the next R at once.
            if (Model.MonitorReadTakesEndOfFile) await Task.Run(() => p.Write("\x1a"));
            expectedInfo = $"INFO:0100-{HelperProgram.Origin + size - 1:X4}";
            Log($"{what}（{size} バイト）を送りました。本体に {expectedInfo} と出れば入っています。エラーが出たら R ↵ からやり直してください");
            progressText.Text = "補助プログラムを送りました";
            if (auto)
            {
                sentPages = list; sentParts = list!.Count * Model.ChunksPerPage + 1; receivedParts = 0;
                Log($"本体で {PocketModel.RunCommand} ↵ と打つと送り始めます（約 {Minutes(sentParts):0} 分）。止めるときは BREAK を押し続けます");
            }
        }
        catch (Exception e) when (e is IOException or TimeoutException or InvalidOperationException or UnauthorizedAccessException or ObjectDisposedException or ArgumentException)
        {
            Log("送れませんでした: " + e.Message + "（本体が R で待っているか、ケーブルとフロー制御を確かめてください）");
        }
        finally { sending = false; UpdateAll(); }
    }

    // ---- buttons ----
    private void ShowTypingList()
    {
        if (session is null) return;
        bool auto = autoMode.Checked;
        var list = auto ? AutoList() : null;
        var binary = auto ? HelperProgram.AssembleAuto(Model, list!).Binary : HelperProgram.Assemble(Model).Binary;
        var text = new StringBuilder();
        text.AppendLine($"{Model.Name} 用の{(auto ? $"「おまかせ」の補助プログラム（{(list!.Count == 0 ? "base だけ" : $"{list.Count} 頁と base")}を送る）" : "補助プログラム")}（{binary.Length} バイト）");
        if (auto) text.AppendLine("打ち込むより［補助プログラムを送る（R）］のほうが楽です。最後の FF までの部分が送る頁の一覧です");
        text.AppendLine();
        text.AppendLine($"1. モニタで {(auto ? PocketModel.AutoUserCommand : Model.UserCommand)} ↵");
        text.AppendLine("2. S0100 ↵ と打ち、下のバイトを 2 けたずつ打っては ↵ を押す");
        text.AppendLine("3. 最後のバイトの ↵ のあと BREAK");
        text.AppendLine("4. D0100 ↵ で表示し、( ) の中の合計が下の表と同じか確かめる（↓ で次へ。最後の行は、残りのメモリが 00 のときだけ同じになります）");
        text.AppendLine();
        text.AppendLine(HelperProgram.TypingList(binary));
        text.AppendLine();
        text.AppendLine("ソース（g850asm の書き方）:");
        text.AppendLine((auto ? HelperProgram.AutoSource(Model, list!) : HelperProgram.Source(Model)).Replace("\n", "\r\n"));
        if (auto)
        {
            sentPages = list; sentParts = list!.Count * Model.ChunksPerPage + 1; receivedParts = 0;
            expectedInfo = $"INFO:0100-{HelperProgram.Origin + binary.Length - 1:X4}";
            UpdateNext();
        }
        using var form = new Form { Text = "打ち込み用の一覧", Width = 760, Height = 640, StartPosition = FormStartPosition.CenterParent };
        form.Controls.Add(new TextBox { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("Consolas", 11f), Text = text.ToString(), BackColor = SystemColors.Window });
        form.ShowDialog(this);
    }

    private void ImportFiles()
    {
        using var dialog = new OpenFileDialog { RestoreDirectory = true, Title = "ほかの通信ソフトで保存した Intel HEX を選ぶ", Multiselect = true, Filter = "Intel HEX (*.txt;*.ihx;*.hex)|*.txt;*.ihx;*.hex|すべてのファイル (*.*)|*.*" };
        if (dialog.ShowDialog(this) == DialogResult.OK) Import(dialog.FileNames);
    }

    /// <summary>Files from other tools: the tag decides the page; without it the name (rom05.txt, rom05-d000.ihx, base.txt).</summary>
    private void Import(IEnumerable<string> files)
    {
        if (session is null) return;
        foreach (var file in files.Order(StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                // A file may hold many transfers (the automatic helper's output saved by a terminal).
                var transfers = new List<HexTransfer>();
                var reader = new HexReceiver();
                reader.Completed += transfers.Add;
                reader.Feed(File.ReadAllText(file, Encoding.Latin1));
                if (reader.Flush() is { } rest && rest.Records.Count != 0) transfers.Add(rest);
                if (transfers.Count == 0) { Log($"{Path.GetFileName(file)}: × Intel HEX の行がありません"); continue; }
                var guess = transfers.Count == 1 ? session.GuessFromFileName(file) : null;
                foreach (var t in transfers)
                {
                    var r = session.Accept(t, guess);
                    Log($"{Path.GetFileName(file)}: " + (r.Ok ? (r.Warning ? "△ " : "○ ") : "× ") + r.Message);
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log($"{Path.GetFileName(file)}: 読めません（{e.Message}）"); }
        }
        UpdateAll();
    }

    private void BuildRom()
    {
        if (session is null) return;
        var missing = session.Missing();
        if (missing.Count != 0)
        {
            MessageBox.Show(this, "まだ作れません。\n\n" + string.Join("\n", missing.Take(12)) + (missing.Count > 12 ? $"\nほか {missing.Count - 12} 件" : ""), Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        int once = session.RequiredUnits().Count(u => session.State(u) == UnitState.Once);
        if (once != 0 && MessageBox.Show(this, $"2 回目で確かめていない部分が {once} 個あります。\n通信の誤りは Intel HEX のチェックサムで調べてありますが、念のため 2 回吸い出して一致を見るとより確かです。\n\nこのまま作りますか？", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        bool hasBase = session.Best(UnitKey.Base) is not null;
        using var dialog = new SaveFileDialog { RestoreDirectory = true, Title = "ROM ファイルの保存", FileName = Model.RomFile, InitialDirectory = session.Folder, Filter = "ROM (*.rom)|*.rom|すべてのファイル (*.*)|*.*" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var rom = session.BuildRom(hasBase);
            File.WriteAllBytes(dialog.FileName, rom);
            Log($"{dialog.FileName} を作りました（{rom.Length:N0} バイト = {(hasBase ? "base 64 + " : "")}{session.PageCount} 頁 × 16KB、CRC32 {RomImage.Crc32(rom):X8}）");
            MessageBox.Show(this, $"ROM ファイルを作りました。\n{dialog.FileName}\n\n{rom.Length:N0} バイト" + (hasBase ? "" : "\n（base がないので頁だけです。エミュレータはそれでも動きます）"), Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException or NotSupportedException)
        {
            MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);   // InvalidOperation: a page became undecided meanwhile
        }
    }

    private void ExportG800()
    {
        if (session is null) return;
        var missing = session.Missing();
        if (missing.Count != 0) { MessageBox.Show(this, "まだ書き出せません。\n" + missing[0], Text); return; }
        using var dialog = new FolderBrowserDialog { Description = "base.txt と rom00.txt… を書き出すフォルダ", SelectedPath = Path.Combine(session.Folder, "g800"), UseDescriptionForTitle = true };
        try { Directory.CreateDirectory(Path.Combine(session.Folder, "g800")); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            var files = session.ExportG800(dialog.SelectedPath);   // throws InvalidOperationException if a page became undecided meanwhile
            Log($"{dialog.SelectedPath} に {string.Join("、", files)} を書き出しました");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException or NotSupportedException)
        {
            MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    /// <summary>Moves received and rejected to the recycle bin (so a mistake can be undone) and starts the folder afresh.</summary>
    private void ClearReceived()
    {
        if (session is null) return;
        if (Connected) { MessageBox.Show(this, "接続している間は消せません。［切断］してからにしてください。", Text); return; }
        var dirs = new[] { session.ReceivedFolder, session.RejectedFolder }.Where(Directory.Exists).ToArray();
        int count = dirs.Sum(d => Directory.GetFiles(d).Length);
        if (count == 0) { MessageBox.Show(this, "消すものはありません。", Text); return; }
        if (MessageBox.Show(this, $"{session.Model.Name} の受け取ったもの（{count} 個のファイル）を消して、最初からやり直します。\n\nフォルダ: {session.Folder}\n\nファイルはごみ箱へ移すので、間違えたときはごみ箱から戻せます。作った ROM ファイルや g800 用のファイルは消しません。\n消しますか？",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
        try
        {
            foreach (var dir in dirs)
                Microsoft.VisualBasic.FileIO.FileSystem.DeleteDirectory(dir, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin);
            Log($"{session.Model.Name} の受け取ったもの {count} 個をごみ箱へ移しました");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or OperationCanceledException)
        {
            Log("消せませんでした: " + e.Message);
        }
        sentPages = null;
        OpenSession();
    }

    // ---- for --shot ----
    internal void TestImport(string[] files) => Import(files);
    internal string TestLog() => log.Text;
    /// <summary>Shows the window as if a port were open (pictures for the guide; nothing is opened).</summary>
    internal void TestConnected() { testConnected = true; UpdateAll(); }
    /// <summary>As if the automatic helper with these pages had been sent.</summary>
    internal void TestSent(List<int> list)
    {
        sentPages = list; sentParts = list.Count * Model.ChunksPerPage + 1; receivedParts = 0;
        expectedInfo = $"INFO:0100-{HelperProgram.Origin + HelperProgram.AssembleAuto(Model, list).Binary.Length - 1:X4}";
        UpdateAll();
    }
    /// <summary>Text as if it came from the port.</summary>
    internal void TestFeed(string text) { lastData = DateTime.Now; receiver.Feed(text); }
    internal void TestLogText(string text) => Log(text);
    private bool testConnected;
    private bool Connected => serial is { IsOpen: true } || testConnected;

    // ---- display ----
    private void Log(string text)
    {
        log.AppendText($"{DateTime.Now:HH:mm:ss} {text}\r\n");
    }

    private void UpdateAll()
    {
        bool open = Connected;
        connect.Text = open ? "切断" : "接続";
        connect.Enabled = !sending;   // closing the port under a running Write would throw on another thread
        port.Enabled = baud.Enabled = flow.Enabled = !open;
        // What comes from the port goes into the open folder as pages of the chosen model: keep them while connected.
        model.Enabled = pages.Enabled = folder.Enabled = browse.Enabled = !open;
        sendHelper.Enabled = open && !sending;
        import.Enabled = buildRom.Enabled = exportG800.Enabled = openFolder.Enabled = session is not null;
        clear.Enabled = session is not null && !open;
        UpdateList();
        UpdateNext();
        UpdateGuide();
    }

    private void UpdateList()
    {
        units.BeginUpdate();
        units.Items.Clear();
        if (session is not null)
        {
            var all = session.RequiredUnits().Concat(session.ExtraPages().SelectMany(p => Enumerable.Range(0, Model.ChunksPerPage).Select(c => new UnitKey(p, c)))).Append(UnitKey.Base);
            foreach (var u in all)
            {
                var state = session.State(u);
                var best = session.Best(u);
                string text = state switch
                {
                    UnitState.Missing => "まだ",
                    UnitState.Once => "受信 1 回",
                    UnitState.Verified => "2 回一致",
                    _ => best is null ? "不一致（決まらない）" : "不一致（多いほう）",
                };
                if (u.Page >= session.PageCount) text += "・頁数の外";
                var item = new ListViewItem([session.Describe(u), text, session.Count(u).ToString(), best is null ? "" : RomImage.Crc32(best.Data).ToString("X8")])
                {
                    ForeColor = state switch { UnitState.Missing => Color.Gray, UnitState.Verified => Color.DarkGreen, UnitState.Conflict => Color.Firebrick, _ => SystemColors.WindowText },
                };
                units.Items.Add(item);
            }
        }
        units.EndUpdate();
    }

    private void UpdateNext()
    {
        if (session is null) { next.Text = "保存先のフォルダを決めてください"; return; }
        if (!Connected) { next.Text = "COM ポートを選んで［接続］を押してください（左の手順で本体の準備をします）"; return; }
        if (autoMode.Checked)
        {
            if (sentPages is not null)
            {
                next.Text = receivedParts == 0
                    ? $"本体に {expectedInfo} と出たのを確かめて、{PocketModel.RunCommand} ↵\nあとは待つだけです（{(sentPages.Count == 0 ? "base だけ" : $"{sentPages.Count} 頁")}、約 {Minutes(sentParts):0} 分）"
                    : $"受信中です。そのまま待ってください（{receivedParts} / {sentParts}）\n止めるときは本体の BREAK を押し続けます";
                return;
            }
            var list = AutoList();
            bool all = session.Missing().Count == 0 && session.State(UnitKey.Base) != UnitState.Missing;
            next.Text = all
                ? "すべてそろいました。［ROM ファイルを作る］を押してください。\nもう一度送って照合するなら: R ↵ →［補助プログラムを送る］→ G100 ↵"
                : $"本体で  MON ↵  {PocketModel.AutoUserCommand} ↵  R ↵  と打ち、\n［補助プログラムを送る］を押してから  {PocketModel.RunCommand} ↵（{(list.Count == 0 ? "base だけ" : $"{list.Count} 頁")}、約 {Minutes(list.Count * Model.ChunksPerPage + 1):0} 分）";
            return;
        }
        var unit = session.NextMissing();
        if (unit is null) { next.Text = "すべてそろいました。［ROM ファイルを作る］を押してください。\n同じ手順をくり返すと、2 回目の一致を確かめられます"; return; }
        if (unit.Value.IsBase) { next.Text = $"最後に base を受け取ります。\n本体で  {PocketModel.BaseCommand} ↵"; return; }
        var u = unit.Value;
        string hl = Model.ChunksPerPage == 1 ? "" : $" → HL={0xC000 + u.Chunk * Model.ChunkSize:X4} ↵";
        next.Text = $"次は {session.Describe(u)}　本体で:\n{PocketModel.RunCommand} ↵ → A={u.Page:X2} ↵{hl} → {Model.DumpCommand} ↵\n（A= の表示が違うときは {u.Page:X2} を打ってから ↵）";
    }

    private void UpdateGuide()
    {
        if (baud.SelectedIndex < 0 || flow.SelectedIndex < 0 || model.SelectedItem is null) return;
        var m = Model;
        string bps = Bauds[baud.SelectedIndex].ToString();
        string flowName = flow.SelectedIndex == 0 ? "RS/CS" : flow.SelectedIndex == 1 ? "Xon/Xoff" : "none";
        string[] common = [
            "■ 準備",
            "1. 11 ピンと PC を USB シリアルのケーブルでつなぎ、上で COM ポートを選んで［接続］",
            $"2. 本体: TEXT → S（Sio）→ F（Format）で baud rate {bps}、data bit 8、stop bit 1、parity none、flow {flowName} にする（1 回だけ）",
        ];
        string[] trouble = [
            "",
            "■ うまくいかないとき",
            "・送り始めないとき: 本体と PC の速さ・フロー制御をそろえる。本体はフロー制御の設定にかかわらず CTS を待って送るので、ケーブルが RTS/CTS をつないでいるかを確かめる",
            "・止めるときは、本体で * が出るまで BREAK を押し続けます",
            "・受け取ったものは保存先の received に残り、次に開くと続きからできます",
        ];
        if (autoMode.Checked)
        {
            int all = (session?.PageCount ?? Math.Max(1, m.Pages)) * m.ChunksPerPage + 1;
            guide.Text = string.Join("\r\n", [
                .. common,
                $"3. BASIC の RUN モードで MON ↵ → {PocketModel.AutoUserCommand} ↵ → R ↵",
                "4. PC で［補助プログラムを送る（R）］を押す（本体に INFO:0100-… と出れば入っています。黄色い欄に正しい範囲が出ます）",
                "",
                "■ 吸い出し",
                $"5. 本体で {PocketModel.RunCommand} ↵。あとは待つだけです。全部の頁と base（0000h〜003Fh）を順に送ります",
                $"   全部で約 {Minutes(all):0} 分（{bps} bps）{(twice.Checked ? "。2 回送るのでその 2 倍" : "")}",
                "6. 終わったら［ROM ファイルを作る］",
                "",
                "■ 誤りが出たとき",
                $"・R ↵ →［補助プログラムを送る］→ {PocketModel.RunCommand} ↵ をくり返すと、足りない頁だけを送ります",
                "・PC は 1 行ごとのチェックサムと、各頁の前に付く頁の番号で、受け取ったものを確かめます",
                "・補助プログラムは RAM を 0100h〜0400h だけ使い、頁を写さずに ROM から直接送ります",
                .. trouble,
            ]);
        }
        else
        {
            string hl = m.ChunksPerPage == 1 ? "" : " → HL= に C000 / D000 / E000 / F000 → ↵";
            guide.Text = string.Join("\r\n", [
                .. common,
                $"3. 大事なプログラムやデータは先に退避しておく。{m.UserCommand} で RAM を使います",
                $"4. BASIC の RUN モードで MON ↵ → {m.UserCommand} ↵",
                "5. 補助プログラムを入れる（どちらか）",
                "   ・R ↵ と打ってから［補助プログラムを送る（R）］",
                "   ・［打ち込み用の一覧］を見て S0100 ↵ から打ち込む",
                "",
                "■ 吸い出し（頁ごとにくり返す。上の黄色い欄に次の操作が出ます）",
                $"6. {PocketModel.RunCommand} ↵ → A= に頁の番号（ふつうは表示のまま）→ ↵{hl}",
                $"7. {m.DumpCommand} ↵ で送る。PC が受け取って頁を確かめ、保存します",
                "   補助プログラムは、写した頁の番号をデータの前に付けて送るので、順番を間違えても大丈夫です",
                $"8. 最後に {PocketModel.BaseCommand} ↵ で base（0000h〜003Fh）を送る",
                "9. そろったら［ROM ファイルを作る］",
                "",
                "■ 誤りが出たとき",
                "・A= にその頁の番号を打って、もう一度 G100 と W をやり直します",
                $"・1 頁（{m.ChunkSize / 1024}KB）を {bps} bps で送ると約 {Minutes(1):0.0} 分かかります",
                .. trouble,
            ]);
        }
        guide.Select(0, 0);
    }
}
