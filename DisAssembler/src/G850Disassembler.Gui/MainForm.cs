using System.Text;

namespace G850Disassembler.Gui;

internal sealed class MainForm : Form
{
    private readonly TextBox input = new() { Dock = DockStyle.Fill };
    private readonly TextBox output = new() { Dock = DockStyle.Fill };
    private readonly ComboBox format = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
    private readonly TextBox origin = new() { Text = "0100", Dock = DockStyle.Fill };
    private readonly ComboBox page = new() { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill, Enabled = false };
    private readonly CheckBox labels = new() { Text = "分岐先ラベルを生成", Checked = true, AutoSize = true };
    private readonly CheckBox addresses = new() { Text = "アドレスをコメント表示", Checked = true, AutoSize = true };
    private readonly CheckBox bytes = new() { Text = "機械語をコメント表示", Checked = true, AutoSize = true };
    private readonly Button execute = new() { Text = "逆アセンブル", AutoSize = true, Padding = new(12, 4, 12, 4) };
    private readonly TextBox preview = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, WordWrap = false, Font = new Font("Consolas", 10) };
    private readonly ToolStripStatusLabel status = new() { Text = "入力ファイルと形式を選択してください" };

    public MainForm()
    {
        Text = "PC-G850 逆アセンブラ"; Width = 940; Height = 700; MinimumSize = new(720, 520);
        AllowDrop = true;
        format.Items.AddRange(["Z80 の機械語（BIN、RAW）", "Intel HEX", "PC-G850 の ROM"]); format.SelectedIndex = 0;

        var table = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 3, Padding = new Padding(10) };
        table.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize)); table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100)); table.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddRow(table, 0, "入力ファイル", input, Button("参照...", BrowseInput));
        AddRow(table, 1, "入力形式", format, new Panel { Width = 1 });
        AddRow(table, 2, "開始アドレス", origin, new Label { Text = "16進数（例 0100）。BIN のとき必要", AutoSize = true, Anchor = AnchorStyles.Left });
        AddRow(table, 3, "ROM の頁", page, new Label { Text = "頁 0 は 8000h、ほかは C000h", AutoSize = true, Anchor = AnchorStyles.Left });
        AddRow(table, 4, "出力ASM", output, Button("参照...", BrowseOutput));

        var options = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(10, 0, 10, 8) };
        options.Controls.AddRange([labels, addresses, bytes, execute]);
        var statusStrip = new StatusStrip(); statusStrip.Items.Add(status);
        Controls.Add(preview); Controls.Add(options); Controls.Add(table); Controls.Add(statusStrip);

        format.SelectedIndexChanged += (_, _) => FormatChanged();
        page.SelectedIndexChanged += (_, _) => SuggestOutput();
        execute.Click += async (_, _) => await ExecuteAsync();
        DragEnter += (_, e) => { if (e.Data?.GetDataPresent(DataFormats.FileDrop) == true) e.Effect = DragDropEffects.Copy; };
        DragDrop += (_, e) => { if (e.Data?.GetData(DataFormats.FileDrop) is string[] files && files.Length != 0) SetInput(files[0]); };
    }

    private InputFormat SelectedFormat => format.SelectedIndex switch { 1 => InputFormat.IntelHex, 2 => InputFormat.Rom, _ => InputFormat.Raw };
    /// <summary>The page chosen, or null for all pages.</summary>
    private int? SelectedPage => page.SelectedIndex <= 0 ? null : page.SelectedIndex - 1;

    private static void AddRow(TableLayoutPanel table, int row, string title, Control field, Control action)
    {
        table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        table.Controls.Add(new Label { Text = title, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(3, 7, 8, 3) }, 0, row);
        table.Controls.Add(field, 1, row); table.Controls.Add(action, 2, row);
    }
    private static Button Button(string text, EventHandler click) { var b = new Button { Text = text, AutoSize = true }; b.Click += click; return b; }
    private void BrowseInput(object? sender, EventArgs e)
    {
        using var dialog = new OpenFileDialog { Title = "BIN、Intel HEX または ROM ファイルを選択", Filter = "すべてのファイル (*.*)|*.*|機械語 (*.bin)|*.bin|Intel HEX (*.hex)|*.hex|ROM (*.rom)|*.rom" };
        if (dialog.ShowDialog(this) == DialogResult.OK) SetInput(dialog.FileName);
    }
    private void SetInput(string path)
    {
        input.Text = path; preview.Clear();
        var guess = InputImage.Guess(path);
        // A ROM saved as .bin is told by its size: whole 16 KiB pages and more than 64 KiB.
        try { if (guess == InputFormat.Raw && new FileInfo(path).Length > 0x10000) { InputImage.RomLayout(new FileInfo(path).Length); guess = InputFormat.Rom; } }
        catch (Exception e) when (e is DisassemblyException or IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { }
        format.SelectedIndex = guess switch { InputFormat.IntelHex => 1, InputFormat.Rom => 2, _ => 0 };
        FormatChanged();
    }
    private void FormatChanged()
    {
        bool rom = SelectedFormat == InputFormat.Rom;
        origin.Enabled = SelectedFormat == InputFormat.Raw;
        page.Enabled = rom; page.Items.Clear();
        if (rom)
        {
            page.Items.Add("すべての頁（頁ごとに 1 ファイル）");
            try
            {
                int pages = InputImage.RomLayout(new FileInfo(input.Text).Length).Pages;
                for (int i = 0; i < pages; i++) page.Items.Add($"頁 {i}（{InputImage.RomPageAddress(i):X4}h）");
            }
            // A file that is not a ROM is told about when it is run.
            catch (Exception e) when (e is DisassemblyException or IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { }
            page.SelectedIndex = 0;
        }
        SuggestOutput();
    }
    private void SuggestOutput()
    {
        if (input.TextLength == 0) return;
        output.Text = SelectedFormat != InputFormat.Rom ? Path.ChangeExtension(input.Text, ".asm")
            : SelectedPage is int n ? Path.ChangeExtension(input.Text, null) + $"_p{n:D2}.asm" : Path.ChangeExtension(input.Text, ".asm");
    }
    private void BrowseOutput(object? sender, EventArgs e)
    {
        using var dialog = new SaveFileDialog { Title = "アセンブリソースの保存先（すべての頁のときは、名前の後ろに _p00 などが付きます）", Filter = "Assembly source (*.asm)|*.asm|すべてのファイル (*.*)|*.*", FileName = Path.GetFileName(output.Text) };
        if (input.TextLength != 0) dialog.InitialDirectory = Path.GetDirectoryName(input.Text);
        if (dialog.ShowDialog(this) == DialogResult.OK) output.Text = dialog.FileName;
    }
    private int RawOrigin()
    {
        // The same spellings as --org of the command line.
        int value = -1;
        try { value = G850Assembler.Assembler.ParseAddress(origin.Text); } catch (G850Assembler.AssemblyException) { }
        if (value is < 0 or > 0xffff) throw new DisassemblyException("開始アドレスは 0000～FFFF の 16 進数で指定してください");
        return value;
    }
    private async Task ExecuteAsync()
    {
        execute.Enabled = false; UseWaitCursor = true; status.Text = "逆アセンブル中...";
        try
        {
            string inPath = Path.GetFullPath(input.Text), outPath = Path.GetFullPath(output.Text);
            InputFormat selected = SelectedFormat;
            int? address = selected == InputFormat.Raw ? RawOrigin() : null;
            // One file, or for all the pages of a ROM, NAME_p00.asm, NAME_p01.asm ...
            var jobs = new List<(string Path, int? Page)>();
            if (selected == InputFormat.Rom && SelectedPage == null)
            {
                int pages = InputImage.RomLayout(new FileInfo(inPath).Length).Pages;
                for (int i = 0; i < pages; i++) jobs.Add((Path.ChangeExtension(outPath, null) + $"_p{i:D2}.asm", i));
            }
            else jobs.Add((outPath, SelectedPage));
            if (jobs.Any(j => string.Equals(j.Path, inPath, StringComparison.OrdinalIgnoreCase))) throw new DisassemblyException("出力先は入力ファイルと別の名前にしてください");
            var foreign = jobs.Where(j => !Disassembler.MayReplace(j.Path)).Select(j => j.Path).ToArray();
            if (foreign.Length != 0 && MessageBox.Show(this, $"{string.Join("\n", foreign.Take(5))}{(foreign.Length > 5 ? "\n..." : "")}\n\n逆アセンブラが作ったものではないファイルがあります。置き換えますか？", "出力先の確認", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) { status.Text = "中止しました"; return; }
            var settings = new DisassemblerOptions { GenerateLabels = labels.Checked, ShowAddresses = addresses.Checked, ShowBytes = bytes.Checked };
            string? first = null; int totalBytes = 0, instructions = 0, data = 0;
            foreach (var job in jobs)
            {
                status.Text = jobs.Count == 1 ? "逆アセンブル中..." : $"逆アセンブル中... 頁 {job.Page}";
                var result = await Task.Run(() => new Disassembler().DisassembleFile(inPath, selected, address, job.Page, settings));
                Directory.CreateDirectory(Path.GetDirectoryName(job.Path)!);
                string temp = job.Path + "." + Guid.NewGuid().ToString("N") + ".tmp";
                try { await File.WriteAllTextAsync(temp, result.Source, new UTF8Encoding(false)); File.Move(temp, job.Path, true); }
                finally { if (File.Exists(temp)) File.Delete(temp); }
                first ??= result.Source; totalBytes += result.Image.Length; instructions += result.InstructionCount; data += result.DataByteCount;
            }
            preview.Text = first;
            status.Text = jobs.Count == 1
                ? $"完了: {totalBytes}バイト / {instructions}命令 / DB {data}バイト  →  {jobs[0].Path}"
                : $"完了: {jobs.Count}ファイル / {totalBytes}バイト / {instructions}命令 / DB {data}バイト（表示は頁 0）  →  {Path.GetDirectoryName(outPath)}";
        }
        catch (Exception ex) when (ex is DisassemblyException or IOException or UnauthorizedAccessException or ArgumentException)
        { status.Text = "エラー"; MessageBox.Show(this, ex.Message, "逆アセンブルできません", MessageBoxButtons.OK, MessageBoxIcon.Error); }
        finally { UseWaitCursor = false; execute.Enabled = true; }
    }
}
