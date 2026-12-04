; g850_sdas.inc: ROM の呼び出し口、ルーチン、ワークエリアの番地に名前を付けたものです（SDCC の sdasz80 の書式。名前 = 値 だけ）
; syntax: sdas
;
; 拡張の inc/g850.inc（g850asm の書式）から scripts/sdas-includes.js で作ったものです。直すときは
; g850.inc を直して、node scripts/sdas-includes.js で作り直します。名前と値と説明は g850.inc と同じです。
;
;           .include "g850_sdas.inc"
;
; sdasz80 は名前の大文字と小文字を区別します。名前は大文字で書きます。docs/tools/34_SDAS.md も見てください。

;=====================================================================
; 1. ROM の呼び出し口（頁 0 の BC00h〜BFFFh）
;
; 機械語からは、この部の番地を CALL するのが安全です。表の中身は本当の処理へ
; 飛ぶ命令なので、処理そのものの番地を直接呼ぶより ROM の版の違いに強いと
; 考えられます。6 バイトの形のものは、頁を切り替えて呼び、元の頁に戻します
; （頁は 7900h の値を控えて戻すので、自分で頁を変えたときは 7900h もそろえる）。
; コメントの「→」の後は行き先（頁 n の…は、頁 n を選んで呼ぶ処理）です。
;=====================================================================

RFLOAD       =   0xBC01 ; → 頁 4 の F7D1h。Rfile の Load。790Eh 番目のデータファイルを TEXT に読み込む（TEXT は消える）
RFINIT       =   0xBC07 ; → 頁 4 の F1C4h。Rfile の Init。BC = 大きさでデータファイルを作る、作り直す
RFSAVE       =   0xBC0D ; → 頁 4 の F6ECh。Rfile の Save。TEXT の全部の行をデータファイルに書く
ROPEN        =   0xBC13 ; → 頁 4 の F2ECh。データファイルを開く。B = 番号（2、3）、C = モード、HL = 名前 11 バイト
                        ;   入 B = 番号（2 か 3）、C = モード（1 = INPUT、2 = OUTPUT、3 = APPEND）、HL = 名前 11 バイト
                        ;   出 キャリー = 0、A = モード
RGETC        =   0xBC19 ; → 頁 4 の F42Ch。データファイルから 1 バイト読む。B = 番号 → A
                        ;   入 B = 番号
                        ;   出 キャリー = 0、A = バイト（0 なら Z = 1）。終わり（1Ah）では A = 1Ah で進まない
RPUTC        =   0xBC1F ; → 頁 4 の F54Fh。データファイルへ 1 バイト書く。A = バイト、B = 番号
                        ;   入 A = バイト、B = 番号
                        ;   出 キャリー = 0
RCLOSE       =   0xBC25 ; → 頁 4 の F5DFh。データファイルを閉じる。B = 番号
                        ;   入 B = 番号
                        ;   出 キャリー = 0（開いていなくても）
REOF         =   0xBC2B ; → 頁 4 の F696h。ファイルの終わりか（EOF 関数）。A = FFh で終わり
                        ;   入 B = 番号（INPUT で開いたもの）
                        ;   出 A = FFh で終わり、00h で続きあり
RLOF         =   0xBC31 ; → 頁 4 の F917h。残りのバイト数（LOF 関数）→ HL
                        ;   入 B = 番号
                        ;   出 HL = バイト数
INTENTRY     =   0xBC37 ; → B9B9h。割り込みの入口（0038h から来る）
GETCOORD     =   0xBC3A ; → 頁 2 の F627h。(式,式) を読んで HL = x、DE = y にする
                        ;   入 IX
                        ;   出 HL = x、DE = y（−32768〜32767）、A = 次の文字。誤りは 10h、33h
LCDRDPT      =   0xBC40 ; → 頁 14 の CA08h。点 (HL, DE) を含む液晶のバイトを読む。A = ビット、C = バイト
                        ;   入 HL = x（0〜143）、DE = y（0〜47）
                        ;   出 キャリー = 0、A = その点のビット（1 << (y AND 7)）、C = 液晶のそのバイト。範囲の外ならキャリー = 1、A = 0
LCDWRPT      =   0xBC46 ; → 頁 14 の CA38h。点 (HL, DE) を含む液晶のバイトに B を書く
                        ;   入 HL = x、DE = y、B = 書くバイト
                        ;   出 無し。範囲の外なら何もしない（キャリーでは知らせない）
LCDOFF       =   0xBC4C ; → 87C1h。液晶の表示を消す
EDROWCOL     =   0xBC4F ; → B860h。入力の行の中の位置 A を、画面の行と桁（B、C）に直す
CURSET       =   0xBC52 ; → B8E6h。入力の行のカーソルの位置を 7920h に決め、カーソルを描く
EDVIEW       =   0xBC55 ; → B7BFh。入力の行のカーソルが画面に入るように表示の範囲を決める
EDFIXROW     =   0xBC58 ; → B93Ah。入力の行の行ごとの区切りの表を直す
CURRESTORE   =   0xBC5B ; → B99Ah。カーソルの所に元の文字（または空白）を書き戻す
INSLN2       =   0xBC5E ; → 868Bh。INSLN（BE65h）と同じ行き先
LISTNEXT     =   0xBC61 ; → 頁 1 の D7FDh。7F3Ah の行より後の行を、D+1 行目から画面に出す
                        ;   入 D
LINEOFPTR    =   0xBC67 ; → 頁 2 の F30Fh。7F3Ah の番地を含む行の先頭を返す（HL = IX = 7F3Ch）
                        ;   入 7F3Ah
                        ;   出 HL = IX = 7F3Ch = 行の先頭
BATCHK       =   0xBC6D ; → 8E9Eh。電池を調べ、弱ければインジケータを点ける
BATTEST      =   0xBC70 ; → 8ED1h。電池を調べる。弱ければ キャリー = 1
                        ;   入 A = 待つ長さ（ROM は 0Fh を使う）
                        ;   出 電池が弱ければ キャリー = 1、十分なら キャリー = 0。A = 3
CHECKMENU    =   0xBC73 ; → 頁 6 の C002h。検査メニュー
LCDOFFPW     =   0xBC79 ; → 8E4Fh。液晶を消し、頁 14 の後始末をして電源を切る
INDDRAWT     =   0xBC7C ; → 8553h。HL の 4 バイトの表からインジケータを描く
CASLMODE     =   0xBC7F ; → 9614h。CASL を始める（頁 3 の D610h）
CFARCALL     =   0xBC85 ; → B1B9h。頁をまたぐ呼び出し（3 バイト形。C 言語の頁が使う）
TICKWAIT     =   0xBC8B ; → 頁 3 の C509h。キーを離すのを待ち、タイマの合図を B 回待つ。キーで中止
                        ;   入 B = 待つ回数（0 なら 256 回）
                        ;   出 どちらでも キャリー = 1。待ち終えたときは B = 0、途中でキーを押したときは B ≠ 0、A = キーコード
MINIPUT      =   0xBC91 ; → 頁 2 の FB8Ch。11 ピンの 3 本（BUSY、DOUT、XOUT）に A の下位 3 ビットを出す
MINIGET      =   0xBC97 ; → 頁 2 の FB63h。11 ピンの 3 本（XIN、DIN、ACK）を読んで A の下位 3 ビットに返す
CMODE        =   0xBC9D ; → 9608h。C 言語を始める（頁 8 の C000h）
BASENRUN     =   0xBCA3 ; → CALL A218h。内蔵の n 進計算の BASIC プログラムを読み込んで動かす（戻らない）
P7START      =   0xBCA9 ; → CALL 9602h。頁 7 の C000h へ（検査の繰り返しと見られる。呼ぶ所は無い）
ASMMENU      =   0xBCAC ; → CALL 9AC0h。アセンブラのメニュー（頁 5 の FF00h）。戻らない
BASENMODE    =   0xBCAF ; → CALL A210h。n 進計算へ（BCA3h の条件つきの入口）。戻らない
LPRTBYTE     =   0xBCB2 ; → 頁 2 の F98Dh。LPRT: のプリンタへ 1 バイト送る
EDITKEY4     =   0xBCB8 ; → 95F0h。頁 1 を選んで EDITKEY（B626h）を呼び、頁 4 に戻す
EDITLN4      =   0xBCBB ; → 95FAh。頁 1 を選んで 9D59h（行を編集し直す）を呼び、頁 4 に戻す
STAT         =   0xBCBE ; → 頁 4 の E82Fh。STAT モード
MENUKEY      =   0xBCC4 ; → 頁 3 の C468h。メニューのキー入力。モードのキーや OFF はここで片付ける
MENUKEY2     =   0xBCCA ; → 頁 3 の C44Eh。MENUKEY と同じで、カナとキーワードのキーも扱う
MONBP        =   0xBCD0 ; → 頁 4 の D29Ch。モニタのブレークポイントの処理（A で選ぶ）
HALTOFF      =   0xBCD6 ; → 8E55h。ポートを止めて HALT で止まる（電源を切る）
CONSTCALC    =   0xBCD9 ; → A67Fh。RUN モードの計算の答えに定数計算を当てる（推定）
KEYRPTINI    =   0xBCDC ; → 9D8Dh。オートリピートの数えを始めに戻し、7965h の bit 1 を立てる
SIORXT       =   0xBCDF ; → 927Dh。11 ピンから 1 バイト受ける（待ち時間つき）
                        ;   出 時間切れで キャリー = 1、A = FFh
SIORXON      =   0xBCE2 ; → 910Ch。11 ピンから 1 バイト受ける（ポート 18h を設定してから）
                        ;   出 同上
SIORX        =   0xBCE5 ; → 9110h。11 ピンから 1 バイト受ける（いつまでも待つ）
                        ;   出 A = 受けた値。誤りは キャリー = 1（A = 0 は BREAK、1 はフレーム、2 はパリティ）
SIOOPEN      =   0xBCE8 ; → 8F0Ch。11 ピンを開く
                        ;   出 無し
SIOCLOSE     =   0xBCEB ; → 8F2Ah。11 ピンを閉じる
                        ;   出 無し
SIOEOL       =   0xBCEE ; → 9377h。(HL) に改行コード（78EEh で決まる）を書き、HL を進める
                        ;   出 bit 2 = 1 なら CR、bit 0 = 1 なら LF、どちらも 0 なら CR LF
CLRBAS       =   0xBCF1 ; → 頁 3 の D309h。BASIC DELETE OK? (Y) を聞く。消すのは呼んだ側
                        ;   入 A = 表示する行（0〜5）
                        ;   出 Y を押すと キャリー = 1、Z = 1。ほかのキーは キャリー = 0
CLRTXT       =   0xBCF7 ; → 頁 3 の D2F3h。TEXT DELETE OK? (Y) を聞く。消すのは呼んだ側
                        ;   入 A = 表示する行（0〜5）
                        ;   出 Y を押すと キャリー = 1、Z = 1。ほかのキーは キャリー = 0
GETCHR       =   0xBCFD ; → 88C1h。キーを待って読む（キーコード）
                        ;   入 無し
                        ;   出 A = キーコード（ASCII ではない）
LDPSTR       =   0xBD00 ; → 86FAh。液晶から点の並びを読む
                        ;   入 HL、B、D = 行、E = 桁
                        ;   出 同上
REGOUT       =   0xBD03 ; → 頁 3 の F3EDh。全部のレジスタを表示してキーを待つ（RST 30h の行き先）
AOUT         =   0xBD09 ; → 頁 3 の F4A8h。A を表示し、16 進の入力を A に入れる
HLOUT        =   0xBD0F ; → 頁 3 の F4B7h。HL を表示し、16 進の入力を HL に入れる
SIORECVS     =   0xBD15 ; → 8FF1h。11 ピンから文字列を HL へ受ける。終わりのコードで戻る
                        ;   出 HL = 最後に置いた次。DE が 0 になると キャリー = 1、A = 9
SIOBUFINIT   =   0xBD18 ; → 8F36h。受信のバッファ（7B00h）と 78ECh を空にする
                        ;   出 無し
CMTLDPRG     =   0xBD1B ; → 頁 1 の E90Bh。カセットからプログラムを読む（CLOAD の本体）
CMTVFPRG     =   0xBD21 ; → 頁 1 の E971h。カセットのプログラムとメモリを比べる
CMTSVPRG     =   0xBD27 ; → 頁 1 の EAEDh。カセットへプログラムを書く（CSAVE の本体）
OFF          =   0xBD2D ; → 頁 1 の 9502h（頁 1 を選んで）h。電源を切る
                        ;   出 戻らない
IND31OFF     =   0xBD33 ; → 94F2h。7903h の bit 1 を消してインジケータを描き直す
OFFCHK       =   0xBD36 ; → 8E78h。OFF キーの列を調べる（Z = 0 で押されている）
CURBLINK     =   0xBD39 ; → 9403h。カーソルの点滅を 1 段進める
MEMINS       =   0xBD3C ; → 頁 4 の C1A8h。HL の位置に BC バイトのすき間を作り、境目の番地をずらす
                        ;   出 キャリー = 0。HL、BC、DE は残る。空きが足りないとエラー 60
HEXVAL       =   0xBD42 ; → 頁 2 の E0F0h。IX+1 からの 16 進の数字を数にして R0 へ
                        ;   入 IX = 先頭の数字の 1 つ手前（&H の H の所）。数字は 10 桁まで
                        ;   出 R0 = 数（覚える形）。IX = 最後の数字。1E10 以上はキャリー = 1、7F34h = 20h
BASWARM      =   0xBD48 ; → 9AA0h。SP を初期化して全部閉じ、BASIC の主ループへ（戻らない）
LPRTGR       =   0xBD4B ; → 頁 1 の E6BCh。7F10h の 24 文字を記号を直して 1 行印字する
CLOSEALL     =   0xBD51 ; → 頁 1 の F9DAh。全部のファイルと装置を閉じる
KEY2CHRF     =   0xBD57 ; → 8D4Eh。キーコードを文字のコードに直す（英字は CAPS を見ない）
NUM2BYTE     =   0xBD5A ; → 頁 2 の ED84h。R0 を 0〜255 の整数にする → A、HL、DE
                        ;   入 R0
                        ;   出 A = HL = DE = 値
FNCHK        =   0xBD60 ; → 頁 4 の C008h。A がファイル名に使える文字か。使えれば キャリー = 0
                        ;   入 A
                        ;   出 キャリー = 0 で使える
USINGOFF     =   0xBD66 ; → AE17h。USING の書式（79F8h〜79FBh）を消す
KILLALLQ     =   0xBD69 ; → 頁 3 の CD09h。ARE YOU SURE? (Y) を聞き、Y ならプログラムファイルを全部消す
LINE2ASC     =   0xBD6F ; → 頁 1 の D860h。7F3Ah の行を文字に戻して 7C00h に作る
                        ;   入 7F3Ah
                        ;   出 A = 長さ
LPRTLINE     =   0xBD75 ; → 頁 1 の E5E5h。7C00h の行を 24 桁ずつ印字する
NEXTLINE     =   0xBD7B ; → 頁 1 の E5C8h。7F3Ah を次の行へ進める。終わりなら キャリー = 1
                        ;   入 7F3Ah
                        ;   出 次が終わり（FFh）なら キャリー = 1（7F3Ah は変えない）
PRTACKWAIT   =   0xBD81 ; → 頁 1 の E8B2h。プリンタの ACK が 0 で落ち着くまで待つ
PIN11OFF     =   0xBD87 ; → 頁 1 の E86Bh。11 ピンの出力（BUSY、DOUT、XOUT）とポート 15h を下ろす
CMTSVTXT     =   0xBD8D ; → 頁 1 の EC5Bh。TEXT をカセットへ書く
CMTLDTXT     =   0xBD93 ; → 頁 1 の ED08h。TEXT をカセットから読む
CMTVFTXT     =   0xBD99 ; → 頁 1 の ED04h。カセットの TEXT とメモリを比べる
TXT2BAS      =   0xBD9F ; → 頁 1 の DDB8h。TEXT の行を中間コードにして BASIC のプログラムを作る
BAS2TXT      =   0xBDA5 ; → 頁 1 の DE54h。BASIC のプログラムを文字に戻して TEXT を作る
BASCLS       =   0xBDAB ; → 頁 2 の E987h。CLS 文。画面を消し、カーソルを左上へ
                        ;   入 IX
                        ;   出 続きがあればエラー 10h
FLPREV       =   0xBDB1 ; → 頁 4 の C14Fh。ファイルの一覧のカーソルを上へ
FLNEXT       =   0xBDB7 ; → 頁 4 の C179h。ファイルの一覧のカーソルを下へ
FKILL        =   0xBDBD ; → 頁 4 の C4CBh。プログラムファイルを消す（* を許す）
FKILLALL     =   0xBDC3 ; → 頁 4 の C53Ch。プログラムファイルを全部消す
MEMDEL       =   0xBDC9 ; → 頁 4 の C233h。HL から BC バイトを消して詰め、境目の番地をずらす
                        ;   出 同上
FSAVE        =   0xBDCF ; → 頁 4 の C28Bh。BASIC か TEXT をプログラムファイルに保存する
FLIST        =   0xBDD5 ; → 頁 4 の C07Bh。ファイルの一覧の最初の 6 個を 7E00h に作る
FLOADN       =   0xBDDB ; → 頁 4 の C562h。一覧で選んだプログラムファイルを読み込む
LPRT24       =   0xBDE1 ; → 頁 1 の E6AAh。7F10h の 24 文字を 1 行印字する
XCHGANS      =   0xBDE7 ; → A909h。R0 と 79C8h（前の答え）の 8 バイトを入れ替える
NUMSTR       =   0xBDEA ; → A91Ch。R0 を左詰めの文字にして 7D00h から書く
                        ;   入 R0 = 数（覚える形）か文字列
                        ;   出 7D00h から文字。IY = 7CFFh + 文字数（IY は最後の文字を指す）
LINESHOW     =   0xBDED ; → AF4Ch。入力の行（7CFFh から）を文字に戻して表示し直す
KEYSTINI     =   0xBDF0 ; → 94D9h。7965h を (7965h AND E0h) OR 1 にする
USINGREST    =   0xBDF3 ; → A943h。控えた USING の書式（79D2h）を 79F8h に戻す
LINEREDRAW   =   0xBDF6 ; → AE3Ah。入力の行を作り直して表示する
FILESMENU    =   0xBDF9 ; → 頁 3 の CC4Ah。プログラムファイルの一覧の画面（FILES）
LPRTINLN     =   0xBDFF ; → 頁 1 の E644h。入力した中間コードの行を文字に戻して印字する
PLINEFLUSH   =   0xBE05 ; → AFFCh。印字の行バッファ（7938h）に残った文字を印字して空にする
ERRDISP      =   0xBE08 ; → A7CEh。ERROR nn（と行番号）を表示する
HEXSEND      =   0xBE0B ; → 頁 14 の CEA7h。DE〜HL を Intel HEX で 11 ピンへ送る
HEXRECV      =   0xBE11 ; → 頁 14 の CF7Ah。Intel HEX を 11 ピンから受けてメモリへ書く
USINGRND     =   0xBE17 ; → 頁 2 の AAB8h（頁 2 を選んで）h。R0 を USING の小数部の桁数に丸める
TEXTEDIT     =   0xBE1D ; → 頁 15 の C5FCh。TEXT エディタに入る
EDITKEY3     =   0xBE23 ; → 95D6h。頁 1 を選んで EDITKEY（B626h）を呼び、頁 3 に戻す
BASFLGCLR    =   0xBE26 ; → ADC6h。BASIC の実行の状態のビットをまとめて消す
PLINECLR     =   0xBE29 ; → B01Ch。印字の行バッファ（7938h）を空白にして数えを 0 にする
MODEKEY      =   0xBE2C ; → 9A83h。A のモードのキーのコードで各モードへ移る
GETCHAR3     =   0xBE2F ; → 95E0h。頁 1 を選んで GETCHAR（B490h）を呼び、頁 3 に戻す
APOFF        =   0xBE32 ; → 頁 1 の 94FBh（頁 1 を選んで）h。自動電源オフで電源を切る
PROMPT       =   0xBE38 ; → A967h。入力の行を空にし、次の行の左端に > を出す
FMTVAL       =   0xBE3B ; → 頁 2 の EF25h。R0 を PRINT の形の文字にして 7D00h の行バッファへ書く
CLR7D00      =   0xBE41 ; → 94E4h。7D00h〜7DFFh を 0Dh で埋める
IND0OFF      =   0xBE44 ; → 949Ah。7901h の bit 0 を消してインジケータを描き直す
ANSSAVE      =   0xBE47 ; → A8C5h。計算の答えを 79A0h と 79C8h に控える
NEXTROW      =   0xBE4A ; → A8A1h。次に書く画面の行を D に返す。下の端ならスクロールする
                        ;   入 無し。7923h（最後に使った行）を読む
                        ;   出 D = 次の行（7923h + 1）。6 になるときは SCROLL を呼んで D = 5、A = D
READNUM      =   0xBE4D ; → 頁 2 の E078h。IX+1 からの 10 進の数字を数にして R0 へ
INKEY        =   0xBE53 ; → 89BEh。キーを 1 回調べる（待たない）
                        ;   入 無し。待たない
                        ;   出 キーがあれば キャリー = 1、A = キーコード。無ければ キャリー = 0、A = 0。複数のキーを同時に押していると A = 52h
KEY2CHR      =   0xBE56 ; → 8D70h。キーコードを文字のコードに直す
                        ;   入 A = キーコード（GETCHR などの戻り値）
                        ;   出 A = 文字のコード、B = 2 バイト目（キーワードのキーのとき）
GETCHAR      =   0xBE59 ; → B490h。キーを待って文字で返す（2ndF、カナ、キーワードを含む。頁 1 が要る）
                        ;   入 無し
                        ;   出 A = 文字のコード、B = 2 バイト目（FEh のとき）。7906h と 7907h にも置く
TOGGLEKEY    =   0xBE5C ; → 9AD0h。2ndF、CAPS、カナなどの切り替えのコード（10h〜14h）を処理する
PUTCHRX      =   0xBE5F ; → 843Ah。1 文字表示（文字コード 10h からをフォントで出す）
PUTCHR       =   0xBE62 ; → 8440h。1 文字表示
                        ;   入 A = 文字コード、D = 行（0〜5）、E = 桁（0〜23）
                        ;   出 無し。カーソルは動かず、スクロールもしない
INSLN        =   0xBE65 ; → 868Bh。D 行目に空行を入れる
ANSDISP      =   0xBE68 ; → A9D1h。RUN モードの計算の答えを表示する
EDPUTLN      =   0xBE6B ; → B889h。入力の行の続きを、字下げしながら画面に出す
FINDLINE     =   0xBE6E ; → 頁 2 の EABEh。R0 の行番号かラベルの行を探す
                        ;   入 R0、7F36h の bit 1（1 で先頭から）
                        ;   出 FINDLNUM と同じ
PNPTOGGLE    =   0xBE74 ; → 頁 1 の A1E6h（頁 1 を選んで）h。P↔NP（印字にも出す）を切り替える
FADDP        =   0xBE7A ; → 頁 2 の C005h。R0 = R0 + R1（覚える形どうしの足し算）
                        ;   入 R0、R1（覚える形）
                        ;   出 R0
RETPOS       =   0xBE80 ; → 頁 14 の C6E7h。GOSUB の戻り位置を (DE) に書く
                        ;   入 IX、DE
USINGCLR     =   0xBE86 ; → 頁 1 の C47Ch。USING の書式があれば消す
PASSCHK      =   0xBE8C ; → 頁 14 の D241h。パスワードで止める場合か（NZ）を調べる
                        ;   出 NZ なら呼んだ側がエラー 93 にする
INKEYCHR     =   0xBE92 ; → 8E1Eh。INKEY$ 用に、キーコードを文字のコードに直す
CLEARVAR     =   0xBE95 ; → 頁 2 の EEC2h。CLEAR 文。変数を全部消す
LOCVAR       =   0xBE9B ; → 頁 2 の E1C6h。7F0Ah の名前の変数の場所を IY に返す
                        ;   入 名前
                        ;   出 IY = データの 1 バイト前。見つからなければ IY = HL = 0、Z = 1
GETVAR       =   0xBEA1 ; → 頁 2 の E1C2h。IX+1 から変数名を読み、場所を IY に返す
                        ;   入 IX、7F33h
                        ;   出 IY = データの 1 バイト前
USINGFMT     =   0xBEA7 ; → 頁 15 の C3C3h。R0 の文字列を USING の書式として読む
PRTINIT      =   0xBEAD ; → 頁 1 の E671h。プリンタと手順を合わせる
PRTOPEN      =   0xBEB3 ; → 頁 1 の E658h。プリンタが使えるかを調べて手順を合わせる
FSQUARE      =   0xBEB9 ; → 頁 2 の C54Eh。R0 = R0 × R0（計算の形）
FSQR         =   0xBEBF ; → 頁 2 の C658h。R0 = √R0（計算の形）
FINT         =   0xBEC5 ; → 頁 2 の CABEh。R0 = INT(R0)（覚える形）
FDIV         =   0xBECB ; → 頁 2 の C5CBh。R0 = R1 ÷ R0（計算の形）
FMUL         =   0xBED1 ; → 頁 2 の C551h。R0 = R0 × R1（計算の形）
FSUB         =   0xBED7 ; → 頁 2 の C4D7h。R0 = R1 − R0（計算の形）
FADD         =   0xBEDD ; → 頁 2 の C4DAh。R0 = R0 + R1（計算の形）
TOKENIZE     =   0xBEE3 ; → 頁 1 の D8FBh。IX+1 の文字の行を中間コードにして IY+1 へ書く
                        ;   入 IX、IY
                        ;   出 IX、IY = 終わり。長すぎると キャリー = 1（55h）
TOKNAME      =   0xBEE9 ; → 頁 1 の CFE1h。キーワードの番号 B から名前を探す（DE、B）
                        ;   入 B
                        ;   出 DE = 名前の番地（頁 1）、B = 長さ、A = 長さ。無ければ A = 0、Z = 1。HL を壊す
ARRELEM      =   0xBEEF ; → 頁 2 の E3E0h。配列の要素の場所を IY に返す
                        ;   入 名前、79D0h、79D1h = 添え字
                        ;   出 IY = IX = 要素の 1 バイト前、A = 7F08h = 要素の大きさ。エラー 31h（無い）、32h（添え字が範囲外）、30h（DIM 中）
EVLEVEL      =   0xBEF5 ; → 頁 2 の DB58h。式の評価の状態（79F5h）を B に返す
                        ;   入 A
                        ;   出 2 つ目の添え字が続くかの判断に使う
SUBSCR       =   0xBEFB ; → 頁 2 の E3B4h。R0 を 0〜255 の添え字にして (DE) に置く
                        ;   入 R0
                        ;   出 (DE) = 値
EVALVAR      =   0xBF01 ; → 頁 2 の DEA1h。式の評価の中の「変数を読む」所（外からは使えない）
                        ;   出 評価のループへ JP するので、外からは呼べない
BCDSHR       =   0xBF07 ; → 頁 2 の DC37h。DE からの C バイトの BCD を 1 桁右へずらす
CHKTYPE      =   0xBF0D ; → 頁 2 の DDC3h。R0 が数なら キャリー = 1、文字列なら 0
FINDVAR      =   0xBF13 ; → 頁 2 の E37Ah。7F0Ah の名前の変数を探す（HL）
                        ;   入 名前
                        ;   出 見つかれば キャリー = 0、HL = IX = 項目の 2 文字目。無ければ キャリー = 1
GETVNAME     =   0xBF19 ; → 頁 2 の E2DCh。IX+1 から変数名を読んで 7F0Ah に置く
                        ;   入 IX
                        ;   出 7F0Ah = 1 文字目、7F0Bh = 2 文字目（$ は +40h、( は +80h）、7F33h の bit 4 = 固定変数、bit 2 = 文字列…
LPRTCRLF     =   0xBF1F ; → 頁 2 の FA04h。LPRT: のプリンタへ 0Dh 0Ah を送る
LPRTSTR      =   0xBF25 ; → 頁 2 の F973h。HL から B バイトを LPRT: のプリンタへ送る
SKIPSTMT     =   0xBF2B ; → 頁 2 の E9F1h。文の終わり（: か 0Dh）まで IX を進める（DATA 文）
                        ;   入 IX
                        ;   出 IX = 終わりの手前
NUM2INT      =   0xBF31 ; → 頁 2 の ED9Ah。R0 を 7F32h の範囲の整数にする
                        ;   出 同上
NUM2WORD     =   0xBF37 ; → 頁 2 の ED90h。R0 を 0〜65535 の整数にする → HL
                        ;   入 R0
                        ;   出 HL = DE = 値、A = 下位バイト
ZEROFILL     =   0xBF3D ; → 頁 2 の E3CAh。IY+1 から (7F08h) バイトを 0 で埋める
                        ;   入 IY、7F08h
                        ;   出 IY = 最後のバイト
NEWVARHDR    =   0xBF43 ; → 頁 2 の E3A1h。IY に新しい変数の名前を書き、79FCh を IY にする
                        ;   入 IY
                        ;   出 IY = 名前の 2 文字目
CHKVARMEM    =   0xBF49 ; → 頁 2 の E3BEh。IY がプログラムの終わりより上か（キャリー = 1 で空きあり）
                        ;   入 IY
                        ;   出 キャリー = 1 で空きあり。HL は残る
MUL16        =   0xBF4F ; → 頁 2 の E443h。HL = BC × (7F0Ah)（16 ビット）
NUM2BYTE1    =   0xBF55 ; → 頁 2 の ED88h。R0 を 1〜255 の整数にする → A
                        ;   出 同上
FINDLNUM     =   0xBF5B ; → 頁 2 の EAD2h。行番号 (7F18h) の行を先頭から探す
                        ;   入 7F18h
                        ;   出 HL = IX = 7F3Ah = 行の先頭、BC = 7F3Ch = 行番号。無ければ次に大きい行を指して キャリー = 1、40h
FINDLNUMHL   =   0xBF61 ; → 頁 2 の EAD6h。行番号 (7F18h) の行を HL の行から探す
                        ;   入 HL、7F18h
                        ;   出 同上
JUMPLINE     =   0xBF67 ; → 頁 2 の EBA5h。R0 の行を探して 7F3Ah をそこへ（GOTO の行き先）
                        ;   入 R0
                        ;   出 キャリー = 1 で無い
GETLNUM_A    =   0xBF6D ; → 頁 2 の E6E7h。GETLNUM の、A を読んだ後の入口
                        ;   入 A、IX
                        ;   出 同上
GETLNUM      =   0xBF73 ; → 頁 2 の E6DCh。IX+1 から行番号かラベルを読む
                        ;   入 IX
                        ;   出 1Fh で始まる 2 進の行番号なら 7F18h = 行番号、A = 0。10 進の数字なら R0 = 数、A = FFh。ラベルなら R0 = 文字列。ほか…
SKIPLINE     =   0xBF79 ; → 頁 2 の EC11h。行の終わり（0Dh）まで IX を進める（REM 文）
                        ;   入 IX
                        ;   出 同上
NUM2LNUM     =   0xBF7F ; → 頁 2 の ED7Dh。R0 を行番号（1〜65279）にする
                        ;   出 同上
FMTVAL2      =   0xBF85 ; → 頁 2 の EF33h。FMTVAL と同じ（7964h の bit 6 を消す）
USINGSAVE    =   0xBF8B ; → 頁 15 の C3B7h。USING の書式を 79D2h に控えて消す
READNUM2     =   0xBF91 ; → 頁 2 の E073h。7F33h の bit 1 を消してから READNUM
TXTGROW      =   0xBF97 ; → 頁 3 の C8BAh。空きを全部 TEXT の後ろに回す
TXTSHRINK    =   0xBF9D ; → 頁 3 の C8A7h。TEXT の後ろのすき間を詰める（TXTGROW の逆）
SIOSKIPC     =   0xBFA3 ; → 8FE1h。受けた文字のバッファから 1 文字捨てる
                        ;   出 無し
BATCHK2      =   0xBFA6 ; → 8E9Eh。BATCHK（BC6Dh）と同じ行き先
SIOPEEKC     =   0xBFA9 ; → 8FC9h。受けた文字のバッファの次の文字を見る（進めない）
                        ;   出 同上
SIOGETC      =   0xBFAC ; → 8FA3h。受けた文字のバッファから 1 文字取る
                        ;   出 A = 文字、キャリー = 0。ファイルの終わりの後は キャリー = 1、A = FFh
SIOPUTB      =   0xBFAF ; → 90F2h。11 ピンへ A を送る
                        ;   入 A
                        ;   出 BREAK で キャリー = 1、7F35h の bit 5 を立てる
SIOPUTS      =   0xBFB2 ; → 8FE7h。11 ピンへ HL からの文字列を 00h の手前まで送る
                        ;   出 HL = 00h の番地。途中で失敗すると キャリー = 1
BRKCHK       =   0xBFB5 ; → 8E91h。ON（BREAK）キーを調べる。押されていれば Z = 0
                        ;   出 Z = 0 で押されている
BASBOOT      =   0xBFB8 ; → 961Ah。BASIC の実行の準備をして主ループへ（起動のときに 1 回）
EVAL         =   0xBFBB ; → 頁 2 の DA7Ch。IX+1 からの式を計算して R0 へ
                        ;   入 IX = 式の 1 バイト前。式は中間コードか文字で、0Dh か : で終わる
                        ;   出 R0 = 答え（数は覚える形、文字列は D0h の目印の形）。キャリー = 0。IX = 最後に使った文字。誤りはキャリー = 1、7F34h = コード
INITWORK     =   0xBFC1 ; → 882Fh。フック、キーの数え、自動電源オフの数を既定にし、0038h を書く
SIODEFAULT   =   0xBFC4 ; → 880Ch。通信の設定を既定に戻し、BFC1h へ続く
                        ;   出 無し
INITWORK2    =   0xBFC7 ; → 882Fh。BFC1h と同じ行き先
IND0ON       =   0xBFCA ; → 9491h。7901h の bit 0 を立ててインジケータを描き直す
GETKEY       =   0xBFCD ; → 8873h。キーを待って読む（キーコード）。自動電源オフも扱う
WRPSTR       =   0xBFD0 ; → 8728h。点の並びを液晶へ書く
                        ;   入 HL、B、D = 行、E = 桁
                        ;   出 HL = 最後のバイトの番地、E = 点の横位置（E × 6 + B）
LCDSTART     =   0xBFD3 ; → 87AAh。表示開始ラインを出して表示を点ける
LCDINIT      =   0xBFD6 ; → 8753h。液晶の初期化（コントラストを含む）
EDITLN3      =   0xBFD9 ; → 95E8h。頁 1 を選んで 9D59h（行を編集し直す）を呼び、頁 3 に戻す
EDCLREOL     =   0xBFDC ; → AB96h。入力の行のカーソルから後ろを消す
EDITKEY      =   0xBFDF ; → B626h。7906h の文字 1 つを入力の行に入れる（行の編集）
CLSPROMPT    =   0xBFE2 ; → A950h。画面を消し、左上に > を出す
CUROFF       =   0xBFE5 ; → AF9Eh。カーソルを消す（元の文字か空白を書き戻す）
INDDRAW      =   0xBFE8 ; → 8550h。インジケータを描く（7901h から）
SCROLL       =   0xBFEB ; → 84EBh。画面を 1 行上へスクロール
PUTCHRS      =   0xBFEE ; → 8738h。同じ文字を B 個表示
                        ;   入 A = 文字コード、B = 個数、D = 行、E = 桁
                        ;   出 DE = 最後に表示した位置
PRINT        =   0xBFF1 ; → 84BFh。文字列を表示
                        ;   入 HL = 文字列の番地、B = 文字数、D = 行、E = 桁
                        ;   出 HL = 最後に表示した文字の番地、DE = 最後に表示した文字の位置、C = スクロールした回数、B = 0
RESTART      =   0xBFF4 ; → 93BFh。再起動（頁 1 の FFFDh へ）
BASINIT      =   0xBFF7 ; → AD88h。BASIC の状態を初めに戻し、画面を消して > を出す
KEYSCAN      =   0xBFFA ; → 89E8h。キーを 1 回走査

;=====================================================================
; 2. 頁 0 の内部のルーチン（8000h〜BBFFh）
;
; 注意: 呼び出し口の表を通さないので、ROM の版が違うと番地が違うかもしれません。
; 呼び出し口（1 の部）に同じ働きのものがあれば、そちらを使ってください。
; 呼び出し口と同じ名前が付いている行き先は、名前がぶつかるので入れていません。
; 頁 0 の処理の多くは、頁 1 が選ばれていることを前提にしています（17 章 §17.1）。
;=====================================================================

NUMCLR1      =   0x8010 ; R1 を 0 にし、R1 の符号を消す
NUMCLR2      =   0x801A ; R2 を 0 にし、R2 の符号を消す
NUMCLR0      =   0x8024 ; R0 を 0 にする
NUMCLR0F     =   0x8029 ; R0 を 0 にする（符号はそのまま）
NUMONE1      =   0x803E ; R1 を 1 にする
NUMMCLR1     =   0x8053 ; R1 の印と仮数を 0 にする
NUMMCLR2     =   0x8058 ; R2 の印と仮数を 0 にする
NUMMCLR3     =   0x805D ; R3 の印と仮数を 0 にする
NUMMCLR0     =   0x8062 ; R0 の印と仮数を 0 にする
NUMECLR1     =   0x8073 ; R1 の指数を 0 にする（印と仮数は残す）
NUMECLR0     =   0x8078 ; R0
NUMR3R1      =   0x8083 ; R3 ← R1
NUMR1R3      =   0x8093 ; R1 ← R3
NUMR0R1      =   0x80A7 ; R0 ← R1
NUMR0R3      =   0x80BA ; R0 ← R3
NUMR1R0      =   0x80CD ; R1 ← R0
NUMR0R2      =   0x80DD ; R0 ← R2
NUMR2R1      =   0x80F0 ; R2 ← R1（8 バイトだけ。印は移さない）
NUMR2R0      =   0x80F8 ; R2 ← R0
NUMR3R0      =   0x8108 ; R3 ← R0
NUMR1R2      =   0x811F ; R1 ← R2
NUMR3R2      =   0x8132 ; R3 ← R2
NUMSWAP      =   0x8145 ; R0 と R1 を入れ替える
NUMUNPK2     =   0x816A ; R0 と R1 を計算の形にする
NUMUNPK0     =   0x818A ; R0 を計算の形にする
NUMPACK2     =   0x819E ; R1 と R0 を覚える形に戻す
NUMPACK0     =   0x81AC ; R0 を覚える形に戻す
NUMROUND     =   0x81BB ; R0 を 10 桁に丸める
NUMNEG0      =   0x81E8 ; R0 の符号を変える
ST0_7A70     =   0x81F0 ; R0 を 7A70h へ
LD0_7A70     =   0x8222 ; 7A70h を R0 へ
NUMST0       =   0x822A ; R0 を (DE) へ
NUMLD0       =   0x822C ; (HL) の 8 バイトを R0 へ写し、計算の形にする
ST0_7A68     =   0x822E ; R0 を 7A68h へ
LD0_7A68     =   0x8233 ; 7A68h を R0 へ
ST0_79A8     =   0x8238 ; R0 を 79A8h へ
LD0_79A8     =   0x823D ; 79A8h を R0 へ
ST0_7A60     =   0x8242 ; R0 を 7A60h へ
LD0_7A60     =   0x8247 ; 7A60h を R0 へ
ST0_7998     =   0x824C ; R0 を 7998h へ
LD0_7998     =   0x8251 ; 7998h を R0 へ
LD0_79C8     =   0x8256 ; 79C8h を R0 へ
ST1_7A70     =   0x825B ; R1 を 7A70h へ
LD1_7A70     =   0x828D ; 7A70h を R1 へ
ST1_7A68     =   0x8295 ; R1 を 7A68h へ
LD1_7A68     =   0x829A ; 7A68h を R1 へ
ST1_7A60     =   0x829F ; R1 を 7A60h へ
LD1_7A60     =   0x82A4 ; 7A60h を R1 へ
ST1_79A0     =   0x82A9 ; R1 を 79A0h へ
LD1_79A0     =   0x82AE ; 79A0h を R1 へ
NUMST1       =   0x82B3 ; R1 を (DE) へ（822Ah の R1 版）
NUMLD1       =   0x82B5 ; (HL) の 8 バイトを R1 へ
NUMSHR1      =   0x82B7 ; R1
NUMSHR3      =   0x82BC ; R3 の仮数を 1 桁右へ
NUMSHR0      =   0x82C1 ; R0 の仮数を 1 桁右へずらす（バイト 1 の下位 4 ビットからバイト 7 まで）
NUMZERO      =   0x82D2 ; R0 の仮数が全部 0 か（バイト 1 の下位 4 ビットとバイト 2〜7）
NUMNORM      =   0x82E9 ; R0 を正規化する
ERR20        =   0x834A ; ERROR 20（番号は BCD）（あふれ） にして キャリー = 1
ERR10B       =   0x834E ; ERROR 10（番号は BCD） にして キャリー = 1
ERR11        =   0x8352 ; ERROR 11（番号は BCD） にして キャリー = 1
ERR31        =   0x8356 ; ERROR 31（番号は BCD） にして キャリー = 1
ERR32        =   0x835A ; ERROR 32（番号は BCD） にして キャリー = 1
ERR33        =   0x835E ; ERROR 33（番号は BCD）（値が範囲の外） にして キャリー = 1
ERR40        =   0x8362 ; ERROR 40（番号は BCD） にして キャリー = 1
ERR00        =   0x8366 ; ERROR 0 にして キャリー = 1
ERR12        =   0x8369 ; ERROR 12（番号は BCD） にして キャリー = 1
ERR54        =   0x836D ; ERROR 54（番号は BCD） にして キャリー = 1
ERR56        =   0x8371 ; ERROR 56（番号は BCD） にして キャリー = 1
ERR70        =   0x8375 ; ERROR 70（番号は BCD） にして キャリー = 1
ERR10        =   0x8379 ; エラー 10 にする
SETERR       =   0x837B ; A の値（A は呼ぶ側で決める）
ERR50        =   0x8380 ; ERROR 50（番号は BCD） にして キャリー = 1
ERR55        =   0x8384 ; ERROR 55（番号は BCD） にして キャリー = 1
ERR60        =   0x8388 ; ERROR 60（番号は BCD）（メモリが足りない） にして キャリー = 1
ERR90        =   0x838C ; ERROR 90（番号は BCD）（型が合わない） にして キャリー = 1
ERR91        =   0x8390 ; ERROR 91（番号は BCD） にして キャリー = 1
ERR93        =   0x8394 ; ERROR 93（番号は BCD） にして キャリー = 1
ERR94        =   0x8398 ; ERROR 94（番号は BCD）（ファイルが無い） にして キャリー = 1
ERR95        =   0x839C ; ERROR 95（番号は BCD） にして キャリー = 1
ERR96        =   0x83A0 ; ERROR 96（番号は BCD） にして キャリー = 1
ERR97        =   0x83A4 ; ERROR 97（番号は BCD） にして キャリー = 1
ERR21        =   0x83A8 ; ERROR 21（番号は BCD）（0 で割った） にして キャリー = 1
ERR22        =   0x83AC ; ERROR 22（番号は BCD）（計算できない値） にして キャリー = 1
ERR51        =   0x83B0 ; ERROR 51（番号は BCD） にして キャリー = 1
SWAPIX       =   0x83B4 ; IX と 7F38h を入れ替える
R1PTR        =   0x840B ; R1（7F1Dh）にある番地から 1 引いて IX に入れる
R0PTR        =   0x8411 ; R0（7F15h）
NUMISSTR     =   0x842A ; 79D8h の bit 4 が立っていれば キャリー = 1。そうでなければ 7F14h が D0h か比べる
LCDROW       =   0x8525 ; (A と 7) + B0h を出す（液晶の段を選ぶ命令）
LCDCMD       =   0x8529 ; A をポート 40h に出してから 852Bh で待つ
LCDWAIT      =   0x852B ; 液晶の手が空くまで待つ
LCDSTLN      =   0x8549 ; 852Bh で待ってから、790Dh（表示開始ライン）を A に読む
LCDXY        =   0x870F ; 行 D、桁 E の文字の左上を、次に書く所にする（段 = 790Dh + D、横 = E × 6）
LCDDLY       =   0x87B5 ; 256 × 144 回の空回り（液晶の初期化の間の待ち）
LCDSETLN     =   0x87DB ; 40h + 790Dh × 8 をポート 40h に出す（表示開始ラインの命令）
LCDCOLH      =   0x87E6 ; A の上位 4 ビットを、横位置の上位を決める命令（10h + 上位）にする
CURSOR       =   0x87EF ; D 行 E 桁にカーソルを描く。779Ah の bit 0 が 1 なら ROM の 8806h にある 6 バイトの点の並びを、0 なら文字 87h（四角）を出す
TICKCNT      =   0x899C ; 7A9Ch〜7A9Dh の 4 桁の 10 進（BCD）を 1 増やす。キーが無い間、タイマの印ごとに呼ばれる
KEYBLINK     =   0x89AC ; D を 7965h に書いて 9403h（カーソルの点滅）を呼び、7965h を D に読み直す
KEYSLEEP     =   0x8A5B ; 休む。87DBh で液晶を整え、電池を調べ、78F0h の bit 2 が 0 なら全部の行を選んで EI と HALT。起きたら行を戻す。休む前にキーか割り込みの要因があれば休…
WAIT50       =   0x8AAD ; 8ABCh を BC = 0050h で
WAIT14C      =   0x8AB6 ; 8ABCh を BC = 014Ch で
WAITBC       =   0x8ABC ; BC を 0 まで 1 ずつ減らす
KEYHOOK      =   0x8D3A ; 8D70h の前処理（上の説明）
MUL6         =   0x8E13 ; HL = A × 6（キーの表を引くため）
KEYASCII     =   0x8E1E ; bit 7 を消したキーコードで、1 バイトの表を引く
REPINIT      =   0x8E34 ; 78F1h（リピートが始まるまで）を 797Eh に写す。AF は積んで戻す
REPNEXT      =   0x8E3D ; 78F2h（リピートの間）を 797Eh に写す。AF は積んで戻す
AUTOOFFC     =   0x8E46 ; 78F0h の bit 1 が 0 なら BE32h（自動電源オフ）を呼ぶ。1 なら何もしない
BATIND       =   0x8E9E ; 7903h の bit 0 が 0 のとき、8ED1h（A = 0Fh）で調べ、弱ければ 8EF3h で印を出す（BC6Dh、BFA6h の行き先）
BATONKEY     =   0x8EB0 ; 8EE9h で弱ければ B = 7Fh にする（ON を押したときの処理）
BATCHKC      =   0x8EBC ; 8EE9h で弱ければキャリー = 1 で戻る。そうでなければ 8E9Eh と同じことをして キャリー = 0
BATPORT      =   0x8EE9 ; ポート 1Dh の bit 0 を少し間をおいて 2 回読む
BATON        =   0x8EF3 ; 7903h の bit 0 を立てる、消す。インジケータを描き直す
BATOFF       =   0x8F00 ; 7903h の bit 0 を立てる、消す。インジケータを描き直す
SIOGETLN     =   0x8F46 ; 1 行を 7B00h に受ける（下の説明）
SIOHALFBIT   =   0x92EA ; 速さに合わせた BC で WAITBC を呼ぶ。半ビットの待ち
SIOBITW      =   0x9352 ; SIOHALFBIT を 2 回。1 ビットの送受信のループと合わせて 1 ビットになる
SIOCWAIT     =   0x9393 ; 8ABCh（BC = 20h）を 777Bh の下 2 ビットの回数
WAITA        =   0x93AA ; 8ABCh（BC = 20h）を A 回
COLDST       =   0x93AD ; 冷えた状態からの起動。IM 1、DI、ポート 19h に 1、ポート 15h の bit 6 を 0 にして、頁 1 の FFFAh（C000h）へ
FARCALL      =   0x93CB ; 頁をまたぐ呼び出し。表の 120 個も使う
FARRET       =   0x93F1 ; 頁をまたぐ呼び出しの戻り
SELP1        =   0x94A1 ; 頁 1 を選ぶ（7900h とポート 69h）
SELP2        =   0x94AC ; 頁 2 を選ぶ（7900h とポート 69h）
SELP3        =   0x94B1 ; 頁 3 を選ぶ（7900h とポート 69h）
SELP4        =   0x94B6 ; 頁 4 を選ぶ（7900h とポート 69h）
SELP5        =   0x94BB ; 頁 5 を選ぶ（7900h とポート 69h）
SELP7        =   0x94C0 ; 頁 7 を選ぶ（7900h とポート 69h）
SELP8        =   0x94C5 ; 頁 8 を選ぶ（7900h とポート 69h）
SELP13       =   0x94CA ; 頁 13 を選ぶ（7900h とポート 69h）
SELP14       =   0x94CF ; 頁 14 を選ぶ（7900h とポート 69h）
SELP15       =   0x94D4 ; 頁 15 を選ぶ（7900h とポート 69h）
CLRBUF       =   0x94E4 ; 7D00h〜7DFFh の 256 バイトを 0Dh で埋める（BE41h の行き先）
AUTOOFF      =   0x94FB ; 9502h と同じだが、7F20h は A5h のまま（BE32h が頁 1 を選んで来る）
POWEROFF     =   0x9502 ; 9514h で目印を書き、7F20h を 5Ah にしてから、頁 1 の FF43h、FF55h の後始末を呼び、8E4Fh へ（BD2Dh が頁 1 を選んで来る）
OFFMARK      =   0x9514 ; 7F20h〜7F27h を A5h で埋める
B_CALL       =   0x9555 ; BASIC の CALL 命令
RUNMODE      =   0x961A ; RUN モードの始まり。状態を初期化して、キーを読んで振り分ける輪（9668h）に入る
INPRESET     =   0x9D8D ; 7965h の bit 1 が 0 なら、オートリピートの数えを入れ直して bit 1 を立てる
ENTERKEY     =   0x9D9D ; ENTER の処理（行を中間コードにして実行するか、行として登録する）
FILLCR       =   0x9E9D ; IY の次から、その 256 バイトの区切りの終わり（下位が FFh の所）までを 0Dh で埋める
LINENUM      =   0x9EFB ; 入力の行（7C00h〜）の頭の数字を、6 桁まで BCD にして R0 のバイト 2〜4 に詰める。BASIC の行番号を打ったときの処理の入口
LINELEN      =   0xA0E4 ; HL の次から 0Dh までの長さを B に数える。1Fh の後ろの 2 バイトは飛ばして 3 と数える（BASIC の行の中の行番号の形）
EXSTMT       =   0xA27F ; 文を 1 つ実行する
DISPCMD      =   0xA334 ; 命令の表を引く
GOCMD        =   0xA3CE ; 表の頁を選んで処理へ飛ぶ
ENDSTMT      =   0xA3DB ; 文の後。:、行の終わり、飛び先を扱う
DOLET        =   0xA47E ; 英字で始まる文（代入、直接入力の計算）
NXTCHR       =   0xA620 ; 空白を飛ばして次の文字を読む
SKIPLBL      =   0xA62A ; 次の文字が " なら閉じる " まで、* ならラベルの名前（英字と数字）の終わりまで飛ばす。その後に : があればもう 1 つ進む
ISALPHA      =   0xA671 ; A が A〜Z か
ISDIGIT      =   0xA678 ; A が 0〜9 か
ERRPRG       =   0xA763 ; ERROR nn IN 行番号 を表示
ERRNUM       =   0xA80C ; 7F34h（エラーの番号、BCD）を 2 文字の数字にして (DE) へ書く。十の位が 0 なら空白
CLRR0BUF     =   0xA828 ; 7F10h〜7F27h の 24 バイトを空白で埋める（表示の組み立てに使う）
BRKSHOW      =   0xA834 ; BREAK IN 行番号 を表示
NEXTLN       =   0xA8A1 ; 次の行の番号を作る。7923h + 1 が 6 以上なら 1 行スクロールして 5 にする
SAVEANS      =   0xA8C5 ; R1 を 79C8h（と条件によって 79A0h）に写す。計算の結果を残す処理と見られる
SWAPANS      =   0xA909 ; 79C8h の 8 バイトと R0 を入れ替える（BDE7h の行き先）
SWAP8        =   0xA90F ; (HL) と (DE) を BC バイト入れ替える。A909h の後半
CLSPRM       =   0xA950 ; 画面を 144 個の空白で消し、7923h を FFh にしてから A967h（0 行目に >）
PROMPT2      =   0xA963 ; A967h と同じで、< を出す
SHOWANS      =   0xA9D1 ; RUN モードの計算の結果を、BF85h で文字にして次の行に出す
CURHIDE      =   0xAF9E ; 入力中なら、カーソルの位置にその下の文字（79E8h）か空白を描いてカーソルを消す
INKEYLN      =   0xB490 ; B60Dh でキーを待って文字にし、7906h〜7907h に置く
ISLETTER     =   0xB5DB ; A が A〜Z か a〜z か
KEYWAITCH    =   0xB60D ; 8873h で待ち、8D70h で文字にする。7901h の bit 4 が立っていれば消してインジケータを描き直す
PUTLN        =   0xB626 ; 7906h の文字を入力の行（7C00h + 7924h）に入れ、カーソルの位置に表示して進める。行の端では空行を作る（868Bh）
CURPLACE     =   0xB8E6 ; 7929h などから画面のカーソルの位置を計算して 7920h に書き、行の終わりなら _、途中なら 87EFh を描く
FINDFF       =   0xB972 ; 7913h から FFh を探す。HL = 見つけた所、DE = その 1 つ前
CURDRAW      =   0xB99A ; カーソルの位置に、その下の文字か空白を描く
INTRPT       =   0xB9B9 ; 割り込みの処理
SIORECV      =   0xB9E8 ; 通信の 1 文字を受信バッファへ
INTSAVE      =   0xBA94 ; ポート 16h を 7798h に控える
SETPAGE      =   0xBAB2 ; A の頁をポートに出す（7900h は変えない）
SELP18       =   0xBABD ; 頁 18 を選ぶ（7900h とポート 69h）
FARCALL0     =   0xBAF0 ; 頁 0 の中の 15 か所（頁 19、21 を呼ぶ）
FARCALLX     =   0xBB3B ; 頁をまたぐ呼び出し（頁 1〜21 から使う形）

;=====================================================================
; 3. ワークエリア（RAM。番地の順）
;
; 7700h〜7FFFh の多くは ROM が使う場所です。書き換えるときは 10 章を読んでから。
; 範囲を持つものは先頭の番地です。7E00h は INKEY2 のほか、文字列の作業や
; ファイル名の組み立て（FNAME）にも使います。7D00h（LINEBUF）は C や CASL も使います。
;=====================================================================

RFLNNO       =   0x7778 ; RFILE の Load でデータを TEXT に読み込むとき、行に付ける行番号。78E3h ずつ増やす
SIOCWT       =   0x777B ; ソフトウェアの SIO で 1 文字ごとに足す待ちの回数（下位 2 ビット）。9393h（SIOCWAIT）が見る（11 ピンの通信の処理 §23.2.2）。BFC1h が 0 …
INTSRC       =   0x7798 ; 割り込みの要因（ポート 16h の控え）。キーを待つ処理が 0 にして使う
CNTLST       =   0x779C ; 液晶のコントラスト（0〜10、既定 5）。§10.4
SIOTIMEO     =   0x779E ; 通信の待ち時間の初期値。BFC1h が 02D0h を入れる
U1TIMER      =   0x77A0 ; 通信の待ち時間の数え。779Eh から写して 1 ずつ減らす（頁 14）
U1RD         =   0x77A2 ; 受信バッファの読む位置（7B00h からの下位バイト）
U1WR         =   0x77A3 ; 受信バッファの書く位置。割り込みが書き進める
U1FLAG       =   0x77A4 ; 受信の流れの制御のビット。bit 5 は相手に XOFF（13h）を送った印
U1NEXT       =   0x77A5 ; 行の終わりの変換で、次に返す LF
U1PEEKC      =   0x77A6 ; 見ただけの文字
U1RXST       =   0x77A7 ; bit 0 = U1NEXT がある、bit 1 = U1PEEKC がある、bit 7 = バッファが一杯
FILENO       =   0x77A8 ; PRINT # などで指定したファイルの番号（頁 1 の EEADh が数字を読んで入れる）
RFSIZE       =   0x77A9 ; RFILE の Init で指定したファイルの大きさ（バイト）
FILEMD       =   0x77AB ; bit 0 が 1 のとき、ファイルの処理はデータファイル（種類 FCh）を扱う。0 ならプログラムファイル（FBh）
FCBNO        =   0x77AC ; OPEN する番号の印。#2 は 40h、#3 は 80h（頁 4 の F992h）。bit 6 が立つと FCB は 77BBh、立たないと 77D0h
FCBMD        =   0x77AD ; OPEN の形。INPUT で 1、OUTPUT で 2。3 は APPEND（ファイルの終わりから書く）
FCBPTR       =   0x77B0 ; 今使っている FCB の番地（77BBh か 77D0h）
DATTOP       =   0x77B9 ; データファイルの始まり（プログラムファイルの終わり）。20 章
FCB2         =   0x77BB ; データファイルの FCB（ファイルを開いたときの控え）。#2 の分（77ACh = 40h で bit 6 が立つ）
FCB3         =   0x77D0 ; データファイルの FCB。#3 の分（77ACh = 80h）
SIOFLOW      =   0x77E5 ; 通信の設定のビット。BFC1h が 2 を入れる。受信の割り込みが bit 0 と bit 1 で流れの制御の仕方を決める
CTYPEPTR     =   0x77E7 ; 制御構造の大きさの表（77E8h〜）の位置の下位バイト。RUN で E8h にする
CTYPESTK     =   0x77E8 ; 制御構造（FOR など）1 段ごとの大きさ。FOR では 12h（18）が入った
FIXVAR       =   0x7800 ; 変数 A〜Z。1 個 8 バイトで、7800h が Z、78C8h が A
CASTIME      =   0x78D0 ; 11 ピンの信号の時間の表。起動時に頁 1 の FB14h が FB23h から写す。テープ（CAS:）用と考えられる
TXSTEP       =   0x78E3 ; TEXT の行番号の増分（既定 10）。BFC1h が入れる
OPENFL       =   0x78E5 ; 開いているファイルの印（OPEN が 77ACh の値を重ねる）。ほかのビットを通信と装置の処理が使う
IOBUFP       =   0x78E7 ; 入出力のバッファの番地（ふだん 7B00h）
IOBUFN       =   0x78E9 ; 入出力のバッファの大きさ（100h など。頁 1 の F274h）
SIOSTAT      =   0x78EC ; 送受信の状態のビット。受信では bit 7 で終わりを知らせる
SIOBAUD      =   0x78ED ; 通信の速さ（既定 4 = 1200 ボー）
SIOFORM      =   0x78EE ; 通信の形（既定 82h）。bit 2 と bit 0 で行の終わりのコードを決める
SIOEOF       =   0x78EF ; ファイルの終わりのコード（既定 1Ah）
KEYOPT       =   0x78F0 ; キー入力の設定のビット。bit 1 が 1 だと自動電源オフをしない。bit 3 が 1 だとフック 78FAh を呼ばない。bit 4、5 は 11 ピンとのやりとり（§10.…
RPTDLY       =   0x78F1 ; オートリピートが始まるまでの数（既定 50h）
RPTINT       =   0x78F2 ; オートリピートの間の数（既定 08h）
APOCNT       =   0x78F4 ; 自動電源オフまでのタイマの回数（既定 069Eh）
HOOKSIO      =   0x78F7 ; フック。通信の処理（9022h）から JP で入る。ふだん RET
HOOKCHR      =   0x78FA ; フック。キーコードを文字に直す処理（8D3Ah）の 8D42h が CALL する。78F0h の bit 3 が 1 なら呼ばない。ふだん RET
HOOKKEY      =   0x78FD ; フック。キーを待つ処理（88C4h）が呼ぶ。ふだん RET
CURPAGE      =   0x7900 ; 今 C000h に見えている頁の番号
CPSKNA       =   0x7901 ; インジケータのビット。bit 1 が CAPS、bit 2 がカナ
MODEFLAG     =   0x7902 ; インジケータとモードのビット。bit 3 が 1 なら TEXT の処理中で、ファイルの処理は TEXT の領域を使う
YLINES       =   0x790D ; 表示開始ライン（0〜7。8 倍が点の数）
FILECNT      =   0x790E ; ファイルを探すときの番号（見つけた順に 1、2、…）
FNAMEFL      =   0x790F ; ファイル名を読むときの印。bit 5 で * を許し、bit 7 は名前、bit 6 は拡張子に * があった印
FILEPTR      =   0x7911 ; 今のファイルの見出しの番地。探す処理（頁 4 の C683h）が書く
CURX         =   0x7920 ; カーソルの桁（0〜23）
CURY         =   0x7921 ; カーソルの行（0〜5）
SIOTEXT      =   0x792F ; bit 0 = 1 で行番号を付けない（line number = no）。bit 7 は画面の 9 番目の項目 option が使う（画面には出ない）
USERHI       =   0x7930 ; 機械語の場所（USER）の下の端の上位バイト。ふだん 0。モニタの USER の表示が [7FFEh] と比べる
PORT13       =   0x7932 ; 起動時に読んだポート 13h の値。bit 7 でカナの有無を分ける
BPFLAG       =   0x7933 ; BP を書き込んだ印（bit 0〜3 が 1〜4 番目）
BPADR        =   0x7934 ; BP の番地（4 つ）
GOSUBSTK     =   0x7950 ; GOSUB の戻り先の表。1 段 2 バイトで 10 段
KEYST        =   0x7965 ; キー入力の状態のビット。キーの処理が bit 1〜4 を消したり立てたりする
INKEY1       =   0x7966 ; INKEY$ で読んだキーコード。同時押しは 52h
TXTTOP       =   0x7973 ; TEXT の領域の始まり（FFh の印の場所）
TXTEND       =   0x7975 ; TEXT の領域の終わり（FFh の印の場所）
RPTCNT       =   0x797E ; オートリピートの数えの残り
CALLIX       =   0x79B5 ; BASIC が読んでいる位置。CALL などが IX をここに控える
BPSAVE       =   0x79BE ; BP の番地にあった元のバイト
PASSWD       =   0x79C0 ; パスワード。PASS 命令（頁 14 の D193h）と頁 1 の E951h が使う
BASFL        =   0x79D9 ; BASIC の状態のビット。bit 4 はパスワードが掛かっている印と考えられる（SAVE、LOAD、PASS が見る）
BASSTART     =   0x79E1 ; BASIC のプログラムの始まり（FFh の印の場所）
BASEND       =   0x79E3 ; BASIC のプログラムの終わり（FFh の印の場所）
WAITVAL      =   0x79E5 ; WAIT の値
CURCHR       =   0x79E8 ; カーソルの所の文字。点滅のときに書き戻す
CSTKPTR      =   0x79F3 ; 制御構造のスタック（7AA6h〜7AFFh）の位置の下位バイト。RUN で A6h
GSTKPTR      =   0x79F4 ; GOSUB の表（7950h〜）の位置の下位バイト。RUN で 50h、1 段ごとに 2 増える
VSTKPTR      =   0x79F5 ; 値のスタックの次の場所（7A00h + 値）
OSTKPTR      =   0x79F6 ; 演算子のスタックの次の場所（7A00h + 値）
STRPTR       =   0x79F7 ; 文字列の作業場所の次の場所（7E00h + 値）
VARBTM       =   0x79FC ; 変数の領域の下の端（空きの上の端）。何も無いとき 7700h
DATAPTR      =   0x79FE ; READ が次に読む DATA の場所。RUN で [79E1h] + 3（最初の行の長さのバイト）に戻す（BASIC インタプリタ）
OPSTK        =   0x7A00 ; 演算子のスタック
VALSTK       =   0x7A10 ; 値のスタック
BPCOUNT      =   0x7A27 ; BP の回数（BP 番地-回数）
BPLEFT       =   0x7A2B ; 回数の残り
CALLINE      =   0x7A60 ; 最後の計算の結果の行（24 文字）。数を文字列に直す処理（BF85h）が右寄せで書く。12+3 の後に右詰めで 15. が入っていた
CASSUM       =   0x7A6A ; 検査値（1 のビットの数を 16 ビットで数えたもの）
RADDEG       =   0x7A78 ; 角度の換算の定数（180 ÷ π）。起動時に頁 1 の C281h から写す
STMTPTR      =   0x7AA0 ; 実行中の文の場所
CONTPTR      =   0x7AA2 ; CONT で続ける場所
ERRPTR       =   0x7AA4 ; エラーが起きた場所
CTLSTK       =   0x7AA6 ; 制御構造（FOR、REPEAT、WHILE、SWITCH）のスタック。FOR は 1 段 18 バイトで、先頭 2 バイトが変数の番地。STAT（頁 4）は同じ場所を別の作業に使う
MONEADR      =   0x7AE2 ; E の画面の番地とカーソル。始めは 00F0h
U1BUF        =   0x7B00 ; 受信バッファ（受けた値を 2 バイトずつ書く）、入出力のバッファ。モニタの表示の組み立てや、RAM-FILE-BACKUP のポインタの控え（7B00h〜7B05h）にも使う
INBUF        =   0x7C00 ; 入力の行のバッファ（直接入力やプログラムの行の編集）。カーソルの所の文字は 7C00h + 桁
LINEBUF      =   0x7D00 ; 入力の行を中間コードに直した結果を置く場所（頁 0 の 96E7h、9893h）
INKEY2       =   0x7E00 ; INKEY$ で読んだ文字の ASCII。§10.5
FNAME        =   0x7E00 ; ファイル名（8 文字 + 拡張子 3 文字）を組み立てる場所。7E0Ch〜7E16h は比べる相手の名前（§10.7）
MONSADR      =   0x7ED6 ; S の次の番地。始めは 00FFh
MONDADR      =   0x7EDA ; D の次の番地。始めは 00F0h
VARNM        =   0x7F0A ; 読んだ変数名の 2 バイト
R0           =   0x7F10 ; 数のレジスタ R0（8 バイト）。計算の処理の中心
R1           =   0x7F18 ; 数のレジスタ R1。2 バイトの値の受け渡しにも使う
R2           =   0x7F20 ; 数のレジスタ R2。OFF が 7F20h〜7F27h に目印を書く（§10.9）
R3           =   0x7F28 ; 数のレジスタ R3。行番号などの作業にも使う
FPFLAG       =   0x7F31 ; 4 つの場所それぞれの印のビット（bit 0 が R0、bit 1 が R1、bit 2 が R2、bit 3 が R3）
VARFLAG      =   0x7F33 ; 変数の種類のビット
ERRNO        =   0x7F34 ; エラーの番号の作業。エラーの処理が 10h、20h などを書く
RUNFLAG      =   0x7F35 ; 実行の状態のビット（19.6）
EXEFLAG      =   0x7F36 ; 実行の印のビット（19.6）
SAVEIX       =   0x7F38 ; BASIC が読んでいる位置（IX）の控え
NEXTPTR      =   0x7F3A ; 実行中の行の、長さのバイトの番地。行 10 の実行中に [79E1h] + 3 だった
FILETOP      =   0x7FFE ; ファイルの領域の始まり（USER の終わり + 1）。起動時と RAM の初期化で 0100h

;=====================================================================
; 4. 頁 1〜21 の中のルーチン
;
; C000h〜FFFFh は頁を切り替えて見る場所なので、ここの番地はその頁を選んで
; いるときだけ正しく、そのまま CALL しても呼べません。頁をまたぐ呼び出しの
; ルーチン（FARCALLX、BB3Bh）を使い、CALL の直後に頁番号（1 バイト）と
; 番地（2 バイト）を置きます。戻る先はデータの後ろではなく、その 6 バイトを
; 含むルーチンを呼んだ所なので、小さなルーチンにして CALL します。例:
;
;           CALL  TOADDR        ; ここへ戻る
;           ...
;   TOADDR: CALL  FARCALLX      ; 頁を選んで飛ぶ（93CBh の FARCALL でもよい）
;           DB    2             ; 頁 2
;           DW    0FF2Bh        ; 頁 2 の FF2Bh（文字列を数にする）
;
; 頁の切り替えのしくみは 9 章 §9.2 と 17 章 §17.1 にあります。
; 1〜3 の部と名前がぶつかるもの、BASIC のキーワードと同じ名前のものは入れていません。
;=====================================================================

; 頁 1
COLDSTART    =   0xC000 ; 冷えた状態からの起動
RESTART1     =   0xC0CC ; 再起動（頁 0 の BFF4h から）
B_LIST       =   0xC8C8 ; BASIC の LIST 命令の処理
B_LPRINT     =   0xCAB1 ; BASIC の LPRINT 命令の処理
B_PRINT      =   0xCC33 ; BASIC の PRINT 命令の処理
B_LNINPUT    =   0xCE7D ; BASIC の LNINPUT 命令の処理
B_INPUT      =   0xCE85 ; BASIC の INPUT 命令の処理
KWINDEX      =   0xD007 ; 先頭の文字 A〜Z ごとに、KWTABLE の中の始まりの番地（2 バイト × 26）。その文字で始まる語が無ければ 0000h
KWBYCODE     =   0xD03B ; コード 00h〜FFh ごとに、KWTABLE の中の名前の番地（2 バイト × 256）。LIST で文字に戻すときに使う
KWTABLE      =   0xD23B ; 名前の表。1 語は「長さ 1 バイト、名前、コード 1 バイト」。先頭の文字ごとにまとまり、まとまりの間に 00h が入る
KWENDX       =   0xD5C0 ; ENDIF と ENDSWITCH の 2 語だけの表。同じ形
DETOKEN      =   0xD860 ; 行を文字に戻す（推定）
CRUNCH       =   0xD8FB ; 1 行を中間コードに変える
CRUNCH0      =   0xD904 ; 入力行を中間コードにする（推定）
KWMATCH      =   0xDCBF ; 打った文字に合うキーワードを表から探す
B_NEW        =   0xDF36 ; BASIC の NEW 命令の処理
B_DIM        =   0xDF92 ; BASIC の DIM 命令の処理
B_TRON       =   0xE037 ; BASIC の TRON 命令の処理
B_TROFF      =   0xE03D ; BASIC の TROFF 命令の処理
B_RENUM      =   0xE043 ; BASIC の RENUM 命令の処理
B_DELETE     =   0xE3E9 ; BASIC の DELETE 命令の処理
B_LLIST      =   0xE488 ; BASIC の LLIST 命令の処理
PRTCONV      =   0xE6FF ; 文字を CE-126P の文字に置き換える。20h 未満、7Fh〜9Fh などは空白、0 と O は別のコードにする
PRTCRLF      =   0xE75A ; 0Dh、0Eh を送る（行送り）
PRTBYTE      =   0xE766 ; 1 バイトを送る（XOUT = 0）
PRTDEV       =   0xE7EE ; 機器のコードを送る（XOUT = 1）
PRTACKH      =   0xE87F ; ACK を 2 回見て、どちらも 1 なら キャリー = 0
PRTACKL      =   0xE893 ; ACK を 2 回見て、どちらも 0 なら キャリー = 0
PRTWAIT      =   0xE8D0 ; 約 2 ms の待ち（E8CAh は 3 回で約 6 ms）
B_BLOAD      =   0xE8E3 ; BASIC の BLOAD 命令の処理
B_BSAVE      =   0xEAAA ; BASIC の BSAVE 命令の処理
B_OPEN       =   0xF6C1 ; BASIC の OPEN 命令の処理
B_CLOSE      =   0xF8D7 ; BASIC の CLOSE 命令の処理

; 頁 2
NUMSUB       =   0xC4D7 ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMADD       =   0xC4DA ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMMUL       =   0xC551 ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMDIV       =   0xC5CB ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
OPPRIO       =   0xDCAA ; 演算子の優先順位を返す
NUMIN        =   0xE073 ; 文字の数を 8 バイトの数にする
STR2NUM      =   0xE078 ; 文字列を数にする（BE4Dh）
INT2NUM      =   0xE160 ; 16 ビットの整数を数にする
VARREF       =   0xE1C2 ; 変数名を読んで場所を求める（頁 0 の BEA1h から）
VARNAME      =   0xE2DC ; 変数名を読んで 7F0Ah、7F0Bh、7F33h を作る
VARSRCH      =   0xE37A ; 変数の領域から変数を探す
DOOP         =   0xE4EA ; 演算子のスタックの一番上を 1 つ計算する
LINEARG      =   0xE6DC ; 飛び先（行番号、ラベル）を読む
B_RUN        =   0xE768 ; BASIC の RUN 命令の処理
B_GOTO       =   0xE7CF ; BASIC の GOTO 命令の処理
B_GOSUB      =   0xE808 ; BASIC の GOSUB 命令の処理
B_RETURN     =   0xE829 ; BASIC の RETURN 命令の処理
B_RESTORE    =   0xE841 ; BASIC の RESTORE 命令の処理
B_READ       =   0xE863 ; BASIC の READ 命令の処理
B_CONT       =   0xE8FE ; BASIC の CONT 命令の処理
B_LOCATE     =   0xE930 ; BASIC の LOCATE 命令の処理
B_CLS        =   0xE987 ; BASIC の CLS 命令の処理
B_END        =   0xE9AE ; BASIC の END 命令の処理
B_WAIT       =   0xE9C2 ; BASIC の WAIT 命令の処理
B_DATA       =   0xE9F1 ; BASIC の DATA 命令の処理
B_RANDOMIZE  =   0xEA26 ; BASIC の RANDOMIZE 命令の処理
LINESRCH     =   0xEAC6 ; 行番号の行を探す
LBLSRCH      =   0xEB2D ; ラベルの行を探す
B_REM        =   0xEC11 ; BASIC の REM 命令の処理
B_LET        =   0xEC2B ; BASIC の LET 命令の処理
INTBYTE      =   0xED84 ; R0 を 0〜255 の整数にして 7F18h へ（頁 0 の BD5Ah から）
INTWORD      =   0xED90 ; R0 を 0〜65535 の整数にして 7F18h へ（頁 0 の BF37h から）
B_STOP       =   0xEEA4 ; BASIC の STOP 命令の処理
B_RADIAN     =   0xEEAB ; BASIC の RADIAN 命令の処理
B_GRAD       =   0xEEAF ; BASIC の GRAD 命令の処理
B_DEGREE     =   0xEEB3 ; BASIC の DEGREE 命令の処理
B_CLEAR      =   0xEEC2 ; BASIC の CLEAR 命令の処理
NUM2STR      =   0xEF25 ; 数を文字列にする（PRINT 用 BE3Bh、STR$ 用 BF85h）
NUM2STRS     =   0xEF33 ; 数を文字列にする（PRINT 用 BE3Bh、STR$ 用 BF85h）
B_ON         =   0xF243 ; BASIC の ON 命令の処理
GETXY        =   0xF627 ; (x,y) を読む（BC3Ah。頁 13、14）
B_OUT        =   0xFA10 ; BASIC の OUT 命令の処理

; 頁 3
MENUKEY0     =   0xC456 ; メニューでキーを待つ（モードのキーは頁 0 へ渡す）
TEXTMODE     =   0xC9C4 ; TEXT モードへ（頁 15 の D4FDh）
STATMODE     =   0xD5A8 ; STAT モードへ（BCBEh）
CASLSTART    =   0xD610 ; CASL
B_MON        =   0xEE39 ; BASIC の MON
MONUSER      =   0xEF61 ; USER
MONSET       =   0xF069 ; S
MONDUMP      =   0xF12E ; D
MONPRT       =   0xF2FC ; P
MONGO        =   0xF305 ; G
MONREAD      =   0xF31B ; R
MONWRITE     =   0xF39D ; W
MONEDIT      =   0xF536 ; E
CONTRAST     =   0xFE05 ; コントラストの画面

; 頁 4
B_FILES      =   0xC033 ; BASIC の FILES 命令の処理
FILELIST     =   0xC07B ; ファイルの一覧を作る（BDD5h）
B_SAVE       =   0xC28B ; BASIC の SAVE 命令の処理
FNAMEIN      =   0xC3B1 ; IX の所からファイル名を読み、7E00h〜7E0Ah に組み立てる
FNCMP        =   0xC4A1 ; 7E00h と 7E0Ch の 11 バイトを比べる。同じなら Z = 1
ISTEXT       =   0xC4B1 ; 7902h の bit 3 を調べる。TEXT の処理中なら Z = 0
B_KILL       =   0xC4CB ; BASIC の KILL 命令の処理
FILEALLDEL   =   0xC53C ; 全ファイルを消す（BDC3h）
B_LOAD       =   0xC575 ; BASIC の LOAD 命令の処理
FSIZE        =   0xC5E6 ; 読み込むファイルと今の領域の大きさを比べ、あける量か詰める量を求める
CURAREA      =   0xC62F ; 今の領域（BASIC か TEXT）の始まりを DE、終わりを HL に入れる。BC には見出しの大きさ（BASIC は印を足した 26h、TEXT は 22h）を入れる
B_LFILES     =   0xC649 ; BASIC の LFILES 命令の処理
FNEXT        =   0xC683 ; 次のファイルへ進む（§20.5）
BASEN        =   0xC743 ; BASE-n を始める
BRKPOINT     =   0xD29C ; モニタのブレークポイント（BCD0h）
ROMAKANA     =   0xDC8B ; ローマ字かな変換

; 頁 5
ASMSTART     =   0xC000 ; アセンブラのメニュー（< Asm Display Print >）。user area=、work area= を出す（文字列は E724h）
ASMERR       =   0xE646 ; エラーの番号から文を選んで出す
ASMSELECT    =   0xFF00 ; Assembler Casl Pic の選択（§22.1.1）

; 頁 7
OLDCHECK     =   0xC000 ; 別の検査。頁 0 の BCA9h → 9602h → 94C0h（頁 7）→ FFF9h

; 頁 8
C_START      =   0xC000 ; C モードの起動
C_MENU       =   0xC01B ; メニューへ戻る（BREAK のときも）
C_TRACE      =   0xCD15 ; トレースの 1 行表示
C_LIBCALL    =   0xD109 ; ライブラリ関数を呼ぶ（7C47h = 番号 1〜89）
C_MALLOC     =   0xDE56 ; malloc
C_FREE       =   0xDECF ; free

; 頁 9
C_RUN        =   0xC000 ; 中間コードを実行する。終わると 7C03h = エラー番号
C_VARFIND    =   0xF666 ; 変数を探す

; 頁 10
CLIBNAMEP    =   0xF6D9 ; 名前への番地（2 バイト、下位が先）が 89 個。名前の ABC 順
CLIBNAME     =   0xF78B ; 名前の文字列（00h で終わる）が 89 個
CLIBPROTO    =   0xF9C4 ; 形の表への番地が 89 個。並びは CLIBNAMEP と同じ

; 頁 13
ED_BS        =   0xC000 ; BS
ED_DEL       =   0xC01D ; カーソルの文字を消す
ED_REDRAW    =   0xC1C5 ; 行の再表示
B_LINE       =   0xC308 ; BASIC の LINE 命令の処理
B_CIRCLE     =   0xC8C5 ; BASIC の CIRCLE 命令の処理
B_PAINT      =   0xD614 ; BASIC の PAINT 命令の処理
ED_INS       =   0xD8CC ; 挿入モードの切り替え
ED_CHAR      =   0xD8E3 ; 1 文字を入力行へ（挿入モードなら空ける）
ED_STR       =   0xD90E ; 複数文字を入力行へ
ED_TAB       =   0xD947 ; 0Ah

; 頁 14
B_IF         =   0xC000 ; BASIC の IF 命令の処理
B_ELSE       =   0xC0C9 ; BASIC の ELSE 命令の処理
B_ENDIF      =   0xC12E ; BASIC の ENDIF 命令の処理
CSTKCHK      =   0xC173 ; 制御のスタックに A バイトの空きがあるか
CSTKTOP      =   0xC19D ; 制御のスタックの一番上の種類を返す
CSTKPUSH     =   0xC1B4 ; A バイト積み、種類のスタックに A を書く
CSTKPOP      =   0xC1CB ; A バイト下ろす
B_WHILE      =   0xC1FA ; BASIC の WHILE 命令の処理
B_WEND       =   0xC25A ; BASIC の WEND 命令の処理
B_REPEAT     =   0xC2E1 ; BASIC の REPEAT 命令の処理
B_UNTIL      =   0xC300 ; BASIC の UNTIL 命令の処理
B_SWITCH     =   0xC33A ; BASIC の SWITCH 命令の処理
B_CASE       =   0xC449 ; BASIC の CASE 命令の処理
B_DEFAULT    =   0xC47E ; BASIC の DEFAULT 命令の処理
B_ENDSWITCH  =   0xC4B3 ; BASIC の ENDSWITCH 命令の処理
B_ERASE      =   0xC56A ; BASIC の ERASE 命令の処理
B_FOR        =   0xC62B ; BASIC の FOR 命令の処理
B_NEXT       =   0xC710 ; BASIC の NEXT 命令の処理
B_GPRINT     =   0xC889 ; BASIC の GPRINT 命令の処理
B_PSET       =   0xC9B6 ; BASIC の PSET 命令の処理
B_PRESET     =   0xC9E7 ; BASIC の PRESET 命令の処理
B_GCURSOR    =   0xC9FB ; BASIC の GCURSOR 命令の処理
LCD_RDB      =   0xCA08 ; 液晶の 1 バイトを読む、書く（BC40h、BC46h）
LCD_WRB      =   0xCA38 ; 液晶の 1 バイトを読む、書く（BC40h、BC46h）
B_PIOPUT     =   0xCAE0 ; BASIC の PIOPUT 命令の処理
B_PIOSET     =   0xCB0F ; BASIC の PIOSET 命令の処理
U1TXB        =   0xCBA4 ; 71h の bit 0 と bit 2 が立つのを待って 72h に書く。65,536 回で諦める
U1PUTC       =   0xCBCB ; A を 1 文字送る（下の手順）
U1CTS        =   0xCC3A ; RS/CS のときだけ 63h の bit 3（CTS）を見る
U1PEEK       =   0xCCC3 ; 次の文字を取り出さずに見る。待たない
U1PEEKT      =   0xCD2C ; 次の文字を取り出さずに見る。時間切れまで待つ
U1GETC       =   0xCD7F ; 1 文字受ける。時間切れまで待つ
U1OPEN       =   0xCD94 ; 0038h に JP BC37h を書く。63h = 0、60h = 2、74h = 1、リセット、モードと速さを書き、誤りの印を消し、受信バッファを空にする。63h = 0 で…
U1CLOSE      =   0xCDD7 ; ファイルの終わりのコードを送り、Xon/Xoff なら XOFF（13h）を送る。送り終わるのを待ってから 63h = 0、ワークを 0、71h = 10h、18h = 0、60…
U1MODE       =   0xCE21 ; 78EDh から 70h、78EEh から 71h のモードを書く
U1RESET      =   0xCE89 ; 73h に 0、1、0 を書く
U1OFF        =   0xCE95 ; 74h = 1、U1RESET、74h = 0
PIN11_END    =   0xCEA0 ; 電源を切る前の 11 ピンの後始末
HEX_SAVE     =   0xCEA7 ; Intel HEX の受信と送信（モニタの R、W）
HEX_LOAD     =   0xCF7A ; Intel HEX の受信と送信（モニタの R、W）
B_BEEP       =   0xD07D ; BASIC の BEEP 命令の処理
BEEPN        =   0xD0EA ; D111h を DE 回繰り返す。音と音の間は少し休む。終わるとポート 18h の bit 7、6 を 0 にする
BEEP1        =   0xD111 ; 波を BC 回出す。1 回ごとにポート 1Fh の bit 7（ON）を見て、押されていれば キャリー = 1 で止める
B_PASS       =   0xD171 ; BASIC の PASS 命令の処理
B_POKE       =   0xD206 ; BASIC の POKE 命令の処理

; 頁 15
B_HDCOPY     =   0xC000 ; BASIC の HDCOPY 命令の処理
HARDCOPY     =   0xC061 ; 画面のハードコピー（キー操作と C から）
B_USING      =   0xC359 ; BASIC の USING 命令の処理
USING_CLR    =   0xC3B7 ; 書式を消す
USING_FMT    =   0xC3C3 ; 解釈する
TEXT_EDIT    =   0xC5FC ; Edit の主ループ（BE1Dh）
B_LCOPY      =   0xC959 ; BASIC の LCOPY 命令の処理
B_SPINP      =   0xD1AF ; BASIC の SPINP 命令の処理
B_SPOUT      =   0xD231 ; BASIC の SPOUT 命令の処理
TEXT_MENU    =   0xD4FD ; TEXT モードの入口とメニュー

; 頁 18
DMS_EDIT     =   0xC04D ; 数を度分秒の文字列にする（DMS$）
DMS_DISP     =   0xC1B6 ; 計算の結果を度分秒で表示する
DMS_CHK      =   0xC20F ; 度分秒にできるかの検査
TO_DMS       =   0xC26A ; 数を度分秒の数字に直す
DMS_IN       =   0xC307 ; 度分秒の入力を数にする（VDEG）
SHELL_INST   =   0xCE6C ; SHELL のイメージを写して実行する。入口は頁 0 の BB35h だけで、それを呼ぶ所が無い

; 頁 19
B_AUTO       =   0xC007 ; AUTO 命令
AUTO_NEXT    =   0xC0EA ; 次の行番号
AUTO_INIT    =   0xC1B3 ; AUTO の既定値
CALC_OP      =   0xC624 ; 796Dh の演算子で四則（手動計算）
X_PACK       =   0xC6B4 ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
X_UNPACK     =   0xC6D3 ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
Y_PACK       =   0xC6F9 ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
Y_UNPACK     =   0xC718 ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
OP_ADD       =   0xC742 ; + − * / ^
OP_SUB       =   0xC74E ; + − * / ^
OP_MUL       =   0xC75A ; + − * / ^
OP_DIV       =   0xC769 ; + − * / ^
OP_POW       =   0xC786 ; + − * / ^
FN_LN        =   0xC795 ; LN
FN_LOG       =   0xC79E ; LOG
FN_EXP       =   0xC7A7 ; EXP
FN_CUB       =   0xC7B0 ; CUB
FN_MDF       =   0xC7B9 ; MDF
FN_SQR       =   0xC7CB ; SQR
FN_SIN       =   0xC7D4 ; SIN
FN_COS       =   0xC7DD ; COS
FN_TAN       =   0xC7E6 ; TAN
FN_ASN       =   0xC7EF ; ASN
FN_ACS       =   0xC7F8 ; ACS
FN_ATN       =   0xC801 ; ATN
FN_FACT      =   0xC80A ; FACT
FN_HYP       =   0xC813 ; HSN〜AHT（7F0Ah の中間コードで選ぶ）
FN_TEN       =   0xC81F ; TEN
FN_RCP       =   0xC828 ; RCP
FN_SQU       =   0xC831 ; SQU
FN_CUR       =   0xC83A ; CUR
NUMIN_DMS    =   0xC890 ; 度分秒を許して／許さずに数を読む
NUMIN19      =   0xC89C ; 度分秒を許して／許さずに数を読む
FN_DMSS      =   0xCC24 ; DMS$

; 頁 20
PIC_ASM      =   0xC000 ; アセンブラ
PIC_DISASM   =   0xC338 ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PIC_READ     =   0xC355 ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PIC_LOAD     =   0xC68A ; ローダ。A = エラーの番号（0〜15h）
PIC_ERASE    =   0xC7AB ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PICON        =   0xCB99 ; 60h = 0 にし、つながりを確かめる（PICCHK）。CLK を 1、DATAOUT を 0、CP を 1 の順に出し、約 10 ms 待ってから、LOWBATT が 1 に…
PICOFF       =   0xCC02 ; CP、CLK、DATAOUT を 0 にし、15h を戻し、60h = 0
PICCMD       =   0xCC90 ; E の下位 6 ビットを、下位から 1 ビットずつ CLK と DATAOUT で送る
PICCHK       =   0xCDF3 ; DATAOUT を 1 にして、DATAIN が 1 になるかを見る（6 番と 7 番がつながっているか）

; 頁 21
IND_DRAW     =   0xC02B ; HL の表からインジケータを描く
IND_7901     =   0xC07A ; 7901h から
PIC_MENU     =   0xC258 ; PIC モードの入口
PIC_INIT     =   0xC356 ; 作業域の初期化（頁 1 の起動から）

; 終わり
