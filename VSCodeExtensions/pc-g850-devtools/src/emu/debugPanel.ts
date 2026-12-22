// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/debugPanel.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The debug window of the PC-G850 emulator, in a VS Code panel: the Z80's registers and
// flags, the memory map, a hex view of the whole 64KB that edits RAM in place, and BIN
// load and save (Emulator/src/desktop/Debugger.cs, HexView.cs).
import * as fs from "node:fs";
import * as vscode from "vscode";
import { newNonce } from "../lcd/shared";
import { Inspector } from "./inspector";
import { EmulatorClient } from "./client";
import { MachineHub } from "./hub";
import { hex4 } from "./program";
import { memoryLayout } from "./ramLayout";
import { variableTop } from "./basic";
import { isEnglish, L } from "../l10n";

type FromView =
  | { type: "ready" }
  | { type: "refresh"; address: number; length: number; layout: boolean }
  | { type: "write"; address: number; value: number }
  | { type: "register"; name: string; text: string }
  | { type: "bin"; save: boolean; address: number };

export class DebugPanel implements vscode.Disposable {
  private static instance?: DebugPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private busy = false;

  static show(context: vscode.ExtensionContext, hub: MachineHub): void {
    if (DebugPanel.instance) { DebugPanel.instance.panel.reveal(); return; }
    const panel = vscode.window.createWebviewPanel("pcG850.debug", L("PC-G850 デバッグ", "PC-G850 Debug"), vscode.ViewColumn.Beside, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "media")]
    });
    DebugPanel.instance = new DebugPanel(panel, context, hub);
  }

  private constructor(private readonly panel: vscode.WebviewPanel, context: vscode.ExtensionContext, private readonly hub: MachineHub) {
    const webview = panel.webview;
    const nonce = newNonce();
    const script = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, "media", "debug.js"));
    const style = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, "media", "debug.css"));
    webview.html = `<!DOCTYPE html>
<html lang="${isEnglish() ? "en" : "ja"}"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link href="${style}" rel="stylesheet"><title>${L("PC-G850 デバッグ", "PC-G850 Debug")}</title></head>
<body>
<header class="bar">
  <label>${L("アドレス", "Address")} <input id="address" value="0100" spellcheck="false"></label>
  <button data-jump="PC">PC</button><button data-jump="SP">SP</button><button data-jump="HL">HL</button><button data-jump="IX">IX</button><button data-jump="IY">IY</button>
  <button data-jump="user">${L("機械語", "Machine code")}</button><button data-jump="basic">BASIC</button><button data-jump="rom">ROM</button>
  <button id="refresh" class="gap">${L("更新", "Refresh")}</button><label class="check"><input type="checkbox" id="live" checked>${L("自動更新", "Auto refresh")}</label>
  <button id="load" class="gap">${L("BIN書込み", "Load BIN")}</button><button id="save">${L("BIN書出し", "Save BIN")}</button>
  <select id="columns" class="gap"><option value="16">${L("16 バイト/行", "16 bytes/row")}</option><option value="8">${L("8 バイト/行", "8 bytes/row")}</option></select>
</header>
<section class="card">
  <h2>${L("メモリマップ（押すとその区画へ）", "Memory map (click to go there)")}</h2>
  <div class="map" id="ramMap"></div>
</section>
<div class="panes">
  <section class="card cpu">
    <h2>CPU（Z80）</h2>
    <div class="state"><span id="badge" class="badge">—</span><span id="cycles" class="sub"></span></div>
    <div class="registers" id="registers"></div>
    <div class="flags"><span id="flagCY" class="lamp">${L("CY（キャリー）", "CY (carry)")}</span><span id="flagZ" class="lamp">${L("Z（ゼロ）", "Z (zero)")}</span><span id="flagS" class="lamp">${L("S（符号）", "S (sign)")}</span><span id="flagPV" class="lamp">P/V</span></div>
    <h3>${L("BASIC とメモリのポインタ", "BASIC and memory pointers")}</h3>
    <pre id="pointers" class="imem"></pre>
  </section>
  <section class="card memory">
    <h2>${L("メモリ", "Memory")}</h2>
    <div class="hex" id="hex" tabindex="0"><div id="hexSpacer"></div><pre id="hexRows"></pre></div>
  </section>
</div>
<footer>
  <div id="note" class="note">${L("メモリ欄をクリックして16進を入力すると、その場で書き換えます（RAM 0000h〜7FFFh のみ）。青は ROM、「:」の右は8バイトのチェックサムです。", "Click a byte and type hex digits to edit it in place (RAM 0000h-7FFFh only). Blue is ROM; after each \":\" is the checksum of eight bytes.")}</div>
  <div id="region" class="sub"></div>
</footer>
<script nonce="${nonce}" src="${script}"></script>
</body></html>`;
    this.disposables.push(
      panel.onDidDispose(() => this.dispose()),
      webview.onDidReceiveMessage((m: FromView) => void this.received(m).catch(error => this.note(error instanceof Error ? error.message : String(error)))),
      hub.onDidChange(() => void this.post({ type: "machine", attached: !!hub.current }))
    );
  }

  private post(message: unknown): Thenable<boolean> { return this.panel.webview.postMessage(message); }
  private note(text: string): void { void this.post({ type: "note", text }); }
  private get client(): EmulatorClient | undefined { const c = this.hub.current?.client; return c?.alive ? c : undefined; }

  private async received(message: FromView): Promise<void> {
    const client = this.client;
    if (message.type === "ready") { void this.post({ type: "machine", attached: !!client }); return; }
    if (!client) { void this.post({ type: "machine", attached: false }); return; }
    switch (message.type) {
      case "refresh": {
        // One snapshot at a time: a slow one is not queued behind by the timer.
        if (this.busy) return;
        this.busy = true;
        try {
          const read = (a: number, n: number): Promise<Uint8Array> => client.read(a, n);
          const [registers, data, pointers] = await Promise.all([client.registers(), client.read(message.address, message.length), client.read(0x79e1, 0x1e)]);
          const user = await client.read(0x7ffe, 2);
          const top = variableTop(client.info?.family);
          const layout = message.layout ? await memoryLayout(read, top, registers.PAGE) : undefined;
          void this.post({
            type: "snapshot", running: client.running, registers,
            pointers: { start: pointers[0] | pointers[1] << 8, end: pointers[2] | pointers[3] << 8, bottom: pointers[0x1b] | pointers[0x1c] << 8, user: user[0] | user[1] << 8, top },
            memory: { address: message.address, data: data.toString("base64") },
            info: { family: client.info?.family ?? "" }, layout
          });
        } finally {
          this.busy = false;
        }
        return;
      }
      case "write": {
        const a = message.address;
        if (a >= 0x8000) { this.note(L(`${hex4(a)} は RAM ではないため書き換えられません。`, `${hex4(a)} is not RAM and cannot be changed.`)); return; }
        await client.write(a, Uint8Array.of(message.value & 0xff));
        const value = (message.value & 0xff).toString(16).toUpperCase().padStart(2, "0");
        this.note(L(`${hex4(a)} を ${value} にしました。`, `Set ${hex4(a)} to ${value}.`));
        this.hub.current?.changed?.();
        return;
      }
      case "register": {
        // As in the emulator panel (EditKind "asm"): the interpreter of a BASIC program being debugged is using them.
        if (this.hub.current?.editor) { this.note(L("BASIC のデバッグ中は、レジスタを書き換えられません（BASIC の処理が使っています）。", "Registers cannot be changed while a BASIC program is debugged (its interpreter is using them).")); return; }
        await new Inspector(client, this.hub.current?.program).set(message.name, message.text);
        this.note(L(`${message.name} を書き換えました。`, `Changed ${message.name}.`));
        this.hub.current?.changed?.();
        void this.post({ type: "changed" });
        return;
      }
      case "bin": return message.save ? this.saveBin(client, message.address) : this.loadBin(client, message.address);
    }
  }

  // A BIN is bytes alone: where they go is asked.
  private async loadBin(client: EmulatorClient, caret: number): Promise<void> {
    const picked = await vscode.window.showOpenDialog({ canSelectMany: false, filters: { "BIN": ["bin", "BIN"], [L("すべて", "All files")]: ["*"] }, title: L("メモリに書き込む BIN", "BIN to write into memory") });
    if (!picked?.length) return;
    const data = fs.readFileSync(picked[0].fsPath);
    const text = await vscode.window.showInputBox({ title: L("書き込む先頭アドレス（16進）", "Address to write at (hex)"), value: hex4(caret), validateInput: v => /^(&H|0x|\$)?[0-9A-F]{1,4}$/i.test(v.trim()) ? undefined : L("16進で入力してください", "Enter a hex address") });
    if (text === undefined) return;
    const address = parseInt(text.trim().replace(/^(&H|0x|\$)/i, ""), 16);
    if (address + data.length > 0x8000) { this.note(L(`${hex4(address)} から ${data.length} バイトは RAM（0000h〜7FFFh）に収まりません。`, `${data.length} bytes from ${hex4(address)} do not fit in RAM (0000h-7FFFh).`)); return; }
    await client.write(address, data);
    this.note(L(`${hex4(address)} へ ${data.length} バイト書き込みました。`, `Wrote ${data.length} bytes at ${hex4(address)}.`));
    void this.post({ type: "jump", address });
  }

  private async saveBin(client: EmulatorClient, caret: number): Promise<void> {
    const text = await vscode.window.showInputBox({ title: L("書き出す範囲（16進、開始-終了）", "Range to save (hex, start-end)"), value: `${hex4(caret)}-${hex4(Math.min(0xffff, caret + 0xff))}`,
      validateInput: v => /^[0-9A-F]{1,4}\s*-\s*[0-9A-F]{1,4}$/i.test(v.trim()) ? undefined : L("例: 0100-01FF", "For example 0100-01FF") });
    if (text === undefined) return;
    const [start, end] = text.split("-").map(s => parseInt(s.trim(), 16));
    if (end < start) { this.note(L("終了が開始より前です。", "The end is before the start.")); return; }
    const target = await vscode.window.showSaveDialog({ filters: { "BIN": ["bin"] }, title: L("BIN の保存先", "Save the BIN as") });
    if (!target) return;
    fs.writeFileSync(target.fsPath, await client.read(start, end - start + 1));
    this.note(L(`${hex4(start)}〜${hex4(end)} を書き出しました。`, `Saved ${hex4(start)}-${hex4(end)}.`));
  }

  dispose(): void {
    if (DebugPanel.instance === this) DebugPanel.instance = undefined;
    this.disposables.forEach(d => d.dispose());
    this.panel.dispose();
  }
}
