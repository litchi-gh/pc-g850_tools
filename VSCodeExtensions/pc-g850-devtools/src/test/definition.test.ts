// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/definition.test.ts (2026-12-02) and made over for the PC-G850 (Z80).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { AsmHost, assemble } from "../asm/assembler";
import { definitionAt, definitions, nameAt } from "../asm/definition";

const root = path.resolve("defs");
const files: Record<string, string> = {
  "main.asm": [
    "        ORG 0100H",
    "WORK    EQU 0180H       ; not here: start",
    "size = 4",
    "        INCLUDE \"sub/lib.inc\"",
    "start:  LD HL,msg+size",
    "        LD A,(WORK+1)",
    "        CALL Helper     ; start",
    "        LD (0180H),A",
    "        DB \"start\",size",
    "        JR NZ,START",
    ".loop:  JR .loop",
    "msg:    DB \"it's; start\"",
    "        LD A,(IX+WORK2)",
    "WORK2   .EQU 5",
    "        EX AF,AF'       ; start",
    "; Doubles A.",
    "; Breaks: F",
    "twice:  ADD A,A",
    "        RET"
  ].join("\r\n"),
  "sub/lib.inc": "helper: LD A,size\r\n        RET\r\n        INCLUDE \"main.asm\"\r\n"
};
const host: AsmHost = {
  readText: f => files[path.relative(root, f).replace(/\\/g, "/")],
  readBinary: () => undefined
};
const main = path.join(root, "main.asm");
// Where the name under the first `word` of a line of main.asm is defined, as file:line:column.
const go = (line: number, word: string, offset = 0, file = "main.asm"): string => {
  const column = files[file].split("\r\n")[line].indexOf(word) + offset;
  const found = definitionAt(path.join(root, file), line, column, { host });
  return found === undefined ? "none" : found.targets.map(t => `${path.relative(root, t.file).replace(/\\/g, "/")}:${t.line}:${t.start}`).join(" ");
};

const disk: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
const extensionRoot = path.resolve(__dirname, "..", "..");
const inc = path.join(extensionRoot, "inc");

describe("assembly definitions", () => {
  it("finds labels, constants and included files", () => {
    assert.equal(go(4, "msg"), "main.asm:11:0");
    assert.equal(go(4, "size"), "main.asm:2:0");
    assert.equal(go(5, "WORK", 2), "main.asm:1:0");
    assert.equal(go(5, "WORK", 4), "main.asm:1:0", "just after the name, where the cursor stands");
    assert.equal(go(6, "Helper"), "sub/lib.inc:0:0", "in an included file, in any case");
    assert.equal(go(9, "START"), "main.asm:4:0");
    assert.equal(go(10, "JR .loop", 4), "main.asm:10:0");
    assert.equal(go(12, "WORK2"), "main.asm:13:0", "defined further down");
    assert.equal(go(3, "lib"), "sub/lib.inc:0:0");
    assert.equal(go(4, "start"), "main.asm:4:0", "on the definition itself");
    const names = definitions(main, { host });
    const what = (name: string): unknown[] => { const d = names.get(name)![0]; return [d.name, d.value, d.comment]; };
    assert.deepEqual(what("WORK"), ["WORK", "0180H", "not here: start"]);
    assert.deepEqual(what("SIZE"), ["size", "4", undefined]);
    assert.deepEqual(what("HELPER"), ["helper", undefined, undefined]);
    assert.deepEqual(what("TWICE"), ["twice", undefined, "Doubles A.\nBreaks: F"], "the lines of comment just above");
  });
  it("leaves comments, strings, numbers, registers and instructions alone", () => {
    assert.equal(go(1, "start"), "none");
    assert.equal(go(6, "start"), "none");
    assert.equal(go(8, "start"), "none");
    assert.equal(go(11, "start"), "none");
    assert.equal(go(14, "start"), "none", "after the quote of AF' is a comment, not a string");
    assert.equal(go(7, "0180H", 2), "none");
    assert.equal(go(9, "JR"), "", "a name, but not one that is defined");
    assert.equal(nameAt("        LD A,0BE62h", 15), undefined);
    assert.equal(nameAt("        LD HL,&H7D00", 16), undefined);
    assert.equal(nameAt("        LD HL,$7D00", 16), undefined);
  });
  it("sees the same names from an included file through the one that includes it", () => {
    assert.equal(go(0, "size", 0, "sub/lib.inc"), "", "the file itself does not define it");
    const seen = new Set<string>();
    const names = definitions(main, { host }, new Map(), seen);
    assert.equal(names.get("SIZE")?.length, 1, "a recursive INCLUDE is read once");
    assert.ok(seen.has(path.join(root, "sub", "lib.inc").toLowerCase()));
  });
  it("knows the names of every include file of inc/, and what they are", () => {
    const file = path.join(root, "all.asm");
    const source = ["g850.inc", "hardware.inc", "keycode.inc"].map(f => `        INCLUDE "${f}"`).join("\n") + "\n        ORG 0100H\n        RET\n" +
      // The PC-G850's: e200.inc, g815.inc and the files for those machines (*_e200.inc, *_g815.inc) are looked at below.
      fs.readdirSync(inc).filter(f => f.endsWith(".inc") && !["g850.inc", "hardware.inc", "keycode.inc"].includes(f) && !/(^|_)(e200|g815)\.inc$/.test(f)).map(f => `        INCLUDE "${f}"`).join("\n") + "\nscreen: DS 864\n";
    const options = { host: { readText: (f: string) => path.resolve(f) === file ? source : disk.readText(f), readBinary: disk.readBinary }, includeDirectories: [inc] };
    const symbols = [...assemble(source, { filePath: file, ...options }).symbols.keys()].sort();
    const names = definitions(file, options);
    assert.deepEqual([...names.keys()].sort(), symbols);
    // A routine says what it does on the lines above it, a constant on its own line.
    assert.match(names.get("TEXT_DRAW")![0].comment!, /0 で終わる/);
    assert.equal(path.basename(names.get("TEXT_DRAW")![0].file), "text.inc");
    assert.match(names.get("SCREEN_PART")![0].comment!, /四角い一部/);
    assert.match(names.get("RANDOM_BELOW")![0].comment!, /0〜C−1/);
    assert.match(names.get("GAME_WAIT")![0].comment!, /10 ミリ秒/);
    assert.match(names.get("PAD_KEY")![0].comment!, /キーコード/);
    assert.deepEqual([names.get("KEY_SPACE")![0].value, names.get("PORT_LCD")![0].value, names.get("LCD_BUSY")![0].comment], ["1EH", "40H", "PORT_LCD を読んだ値: 液晶が前の仕事をしている"]);
    // The first label after a file's header (a blank line between) is not described by it.
    assert.equal(names.get("RANDOM_SEED")![0].comment, "種（0 にしない）");
  });
  it("knows the names of the include files of the PC-E200 / E220 and the PC-G815", () => {
    for (const machine of ["e200", "g815"]) {
      const file = path.join(root, `${machine}.asm`);
      const source = `        INCLUDE "${machine}.inc"\n        INCLUDE "keycode.inc"\n        ORG 0100H\n        RET\n` +
        ["game.inc", "pad.inc", "random.inc", `screen_${machine}.inc`, `screen_part_${machine}.inc`, "sprite.inc", `text_${machine}.inc`].map(f => `        INCLUDE "${f}"`).join("\n") + "\nscreen: DS 576\n";
      const options = { host: { readText: (f: string) => path.resolve(f) === file ? source : disk.readText(f), readBinary: disk.readBinary }, includeDirectories: [inc] };
      const symbols = [...assemble(source, { filePath: file, ...options }).symbols.keys()].sort();
      const names = definitions(file, options);
      assert.deepEqual([...names.keys()].sort(), symbols, machine);
      assert.equal(path.basename(names.get("PRINT")![0].file), `${machine}.inc`);
      assert.equal(path.basename(names.get("SCREEN_SEND")![0].file), `screen_${machine}.inc`);
      assert.equal(names.get("LCD_PAGE")![0].value, "0B8H");
    }
  });
  it("knows every label and constant the assembler does in the examples", () => {
    const examples = path.join(extensionRoot, "examples");
    for (const name of ["hello.asm", "sample.asm"]) {
      const file = path.join(examples, name);
      const options = { host: disk, includeDirectories: [inc] };
      const symbols = [...assemble(fs.readFileSync(file, "utf8"), { filePath: file, ...options }).symbols.keys()].sort();
      assert.deepEqual([...definitions(file, options).keys()].sort(), symbols, name);
    }
  });
});
