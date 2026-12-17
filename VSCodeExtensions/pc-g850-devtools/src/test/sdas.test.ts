// Sources in SDCC's sdasz80 syntax (docs/tools/34_SDAS.md, docs/design/14_SDAS.md): how a source is told to be one,
// the extension's own assembler of the syntax (src/asm/sdasSyntax.ts), the listing and messages of sdasz80 read back
// (src/asm/sdas.ts), the INCLUDE files made for it (scripts/sdas-includes.js), and, when SDCC is there, the same bytes
// and lines as sdasz80 and sdldz80 give, g850 run and g850 test, and the debug adapter. SDCC is not part of this
// repository: those tests are skipped without it (G850_SDCC, PATH, or the usual folder), and nothing it puts out is
// kept here. The sources below are written for these tests.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { installVscode, Msg } from "./fakeVscode";
import { core, extensionRoot, repo, rom, server, skipReason } from "./places";
import { assemble, AsmHost } from "../asm/assembler";
import { chooseSyntax, detectSyntax, sdasLine } from "../asm/builtinSyntax";
import { buildSdasSync, DEFAULT_LINK_OPTIONS, findSdas, readSdasListing, sdasArguments, sdasIssues, sdldArguments } from "../asm/sdas";
import { evaluateSdas, linkBases, parseSdasLine, sdasOperands, sdasString } from "../asm/sdasSyntax";
import { setLanguage } from "../l10n";

const settings: Record<string, unknown> = { "pcG850.corePath": core, "pcG850.romPath": rom, "pcG850.serverPath": server, "pcG850.openPanelOnDebug": false, "pcG850.speed": 0 };
installVscode(settings);
setLanguage("ja");

const tools = findSdas();
const noSdas = tools ? false : "SDCC's sdasz80 not found (G850_SDCC, PATH or Program Files\\SDCC\\bin)";
const inc = path.join(extensionRoot, "inc", "sdas");
const samples = path.join(repo, "Samples", "Assembler", "Sdas");
const host: AsmHost = { readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } }, readBinary: () => undefined };
const root = fs.mkdtempSync(path.join(os.tmpdir(), "g850sdas-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const put = (name: string, text: string): string => { const f = path.join(root, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const ours = (file: string, includeDirectories: string[] = [inc]) => assemble(fs.readFileSync(file, "utf8"), { filePath: file, host, syntax: "auto", includeDirectories });
const errorsOf = (r: { issues: ReadonlyArray<{ severity: string; message: string; range: { line: number } }> }): string[] => r.issues.filter(i => i.severity === "error").map(i => `${i.range.line + 1}: ${i.message}`);
/** Address -> byte of what our assembler made. */
const bytesOf = (r: ReturnType<typeof assemble>): Map<number, number> => {
  const out = new Map<number, number>();
  for (const l of r.lines) for (let k = 0; k < l.length; k += 1) out.set(l.address + k, r.binary[l.address + k - r.origin]);
  return out;
};

// A wide source: instructions in each way of writing, numbers, expressions, data, an include, a macro and three areas.
const WIDE_INC = "; included\nPUTCHR = 0xBE62\n\t.macro\ttwice x\n\t.db\tx, x\n\tld\ta,#x\n\t.endm\n";
const WIDE = [
  "\t.module\twide", "\t.include \"wide.inc\"\t; a comment after the name", "\t.area\t_CODE", "start::",
  "\tld\ta,#0x41", "\tcall\tPUTCHR", "\tld\tb,2(ix)", "\tld\t-1(iy),#5", "\tld\t(ix+3),a", "\tld\thl,#msg", "\tld\t(count),a", "\tld\thl,(count)",
  "00001$:\tdjnz\t00001$", "\tjr\tnz,start", "\tjp\tz,start", "\tcall\tnc,start", "\tret\tc", "\ttwice 3",
  "\tex\taf,af", "\tex\taf,af'", "\tex\t(sp),ix", "\tjp\t(hl)", "\tjp\t(iy)", "\tin\ta,(0x10)", "\tout\t(#0x11),a", "\tin\tb,(c)", "\tout\t(c),e",
  "\tim\t2", "\trst\t0x38", "\trst\t#0x10", "\tbit\t7,(hl)", "\tset\t#3,b", "\tres\t0,2(ix)", "\tadd\ta,#1", "\tadd\t#2", "\tsub\ta,#1", "\tand\t#0x0F",
  "\tadc\thl,de", "\tsbc\thl,bc", "\tadd\tix,bc", "\tinc\t(ix)", "\tpush\taf", "\tpop\tiy", "\tld\ta,i", "\tldir", "\tneg",
  "\tld\ta,#'A", "\tld\ta,#'B'", "\tld\thl,#\"AB", "\tld\ta,#<0x1234", "\tld\ta,#>0x1234", "\tld\thl,#1+2*3<<1|0x100", "\tld\tde,#~0", "\tld\thl,#.",
  "\tld\ta,#0b1010", "\tld\ta,#0o17", "\tld\ta,#0q17", "\tld\ta,#0d10", "\tld\ta,#0h1F", "\tld\ta,#7%3", "\tld\ta,#5^3", "\tret",
  "msg:\t.ascii\t\"HI;THERE\"", "\t.asciz\t/X/", "\t.ascis\t\"AB\"", "\t.str\t\"s\"", "\t.db\t1,2,'a", "\t.byte\t0x80", "\t.dw\tstart,0x1234", "\t.ds\t3", "\t.blkw\t1",
  "\t.even", "\t.db\t1", "\t.odd", "\t.db\t2", "\t.bndry\t8", "\t.db\t3",
  "X = 5", "Y == X+1", "Z =: Y*2", "W .equ 7", "\t.db\tX,Y,Z,W",
  "\t.area\t_DATA", "count:\t.ds\t2", "v:\t.dw\tcount", "\t.area\t_BSS", "w:\t.ds\t4", "\t.area\t_CODE", "\tld\thl,#w", "\tld\tde,#v", ""
].join("\n");
// Conditionals, repeats, an absolute area, reusable labels and the undocumented instructions.
const MORE = [
  "\t.area\t_CODE", "\tld\thl,#tbl", "\t.area\t_TAB (ABS)", "\t.org\t0x7000", "tbl:\t.db\t1,2,3", "\t.org\t0x7010", "\t.dw\ttbl", "\t.area\t_CODE",
  "\t.if\t1", "\tnop", "\t.else", "\thalt", "\t.endif", "\t.ifdef\ttbl", "\tinc\ta", "\t.endif", "\t.ifndef\tnothere", "\tinc\tb", "\t.endif",
  "\t.iif\t1, inc c", "\t.iif\t0, inc d", "\t.rept\t3", "\tinc\te", "\t.endm", "\t.irp\tr,b,c,d", "\tdec\tr", "\t.endm", "\t.irpc\tr,hl", "\tinc\tr", "\t.endm",
  "a1:\tnop", "1$:\tjr\t1$", "b1:\tjr\t1$", "1$:\tjr\t2$", "2$:\tret",
  // A "?" argument left out is a new temporary label (10000$, 10001$ ...); the body names it without the "?".
  "\t.macro\tcount ?l", "l:\tdjnz\tl", "\t.endm", "c1:\tcount", "\tcount", "\tjr\t10001$", "\tcount x1", "\t.allow_undocumented", "\tsll\ta", "\tld\ta,ixh", "\tld\tiyl,#3", ""
].join("\n");
// Mistakes, each with the line sdasz80 tells it on.
const MISTAKES: Array<[string, string, number]> = [
  ["no-hash", "\tld\ta,5\n", 1], ["hash-on-jump", "\tjp\t#0x200\n", 1], ["undefined", "\tnop\n\tcall\tNOPE\n", 2], ["far-jr", "\tjr\tfar\n\t.ds\t200\nfar:\tret\n", 1],
  ["sll", "\tsll\ta\n", 1], ["ixh", "\tld\ta,ixh\n", 1], ["no-such", "\tfoo\ta\n", 1], ["directive", "\t.bogus\t1\n", 1], ["twice", "a:\tnop\na:\tnop\n", 2],
  ["org-in-rel", "\t.org\t0x200\n", 1], ["missing-include", "\t.include \"missing.inc\"\n", 1], ["jp-hl", "\tjp\thl\n", 1], ["endif", "\t.endif\n", 1], ["ex-de-bc", "\tex\tde,bc\n", 1]
];

describe("sdas: which syntax a source is in", () => {
  it("is sdas for a file named *.s, a line only sdasz80 takes, the comment or the setting", () => {
    for (const line of ["start::", "1$:\tnop", "\tld b,2(ix)", "\t.area _CODE", "\t.globl\tx", "lbl:\t.ascii\t\"A\""]) assert.ok(sdasLine(line), line);
    for (const line of ["\tLD A,5", "X = 3", "10 LD A,5", "\tld a,(ix+2)", "\tld a,#5", "; .area in a comment", "\tJP (IX)", "\tLD (IX),A", "\tINC (IY)", "LOOP\tJP (IY)", "\tSUB (IX)", ".list:\tNOP"]) assert.ok(!sdasLine(line), line);
    assert.ok(sdasLine("\tinc 2(ix)"));
    assert.equal(detectSyntax("        ORG 100H\n        JP (IX)\n        LD (IX),A\n", "C:/x/a.asm").syntax, "g850asm");
    assert.equal(detectSyntax("\t.area _CODE\n\tld a,#1\n").syntax, "sdas");
    assert.equal(detectSyntax("\tld a,#1\n\tret\n", "C:/x/a.s").syntax, "sdas");
    assert.equal(detectSyntax("\tld a,#1\n\tret\n", "C:/x/a.asm").syntax, "g850asm");
    assert.equal(detectSyntax("; syntax: g850asm\n\tLD A,1\n", "C:/x/a.s").syntax, "g850asm");
    assert.equal(detectSyntax("10 LD A,1\n20 RET\n", "C:/x/a.s").syntax, "builtin");
    assert.equal(detectSyntax("; syntax: sdas\n\tnop\n").syntax, "sdas");
    assert.equal(chooseSyntax("\tLD A,1\n", "sdas").syntax, "sdas");
    assert.equal(chooseSyntax("\t.area _CODE\n", "g850asm").syntax, "g850asm");
  });
});

describe("sdas: the extension's assembler", () => {
  it("reads numbers, characters and expressions as sdasz80 does", () => {
    const symbol = (n: string): number => { const v = ({ X: 5, start: 0x100 } as Record<string, number>)[n]; if (v === undefined) throw new Error(n); return v; };
    const cases: Array<[string, number]> = [["0x10+'A", 0x51], ["<0x1234", 0x34], [">0x1234", 0x12], ["1+2*3<<1|0x100", 0x10e], ["0b101", 5], ["0h1F", 0x1f],
      ["0o17", 15], ["0q17", 15], ["0d10", 10], ["\"AB", 0x4241], ["'B'", 0x42], [".", 0x123], ["X*2", 10], ["7%3", 1], ["5^3", 6], ["6/4*2", 2], ["start+1", 0x101]];
    for (const [text, value] of cases) assert.equal(evaluateSdas(text, symbol, 0x123), value, text);
    assert.deepEqual(sdasString("\"A\\tB\\x41\\101\"; c"), { bytes: [0x41, 9, 0x42, 0x41, 0x41], rest: "; c" });
  });
  it("tells the operands sdasz80 does not take, and writes the index the g850asm way", () => {
    assert.deepEqual(sdasOperands("ld", ["a", "2(ix)"], false), ["a", "(ix+(2))"]);
    assert.deepEqual(sdasOperands("ld", ["-1(iy)", "#5"], false), ["(iy+(-1))", "#5"]);
    assert.deepEqual(sdasOperands("out", ["(#0x11)", "a"], false), ["(0x11)", "a"]);
    for (const [m, o] of [["rst", ["0x38"]], ["bit", ["7", "(hl)"]], ["set", ["#3", "b"]], ["im", ["2"]], ["call", ["nc", "start"]]] as const) assert.doesNotThrow(() => sdasOperands(m, o, false), m);
    assert.throws(() => sdasOperands("ld", ["a", "5"], false), /# を付けます/);
    assert.throws(() => sdasOperands("jp", ["#0x200"], false), /# を付けません/);
    assert.throws(() => sdasOperands("ld", ["a", "ixh"], false), /allow_undocumented/);
    assert.doesNotThrow(() => sdasOperands("ld", ["a", "ixh"], true));
    assert.throws(() => sdasOperands("in", ["f", "(c)"], true), /sdasz80 にない形/);
    assert.throws(() => sdasOperands("out", ["(c)", "#0"], true), /sdasz80 にない形/);
  });
  it("writes what sdasz80 writes for characters with their closing quote, '.' in data and long repeats", () => {
    const sdas = (text: string) => assemble(text, { syntax: "sdas", host, filePath: path.join(root, "q.s") });
    const chars = sdas("\t.area _CODE\nmsg:\t.db 'H','I',0\n\t.dw ((('A'))), 1\n");
    assert.deepEqual([errorsOf(chars), [...chars.binary]], [[], [0x48, 0x49, 0, 0x41, 0, 1, 0]]);
    const dot = sdas("\t.area _CODE\n\tld a,#1\n\t.db 1, 2, .\n\t.dw 0xFFFF, .\n");
    assert.deepEqual([...dot.binary], [0x3e, 1, 1, 2, 0x04, 0xff, 0xff, 0x07, 0x01]);
    assert.equal(sdas("\t.area _CODE\n\t.rept 5000\n\t.db 0xAA\n\t.endm\n\tret\n").binary.length, 5001);
  });
  it("stops a macro that calls itself twice at once, and takes any argument name", () => {
    const sdas = (text: string) => assemble(text, { syntax: "sdas", host, filePath: path.join(root, "m.s") });
    const codes = (r: ReturnType<typeof sdas>): string[] => r.issues.filter(i => i.severity === "error").map(i => i.code);
    for (const body of ["m\nm", "\tnop\n\tnop\nm\nm"]) {
      const started = Date.now();
      const r = sdas(`\t.area _CODE\n.macro m\n${body}\n.endm\nm\n`);
      assert.deepEqual(codes(r), ["ASM060"], body);
      assert.ok(Date.now() - started < 5000, body);
    }
    // Macros that each call the next ten times stop at the lines in all, not at the depth.
    const chain = Array.from({ length: 6 }, (_, n) => `.macro m${n}\n${`m${n + 1}\n`.repeat(10)}.endm\n`).join("");
    const wide = sdas(`\t.area _CODE\n${chain}.macro m6\nx = 1\n.endm\nm0\n`);
    assert.deepEqual(codes(wide), ["ASM060"]);
    assert.match(errorsOf(wide)[0], /20 万行/);
    // Characters of a regular expression in a name, and "$" in a value, are taken as they are.
    const odd = sdas("\t.area _CODE\n.macro m [x\n\t.db [x\n.endm\n\tm 1\n.irp *r,2\n\t.db *r\n.endm\n");
    assert.deepEqual([errorsOf(odd), [...odd.binary]], [[], [1, 2]]);
    const dollar = sdas("\t.area _CODE\n.macro m x\n\t.db x\n.endm\n\tm 0x10+$$&\n");
    assert.notEqual(dollar.binary[0], undefined);
  });
  it("tells what sdasz80 does not take: RST, IM and BIT out of range, IN alone", () => {
    for (const line of ["\trst 38", "\trst 2", "\tim 3", "\tbit 9,a", "\tin"]) {
      const r = assemble(`\t.area _CODE\n${line}\n`, { syntax: "sdas", host, filePath: path.join(root, "r.s") });
      assert.equal(errorsOf(r).length, 1, line);
    }
  });
  it("finds the comment after a quoted name or string", () => {
    assert.equal(parseSdasLine("\t.include \"g850_sdas.inc\"\t; a;b").rest, "\"g850_sdas.inc\"");
    assert.equal(parseSdasLine("\t.ascii\t\"A;B\" ; c").rest, "\"A;B\"");
    assert.equal(parseSdasLine("lbl::\tld a,#';' ; c").rest, "a,#';'");
    assert.equal(parseSdasLine("X = 3 ; c").assign?.expr, "3");
  });
  it("puts the areas one after another from the link options, with labels, lines and warnings", () => {
    assert.deepEqual([...linkBases(DEFAULT_LINK_OPTIONS)], [["_CODE", 0x100]]);
    assert.deepEqual([...linkBases(["-b", "_CODE=0x100", "-b", "_DATA=0x4000"])], [["_CODE", 0x100], ["_DATA", 0x4000]]);
    const source = "\t.area _DATA\nv:\t.dw start\n\t.area _CODE\nstart::\tld a,#5\n\tld b,#300\n\tjr start\n";
    const r = assemble(source, { filePath: path.join(root, "a.s"), syntax: "auto" });
    // _CODE first (it is always there), then _DATA.
    assert.equal(r.origin, 0x100);
    assert.deepEqual([...r.binary], [0x3e, 5, 0x06, 0x2c, 0x18, 0xfa, 0x00, 0x01]);
    assert.deepEqual(r.lines.map(l => [l.line, l.address, l.length]), [[1, 0x106, 2], [3, 0x100, 2], [4, 0x102, 2], [5, 0x104, 2]]);
    assert.deepEqual([...r.labels!].sort(), [["START", 0x100], ["V", 0x106]]);
    assert.deepEqual(r.issues.map(i => [i.severity, i.range.line + 1]), [["warning", 5]]);
    const far = assemble("\t.area _DATA\n\t.db 1,2\n", { filePath: path.join(root, "b.s"), syntax: "auto", linkOptions: ["-b", "_CODE=0x100", "-b", "_DATA=0x4000"] });
    assert.equal(far.origin, 0x4000);
  });
  it("tells a mistake in an included file on its own line", () => {
    put("bad/inc.inc", "\tnop\n\tld\ta,5\n");
    const r = ours(put("bad/main.s", "\t.area _CODE\n\t.include \"inc.inc\"\n\tret\n"));
    const e = r.issues.filter(i => i.severity === "error");
    assert.equal(e.length, 1);
    assert.match(e[0].message, /^inc\.inc\(2\): /);
    assert.equal(e[0].origin?.range.line, 1);
  });
});

describe("sdas: what sdasz80 and sdldz80 write, read back", () => {
  // A listing laid out as sdasz80 -l lays it: errors 0-3, address 4-11, bytes from 13, cycles 30-33, line number up to 38, source from 40.
  const row = (n: number, source: string, address?: number, bytes: number[] = [], value?: number): string => {
    let head = address === undefined ? "" : "    " + address.toString(16).toUpperCase().padStart(8, "0") + " " + bytes.map(b => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
    if (value !== undefined) head = head.padEnd(25) + value.toString(16).toUpperCase().padStart(8, "0");
    return head.padEnd(34) + String(n).padStart(5) + " " + source;
  };
  it("gives each line of the listing to its file and line, an include's lines to the included file", () => {
    const main = put("list/a.s", "\t.area _CODE\nstart::\n\tld a,#5\n\t.include \"b.inc\"\n\tjr start\nX = 3\n");
    const included = put("list/b.inc", "\tnop\n\tld hl,#0x1234\n");
    const listing = [row(1, "\t.area _CODE"), row(2, "start::", 0x100), row(3, "\tld a,#5", 0x100, [0x3e, 5]), row(4, "\t.include \"b.inc\""),
      row(1, "\tnop", 0x102, [0]), row(2, "\tld hl,#0x1234", 0x103, [0x21, 0x34, 0x12]), row(5, "\tjr start", 0x106, [0x18, 0xf8]), row(6, "X = 3", undefined, [], 3)].join("\r\n") + "\r\n";
    const lines = readSdasListing(listing, main, f => { try { return fs.readFileSync(f, "latin1"); } catch { return undefined; } });
    const placed = lines.filter(l => l.address !== undefined && l.bytes.length > 0).map(l => [path.basename(l.file), l.line + 1, l.address, l.bytes.length]);
    assert.deepEqual(placed, [["a.s", 3, 0x100, 2], ["b.inc", 1, 0x102, 1], ["b.inc", 2, 0x103, 3], ["a.s", 5, 0x106, 2]]);
    assert.equal(lines.find(l => l.text.startsWith("X = 3"))?.value, 3);
    assert.equal(path.resolve(lines[4].file), path.resolve(included));
  });
  it("reads the messages as mistakes, the linker's undefined name where it is used", () => {
    const main = put("msg/e.s", "\tld a,5\n\tcall NOPE\n");
    const issues = sdasIssues("e.s:1: Error: <a> Invalid Addressing Mode.\n?ASlink-Warning-Undefined Global NOPE referenced by module e\n", main,
      [{ file: main, line: 1, text: "\tcall NOPE", address: 0x102, bytes: [0xcd, 0, 0], errors: "", expanded: false }]);
    assert.deepEqual(issues.map(i => [path.basename(i.file), i.line, i.severity, i.message]), [["e.s", 1, "error", "<a> Invalid Addressing Mode."], ["e.s", 2, "error", "NOPE がどこにも決められていません（リンカ: Undefined Global）。"]]);
  });
  it("runs sdasz80 and sdldz80 with the listing, the map and the linked listing", () => {
    assert.deepEqual(sdasArguments(path.join(root, "a.s"), "o.rel", ["C:/inc"]), ["-plosffw", "-IC:/inc", "o.rel", "a.s"]);
    assert.deepEqual(sdldArguments("o.ihx", "o.rel"), ["-i", "-m", "-u", "-w", "-b", "_CODE=0x100", "o.ihx", "o.rel"]);
  });
  it("finds SDCC only where it is: a place set without sdasz80 is not looked past", () => {
    const nowhere = path.join(root, "no-sdcc");
    assert.equal(findSdas(nowhere), undefined);
    assert.equal(findSdas(undefined, { G850_SDCC: nowhere, PATH: process.env.PATH }), undefined);
    const fake = put("fake-sdcc/bin/" + (process.platform === "win32" ? "sdasz80.exe" : "sdasz80"), "");
    assert.deepEqual(findSdas(path.dirname(fake)), { sdas: fake, sdld: path.join(path.dirname(fake), process.platform === "win32" ? "sdldz80.exe" : "sdldz80") });
    assert.equal(findSdas(fake)?.sdas, fake);
  });
});

describe("sdas include files", () => {
  it("are as scripts/sdas-includes.js makes them from inc/*.inc, and every name in them assembles", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { made } = require(path.join(extensionRoot, "scripts", "sdas-includes.js")) as { made(root?: string): Array<[string, string]> };
    const files = made(extensionRoot);
    assert.deepEqual(files.map(([name]) => name), ["g850_sdas.inc", "hardware_sdas.inc", "keycode_sdas.inc"]);
    for (const [name, text] of files) {
      assert.equal(fs.readFileSync(path.join(inc, name), "utf8"), text, `inc/sdas/${name} is not up to date: node scripts/sdas-includes.js`);
      assert.ok(!text.includes("\r"), name);
    }
    const names = files.flatMap(([, text]) => [...text.matchAll(/^([A-Za-z_]\w*)\s+=/gm)].map(m => m[1]));
    assert.ok(names.length > 100, String(names.length));
    const source = put("inc/all.s", ["\t.area _CODE", ...files.map(([name]) => `\t.include "${name}"`), ...names.map(n => `\t.dw\t${n}`), ""].join("\n"));
    const r = ours(source);
    assert.deepEqual(errorsOf(r), []);
    assert.equal(r.binary.length, names.length * 2);
  });
});

describe("sdas samples", () => {
  it("are UTF-8 with LF and assemble without mistakes in the extension's assembler", { skip: fs.existsSync(samples) ? false : "no Samples/Assembler/Sdas" }, () => {
    const sources = fs.readdirSync(samples).filter(f => /\.s$/i.test(f)).map(f => path.join(samples, f));
    assert.ok(sources.length >= 2);
    for (const file of sources) {
      assert.ok(!fs.readFileSync(file, "utf8").includes("\r"), file);
      assert.deepEqual(errorsOf(ours(file)), [], file);
    }
  });
});

describe("sdas: parity with sdasz80 and sdldz80", { skip: noSdas }, () => {
  /** The bytes and lines sdasz80 and sdldz80 give, against ours. */
  const compare = (file: string): void => {
    const built = buildSdasSync(file, { sdcc: path.dirname(tools!.sdas), includeDirectories: [inc] });
    assert.ok(built.ok && built.program, built.output);
    const want = new Map<number, number>();
    for (const s of built.program!.segments) s.data.forEach((v, k) => want.set(s.origin + k, v));
    const r = ours(file);
    assert.deepEqual(errorsOf(r), [], file);
    assert.deepEqual([...bytesOf(r)].sort((a, b) => a[0] - b[0]), [...want].sort((a, b) => a[0] - b[0]), file);
    const lines = (list: ReadonlyArray<{ file: string; line: number; address: number; length: number }>): string[] => list.map(l => `${path.basename(l.file)}:${l.line}@${l.address.toString(16)}+${l.length}`);
    assert.deepEqual(lines(r.lines), lines(built.program!.lines), file);
  };
  it("gives the same bytes and lines for a wide source and for the conditionals, repeats and areas", () => {
    put("parity/wide.inc", WIDE_INC);
    compare(put("parity/wide.s", WIDE));
    compare(put("parity/more.s", MORE));
  });
  it("gives the same bytes and lines for the samples and for every name of the include files", { skip: fs.existsSync(samples) ? false : "no Samples/Assembler/Sdas" }, () => {
    for (const f of fs.readdirSync(samples).filter(f => /\.s$/i.test(f))) compare(path.join(samples, f));
    compare(path.join(root, "inc", "all.s"));
  });
  it("says so when sdasz80 stops with nothing said, and the editor marks the line", () => {
    // SDCC 4.6.0's sdasz80 stops on 1FH (not a number it reads) without a message.
    const file = put("mistakes/stops.s", "\t.area _CODE\n\tnop\n\tld\ta,#1FH\n");
    const built = buildSdasSync(file, { sdcc: path.dirname(tools!.sdas), includeDirectories: [inc] });
    assert.equal(built.ok, false);
    assert.match(built.issues.map(i => i.message).join("\n"), /何も言わずに止まりました/);
    assert.deepEqual(errorsOf(ours(file)).map(e => e.split(":")[0]), ["3"]);
  });
  it("tells the same mistakes on the same lines", () => {
    for (const [name, text, line] of MISTAKES) {
      const file = put(`mistakes/${name}.s`, text);
      const built = buildSdasSync(file, { sdcc: path.dirname(tools!.sdas), includeDirectories: [inc] });
      assert.equal(built.ok, false, name);
      assert.ok(built.issues.some(i => i.severity === "error" && i.line === line), `${name}: sdasz80 ${JSON.stringify(built.issues)}`);
      assert.ok(errorsOf(ours(file)).some(e => e.startsWith(`${line}: `)), `${name}: ours ${JSON.stringify(errorsOf(ours(file)))}`);
    }
  });
});

describe("sdas: g850 with SDCC", { skip: noSdas || skipReason }, () => {
  const g850 = (...args: string[]): { code: number | null; out: string; err: string } => {
    const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), ...args], { encoding: "utf8", cwd: root, env: { ...process.env, G850_LANG: "ja", G850_CORE: core, G850_ROM: rom }, timeout: 300000 });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  it("runs a source and puts its mistakes as file:line:column", () => {
    const run = g850("run", path.join(samples, "hello.s"), "--seconds", "1");
    assert.equal(run.code, 0, run.out + run.err);
    assert.match(run.out, /HELLO SDAS!/);
    const bad = g850("run", put("run/bad.s", "\t.area _CODE\n\tnop\n\tld a,5\n"));
    assert.notEqual(bad.code, 0);
    assert.match(bad.out + bad.err, /bad\.s:3:1: error: <a> Invalid Addressing Mode/);
  });
  it("tests a source by its labels, linked where sdldz80 put them", () => {
    put("test/p.s", "\t.area _CODE\nstart::\tld a,(value)\n\tadd a,a\n\tld (value),a\n\tret\n\t.area _DATA\nvalue:\t.db 21\n");
    const spec = put("test/p.g850test.json", JSON.stringify({ program: "p.s", tests: [{ name: "doubled", call: "start", expect: { memory: { value: [42] }, registers: { A: 42 } } }] }));
    const r = g850("test", spec, "--json");
    const result = JSON.parse(r.out) as { passed: number; failed: number };
    assert.deepEqual([result.passed, result.failed], [1, 0], r.out + r.err);
  });
});

describe("sdas: the debug adapter", { skip: noSdas || skipReason }, () => {
  const sum = path.join(samples, "sum.s");
  let adapter: { handleMessage(m: unknown): void; onDidSendMessage: (l: (m: unknown) => void) => unknown; dispose(): void } | undefined;
  let received: Msg[] = [];
  let seq = 1;
  let waiters: Array<{ match: (m: Msg) => boolean; resolve: (m: Msg) => void }> = [];
  const reported: Array<{ file: string; issues: unknown[]; source?: string }> = [];
  const waitFor = (match: (m: Msg) => boolean, timeout = 60000): Promise<Msg> => {
    const index = received.findIndex(match);
    if (index >= 0) return Promise.resolve(received.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting")), timeout);
      waiters.push({ match, resolve: m => { clearTimeout(timer); resolve(m); } });
    });
  };
  const send = (command: string, args: unknown = {}): number => { const id = seq++; adapter!.handleMessage({ seq: id, type: "request", command, arguments: args }); return id; };
  const request = async (command: string, args: unknown = {}): Promise<Msg> => {
    const id = send(command, args);
    const response = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.ok(response.success, `${command}: ${response.message}`);
    return response;
  };
  const stopped = () => waitFor(m => m.type === "event" && m.event === "stopped");
  const start = (): void => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { G850DebugAdapter } = require("../debug/adapter") as typeof import("../debug/adapter.js");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { MachineHub } = require("../emu/hub") as typeof import("../emu/hub.js");
    adapter?.dispose();
    received = []; waiters = [];
    const made = new G850DebugAdapter({} as never, new MachineHub() as never, extensionRoot, () => undefined, (file, issues, source) => reported.push({ file, issues: [...issues], source })) as unknown as NonNullable<typeof adapter>;
    adapter = made;
    made.onDidSendMessage(m => {
      const msg = m as Msg;
      const w = waiters.findIndex(x => x.match(msg));
      if (w >= 0) waiters.splice(w, 1)[0].resolve(msg); else received.push(msg);
    });
  };
  const line = async (): Promise<number> => (await request("stackTrace", { threadId: 1 })).body.stackFrames[0].line;
  before(() => { settings["pcG850.sdas.sdccPath"] = path.dirname(tools!.sdas); });
  after(() => { adapter?.dispose(); delete settings["pcG850.sdas.sdccPath"]; });

  it("builds with SDCC, stops on a line of the source, stays on a macro's line and reads the labels", { skip: fs.existsSync(sum) ? false : "no Samples/Assembler/Sdas/sum.s" }, async () => {
    const lines = fs.readFileSync(sum, "utf8").split("\n");
    const lineOf = (text: string): number => lines.findIndex(l => l.startsWith(text)) + 1;
    start();
    await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
    await waitFor(m => m.event === "initialized");
    send("launch", { program: sum, mode: "basic" });
    // A line with only a label takes a breakpoint too (start:: is where the program starts).
    const bp = await request("setBreakpoints", { source: { path: sum }, breakpoints: [{ line: lineOf("start::") }, { line: lineOf("1$:") }] });
    assert.deepEqual(bp.body.breakpoints.map((b: { verified: boolean }) => b.verified), [true, true], JSON.stringify(bp.body.breakpoints));
    await request("configurationDone");
    const launched = await waitFor(m => m.type === "response" && m.command === "launch");
    assert.ok(launched.success, launched.message);
    assert.equal((await stopped()).body.reason, "breakpoint");
    // It stops at its address: the line shown is the instruction there, the one after the label.
    assert.equal(await line(), lineOf("\tld\thl,#table"));
    await request("continue", { threadId: 1 });
    assert.equal((await stopped()).body.reason, "breakpoint");
    assert.equal(await line(), lineOf("1$:"));
    // The macro's instructions are the line that called it: a step stays on it.
    await request("next", { threadId: 1 });
    await stopped();
    assert.equal(await line(), lineOf("1$:"));
    await request("setBreakpoints", { source: { path: sum }, breakpoints: [{ line: lineOf("\tld\t(total),de") }] });
    await request("continue", { threadId: 1 });
    await stopped();
    assert.equal(await line(), lineOf("\tld\t(total),de"));
    assert.match((await request("evaluate", { expression: "DE", context: "watch" })).body.result, /^000Eh/i);
    assert.match((await request("evaluate", { expression: "[table+4]", context: "watch" })).body.result, /^05h/i);
    await request("disconnect");
  });
  it("does not start a source with mistakes, and tells them on their lines", async () => {
    const bad = put("dap/bad.s", "\t.area _CODE\n\tnop\n\tld a,5\n\tret\n");
    start();
    await request("initialize", { adapterID: "pc-g850", linesStartAt1: true });
    const id = send("launch", { program: bad, mode: "basic" });
    await request("configurationDone");
    const launched = await waitFor(m => m.type === "response" && m.request_seq === id);
    assert.equal(launched.success, false);
    assert.match(launched.message ?? "", /sdasz80 で組むとエラー/);
    const told = reported.find(r => r.file === bad);
    assert.equal(told?.source, "sdasz80");
    assert.ok(told!.issues.some(i => (i as { line: number }).line === 3), JSON.stringify(reported));
  });
});
