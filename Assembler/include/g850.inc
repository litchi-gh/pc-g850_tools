; g850.inc
; SHARP PC-G850 シリーズの ROM の呼び出し口、頁 0 の内部のルーチン、ワークエリア、
; 頁 1〜21 のルーチンの名前を、g850asm の EQU で並べたファイルです。
;
; 使い方:  INCLUDE "g850.inc"   （g850asm -I <このフォルダ> で探す場所に入れる）
;
; - 番地は、手元の ROM（PC-G850V 系、V1.02、22 頁）を読んで調べたものです。
;   PC-G850 / G850S やほかの版の ROM では、番地が違うかもしれません。
; - 根拠と細かい説明は docs/analysis の各章にあります（9 章 ROM のエントリ、
;   17 章 主なルーチン、8 章 ROM の頁ごとの中身、10 章 ワークエリア、18〜23 章）。
; - このファイルにあるのは番地と名前と短い説明だけで、ROM の中身は入れていません。
; - 名前は資料（ユーザーガイド、解析資料第 6 版）にあるもの（PUTCHR、PRINT など）の
;   ほかは、この資料で付けた名前です。
; - 「入」は呼ぶときに入れておくもの、「出」は戻ったときの値です。
;   壊すレジスタは 9 章を見てください。

;=====================================================================
; 1. ROM の呼び出し口（頁 0 の BC00h〜BFFFh）
;
; 機械語からは、この部の番地を CALL するのが安全です。表の中身は本当の処理へ
; 飛ぶ命令なので、処理そのものの番地を直接呼ぶより ROM の版の違いに強いと
; 考えられます。6 バイトの形のものは、頁を切り替えて呼び、元の頁に戻します
; （頁は 7900h の値を控えて戻すので、自分で頁を変えたときは 7900h もそろえる）。
; コメントの「→」の後は行き先（頁 n の…は、頁 n を選んで呼ぶ処理）です。
;=====================================================================

RFLOAD       EQU $BC01  ; → 頁 4 の F7D1h。Rfile の Load。790Eh 番目のデータファイルを TEXT に読み込む（TEXT は消える）
RFINIT       EQU $BC07  ; → 頁 4 の F1C4h。Rfile の Init。BC = 大きさでデータファイルを作る、作り直す
RFSAVE       EQU $BC0D  ; → 頁 4 の F6ECh。Rfile の Save。TEXT の全部の行をデータファイルに書く
ROPEN        EQU $BC13  ; → 頁 4 の F2ECh。データファイルを開く。B = 番号（2、3）、C = モード、HL = 名前 11 バイト
                        ;   入 B = 番号（2 か 3）、C = モード（1 = INPUT、2 = OUTPUT、3 = APPEND）、HL = 名前 11 バイト
                        ;   出 キャリー = 0、A = モード
RGETC        EQU $BC19  ; → 頁 4 の F42Ch。データファイルから 1 バイト読む。B = 番号 → A
                        ;   入 B = 番号
                        ;   出 キャリー = 0、A = バイト（0 なら Z = 1）。終わり（1Ah）では A = 1Ah で進まない
RPUTC        EQU $BC1F  ; → 頁 4 の F54Fh。データファイルへ 1 バイト書く。A = バイト、B = 番号
                        ;   入 A = バイト、B = 番号
                        ;   出 キャリー = 0
RCLOSE       EQU $BC25  ; → 頁 4 の F5DFh。データファイルを閉じる。B = 番号
                        ;   入 B = 番号
                        ;   出 キャリー = 0（開いていなくても）
REOF         EQU $BC2B  ; → 頁 4 の F696h。ファイルの終わりか（EOF 関数）。A = FFh で終わり
                        ;   入 B = 番号（INPUT で開いたもの）
                        ;   出 A = FFh で終わり、00h で続きあり
RLOF         EQU $BC31  ; → 頁 4 の F917h。残りのバイト数（LOF 関数）→ HL
                        ;   入 B = 番号
                        ;   出 HL = バイト数
INTENTRY     EQU $BC37  ; → B9B9h。割り込みの入口（0038h から来る）
GETCOORD     EQU $BC3A  ; → 頁 2 の F627h。(式,式) を読んで HL = x、DE = y にする
                        ;   入 IX
                        ;   出 HL = x、DE = y（−32768〜32767）、A = 次の文字。誤りは 10h、33h
LCDRDPT      EQU $BC40  ; → 頁 14 の CA08h。点 (HL, DE) を含む液晶のバイトを読む。A = ビット、C = バイト
                        ;   入 HL = x（0〜143）、DE = y（0〜47）
                        ;   出 キャリー = 0、A = その点のビット（1 << (y AND 7)）、C = 液晶のそのバイト。範囲の外ならキャリー = 1、A = 0
LCDWRPT      EQU $BC46  ; → 頁 14 の CA38h。点 (HL, DE) を含む液晶のバイトに B を書く
                        ;   入 HL = x、DE = y、B = 書くバイト
                        ;   出 無し。範囲の外なら何もしない（キャリーでは知らせない）
LCDOFF       EQU $BC4C  ; → 87C1h。液晶の表示を消す
EDROWCOL     EQU $BC4F  ; → B860h。入力の行の中の位置 A を、画面の行と桁（B、C）に直す
CURSET       EQU $BC52  ; → B8E6h。入力の行のカーソルの位置を 7920h に決め、カーソルを描く
EDVIEW       EQU $BC55  ; → B7BFh。入力の行のカーソルが画面に入るように表示の範囲を決める
EDFIXROW     EQU $BC58  ; → B93Ah。入力の行の行ごとの区切りの表を直す
CURRESTORE   EQU $BC5B  ; → B99Ah。カーソルの所に元の文字（または空白）を書き戻す
INSLN2       EQU $BC5E  ; → 868Bh。INSLN（BE65h）と同じ行き先
LISTNEXT     EQU $BC61  ; → 頁 1 の D7FDh。7F3Ah の行より後の行を、D+1 行目から画面に出す
                        ;   入 D
LINEOFPTR    EQU $BC67  ; → 頁 2 の F30Fh。7F3Ah の番地を含む行の先頭を返す（HL = IX = 7F3Ch）
                        ;   入 7F3Ah
                        ;   出 HL = IX = 7F3Ch = 行の先頭
BATCHK       EQU $BC6D  ; → 8E9Eh。電池を調べ、弱ければインジケータを点ける
BATTEST      EQU $BC70  ; → 8ED1h。電池を調べる。弱ければ キャリー = 1
                        ;   入 A = 待つ長さ（ROM は 0Fh を使う）
                        ;   出 電池が弱ければ キャリー = 1、十分なら キャリー = 0。A = 3
CHECKMENU    EQU $BC73  ; → 頁 6 の C002h。検査メニュー
LCDOFFPW     EQU $BC79  ; → 8E4Fh。液晶を消し、頁 14 の後始末をして電源を切る
INDDRAWT     EQU $BC7C  ; → 8553h。HL の 4 バイトの表からインジケータを描く
CASLMODE     EQU $BC7F  ; → 9614h。CASL を始める（頁 3 の D610h）
CFARCALL     EQU $BC85  ; → B1B9h。頁をまたぐ呼び出し（3 バイト形。C 言語の頁が使う）
TICKWAIT     EQU $BC8B  ; → 頁 3 の C509h。キーを離すのを待ち、タイマの合図を B 回待つ。キーで中止
                        ;   入 B = 待つ回数（0 なら 256 回）
                        ;   出 どちらでも キャリー = 1。待ち終えたときは B = 0、途中でキーを押したときは B ≠ 0、A = キーコード
MINIPUT      EQU $BC91  ; → 頁 2 の FB8Ch。11 ピンの 3 本（BUSY、DOUT、XOUT）に A の下位 3 ビットを出す
MINIGET      EQU $BC97  ; → 頁 2 の FB63h。11 ピンの 3 本（XIN、DIN、ACK）を読んで A の下位 3 ビットに返す
CMODE        EQU $BC9D  ; → 9608h。C 言語を始める（頁 8 の C000h）
BASENRUN     EQU $BCA3  ; → CALL A218h。内蔵の n 進計算の BASIC プログラムを読み込んで動かす（戻らない）
P7START      EQU $BCA9  ; → CALL 9602h。頁 7 の C000h へ（検査の繰り返しと見られる。呼ぶ所は無い）
ASMMENU      EQU $BCAC  ; → CALL 9AC0h。アセンブラのメニュー（頁 5 の FF00h）。戻らない
BASENMODE    EQU $BCAF  ; → CALL A210h。n 進計算へ（BCA3h の条件つきの入口）。戻らない
LPRTBYTE     EQU $BCB2  ; → 頁 2 の F98Dh。LPRT: のプリンタへ 1 バイト送る
EDITKEY4     EQU $BCB8  ; → 95F0h。頁 1 を選んで EDITKEY（B626h）を呼び、頁 4 に戻す
EDITLN4      EQU $BCBB  ; → 95FAh。頁 1 を選んで 9D59h（行を編集し直す）を呼び、頁 4 に戻す
STAT         EQU $BCBE  ; → 頁 4 の E82Fh。STAT モード
MENUKEY      EQU $BCC4  ; → 頁 3 の C468h。メニューのキー入力。モードのキーや OFF はここで片付ける
MENUKEY2     EQU $BCCA  ; → 頁 3 の C44Eh。MENUKEY と同じで、カナとキーワードのキーも扱う
MONBP        EQU $BCD0  ; → 頁 4 の D29Ch。モニタのブレークポイントの処理（A で選ぶ）
HALTOFF      EQU $BCD6  ; → 8E55h。ポートを止めて HALT で止まる（電源を切る）
CONSTCALC    EQU $BCD9  ; → A67Fh。RUN モードの計算の答えに定数計算を当てる（推定）
KEYRPTINI    EQU $BCDC  ; → 9D8Dh。オートリピートの数えを始めに戻し、7965h の bit 1 を立てる
SIORXT       EQU $BCDF  ; → 927Dh。11 ピンから 1 バイト受ける（待ち時間つき）
                        ;   出 時間切れで キャリー = 1、A = FFh
SIORXON      EQU $BCE2  ; → 910Ch。11 ピンから 1 バイト受ける（ポート 18h を設定してから）
                        ;   出 同上
SIORX        EQU $BCE5  ; → 9110h。11 ピンから 1 バイト受ける（いつまでも待つ）
                        ;   出 A = 受けた値。誤りは キャリー = 1（A = 0 は BREAK、1 はフレーム、2 はパリティ）
SIOOPEN      EQU $BCE8  ; → 8F0Ch。11 ピンを開く
                        ;   出 無し
SIOCLOSE     EQU $BCEB  ; → 8F2Ah。11 ピンを閉じる
                        ;   出 無し
SIOEOL       EQU $BCEE  ; → 9377h。(HL) に改行コード（78EEh で決まる）を書き、HL を進める
                        ;   出 bit 2 = 1 なら CR、bit 0 = 1 なら LF、どちらも 0 なら CR LF
CLRBAS       EQU $BCF1  ; → 頁 3 の D309h。BASIC DELETE OK? (Y) を聞く。消すのは呼んだ側
                        ;   入 A = 表示する行（0〜5）
                        ;   出 Y を押すと キャリー = 1、Z = 1。ほかのキーは キャリー = 0
CLRTXT       EQU $BCF7  ; → 頁 3 の D2F3h。TEXT DELETE OK? (Y) を聞く。消すのは呼んだ側
                        ;   入 A = 表示する行（0〜5）
                        ;   出 Y を押すと キャリー = 1、Z = 1。ほかのキーは キャリー = 0
GETCHR       EQU $BCFD  ; → 88C1h。キーを待って読む（キーコード）
                        ;   入 無し
                        ;   出 A = キーコード（ASCII ではない）
LDPSTR       EQU $BD00  ; → 86FAh。液晶から点の並びを読む
                        ;   入 HL、B、D = 行、E = 桁
                        ;   出 同上
REGOUT       EQU $BD03  ; → 頁 3 の F3EDh。全部のレジスタを表示してキーを待つ（RST 30h の行き先）
AOUT         EQU $BD09  ; → 頁 3 の F4A8h。A を表示し、16 進の入力を A に入れる
HLOUT        EQU $BD0F  ; → 頁 3 の F4B7h。HL を表示し、16 進の入力を HL に入れる
SIORECVS     EQU $BD15  ; → 8FF1h。11 ピンから文字列を HL へ受ける。終わりのコードで戻る
                        ;   出 HL = 最後に置いた次。DE が 0 になると キャリー = 1、A = 9
SIOBUFINIT   EQU $BD18  ; → 8F36h。受信のバッファ（7B00h）と 78ECh を空にする
                        ;   出 無し
CMTLDPRG     EQU $BD1B  ; → 頁 1 の E90Bh。カセットからプログラムを読む（CLOAD の本体）
CMTVFPRG     EQU $BD21  ; → 頁 1 の E971h。カセットのプログラムとメモリを比べる
CMTSVPRG     EQU $BD27  ; → 頁 1 の EAEDh。カセットへプログラムを書く（CSAVE の本体）
OFF          EQU $BD2D  ; → 頁 1 の 9502h（頁 1 を選んで）h。電源を切る
                        ;   出 戻らない
IND31OFF     EQU $BD33  ; → 94F2h。7903h の bit 1 を消してインジケータを描き直す
OFFCHK       EQU $BD36  ; → 8E78h。OFF キーの列を調べる（Z = 0 で押されている）
CURBLINK     EQU $BD39  ; → 9403h。カーソルの点滅を 1 段進める
MEMINS       EQU $BD3C  ; → 頁 4 の C1A8h。HL の位置に BC バイトのすき間を作り、境目の番地をずらす
                        ;   出 キャリー = 0。HL、BC、DE は残る。空きが足りないとエラー 60
HEXVAL       EQU $BD42  ; → 頁 2 の E0F0h。IX+1 からの 16 進の数字を数にして R0 へ
                        ;   入 IX = 先頭の数字の 1 つ手前（&H の H の所）。数字は 10 桁まで
                        ;   出 R0 = 数（覚える形）。IX = 最後の数字。1E10 以上はキャリー = 1、7F34h = 20h
BASWARM      EQU $BD48  ; → 9AA0h。SP を初期化して全部閉じ、BASIC の主ループへ（戻らない）
LPRTGR       EQU $BD4B  ; → 頁 1 の E6BCh。7F10h の 24 文字を記号を直して 1 行印字する
CLOSEALL     EQU $BD51  ; → 頁 1 の F9DAh。全部のファイルと装置を閉じる
KEY2CHRF     EQU $BD57  ; → 8D4Eh。キーコードを文字のコードに直す（英字は CAPS を見ない）
NUM2BYTE     EQU $BD5A  ; → 頁 2 の ED84h。R0 を 0〜255 の整数にする → A、HL、DE
                        ;   入 R0
                        ;   出 A = HL = DE = 値
FNCHK        EQU $BD60  ; → 頁 4 の C008h。A がファイル名に使える文字か。使えれば キャリー = 0
                        ;   入 A
                        ;   出 キャリー = 0 で使える
USINGOFF     EQU $BD66  ; → AE17h。USING の書式（79F8h〜79FBh）を消す
KILLALLQ     EQU $BD69  ; → 頁 3 の CD09h。ARE YOU SURE? (Y) を聞き、Y ならプログラムファイルを全部消す
LINE2ASC     EQU $BD6F  ; → 頁 1 の D860h。7F3Ah の行を文字に戻して 7C00h に作る
                        ;   入 7F3Ah
                        ;   出 A = 長さ
LPRTLINE     EQU $BD75  ; → 頁 1 の E5E5h。7C00h の行を 24 桁ずつ印字する
NEXTLINE     EQU $BD7B  ; → 頁 1 の E5C8h。7F3Ah を次の行へ進める。終わりなら キャリー = 1
                        ;   入 7F3Ah
                        ;   出 次が終わり（FFh）なら キャリー = 1（7F3Ah は変えない）
PRTACKWAIT   EQU $BD81  ; → 頁 1 の E8B2h。プリンタの ACK が 0 で落ち着くまで待つ
PIN11OFF     EQU $BD87  ; → 頁 1 の E86Bh。11 ピンの出力（BUSY、DOUT、XOUT）とポート 15h を下ろす
CMTSVTXT     EQU $BD8D  ; → 頁 1 の EC5Bh。TEXT をカセットへ書く
CMTLDTXT     EQU $BD93  ; → 頁 1 の ED08h。TEXT をカセットから読む
CMTVFTXT     EQU $BD99  ; → 頁 1 の ED04h。カセットの TEXT とメモリを比べる
TXT2BAS      EQU $BD9F  ; → 頁 1 の DDB8h。TEXT の行を中間コードにして BASIC のプログラムを作る
BAS2TXT      EQU $BDA5  ; → 頁 1 の DE54h。BASIC のプログラムを文字に戻して TEXT を作る
BASCLS       EQU $BDAB  ; → 頁 2 の E987h。CLS 文。画面を消し、カーソルを左上へ
                        ;   入 IX
                        ;   出 続きがあればエラー 10h
FLPREV       EQU $BDB1  ; → 頁 4 の C14Fh。ファイルの一覧のカーソルを上へ
FLNEXT       EQU $BDB7  ; → 頁 4 の C179h。ファイルの一覧のカーソルを下へ
FKILL        EQU $BDBD  ; → 頁 4 の C4CBh。プログラムファイルを消す（* を許す）
FKILLALL     EQU $BDC3  ; → 頁 4 の C53Ch。プログラムファイルを全部消す
MEMDEL       EQU $BDC9  ; → 頁 4 の C233h。HL から BC バイトを消して詰め、境目の番地をずらす
                        ;   出 同上
FSAVE        EQU $BDCF  ; → 頁 4 の C28Bh。BASIC か TEXT をプログラムファイルに保存する
FLIST        EQU $BDD5  ; → 頁 4 の C07Bh。ファイルの一覧の最初の 6 個を 7E00h に作る
FLOADN       EQU $BDDB  ; → 頁 4 の C562h。一覧で選んだプログラムファイルを読み込む
LPRT24       EQU $BDE1  ; → 頁 1 の E6AAh。7F10h の 24 文字を 1 行印字する
XCHGANS      EQU $BDE7  ; → A909h。R0 と 79C8h（前の答え）の 8 バイトを入れ替える
NUMSTR       EQU $BDEA  ; → A91Ch。R0 を左詰めの文字にして 7D00h から書く
                        ;   入 R0 = 数（覚える形）か文字列
                        ;   出 7D00h から文字。IY = 7CFFh + 文字数（IY は最後の文字を指す）
LINESHOW     EQU $BDED  ; → AF4Ch。入力の行（7CFFh から）を文字に戻して表示し直す
KEYSTINI     EQU $BDF0  ; → 94D9h。7965h を (7965h AND E0h) OR 1 にする
USINGREST    EQU $BDF3  ; → A943h。控えた USING の書式（79D2h）を 79F8h に戻す
LINEREDRAW   EQU $BDF6  ; → AE3Ah。入力の行を作り直して表示する
FILESMENU    EQU $BDF9  ; → 頁 3 の CC4Ah。プログラムファイルの一覧の画面（FILES）
LPRTINLN     EQU $BDFF  ; → 頁 1 の E644h。入力した中間コードの行を文字に戻して印字する
PLINEFLUSH   EQU $BE05  ; → AFFCh。印字の行バッファ（7938h）に残った文字を印字して空にする
ERRDISP      EQU $BE08  ; → A7CEh。ERROR nn（と行番号）を表示する
HEXSEND      EQU $BE0B  ; → 頁 14 の CEA7h。DE〜HL を Intel HEX で 11 ピンへ送る
HEXRECV      EQU $BE11  ; → 頁 14 の CF7Ah。Intel HEX を 11 ピンから受けてメモリへ書く
USINGRND     EQU $BE17  ; → 頁 2 の AAB8h（頁 2 を選んで）h。R0 を USING の小数部の桁数に丸める
TEXTEDIT     EQU $BE1D  ; → 頁 15 の C5FCh。TEXT エディタに入る
EDITKEY3     EQU $BE23  ; → 95D6h。頁 1 を選んで EDITKEY（B626h）を呼び、頁 3 に戻す
BASFLGCLR    EQU $BE26  ; → ADC6h。BASIC の実行の状態のビットをまとめて消す
PLINECLR     EQU $BE29  ; → B01Ch。印字の行バッファ（7938h）を空白にして数えを 0 にする
MODEKEY      EQU $BE2C  ; → 9A83h。A のモードのキーのコードで各モードへ移る
GETCHAR3     EQU $BE2F  ; → 95E0h。頁 1 を選んで GETCHAR（B490h）を呼び、頁 3 に戻す
APOFF        EQU $BE32  ; → 頁 1 の 94FBh（頁 1 を選んで）h。自動電源オフで電源を切る
PROMPT       EQU $BE38  ; → A967h。入力の行を空にし、次の行の左端に > を出す
FMTVAL       EQU $BE3B  ; → 頁 2 の EF25h。R0 を PRINT の形の文字にして 7D00h の行バッファへ書く
CLR7D00      EQU $BE41  ; → 94E4h。7D00h〜7DFFh を 0Dh で埋める
IND0OFF      EQU $BE44  ; → 949Ah。7901h の bit 0 を消してインジケータを描き直す
ANSSAVE      EQU $BE47  ; → A8C5h。計算の答えを 79A0h と 79C8h に控える
NEXTROW      EQU $BE4A  ; → A8A1h。次に書く画面の行を D に返す。下の端ならスクロールする
                        ;   入 無し。7923h（最後に使った行）を読む
                        ;   出 D = 次の行（7923h + 1）。6 になるときは SCROLL を呼んで D = 5、A = D
READNUM      EQU $BE4D  ; → 頁 2 の E078h。IX+1 からの 10 進の数字を数にして R0 へ
INKEY        EQU $BE53  ; → 89BEh。キーを 1 回調べる（待たない）
                        ;   入 無し。待たない
                        ;   出 キーがあれば キャリー = 1、A = キーコード。無ければ キャリー = 0、A = 0。複数のキーを同時に押していると A = 52h
KEY2CHR      EQU $BE56  ; → 8D70h。キーコードを文字のコードに直す
                        ;   入 A = キーコード（GETCHR などの戻り値）
                        ;   出 A = 文字のコード、B = 2 バイト目（キーワードのキーのとき）
GETCHAR      EQU $BE59  ; → B490h。キーを待って文字で返す（2ndF、カナ、キーワードを含む。頁 1 が要る）
                        ;   入 無し
                        ;   出 A = 文字のコード、B = 2 バイト目（FEh のとき）。7906h と 7907h にも置く
TOGGLEKEY    EQU $BE5C  ; → 9AD0h。2ndF、CAPS、カナなどの切り替えのコード（10h〜14h）を処理する
PUTCHRX      EQU $BE5F  ; → 843Ah。1 文字表示（文字コード 10h からをフォントで出す）
PUTCHR       EQU $BE62  ; → 8440h。1 文字表示
                        ;   入 A = 文字コード、D = 行（0〜5）、E = 桁（0〜23）
                        ;   出 無し。カーソルは動かず、スクロールもしない
INSLN        EQU $BE65  ; → 868Bh。D 行目に空行を入れる
ANSDISP      EQU $BE68  ; → A9D1h。RUN モードの計算の答えを表示する
EDPUTLN      EQU $BE6B  ; → B889h。入力の行の続きを、字下げしながら画面に出す
FINDLINE     EQU $BE6E  ; → 頁 2 の EABEh。R0 の行番号かラベルの行を探す
                        ;   入 R0、7F36h の bit 1（1 で先頭から）
                        ;   出 FINDLNUM と同じ
PNPTOGGLE    EQU $BE74  ; → 頁 1 の A1E6h（頁 1 を選んで）h。P↔NP（印字にも出す）を切り替える
FADDP        EQU $BE7A  ; → 頁 2 の C005h。R0 = R0 + R1（覚える形どうしの足し算）
                        ;   入 R0、R1（覚える形）
                        ;   出 R0
RETPOS       EQU $BE80  ; → 頁 14 の C6E7h。GOSUB の戻り位置を (DE) に書く
                        ;   入 IX、DE
USINGCLR     EQU $BE86  ; → 頁 1 の C47Ch。USING の書式があれば消す
PASSCHK      EQU $BE8C  ; → 頁 14 の D241h。パスワードで止める場合か（NZ）を調べる
                        ;   出 NZ なら呼んだ側がエラー 93 にする
INKEYCHR     EQU $BE92  ; → 8E1Eh。INKEY$ 用に、キーコードを文字のコードに直す
CLEARVAR     EQU $BE95  ; → 頁 2 の EEC2h。CLEAR 文。変数を全部消す
LOCVAR       EQU $BE9B  ; → 頁 2 の E1C6h。7F0Ah の名前の変数の場所を IY に返す
                        ;   入 名前
                        ;   出 IY = データの 1 バイト前。見つからなければ IY = HL = 0、Z = 1
GETVAR       EQU $BEA1  ; → 頁 2 の E1C2h。IX+1 から変数名を読み、場所を IY に返す
                        ;   入 IX、7F33h
                        ;   出 IY = データの 1 バイト前
USINGFMT     EQU $BEA7  ; → 頁 15 の C3C3h。R0 の文字列を USING の書式として読む
PRTINIT      EQU $BEAD  ; → 頁 1 の E671h。プリンタと手順を合わせる
PRTOPEN      EQU $BEB3  ; → 頁 1 の E658h。プリンタが使えるかを調べて手順を合わせる
FSQUARE      EQU $BEB9  ; → 頁 2 の C54Eh。R0 = R0 × R0（計算の形）
FSQR         EQU $BEBF  ; → 頁 2 の C658h。R0 = √R0（計算の形）
FINT         EQU $BEC5  ; → 頁 2 の CABEh。R0 = INT(R0)（覚える形）
FDIV         EQU $BECB  ; → 頁 2 の C5CBh。R0 = R1 ÷ R0（計算の形）
FMUL         EQU $BED1  ; → 頁 2 の C551h。R0 = R0 × R1（計算の形）
FSUB         EQU $BED7  ; → 頁 2 の C4D7h。R0 = R1 − R0（計算の形）
FADD         EQU $BEDD  ; → 頁 2 の C4DAh。R0 = R0 + R1（計算の形）
TOKENIZE     EQU $BEE3  ; → 頁 1 の D8FBh。IX+1 の文字の行を中間コードにして IY+1 へ書く
                        ;   入 IX、IY
                        ;   出 IX、IY = 終わり。長すぎると キャリー = 1（55h）
TOKNAME      EQU $BEE9  ; → 頁 1 の CFE1h。キーワードの番号 B から名前を探す（DE、B）
                        ;   入 B
                        ;   出 DE = 名前の番地（頁 1）、B = 長さ、A = 長さ。無ければ A = 0、Z = 1。HL を壊す
ARRELEM      EQU $BEEF  ; → 頁 2 の E3E0h。配列の要素の場所を IY に返す
                        ;   入 名前、79D0h、79D1h = 添え字
                        ;   出 IY = IX = 要素の 1 バイト前、A = 7F08h = 要素の大きさ。エラー 31h（無い）、32h（添え字が範囲外）、30h（DIM 中）
EVLEVEL      EQU $BEF5  ; → 頁 2 の DB58h。式の評価の状態（79F5h）を B に返す
                        ;   入 A
                        ;   出 2 つ目の添え字が続くかの判断に使う
SUBSCR       EQU $BEFB  ; → 頁 2 の E3B4h。R0 を 0〜255 の添え字にして (DE) に置く
                        ;   入 R0
                        ;   出 (DE) = 値
EVALVAR      EQU $BF01  ; → 頁 2 の DEA1h。式の評価の中の「変数を読む」所（外からは使えない）
                        ;   出 評価のループへ JP するので、外からは呼べない
BCDSHR       EQU $BF07  ; → 頁 2 の DC37h。DE からの C バイトの BCD を 1 桁右へずらす
CHKTYPE      EQU $BF0D  ; → 頁 2 の DDC3h。R0 が数なら キャリー = 1、文字列なら 0
FINDVAR      EQU $BF13  ; → 頁 2 の E37Ah。7F0Ah の名前の変数を探す（HL）
                        ;   入 名前
                        ;   出 見つかれば キャリー = 0、HL = IX = 項目の 2 文字目。無ければ キャリー = 1
GETVNAME     EQU $BF19  ; → 頁 2 の E2DCh。IX+1 から変数名を読んで 7F0Ah に置く
                        ;   入 IX
                        ;   出 7F0Ah = 1 文字目、7F0Bh = 2 文字目（$ は +40h、( は +80h）、7F33h の bit 4 = 固定変数、bit 2 = 文字列…
LPRTCRLF     EQU $BF1F  ; → 頁 2 の FA04h。LPRT: のプリンタへ 0Dh 0Ah を送る
LPRTSTR      EQU $BF25  ; → 頁 2 の F973h。HL から B バイトを LPRT: のプリンタへ送る
SKIPSTMT     EQU $BF2B  ; → 頁 2 の E9F1h。文の終わり（: か 0Dh）まで IX を進める（DATA 文）
                        ;   入 IX
                        ;   出 IX = 終わりの手前
NUM2INT      EQU $BF31  ; → 頁 2 の ED9Ah。R0 を 7F32h の範囲の整数にする
                        ;   出 同上
NUM2WORD     EQU $BF37  ; → 頁 2 の ED90h。R0 を 0〜65535 の整数にする → HL
                        ;   入 R0
                        ;   出 HL = DE = 値、A = 下位バイト
ZEROFILL     EQU $BF3D  ; → 頁 2 の E3CAh。IY+1 から (7F08h) バイトを 0 で埋める
                        ;   入 IY、7F08h
                        ;   出 IY = 最後のバイト
NEWVARHDR    EQU $BF43  ; → 頁 2 の E3A1h。IY に新しい変数の名前を書き、79FCh を IY にする
                        ;   入 IY
                        ;   出 IY = 名前の 2 文字目
CHKVARMEM    EQU $BF49  ; → 頁 2 の E3BEh。IY がプログラムの終わりより上か（キャリー = 1 で空きあり）
                        ;   入 IY
                        ;   出 キャリー = 1 で空きあり。HL は残る
MUL16        EQU $BF4F  ; → 頁 2 の E443h。HL = BC × (7F0Ah)（16 ビット）
NUM2BYTE1    EQU $BF55  ; → 頁 2 の ED88h。R0 を 1〜255 の整数にする → A
                        ;   出 同上
FINDLNUM     EQU $BF5B  ; → 頁 2 の EAD2h。行番号 (7F18h) の行を先頭から探す
                        ;   入 7F18h
                        ;   出 HL = IX = 7F3Ah = 行の先頭、BC = 7F3Ch = 行番号。無ければ次に大きい行を指して キャリー = 1、40h
FINDLNUMHL   EQU $BF61  ; → 頁 2 の EAD6h。行番号 (7F18h) の行を HL の行から探す
                        ;   入 HL、7F18h
                        ;   出 同上
JUMPLINE     EQU $BF67  ; → 頁 2 の EBA5h。R0 の行を探して 7F3Ah をそこへ（GOTO の行き先）
                        ;   入 R0
                        ;   出 キャリー = 1 で無い
GETLNUM_A    EQU $BF6D  ; → 頁 2 の E6E7h。GETLNUM の、A を読んだ後の入口
                        ;   入 A、IX
                        ;   出 同上
GETLNUM      EQU $BF73  ; → 頁 2 の E6DCh。IX+1 から行番号かラベルを読む
                        ;   入 IX
                        ;   出 1Fh で始まる 2 進の行番号なら 7F18h = 行番号、A = 0。10 進の数字なら R0 = 数、A = FFh。ラベルなら R0 = 文字列。ほか…
SKIPLINE     EQU $BF79  ; → 頁 2 の EC11h。行の終わり（0Dh）まで IX を進める（REM 文）
                        ;   入 IX
                        ;   出 同上
NUM2LNUM     EQU $BF7F  ; → 頁 2 の ED7Dh。R0 を行番号（1〜65279）にする
                        ;   出 同上
FMTVAL2      EQU $BF85  ; → 頁 2 の EF33h。FMTVAL と同じ（7964h の bit 6 を消す）
USINGSAVE    EQU $BF8B  ; → 頁 15 の C3B7h。USING の書式を 79D2h に控えて消す
READNUM2     EQU $BF91  ; → 頁 2 の E073h。7F33h の bit 1 を消してから READNUM
TXTGROW      EQU $BF97  ; → 頁 3 の C8BAh。空きを全部 TEXT の後ろに回す
TXTSHRINK    EQU $BF9D  ; → 頁 3 の C8A7h。TEXT の後ろのすき間を詰める（TXTGROW の逆）
SIOSKIPC     EQU $BFA3  ; → 8FE1h。受けた文字のバッファから 1 文字捨てる
                        ;   出 無し
BATCHK2      EQU $BFA6  ; → 8E9Eh。BATCHK（BC6Dh）と同じ行き先
SIOPEEKC     EQU $BFA9  ; → 8FC9h。受けた文字のバッファの次の文字を見る（進めない）
                        ;   出 同上
SIOGETC      EQU $BFAC  ; → 8FA3h。受けた文字のバッファから 1 文字取る
                        ;   出 A = 文字、キャリー = 0。ファイルの終わりの後は キャリー = 1、A = FFh
SIOPUTB      EQU $BFAF  ; → 90F2h。11 ピンへ A を送る
                        ;   入 A
                        ;   出 BREAK で キャリー = 1、7F35h の bit 5 を立てる
SIOPUTS      EQU $BFB2  ; → 8FE7h。11 ピンへ HL からの文字列を 00h の手前まで送る
                        ;   出 HL = 00h の番地。途中で失敗すると キャリー = 1
BRKCHK       EQU $BFB5  ; → 8E91h。ON（BREAK）キーを調べる。押されていれば Z = 0
                        ;   出 Z = 0 で押されている
BASBOOT      EQU $BFB8  ; → 961Ah。BASIC の実行の準備をして主ループへ（起動のときに 1 回）
EVAL         EQU $BFBB  ; → 頁 2 の DA7Ch。IX+1 からの式を計算して R0 へ
                        ;   入 IX = 式の 1 バイト前。式は中間コードか文字で、0Dh か : で終わる
                        ;   出 R0 = 答え（数は覚える形、文字列は D0h の目印の形）。キャリー = 0。IX = 最後に使った文字。誤りはキャリー = 1、7F34h = コード
INITWORK     EQU $BFC1  ; → 882Fh。フック、キーの数え、自動電源オフの数を既定にし、0038h を書く
SIODEFAULT   EQU $BFC4  ; → 880Ch。通信の設定を既定に戻し、BFC1h へ続く
                        ;   出 無し
INITWORK2    EQU $BFC7  ; → 882Fh。BFC1h と同じ行き先
IND0ON       EQU $BFCA  ; → 9491h。7901h の bit 0 を立ててインジケータを描き直す
GETKEY       EQU $BFCD  ; → 8873h。キーを待って読む（キーコード）。自動電源オフも扱う
WRPSTR       EQU $BFD0  ; → 8728h。点の並びを液晶へ書く
                        ;   入 HL、B、D = 行、E = 桁
                        ;   出 HL = 最後のバイトの番地、E = 点の横位置（E × 6 + B）
LCDSTART     EQU $BFD3  ; → 87AAh。表示開始ラインを出して表示を点ける
LCDINIT      EQU $BFD6  ; → 8753h。液晶の初期化（コントラストを含む）
EDITLN3      EQU $BFD9  ; → 95E8h。頁 1 を選んで 9D59h（行を編集し直す）を呼び、頁 3 に戻す
EDCLREOL     EQU $BFDC  ; → AB96h。入力の行のカーソルから後ろを消す
EDITKEY      EQU $BFDF  ; → B626h。7906h の文字 1 つを入力の行に入れる（行の編集）
CLSPROMPT    EQU $BFE2  ; → A950h。画面を消し、左上に > を出す
CUROFF       EQU $BFE5  ; → AF9Eh。カーソルを消す（元の文字か空白を書き戻す）
INDDRAW      EQU $BFE8  ; → 8550h。インジケータを描く（7901h から）
SCROLL       EQU $BFEB  ; → 84EBh。画面を 1 行上へスクロール
PUTCHRS      EQU $BFEE  ; → 8738h。同じ文字を B 個表示
                        ;   入 A = 文字コード、B = 個数、D = 行、E = 桁
                        ;   出 DE = 最後に表示した位置
PRINT        EQU $BFF1  ; → 84BFh。文字列を表示
                        ;   入 HL = 文字列の番地、B = 文字数、D = 行、E = 桁
                        ;   出 HL = 最後に表示した文字の番地、DE = 最後に表示した文字の位置、C = スクロールした回数、B = 0
RESTART      EQU $BFF4  ; → 93BFh。再起動（頁 1 の FFFDh へ）
BASINIT      EQU $BFF7  ; → AD88h。BASIC の状態を初めに戻し、画面を消して > を出す
KEYSCAN      EQU $BFFA  ; → 89E8h。キーを 1 回走査

;=====================================================================
; 2. 頁 0 の内部のルーチン（8000h〜BBFFh）
;
; 注意: 呼び出し口の表を通さないので、ROM の版が違うと番地が違うかもしれません。
; 呼び出し口（1 の部）に同じ働きのものがあれば、そちらを使ってください。
; 呼び出し口と同じ名前が付いている行き先は、名前がぶつかるので入れていません。
; 頁 0 の処理の多くは、頁 1 が選ばれていることを前提にしています（17 章 §17.1）。
;=====================================================================

NUMCLR1      EQU $8010  ; R1 を 0 にし、R1 の符号を消す
NUMCLR2      EQU $801A  ; R2 を 0 にし、R2 の符号を消す
NUMCLR0      EQU $8024  ; R0 を 0 にする
NUMCLR0F     EQU $8029  ; R0 を 0 にする（符号はそのまま）
NUMONE1      EQU $803E  ; R1 を 1 にする
NUMMCLR1     EQU $8053  ; R1 の印と仮数を 0 にする
NUMMCLR2     EQU $8058  ; R2 の印と仮数を 0 にする
NUMMCLR3     EQU $805D  ; R3 の印と仮数を 0 にする
NUMMCLR0     EQU $8062  ; R0 の印と仮数を 0 にする
NUMECLR1     EQU $8073  ; R1 の指数を 0 にする（印と仮数は残す）
NUMECLR0     EQU $8078  ; R0
NUMR3R1      EQU $8083  ; R3 ← R1
NUMR1R3      EQU $8093  ; R1 ← R3
NUMR0R1      EQU $80A7  ; R0 ← R1
NUMR0R3      EQU $80BA  ; R0 ← R3
NUMR1R0      EQU $80CD  ; R1 ← R0
NUMR0R2      EQU $80DD  ; R0 ← R2
NUMR2R1      EQU $80F0  ; R2 ← R1（8 バイトだけ。印は移さない）
NUMR2R0      EQU $80F8  ; R2 ← R0
NUMR3R0      EQU $8108  ; R3 ← R0
NUMR1R2      EQU $811F  ; R1 ← R2
NUMR3R2      EQU $8132  ; R3 ← R2
NUMSWAP      EQU $8145  ; R0 と R1 を入れ替える
NUMUNPK2     EQU $816A  ; R0 と R1 を計算の形にする
NUMUNPK0     EQU $818A  ; R0 を計算の形にする
NUMPACK2     EQU $819E  ; R1 と R0 を覚える形に戻す
NUMPACK0     EQU $81AC  ; R0 を覚える形に戻す
NUMROUND     EQU $81BB  ; R0 を 10 桁に丸める
NUMNEG0      EQU $81E8  ; R0 の符号を変える
ST0_7A70     EQU $81F0  ; R0 を 7A70h へ
LD0_7A70     EQU $8222  ; 7A70h を R0 へ
NUMST0       EQU $822A  ; R0 を (DE) へ
NUMLD0       EQU $822C  ; (HL) の 8 バイトを R0 へ写し、計算の形にする
ST0_7A68     EQU $822E  ; R0 を 7A68h へ
LD0_7A68     EQU $8233  ; 7A68h を R0 へ
ST0_79A8     EQU $8238  ; R0 を 79A8h へ
LD0_79A8     EQU $823D  ; 79A8h を R0 へ
ST0_7A60     EQU $8242  ; R0 を 7A60h へ
LD0_7A60     EQU $8247  ; 7A60h を R0 へ
ST0_7998     EQU $824C  ; R0 を 7998h へ
LD0_7998     EQU $8251  ; 7998h を R0 へ
LD0_79C8     EQU $8256  ; 79C8h を R0 へ
ST1_7A70     EQU $825B  ; R1 を 7A70h へ
LD1_7A70     EQU $828D  ; 7A70h を R1 へ
ST1_7A68     EQU $8295  ; R1 を 7A68h へ
LD1_7A68     EQU $829A  ; 7A68h を R1 へ
ST1_7A60     EQU $829F  ; R1 を 7A60h へ
LD1_7A60     EQU $82A4  ; 7A60h を R1 へ
ST1_79A0     EQU $82A9  ; R1 を 79A0h へ
LD1_79A0     EQU $82AE  ; 79A0h を R1 へ
NUMST1       EQU $82B3  ; R1 を (DE) へ（822Ah の R1 版）
NUMLD1       EQU $82B5  ; (HL) の 8 バイトを R1 へ
NUMSHR1      EQU $82B7  ; R1
NUMSHR3      EQU $82BC  ; R3 の仮数を 1 桁右へ
NUMSHR0      EQU $82C1  ; R0 の仮数を 1 桁右へずらす（バイト 1 の下位 4 ビットからバイト 7 まで）
NUMZERO      EQU $82D2  ; R0 の仮数が全部 0 か（バイト 1 の下位 4 ビットとバイト 2〜7）
NUMNORM      EQU $82E9  ; R0 を正規化する
ERR20        EQU $834A  ; ERROR 20（番号は BCD）（あふれ） にして キャリー = 1
ERR10B       EQU $834E  ; ERROR 10（番号は BCD） にして キャリー = 1
ERR11        EQU $8352  ; ERROR 11（番号は BCD） にして キャリー = 1
ERR31        EQU $8356  ; ERROR 31（番号は BCD） にして キャリー = 1
ERR32        EQU $835A  ; ERROR 32（番号は BCD） にして キャリー = 1
ERR33        EQU $835E  ; ERROR 33（番号は BCD）（値が範囲の外） にして キャリー = 1
ERR40        EQU $8362  ; ERROR 40（番号は BCD） にして キャリー = 1
ERR00        EQU $8366  ; ERROR 0 にして キャリー = 1
ERR12        EQU $8369  ; ERROR 12（番号は BCD） にして キャリー = 1
ERR54        EQU $836D  ; ERROR 54（番号は BCD） にして キャリー = 1
ERR56        EQU $8371  ; ERROR 56（番号は BCD） にして キャリー = 1
ERR70        EQU $8375  ; ERROR 70（番号は BCD） にして キャリー = 1
ERR10        EQU $8379  ; エラー 10 にする
SETERR       EQU $837B  ; A の値（A は呼ぶ側で決める）
ERR50        EQU $8380  ; ERROR 50（番号は BCD） にして キャリー = 1
ERR55        EQU $8384  ; ERROR 55（番号は BCD） にして キャリー = 1
ERR60        EQU $8388  ; ERROR 60（番号は BCD）（メモリが足りない） にして キャリー = 1
ERR90        EQU $838C  ; ERROR 90（番号は BCD）（型が合わない） にして キャリー = 1
ERR91        EQU $8390  ; ERROR 91（番号は BCD） にして キャリー = 1
ERR93        EQU $8394  ; ERROR 93（番号は BCD） にして キャリー = 1
ERR94        EQU $8398  ; ERROR 94（番号は BCD）（ファイルが無い） にして キャリー = 1
ERR95        EQU $839C  ; ERROR 95（番号は BCD） にして キャリー = 1
ERR96        EQU $83A0  ; ERROR 96（番号は BCD） にして キャリー = 1
ERR97        EQU $83A4  ; ERROR 97（番号は BCD） にして キャリー = 1
ERR21        EQU $83A8  ; ERROR 21（番号は BCD）（0 で割った） にして キャリー = 1
ERR22        EQU $83AC  ; ERROR 22（番号は BCD）（計算できない値） にして キャリー = 1
ERR51        EQU $83B0  ; ERROR 51（番号は BCD） にして キャリー = 1
SWAPIX       EQU $83B4  ; IX と 7F38h を入れ替える
R1PTR        EQU $840B  ; R1（7F1Dh）にある番地から 1 引いて IX に入れる
R0PTR        EQU $8411  ; R0（7F15h）
NUMISSTR     EQU $842A  ; 79D8h の bit 4 が立っていれば キャリー = 1。そうでなければ 7F14h が D0h か比べる
LCDROW       EQU $8525  ; (A と 7) + B0h を出す（液晶の段を選ぶ命令）
LCDCMD       EQU $8529  ; A をポート 40h に出してから 852Bh で待つ
LCDWAIT      EQU $852B  ; 液晶の手が空くまで待つ
LCDSTLN      EQU $8549  ; 852Bh で待ってから、790Dh（表示開始ライン）を A に読む
LCDXY        EQU $870F  ; 行 D、桁 E の文字の左上を、次に書く所にする（段 = 790Dh + D、横 = E × 6）
LCDDLY       EQU $87B5  ; 256 × 144 回の空回り（液晶の初期化の間の待ち）
LCDSETLN     EQU $87DB  ; 40h + 790Dh × 8 をポート 40h に出す（表示開始ラインの命令）
LCDCOLH      EQU $87E6  ; A の上位 4 ビットを、横位置の上位を決める命令（10h + 上位）にする
CURSOR       EQU $87EF  ; D 行 E 桁にカーソルを描く。779Ah の bit 0 が 1 なら ROM の 8806h にある 6 バイトの点の並びを、0 なら文字 87h（四角）を出す
TICKCNT      EQU $899C  ; 7A9Ch〜7A9Dh の 4 桁の 10 進（BCD）を 1 増やす。キーが無い間、タイマの印ごとに呼ばれる
KEYBLINK     EQU $89AC  ; D を 7965h に書いて 9403h（カーソルの点滅）を呼び、7965h を D に読み直す
KEYSLEEP     EQU $8A5B  ; 休む。87DBh で液晶を整え、電池を調べ、78F0h の bit 2 が 0 なら全部の行を選んで EI と HALT。起きたら行を戻す。休む前にキーか割り込みの要因があれば休…
WAIT50       EQU $8AAD  ; 8ABCh を BC = 0050h で
WAIT14C      EQU $8AB6  ; 8ABCh を BC = 014Ch で
WAITBC       EQU $8ABC  ; BC を 0 まで 1 ずつ減らす
KEYHOOK      EQU $8D3A  ; 8D70h の前処理（上の説明）
MUL6         EQU $8E13  ; HL = A × 6（キーの表を引くため）
KEYASCII     EQU $8E1E  ; bit 7 を消したキーコードで、1 バイトの表を引く
REPINIT      EQU $8E34  ; 78F1h（リピートが始まるまで）を 797Eh に写す。AF は積んで戻す
REPNEXT      EQU $8E3D  ; 78F2h（リピートの間）を 797Eh に写す。AF は積んで戻す
AUTOOFFC     EQU $8E46  ; 78F0h の bit 1 が 0 なら BE32h（自動電源オフ）を呼ぶ。1 なら何もしない
BATIND       EQU $8E9E  ; 7903h の bit 0 が 0 のとき、8ED1h（A = 0Fh）で調べ、弱ければ 8EF3h で印を出す（BC6Dh、BFA6h の行き先）
BATONKEY     EQU $8EB0  ; 8EE9h で弱ければ B = 7Fh にする（ON を押したときの処理）
BATCHKC      EQU $8EBC  ; 8EE9h で弱ければキャリー = 1 で戻る。そうでなければ 8E9Eh と同じことをして キャリー = 0
BATPORT      EQU $8EE9  ; ポート 1Dh の bit 0 を少し間をおいて 2 回読む
BATON        EQU $8EF3  ; 7903h の bit 0 を立てる、消す。インジケータを描き直す
BATOFF       EQU $8F00  ; 7903h の bit 0 を立てる、消す。インジケータを描き直す
SIOGETLN     EQU $8F46  ; 1 行を 7B00h に受ける（下の説明）
SIOHALFBIT   EQU $92EA  ; 速さに合わせた BC で WAITBC を呼ぶ。半ビットの待ち
SIOBITW      EQU $9352  ; SIOHALFBIT を 2 回。1 ビットの送受信のループと合わせて 1 ビットになる
SIOCWAIT     EQU $9393  ; 8ABCh（BC = 20h）を 777Bh の下 2 ビットの回数
WAITA        EQU $93AA  ; 8ABCh（BC = 20h）を A 回
COLDST       EQU $93AD  ; 冷えた状態からの起動。IM 1、DI、ポート 19h に 1、ポート 15h の bit 6 を 0 にして、頁 1 の FFFAh（C000h）へ
FARCALL      EQU $93CB  ; 頁をまたぐ呼び出し。表の 120 個も使う
FARRET       EQU $93F1  ; 頁をまたぐ呼び出しの戻り
SELP1        EQU $94A1  ; 頁 1 を選ぶ（7900h とポート 69h）
SELP2        EQU $94AC  ; 頁 2 を選ぶ（7900h とポート 69h）
SELP3        EQU $94B1  ; 頁 3 を選ぶ（7900h とポート 69h）
SELP4        EQU $94B6  ; 頁 4 を選ぶ（7900h とポート 69h）
SELP5        EQU $94BB  ; 頁 5 を選ぶ（7900h とポート 69h）
SELP7        EQU $94C0  ; 頁 7 を選ぶ（7900h とポート 69h）
SELP8        EQU $94C5  ; 頁 8 を選ぶ（7900h とポート 69h）
SELP13       EQU $94CA  ; 頁 13 を選ぶ（7900h とポート 69h）
SELP14       EQU $94CF  ; 頁 14 を選ぶ（7900h とポート 69h）
SELP15       EQU $94D4  ; 頁 15 を選ぶ（7900h とポート 69h）
CLRBUF       EQU $94E4  ; 7D00h〜7DFFh の 256 バイトを 0Dh で埋める（BE41h の行き先）
AUTOOFF      EQU $94FB  ; 9502h と同じだが、7F20h は A5h のまま（BE32h が頁 1 を選んで来る）
POWEROFF     EQU $9502  ; 9514h で目印を書き、7F20h を 5Ah にしてから、頁 1 の FF43h、FF55h の後始末を呼び、8E4Fh へ（BD2Dh が頁 1 を選んで来る）
OFFMARK      EQU $9514  ; 7F20h〜7F27h を A5h で埋める
B_CALL       EQU $9555  ; BASIC の CALL 命令
RUNMODE      EQU $961A  ; RUN モードの始まり。状態を初期化して、キーを読んで振り分ける輪（9668h）に入る
INPRESET     EQU $9D8D  ; 7965h の bit 1 が 0 なら、オートリピートの数えを入れ直して bit 1 を立てる
ENTERKEY     EQU $9D9D  ; ENTER の処理（行を中間コードにして実行するか、行として登録する）
FILLCR       EQU $9E9D  ; IY の次から、その 256 バイトの区切りの終わり（下位が FFh の所）までを 0Dh で埋める
LINENUM      EQU $9EFB  ; 入力の行（7C00h〜）の頭の数字を、6 桁まで BCD にして R0 のバイト 2〜4 に詰める。BASIC の行番号を打ったときの処理の入口
LINELEN      EQU $A0E4  ; HL の次から 0Dh までの長さを B に数える。1Fh の後ろの 2 バイトは飛ばして 3 と数える（BASIC の行の中の行番号の形）
EXSTMT       EQU $A27F  ; 文を 1 つ実行する
DISPCMD      EQU $A334  ; 命令の表を引く
GOCMD        EQU $A3CE  ; 表の頁を選んで処理へ飛ぶ
ENDSTMT      EQU $A3DB  ; 文の後。:、行の終わり、飛び先を扱う
DOLET        EQU $A47E  ; 英字で始まる文（代入、直接入力の計算）
NXTCHR       EQU $A620  ; 空白を飛ばして次の文字を読む
SKIPLBL      EQU $A62A  ; 次の文字が " なら閉じる " まで、* ならラベルの名前（英字と数字）の終わりまで飛ばす。その後に : があればもう 1 つ進む
ISALPHA      EQU $A671  ; A が A〜Z か
ISDIGIT      EQU $A678  ; A が 0〜9 か
ERRPRG       EQU $A763  ; ERROR nn IN 行番号 を表示
ERRNUM       EQU $A80C  ; 7F34h（エラーの番号、BCD）を 2 文字の数字にして (DE) へ書く。十の位が 0 なら空白
CLRR0BUF     EQU $A828  ; 7F10h〜7F27h の 24 バイトを空白で埋める（表示の組み立てに使う）
BRKSHOW      EQU $A834  ; BREAK IN 行番号 を表示
NEXTLN       EQU $A8A1  ; 次の行の番号を作る。7923h + 1 が 6 以上なら 1 行スクロールして 5 にする
SAVEANS      EQU $A8C5  ; R1 を 79C8h（と条件によって 79A0h）に写す。計算の結果を残す処理と見られる
SWAPANS      EQU $A909  ; 79C8h の 8 バイトと R0 を入れ替える（BDE7h の行き先）
SWAP8        EQU $A90F  ; (HL) と (DE) を BC バイト入れ替える。A909h の後半
CLSPRM       EQU $A950  ; 画面を 144 個の空白で消し、7923h を FFh にしてから A967h（0 行目に >）
PROMPT2      EQU $A963  ; A967h と同じで、< を出す
SHOWANS      EQU $A9D1  ; RUN モードの計算の結果を、BF85h で文字にして次の行に出す
CURHIDE      EQU $AF9E  ; 入力中なら、カーソルの位置にその下の文字（79E8h）か空白を描いてカーソルを消す
INKEYLN      EQU $B490  ; B60Dh でキーを待って文字にし、7906h〜7907h に置く
ISLETTER     EQU $B5DB  ; A が A〜Z か a〜z か
KEYWAITCH    EQU $B60D  ; 8873h で待ち、8D70h で文字にする。7901h の bit 4 が立っていれば消してインジケータを描き直す
PUTLN        EQU $B626  ; 7906h の文字を入力の行（7C00h + 7924h）に入れ、カーソルの位置に表示して進める。行の端では空行を作る（868Bh）
CURPLACE     EQU $B8E6  ; 7929h などから画面のカーソルの位置を計算して 7920h に書き、行の終わりなら _、途中なら 87EFh を描く
FINDFF       EQU $B972  ; 7913h から FFh を探す。HL = 見つけた所、DE = その 1 つ前
CURDRAW      EQU $B99A  ; カーソルの位置に、その下の文字か空白を描く
INTRPT       EQU $B9B9  ; 割り込みの処理
SIORECV      EQU $B9E8  ; 通信の 1 文字を受信バッファへ
INTSAVE      EQU $BA94  ; ポート 16h を 7798h に控える
SETPAGE      EQU $BAB2  ; A の頁をポートに出す（7900h は変えない）
SELP18       EQU $BABD  ; 頁 18 を選ぶ（7900h とポート 69h）
FARCALL0     EQU $BAF0  ; 頁 0 の中の 15 か所（頁 19、21 を呼ぶ）
FARCALLX     EQU $BB3B  ; 頁をまたぐ呼び出し（頁 1〜21 から使う形）

;=====================================================================
; 3. ワークエリア（RAM。番地の順）
;
; 7700h〜7FFFh の多くは ROM が使う場所です。書き換えるときは 10 章を読んでから。
; 範囲を持つものは先頭の番地です。7E00h は INKEY2 のほか、文字列の作業や
; ファイル名の組み立て（FNAME）にも使います。7D00h（LINEBUF）は C や CASL も使います。
;=====================================================================

RFLNNO       EQU $7778  ; RFILE の Load でデータを TEXT に読み込むとき、行に付ける行番号。78E3h ずつ増やす
SIOCWT       EQU $777B  ; ソフトウェアの SIO で 1 文字ごとに足す待ちの回数（下位 2 ビット）。9393h（SIOCWAIT）が見る（11 ピンの通信の処理 §23.2.2）。BFC1h が 0 …
INTSRC       EQU $7798  ; 割り込みの要因（ポート 16h の控え）。キーを待つ処理が 0 にして使う
CNTLST       EQU $779C  ; 液晶のコントラスト（0〜10、既定 5）。§10.4
SIOTIMEO     EQU $779E  ; 通信の待ち時間の初期値。BFC1h が 02D0h を入れる
U1TIMER      EQU $77A0  ; 通信の待ち時間の数え。779Eh から写して 1 ずつ減らす（頁 14）
U1RD         EQU $77A2  ; 受信バッファの読む位置（7B00h からの下位バイト）
U1WR         EQU $77A3  ; 受信バッファの書く位置。割り込みが書き進める
U1FLAG       EQU $77A4  ; 受信の流れの制御のビット。bit 5 は相手に XOFF（13h）を送った印
U1NEXT       EQU $77A5  ; 行の終わりの変換で、次に返す LF
U1PEEKC      EQU $77A6  ; 見ただけの文字
U1RXST       EQU $77A7  ; bit 0 = U1NEXT がある、bit 1 = U1PEEKC がある、bit 7 = バッファが一杯
FILENO       EQU $77A8  ; PRINT # などで指定したファイルの番号（頁 1 の EEADh が数字を読んで入れる）
RFSIZE       EQU $77A9  ; RFILE の Init で指定したファイルの大きさ（バイト）
FILEMD       EQU $77AB  ; bit 0 が 1 のとき、ファイルの処理はデータファイル（種類 FCh）を扱う。0 ならプログラムファイル（FBh）
FCBNO        EQU $77AC  ; OPEN する番号の印。#2 は 40h、#3 は 80h（頁 4 の F992h）。bit 6 が立つと FCB は 77BBh、立たないと 77D0h
FCBMD        EQU $77AD  ; OPEN の形。INPUT で 1、OUTPUT で 2。3 は APPEND（ファイルの終わりから書く）
FCBPTR       EQU $77B0  ; 今使っている FCB の番地（77BBh か 77D0h）
DATTOP       EQU $77B9  ; データファイルの始まり（プログラムファイルの終わり）。20 章
FCB2         EQU $77BB  ; データファイルの FCB（ファイルを開いたときの控え）。#2 の分（77ACh = 40h で bit 6 が立つ）
FCB3         EQU $77D0  ; データファイルの FCB。#3 の分（77ACh = 80h）
SIOFLOW      EQU $77E5  ; 通信の設定のビット。BFC1h が 2 を入れる。受信の割り込みが bit 0 と bit 1 で流れの制御の仕方を決める
CTYPEPTR     EQU $77E7  ; 制御構造の大きさの表（77E8h〜）の位置の下位バイト。RUN で E8h にする
CTYPESTK     EQU $77E8  ; 制御構造（FOR など）1 段ごとの大きさ。FOR では 12h（18）が入った
FIXVAR       EQU $7800  ; 変数 A〜Z。1 個 8 バイトで、7800h が Z、78C8h が A
CASTIME      EQU $78D0  ; 11 ピンの信号の時間の表。起動時に頁 1 の FB14h が FB23h から写す。テープ（CAS:）用と考えられる
TXSTEP       EQU $78E3  ; TEXT の行番号の増分（既定 10）。BFC1h が入れる
OPENFL       EQU $78E5  ; 開いているファイルの印（OPEN が 77ACh の値を重ねる）。ほかのビットを通信と装置の処理が使う
IOBUFP       EQU $78E7  ; 入出力のバッファの番地（ふだん 7B00h）
IOBUFN       EQU $78E9  ; 入出力のバッファの大きさ（100h など。頁 1 の F274h）
SIOSTAT      EQU $78EC  ; 送受信の状態のビット。受信では bit 7 で終わりを知らせる
SIOBAUD      EQU $78ED  ; 通信の速さ（既定 4 = 1200 ボー）
SIOFORM      EQU $78EE  ; 通信の形（既定 82h）。bit 2 と bit 0 で行の終わりのコードを決める
SIOEOF       EQU $78EF  ; ファイルの終わりのコード（既定 1Ah）
KEYOPT       EQU $78F0  ; キー入力の設定のビット。bit 1 が 1 だと自動電源オフをしない。bit 3 が 1 だとフック 78FAh を呼ばない。bit 4、5 は 11 ピンとのやりとり（§10.…
RPTDLY       EQU $78F1  ; オートリピートが始まるまでの数（既定 50h）
RPTINT       EQU $78F2  ; オートリピートの間の数（既定 08h）
APOCNT       EQU $78F4  ; 自動電源オフまでのタイマの回数（既定 069Eh）
HOOKSIO      EQU $78F7  ; フック。通信の処理（9022h）から JP で入る。ふだん RET
HOOKCHR      EQU $78FA  ; フック。キーコードを文字に直す処理（8D3Ah）の 8D42h が CALL する。78F0h の bit 3 が 1 なら呼ばない。ふだん RET
HOOKKEY      EQU $78FD  ; フック。キーを待つ処理（88C4h）が呼ぶ。ふだん RET
CURPAGE      EQU $7900  ; 今 C000h に見えている頁の番号
CPSKNA       EQU $7901  ; インジケータのビット。bit 1 が CAPS、bit 2 がカナ
MODEFLAG     EQU $7902  ; インジケータとモードのビット。bit 3 が 1 なら TEXT の処理中で、ファイルの処理は TEXT の領域を使う
YLINES       EQU $790D  ; 表示開始ライン（0〜7。8 倍が点の数）
FILECNT      EQU $790E  ; ファイルを探すときの番号（見つけた順に 1、2、…）
FNAMEFL      EQU $790F  ; ファイル名を読むときの印。bit 5 で * を許し、bit 7 は名前、bit 6 は拡張子に * があった印
FILEPTR      EQU $7911  ; 今のファイルの見出しの番地。探す処理（頁 4 の C683h）が書く
CURX         EQU $7920  ; カーソルの桁（0〜23）
CURY         EQU $7921  ; カーソルの行（0〜5）
SIOTEXT      EQU $792F  ; bit 0 = 1 で行番号を付けない（line number = no）。bit 7 は画面の 9 番目の項目 option が使う（画面には出ない）
USERHI       EQU $7930  ; 機械語の場所（USER）の下の端の上位バイト。ふだん 0。モニタの USER の表示が [7FFEh] と比べる
PORT13       EQU $7932  ; 起動時に読んだポート 13h の値。bit 7 でカナの有無を分ける
BPFLAG       EQU $7933  ; BP を書き込んだ印（bit 0〜3 が 1〜4 番目）
BPADR        EQU $7934  ; BP の番地（4 つ）
GOSUBSTK     EQU $7950  ; GOSUB の戻り先の表。1 段 2 バイトで 10 段
KEYST        EQU $7965  ; キー入力の状態のビット。キーの処理が bit 1〜4 を消したり立てたりする
INKEY1       EQU $7966  ; INKEY$ で読んだキーコード。同時押しは 52h
TXTTOP       EQU $7973  ; TEXT の領域の始まり（FFh の印の場所）
TXTEND       EQU $7975  ; TEXT の領域の終わり（FFh の印の場所）
RPTCNT       EQU $797E  ; オートリピートの数えの残り
CALLIX       EQU $79B5  ; BASIC が読んでいる位置。CALL などが IX をここに控える
BPSAVE       EQU $79BE  ; BP の番地にあった元のバイト
PASSWD       EQU $79C0  ; パスワード。PASS 命令（頁 14 の D193h）と頁 1 の E951h が使う
BASFL        EQU $79D9  ; BASIC の状態のビット。bit 4 はパスワードが掛かっている印と考えられる（SAVE、LOAD、PASS が見る）
BASSTART     EQU $79E1  ; BASIC のプログラムの始まり（FFh の印の場所）
BASEND       EQU $79E3  ; BASIC のプログラムの終わり（FFh の印の場所）
WAITVAL      EQU $79E5  ; WAIT の値
CURCHR       EQU $79E8  ; カーソルの所の文字。点滅のときに書き戻す
CSTKPTR      EQU $79F3  ; 制御構造のスタック（7AA6h〜7AFFh）の位置の下位バイト。RUN で A6h
GSTKPTR      EQU $79F4  ; GOSUB の表（7950h〜）の位置の下位バイト。RUN で 50h、1 段ごとに 2 増える
VSTKPTR      EQU $79F5  ; 値のスタックの次の場所（7A00h + 値）
OSTKPTR      EQU $79F6  ; 演算子のスタックの次の場所（7A00h + 値）
STRPTR       EQU $79F7  ; 文字列の作業場所の次の場所（7E00h + 値）
VARBTM       EQU $79FC  ; 変数の領域の下の端（空きの上の端）。何も無いとき 7700h
DATAPTR      EQU $79FE  ; READ が次に読む DATA の場所。RUN で [79E1h] + 3（最初の行の長さのバイト）に戻す（BASIC インタプリタ）
OPSTK        EQU $7A00  ; 演算子のスタック
VALSTK       EQU $7A10  ; 値のスタック
BPCOUNT      EQU $7A27  ; BP の回数（BP 番地-回数）
BPLEFT       EQU $7A2B  ; 回数の残り
CALLINE      EQU $7A60  ; 最後の計算の結果の行（24 文字）。数を文字列に直す処理（BF85h）が右寄せで書く。12+3 の後に右詰めで 15. が入っていた
CASSUM       EQU $7A6A  ; 検査値（1 のビットの数を 16 ビットで数えたもの）
RADDEG       EQU $7A78  ; 角度の換算の定数（180 ÷ π）。起動時に頁 1 の C281h から写す
STMTPTR      EQU $7AA0  ; 実行中の文の場所
CONTPTR      EQU $7AA2  ; CONT で続ける場所
ERRPTR       EQU $7AA4  ; エラーが起きた場所
CTLSTK       EQU $7AA6  ; 制御構造（FOR、REPEAT、WHILE、SWITCH）のスタック。FOR は 1 段 18 バイトで、先頭 2 バイトが変数の番地。STAT（頁 4）は同じ場所を別の作業に使う
MONEADR      EQU $7AE2  ; E の画面の番地とカーソル。始めは 00F0h
U1BUF        EQU $7B00  ; 受信バッファ（受けた値を 2 バイトずつ書く）、入出力のバッファ。モニタの表示の組み立てや、RAM-FILE-BACKUP のポインタの控え（7B00h〜7B05h）にも使う
INBUF        EQU $7C00  ; 入力の行のバッファ（直接入力やプログラムの行の編集）。カーソルの所の文字は 7C00h + 桁
LINEBUF      EQU $7D00  ; 入力の行を中間コードに直した結果を置く場所（頁 0 の 96E7h、9893h）
INKEY2       EQU $7E00  ; INKEY$ で読んだ文字の ASCII。§10.5
FNAME        EQU $7E00  ; ファイル名（8 文字 + 拡張子 3 文字）を組み立てる場所。7E0Ch〜7E16h は比べる相手の名前（§10.7）
MONSADR      EQU $7ED6  ; S の次の番地。始めは 00FFh
MONDADR      EQU $7EDA  ; D の次の番地。始めは 00F0h
VARNM        EQU $7F0A  ; 読んだ変数名の 2 バイト
R0           EQU $7F10  ; 数のレジスタ R0（8 バイト）。計算の処理の中心
R1           EQU $7F18  ; 数のレジスタ R1。2 バイトの値の受け渡しにも使う
R2           EQU $7F20  ; 数のレジスタ R2。OFF が 7F20h〜7F27h に目印を書く（§10.9）
R3           EQU $7F28  ; 数のレジスタ R3。行番号などの作業にも使う
FPFLAG       EQU $7F31  ; 4 つの場所それぞれの印のビット（bit 0 が R0、bit 1 が R1、bit 2 が R2、bit 3 が R3）
VARFLAG      EQU $7F33  ; 変数の種類のビット
ERRNO        EQU $7F34  ; エラーの番号の作業。エラーの処理が 10h、20h などを書く
RUNFLAG      EQU $7F35  ; 実行の状態のビット（19.6）
EXEFLAG      EQU $7F36  ; 実行の印のビット（19.6）
SAVEIX       EQU $7F38  ; BASIC が読んでいる位置（IX）の控え
NEXTPTR      EQU $7F3A  ; 実行中の行の、長さのバイトの番地。行 10 の実行中に [79E1h] + 3 だった
FILETOP      EQU $7FFE  ; ファイルの領域の始まり（USER の終わり + 1）。起動時と RAM の初期化で 0100h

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
COLDSTART    EQU $C000  ; 冷えた状態からの起動
RESTART1     EQU $C0CC  ; 再起動（頁 0 の BFF4h から）
B_LIST       EQU $C8C8  ; BASIC の LIST 命令の処理
B_LPRINT     EQU $CAB1  ; BASIC の LPRINT 命令の処理
B_PRINT      EQU $CC33  ; BASIC の PRINT 命令の処理
B_LNINPUT    EQU $CE7D  ; BASIC の LNINPUT 命令の処理
B_INPUT      EQU $CE85  ; BASIC の INPUT 命令の処理
KWINDEX      EQU $D007  ; 先頭の文字 A〜Z ごとに、KWTABLE の中の始まりの番地（2 バイト × 26）。その文字で始まる語が無ければ 0000h
KWBYCODE     EQU $D03B  ; コード 00h〜FFh ごとに、KWTABLE の中の名前の番地（2 バイト × 256）。LIST で文字に戻すときに使う
KWTABLE      EQU $D23B  ; 名前の表。1 語は「長さ 1 バイト、名前、コード 1 バイト」。先頭の文字ごとにまとまり、まとまりの間に 00h が入る
KWENDX       EQU $D5C0  ; ENDIF と ENDSWITCH の 2 語だけの表。同じ形
DETOKEN      EQU $D860  ; 行を文字に戻す（推定）
CRUNCH       EQU $D8FB  ; 1 行を中間コードに変える
CRUNCH0      EQU $D904  ; 入力行を中間コードにする（推定）
KWMATCH      EQU $DCBF  ; 打った文字に合うキーワードを表から探す
B_NEW        EQU $DF36  ; BASIC の NEW 命令の処理
B_DIM        EQU $DF92  ; BASIC の DIM 命令の処理
B_TRON       EQU $E037  ; BASIC の TRON 命令の処理
B_TROFF      EQU $E03D  ; BASIC の TROFF 命令の処理
B_RENUM      EQU $E043  ; BASIC の RENUM 命令の処理
B_DELETE     EQU $E3E9  ; BASIC の DELETE 命令の処理
B_LLIST      EQU $E488  ; BASIC の LLIST 命令の処理
PRTCONV      EQU $E6FF  ; 文字を CE-126P の文字に置き換える。20h 未満、7Fh〜9Fh などは空白、0 と O は別のコードにする
PRTCRLF      EQU $E75A  ; 0Dh、0Eh を送る（行送り）
PRTBYTE      EQU $E766  ; 1 バイトを送る（XOUT = 0）
PRTDEV       EQU $E7EE  ; 機器のコードを送る（XOUT = 1）
PRTACKH      EQU $E87F  ; ACK を 2 回見て、どちらも 1 なら キャリー = 0
PRTACKL      EQU $E893  ; ACK を 2 回見て、どちらも 0 なら キャリー = 0
PRTWAIT      EQU $E8D0  ; 約 2 ms の待ち（E8CAh は 3 回で約 6 ms）
B_BLOAD      EQU $E8E3  ; BASIC の BLOAD 命令の処理
B_BSAVE      EQU $EAAA  ; BASIC の BSAVE 命令の処理
B_OPEN       EQU $F6C1  ; BASIC の OPEN 命令の処理
B_CLOSE      EQU $F8D7  ; BASIC の CLOSE 命令の処理

; 頁 2
NUMSUB       EQU $C4D7  ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMADD       EQU $C4DA  ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMMUL       EQU $C551  ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
NUMDIV       EQU $C5CB  ; R0 と R1 の四則（BEDDh、BED7h、BED1h、BECBh）。頁 4、13、16、18 が使う
OPPRIO       EQU $DCAA  ; 演算子の優先順位を返す
NUMIN        EQU $E073  ; 文字の数を 8 バイトの数にする
STR2NUM      EQU $E078  ; 文字列を数にする（BE4Dh）
INT2NUM      EQU $E160  ; 16 ビットの整数を数にする
VARREF       EQU $E1C2  ; 変数名を読んで場所を求める（頁 0 の BEA1h から）
VARNAME      EQU $E2DC  ; 変数名を読んで 7F0Ah、7F0Bh、7F33h を作る
VARSRCH      EQU $E37A  ; 変数の領域から変数を探す
DOOP         EQU $E4EA  ; 演算子のスタックの一番上を 1 つ計算する
LINEARG      EQU $E6DC  ; 飛び先（行番号、ラベル）を読む
B_RUN        EQU $E768  ; BASIC の RUN 命令の処理
B_GOTO       EQU $E7CF  ; BASIC の GOTO 命令の処理
B_GOSUB      EQU $E808  ; BASIC の GOSUB 命令の処理
B_RETURN     EQU $E829  ; BASIC の RETURN 命令の処理
B_RESTORE    EQU $E841  ; BASIC の RESTORE 命令の処理
B_READ       EQU $E863  ; BASIC の READ 命令の処理
B_CONT       EQU $E8FE  ; BASIC の CONT 命令の処理
B_LOCATE     EQU $E930  ; BASIC の LOCATE 命令の処理
B_CLS        EQU $E987  ; BASIC の CLS 命令の処理
B_END        EQU $E9AE  ; BASIC の END 命令の処理
B_WAIT       EQU $E9C2  ; BASIC の WAIT 命令の処理
B_DATA       EQU $E9F1  ; BASIC の DATA 命令の処理
B_RANDOMIZE  EQU $EA26  ; BASIC の RANDOMIZE 命令の処理
LINESRCH     EQU $EAC6  ; 行番号の行を探す
LBLSRCH      EQU $EB2D  ; ラベルの行を探す
B_REM        EQU $EC11  ; BASIC の REM 命令の処理
B_LET        EQU $EC2B  ; BASIC の LET 命令の処理
INTBYTE      EQU $ED84  ; R0 を 0〜255 の整数にして 7F18h へ（頁 0 の BD5Ah から）
INTWORD      EQU $ED90  ; R0 を 0〜65535 の整数にして 7F18h へ（頁 0 の BF37h から）
B_STOP       EQU $EEA4  ; BASIC の STOP 命令の処理
B_RADIAN     EQU $EEAB  ; BASIC の RADIAN 命令の処理
B_GRAD       EQU $EEAF  ; BASIC の GRAD 命令の処理
B_DEGREE     EQU $EEB3  ; BASIC の DEGREE 命令の処理
B_CLEAR      EQU $EEC2  ; BASIC の CLEAR 命令の処理
NUM2STR      EQU $EF25  ; 数を文字列にする（PRINT 用 BE3Bh、STR$ 用 BF85h）
NUM2STRS     EQU $EF33  ; 数を文字列にする（PRINT 用 BE3Bh、STR$ 用 BF85h）
B_ON         EQU $F243  ; BASIC の ON 命令の処理
GETXY        EQU $F627  ; (x,y) を読む（BC3Ah。頁 13、14）
B_OUT        EQU $FA10  ; BASIC の OUT 命令の処理

; 頁 3
MENUKEY0     EQU $C456  ; メニューでキーを待つ（モードのキーは頁 0 へ渡す）
TEXTMODE     EQU $C9C4  ; TEXT モードへ（頁 15 の D4FDh）
STATMODE     EQU $D5A8  ; STAT モードへ（BCBEh）
CASLSTART    EQU $D610  ; CASL
B_MON        EQU $EE39  ; BASIC の MON
MONUSER      EQU $EF61  ; USER
MONSET       EQU $F069  ; S
MONDUMP      EQU $F12E  ; D
MONPRT       EQU $F2FC  ; P
MONGO        EQU $F305  ; G
MONREAD      EQU $F31B  ; R
MONWRITE     EQU $F39D  ; W
MONEDIT      EQU $F536  ; E
CONTRAST     EQU $FE05  ; コントラストの画面

; 頁 4
B_FILES      EQU $C033  ; BASIC の FILES 命令の処理
FILELIST     EQU $C07B  ; ファイルの一覧を作る（BDD5h）
B_SAVE       EQU $C28B  ; BASIC の SAVE 命令の処理
FNAMEIN      EQU $C3B1  ; IX の所からファイル名を読み、7E00h〜7E0Ah に組み立てる
FNCMP        EQU $C4A1  ; 7E00h と 7E0Ch の 11 バイトを比べる。同じなら Z = 1
ISTEXT       EQU $C4B1  ; 7902h の bit 3 を調べる。TEXT の処理中なら Z = 0
B_KILL       EQU $C4CB  ; BASIC の KILL 命令の処理
FILEALLDEL   EQU $C53C  ; 全ファイルを消す（BDC3h）
B_LOAD       EQU $C575  ; BASIC の LOAD 命令の処理
FSIZE        EQU $C5E6  ; 読み込むファイルと今の領域の大きさを比べ、あける量か詰める量を求める
CURAREA      EQU $C62F  ; 今の領域（BASIC か TEXT）の始まりを DE、終わりを HL に入れる。BC には見出しの大きさ（BASIC は印を足した 26h、TEXT は 22h）を入れる
B_LFILES     EQU $C649  ; BASIC の LFILES 命令の処理
FNEXT        EQU $C683  ; 次のファイルへ進む（§20.5）
BASEN        EQU $C743  ; BASE-n を始める
BRKPOINT     EQU $D29C  ; モニタのブレークポイント（BCD0h）
ROMAKANA     EQU $DC8B  ; ローマ字かな変換

; 頁 5
ASMSTART     EQU $C000  ; アセンブラのメニュー（< Asm Display Print >）。user area=、work area= を出す（文字列は E724h）
ASMERR       EQU $E646  ; エラーの番号から文を選んで出す
ASMSELECT    EQU $FF00  ; Assembler Casl Pic の選択（§22.1.1）

; 頁 7
OLDCHECK     EQU $C000  ; 別の検査。頁 0 の BCA9h → 9602h → 94C0h（頁 7）→ FFF9h

; 頁 8
C_START      EQU $C000  ; C モードの起動
C_MENU       EQU $C01B  ; メニューへ戻る（BREAK のときも）
C_TRACE      EQU $CD15  ; トレースの 1 行表示
C_LIBCALL    EQU $D109  ; ライブラリ関数を呼ぶ（7C47h = 番号 1〜89）
C_MALLOC     EQU $DE56  ; malloc
C_FREE       EQU $DECF  ; free

; 頁 9
C_RUN        EQU $C000  ; 中間コードを実行する。終わると 7C03h = エラー番号
C_VARFIND    EQU $F666  ; 変数を探す

; 頁 10
CLIBNAMEP    EQU $F6D9  ; 名前への番地（2 バイト、下位が先）が 89 個。名前の ABC 順
CLIBNAME     EQU $F78B  ; 名前の文字列（00h で終わる）が 89 個
CLIBPROTO    EQU $F9C4  ; 形の表への番地が 89 個。並びは CLIBNAMEP と同じ

; 頁 13
ED_BS        EQU $C000  ; BS
ED_DEL       EQU $C01D  ; カーソルの文字を消す
ED_REDRAW    EQU $C1C5  ; 行の再表示
B_LINE       EQU $C308  ; BASIC の LINE 命令の処理
B_CIRCLE     EQU $C8C5  ; BASIC の CIRCLE 命令の処理
B_PAINT      EQU $D614  ; BASIC の PAINT 命令の処理
ED_INS       EQU $D8CC  ; 挿入モードの切り替え
ED_CHAR      EQU $D8E3  ; 1 文字を入力行へ（挿入モードなら空ける）
ED_STR       EQU $D90E  ; 複数文字を入力行へ
ED_TAB       EQU $D947  ; 0Ah

; 頁 14
B_IF         EQU $C000  ; BASIC の IF 命令の処理
B_ELSE       EQU $C0C9  ; BASIC の ELSE 命令の処理
B_ENDIF      EQU $C12E  ; BASIC の ENDIF 命令の処理
CSTKCHK      EQU $C173  ; 制御のスタックに A バイトの空きがあるか
CSTKTOP      EQU $C19D  ; 制御のスタックの一番上の種類を返す
CSTKPUSH     EQU $C1B4  ; A バイト積み、種類のスタックに A を書く
CSTKPOP      EQU $C1CB  ; A バイト下ろす
B_WHILE      EQU $C1FA  ; BASIC の WHILE 命令の処理
B_WEND       EQU $C25A  ; BASIC の WEND 命令の処理
B_REPEAT     EQU $C2E1  ; BASIC の REPEAT 命令の処理
B_UNTIL      EQU $C300  ; BASIC の UNTIL 命令の処理
B_SWITCH     EQU $C33A  ; BASIC の SWITCH 命令の処理
B_CASE       EQU $C449  ; BASIC の CASE 命令の処理
B_DEFAULT    EQU $C47E  ; BASIC の DEFAULT 命令の処理
B_ENDSWITCH  EQU $C4B3  ; BASIC の ENDSWITCH 命令の処理
B_ERASE      EQU $C56A  ; BASIC の ERASE 命令の処理
B_FOR        EQU $C62B  ; BASIC の FOR 命令の処理
B_NEXT       EQU $C710  ; BASIC の NEXT 命令の処理
B_GPRINT     EQU $C889  ; BASIC の GPRINT 命令の処理
B_PSET       EQU $C9B6  ; BASIC の PSET 命令の処理
B_PRESET     EQU $C9E7  ; BASIC の PRESET 命令の処理
B_GCURSOR    EQU $C9FB  ; BASIC の GCURSOR 命令の処理
LCD_RDB      EQU $CA08  ; 液晶の 1 バイトを読む、書く（BC40h、BC46h）
LCD_WRB      EQU $CA38  ; 液晶の 1 バイトを読む、書く（BC40h、BC46h）
B_PIOPUT     EQU $CAE0  ; BASIC の PIOPUT 命令の処理
B_PIOSET     EQU $CB0F  ; BASIC の PIOSET 命令の処理
U1TXB        EQU $CBA4  ; 71h の bit 0 と bit 2 が立つのを待って 72h に書く。65,536 回で諦める
U1PUTC       EQU $CBCB  ; A を 1 文字送る（下の手順）
U1CTS        EQU $CC3A  ; RS/CS のときだけ 63h の bit 3（CTS）を見る
U1PEEK       EQU $CCC3  ; 次の文字を取り出さずに見る。待たない
U1PEEKT      EQU $CD2C  ; 次の文字を取り出さずに見る。時間切れまで待つ
U1GETC       EQU $CD7F  ; 1 文字受ける。時間切れまで待つ
U1OPEN       EQU $CD94  ; 0038h に JP BC37h を書く。63h = 0、60h = 2、74h = 1、リセット、モードと速さを書き、誤りの印を消し、受信バッファを空にする。63h = 0 で…
U1CLOSE      EQU $CDD7  ; ファイルの終わりのコードを送り、Xon/Xoff なら XOFF（13h）を送る。送り終わるのを待ってから 63h = 0、ワークを 0、71h = 10h、18h = 0、60…
U1MODE       EQU $CE21  ; 78EDh から 70h、78EEh から 71h のモードを書く
U1RESET      EQU $CE89  ; 73h に 0、1、0 を書く
U1OFF        EQU $CE95  ; 74h = 1、U1RESET、74h = 0
PIN11_END    EQU $CEA0  ; 電源を切る前の 11 ピンの後始末
HEX_SAVE     EQU $CEA7  ; Intel HEX の受信と送信（モニタの R、W）
HEX_LOAD     EQU $CF7A  ; Intel HEX の受信と送信（モニタの R、W）
B_BEEP       EQU $D07D  ; BASIC の BEEP 命令の処理
BEEPN        EQU $D0EA  ; D111h を DE 回繰り返す。音と音の間は少し休む。終わるとポート 18h の bit 7、6 を 0 にする
BEEP1        EQU $D111  ; 波を BC 回出す。1 回ごとにポート 1Fh の bit 7（ON）を見て、押されていれば キャリー = 1 で止める
B_PASS       EQU $D171  ; BASIC の PASS 命令の処理
B_POKE       EQU $D206  ; BASIC の POKE 命令の処理

; 頁 15
B_HDCOPY     EQU $C000  ; BASIC の HDCOPY 命令の処理
HARDCOPY     EQU $C061  ; 画面のハードコピー（キー操作と C から）
B_USING      EQU $C359  ; BASIC の USING 命令の処理
USING_CLR    EQU $C3B7  ; 書式を消す
USING_FMT    EQU $C3C3  ; 解釈する
TEXT_EDIT    EQU $C5FC  ; Edit の主ループ（BE1Dh）
B_LCOPY      EQU $C959  ; BASIC の LCOPY 命令の処理
B_SPINP      EQU $D1AF  ; BASIC の SPINP 命令の処理
B_SPOUT      EQU $D231  ; BASIC の SPOUT 命令の処理
TEXT_MENU    EQU $D4FD  ; TEXT モードの入口とメニュー

; 頁 18
DMS_EDIT     EQU $C04D  ; 数を度分秒の文字列にする（DMS$）
DMS_DISP     EQU $C1B6  ; 計算の結果を度分秒で表示する
DMS_CHK      EQU $C20F  ; 度分秒にできるかの検査
TO_DMS       EQU $C26A  ; 数を度分秒の数字に直す
DMS_IN       EQU $C307  ; 度分秒の入力を数にする（VDEG）
SHELL_INST   EQU $CE6C  ; SHELL のイメージを写して実行する。入口は頁 0 の BB35h だけで、それを呼ぶ所が無い

; 頁 19
B_AUTO       EQU $C007  ; AUTO 命令
AUTO_NEXT    EQU $C0EA  ; 次の行番号
AUTO_INIT    EQU $C1B3  ; AUTO の既定値
CALC_OP      EQU $C624  ; 796Dh の演算子で四則（手動計算）
X_PACK       EQU $C6B4  ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
X_UNPACK     EQU $C6D3  ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
Y_PACK       EQU $C6F9  ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
Y_UNPACK     EQU $C718  ; R0、R1 を写す前後に印を詰める・戻す（頁 0 の 81F8h などから）
OP_ADD       EQU $C742  ; + − * / ^
OP_SUB       EQU $C74E  ; + − * / ^
OP_MUL       EQU $C75A  ; + − * / ^
OP_DIV       EQU $C769  ; + − * / ^
OP_POW       EQU $C786  ; + − * / ^
FN_LN        EQU $C795  ; LN
FN_LOG       EQU $C79E  ; LOG
FN_EXP       EQU $C7A7  ; EXP
FN_CUB       EQU $C7B0  ; CUB
FN_MDF       EQU $C7B9  ; MDF
FN_SQR       EQU $C7CB  ; SQR
FN_SIN       EQU $C7D4  ; SIN
FN_COS       EQU $C7DD  ; COS
FN_TAN       EQU $C7E6  ; TAN
FN_ASN       EQU $C7EF  ; ASN
FN_ACS       EQU $C7F8  ; ACS
FN_ATN       EQU $C801  ; ATN
FN_FACT      EQU $C80A  ; FACT
FN_HYP       EQU $C813  ; HSN〜AHT（7F0Ah の中間コードで選ぶ）
FN_TEN       EQU $C81F  ; TEN
FN_RCP       EQU $C828  ; RCP
FN_SQU       EQU $C831  ; SQU
FN_CUR       EQU $C83A  ; CUR
NUMIN_DMS    EQU $C890  ; 度分秒を許して／許さずに数を読む
NUMIN19      EQU $C89C  ; 度分秒を許して／許さずに数を読む
FN_DMSS      EQU $CC24  ; DMS$

; 頁 20
PIC_ASM      EQU $C000  ; アセンブラ
PIC_DISASM   EQU $C338  ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PIC_READ     EQU $C355  ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PIC_LOAD     EQU $C68A  ; ローダ。A = エラーの番号（0〜15h）
PIC_ERASE    EQU $C7AB  ; 読み出し、逆アセンブル、消去（推定）。呼ぶ所が無い
PICON        EQU $CB99  ; 60h = 0 にし、つながりを確かめる（PICCHK）。CLK を 1、DATAOUT を 0、CP を 1 の順に出し、約 10 ms 待ってから、LOWBATT が 1 に…
PICOFF       EQU $CC02  ; CP、CLK、DATAOUT を 0 にし、15h を戻し、60h = 0
PICCMD       EQU $CC90  ; E の下位 6 ビットを、下位から 1 ビットずつ CLK と DATAOUT で送る
PICCHK       EQU $CDF3  ; DATAOUT を 1 にして、DATAIN が 1 になるかを見る（6 番と 7 番がつながっているか）

; 頁 21
IND_DRAW     EQU $C02B  ; HL の表からインジケータを描く
IND_7901     EQU $C07A  ; 7901h から
PIC_MENU     EQU $C258  ; PIC モードの入口
PIC_INIT     EQU $C356  ; 作業域の初期化（頁 1 の起動から）

; 終わり
