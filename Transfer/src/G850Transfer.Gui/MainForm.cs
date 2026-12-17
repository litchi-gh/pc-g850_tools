// The layout (settings on top, the yellow line, the steps on the left, the log at the bottom), the layout helpers
// AddRow, Flow and Button, and the port list follow pc-g850_tools/RomDump/src/G850RomDump.Gui/MainForm.cs (2026-12-03).
using System.IO.Ports;
using System.Media;
using System.Text;
using System.Text.Json;
using G850Assembler;

namespace G850Transfer.Gui;

internal sealed class MainForm : Form
{
    private static readonly string[] FlowNames = ["RS/CS（RTS/CTS）", "Xon/Xoff", "なし"];
    private static readonly string[] LineEndNames = ["CR", "LF", "CR LF"];
    private static readonly string[] ParityNames = ["none", "even", "odd"];
    /// <summary>A transfer with no data for this long is ended (BREAK on the machine, or the cable came off).</summary>
    private static readonly TimeSpan Silence = TimeSpan.FromSeconds(8);

    private readonly ComboBox model = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 360 };
    private readonly ComboBox port = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 100 };
    private readonly ComboBox baud = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 70 };
    private readonly ComboBox dataBits = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 45 };
    private readonly ComboBox stopBits = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 45 };
    private readonly ComboBox parity = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 65 };
    private readonly ComboBox lineEnd = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 70 };
    private readonly ComboBox flow = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 130 };
    private readonly Button defaults = new() { Text = "最初の値", AutoSize = true };
    private readonly Button connect = new() { Text = "接続", AutoSize = true, Padding = new(10, 2, 10, 2) };
    private readonly RadioButton[] ops =
    [
        new() { Text = "BASIC を送る", AutoSize = true, Margin = new(0, 5, 16, 0) },
        new() { Text = "機械語を送る（モニタの R）", AutoSize = true, Margin = new(0, 5, 16, 0) },
        new() { Text = "BASIC を受け取る", AutoSize = true, Margin = new(0, 5, 16, 0) },
        new() { Text = "機械語を受け取る（モニタの W）", AutoSize = true, Margin = new(0, 5, 16, 0) },
        new() { Text = "ソースを送る（本体のアセンブラ・C）", AutoSize = true, Margin = new(0, 5, 16, 0) },
    ];
    private readonly TextBox file = new() { Width = 520 };
    private readonly Button browse = new() { Text = "参照...", AutoSize = true };
    private readonly Label addressLabel = new() { Text = "置く番地（BIN）", AutoSize = true, Margin = new(16, 7, 4, 0) };
    private readonly TextBox address = new() { Width = 60, Text = "0100" };
    private readonly Label readingLabel = new() { Text = "読み方", AutoSize = true, Margin = new(16, 7, 4, 0) };
    private readonly ComboBox reading = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 130 };
    private readonly Label rangeLabel = new() { Text = "範囲", AutoSize = true, Margin = new(0, 7, 4, 0) };
    private readonly TextBox rangeStart = new() { Width = 60, Text = "0100" };
    private readonly TextBox rangeEnd = new() { Width = 60, Text = "01FF" };
    private readonly Label rangeNote = new() { AutoSize = true, Margin = new(8, 7, 4, 0), ForeColor = Color.DimGray, Text = "16 進。本体で W（先頭）,（終わり）と打つ範囲" };
    private readonly FlowLayoutPanel fileRow, rangeRow;
    private readonly Label next = new() { UseMnemonic = false, Dock = DockStyle.Top, AutoSize = false, Height = 80, Padding = new(10, 8, 10, 8), Font = new Font("Yu Gothic UI", 12f, FontStyle.Bold), BackColor = Color.FromArgb(255, 250, 225), BorderStyle = BorderStyle.FixedSingle };
    private readonly TextBox guide = new() { TabStop = false, Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Font = new Font("Yu Gothic UI", 9.5f), BackColor = SystemColors.Window };
    private readonly Label contentTitle = new() { Text = "送るもの", Dock = DockStyle.Top, Height = 20, Padding = new(0, 4, 0, 0) };
    private readonly TextBox content = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("MS Gothic", 10f), BackColor = SystemColors.Window };
    private readonly Button send = new() { Text = "送る", AutoSize = true, Font = new Font(SystemFonts.MessageBoxFont!, FontStyle.Bold) };
    private readonly Button receive = new() { Text = "受け取る", AutoSize = true, Font = new Font(SystemFonts.MessageBoxFont!, FontStyle.Bold) };
    private readonly Button save = new() { Text = "保存...", AutoSize = true };
    private readonly Button clear = new() { Text = "消す", AutoSize = true };
    private readonly ProgressBar progress = new() { Dock = DockStyle.Fill, Maximum = 1000 };
    private readonly Label progressText = new() { AutoSize = true, Anchor = AnchorStyles.Left, Text = "" };
    private readonly TextBox log = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Font = new Font("Consolas", 9.5f), BackColor = SystemColors.Window };
    private readonly System.Windows.Forms.Timer timer = new() { Interval = 500 };

    private ISioLink? link;
    private bool loading, sending, sent, waiting, testConnected;
    private CancellationTokenSource? cancel;
    private DateTime lastData;
    private int ignoredBytes;
    // What is to be sent.
    private BasicText.Result? basic;
    private SourceText.Result? source;
    private MachineImage? image;
    private string? fileProblem;
    // What came.
    private readonly HexReceiver hex = new();
    private TextCollector text = new(0x1a);
    private HexTransfer? hexResult;
    private bool textResult;
    private string? resultLine;

    /// <param name="shot">Drawn for --shot (no dialogs).</param>
    public MainForm(bool shot = false)
    {
        this.shot = shot;
        Text = "G850Transfer（PC-G850 / PC-E200 / PC-G815 シリーズと送り受け）"; Width = 1180; Height = 860; MinimumSize = new(960, 680);
        // The icon of the exe (app.ico, made by scripts/app-icons.js), for the title bar and the taskbar.
        using (var icon = typeof(MainForm).Assembly.GetManifestResourceStream("app.ico")) if (icon != null) Icon = new Icon(icon);
        Font = new Font("Yu Gothic UI", 9f);
        AllowDrop = true;

        model.Items.AddRange([.. PocketModel.All]);
        dataBits.Items.AddRange(["7", "8"]);
        stopBits.Items.AddRange(["1", "2"]);
        parity.Items.AddRange(ParityNames);
        lineEnd.Items.AddRange(LineEndNames);
        flow.Items.AddRange(FlowNames);
        reading.Items.AddRange(BasicText.ReadingNames);
        reading.SelectedIndex = 0;

        var top = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 2, Padding = new Padding(8, 8, 8, 4) };
        top.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize)); top.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        AddRow(top, 0, "機種", Flow(model, new Label { Text = "送り方（R のあとの 1Ah）、選べる速さ、黄色い欄と左の手順が変わります", AutoSize = true, ForeColor = Color.DimGray, Margin = new(12, 7, 4, 0) }));
        AddRow(top, 1, "通信", Flow(Caption("COM ポート", 0), port, Button("更新", (_, _) => RefreshPorts()), connect,
            new Label { Text = "接続している間は、下の設定は変えられません", AutoSize = true, ForeColor = Color.DimGray, Margin = new(12, 7, 4, 0) }));
        AddRow(top, 2, "形式", Flow(Caption("速さ", 0), baud, Caption("bps", 2), Caption("data bit", 14), dataBits, Caption("stop bit", 10), stopBits,
            Caption("parity", 10), parity, Caption("行の終わり", 10), lineEnd, Caption("フロー制御", 10), flow, defaults));
        AddRow(top, 3, "すること", Flow(ops));
        fileRow = Flow(file, browse, addressLabel, address, readingLabel, reading);
        AddRow(top, 4, "ファイル", fileRow);
        rangeRow = Flow(rangeLabel, rangeStart, Caption("〜", 4), rangeEnd, rangeNote);
        AddRow(top, 5, "範囲", rangeRow);

        var left = new Panel { Dock = DockStyle.Fill, Padding = new(0, 0, 4, 0) };
        left.Controls.Add(guide); left.Controls.Add(new Label { Text = "手順（本体と PC）", Dock = DockStyle.Top, Height = 20, Padding = new(0, 4, 0, 0) });
        var right = new Panel { Dock = DockStyle.Fill, Padding = new(4, 0, 0, 0) };
        right.Controls.Add(content); right.Controls.Add(contentTitle);
        var middle = new SplitContainer { Dock = DockStyle.Fill };
        middle.Panel1.Controls.Add(left); middle.Panel2.Controls.Add(right);
        Load += (_, _) => { middle.Panel1MinSize = 320; middle.Panel2MinSize = 280; middle.SplitterDistance = Math.Clamp(ClientSize.Width * 52 / 100, 320, Math.Max(320, middle.Width - 290)); };

        var buttons = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new(6, 2, 6, 2) };
        buttons.Controls.AddRange([send, receive, save, clear]);
        var progressRow = new TableLayoutPanel { Dock = DockStyle.Top, Height = 30, ColumnCount = 2, Padding = new(8, 2, 8, 2) };
        progressRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 40)); progressRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 60));
        progressRow.Controls.Add(progress, 0, 0); progressRow.Controls.Add(progressText, 1, 0);
        var logPanel = new Panel { Dock = DockStyle.Bottom, Height = 120, Padding = new(8, 0, 8, 8) };
        logPanel.Controls.Add(log);
        var body = new Panel { Dock = DockStyle.Fill, Padding = new(8, 4, 8, 4) };
        body.Controls.Add(middle);
        var nextPanel = new Panel { Dock = DockStyle.Top, Height = 84, Padding = new(8, 0, 8, 0) };
        nextPanel.Controls.Add(next);
        Controls.Add(body); Controls.Add(progressRow); Controls.Add(buttons); Controls.Add(nextPanel); Controls.Add(logPanel); Controls.Add(top);

        hex.Completed += HexCompleted;
        hex.Progress += t => { progressText.Text = $"受信中 {t.ByteCount:N0} バイト" + (t.Errors.Count != 0 ? $"　誤り {t.Errors.Count} 行" : ""); content.Text = t.Raw.ToString(); };
        hex.Ignored += line => Log($"（受信）{line}");
        text.Completed += TextCompleted;

        model.SelectedIndexChanged += (_, _) => ModelChanged();
        foreach (var c in new[] { baud, dataBits, stopBits, parity, lineEnd, flow }) c.SelectedIndexChanged += (_, _) => { if (!loading) SettingsChanged(); };
        foreach (var r in ops) r.CheckedChanged += (_, _) => { if (!loading && r.Checked) OperationChanged(); };
        defaults.Click += (_, _) => SetSettings(Model.Defaults with { Flow = Settings().Flow });
        connect.Click += (_, _) => ToggleConnection();
        browse.Click += (_, _) => Browse();
        reading.SelectedIndexChanged += (_, _) => { if (!loading) ReadFile(); };
        file.Leave += (_, _) => ReadFile();
        file.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) { ReadFile(); e.SuppressKeyPress = true; } };
        address.Leave += (_, _) => ReadFile();
        address.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) { ReadFile(); e.SuppressKeyPress = true; } };
        rangeStart.TextChanged += (_, _) => { if (!loading) UpdateAll(); };
        rangeEnd.TextChanged += (_, _) => { if (!loading) UpdateAll(); };
        send.Click += async (_, _) => { if (sending) cancel?.Cancel(); else await SendAsync(); };
        receive.Click += (_, _) => StartReceiving();
        save.Click += (_, _) => Save();
        clear.Click += (_, _) => { ClearResult(); waiting = false; UpdateAll(); };
        DragEnter += (_, e) => { if (e.Data?.GetDataPresent(DataFormats.FileDrop) == true) e.Effect = DragDropEffects.Copy; };
        DragDrop += (_, e) => { if (e.Data?.GetData(DataFormats.FileDrop) is string[] { Length: > 0 } files) { file.Text = files[0]; SetReading(BasicText.Reading.Auto); ReadFile(); } };
        timer.Tick += (_, _) => Tick();
        FormClosing += (_, _) => { cancel?.Cancel(); SaveSettings(); CloseLink(); };

        LoadSettings();
        ActiveControl = connect;
        timer.Start();
    }

    /// <summary>Sets how the file is read without reading it again (a new file starts from Auto).</summary>
    private void SetReading(BasicText.Reading how)
    {
        bool was = loading;
        loading = true;
        reading.SelectedIndex = (int)how;
        loading = was;
    }

    // ---- layout helpers ----
    private static void AddRow(TableLayoutPanel table, int row, string title, Control field)
    {
        table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        table.Controls.Add(new Label { Text = title, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(3, 7, 8, 3) }, 0, row);
        table.Controls.Add(field, 1, row);
    }
    private static FlowLayoutPanel Flow(params Control[] controls)
    {
        var panel = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, WrapContents = false, Margin = new(0) };
        panel.Controls.AddRange(controls);
        return panel;
    }
    private static Label Caption(string text, int left) => new() { Text = text, AutoSize = true, Margin = new(left, 7, 4, 0) };
    private static Button Button(string text, EventHandler click) { var b = new Button { Text = text, AutoSize = true }; b.Click += click; return b; }

    private PocketModel Model => (PocketModel)model.SelectedItem!;
    private Operation Op => (Operation)Array.FindIndex(ops, r => r.Checked);
    private bool Connected => link is not null || testConnected;

    private SioSettings Settings() => new(
        baud.SelectedItem is string b ? int.Parse(b, System.Globalization.CultureInfo.InvariantCulture) : 1200,
        dataBits.SelectedIndex == 0 ? 7 : 8,
        stopBits.SelectedIndex == 1 ? 2 : 1,
        (Parity)Math.Max(0, parity.SelectedIndex),
        (LineEnd)Math.Max(0, lineEnd.SelectedIndex),
        0x1a,
        (FlowControl)Math.Max(0, flow.SelectedIndex));

    private void SetSettings(SioSettings s)
    {
        loading = true;
        FillBauds(s.Baud);
        dataBits.SelectedIndex = s.DataBits == 7 ? 0 : 1;
        stopBits.SelectedIndex = s.StopBits == 2 ? 1 : 0;
        parity.SelectedIndex = (int)s.Parity;
        lineEnd.SelectedIndex = (int)s.LineEnd;
        // Only the PC-G850 series has a flow item; the others always wait for CTS, so the PC uses RTS/CTS with them.
        flow.SelectedIndex = Model.HasFlowSetting ? (int)s.Flow : 0;
        loading = false;
        SettingsChanged();
    }

    /// <summary>The speeds the model's Format offers; the one asked for, or the nearest below it.</summary>
    private void FillBauds(int wanted)
    {
        baud.Items.Clear();
        baud.Items.AddRange([.. Model.Bauds.Select(b => (object)b.ToString(System.Globalization.CultureInfo.InvariantCulture))]);
        int pick = Model.Bauds.Where(b => b <= wanted).DefaultIfEmpty(Model.Bauds[0]).Max();
        baud.SelectedItem = pick.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }

    // ---- settings ----
    private sealed record AppSettings(string? Model, string? Port, int Baud, int DataBits, int StopBits, int Parity, int LineEnd, int Flow, int Operation, string? File, string? Address, string? RangeStart, string? RangeEnd);
    /// <summary>G850TRANSFER_HOME puts the settings somewhere else (for --shot).</summary>
    private static string? Home => Environment.GetEnvironmentVariable("G850TRANSFER_HOME") is { Length: > 0 } h ? h : null;
    private static string SettingsPath => Path.Combine(Home ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "G850Transfer"), "settings.json");

    private void LoadSettings()
    {
        AppSettings? s = null;
        try { if (System.IO.File.Exists(SettingsPath)) s = JsonSerializer.Deserialize<AppSettings>(System.IO.File.ReadAllText(SettingsPath)); }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { }
        loading = true;
        model.SelectedItem = PocketModel.Find(s?.Model ?? "") ?? PocketModel.All[0];
        ops[Math.Clamp(s?.Operation ?? 0, 0, ops.Length - 1)].Checked = true;
        file.Text = s?.File ?? "";
        address.Text = s?.Address ?? "0100";
        rangeStart.Text = s?.RangeStart ?? "0100";
        rangeEnd.Text = s?.RangeEnd ?? "01FF";
        RefreshPorts(s?.Port);
        loading = false;
        var d = Model.Defaults;
        SetSettings(s is null ? d : new SioSettings(s.Baud, s.DataBits is 7 or 8 ? s.DataBits : d.DataBits, s.StopBits is 1 or 2 ? s.StopBits : 1,
            (Parity)Math.Clamp(s.Parity, 0, 2), (LineEnd)Math.Clamp(s.LineEnd, 0, 2), 0x1a, (FlowControl)Math.Clamp(s.Flow, 0, 2)));
        OperationChanged();
    }

    private void SaveSettings()
    {
        try
        {
            var s = Settings();
            Directory.CreateDirectory(Path.GetDirectoryName(SettingsPath)!);
            System.IO.File.WriteAllText(SettingsPath, JsonSerializer.Serialize(new AppSettings(Model.Name, port.SelectedItem as string, s.Baud, s.DataBits, s.StopBits,
                (int)s.Parity, (int)s.LineEnd, (int)s.Flow, (int)Op, file.Text.Trim(), address.Text.Trim(), rangeStart.Text.Trim(), rangeEnd.Text.Trim())));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    private void RefreshPorts(string? wanted = null)
    {
        wanted ??= port.SelectedItem as string;
        port.Items.Clear();
        var names = SerialPort.GetPortNames().Distinct().OrderBy(n => n.Length).ThenBy(n => n, StringComparer.Ordinal).ToArray();
        port.Items.AddRange(names);
        if (wanted is not null && names.Contains(wanted)) port.SelectedItem = wanted;
        else if (names.Length != 0) port.SelectedIndex = names.Length - 1;
    }

    // ---- changes ----
    private void ModelChanged()
    {
        if (loading) return;
        var s = Settings();
        SetSettings(s);   // the speeds the model offers
        if (!Model.Bauds.Contains(s.Baud)) Log($"{Model.ShortName} の Format は {Model.Bauds[^1]} bps までなので、速さを {Settings().Baud} bps にしました");
    }

    private void SettingsChanged()
    {
        if (loading) return;
        // The line end is part of what is sent: make it again.
        if (Op is Operation.SendBasic or Operation.SendMachineCode or Operation.SendSource) ReadFile(quiet: true);
        text = NewCollector(text);
        UpdateAll();
    }

    private TextCollector NewCollector(TextCollector old)
    {
        if (old.EndOfFile == Settings().EndOfFile) return old;
        var c = new TextCollector(Settings().EndOfFile);
        c.Completed += TextCompleted;
        return c;
    }

    private void OperationChanged()
    {
        if (loading) return;
        bool isSend = Op is Operation.SendBasic or Operation.SendMachineCode or Operation.SendSource;
        fileRow.Enabled = isSend;
        rangeRow.Enabled = Op == Operation.ReceiveMachineCode;
        contentTitle.Text = isSend ? "送るもの" : "受け取ったもの";
        // ClearResult first: a W cut off halfway ends there as a failure, which waits again.
        ClearResult();
        sent = false; waiting = false;
        if (isSend) ReadFile(quiet: true);
        else content.Text = "";
        UpdateAll();
    }

    private void Browse()
    {
        using var dialog = new OpenFileDialog
        {
            RestoreDirectory = true,
            Title = Op switch { Operation.SendBasic => "送る BASIC のファイル", Operation.SendSource => "送るソースのファイル", _ => "送る機械語のファイル" },
            Filter = Op == Operation.SendBasic
                ? "BASIC (*.bas;*.txt)|*.bas;*.txt|すべてのファイル (*.*)|*.*"
                : Op == Operation.SendSource
                ? "ソース (*.asm;*.c;*.h;*.txt)|*.asm;*.c;*.h;*.txt|すべてのファイル (*.*)|*.*"
                : "機械語 (*.asm;*.hex;*.ihx;*.bin;*.txt)|*.asm;*.s;*.z80;*.hex;*.ihx;*.bin;*.txt|すべてのファイル (*.*)|*.*",
        };
        try { if (file.Text.Trim() is { Length: > 0 } f && Path.GetDirectoryName(Path.GetFullPath(f)) is { } dir && Directory.Exists(dir)) dialog.InitialDirectory = dir; }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { }
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        file.Text = dialog.FileName;
        SetReading(BasicText.Reading.Auto);
        ReadFile();
    }

    /// <summary>Reads the chosen file for the operation and shows what will be sent.</summary>
    private void ReadFile(bool quiet = false)
    {
        if (loading) return;
        basic = null; image = null; source = null; fileProblem = null; sent = false;
        string path = file.Text.Trim().Trim('"');
        var op = Op;
        bool bin = op == Operation.SendMachineCode && path.Length != 0 && MachineImage.IsBin(path);
        addressLabel.Enabled = address.Enabled = op == Operation.SendMachineCode && (path.Length == 0 || bin);
        readingLabel.Enabled = reading.Enabled = op is Operation.SendBasic or Operation.SendSource;
        var how = (BasicText.Reading)Math.Max(0, reading.SelectedIndex);
        if (op is not (Operation.SendBasic or Operation.SendMachineCode or Operation.SendSource)) { UpdateAll(); return; }
        if (path.Length == 0) { content.Text = ""; UpdateAll(); return; }
        try
        {
            if (!System.IO.File.Exists(path)) throw new FileNotFoundException("ファイルがありません: " + path);
            if (op == Operation.SendSource)
            {
                var (text, encoding) = BasicText.Decode(System.IO.File.ReadAllBytes(path), how);
                source = SourceText.ToMachine(text, Settings().LineEndBytes, SourceText.IsCFile(path));
                var shown = new StringBuilder();
                shown.AppendLine($"{Path.GetFileName(path)}（{encoding}）→ 本体の文字で {source.Lines} 行、{source.Bytes.Length:N0} バイト（{(source.IsC ? "C" : "アセンブラ")}）");
                shown.AppendLine(source.Numbered ? "行番号つき: 本体の Format は line number = yes で受けます" : "行番号なし: 本体の Format を line number = no にして受けます（本体が 10、20 … と付けます）");
                shown.AppendLine($"最後にファイルの終わりのコード {Settings().EndOfFile:X2}h を付けて送ります");
                foreach (var note in source.Notes) shown.AppendLine("△ " + note);
                shown.AppendLine();
                shown.Append(BasicText.FromMachine(source.Bytes, Settings().EndOfFile).Text);
                content.Text = shown.ToString();
                if (!quiet) Log($"{Path.GetFileName(path)} を読みました（{source.Lines} 行、{(source.Numbered ? "行番号つき" : "行番号なし")}）" + string.Concat(source.Notes.Select(n => "。△ " + n)));
                if (source.Lines == 0) fileProblem = "送る行がありません";
            }
            else if (op == Operation.SendBasic)
            {
                var (source, encoding) = BasicText.Decode(System.IO.File.ReadAllBytes(path), how);
                basic = BasicText.ToMachine(source, Settings().LineEndBytes);
                var shown = new StringBuilder();
                shown.AppendLine($"{Path.GetFileName(path)}（{encoding}）→ 本体の文字で {basic.Lines} 行、{basic.Bytes.Length:N0} バイト");
                shown.AppendLine($"最後にファイルの終わりのコード {Settings().EndOfFile:X2}h を付けて送ります");
                foreach (var note in basic.Notes) shown.AppendLine("△ " + note);
                shown.AppendLine();
                shown.Append(BasicText.FromMachine(basic.Bytes, Settings().EndOfFile).Text);
                content.Text = shown.ToString();
                if (!quiet) Log($"{Path.GetFileName(path)} を読みました（{basic.Lines} 行）" + string.Concat(basic.Notes.Select(n => "。△ " + n)));
                if (basic.Lines == 0) fileProblem = "行番号の付いた行がありません";
            }
            else
            {
                int at = bin ? ParseAddress(address.Text) ?? throw new FormatException("置く番地は 16 進の 0000〜FFFF で書いてください") : 0x100;
                var includes = MachineImage.DefaultIncludeDirectories(AppContext.BaseDirectory);
                foreach (var d in MachineImage.DefaultIncludeDirectories(Path.GetDirectoryName(Path.GetFullPath(path))!)) if (!includes.Contains(d)) includes.Add(d);
                image = MachineImage.FromFile(path, at, includes);
                content.Text = Describe(image) + "\r\n\r\n" + image.MonitorHex("\r\n");
                if (!quiet) Log($"{image.Origin} を読みました（{image.Low:X4}h〜{image.High:X4}h、{image.Size} バイト、実行 {image.Run:X4}h）");
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or FormatException or AssemblyException or ArgumentException or NotSupportedException)
        {
            fileProblem = e.Message;
            content.Text = "読めません: " + e.Message;
            if (!quiet) Log("× " + Path.GetFileName(path) + ": " + e.Message);
        }
        UpdateAll();
    }

    private static string Describe(MachineImage m)
    {
        var lines = new List<string>
        {
            m.Origin,
            $"番地 {m.Low:X4}h〜{m.High:X4}h、{m.Size} バイト" + (m.Blocks.Count > 1 ? $"（{m.Blocks.Count} か所）" : ""),
            $"機械語の領域: {m.UserCommand}（0100h〜{m.UserEnd:X4}h）",
            $"実行: {m.RunCommand}（BASIC では {m.CallCommand}）" + (m.Start is null ? "　※ 開始番地がないので先頭の番地" : ""),
        };
        lines.AddRange(m.Warnings().Select(w => "△ " + w));
        return string.Join("\r\n", lines);
    }

    private static int? ParseAddress(string s)
    {
        s = s.Trim().TrimEnd('h', 'H');
        if (s.StartsWith("&H", StringComparison.OrdinalIgnoreCase)) s = s[2..];
        return int.TryParse(s, System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out int v) && v is >= 0 and <= 0xffff ? v : null;
    }

    private (int Start, int End)? Range() =>
        ParseAddress(rangeStart.Text) is int a && ParseAddress(rangeEnd.Text) is int b && a <= b ? (a, b) : null;

    // ---- the port ----
    private void ToggleConnection()
    {
        if (Connected) { CloseLink(); testConnected = false; Log("切断しました"); UpdateAll(); return; }
        if (port.SelectedItem is not string name) { MessageBox.Show(this, "COM ポートがありません。USB シリアルのケーブルをつないで［更新］を押してください。", Text); return; }
        try
        {
            var l = new SerialPortLink(name, Settings());
            l.Received += data =>
            {
                if (IsDisposed || !IsHandleCreated) return;
                try { BeginInvoke(() => Received(data)); }
                catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException) { }   // the window is closing
            };
            link = l;
            Log($"{name} を開きました（{Settings()}）");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or InvalidOperationException)
        {
            MessageBox.Show(this, $"{name} を開けません。\n{e.Message}", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        UpdateAll();
    }

    private void CloseLink()
    {
        var l = link; link = null;
        l?.Dispose();
    }

    /// <summary>Bytes from the pocket computer (on the window's thread).</summary>
    private void Received(byte[] data)
    {
        lastData = DateTime.Now;
        if (!waiting)
        {
            ignoredBytes += data.Length;
            if (ignoredBytes == data.Length) Log("［受け取る］を押していないときにデータが来ました。受け取るには［受け取る］を押してから、本体でもう一度送ってください");
            return;
        }
        if (Op == Operation.ReceiveBasic)
        {
            text.Feed(data);
            if (!text.Ended) { progressText.Text = $"受信中 {text.Count:N0} バイト"; content.Text = BasicText.FromMachine(text.Data, text.EndOfFile).Text; }
        }
        else hex.Feed(Encoding.Latin1.GetString(data));
    }

    private void Tick()
    {
        if (!waiting || DateTime.Now - lastData <= Silence) return;
        if (Op == Operation.ReceiveMachineCode && hex.Active)
        {
            Log($"{Silence.TotalSeconds:0} 秒データが来ないので、受信を打ち切りました");
            hex.Flush();
        }
        else if (Op == Operation.ReceiveBasic && text.Count != 0 && !text.Ended)
        {
            Log($"{Silence.TotalSeconds:0} 秒データが来ません。ファイルの終わりのコード（{text.EndOfFile:X2}h）が来ていないので、途中までかもしれません。［保存...］で、届いた分を保存できます");
            textResult = true; waiting = false;
            resultLine = $"届いた {text.Count:N0} バイトで止まりました（ファイルの終わりのコードが来ていません）。［保存...］で保存できます";
            SystemSounds.Exclamation.Play();
            UpdateAll();
        }
    }

    private void StartReceiving()
    {
        ClearResult();
        waiting = true;
        lastData = DateTime.Now;
        content.Text = "";
        Log(Op == Operation.ReceiveBasic ? "待っています（本体で TEXT の Sio の Save）" : $"待っています（本体のモニタで {RangeCommand()}）");
        UpdateAll();
    }

    private string RangeCommand() => Range() is { } r ? $"W{r.Start:X},{r.End:X}" : "W（先頭）,（終わり）";

    private void ClearResult()
    {
        hex.Flush();
        hexResult = null; textResult = false; resultLine = null;
        text = new TextCollector(Settings().EndOfFile);
        text.Completed += TextCompleted;
        ignoredBytes = 0;
        progress.Value = 0; progressText.Text = "";
        if (Op is Operation.ReceiveBasic or Operation.ReceiveMachineCode) content.Text = "";
    }

    private void TextCompleted()
    {
        var (shown, unknown) = BasicText.FromMachine(text.Data, text.EndOfFile);
        int lines = shown.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Length;
        content.Text = shown;
        textResult = true; waiting = false;
        resultLine = $"受け取りました（{lines} 行、{text.Count:N0} バイト）。［保存...］で .bas に";
        Log($"○ BASIC を受け取りました（{lines} 行、{text.Count:N0} バイト）" + (unknown != 0 ? $"。△ PC の文字にないコードが {unknown} 個あり、? にしました（届いたままの .txt にも保存できます）" : ""));
        progress.Value = 1000; progressText.Text = "受け取りました";
        SystemSounds.Asterisk.Play();
        UpdateAll();
    }

    private void HexCompleted(HexTransfer t)
    {
        hexResult = t; waiting = false;
        var sb = new StringBuilder();
        if (t.TryImage(out int start, out var data, out var problem))
        {
            int end = start + data.Length - 1;
            string range = $"{start:X4}h〜{end:X4}h、{data.Length} バイト";
            sb.AppendLine($"受け取ったもの: {range}");
            string check = "";
            if (Range() is { } r && (r.Start != start || r.End != end)) check = $"。△ 範囲の欄（{r.Start:X4}h〜{r.End:X4}h）と違います";
            resultLine = $"受け取りました（{range}）{check}。［保存...］で BIN と Intel HEX に";
            Log($"○ 機械語を受け取りました（{range}、チェックサムはすべて正しい）{check}");
            progress.Value = 1000; progressText.Text = "受け取りました";
            SystemSounds.Asterisk.Play();
            sb.AppendLine();
            sb.Append(HexDump(start, data));
        }
        else
        {
            resultLine = $"受け取れませんでした（{problem}）。本体でもう一度 W を打ってください";
            Log($"× 機械語を受け取れませんでした: {problem}");
            foreach (var e in t.Errors.Skip(1).Take(10)) Log("  " + e);
            progress.Value = 0; progressText.Text = "受け取れませんでした";
            sb.AppendLine("× " + problem);
            SystemSounds.Exclamation.Play();
            hexResult = null;
            waiting = true;   // ready for the next try
        }
        sb.AppendLine();
        sb.Append(t.Raw);
        content.Text = sb.ToString();
        UpdateAll();
    }

    private static string HexDump(int start, byte[] data)
    {
        var sb = new StringBuilder();
        for (int i = 0; i < data.Length; i += 16)
        {
            var row = data.AsSpan(i, Math.Min(16, data.Length - i));
            sb.Append($"{start + i:X4}: ").AppendJoin(' ', row.ToArray().Select(b => b.ToString("X2"))).Append("\r\n");
        }
        return sb.ToString();
    }

    // ---- sending ----
    private async Task SendAsync()
    {
        if (!Connected) { Notice("先に［接続］してください。"); return; }
        ReadFile(quiet: true);   // the file may have changed (the source edited and saved again)
        var s = Settings();
        var m = Model;
        byte[] data, tail;
        string what;
        if (Op == Operation.SendBasic && basic is { Lines: > 0 } b) { data = b.Bytes; tail = [s.EndOfFile]; what = $"BASIC {b.Lines} 行"; }
        else if (Op == Operation.SendSource && source is { Lines: > 0 } src) { data = src.Bytes; tail = [s.EndOfFile]; what = $"ソース {src.Lines} 行"; }
        else if (Op == Operation.SendMachineCode && image is { } img)
        {
            data = Encoding.Latin1.GetBytes(img.MonitorHex(s.LineEndString)); tail = m.MonitorReadTail(s);
            what = $"機械語 {img.Low:X4}h〜{img.High:X4}h（{img.Size} バイト）";
        }
        else { Notice(fileProblem ?? "送るファイルを選んでください。"); return; }
        if (link is null)   // --shot
        {
            sent = true; UpdateAll(); return;
        }
        sending = true; sent = false;
        cancel = new CancellationTokenSource();
        UpdateAll();
        var started = DateTime.Now;
        var report = new Progress<(int Done, int Total)>(p =>
        {
            progress.Value = p.Done * 1000 / Math.Max(1, p.Total);
            progressText.Text = $"送っています {p.Done} / {p.Total} 行（{DateTime.Now - started:m\\:ss}）";
        });
        try
        {
            await Sender.SendAsync(link, data, tail, s, report, cancel.Token);
            sent = true;
            progressText.Text = "送りました";
            Log($"○ {what}を送りました" + (tail.Length != 0 ? $"（最後に {tail[0]:X2}h）" : ""));
        }
        catch (OperationCanceledException) { Log("送るのを止めました。本体は BREAK で止めてください"); progressText.Text = "止めました"; }
        catch (Exception e) when (e is IOException or TimeoutException or InvalidOperationException or UnauthorizedAccessException or ObjectDisposedException or ArgumentException)
        {
            Log("× 送れませんでした: " + e.Message + (e is TimeoutException ? "（本体が受けていません。R や Load で待っているか、ケーブルとフロー制御を確かめてください）" : ""));
            progressText.Text = "送れませんでした";
            SystemSounds.Exclamation.Play();
        }
        finally { sending = false; cancel.Dispose(); cancel = null; UpdateAll(); }
    }

    // ---- saving ----
    private void Save()
    {
        if (Op == Operation.ReceiveBasic && textResult)
        {
            using var dialog = new SaveFileDialog { RestoreDirectory = true, Title = "受け取った BASIC の保存", FileName = "received.bas", Filter = "BASIC（UTF-8）(*.bas)|*.bas|届いたまま（本体の文字コード）(*.txt)|*.txt" };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            try
            {
                if (dialog.FilterIndex == 2) System.IO.File.WriteAllBytes(dialog.FileName, text.Data);
                else System.IO.File.WriteAllText(dialog.FileName, BasicText.FromMachine(text.Data, text.EndOfFile).Text, new UTF8Encoding(false));
                Log($"{dialog.FileName} に保存しました");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        }
        else if (Op == Operation.ReceiveMachineCode && hexResult is { } t && t.TryImage(out int start, out var data, out _))
        {
            int end = start + data.Length - 1;
            using var dialog = new SaveFileDialog { RestoreDirectory = true, Title = "受け取った機械語の保存（BIN と Intel HEX を並べて作ります）", FileName = $"W_{start:X4}-{end:X4}.bin", Filter = "BIN と Intel HEX (*.bin)|*.bin" };
            if (dialog.ShowDialog(this) != DialogResult.OK) return;
            string hexPath = Path.ChangeExtension(dialog.FileName, ".ihx");
            // The dialog asked about the .bin only: ask before replacing an Intel HEX that is already there (it may be the source that was sent).
            if (System.IO.File.Exists(hexPath) && MessageBox.Show(this, $"{Path.GetFileName(hexPath)} はもうあります。上書きしますか？", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            try
            {
                System.IO.File.WriteAllBytes(dialog.FileName, data);
                System.IO.File.WriteAllText(hexPath, IntelHex.Format(start, data), Encoding.ASCII);
                Log($"{dialog.FileName}（{start:X4}h〜{end:X4}h、{data.Length} バイト）と {Path.GetFileName(hexPath)} を保存しました");
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        }
    }

    // ---- for --shot ----
    /// <summary>True when drawn for --shot: no dialog is shown (it would wait for a click that never comes).</summary>
    private readonly bool shot;
    private void Notice(string message) { if (shot) Log("（ダイアログ）" + message); else MessageBox.Show(this, message, Text); }
    internal void TestModel(string name) => model.SelectedItem = PocketModel.Find(name) ?? throw new ArgumentException("no model " + name);
    internal void TestOperation(string name) => ops[name switch { "send-basic" => 0, "send-mc" => 1, "recv-basic" => 2, "recv-mc" => 3, "send-src" => 4, _ => throw new ArgumentException("no operation " + name) }].Checked = true;
    internal void TestFile(string path) { file.Text = path; ReadFile(); }
    internal void TestAddress(string text) { address.Text = text; ReadFile(); }
    internal void TestReading(int how) => reading.SelectedIndex = how;
    internal void TestRange(string text) { var parts = text.Split('-'); rangeStart.Text = parts[0]; rangeEnd.Text = parts.Length > 1 ? parts[1] : parts[0]; }
    internal void TestPort(string name) { port.Items.Clear(); port.Items.Add(name); port.SelectedIndex = 0; }
    internal void TestConnected() { testConnected = true; Log("（画面の確認用: 接続したことにしています）"); UpdateAll(); }
    internal void TestBaud(int b) => SetSettings(Settings() with { Baud = b });
    internal void TestDataBits(int b) => SetSettings(Settings() with { DataBits = b });
    internal void TestFlow(int f) => SetSettings(Settings() with { Flow = (FlowControl)f });
    internal void TestDefaults() => SetSettings(Model.Defaults with { Flow = Settings().Flow });
    internal Task TestSend() => SendAsync();
    internal void TestReceive() => StartReceiving();
    internal void TestFeed(byte[] data) => Received(data);
    internal string TestLog() => log.Text;

    // ---- display ----
    private void Log(string line) => log.AppendText($"{DateTime.Now:HH:mm:ss} {line}\r\n");

    private Phase CurrentPhase()
    {
        if (!Connected) return Phase.NotConnected;
        switch (Op)
        {
            case Operation.SendBasic:
            case Operation.SendMachineCode:
            case Operation.SendSource:
                if (sending) return Phase.Sending;
                if (Op switch { Operation.SendBasic => basic is not { Lines: > 0 }, Operation.SendSource => source is not { Lines: > 0 }, _ => image is null }) return Phase.NoFile;
                return sent ? Phase.Sent : Phase.Ready;
            default:
                if (Op == Operation.ReceiveBasic ? textResult : hexResult is not null) return Phase.Received;
                return waiting ? Phase.Waiting : Phase.Ready;
        }
    }

    private void UpdateAll()
    {
        if (model.SelectedItem is null || baud.SelectedIndex < 0) return;
        bool open = Connected;
        var op = Op;
        bool isSend = op is Operation.SendBasic or Operation.SendMachineCode or Operation.SendSource;
        connect.Text = open ? "切断" : "接続";
        connect.Enabled = !sending;
        port.Enabled = baud.Enabled = dataBits.Enabled = stopBits.Enabled = parity.Enabled = lineEnd.Enabled = defaults.Enabled = !open;
        flow.Enabled = !open && Model.HasFlowSetting;
        foreach (var r in ops) r.Enabled = !sending;
        model.Enabled = !sending && !open; // the model sets the speed and flow control, which an open port does not take on
        send.Visible = isSend; receive.Visible = !isSend; save.Visible = clear.Visible = !isSend;
        send.Text = sending ? "止める" : "送る";
        send.Enabled = open && (sending || CurrentPhase() is Phase.Ready or Phase.Sent);
        receive.Enabled = open;
        receive.Text = waiting ? "受け取り直す" : "受け取る";
        save.Enabled = op == Operation.ReceiveBasic ? textResult : hexResult is not null;
        clear.Enabled = save.Enabled || waiting;

        var s = Settings();
        var m = Model;
        var phase = CurrentPhase();
        string line = Guide.Next(m, op, s, phase, image, Range(), resultLine, source);
        if (isSend && phase == Phase.NoFile && fileProblem is not null) line = "ファイルを読めません: " + fileProblem;
        var notes = Guide.SettingNotes(m, s, op);
        next.Text = line + (notes.Count != 0 ? "\n△ " + notes[0] : "");
        next.ForeColor = notes.Count != 0 && !m.Bauds.Contains(s.Baud) ? Color.Firebrick : SystemColors.ControlText;
        guide.Text = Guide.Steps(m, op, s, op == Operation.SendMachineCode ? image : null, Range(), op == Operation.SendSource ? source : null);
        guide.Select(0, 0);
    }
}
