// The include files of the PC-E200 / E220 and the PC-G815 (e200.inc, g815.inc, screen_e200.inc, ...):
// the ROM's names where g850.inc has the same entry, the names and the routines in the emulator
// (g850dbg) on each ROM, and the machine (ROM) told from the INCLUDE. Without a ROM its tests are skipped.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { AsmHost } from "../asm/assembler";
import { machine, parseArguments } from "../cli/options";
import { checkFamily, GuessedMachine, machineOfFiles, missingRom, romFamily, romForMachine } from "../emu/machineGuess";
import { startMachine } from "../emu/prepare";
import { Program } from "../emu/program";
import { runTests, TestCase } from "../emu/testfile";
import { encodeLcd, HEIGHT, WIDTH } from "../lcd/lcdFile";
import { available, core, e220Rom, extensionRoot, repo, romFolder, server } from "./places";

const inc = path.join(extensionRoot, "inc");
const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850mach-"));
after(() => fs.rmSync(folder, { recursive: true, force: true }));

/** The ROMs the tests run on: the PC-E200 (or another of its family), the PC-E220 when there is one, the PC-G815. */
const e200Rom = romForMachine("E200", [romFolder]);
const g815Rom = romForMachine("G815", [romFolder]);
const e220 = e220Rom && path.resolve(e220Rom) !== (e200Rom && path.resolve(e200Rom)) && fs.existsSync(e220Rom) && romFamily(fs.readFileSync(e220Rom)) === "E200/E220" ? e220Rom : undefined;
const roms: Array<{ label: string; m: "e200" | "g815"; rom: string | undefined }> = [
  { label: "PC-E200", m: "e200", rom: e200Rom },
  { label: "PC-E220", m: "e200", rom: e220 },
  { label: "PC-G815", m: "g815", rom: g815Rom }
];
const skip = (rom: string | undefined): string | false => !available ? "g850dbg, g850core.dll or the ROMs not found" : !rom ? "no ROM of the machine" : false;

/** The EQU of section 1 (the ROM's entries, BC00h-BFFFh) of an include file: name and address. */
function entries(file: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of fs.readFileSync(path.join(inc, file), "utf8").matchAll(/^(\w+)\s+EQU\s+\$([0-9A-F]{4})\b/gm)) {
    const at = parseInt(m[2], 16);
    if (at >= 0xbc00) out.set(m[1], at);
  }
  return out;
}

const g815Only = `; LCDRDPT, LCDWRPT (PC-G815): the bit of (100, 20) is 10h; written, read back
t_point: LD   HL,100
        LD    DE,20
        CALL  LCDRDPT
        LD    (seen),A
        LD    A,C
        LD    (seen+1),A
        LD    B,10H
        CALL  LCDWRPT
        CALL  LCDRDPT
        LD    A,C
        LD    (seen+2),A
        LD    HL,144
        CALL  LCDRDPT
        RET
t_off:  JP    LCDOFF
`;

/** What the names are checked with: one routine a test, as the ROM was read. */
const namesSource = (m: string): string => `        INCLUDE "${m}.inc"
        ORG   0100H
START:  JP    t_getchr
        JP    t_getkey
; PUTCHR at row 1, column 2; DE kept
t_putchr: LD  A,'Q'
        LD    DE,0102H
        CALL  PUTCHR
        LD    A,10H
        LD    DE,0103H
        CALL  PUTCHRX
        RET
; PRINT "HELLO" at 1,0 → HL = msg+4, DE = 0104h
t_print: LD   HL,msg
        LD    B,5
        LD    DE,0100H
        JP    PRINT
; PRINT across the bottom right: scrolls once
t_print2: XOR A
        LD    (YLINES),A
        LD    HL,msg
        LD    B,5
        LD    DE,0316H
        CALL  PRINT
        LD    A,(YLINES)
        RET
t_putchrs: LD A,'X'
        LD    B,LCD_ROWS*LCD_COLUMNS
        LD    DE,0
        JP    PUTCHRS
t_scroll: LD  A,(YLINES)
        LD    B,A
        PUSH  BC
        CALL  SCROLL
        POP   BC
        LD    A,(YLINES)
        SUB   B
        AND   07H
        RET
; WRPSTR then LDPSTR the same 10 bytes: A = 0 when the same
t_pstr: LD    HL,pat
        LD    B,10
        LD    DE,0203H
        CALL  WRPSTR
        LD    HL,buf
        LD    B,10
        LD    DE,0203H
        CALL  LDPSTR
        LD    HL,pat
        LD    DE,buf
        LD    B,10
t_pstr1: LD   A,(DE)
        CP    (HL)
        JR    NZ,bad
        INC   HL
        INC   DE
        DJNZ  t_pstr1
        XOR   A
        RET
bad:    LD    A,1
        RET
t_lcdinit: CALL SCROLL
        CALL  LCDINIT
        CALL  LCDSTART
        CALL  INDDRAW
        LD    A,(YLINES)
        RET
t_cls:  JP    CLSPROMPT
t_getchr: CALL GETCHR
        LD    (key),A
        RET
t_getkey: CALL GETKEY
        LD    (key),A
        RET
t_inkey: CALL INKEY
        RET
t_keyscan: JP KEYSCAN
t_key2chr: LD A,09H
        JP    KEY2CHR
t_brk:  JP    BRKCHK
; FARCALL to a routine in RAM with page 2 selected: what it saw, and CURPAGE after
t_far:  LD    A,(CURPAGE)
        LD    (seen+2),A
        CALL  t_far1
        LD    A,(CURPAGE)
        LD    (seen+3),A
        RET
t_far1: CALL  FARCALL
        DB    2
        DW    t_far2
t_far2: LD    A,(CURPAGE)
        LD    (seen),A
        IN    A,(PORT_PAGE)
        AND   0FH
        LD    (seen+1),A
        RET
; BASSTART and BASEND point at FFh marks
t_bas:  LD    HL,(BASSTART)
        LD    A,(HL)
        LD    HL,(BASEND)
        AND   (HL)
        RET
${m === "g815" ? g815Only : ""}msg:    DB    "HELLO"
top:    DB    "TOP"
new:    DB    "NEW"
pat:    DB    1,2,4,8,10H,20H,40H,3,0CH,30H
buf:    DS    10
key:    DB    0
seen:   DS    4
        END
`;

const namesTests = (m: string): TestCase[] => [
  { name: "PUTCHR, PUTCHRX", call: "t_putchr", expect: { screen: "> Q", registers: { DE: "0103H" } } },
  { name: "PRINT", call: "t_print", expect: { screen: "HELLO", registers: { HL: "msg+4", DE: "0104H" } } },
  { name: "PRINT scrolls", call: "t_print2", expect: { registers: { A: 1, DE: "0302H" }, screen: "LO" } },
  { name: "PUTCHRS", call: "t_putchrs", expect: { screen: "XXXXXXXXXXXXXXXXXXXXXXXX" } },
  { name: "SCROLL, YLINES", call: "t_scroll", expect: { registers: { A: 1 } } },
  { name: "WRPSTR, LDPSTR", call: "t_pstr", expect: { registers: { A: 0 } } },
  { name: "LCDINIT, LCDSTART, INDDRAW", call: "t_lcdinit", expect: { registers: { A: 0 } } },
  { name: "CLSPROMPT", call: "t_cls", expect: { screen: ">" } },
  { name: "GETCHR", basic: "CALL &H100", keys: ["A"], expect: { memory: { key: [9] } } },
  { name: "GETKEY", basic: "CALL &H103", keys: ["1"], expect: { memory: { key: [44] } } },
  { name: "INKEY", call: "t_inkey", expect: { registers: { A: 0, CY: 0 } } },
  { name: "KEYSCAN", call: "t_keyscan", expect: { registers: { A: 0 } } },
  { name: "KEY2CHR", call: "t_key2chr", expect: { registers: { A: 65 } } },
  { name: "BRKCHK", call: "t_brk", expect: { registers: { Z: 1 } } },
  { name: "FARCALL, CURPAGE, PORT_PAGE", call: "t_far", memory: { CURPAGE: [0] }, expect: { memory: { seen: [2, 2, 0, 0] } } },
  { name: "BASSTART, BASEND", call: "t_bas", expect: { registers: { A: 255 } } },
  { name: "FIXVAR", basic: "A$=\"XYZ\"", expect: { memory: { "FIXVAR+0C8H": [245, 88, 89, 90] } } },
  ...(m === "g815" ? [
    { name: "LCDRDPT, LCDWRPT", call: "t_point", expect: { memory: { seen: [16, 0, 16] }, registers: { CY: 1, A: 0 } } },
    { name: "LCDOFF", call: "t_off", expect: { picture: "blank.lcd" } }
  ] : [])
];

/** The routines: screen_*, sprite, text_*, screen_part_*, pad, game, random. */
const routinesSource = (m: string): string => {
  const cols = m === "e200" ? 5 : 6, skip = m === "e200" ? "        INC   DE\n" : "";
  return `        INCLUDE "${m}.inc"
        INCLUDE "keycode.inc"
        ORG   0100H
        JP    t_keys
t_show: CALL  SCROLL
        CALL  SCROLL
        CALL  SCROLL
        CALL  screen_clear
        LD    HL,bg
        CALL  screen_load
        LD    BC,(5 * 256) + 3
        CALL  screen_pset
        LD    BC,(143 * 256) + 31
        CALL  screen_pset
        LD    BC,0
        CALL  screen_preset
        LD    BC,(0 * 256) + 32
        CALL  screen_pset
        LD    IX,box
        XOR   A
        LD    BC,(50 * 256) + 28
        CALL  sprite_draw
        LD    BC,(5 * 256) + 3
        CALL  screen_point
        LD    (res),A
        CALL  screen_show
        LD    A,(YLINES)
        RET
t_part: CALL  SCROLL
        CALL  screen_clear
        CALL  screen_show
        LD    HL,screen
        LD    DE,screen+1
        LD    BC,575
        LD    (HL),0FFH
        LDIR
        LD    A,10
        LD    (screen_part_x),A
        LD    A,100
        LD    (screen_part_w),A
        LD    A,05H
        JP    screen_part
; text_draw and number_draw against PRINT, read back with LDPSTR: A = 0 when the same
t_text: CALL  screen_clear
        XOR   A
        INC   A
        LD    (text_row),A
        LD    A,6
        LD    (text_x),A
        LD    HL,msg
        CALL  text_draw
        LD    HL,40000
        CALL  number_draw
        LD    HL,line
        LD    B,13
        LD    DE,0101H
        CALL  PRINT
        LD    HL,buf
        LD    B,13*${cols}
        LD    DE,0101H
        CALL  LDPSTR
        LD    HL,buf
        LD    DE,screen+150
        LD    C,13
t_text1: LD   B,${cols}
t_text2: LD   A,(DE)
        CP    (HL)
        JR    NZ,t_bad
        INC   HL
        INC   DE
        DJNZ  t_text2
${skip}        DEC   C
        JR    NZ,t_text1
        XOR   A
        RET
t_bad:  LD    A,1
        RET
t_keys: CALL  game_start
t_keys1: LD   A,KEY_A
        CALL  pad_key
        JR    Z,t_keys2
        LD    HL,held
        SET   0,(HL)
t_keys2: LD   A,KEY_CLS
        CALL  pad_key
        JR    Z,t_keys3
        LD    HL,held
        SET   1,(HL)
t_keys3: CALL pad_read
        AND   PAD_UP
        JR    Z,t_keys4
        LD    HL,held
        SET   2,(HL)
t_keys4: LD   A,KEY_BREAK
        CALL  pad_key
        JR    Z,t_keys1
        JP    game_end
t_wait: LD    A,10
        JP    game_wait
t_tone: LD    HL,172
        LD    DE,220
        JP    sound_tone
t_rand: LD    C,7
        JP    random_below
msg:    DB    "HI G850 ",0
line:   DB    "HI G850 40000"
res:    DB    0
held:   DB    0
buf:    DS    80
        INCLUDE "screen_${m}.inc"
        INCLUDE "sprite.inc"
        INCLUDE "text_${m}.inc"
        INCLUDE "screen_part_${m}.inc"
        INCLUDE "pad.inc"
        INCLUDE "game.inc"
        INCLUDE "random.inc"
bg:     INCBIN "bg.lcd"
box:    INCBIN "box.spr"
screen: DS    576
        END
`;
};

/** A picture of the char-cell glass (144 x 32, the top of the 144 x 48 of .lcd); on the PC-E200 the dots between the characters are not there. */
function picture(m: string, on: (x: number, y: number) => boolean): Uint8Array {
  return encodeLcd(Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
    const x = i % WIDTH, y = Math.floor(i / WIDTH);
    return y < 32 && !(m === "e200" && (x % 6 === 5 || y % 8 === 7)) && on(x, y) ? 1 : 0;
  }));
}
const background = (x: number, y: number): boolean => (x + y * 3) % 7 === 0;

const routinesTests: TestCase[] = [
  { name: "screen_show, pset, sprite", call: "t_show", expect: { picture: "show.lcd", memory: { res: [8] }, registers: { A: 3 } } },
  { name: "screen_part", call: "t_part", expect: { picture: "part.lcd" } },
  { name: "text", call: "t_text", expect: { registers: { A: 0 } } },
  { name: "keys", basic: "CALL &H100", keys: ["A", "CLS", "UP", "ON/BRK"], expect: { state: "ended", memory: { held: [7] } } },
  { name: "wait", call: "t_wait", maxCycles: 410000 },
  { name: "wait no shorter", call: "t_wait", maxCycles: 390000 },
  { name: "tone", call: "t_tone", maxCycles: 2100000 },
  { name: "tone no shorter", call: "t_tone", maxCycles: 1900000 },
  { name: "random", call: "t_rand", expect: { registers: { A: 5 } } }
];

async function run(m: string, rom: string, file: string, source: string, tests: TestCase[]): Promise<void> {
  const where = path.join(folder, file);
  fs.writeFileSync(where, source);
  const program = Program.build(where, source, { host, includeDirectories: [inc] });
  assert.deepEqual(program.errors, []);
  assert.equal(machineOfFiles(program.inputFiles), m.toUpperCase());
  const client = await startMachine({ server, core, rom, machine: m.toUpperCase() as GuessedMachine });
  try {
    const results = await runTests(client, program, { program: file, tests }, { folder });
    // At 4 MHz game_wait(10) is about 0.1 s and sound_tone(172, 220) about 0.5 s: they do not end much sooner.
    assert.deepEqual(results.map(r => [r.name, r.passed]), tests.map(t => [t.name, !t.name.includes("no shorter")]), JSON.stringify(results.map(r => r.messages)));
  } finally {
    client.dispose();
  }
}

describe("e200.inc and g815.inc", () => {
  it("are the ones of Assembler/include", { skip: fs.existsSync(path.join(repo, "Assembler", "include", "e200.inc")) ? false : "no Assembler/include here" }, () => {
    for (const f of ["e200.inc", "g815.inc"]) assert.equal(fs.readFileSync(path.join(inc, f), "utf8"), fs.readFileSync(path.join(repo, "Assembler", "include", f), "utf8"), f);
  });
  it("name the ROM's entries as g850.inc does where the address is the same", () => {
    const g850 = entries("g850.inc");
    for (const f of ["e200.inc", "g815.inc"]) {
      const own = entries(f);
      assert.ok(own.size >= 15, f);
      for (const [name, at] of own) {
        if (g850.has(name)) assert.equal(g850.get(name), at, `${f}: ${name}`);
        for (const [other, there] of g850) if (there === at && other !== name && !own.has(other)) assert.fail(`${f}: ${name} is ${other} in g850.inc`);
      }
    }
  });
  for (const r of roms) {
    it(`the names work as they say on the ${r.label} ROM`, { skip: skip(r.rom) }, async () => {
      fs.writeFileSync(path.join(folder, "blank.lcd"), encodeLcd(new Uint8Array(WIDTH * HEIGHT)));
      await run(r.m, r.rom!, `names_${r.m}.asm`, namesSource(r.m), namesTests(r.m));
    });
    it(`the routines draw, write and read the keys on the ${r.label} ROM`, { skip: skip(r.rom) }, async () => {
      fs.writeFileSync(path.join(folder, "bg.lcd"), encodeLcd(Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => background(i % WIDTH, Math.floor(i / WIDTH)) ? 1 : 0)));
      fs.writeFileSync(path.join(folder, "box.spr"), Uint8Array.from([8, 1, 1, 0, 255, 255, 255, 255, 255, 255, 255, 255]));
      // The background, (5, 3) and (143, 31) set, (0, 0) cleared, (0, 32) outside; a box of 8 x 8 at (50, 28) cut at the bottom.
      fs.writeFileSync(path.join(folder, "show.lcd"), picture(r.m, (x, y) => x === 0 && y === 0 ? false : (x === 5 && y === 3) || (x === 143 && y === 31) || (x >= 50 && x < 58 && y >= 28) || background(x, y)));
      // Rows 0 and 2 of x = 10..109, across both halves of the glass.
      fs.writeFileSync(path.join(folder, "part.lcd"), picture(r.m, (x, y) => x >= 10 && x < 110 && (y >> 3) % 2 === 0));
      await run(r.m, r.rom!, `routines_${r.m}.asm`, routinesSource(r.m), routinesTests);
    });
  }
});

describe("the machine told by the INCLUDE", () => {
  const rom = (pages: number, text = ""): Uint8Array => { const b = new Uint8Array(pages * 0x4000); b.set(Buffer.from(text, "latin1"), 0x100); return b; };
  it("is the PC-E200 / E220 with e200.inc, the PC-G815 with g815.inc, none without", () => {
    assert.equal(machineOfFiles([path.join("a", "main.asm"), path.join(inc, "e200.inc"), path.join(inc, "screen_e200.inc")]), "E200");
    assert.equal(machineOfFiles([path.join("a", "main.asm"), path.join("lib", "G815.INC")]), "G815");
    assert.equal(machineOfFiles([path.join("a", "main.asm"), path.join(inc, "g850.inc"), path.join(inc, "screen.inc")]), undefined);
  });
  it("is an error with both e200.inc and g815.inc", () => {
    assert.throws(() => machineOfFiles(["e200.inc", "g815.inc"]), /e200\.inc と g815\.inc|both e200\.inc and g815\.inc/i);
  });
  it("has its ROM told the core's way (the pages and the model in it), not by the name", () => {
    assert.equal(romFamily(rom(5)), "E200/E220");
    assert.equal(romFamily(rom(8)), "E200/E220");
    assert.equal(romFamily(rom(16)), "G802");
    assert.equal(romFamily(rom(16, "PC-G815")), "G815");
    assert.equal(romFamily(rom(16, "PC-G813")), "G813");
    assert.equal(romFamily(rom(22)), "G850");
    const roms = path.join(folder, "roms");
    fs.mkdirSync(roms, { recursive: true });
    fs.writeFileSync(path.join(roms, "A-G815.ROM"), rom(22));
    fs.writeFileSync(path.join(roms, "B.ROM"), rom(16, "PC-G815"));
    fs.writeFileSync(path.join(roms, "C.ROM"), rom(5));
    assert.equal(romForMachine("G815", [path.join(folder, "none"), roms]), path.join(roms, "B.ROM"));
    assert.equal(romForMachine("E200", [undefined, roms]), path.join(roms, "C.ROM"));
  });
  it("says which file to put where when its ROM is not there", () => {
    const empty = path.join(folder, "empty");
    fs.mkdirSync(empty, { recursive: true });
    assert.equal(romForMachine("G815", [empty]), undefined);
    assert.match(missingRom("G815", [empty]), /PC-G815\.ROM/);
    assert.ok(missingRom("E200", [empty]).includes(path.resolve(empty)));
    assert.match(missingRom("E200", [empty]), /"rom"/);
  });
  it("is checked against what the core makes of the ROM", () => {
    assert.doesNotThrow(() => checkFamily("G815", "G815", "x.ROM"));
    assert.doesNotThrow(() => checkFamily(undefined, "G850V/VS", "x.ROM"));
    assert.throws(() => checkFamily("E200", "G802", "x.ROM"), /G802/);
  });
  it("gives way to --rom, and comes before G850_ROM and the setting", { skip: !available ? "g850dbg, g850core.dll or the ROMs not found" : !g815Rom ? "no PC-G815 ROM" : false }, () => {
    const given = path.join(romFolder, "PC-G850V.ROM");
    const said = machine(parseArguments(["--rom", given], new Set(["rom"])), "G815");
    assert.equal(said.rom, given);
    assert.equal(said.machine, undefined);
    const told = machine(parseArguments([], new Set(["rom"])), "G815");
    assert.equal(told.machine, "G815");
    assert.equal(romFamily(fs.readFileSync(told.rom)), "G815");
  });
});
