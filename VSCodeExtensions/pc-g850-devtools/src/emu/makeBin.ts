// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/project/commands.ts (makeBin, 2026-12-01) and made over for the PC-G850 (Z80).
// "Make BIN": the program's bytes as g850asm writes them (NAME.bin, and NAME.ihx as
// g850asm -f hex does), with what to type on the machine: the machine-code area with the
// monitor's USER, and the CALL.
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { AsmHost } from "../asm/assembler";
import { intelHex } from "../cli/output";
import { assemblerOptions } from "./config";
import { hex4, Program } from "./program";
import { L } from "../l10n";

export async function makeBin(resource: vscode.Uri | undefined, host: AsmHost, output: vscode.OutputChannel): Promise<void> {
  const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
  if (!uri || uri.scheme !== "file") {
    void vscode.window.showInformationMessage(L("保存した PC-G850 アセンブリのファイルを開いてから実行してください。", "Open a saved PC-G850 assembly file first."));
    return;
  }
  const document = await vscode.workspace.openTextDocument(uri);
  if (document.isDirty) await document.save();
  const program = Program.build(uri.fsPath, document.getText(), { ...assemblerOptions(uri), host });
  if (program.errors.length > 0) {
    const show = L("問題を開く", "Open Problems");
    if (await vscode.window.showErrorMessage(L(`アセンブルに失敗しました。${program.errors[0]}`, `Assembly failed. ${program.errors[0]}`), show)) {
      await vscode.window.showTextDocument(document);
      await vscode.commands.executeCommand("workbench.actions.view.problems");
    }
    return;
  }
  if (program.binary.length === 0) {
    void vscode.window.showErrorMessage(L("プログラムが空です（出力されるバイトがありません）。", "The program is empty (it puts out no bytes)."));
    return;
  }
  const stem = uri.fsPath.replace(/\.[^./\\]*$/, "");
  const bin = `${stem}.bin`, hex = `${stem}.ihx`;
  try {
    const used = program.inputFiles.find(f => [bin, hex].some(t => path.resolve(f).toLowerCase() === path.resolve(t).toLowerCase()));
    if (used) throw new Error(L(`プログラムが使うファイルです（INCBIN など）: ${used}`, `The program uses that file (INCBIN ...): ${used}`));
    await fs.promises.writeFile(bin, program.binary);
    await fs.promises.writeFile(hex, intelHex(program.result));
  } catch (error) {
    void vscode.window.showErrorMessage(L(`BIN を書き込めませんでした: ${error instanceof Error ? error.message : String(error)}`, `Could not write the BIN: ${error instanceof Error ? error.message : String(error)}`));
    return;
  }
  const size = program.areaSize();
  output.clear();
  output.appendLine(bin);
  output.appendLine(hex);
  output.appendLine(L(`${program.binary.length} バイト、${hex4(program.origin)}〜${hex4(program.end - 1)}、開始 ${hex4(program.entry())}`,
    `${program.binary.length} bytes, ${hex4(program.origin)}-${hex4(program.end - 1)}, starts at ${hex4(program.entry())}`));
  output.appendLine("");
  if (size !== undefined) {
    output.appendLine(L(`機械語の領域の確保（${size.toString(16).toUpperCase()}h バイト。最初に 1 回だけ。BASIC の RUN モードで MON と打ってモニタに入り、USER で確保します）`, `Reserve the machine-code area (${size.toString(16).toUpperCase()}h bytes, once: MON in BASIC's RUN mode enters the monitor, USER reserves it)`));
    output.appendLine("  MON");
    output.appendLine(`  USER${hex4(program.end - 1)}`);
  } else {
    output.appendLine(L("機械語の領域（0100h〜76FFh）に収まらないアドレスなので、確保の手順はありません。", "It does not lie in the machine-code area (0100h-76FFh), so there is nothing to reserve."));
  }
  output.appendLine(L("実行（BASIC の RUN モードで）", "Run (in BASIC's RUN mode)"));
  output.appendLine(`  CALL &H${hex4(program.entry())}`);
  output.show(true);
  const reveal = L("エクスプローラーで表示", "Show in Explorer");
  const choice = await vscode.window.showInformationMessage(L(`${path.basename(bin)} と ${path.basename(hex)} を作成しました。`, `Made ${path.basename(bin)} and ${path.basename(hex)}.`), reveal);
  if (choice === reveal) await vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(bin));
}
