// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/extension.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The languages (BASIC and Z80 assembly), their checks, completion, hover and go to definition, the assemble
// command; the emulator, the debugger, the tests and the setup check (registerEmulator), the command g850 on PATH;
// the dot editor and the project commands (registerProject).
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { AsmHost } from "./asm/assembler";
import { assemblerInvocation, Invocation } from "./asm/invocation";
import { checkAsm } from "./asmCheck";
import { chooseSyntax } from "./asm/builtinSyntax";
import { AsmHoverProvider } from "./asmHover";
import { BasicCompletionProvider, BasicHoverProvider } from "./basic/providers";
import { AsmCompletionProvider } from "./completionProvider";
import { LintIssue } from "./core";
import { AsmDefinitionProvider, AsmNames } from "./definitionProvider";
import { pcG850Dialect } from "./dialects/pcG850";
import { assemblerFile, assemblerOptions, isSdasSource, sdasOptions, setIncludeFolder } from "./emu/config";
import { buildSdas, missingSdas } from "./asm/sdas";
import { L, setLanguage } from "./l10n";
import { lint } from "./linter/parser";
import { IncbinLinkProvider, LcdEditorProvider } from "./lcd/lcdEditor";
import { SprEditorProvider } from "./lcd/sprEditor";
import { copyIncludes, newPicture, newProgram, placeSkill } from "./project/commands";
import { G850ConfigurationProvider, G850DebugAdapter } from "./debug/adapter";
import { CIssue } from "./c/zcc";
import { BasicDebugAdapter, isBasicProgram } from "./debug/basicAdapter";
import { BuiltinIssue } from "./c/builtin";
import { BuiltinCDebugAdapter, isBuiltinCProgram } from "./debug/builtinCAdapter";
import { setupCIntelliSense } from "./project/cIntelliSense";
import { ensureSetup, machineConfig, showSetupError } from "./emu/config";
import { DebugPanel } from "./emu/debugPanel";
import { MachineHub } from "./emu/hub";
import { makeBin } from "./emu/makeBin";
import { EmulatorPanel } from "./emu/panel";
import { startMachine } from "./emu/prepare";
import { registerTests } from "./emu/testController";
import { SetupPanel } from "./setup/panel";

const basicSource = "pc-g850-basic";
const asmSource = "pc-g850-asm";

export const fileHost: AsmHost = {
  readText(filePath: string): string | undefined {
    try {
      return fs.readFileSync(filePath, "utf8");
    } catch {
      return undefined;
    }
  },
  readBinary(filePath: string): Uint8Array | undefined {
    try {
      return fs.readFileSync(filePath);
    } catch {
      return undefined;
    }
  }
};

function toDiagnostic(result: LintIssue, source: string): vscode.Diagnostic {
  const severity = result.severity === "error"
    ? vscode.DiagnosticSeverity.Error
    : result.severity === "warning"
      ? vscode.DiagnosticSeverity.Warning
      : vscode.DiagnosticSeverity.Information;
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(result.range.line, result.range.start, result.range.line, result.range.end),
    result.message,
    severity
  );
  diagnostic.code = result.code;
  diagnostic.source = source;
  return diagnostic;
}

const same = (a: string, b: string): boolean => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

async function openAs(languageId: string, displayName: string, resource: vscode.Uri | undefined, refresh: (document: vscode.TextDocument) => void): Promise<void> {
  const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
  if (!uri) {
    void vscode.window.showInformationMessage(L(`${displayName} として開くファイルを選択してください。`, `Select a file to open as ${displayName}.`));
    return;
  }
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    const target = document.languageId === languageId ? document : await vscode.languages.setTextDocumentLanguage(document, languageId);
    await vscode.window.showTextDocument(target);
    refresh(target);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    void vscode.window.showErrorMessage(L(`ファイルを ${displayName} として開けませんでした: ${message}`, `Could not open the file as ${displayName}: ${message}`));
  }
}

export function activate(context: vscode.ExtensionContext): void {
  setLanguage(vscode.env.language);
  setIncludeFolder(path.join(context.extensionPath, "inc"));
  const basicDiagnostics = vscode.languages.createDiagnosticCollection(basicSource);
  const asmDiagnostics = vscode.languages.createDiagnosticCollection(asmSource);
  const output = vscode.window.createOutputChannel("PC-G850");
  context.subscriptions.push(basicDiagnostics, asmDiagnostics, output);

  const names = new AsmNames(fileHost, resource => ({ includeDirectories: assemblerOptions(resource).includeDirectories }));
  // The last check of each ASM document (a later one wins), and the files it read.
  const asmRuns = new Map<string, number>();
  const asmFiles = new Map<string, readonly string[]>();
  const asmLater = new Map<string, NodeJS.Timeout>();
  context.subscriptions.push({ dispose: () => asmLater.forEach(timer => clearTimeout(timer)) });

  const refresh = (document: vscode.TextDocument): void => {
    if (document.languageId === basicSource) {
      const config = vscode.workspace.getConfiguration("pcG850.basic", document.uri);
      const results = lint(document.getText(), pcG850Dialect, {
        requireLineNumbers: config.get<boolean>("requireLineNumbers", true),
        checkMissingTargets: config.get<boolean>("checkMissingTargets", true)
      });
      basicDiagnostics.set(document.uri, results.map(result => toDiagnostic(result, basicSource)));
    } else if (document.languageId === asmSource) {
      // A file that a source of the workspace INCLUDEs is checked in that source (src/asmCheck.ts).
      const key = document.uri.toString();
      const run = (asmRuns.get(key) ?? 0) + 1;
      asmRuns.set(key, run);
      checkAsm(document, names, fileHost, assemblerOptions).then(check => {
        if (asmRuns.get(key) !== run || document.isClosed) return;
        asmFiles.set(key, check.files);
        asmDiagnostics.set(document.uri, check.issues.map(result => toDiagnostic(result, asmSource)));
      }, (error: unknown) => output.appendLine(error instanceof Error ? error.message : String(error)));
    }
  };

  // Editing a source (a root, or another file it INCLUDEs) changes the issues of the open files checked in that root: they are checked again a moment later.
  const refreshIncluded = (changed: vscode.TextDocument): void => {
    if (changed.uri.scheme !== "file") return;
    for (const other of vscode.workspace.textDocuments) {
      const key = other.uri.toString();
      if (other === changed || other.languageId !== asmSource || !(asmFiles.get(key) ?? []).some(file => same(file, changed.uri.fsPath))) continue;
      clearTimeout(asmLater.get(key));
      asmLater.set(key, setTimeout(() => { asmLater.delete(key); if (!other.isClosed) refresh(other); }, 300));
    }
  };

  const refreshAsmDocuments = (): void => {
    vscode.workspace.textDocuments.filter(document => document.languageId === asmSource).forEach(refresh);
  };

  const assemble = async (): Promise<void> => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== asmSource) {
      void vscode.window.showInformationMessage(L("PC-G850 アセンブリのファイルを開いてから実行してください。", "Open a PC-G850 assembly file first."));
      return;
    }
    const document = editor.document;
    if (document.uri.scheme !== "file") {
      void vscode.window.showInformationMessage(L("アセンブルするにはファイルを保存してください。", "Save the file to assemble it."));
      return;
    }
    // A source for SDCC's sdasz80 is built with it; the Intel HEX goes beside the source.
    if (isSdasSource(document.uri.fsPath, document.getText())) { await assembleWithSdas(document); return; }
    const config = vscode.workspace.getConfiguration("pcG850.asm", document.uri);
    const command = assemblerFile(document.uri);
    if (!command) {
      void vscode.window.showWarningMessage(L("g850asm が見つかりません（設定 pcG850.asm.assemblerPath にも PATH にもありません）。", "g850asm was not found (neither in the setting pcG850.asm.assemblerPath nor on PATH)."));
      return;
    }
    if (document.isDirty) await document.save();
    const source = document.uri.fsPath;
    const args = [source];
    const settings = assemblerOptions(document.uri);
    for (const dir of settings.includeDirectories) args.push("-I", dir);
    // The syntax: g850asm judges it from the source too (--syntax auto); a source for the built-in assembler takes no -D.
    if (settings.syntax === "builtin" || settings.syntax === "g850asm") args.push("--syntax", settings.syntax);
    if (chooseSyntax(document.getText(), settings.syntax, source).syntax === "g850asm") {
      for (const [name, value] of Object.entries(config.get<Record<string, number>>("defines", {}))) if (/^[A-Za-z_.][\w.]*$/.test(name) && Number.isFinite(value)) args.push("-D", `${name}=${value}`);
    }
    output.clear();
    output.show(true);
    output.appendLine(`> ${command} ${args.join(" ")}`);
    let invocation: Invocation;
    try {
      invocation = assemblerInvocation(command, args);
    } catch (error) {
      void vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
      return;
    }
    execFile(invocation.file, [...invocation.args], { cwd: path.dirname(source), windowsHide: true, windowsVerbatimArguments: invocation.verbatim }, (error, stdout, stderr) => {
      if (stdout) output.append(stdout);
      if (stderr) output.append(stderr);
      if (error && !stdout && !stderr) output.appendLine(error.message);
      if (error) {
        void vscode.window.showErrorMessage(L("アセンブルに失敗しました。出力パネル「PC-G850」を確認してください。", "Assembly failed. See the \"PC-G850\" output panel."));
      } else {
        void vscode.window.showInformationMessage(L(`アセンブルしました: ${path.basename(source, path.extname(source))}.bin`, `Assembled: ${path.basename(source, path.extname(source))}.bin`));
      }
    });
  };

  const assembleWithSdas = async (document: vscode.TextDocument): Promise<void> => {
    const settings = sdasOptions(document.uri);
    if (!settings.sdcc) { void vscode.window.showWarningMessage(missingSdas()); return; }
    if (document.isDirty) await document.save();
    const source = document.uri.fsPath;
    output.clear();
    output.show(true);
    const build = await buildSdas(source, settings);
    for (const c of build.command.split("\n").filter(c => c)) output.appendLine(`> ${c}`);
    const said = build.output.split(/\r?\n/).filter(l => l.trim() && !/^ASlink >>/.test(l));
    for (const l of said) output.appendLine(l);
    for (const i of build.issues) output.appendLine(`${i.file}:${i.line}:${i.column}: ${i.severity}: ${i.message}`);
    if (!build.ok) { void vscode.window.showErrorMessage(L("sdasz80 で組めませんでした。出力パネル「PC-G850」を確認してください。", "sdasz80 could not build it. See the \"PC-G850\" output panel.")); return; }
    const target = source.replace(/\.[^./\\]*$/, "") + ".ihx";
    fs.copyFileSync(build.ihx, target);
    output.appendLine(L(`できた Intel HEX: ${target}`, `The Intel HEX made: ${target}`));
    void vscode.window.showInformationMessage(L(`組みました: ${path.basename(target)}`, `Assembled: ${path.basename(target)}`));
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("pcG850.openAsBasic", (resource?: vscode.Uri) => openAs(basicSource, "PC-G850 BASIC", resource, refresh)),
    vscode.commands.registerCommand("pcG850.openAsAsm", (resource?: vscode.Uri) => openAs(asmSource, L("PC-G850 アセンブリ", "PC-G850 assembly"), resource, refresh)),
    vscode.commands.registerCommand("pcG850.assemble", assemble),
    vscode.languages.registerDefinitionProvider(asmSource, new AsmDefinitionProvider(names)),
    vscode.languages.registerCompletionItemProvider(asmSource, new AsmCompletionProvider(names), ...AsmCompletionProvider.triggers),
    vscode.languages.registerHoverProvider(asmSource, new AsmHoverProvider(names)),
    vscode.languages.registerCompletionItemProvider(basicSource, new BasicCompletionProvider(), ...BasicCompletionProvider.triggers),
    vscode.languages.registerHoverProvider(basicSource, new BasicHoverProvider()),
    vscode.workspace.onDidOpenTextDocument(refresh),
    vscode.workspace.onDidChangeTextDocument(event => {
      refresh(event.document);
      if (event.document.languageId === asmSource) refreshIncluded(event.document);
    }),
    // INCLUDE / INCBIN contents are read from disk, so re-lint the open ASM files whenever a file is saved
    // (and look again for the sources that include them: their INCLUDEs may have changed).
    vscode.workspace.onDidSaveTextDocument(() => {
      names.forget();
      refreshAsmDocuments();
    }),
    vscode.workspace.onDidCloseTextDocument(document => {
      basicDiagnostics.delete(document.uri);
      asmDiagnostics.delete(document.uri);
      const key = document.uri.toString();
      asmRuns.delete(key);
      asmFiles.delete(key);
      clearTimeout(asmLater.get(key));
      asmLater.delete(key);
    }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration("pcG850.basic") || event.affectsConfiguration("pcG850.asm")) {
        vscode.workspace.textDocuments.forEach(refresh);
      }
    })
  );
  vscode.workspace.textDocuments.forEach(refresh);
  registerEmulator(context, output);
  // The command g850 in VS Code's terminal.
  const bin = path.join(context.extensionPath, "bin"), variables = context.environmentVariableCollection;
  variables.clear();
  variables.description = L("コマンド g850 を使えるようにします。", "Makes the command g850 available.");
  variables.append("PATH", path.delimiter + bin);
  if (process.platform !== "win32") { try { fs.chmodSync(path.join(bin, "g850"), 0o755); } catch { /* not ours to change */ } }
  // Phase 3: the dot editor, new program / copy includes / place skill commands.
  registerProject(context, names);
}

// ---- The emulator: panel, debugger, tests, the setup check ----

function registerEmulator(context: vscode.ExtensionContext, output: vscode.OutputChannel): void {
  const hub = new MachineHub();
  const log = vscode.window.createOutputChannel(L("PC-G850 エミュレータ", "PC-G850 Emulator"));
  // What zcc told of a C program at its last build, in the Problems.
  const cDiagnostics = vscode.languages.createDiagnosticCollection("zcc");
  context.subscriptions.push(hub, log, cDiagnostics);
  const reportC = (_file: string, issues: readonly CIssue[], source = "zcc"): void => {
    cDiagnostics.clear();
    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const i of issues) {
      const d = new vscode.Diagnostic(new vscode.Range(i.line - 1, i.column - 1, i.line - 1, 1000), i.message, i.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
      d.source = source;
      byFile.set(i.file, [...(byFile.get(i.file) ?? []), d]);
    }
    for (const [file, list] of byFile) cDiagnostics.set(vscode.Uri.file(file), list);
  };
  // What the machine's own languages found at the last run, in the Problems: the built-in C, the built-in assembler.
  const machineReport = (name: string, source: string): ((issues: readonly BuiltinIssue[]) => void) => {
    const diagnostics = vscode.languages.createDiagnosticCollection(name);
    context.subscriptions.push(diagnostics);
    return issues => {
      diagnostics.clear();
      const byFile = new Map<string, vscode.Diagnostic[]>();
      for (const i of issues) {
        const d = new vscode.Diagnostic(new vscode.Range(i.line - 1, i.column - 1, i.line - 1, 1000), i.message, i.severity === "error" ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
        d.source = source;
        byFile.set(i.file, [...(byFile.get(i.file) ?? []), d]);
      }
      for (const [file, list] of byFile) diagnostics.set(vscode.Uri.file(file), list);
    };
  };
  const reportBuiltin = machineReport("pc-g850-c", L("本体の C", "built-in C"));
  const reportBuiltinAsm = machineReport("pc-g850-builtin-asm", L("本体のアセンブラ", "built-in assembler"));

  // A machine of its own for the panel (when no debug session has one): BASIC's prompt, running.
  const startFree = async (): Promise<void> => {
    if (hub.current?.client.alive) return;
    const scope = vscode.window.activeTextEditor?.document.uri;
    const client = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: L("PC-G850 を起動しています…", "Starting the PC-G850…") }, () =>
      startMachine(machineConfig(context.extensionPath, scope), text => log.appendLine(text)));
    client.on("exit", () => hub.detach(client));
    hub.attach({ client, label: L("エミュレータ", "Emulator"), debugging: false });
    if (hub.current?.client !== client) return;
    await client.continue(vscode.workspace.getConfiguration("pcG850").get<number>("speed", 1));
  };
  const showPanel = (focus = false): void => { EmulatorPanel.show(context, hub, startFree, focus); };

  context.subscriptions.push(
    vscode.commands.registerCommand("pcG850.openEmulator", async () => {
      showPanel(true);
      for (;;) {
        try { await startFree(); return; } catch (error) { if (!await showSetupError(error)) return; }
      }
    }),
    vscode.commands.registerCommand("pcG850.openDebugger", () => DebugPanel.show(context, hub)),
    vscode.commands.registerCommand("pcG850.debugFile", (resource?: vscode.Uri) => launchFile(resource, false)),
    vscode.commands.registerCommand("pcG850.runFile", (resource?: vscode.Uri) => launchFile(resource, true)),
    vscode.commands.registerCommand("pcG850.makeBin", (resource?: vscode.Uri) => makeBin(resource, fileHost, output)),
    vscode.commands.registerCommand("pcG850.checkSetup", () => SetupPanel.show(context)),
    vscode.debug.registerDebugConfigurationProvider("pc-g850", new G850ConfigurationProvider((scope, rom) => ensureSetup(context.extensionPath, scope, { rom }))),
    vscode.debug.registerDebugAdapterDescriptorFactory("pc-g850", {
      createDebugAdapterDescriptor: session => new vscode.DebugAdapterInlineImplementation(isBasicProgram(session.configuration.program)
        ? new BasicDebugAdapter(hub, context.extensionPath, () => showPanel(false))
        // A C file for the machine's own compiler only runs (src/debug/builtinCAdapter.ts); one for z88dk is debugged.
        : isBuiltinCProgram(session.configuration)
          ? new BuiltinCDebugAdapter(hub, context.extensionPath, () => showPanel(false), reportBuiltin)
          : new G850DebugAdapter(session, hub, context.extensionPath, () => showPanel(false), reportC, reportBuiltinAsm))
    }),
    vscode.commands.registerCommand("pcG850.setupCIntelliSense", (resource?: vscode.Uri) => setupCIntelliSense(context.extensionPath, resource))
  );
  registerTests(context);
}

async function launchFile(resource: vscode.Uri | undefined, noDebug: boolean): Promise<void> {
  const uri = resource ?? vscode.window.activeTextEditor?.document.uri;
  if (!uri || uri.scheme !== "file") {
    void vscode.window.showInformationMessage(L("PC-G850 のアセンブリ、BASIC、C のファイルを開いてから実行してください。", "Open a PC-G850 assembly, BASIC or C file first."));
    return;
  }
  await vscode.debug.startDebugging(vscode.workspace.getWorkspaceFolder(uri), {
    type: "pc-g850", request: "launch", name: `PC-G850: ${path.basename(uri.fsPath)}`, program: uri.fsPath, mode: "basic", stopOnEntry: false
  }, { noDebug });
}

/** The dot editor (.lcd, .pixels, .spr), the links of INCBIN, and the commands that make files. */
function registerProject(context: vscode.ExtensionContext, names: AsmNames): void {
  const editorOptions = { webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: true };
  context.subscriptions.push(
    vscode.commands.registerCommand("pcG850.newProgram", (resource?: vscode.Uri) => newProgram(resource)),
    vscode.commands.registerCommand("pcG850.newPicture", (resource?: vscode.Uri) => newPicture(resource)),
    vscode.commands.registerCommand("pcG850.copyIncludes", (resource?: vscode.Uri) => copyIncludes(resource)),
    vscode.commands.registerCommand("pcG850.placeSkill", (resource?: vscode.Uri) => placeSkill(context.extensionPath, resource)),
    vscode.languages.registerDocumentLinkProvider(asmSource, new IncbinLinkProvider(document => names.options(document))),
    vscode.window.registerCustomEditorProvider(LcdEditorProvider.viewType, new LcdEditorProvider(context), editorOptions),
    vscode.window.registerCustomEditorProvider(SprEditorProvider.viewType, new SprEditorProvider(context), editorOptions)
  );
}

export function deactivate(): void {}
