// The include files of inc/: g850.inc is the one of Assembler/include, they all assemble together,
// and screen.inc, sprite.inc and pad.inc draw and read keys as they say, in the emulator (pokecom-g850),
// as text.inc, screen_part.inc, random.inc, game.inc and pad_key do (g850dbg, 2026-12-02).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { AsmHost, assemble } from "../asm/assembler";
import { decodeLcd, encodeLcd, HEIGHT, WIDTH } from "../lcd/lcdFile";
import { CLEAR, encodeSpr, OFF, ON, Sprite } from "../lcd/sprFile";
import { startMachine } from "../emu/prepare";
import { Program } from "../emu/program";
import { parseTestFile, runTests } from "../emu/testfile";
import { emulatorAvailable, pngDots, pokecom } from "./lcdPng";
import { core, rom, server, skipReason } from "./places";

const extensionRoot = path.resolve(__dirname, "..", "..");
const inc = path.join(extensionRoot, "inc");
const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850inc-"));
after(() => fs.rmSync(folder, { recursive: true, force: true }));

/** A sprite whose dots are worked out from where they are. */
function sprite(width: number, height: number, frames: number, mask: boolean): Sprite {
  return {
    width, height, mask, frames: Array.from({ length: frames }, (_, n) => Uint8Array.from({ length: width * height }, (_, i) => {
      const v = (i * 5 + n * 3 + (i >> 3)) % 3;
      return !mask && v === OFF ? CLEAR : v;
    }))
  };
}

/** What sprite.inc should leave: the dots on and off put over the picture, clipped at the right and the bottom. */
function put(dots: Uint8Array, s: Sprite, frame: number, x: number, y: number): void {
  for (let v = 0; v < s.height; v++) for (let u = 0; u < s.width; u++) {
    const d = s.frames[frame][v * s.width + u], X = x + u, Y = y + v;
    if (X >= WIDTH || Y >= HEIGHT || d === CLEAR) continue;
    dots[Y * WIDTH + X] = d === ON ? 1 : 0;
  }
}

const program = `        INCLUDE "g850.inc"
        ORG   0100H
start:  CALL  screen_clear
        LD    HL,bg
        CALL  screen_load
        LD    BC,(5 * 256) + 3
        CALL  screen_pset
        LD    BC,(143 * 256) + 47
        CALL  screen_pset
        LD    BC,0
        CALL  screen_preset
        LD    BC,(144 * 256) + 0
        CALL  screen_pset
        LD    BC,(0 * 256) + 48
        CALL  screen_pset
        LD    IX,sa
        LD    A,1
        LD    BC,(20 * 256) + 13
        CALL  sprite_draw
        LD    IX,sa
        XOR   A
        LD    BC,(138 * 256) + 37
        CALL  sprite_draw
        LD    IX,sb
        XOR   A
        LD    BC,(60 * 256) + 24
        CALL  sprite_draw
        LD    IX,sb
        LD    A,2
        LD    BC,(100 * 256) + 3
        CALL  sprite_draw
        LD    BC,(5 * 256) + 3
        CALL  screen_point
        LD    (res),A
        LD    BC,0
        CALL  screen_point
        LD    (res+1),A
        CALL  screen_show
loop:   CALL  pad_read
        LD    (keys),A
        LD    A,(pad_new)
        OR    A
        JR    Z,loop1
        LD    (fresh),A
loop1:  LD    A,(pad_now)
        AND   PAD_BREAK
        JR    Z,loop
        CALL  pad_wait_break
        RET
res:    DB    0AAH,0AAH
keys:   DB    0
fresh:  DB    0
        INCLUDE "screen.inc"
        INCLUDE "sprite.inc"
        INCLUDE "pad.inc"
bg:     INCBIN "bg.lcd"
sa:     INCBIN "a.spr"
sb:     INCBIN "b.spr"
screen: DS    864
        END
`;

describe("include files", () => {
  it("g850.inc is the one of Assembler/include", { skip: fs.existsSync(path.resolve(extensionRoot, "..", "..", "Assembler", "include", "g850.inc")) ? false : "no Assembler/include here" }, () => {
    assert.equal(fs.readFileSync(path.join(inc, "g850.inc"), "utf8"), fs.readFileSync(path.resolve(extensionRoot, "..", "..", "Assembler", "include", "g850.inc"), "utf8"));
  });
  it("every include file assembles, and says what it is on its first line", () => {
    for (const name of fs.readdirSync(inc).filter(f => f.endsWith(".inc"))) {
      const text = fs.readFileSync(path.join(inc, name), "utf8");
      assert.match(text.split("\n", 1)[0], new RegExp(`^; ${name.replace(".", "\\.")}`));
      assert.ok(!text.includes("\r"), name);
    }
    // For each machine, the names only (EQU) at the top, the routines after the last RET: no name is defined twice.
    // The PC-E200 / E220 and the PC-G815 have e200.inc and g815.inc, and screen, text and screen_part of their own.
    const sets = [
      { names: ["g850.inc", "hardware.inc", "keycode.inc"], routines: ["game.inc", "pad.inc", "random.inc", "screen.inc", "screen_part.inc", "sprite.inc", "text.inc"], screen: 864 },
      { names: ["e200.inc", "keycode.inc"], routines: ["game.inc", "pad.inc", "random.inc", "screen_e200.inc", "screen_part_e200.inc", "sprite.inc", "text_e200.inc"], screen: 576 },
      { names: ["g815.inc", "keycode.inc"], routines: ["game.inc", "pad.inc", "random.inc", "screen_g815.inc", "screen_part_g815.inc", "sprite.inc", "text_g815.inc"], screen: 576 }
    ];
    assert.deepEqual(fs.readdirSync(inc).filter(f => f.endsWith(".inc")).sort(), [...new Set(sets.flatMap(s => [...s.names, ...s.routines]))].sort());
    for (const set of sets) {
      const file = path.join(folder, `all_${set.names[0]}.asm`);
      fs.writeFileSync(file, set.names.map(f => `        INCLUDE "${f}"\n`).join("") + "        ORG 0100H\n        RET\n" + set.routines.map(f => `        INCLUDE "${f}"\n`).join("") + `screen: DS ${set.screen}\n`);
      const result = assemble(fs.readFileSync(file, "utf8"), { filePath: file, host, includeDirectories: [inc] });
      assert.deepEqual(result.issues, [], set.names[0]);
    }
  });

  it("screen.inc, sprite.inc and pad.inc draw and read the keys, in the emulator", { skip: emulatorAvailable ? false : "pokecom-g850 or the ROM not found" }, () => {
    const background = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => ((i % WIDTH) + Math.floor(i / WIDTH) * 3) % 7 === 0 ? 1 : 0);
    const a = sprite(10, 16, 2, true), b = sprite(8, 8, 3, false);
    fs.writeFileSync(path.join(folder, "bg.lcd"), encodeLcd(background));
    fs.writeFileSync(path.join(folder, "a.spr"), encodeSpr(a));
    fs.writeFileSync(path.join(folder, "b.spr"), encodeSpr(b));
    const file = path.join(folder, "draw.asm");
    fs.writeFileSync(file, program);
    const result = assemble(program, { filePath: file, host, includeDirectories: [inc] });
    assert.deepEqual(result.issues, []);
    fs.writeFileSync(path.join(folder, "draw.bin"), result.binary);
    const at = (name: string): string => Number(result.symbols.get(name.toUpperCase())).toString(16);

    const expected = Uint8Array.from(background);
    expected[3 * WIDTH + 5] = 1;
    expected[47 * WIDTH + 143] = 1;
    expected[0] = 0;
    put(expected, a, 1, 20, 13);
    put(expected, a, 0, 138, 37);
    put(expected, b, 0, 60, 24);
    put(expected, b, 2, 100, 3);
    // The rows of text have been moved up by the PRINTs: the start line is not 0.
    fs.writeFileSync(path.join(folder, "run.bas"), "10 FOR I=1 TO 9:PRINT I:NEXT I\n20 CALL &H100\n30 PRINT \"BACK\"\n");
    const state = path.join(folder, "draw.state");
    pokecom(["run", "draw.bin", "--address", "100", "--state", state], folder);
    pokecom(["run", "run.bas", "--seconds", "3", "--state", state, "--png", "draw.png"], folder);
    const start = /^790D: ([0-9A-F]{2})/m.exec(pokecom(["memory", "790D", "1", "--state", state], folder).out)?.[1];
    assert.ok(start !== undefined && start !== "00", `YLINES ${start}`);
    const shown = pngDots(fs.readFileSync(path.join(folder, "draw.png")));
    const differ = [...shown].map((d, i) => d === expected[i] ? "" : `(${i % WIDTH}, ${Math.floor(i / WIDTH)})`).filter(s => s);
    assert.deepEqual(differ.slice(0, 10), [], `${differ.length} dots differ`);
    assert.ok(decodeLcd(encodeLcd(shown)));
    fs.writeFileSync(path.join(folder, "keys.txt"), [
      "key-down LEFT", "key-down SPACE", "wait 0.3", `memory ${at("res")} 4`, "key-up LEFT", "key-up SPACE", "wait 0.3",
      "key-down UP", "wait 0.3", `memory ${at("keys")} 2`, "key-up UP", "wait 0.3",
      "key-down ON", "wait 0.3", "key-up ON", "wait 1", "screen"
    ].join("\n") + "\n");
    const out = pokecom(["script", "keys.txt", "--state", state], folder).out;
    const memory = [...out.matchAll(/^[0-9A-F]{4}: ([0-9A-F ]+)$/gim)].map(m => m[1].trim());
    // res: the dot set is on (its bit), the one cleared is off; LEFT and SPACE held (pressed one after the
    // other, so the new key last seen is one of them); then UP held, and new.
    assert.equal(memory.length, 2, out);
    assert.match(memory[0], /^08 00 11 (01|10|11)$/);
    assert.equal(memory[1], "04 04");
    assert.match(out, /BACK/);
  });

  it("text.inc, screen_part.inc, random.inc, game.inc and pad_key work as they say, in the emulator", { skip: skipReason }, async () => {
    const source = `        INCLUDE "g850.inc"
        INCLUDE "hardware.inc"
        INCLUDE "keycode.inc"
        ORG   0100H
; text_draw and number_draw against the ROM's PRINT, read back from the LCD: A = 0 when the same.
t_text: CALL  screen_clear
        XOR   A
        LD    (text_x),A
        INC   A
        LD    (text_row),A
        LD    HL,msg
        CALL  text_draw
        LD    HL,40000
        CALL  number_draw
        LD    A,(text_x)
        LD    (endx),A
        LD    HL,line
        LD    B,13
        LD    DE,0100H
        CALL  PRINT
        LD    HL,buf
        LD    B,78
        LD    DE,0100H
        CALL  LDPSTR
        LD    HL,buf
        LD    DE,screen+144
        LD    B,78
t_text1: LD   A,(DE)
        CP    (HL)
        JR    NZ,t_bad
        INC   HL
        INC   DE
        DJNZ  t_text1
        XOR   A
        RET
t_bad:  LD    A,1
        RET
; screen_part: a blank LCD, a full virtual screen, rows 2 and 5 of x = 10..29 sent.
t_part: CALL  screen_clear
        CALL  screen_show
        LD    HL,screen
        LD    DE,screen+1
        LD    BC,863
        LD    (HL),0FFH
        LDIR
        LD    A,10
        LD    (screen_part_x),A
        LD    A,20
        LD    (screen_part_w),A
        LD    A,24H
        JP    screen_part
; random_below(7) 500 times: all below 7, and each of 0..6 seen. A = 0 when so.
t_rand: LD    HL,hist
        LD    B,7
t_rand0: LD   (HL),0
        INC   HL
        DJNZ  t_rand0
        LD    DE,500
t_rand1: LD   C,7
        CALL  random_below
        CP    7
        JR    NC,t_bad
        LD    HL,hist
        ADD   A,L
        LD    L,A
        JR    NC,t_rand2
        INC   H
t_rand2: INC  (HL)
        DEC   DE
        LD    A,D
        OR    E
        JR    NZ,t_rand1
        LD    HL,hist
        LD    B,7
t_rand3: LD   A,(HL)
        OR    A
        JR    Z,t_bad
        INC   HL
        DJNZ  t_rand3
        XOR   A
        RET
; Waits for the keys: A (row 1), CLS (row 9), UP (row 3) set bits of held; BREAK ends.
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
t_keys3: LD   A,KEY_UP
        CALL  pad_key
        JR    Z,t_keys4
        LD    HL,held
        SET   2,(HL)
t_keys4: LD   A,KEY_BREAK
        CALL  pad_key
        JR    Z,t_keys1
        JP    game_end
t_wait: LD    A,10
        JP    game_wait
t_tone: LD    HL,348
        LD    DE,220
        JP    sound_tone
msg:    DB    "HI G850 ",0
line:   DB    "HI G850 40000"
endx:   DB    0
held:   DB    0
hist:   DS    7
buf:    DS    78
        INCLUDE "screen.inc"
        INCLUDE "text.inc"
        INCLUDE "screen_part.inc"
        INCLUDE "random.inc"
        INCLUDE "game.inc"
        INCLUDE "pad.inc"
screen: DS    864
`;
    const file = path.join(folder, "routines.asm");
    fs.writeFileSync(file, source);
    const program = Program.build(file, source, { host, includeDirectories: [inc] });
    assert.deepEqual(program.errors, []);
    const part = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => { const x = i % WIDTH, row = Math.floor(i / WIDTH / 8); return x >= 10 && x < 30 && (row === 2 || row === 5) ? 1 : 0; });
    fs.writeFileSync(path.join(folder, "part.lcd"), encodeLcd(part));
    const keys = `CALL &H${program.resolve("t_keys")!.toString(16)}`;
    const spec = parseTestFile(JSON.stringify({ program: "routines.asm", tests: [
      { name: "text", call: "t_text", expect: { registers: { A: 0 }, memory: { endx: [78] } } },
      { name: "part", call: "t_part", expect: { picture: "part.lcd" } },
      { name: "random", call: "t_rand", maxCycles: 8000000, expect: { registers: { A: 0 } } },
      { name: "keys", basic: keys, keys: ["A", "CLS", "UP", "ON/BRK"], expect: { state: "ended", memory: { held: [7] } } },
      { name: "a key", basic: keys, keys: ["UP", "BREAK"], expect: { state: "ended", memory: { held: [4] } } },
      { name: "running", basic: keys, maxCycles: 4500000, expect: { state: "running" } },
      { name: "wait", call: "t_wait", maxCycles: 810000 },
      { name: "wait no shorter", call: "t_wait", maxCycles: 790000 },
      { name: "tone", call: "t_tone", maxCycles: 4100000, expect: { registers: { DE: 0 } } },
      { name: "tone no shorter", call: "t_tone", maxCycles: 3900000 }
    ] }));
    const client = await startMachine({ server, core, rom });
    try {
      const results = await runTests(client, program, spec, { folder });
      // About 0.1 s and 0.5 s at 8 MHz (803,000 and 4,005,000 cycles): they do not end much sooner.
      assert.deepEqual(results.map(r => [r.name, r.passed]), spec.tests.map(t => [t.name, !t.name.includes("no shorter")]), JSON.stringify(results.map(r => r.messages)));
    } finally {
      client.dispose();
    }
  });
});
