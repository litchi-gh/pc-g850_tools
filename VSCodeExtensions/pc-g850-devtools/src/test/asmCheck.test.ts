// The checks of a file that another source INCLUDEs: it is assembled in that source (src/asmCheck.ts),
// and the issues in its lines are shown where they are in it (issuesIn, src/asm/assembler.ts).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { AsmHost, assemble, issuesIn, lintAsm } from "../asm/assembler";
import { LintIssue } from "../core";
import { installVscode } from "./fakeVscode";

// The documents open in the editor, and the folder findFiles looks in.
const open: Array<{ uri: { fsPath: string; scheme: string; toString(): string }; languageId: string; isClosed: boolean; getText(): string }> = [];
let workspace = "";
const sourcesIn = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? sourcesIn(path.join(dir, e.name)) : /\.(asm|s|inc)$/i.test(e.name) ? [path.join(dir, e.name)] : []);
const uri = (p: string) => ({ fsPath: p, scheme: "file", toString: () => p });
installVscode({}, {
  textDocuments: open,
  findFiles: async () => sourcesIn(workspace).map(uri)
});

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850check-"));
after(() => fs.rmSync(folder, { recursive: true, force: true }));
const disk: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

/** Writes the files of a workspace and makes it the one findFiles looks in. */
function files(name: string, contents: Record<string, string[]>): string {
  workspace = path.join(folder, name);
  for (const [file, lines] of Object.entries(contents)) {
    fs.mkdirSync(path.dirname(path.join(workspace, file)), { recursive: true });
    fs.writeFileSync(path.join(workspace, file), lines.join("\n"));
  }
  return workspace;
}

const MAIN = [
  "        ORG   0100H",
  "BUF     EQU   7000H",
  "start:  CALL  helper",
  "        RET",
  "        INCLUDE \"lib.inc\"",
  "        END"
];
const LIB = [
  "; Uses names of main.asm.",
  "helper: LD    HL,BUF",
  "        LD    A,(start)",
  "        RET"
];
const errors = (issues: LintIssue[]): LintIssue[] => issues.filter(i => i.severity === "error");
const brief = (issues: LintIssue[]): string[] => issues.map(i => `${i.code} ${i.range.line}:${i.range.start}-${i.range.end} ${i.message}`);

describe("checks in the source that includes a file", () => {
  const dir = files("pure", { "main.asm": MAIN, "lib.inc": LIB });
  const main = path.join(dir, "main.asm"), lib = path.join(dir, "lib.inc");
  const inMain = (lines: Record<string, string[]>): LintIssue[] => {
    const host: AsmHost = { readText: f => (lines[path.basename(f)] ?? disk.readText(f)?.split("\n"))?.join("\n"), readBinary: () => undefined };
    return assemble((lines["main.asm"] ?? MAIN).join("\n"), { filePath: main, host }).issues;
  };

  it("the names of the other source are defined there", () => {
    const alone = errors(lintAsm(LIB.join("\n"), { filePath: lib, host: disk }));
    assert.deepEqual(alone.map(i => i.code), ["ASM031", "ASM031"], "by itself, BUF and start are not defined");
    assert.deepEqual(inMain({}), []);
    assert.deepEqual(issuesIn(inMain({}), lib), []);
  });

  it("a mistake in the file is on its own line and column", () => {
    const wrong = ["helper: LD    HL,BUF", "        LD    A,(nothere)", "        FOO", "        RET"];
    const all = inMain({ "lib.inc": wrong });
    // As before for the source: on the INCLUDE line, with the file's name in front.
    assert.deepEqual(all.map(i => [i.code, i.range.line, i.message.startsWith("lib.inc")]), [["ASM020", 4, true], ["ASM031", 4, true]]);
    const found = issuesIn(all, lib);
    assert.deepEqual(found.map(i => [i.code, i.range.line, i.range.start, i.range.end]), [
      ["ASM031", 1, wrong[1].indexOf("nothere"), wrong[1].indexOf("nothere") + 7],
      ["ASM020", 2, 8, 11]
    ]);
    // The same as when the file has the mistake by itself.
    const alone = lintAsm(["BUF EQU 0", "start:", ...wrong].join("\n"), { filePath: lib, host: disk });
    assert.deepEqual(found.map(i => i.message), [alone.find(i => i.code === "ASM031")!.message, alone.find(i => i.code === "ASM020")!.message]);
    assert.ok(found.every(i => !i.message.includes("lib.inc")));
  });

  it("a mistake of the source is not the file's", () => {
    const all = inMain({ "main.asm": [...MAIN.slice(0, 3), "        LD    A,nowhere", ...MAIN.slice(3)] });
    assert.deepEqual(all.map(i => [i.code, i.range.line]), [["ASM031", 3]]);
    assert.equal(all[0].origin, undefined);
    assert.deepEqual(issuesIn(all, lib), []);
  });

  it("a mistake deeper in is on the INCLUDE line of the file, as by itself", () => {
    const nested = files("nested", {
      "main.asm": ["        ORG   0100H", "BUF     EQU   7000H", "        INCLUDE \"mid.inc\"", "        END"],
      "mid.inc": ["; The middle.", "        INCLUDE \"sub/lib.inc\"", "start:  RET"],
      "sub/lib.inc": ["helper: LD    HL,BUF", "        LD    A,(start)", "        FOO", "        RET"]
    });
    const all = lintAsm(fs.readFileSync(path.join(nested, "main.asm"), "utf8"), { filePath: path.join(nested, "main.asm"), host: disk });
    assert.deepEqual(brief(all), [`ASM020 2:8-25 mid.inc > sub/lib.inc: ${all[0].message.slice("mid.inc > sub/lib.inc: ".length)}`]);
    const mid = path.join(nested, "mid.inc");
    const alone = lintAsm(fs.readFileSync(mid, "utf8"), { filePath: mid, host: disk });
    assert.deepEqual(brief(issuesIn(all, mid)), brief(alone.filter(i => i.code === "ASM020")));
    assert.deepEqual(brief(issuesIn(all, path.join(nested, "sub", "lib.inc"))).map(s => s.split(" ")[1]), ["2:8-11"]);
  });

  it("a file included twice has its issues once", () => {
    const twice = inMain({ "main.asm": [...MAIN.slice(0, 5), "        INCLUDE \"lib.inc\"", "        END"], "lib.inc": ["        FOO"] });
    assert.equal(twice.filter(i => i.code === "ASM020").length, 2);
    assert.equal(issuesIn(twice, lib).length, 1);
  });
});

describe("checks of an open file in the workspace (checkAsm)", () => {
  // Loaded only now, after the stand-in for vscode is in place.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { checkAlone, checkAsm } = require("../asmCheck") as typeof import("../asmCheck.js");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AsmNames } = require("../definitionProvider") as typeof import("../definitionProvider.js");
  const settings = () => ({ includeDirectories: [], defines: {} });
  const names = () => new AsmNames(disk, settings);
  const document = (file: string, text?: string) => ({ uri: uri(file), languageId: "pc-g850-asm", isClosed: false, getText: () => text ?? fs.readFileSync(file, "utf8") });
  const check = (doc: ReturnType<typeof document>) => {
    open.splice(0, open.length, ...open.filter(d => d.uri.fsPath !== doc.uri.fsPath), doc);
    return checkAsm(doc as never, names(), disk, settings);
  };

  it("is assembled in the topmost source: .asm first, then by path", async () => {
    const dir = files("roots", {
      "zz.asm": MAIN.map(l => l.replace("lib.inc", "mid.inc")),
      "mid.inc": ["        INCLUDE \"lib.inc\""],
      "lib.inc": LIB,
      "alt.s": ["        INCLUDE \"lib.inc\""],
      "solo.asm": ["        ORG 0100H", "        RET"]
    });
    open.length = 0;
    const result = await check(document(path.join(dir, "lib.inc")));
    assert.equal(result.root, path.join(dir, "zz.asm"));
    assert.deepEqual(result.issues, []);
    assert.ok(result.files.some(f => f === path.join(dir, "mid.inc")));
    const roots = await names().roots(document(path.join(dir, "lib.inc")) as never);
    assert.deepEqual(roots.map(r => path.basename(r)), ["zz.asm", "alt.s"]);
  });

  it("uses what the editors have, saved or not", async () => {
    const dir = files("unsaved", { "main.asm": MAIN, "lib.inc": LIB });
    open.length = 0;
    // The source in the editor no longer defines BUF; the file in the editor has a mistake that is not saved.
    open.push(document(path.join(dir, "main.asm"), MAIN.filter(l => !l.startsWith("BUF")).join("\n")));
    const result = await check(document(path.join(dir, "lib.inc"), [...LIB, "        FOO"].join("\n")));
    assert.deepEqual(result.issues.map(i => [i.code, i.range.line, i.range.start]), [["ASM031", 1, LIB[1].indexOf("BUF")], ["ASM020", 4, 8]]);
  });

  it("with no source that includes it, by itself as before", async () => {
    const dir = files("alone", { "solo.inc": LIB, "other.asm": ["        RET"] });
    open.length = 0;
    const doc = document(path.join(dir, "solo.inc"));
    const result = await check(doc);
    assert.equal(result.root, undefined);
    assert.deepEqual(result.issues, checkAlone(doc as never, disk, settings));
    assert.deepEqual(errors(result.issues).map(i => i.code), ["ASM031", "ASM031"]);
  });
});
