// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/dap.test.ts (the stand-in for vscode, 2026-12-01) and made over for the PC-G850 (Z80).
// A stand-in for the few parts of the vscode module the debug adapters use, so that they run
// under node --test: `import * as vscode from "vscode"` gets it once installVscode() has run.
import * as fs from "node:fs";
import Module from "node:module";

class Emitter<T> {
  private listeners: Array<(value: T) => void> = [];
  readonly event = (listener: (value: T) => void) => { this.listeners.push(listener); return { dispose: () => undefined }; };
  fire(value: T): void { this.listeners.forEach(l => l(value)); }
  dispose(): void { this.listeners = []; }
}

/** `workspace`: more of vscode.workspace (findFiles, textDocuments...), for what else a test uses. */
export function installVscode(settings: Record<string, unknown>, workspace: Record<string, unknown> = {}): void {
  const fakeVscode = {
    EventEmitter: Emitter,
    Uri: { file: (p: string) => ({ fsPath: p, scheme: "file", toString: () => p }) },
    workspace: {
      openTextDocument: async (uri: { fsPath: string }) => ({ getText: () => fs.readFileSync(uri.fsPath, "utf8") }),
      getConfiguration: (section: string) => ({ get: (key: string, fallback?: unknown) => settings[`${section}.${key}`] ?? fallback }),
      getWorkspaceFolder: () => undefined,
      workspaceFolders: undefined,
      ...workspace
    },
    window: {}
  };
  const load = (Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown });
  const realLoad = load._load;
  load._load = (request: string, ...rest: unknown[]) => request === "vscode" ? fakeVscode : realLoad(request, ...rest);
}

export type Msg = { type: string; command?: string; event?: string; body?: any; success?: boolean; message?: string; request_seq?: number };
