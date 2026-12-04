// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/project.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The "new program" sources: they assemble (as g850asm does), and do in the emulator what they say.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { AsmHost, AsmResult, assemble } from "../asm/assembler";
import { setLanguage } from "../l10n";
import { decodeLcd, WIDTH } from "../lcd/lcdFile";
import { CLEAR, decodeSpr, ON, Sprite } from "../lcd/sprFile";
import { fieldPicture, framePicture, isProgramName, TemplateId, templates } from "../project/templates";
import { emulatorAvailable, pngDots, pokecom } from "./lcdPng";

const extensionRoot = path.resolve(__dirname, "..", "..");
const repo = path.resolve(extensionRoot, "..", "..");
const inc = path.join(extensionRoot, "inc");
const g850asm = path.join(repo, "Assembler", "app", "g850asm.exe");
const host: AsmHost = {
  readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
  readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } }
};
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850new-"));
after(() => fs.rmSync(folder, { recursive: true, force: true }));

/** Writes a template's files as `name`, and assembles its source (as name.bin). */
function make(id: TemplateId, name: string): AsmResult {
  const files = templates().find(t => t.id === id)!.files(name);
  for (const f of files) fs.writeFileSync(path.join(folder, f.name), f.content);
  const file = path.join(folder, `${name}.asm`);
  const result = assemble(fs.readFileSync(file, "utf8"), { filePath: file, host, includeDirectories: [inc] });
  assert.deepEqual(result.issues, [], `${id}: ${JSON.stringify(result.issues)}`);
  fs.writeFileSync(path.join(folder, `${name}.bin`), result.binary);
  return result;
}
const asmTemplates = (): TemplateId[] => templates().filter(t => t.files("x").some(f => f.name.endsWith(".asm"))).map(t => t.id);
const symbol = (r: AsmResult, name: string): number => Number(r.symbols.get(name.toUpperCase()));
/** The bytes of `memory` lines of the emulator's output, in order. */
const memoryLines = (out: string): number[][] => [...out.matchAll(/^[0-9A-F]{4}: ([0-9A-F ]+)$/gim)].map(m => m[1].trim().split(/\s+/).map(b => parseInt(b, 16)));

describe("new programs", () => {
  it("assembles every template, in both languages, at 0100h", () => {
    for (const language of ["en", "ja"]) {
      setLanguage(language);
      for (const id of asmTemplates()) {
        const result = make(id, id.slice(0, 6) + "x");
        assert.equal(result.origin, 0x100, id);
        assert.ok(result.binary.length > 0 && 0x100 + result.binary.length < 0x1000, `${id} ends at ${(0x100 + result.binary.length).toString(16)}h`);
      }
    }
    setLanguage("ja");
    assert.deepEqual(templates().map(t => t.id).sort(), ["basic", "c", "cbuiltin", "game", "minimal", "routine", "screen", "text"]);
    // Every file is LF, and the BASIC is ASCII (the PC-G850 has no kanji).
    for (const t of templates()) for (const f of t.files("abc")) {
      if (typeof f.content !== "string") continue;
      assert.ok(!f.content.includes("\r"), f.name);
      if (f.name.endsWith(".bas")) assert.match(f.content, /^[\x20-\x7e\n]*$/, f.name);
    }
  });
  it("makes the same bytes as g850asm", { skip: fs.existsSync(g850asm) && process.platform === "win32" ? false : "no g850asm here" }, () => {
    for (const id of asmTemplates()) {
      const result = make(id, "same"), out = path.join(folder, "same.out");
      execFileSync(g850asm, [path.join(folder, "same.asm"), "-I", inc, "-o", out], { stdio: "ignore" });
      assert.deepEqual(Buffer.from(result.binary), fs.readFileSync(out), id);
    }
  });
  it("takes names that are short and plain", () => {
    assert.deepEqual(["game", "A_1", "nine_char", "1st", "a-b", "", "nul", "Prog8888"].map(isProgramName), [true, true, false, false, false, false, false, true]);
  });
  it("comes with pictures and sprites that read back", () => {
    assert.equal(decodeLcd(fieldPicture())?.format, "lcd");
    assert.equal(decodeLcd(framePicture())?.format, "lcd");
    const files = templates().find(t => t.id === "game")!.files("g");
    for (const f of files.filter(f => f.name.endsWith(".spr"))) {
      const s = decodeSpr(f.content as Uint8Array);
      assert.ok(s && s.width === 8 && s.height === 8 && s.mask, f.name);
    }
  });
});

describe("new programs in the emulator", { skip: emulatorAvailable ? false : "pokecom-g850 or the ROM not found" }, () => {
  /** Runs the emulator in the test folder. */
  const run = (...args: string[]): { code: number; out: string } => pokecom(args, folder);

  it("minimal: comes back to the prompt", () => {
    make("minimal", "min");
    const r = run("run", "min.bin", "--address", "100", "--call", "100", "--json");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(r.out).screen, ["CALL &H0100", ">"]);
  });
  it("text: shows its line on row 3", () => {
    make("text", "txt");
    // The command line takes the line below the prompt as the program still running (code 3).
    const screen = JSON.parse(run("run", "txt.bin", "--address", "100", "--call", "100", "--json").out).screen as string[];
    assert.deepEqual(screen, ["CALL &H0100", ">", "", "HELLO, G850!"]);
  });
  it("routine: the BASIC POKEs, calls and PEEKs the product", () => {
    make("routine", "mul");
    const state = path.join(folder, "mul.state");
    // Without the machine-code area it stops.
    assert.match(run("run", "mul.bas", "--state", state).out, /USER\?/);
    run("reserve", "100", "--state", state);
    run("load-bin", "mul.bin", "100", "--state", state);
    for (const [a, b] of [[1234, 5678], [65535, 65535], [0, 300]]) {
      const r = run("run", "mul.bas", "--input", `${a}\n${b}`, "--state", state, "--json");
      assert.equal(r.code, 0, r.out);
      assert.ok((JSON.parse(r.out).screen as string[]).some(line => line.trim().replace(/\.$/, "") === String(a * b)), `${a} x ${b}: ${r.out}`);
    }
  });
  it("screen: shows its picture, and goes back to BASIC at a key", () => {
    make("screen", "pic");
    const state = path.join(folder, "pic.state");
    run("run", "pic.bin", "--address", "100", "--call", "100", "--state", state, "--png", "pic.png");
    assert.deepEqual([...pngDots(fs.readFileSync(path.join(folder, "pic.png")))], [...decodeLcd(fs.readFileSync(path.join(folder, "pic.lcd")))!.dots]);
    run("key", "SPACE", "--seconds", "1", "--state", state);
    const r = run("exec", "PRINT 6*7", "--state", state, "--json");
    assert.equal(r.code, 0, r.out);
    assert.ok((JSON.parse(r.out).screen as string[]).some(line => /^ *42\.?$/.test(line)), r.out);
  });
  it("game: the face moves, takes a star, and goes back to BASIC", () => {
    const program = make("game", "g");
    const state = path.join(folder, "g.state"), at = symbol(program, "FACEX").toString(16);
    // FACEX, FACEY, STARX, STARY, SCORE, COUNT
    const read = (keys: string[] = []): number[] => {
      fs.writeFileSync(path.join(folder, "g.txt"), [...keys, "wait 0.2", `memory ${at} 6`].join("\n") + "\n");
      const lines = memoryLines(run("script", "g.txt", "--state", state).out);
      return lines[lines.length - 1];
    };
    const hold = (key: string, seconds: number): number[] => read([`key-down ${key}`, `wait ${seconds}`, `key-up ${key}`]);
    // The score is printed after screen_show, so a picture taken between the two has none: 1.1 s
    // (at 8 MHz) falls after the print, as 1 s did at 9 MHz.
    run("run", "g.bin", "--address", "100", "--call", "100", "--seconds", "1.1", "--state", state, "--png", "g.png");
    const start = read();
    assert.deepEqual(start.slice(0, 2), [68, 20]);
    assert.ok(start[2] <= 136 && start[3] <= 40);
    // The picture: the field, the star, the face (one of its two frames); the score is text at the top right.
    const shown = pngDots(fs.readFileSync(path.join(folder, "g.png")));
    const sprites = (name: string): Sprite => decodeSpr(fs.readFileSync(path.join(folder, name)))!;
    const picture = (faceFrame: number): Uint8Array => {
      const dots = decodeLcd(fieldPicture())!.dots;
      for (const [s, frame, x, y] of [[sprites("gs.spr"), 0, start[2], start[3]], [sprites("gp.spr"), faceFrame, start[0], start[1]]] as const)
        for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) if (s.frames[frame][v * 8 + u] !== CLEAR) dots[(y + v) * WIDTH + x + u] = s.frames[frame][v * 8 + u] === ON ? 1 : 0;
      return dots;
    };
    const outsideScore = (i: number): boolean => i >= 8 * WIDTH || i % WIDTH < 21 * 6;
    assert.ok([0, 1].some(f => picture(f).every((d, i) => !outsideScore(i) || d === shown[i])), "the picture");
    assert.ok(shown.slice(0, 8 * WIDTH).some((d, i) => d === 1 && !outsideScore(i)), "the score");
    // To each edge, and no further.
    assert.equal(hold("RIGHT", 4)[0], 136);
    assert.equal(hold("DOWN", 2)[1], 40);
    assert.equal(hold("LEFT", 6)[0], 0);
    assert.equal(hold("UP", 2)[1], 0);
    // To the star.
    let now = read();
    for (let turn = 0; turn < 12 && now[4] === 0; turn++) {
      const dx = now[2] - now[0], dy = now[3] - now[1];
      const [key, distance] = Math.abs(dx) >= 4 ? [dx > 0 ? "RIGHT" : "LEFT", Math.abs(dx)] : [dy > 0 ? "DOWN" : "UP", Math.abs(dy)];
      now = hold(key, Math.max(0.05, distance / 2 / 30));
    }
    assert.equal(now[4], 1, `score ${now[4]}`);
    // BREAK, and BASIC goes on.
    hold("ON", 0.3);
    const r = run("exec", "PRINT 6*7", "--state", state, "--json");
    assert.equal(r.code, 0, r.out);
    assert.ok((JSON.parse(r.out).screen as string[]).some(line => /^ *42\.?$/.test(line)), r.out);
  });
  it("basic: tells too small and too big, and the number in a few tries", () => {
    const files = templates().find(t => t.id === "basic")!.files("guess");
    fs.writeFileSync(path.join(folder, "guess.bas"), files[0].content);
    const state = path.join(folder, "guess.state");
    let screen = JSON.parse(run("run", "guess.bas", "--state", state, "--json").out).screen as string[];
    assert.deepEqual(screen, ["GUESS 1-99", "NUMBER?_"]);
    let low = 1, high = 99, tries = 0;
    while (tries < 8) {
      const guess = Math.floor((low + high) / 2);
      tries++;
      screen = JSON.parse(run("type", `${guess}\n`, "--state", state, "--json").out).screen as string[];
      const said = screen.filter(line => /TOO|RIGHT/.test(line)).pop() ?? "";
      if (said.startsWith("RIGHT")) break;
      if (said === "TOO SMALL") low = guess + 1;
      else if (said === "TOO BIG") high = guess - 1;
      else assert.fail(screen.join("\n"));
    }
    assert.ok(screen.some(line => line.replace(/\s+/g, "") === `RIGHT!TRIES${tries}` || line.replace(/\s+/g, "") === `RIGHT!TRIES${tries}.`), screen.join("\n"));
  });
});
