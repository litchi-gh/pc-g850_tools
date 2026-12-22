// The TypeScript assembler against g850asm (Assembler/src/G850Assembler.Cli): the same sources give the same bytes,
// origin and symbols, and what one rejects the other rejects. g850asm is built once with dotnet; without dotnet or the
// repository's Assembler folder the test is skipped.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { AsmHost, assemble } from "../asm/assembler";
import { disassemble, readImage } from "../asm/disassembler";
import { formLines, INSTRUCTIONS } from "../asm/instructions";
import { intelHex } from "../cli/output";

const extensionRoot = path.resolve(__dirname, "..", "..");
const project = path.resolve(extensionRoot, "..", "..", "Assembler", "src", "G850Assembler.Cli");
const inc = path.join(extensionRoot, "inc");
const dotnet = spawnSync("dotnet", ["--version"], { encoding: "utf8" });
const skip = !fs.existsSync(project) ? "Assembler/src/G850Assembler.Cli not found" : dotnet.status !== 0 ? "dotnet not found" : false;

const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};

let work = "", cli = "";

interface Output { ok: boolean; origin?: number; binary?: Buffer; symbols?: Map<string, bigint>; message: string }

/** g850asm on a file: its .bin, the origin it says, and its .sym. */
function csharp(file: string, includes: string[] = [], extra: string[] = []): Output {
  const bin = file.replace(/\.asm$/, ".bin"), sym = file.replace(/\.asm$/, ".sym");
  for (const f of [bin, sym]) fs.rmSync(f, { force: true });
  const run = spawnSync("dotnet", [cli, file, "-o", bin, "-s", sym, ...includes.flatMap(d => ["-I", d]), ...extra], { encoding: "utf8" });
  const message = (run.stdout ?? "") + (run.stderr ?? "");
  if (run.status !== 0) return { ok: false, message };
  const origin = /origin=([0-9A-F]{4})h/.exec(message);
  const symbols = new Map<string, bigint>();
  for (const line of fs.readFileSync(sym, "utf8").split(/\r?\n/)) {
    const m = /^(\S+) EQU (\$[0-9A-F]+|-?\d+)$/.exec(line);
    if (m) symbols.set(m[1].toUpperCase(), m[2].startsWith("$") ? BigInt("0x" + m[2].slice(1)) : BigInt(m[2]));
  }
  return { ok: true, origin: origin ? parseInt(origin[1], 16) : undefined, binary: fs.readFileSync(bin), symbols, message };
}

/** Both assemblers on one source, written to a file of the work folder (syntax: --syntax, and the extension's the same). */
function same(name: string, source: string, includes: string[] = [], syntax?: string): void {
  const file = path.join(work, name + ".asm");
  fs.writeFileSync(file, source);
  const theirs = csharp(file, includes, syntax ? ["--syntax", syntax] : []);
  const ours = assemble(source, { filePath: file, host, includeDirectories: includes, syntax });
  const errors = ours.issues.filter(i => i.severity === "error");
  assert.ok(theirs.ok, `${name}: g850asm failed: ${theirs.message}`);
  assert.deepEqual(errors, [], `${name}: ${JSON.stringify(errors.slice(0, 3))}`);
  assert.equal(ours.origin, theirs.origin, `${name}: origin`);
  assert.equal(Buffer.from(ours.binary).toString("hex"), theirs.binary!.toString("hex"), `${name}: bytes`);
  for (const [key, value] of theirs.symbols!) assert.equal(ours.symbols.get(key), value, `${name}: ${key}`);
  assert.equal(ours.symbols.size, theirs.symbols!.size, `${name}: symbols`);
}

/** Both assemblers refuse a source. */
function bothReject(name: string, source: string, syntax?: string): void {
  const file = path.join(work, name + ".asm");
  fs.writeFileSync(file, source);
  const theirs = csharp(file, [], syntax ? ["--syntax", syntax] : []);
  const ours = assemble(source, { filePath: file, host, syntax }).issues.filter(i => i.severity === "error");
  assert.ok(!theirs.ok, `${name}: g850asm took ${JSON.stringify(source)}`);
  assert.ok(ours.length > 0, `${name}: the extension took ${JSON.stringify(source)} (g850asm: ${theirs.message.trim()})`);
}

// Values for the letters of the forms, several of each so that every register and condition is used.
const SAMPLES: Record<string, readonly string[]> = {
  r: ["A", "B", "C", "D", "E", "H", "L"], "r'": ["B", "L", "A"], x: ["IXH", "IXL", "IYH", "IYL"], ii: ["IX", "IY"], rp: ["BC", "DE", "HL", "SP"], qq: ["BC", "DE", "HL", "AF"],
  cc: ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"], jc: ["NZ", "Z", "NC", "C"], b: ["0", "7", "3"], n: ["$12", "-1", "'A'", "255"], nn: ["$1234", "label", "-1", "65535"],
  e: ["$", "$+2", "$-10"], p: ["0", "$08", "10h", "18H", "$20", "28h", "48", "38h"], "(n)": ["($12)", "(0FEh)"], "(nn)": ["($1234)", "(label)"],
  "(ii+d)": ["(IX+5)", "(IY-128)", "(IX)", "(IY+127)", "( IX + 1 )"], "(ii)": ["(IX)", "(IY)"]
};

/** Every form of every instruction, each letter tried with its samples. */
function everyForm(): string {
  const lines: string[] = ["        ORG $1000", "label:"];
  for (const name of Object.keys(INSTRUCTIONS)) {
    for (const line of formLines(name)) {
      const [m, operands = ""] = line.split(/ (.*)/);
      if (!operands) { lines.push(`        ${m}`); continue; }
      const parts = operands.split(",");
      const count = Math.max(...parts.map(p => SAMPLES[p]?.length ?? 1));
      for (let k = 0; k < count; k++) {
        const filled = parts.map(p => (SAMPLES[p] ? SAMPLES[p][k % SAMPLES[p].length] : p));
        // H and L do not go with IXH... in one instruction.
        if (filled.some(f => /^I[XY][HL]$/.test(f)) && filled.some(f => /^[HL]$/.test(f))) continue;
        lines.push(`        ${k % 2 ? m.toLowerCase() : m} ${filled.join(",")}`);
      }
    }
  }
  lines.push("        END");
  return lines.join("\n") + "\n";
}

/** The documented forms, written for the built-in assembler (line numbers, 12H, labels of 6 characters, no $). */
function builtinForms(): string {
  const samples: Record<string, readonly string[]> = {
    ...SAMPLES, n: ["12H", "-1", "'A'", "255"], nn: ["1234H", "LBL", "-1", "65535"], p: ["0", "08H", "10H", "18H", "20H", "28H", "48", "38H"],
    "(n)": ["(12H)", "(0FEH)"], "(nn)": ["(1234H)", "(LBL)"], "(ii+d)": ["(IX+5)", "(IY-128)", "(IX)", "(IY+127)", "(IX+LBL)"]
  };
  const lines: string[] = [" ORG 1000H", "LBL:"];
  let k = 0;
  for (const name of Object.keys(INSTRUCTIONS)) {
    for (const line of formLines(name)) {
      if (/\bx\b|SLL|SL1|\(ii\+d\),r|IN F|IN \(C\)|OUT \(C\),0/.test(line)) continue;
      const [m, operands = ""] = line.split(/ (.*)/);
      if (!operands) { lines.push(` ${m}`); continue; }
      const parts = operands.split(",");
      const count = Math.max(...parts.map(p => samples[p]?.length ?? 1));
      for (let i = 0; i < count; i++) {
        // A relative jump goes to a label of its own line.
        const label = `E${k++}`;
        const filled = parts.map(p => p === "e" ? [label, `${label}+2`, `${label}-10`][i % 3] : samples[p] ? samples[p][i % samples[p].length] : p);
        lines.push(`${parts.includes("e") ? label + ":" : ""} ${i % 2 ? m.toLowerCase() : m} ${filled.join(",")}`);
      }
    }
  }
  return lines.map((l, i) => `${(i + 1) * 10}${l}`).join("\n") + "\n";
}

describe("parity with g850asm", { skip }, () => {
  before(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), "g850parity-"));
    const out = path.join(work, "g850asm");
    const build = spawnSync("dotnet", ["build", project, "-c", "Release", "-o", out, "-nologo", "-v", "q"], { encoding: "utf8" });
    assert.equal(build.status, 0, build.stdout + build.stderr);
    cli = path.join(out, "g850asm.dll");
  });
  after(() => { if (work) fs.rmSync(work, { recursive: true, force: true }); });

  it("gives the same bytes for every instruction form", () => {
    same("forms", everyForm());
  });

  it("gives the same bytes for what the disassembler makes of any bytes", () => {
    let seed = 2026;
    const bytes = Uint8Array.from({ length: 6000 }, () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16 & 255);
    same("random", disassemble(readImage(bytes, "raw", 0x8000)).source);
    const pages: number[] = [];
    for (const prefix of [[], [0xcb], [0xed], [0xdd], [0xfd], [0xdd, 0xcb, 0x80], [0xfd, 0xcb, 0x7f]]) for (let op = 0; op < 256; op++) pages.push(...prefix, op, 0x34, 0x12, 0x00);
    same("pages", disassemble(readImage(Uint8Array.from(pages), "raw", 0x0100)).source);
  });

  it("gives the same bytes and symbols for directives and expressions", () => {
    same("data", [
      "count   EQU 5",
      "value   = count*2+1",
      "chain   EQU later-start",
      "        ORG $0100",
      "start:  DB 1,2,\"AB\",'C',\"a;b\\n\\t\\r\\0\\\\\\x41\\\"\",'\\''",
      "        DEFB \"ｱｲｳﾟ\",\"\\xFF\"",
      "        DEFM \"text\"",
      "        BYTE -128,255,LOW(start),HIGH(start)",
      "        DW $1234,start,-1,later,chain",
      "        DEFW 0FFFFh,&H7D00,0x10,0b1010,1_000",
      "        WORD (1+2)*3, 1+2*3, 7/2, -7/2, 7%3, -7%3, 1<<4, $80>>3, -16>>2",
      "        DW 5&3, 5|3, 5^3, ~0 & $FFFF, -(-5), +4, 12/-1, $ - start, * - start",
      "        DB 0B8h & $FF, 0b101h >> 8, 'A'+1, \"Z\"",
      "        DS 3",
      "        DS 2,$AA",
      "        DEFS 1,1",
      "        SPACE 2",
      "        ALIGN 8",
      "        ALIGN 4,$EE",
      "later:  NOP",
      "        .db count, value",
      "        ASSERT later-start",
      "        ORG $0180",
      "far:    JR far-100",
      "        DJNZ far",
      "        LD HL,(start)",
      "        LD A,(1+2)*3",
      "        LD A,(3)",
      "        LD B,#5",
      "        LD (IX+count),value",
      "        LD (IY-count-1),HIGH(far)",
      "        END",
      "        THIS IS NOT READ"
    ].join("\n") + "\n");
  });

  it("gives the same bytes with INCLUDE, INCBIN and g850.inc", () => {
    const lib = path.join(work, "lib");
    fs.mkdirSync(lib, { recursive: true });
    fs.writeFileSync(path.join(lib, "defs.inc"), "ROWS    EQU 6\nmacro_like:\n        RET\n");
    fs.writeFileSync(path.join(work, "local.inc"), "        INCLUDE \"defs.inc\"\nCOLS    EQU 24\n");
    fs.writeFileSync(path.join(lib, "data.bin"), Buffer.from([1, 2, 3, 4, 5, 6]));
    same("include", [
      "        INCLUDE \"g850.inc\"",
      "        INCLUDE \"local.inc\"",
      "        ORG $0100",
      "start:  LD A,'A'",
      "        LD D,ROWS-1",
      "        LD E,COLS-1",
      "        CALL PUTCHR",
      "        CALL macro_like",
      "        LD A,(LINEBUF)",
      "        LD HL,FARCALLX",
      "        RET",
      "        INCBIN \"data.bin\"",
      "        INCBIN \"data.bin\",2",
      "        INCBIN \"data.bin\",1,3",
      "        END start"
    ].join("\n") + "\n", [lib, inc]);
  });

  it("writes the same Intel HEX, with the start record of END address only when asked for", () => {
    const source = "        ORG $0100\n        DB 1,2\nstart:  NOP\n        ORG $0200\n        DS 20,$AA\n        END start+1\n";
    const file = path.join(work, "start.asm");
    fs.writeFileSync(file, source);
    const ours = assemble(source, { filePath: file, host });
    assert.equal(ours.run, 0x103);
    for (const flag of [[], ["--start-record"]]) {
      const hex = file.replace(/\.asm$/, ".hex");
      const run = spawnSync("dotnet", [cli, file, "-f", "hex", "-o", hex, ...flag], { encoding: "utf8" });
      assert.equal(run.status, 0, run.stdout + run.stderr);
      assert.equal(intelHex(ours, flag.length > 0), fs.readFileSync(hex, "utf8"), flag.join(" "));
    }
    assert.match(fs.readFileSync(file.replace(/\.asm$/, ".hex"), "utf8"), /^:0400000500000103F3$/m);
    // The same refusals: not with -f bin, not without an address of END, not with a wrong one.
    const refuse = (text: string, ...flags: string[]): string => {
      fs.writeFileSync(file, text);
      const run = spawnSync("dotnet", [cli, file, "-f", "hex", "-o", file.replace(/\.asm$/, ".hex"), ...flags], { encoding: "utf8" });
      assert.notEqual(run.status, 0, text + flags.join(" "));
      return run.stdout + run.stderr;
    };
    assert.match(refuse(source, "--start-record", "-f", "bin"), /-f hex/);
    assert.match(refuse("        ORG $0100\n        NOP\n        END\n", "--start-record"), /END/);
    assert.match(refuse("        ORG $0100\n        NOP\n        END nowhere\n", "--start-record"), /nowhere/);
    assert.equal(assemble("        ORG $0100\n        NOP\n        END nowhere\n", { host }).run, undefined);
  });

  it("gives the same bytes around the edges of the address space", () => {
    same("wrap", "        ORG $FFFE\n        JR $0002\n");
    same("top", "        ORG $FFF0\n        DS 15\n        NOP\n");
    same("gap", "        ORG $0200\n        NOP\n        ORG $0100\n        NOP\n        ORG $0300\n        DB 1\n");
    same("empty", "label   EQU 1\n");
    same("defined", "        ORG $100\n        DW 0B8h,0b101h,0C000h,$FFFFFFFFFFFFFFFF & $FFFF\n");
  });

  it("gives the same bytes and symbols in the built-in assembler's syntax (--syntax builtin)", () => {
    // Lines tried on the PC-G850V ROM's assembler (Assembler/tests has the bytes it made of them).
    same("bsum", "10 ORG 0100H\n20START: LD B,10\n30 XOR A\n40LOOP: ADD A,B\n50 DJNZ LOOP\n60 LD (RESULT),A\n70 RET\n80RESULT: DB 0\n90 END\n", [], "builtin");
    same("bplain", " ORG 0100H\nSTART: LD B,10\n XOR A\nLOOP: ADD A,B\n DJNZ LOOP\n LD (RESULT),A\n RET\nRESULT: DB 0\n END\n", [], "builtin");
    same("bauto", "; syntax: builtin\n ORG 0200H\nMSG: DB 'HELLO',0\n DW 'AB',MSG+2*3\n", [], "auto");
    same("bforms", builtinForms(), [], "builtin");
    same("bslash", "10 LD A,(';')\n20 LD A,('\\')\n", [], "builtin");
    same("bdata", [
      "5;comment", "6 ", "10 ORG 0100H", "20START:", "30 LD B,10", "40lbl: ret", "50 JP LBL", "60 JP start",
      "70 DB 0B,1BH,101B,0FFH,1010b,0ffh,'a'", "80 DB 2*-3,-2*3,+5,2--3,'AB'+1,'AB'-'A',4142H,256,-1,100/7,2+3*4,10-2*3",
      "90 DW -1/2,0-1/2,65535/2,-6/-2,7/2*2,65535,0FFFFH,0-65535,-32768/-1,7FFFH*2,0-7/2,300*300",
      "100 DB '''','A;B','AB',1,'C','','ｱｲ'", "110 DW 'A','AB','CD',5678H", "120 DS 2", "130 DEFS 1", "140 DEFM 'A'", "150 DEFW 1", "160 DEFB 2", "170 DM 'Z'",
      "180 LD A,'AB'", "190 LD HL,'AB'", "200 LD A,4142H", "210 LD A,(IX+200)", "220 LD A,(IX+256)", "230 JP 65535+2", "240 LD A,-129",
      "250 LD A, B", "260 LD A , B", "270 DB 1 + 2", "280\tLD\tA,C", "290LBL2 :NOP", "300LB3:NOP", "310 LD A,(LB3+1)", "320 LD A,(2+3)",
      "330NOP: NOP", "340LD: NOP", "350A1: NOP", "360@?[]_: NOP", "370 JP @?[]_", "380END: NOP", "390ORG: NOP", "400DB: NOP",
      "410 LD A,(IX)", "420 JP (IX)", "430 IN A,(C)", "440 OUT (C),A", "450 IN A,(10H)", "460 OUT (11H),A", "470 LD (IY+-3),5",
      "480 RST 38H", "490 IM 2", "500 RST 8", "510 IM 1", "520 EX AF,AF'", "530 LD A,(IX-5)", "540 OR (HL)", "550 SBC HL,DE", "560 ADC A,(IY+1)",
      "570 RL (IX+2)", "580 SET 1,(IY-1)", "590 ADD A,5", "600 SUB 5", "610 CP 'A'", "620 ADD HL,DE", "630 ADD IX,IX", "640 LD (IX+LB),A", "650LB EQU 3",
      "660 ORG 0300H", "670 DS LEN", "680 NOP", "690LEN EQU 3", "700LB4: DW LB4", "710 DW VAL,X2,Z3,W4", "720VAL EQU X2+1", "730X2 EQU LB5",
      "740LB5: NOP", "750Z3 EQU W4*2", "760W4 EQU 7", "770 DW VAL,X2,Z3,W4", "780 END", "790 THIS IS NOT READ"
    ].join("\n") + "\n", [], "builtin");
    // The samples for the built-in assembler (src/test/builtinAsm.test.ts has the machine's bytes of them), judged as "auto" does.
    const samples = path.resolve(extensionRoot, "..", "..", "Samples", "Assembler", "BuiltinAsm");
    for (const f of fs.existsSync(samples) ? fs.readdirSync(samples).filter(n => /\.asm$/i.test(n)) : []) same(`sample-${path.basename(f, ".asm")}`, fs.readFileSync(path.join(samples, f), "utf8"), [], "auto");
  });

  it("refuses the same mistakes in the built-in assembler's syntax", () => {
    const cases = [
      "10 DB 12B", "10 DW 70000", "10 DB FFH", "10 DW 'ABC'", "10 DW 'A''", "10 BIT 8,A", "10 RST 1", "10 IM 3", "10 EX AF,AF", "10 IN (C)",
      "10 IN F,(C)", "10 OUT (C),0", "10 SLL B", "10 LD A,IXH", "10 SUB A,B", "10 ADD B", "10 EX HL,DE", "10 DB 5%2", "10 DB 1<<2", "10 LD A,#5",
      "10 DB $", "10 DB (2+3)", "10 DB \"AB\"", "10 DB &H10", "10 LD HL,(2+3)*2", "10 INCLUDE 'A'", "10 BYTE 1", "10X = 5", "10ABCDEFG: NOP",
      "10Y: EQU 5", "10 EQU 5", "10ST: ORG 200H", "10LBL: END", "10 END START", "10 DS 3,0FFH", "10AF: NOP", "10C: NOP", "30RET", "100Y DB 1",
      "20 START: LD B,10", "10LBL: NOP\n20LBL: NOP", "10 ORG 0", "10 NOP\n20 ORG 200H\n30 ORG 180H", "10 ORG 100H\n20 JR LBL\n30 DS 200\n40LBL: NOP",
      "10 DB 1/0", "10 NOP\n5 NOP", "65280 NOP", " NOP\nNOP", "10 DB 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456'", "10 ALIGN 2", "10 LD A,LOW(5)", "10 RLC (IX+1),B"
    ];
    cases.forEach((source, i) => bothReject(`breject${i}`, source + "\n", "builtin"));
  });

  it("refuses the same mistakes", () => {
    const cases = [
      "LD (HL),(HL)", "LD H,IXL", "LD IXH,IYL", "LD IXH,(IX+1)", "LD A,(IX+128)", "ORG $1000\nJR $1100", "RST 3", "IM 3", "BIT 8,A", "EX DE,IX",
      "ADD IX,HL", "ADC IX,BC", "ADD B,C", "OUT (C),1", "JP (IX+1)", "JR PO,$", "RLC IXH", "BIT 0,(IX+1),A", "SET 0,B,A", "LD A,(B)", "LD A,256",
      "PUSH SP", "FOO A", "LD A,undefined", "x: NOP\nx: NOP", "ORG $FFFF\nLD HL,0", "ORG $100\nNOP\nORG $100\nNOP", "DB \"あ\"", "ORG $10000",
      "DB 1/0", "DB 1 << 64", "a EQU a+1", "a EQU b\nb EQU a\nDB a", "ASSERT 0", "DB \"open", "DW 65536", "DB -129", "LD A,(IX+1", "EQU 3",
      "DB 99999999999999999999", "DB 0b102", "DB BANK(1)", "DP 1", "INCLUDE \"none.inc\"", "INCBIN \"none.bin\"", "NOP 1", "RET X", "LD A,'AB'", "DS 65537", "ALIGN 0"
    ];
    cases.forEach((source, i) => bothReject(`reject${i}`, source + "\n"));
  });
});
