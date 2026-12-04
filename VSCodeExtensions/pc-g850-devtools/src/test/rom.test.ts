// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/iocs.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// g850.inc and the snippets: that they assemble together, and that the table read from g850.inc says what the file
// says. (What the names do on the machine is tested with the emulator, which comes with phase 2.)
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { AsmHost, assemble } from "../asm/assembler";
import { addressOperand, callEntries, entryLines, literal, parseRomEntries, ROM_INCLUDE, romEntries, romEntriesAt, romEntryNamed } from "../asm/rom";
import { setLanguage } from "../l10n";

const extensionRoot = path.resolve(__dirname, "..", "..");
const inc = path.join(extensionRoot, "inc");
// The assembler's own copy, in the repository beside the extension.
const original = path.resolve(extensionRoot, "..", "..", "Assembler", "include", "g850.inc");

const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
const build = (source: string) => assemble(source, { filePath: path.join(extensionRoot, "t.asm"), host, includeDirectories: [inc] });

describe("g850.inc", () => {
  it("is the assembler's g850.inc", { skip: fs.existsSync(original) ? false : "Assembler/include/g850.inc not found" }, () => {
    assert.equal(fs.readFileSync(ROM_INCLUDE, "utf8"), fs.readFileSync(original, "utf8"));
  });

  it("is read whole: every EQU, in its part and page, once", () => {
    const text = fs.readFileSync(ROM_INCLUDE, "utf8");
    const entries = romEntries();
    assert.equal(entries.length, (text.match(/^\S+\s+EQU\s/gm) ?? []).length);
    assert.equal(new Set(entries.map(e => e.name.toUpperCase())).size, entries.length);
    for (const part of [1, 2, 3, 4]) assert.ok(entries.some(e => e.part === part), `part ${part}`);
    assert.ok(entries.filter(e => e.part === 1).every(e => e.value >= 0xbc00 && e.value <= 0xbfff));
    assert.ok(entries.filter(e => e.part === 4).every(e => e.page !== undefined && e.page >= 1 && e.page <= 21 && e.value >= 0xc000));
    assert.ok(entries.filter(e => e.part !== 4).every(e => e.page === undefined));
  });

  it("assembles with every name, and takes no room", () => {
    const names = romEntries().map(e => `        DW ${e.name}`).join("\n");
    const r = build(`        INCLUDE "g850.inc"\n        ORG $100\n${names}\n        END\n`);
    assert.deepEqual(r.issues, []);
    assert.equal(r.binary.length, romEntries().length * 2);
    for (const [i, e] of romEntries().entries()) assert.equal(r.binary[2 * i] | r.binary[2 * i + 1] << 8, e.value, e.name);
    const only = build(`        INCLUDE "g850.inc"\n        ORG $100\nstart:  CALL PUTCHR\n        LD A,(LINEBUF)\n        RET\n        END\n`);
    assert.deepEqual(only.issues, []);
    // docs/design/04_INCLUDE_FILES.md §4.0: CD 62 BE 3A 00 7D C9.
    assert.equal(Buffer.from(only.binary).toString("hex").toUpperCase(), "CD62BE3A007DC9");
  });

  it("tells a name, an address and what goes in and comes back", () => {
    setLanguage("ja");
    const putchr = romEntryNamed("putchr")!;
    assert.deepEqual([putchr.value, putchr.part], [0xbe62, 1]);
    assert.ok(putchr.more.some(l => l.startsWith("入")) && putchr.more.some(l => l.startsWith("出")), JSON.stringify(putchr));
    assert.match(entryLines(putchr)[0], /^BE62h: ROM の呼び出し口/);
    assert.deepEqual(romEntriesAt(0xbe62).map(e => e.name), ["PUTCHR"]);
    assert.ok(callEntries().every(e => e.part === 1) && callEntries().length > 100);
    const paged = romEntries().find(e => e.part === 4)!;
    assert.match(entryLines(paged)[0], new RegExp(`^頁 ${paged.page} の `));
  });

  it("reads a table from text", () => {
    const entries = parseRomEntries([
      "; 1. ROM の呼び出し口", "AAA EQU $BC01 ; one", "                ;   入 A", "BBB EQU $BC02", "; 4. 頁 1〜21", "; 頁 3", "CCC EQU $C000  ; three"
    ].join("\r\n"));
    assert.deepEqual(entries.map(e => [e.name, e.value, e.part, e.page ?? 0, e.comment, e.more.join("|"), e.line]), [
      ["AAA", 0xbc01, 1, 0, "one", "入 A", 1], ["BBB", 0xbc02, 1, 0, "", "", 3], ["CCC", 0xc000, 4, 3, "three", "", 6]
    ]);
  });

  it("finds the address in a CALL, JP or LD", () => {
    assert.deepEqual(addressOperand("        CALL $BE62"), { value: 0xbe62, start: 13, end: 18 });
    assert.equal(addressOperand("loop:   JP NZ,0BE62h")?.value, 0xbe62);
    assert.equal(addressOperand("        LD A,($7D00)")?.value, 0x7d00);
    assert.equal(addressOperand("        LD HL,&H7D00")?.value, 0x7d00);
    assert.equal(addressOperand("        CALL PUTCHR"), undefined);
    assert.deepEqual(["$42", "42h", "0x42", "66", "&H42", "x"].map(literal), [0x42, 0x42, 0x42, 66, 0x42, undefined]);
  });
});

describe("snippets", () => {
  it("assemble", () => {
    const snippets = JSON.parse(fs.readFileSync(path.join(extensionRoot, "snippets", "asm.json"), "utf8")) as Record<string, { prefix: string; body: string[] }>;
    for (const { prefix, body } of Object.values(snippets)) {
      const whole = prefix === "program";
      // ${1:text} is its text, $0 nothing, and the names they use are given.
      const text = body.join("\n").replace(/\$\{\d+:([^}]*)\}/g, "$1").replace(/\$\d/g, "");
      const lines = text.split("\n").map(l => (/^\w+:|^\s|^$/.test(l) ? l : "        " + l)).join("\n");
      const r = build(whole ? lines : `        INCLUDE "g850.inc"\n        ORG $100\n${lines}\n        RET\nmessage: DB "HI"\nlength  EQU 2\nsource: DS 2\ntarget: DS 2\nnokey:  RET\n        END\n`);
      assert.deepEqual(r.issues, [], prefix);
    }
  });
});
