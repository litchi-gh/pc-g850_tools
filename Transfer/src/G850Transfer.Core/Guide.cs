namespace G850Transfer;

/// <summary>What the window does. SendSource came last so that the number kept in the settings stays the same.</summary>
public enum Operation { SendBasic, SendMachineCode, ReceiveBasic, ReceiveMachineCode, SendSource }

/// <summary>Where the work stands, for the yellow line at the top.</summary>
public enum Phase { NotConnected, NoFile, Ready, Sending, Sent, Waiting, Received }

/// <summary>
/// What to do on the pocket computer, for the model, the operation and the settings. The keys and screens were seen on
/// the ROMs in the PC-G850 emulator (TEXT's Sio Save, Load and Format, Basic's B and T, the monitor's USER, R, W and G).
/// </summary>
public static class Guide
{
    /// <summary>The Format line: how to set the machine as the PC is set.</summary>
    public static string Format(PocketModel m, SioSettings s) =>
        $"{m.TextKey} → S（Sio）→ F（Format）で baud rate {s.Baud}、data bit {s.DataBits}、stop bit {s.StopBits}、parity {s.ParityName}、" +
        $"end of line {s.LineEndName}、end of file {s.EndOfFile:X2}{(m.HasFlowSetting ? $"、flow {s.FlowName}" : "")} にする（↑↓ で項目、←→ で値。値を変えたら、そのつど、その項目で ↵ を押して記録する）";

    /// <summary>Things about the settings that will not work, or need care, on this model.</summary>
    public static List<string> SettingNotes(PocketModel m, SioSettings s, Operation op)
    {
        var notes = new List<string>();
        if (!m.Bauds.Contains(s.Baud)) notes.Add($"{m.ShortName} の Format は {m.Bauds[^1]} bps までです。速さを下げてください");
        if (!m.HasFlowSetting && s.Flow != FlowControl.RtsCts)
            notes.Add($"{m.ShortName} の Format には flow の項目がありません。本体は送る前にいつも CTS を待つので、PC のフロー制御は RS/CS（RTS/CTS）にします");
        if (m.HasFlowSetting && s.Flow == FlowControl.None)
            notes.Add("本体は flow が none でも、送る前に CTS を待ちます（ROM）。ケーブルが RTS/CTS をつないでいないと本体から送れません");
        if (s.DataBits == 7 && op is Operation.SendBasic or Operation.ReceiveBasic or Operation.SendSource)
            notes.Add("data bit が 7 だと、半角カナ（A1h〜DFh）が正しく届きません。カナがあるなら 8 にします");
        return notes;
    }

    /// <summary>All the steps, for the box on the left.</summary>
    public static string Steps(PocketModel m, Operation op, SioSettings s, MachineImage? image, (int Start, int End)? range, SourceText.Result? source = null)
    {
        var lines = new List<string>
        {
            "■ 準備",
            "1. 11 ピンと PC を USB シリアルのケーブルでつなぎ、上で COM ポートと設定を選んで［接続］",
            $"2. 本体: {Format(m, s)}（同じなら要りません）",
        };
        if (m.Family == PocketFamily.Other)
            lines.AddRange([
                "   ・機種で違う所: PC-E220 の TEXT は SHIFT ＋ CAL（CAL の上の TEXT）。ほかは TEXT キー",
                "   ・PC-E200 はメモリを消した直後が data bit 7・end of line CR です。Format で data bit 8・end of line CR LF にします",
                "   ・Format に flow の項目はありません。速さは 4800 まで",
            ]);
        switch (op)
        {
            case Operation.SendBasic:
                lines.AddRange([
                    "",
                    "■ BASIC を送る（本体は TEXT の Sio で受けて、BASIC に変える）",
                    "3. 上の「ファイル」で .bas を選ぶ（UTF-8 か Shift JIS。行番号のない行と本体にない文字は省きます）",
                    $"4. 本体: {m.TextKey} → S（Sio）→ L（Load）。--- RECEIVING --- が出て待ちます",
                    $"5. PC: ［送る］。最後にファイルの終わりのコード（{s.EndOfFile:X2}h）を送ると、本体は Sio のメニューに戻ります",
                    "6. 本体: BREAK → B（Basic）→ B（Basic←text）で BASIC のプログラムにする",
                    $"7. 本体: {m.BasicKey} キーで BASIC に戻り、RUN ↵",
                    "",
                    "・BASIC の LOAD \"COM:\" は使えません（ERROR 95）。TEXT の Sio を通します",
                ]);
                break;
            case Operation.SendMachineCode:
                {
                    string user = image?.UserCommand ?? "USER（終わりの番地）";
                    string area = image is null ? "" : $"（0100h〜{image.UserEnd:X4}h を機械語の領域にする。送るのは {image.Low:X4}h〜{image.High:X4}h の {image.Size} バイト）";
                    lines.AddRange([
                        "",
                        "■ 機械語の領域を取る",
                        $"3. 本体: {m.BasicKey} キーで BASIC の RUN モードにし、MON ↵（* が出る）",
                        $"4. 本体: {user} ↵{area}",
                        image is null ? "   FREE:0100-… と出れば取れています" : $"   FREE:0100-{image.UserEnd:X4} と出れば取れています",
                        "",
                        "■ 送る（モニタの R）",
                        "5. 本体: R ↵（本体が待ちます）",
                        m.MonitorReadTakesEndOfFile
                            ? $"6. PC: ［送る］。Intel HEX を 1 行ずつ送り、最後にファイルの終わりのコード（{s.EndOfFile:X2}h）を送ります（R はこれで終わります。種類 05 の行は送りません）"
                            : "6. PC: ［送る］。Intel HEX を 1 行ずつ送ります（R は終わりの行 :00000001FF で終わります。種類 05 の行は送りません）",
                        image is null ? "7. 本体に INFO:…… と出れば入っています" : $"7. 本体に {image.InfoText} と出れば入っています",
                        "",
                        "■ 動かす",
                        image is null ? "8. モニタで G（番地）↵、または BASIC で CALL &H（番地）↵"
                            : $"8. モニタで {image.RunCommand} ↵（RET で * に戻ります）、または {m.BasicKey} キーで BASIC に戻って {image.CallCommand} ↵",
                        image is null ? "" : image.Start is null
                            ? $"   実行の番地: END に番地がないので、いちばん前の {image.Low:X4}h としています"
                            : $"   実行の番地: {image.Run:X4}h（END の番地、または Intel HEX の開始番地の行）",
                        "・止めるときは、* が出るまで BREAK を押し続けます",
                    ]);
                    if (image is not null) foreach (var w in image.Warnings()) lines.Add("△ " + w);
                }
                break;
            case Operation.SendSource:
                {
                    // The keys of the machine's assembler and C were tried on the PC-G850 series' ROMs (2ndF BASIC brings
                    // Assembler/Casl/Pic, 2ndF TEXT the C menu); on the others only the print over the keys is told.
                    bool g850 = m.Family == PocketFamily.G850;
                    string lineNumber = source is null ? "yes（行番号つきのファイル）か no（行番号のないファイル）"
                        : source.Numbered ? "yes（このファイルは行番号つき）" : "no（このファイルは行番号なし。本体が 10、20 … と付けます）";
                    lines.AddRange([
                        "",
                        "■ ソースを送る（本体のアセンブラ・C のソースを TEXT の Sio で受ける）",
                        "3. 上の「ファイル」で .asm・.c・.txt を選ぶ（UTF-8 か Shift JIS。行はそのまま送り、空の行と本体にない文字は省きます）",
                        $"4. 本体: {m.TextKey} → S（Sio）→ F（Format）で line number を {lineNumber} にする（↑↓ で項目、←→ で値。値を変えたら、そのつど、その項目で ↵ を押して記録する）",
                        $"5. 本体: BREAK → L（Load）。--- RECEIVING --- が出て待ちます。TEXT に前の文があっても、受けたもので置き換わります",
                        $"6. PC: ［送る］。最後にファイルの終わりのコード（{s.EndOfFile:X2}h）を送ると、本体は Sio のメニューに戻ります",
                        "",
                        source?.IsC == true ? "■ C で動かす" : "■ アセンブルして動かす",
                    ]);
                    if (source?.IsC == true)
                        lines.AddRange(g850
                            ? ["7. 本体: BREAK を 2 回で TEXT を出て、" + m.BasicKey + " キーで BASIC に戻る", "8. 本体: 2ndF → TEXT で C のメニュー。G（Go）でコンパイルして動かします（*EXIT (行番号) で終わり）"]
                            : ["7. 本体: BASIC に戻り、C のメニュー（キーの上に C と印字された所）から Go でコンパイルして動かします（この機種のキーは試していません）"]);
                    else
                        lines.AddRange(g850
                            ? [$"7. 本体: BREAK を 2 回で TEXT を出て、{m.BasicKey} キーで RUN モード。先に MON ↵ USER（終わりの番地）↵ で機械語の領域を取り、{m.BasicKey} キーで戻る",
                               "8. 本体: 2ndF → BASIC → A（Assembler）→ A（Asm）でアセンブル。complete ! が出れば組めています",
                               "9. 本体: CLS でモニタへ。G100 ↵ のように打って動かします"]
                            : ["7. 本体: 先にモニタの USER で機械語の領域を取り、アセンブラ（キーの上に ASMBL と印字された所）でアセンブルします（この機種のキーは試していません）"]);
                    lines.Add("・BASIC のプログラムは「BASIC を送る」で送ります（行番号のない行を省きます）");
                }
                break;
            case Operation.ReceiveBasic:
                lines.AddRange([
                    "",
                    "■ BASIC を受け取る（本体は BASIC を TEXT にして、Sio で送る）",
                    "3. PC: ［受け取る］を押して待つ",
                    $"4. 本体: {m.TextKey} → B（Basic）→ T（Text←basic）。TEXT に前の文章があると TEXT DELETE OK? と聞くので Y",
                    "5. 本体: S（Sio）→ S（Save）。--- SENDING --- が出て送ります",
                    $"6. PC: ファイルの終わりのコード（{s.EndOfFile:X2}h）が届くと受け終わります。［保存...］で .bas（UTF-8）か、届いたままの .txt に",
                    "",
                    "・T で作った文は、空白の入り方が打ち込んだときと違うことがあります（10 A=1 は 10A=1、ASC(A$) は ASC (A$) になります）",
                    "・BASIC の SAVE \"COM:\" は使えません（ERROR 95）。TEXT の Sio を通します",
                ]);
                break;
            case Operation.ReceiveMachineCode:
                {
                    string w = range is { } r ? $"W{r.Start:X},{r.End:X}" : "W（先頭）,（終わり）";
                    lines.AddRange([
                        "",
                        "■ 機械語を受け取る（モニタの W）",
                        "3. PC: 上の「範囲」に先頭と終わりの番地を入れて、［受け取る］を押して待つ",
                        $"4. 本体: {m.BasicKey} キーで BASIC の RUN モードにし、MON ↵",
                        $"5. 本体: {w} ↵。Intel HEX が届きます",
                        "6. PC: 1 行ごとのチェックサムと番地を確かめます。［保存...］で BIN と Intel HEX を保存（ファイル名に番地の範囲が入ります）",
                    ]);
                }
                break;
        }
        var notes = SettingNotes(m, s, op);
        if (notes.Count != 0) { lines.Add(""); lines.Add("■ 設定の注意"); lines.AddRange(notes.Select(n => "△ " + n)); }
        lines.AddRange([
            "",
            "■ うまくいかないとき",
            "・本体と PC の速さ、data bit、stop bit、parity、行の終わりを同じにする",
            "・本体は送る前に CTS（PC の RTS）を待ちます。ケーブルが RTS/CTS をつないでいるか確かめる",
        ]);
        return string.Join("\r\n", lines.Where(l => l is not null));
    }

    /// <summary>The yellow line: the next thing to do.</summary>
    public static string Next(PocketModel m, Operation op, SioSettings s, Phase phase, MachineImage? image, (int Start, int End)? range, string? result = null, SourceText.Result? source = null)
    {
        if (phase == Phase.NotConnected)
            return $"COM ポートを選んで［接続］を押してください。本体は {m.TextKey} → S → F で同じ設定にします（左の手順）"
                + (m.Family == PocketFamily.Other ? "\nPC-E200 は最初が 7 ビット・CR なので、Format で 8 ビット・CR LF にします" : "");
        switch (op)
        {
            case Operation.SendBasic:
                return phase switch
                {
                    Phase.NoFile => "送る .bas を「ファイル」で選んでください",
                    Phase.Sending => "送っています。本体はそのまま待ってください",
                    Phase.Sent => $"送りました。本体で  BREAK → B → B（Basic←text）→ {m.BasicKey} → RUN ↵",
                    _ => $"本体で  {m.TextKey} → S → L（Load）と打ち、--- RECEIVING --- が出たら［送る］",
                };
            case Operation.SendMachineCode:
                if (image is null || phase == Phase.NoFile) return "送る機械語（.asm、.hex、.bin）を「ファイル」で選んでください";
                return phase switch
                {
                    Phase.Sending => "送っています。本体はそのまま待ってください",
                    Phase.Sent => $"本体に {image.InfoText} と出れば入っています。動かすには  {image.RunCommand} ↵（BASIC では {image.CallCommand}）",
                    _ => $"本体で  MON ↵  {image.UserCommand} ↵  R ↵  と打ってから［送る］（0100h〜{image.UserEnd:X4}h を機械語の領域にします）\n入ったら  {image.RunCommand} ↵ で動きます（BASIC では {image.CallCommand}）",
                };
            case Operation.SendSource:
                {
                    string yesNo = source is null ? "yes / no" : source.Numbered ? "yes" : "no";
                    string after = source?.IsC == true
                        ? (m.Family == PocketFamily.G850 ? "BREAK → BREAK → BASIC → 2ndF → TEXT → G で動かします" : "C のメニューの Go で動かします")
                        : (m.Family == PocketFamily.G850 ? "BREAK → BREAK → BASIC（USER で領域を取ってから）→ 2ndF → BASIC → A → A でアセンブル" : "アセンブラ（ASMBL）でアセンブルします");
                    return phase switch
                    {
                        Phase.NoFile => "送るソース（.asm、.c、.txt）を「ファイル」で選んでください",
                        Phase.Sending => "送っています。本体はそのまま待ってください",
                        Phase.Sent => $"送りました。本体で  {after}",
                        _ => $"本体で  {m.TextKey} → S → F で line number = {yesNo}、BREAK → L（Load）と打ち、--- RECEIVING --- が出たら［送る］",
                    };
                }
            case Operation.ReceiveBasic:
                return phase switch
                {
                    Phase.Waiting => $"待っています。本体で  {m.TextKey} → B → T（Text←basic）→ S → S（Save）",
                    Phase.Received => result ?? "受け取りました。［保存...］を押してください",
                    _ => "［受け取る］を押してから、本体で TEXT の Sio の Save をします",
                };
            default:
                {
                    string w = range is { } r ? $"W{r.Start:X},{r.End:X}" : "W（先頭）,（終わり）";
                    return phase switch
                    {
                        Phase.Waiting => $"待っています。本体のモニタで  {w} ↵（MON ↵ でモニタに入ります）",
                        Phase.Received => result ?? "受け取りました。［保存...］を押してください",
                        _ => $"範囲を入れて［受け取る］を押してから、本体のモニタで  {w} ↵",
                    };
                }
        }
    }
}
