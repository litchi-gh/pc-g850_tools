// The look of the machine in the emulator panel: how it is chosen (src/emu/appearance.ts) and
// what media/pocket.js lays out for each look (the emulator's PocketLayout and LcdGlass).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { ALL_APPEARANCES, appearanceFor, appearancesOf } from "../emu/appearance";

const root = path.join(__dirname, "..", "..");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pocket = require(path.join(root, "media", "pocket.js")) as {
  APPEARANCES: Record<string, string[]>;
  layout(appearance: string): {
    appearance: string; family: string; width: number; height: number; rows: number; gaps: boolean;
    keys: { id: string; x: number; y: number; w: number; h: number }[];
    legends: { name: string }[];
    body: { x: number; y: number; w: number; h: number }; lcd: { x: number; y: number; w: number; h: number }; dots: { x: number; y: number; w: number; h: number };
  };
};

describe("appearance of the machine", () => {
  it("is chosen as the emulator chooses it", () => {
    // auto: what the ROM names, else the default of its kind of glass (the emulator's PC-G850V and PC-E220).
    assert.equal(appearanceFor("G850V/VS", "auto"), "PC-G850V");
    assert.equal(appearanceFor("G850/G850S", "auto"), "PC-G850V");
    assert.equal(appearanceFor("E200/E220", "auto"), "PC-E220");
    assert.equal(appearanceFor("G802", "auto"), "PC-G802");
    assert.equal(appearanceFor("G813", "auto"), "PC-G813");
    assert.equal(appearanceFor("G815", undefined), "PC-G815");
    assert.equal(appearanceFor(undefined, undefined), "PC-G850V");
    // A look the ROM's glass can take wins; another is taken as auto.
    assert.equal(appearanceFor("G850V/VS", "PC-G850VS"), "PC-G850VS");
    assert.equal(appearanceFor("G850/G850S", "PC-G850"), "PC-G850");
    assert.equal(appearanceFor("E200/E220", "PC-E200"), "PC-E200");
    assert.equal(appearanceFor("G813", "PC-G805"), "PC-G805");
    assert.equal(appearanceFor("G802", "PC-G813"), "PC-G813");
    assert.equal(appearanceFor("G850V/VS", "PC-E200"), "PC-G850V");
    assert.equal(appearanceFor("E200/E220", "PC-G850VS"), "PC-E220");
    assert.equal(appearanceFor("G815", "PC-G850"), "PC-G815");
    assert.equal(appearanceFor("G815", "nonsense"), "PC-G815");
  });

  it("offers in the setting every look of the emulator", () => {
    const json = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const setting = json.contributes.configuration.flatMap((c: { properties: object }) => Object.entries(c.properties)).find(([name]: [string]) => name === "pcG850.appearance")?.[1];
    assert.ok(setting, "pcG850.appearance");
    assert.deepEqual(setting.enum, ["auto", ...ALL_APPEARANCES]);
    assert.equal(setting.default, "auto");
    // The same looks as the drawing knows, family by family.
    assert.deepEqual([...ALL_APPEARANCES].sort(), Object.values(pocket.APPEARANCES).flat().sort());
    for (const family of ["G850V/VS", "E200/E220", "G813", "G815"]) for (const a of appearancesOf(family)) assert.notEqual(pocket.layout(a).appearance, undefined);
  });

  it("lays out the keys of every look with the names g850dbg takes", () => {
    // The key names of g850dbg (server/Machine.cs Names); RESET is the panel's own (it resets the machine).
    const source = fs.readFileSync(path.join(root, "server", "Machine.cs"), "utf8");
    const table = /static readonly string\[\] Names =\s*\[([\s\S]*?)\];/.exec(source);
    assert.ok(table, "the key names in server/Machine.cs");
    const names = new Set([...table[1].matchAll(/"([^"]*)"/g)].map(m => m[1]).filter(Boolean));
    for (const appearance of ALL_APPEARANCES) {
      const lay = pocket.layout(appearance);
      assert.equal(lay.appearance, appearance);
      const ids = new Set(lay.keys.map(k => k.id));
      for (const id of ids) if (id !== "RESET") assert.ok(names.has(id), `${appearance}: ${id}`);
      // Every key of the machine is on the case (ENTER twice on the PC-G850 series).
      for (const name of names) assert.ok(ids.has(name), `${appearance} lacks ${name}`);
      assert.ok(ids.has("RESET"));
      // The keys and the glass lie on the case, inside the picture.
      for (const k of lay.keys) assert.ok(k.x >= lay.body.x && k.y >= lay.body.y && k.x + k.w <= lay.body.x + lay.body.w && k.y + k.h <= lay.body.y + lay.body.h, `${appearance} ${k.id}`);
      assert.ok(lay.body.x >= -1 && lay.body.x + lay.body.w <= lay.width + 1 && lay.body.y + lay.body.h <= lay.height + 1, appearance);
      assert.ok(lay.dots.x >= lay.lcd.x && lay.dots.x + lay.dots.w <= lay.lcd.x + lay.lcd.w, appearance);
    }
  });

  it("has the widths, glasses and symbols of each family", () => {
    const g850 = pocket.layout("PC-G850VS"), e200 = pocket.layout("PC-E200"), g813 = pocket.layout("PC-G830"), g815 = pocket.layout("PC-G815");
    assert.deepEqual([g850.family, e200.family, g813.family, g815.family], ["G850", "E200", "G813", "G815"]);
    assert.deepEqual([g850.width, e200.width, g813.width, g815.width], [800, 862, 820, 856]);
    assert.deepEqual([g850.rows, e200.rows, g813.rows, g815.rows], [48, 32, 32, 32]);
    // Gaps between the characters on the E200's and G813's glass, none on the G815's.
    assert.deepEqual([g850.gaps, e200.gaps, g813.gaps, g815.gaps], [false, true, true, false]);
    // The symbols by the names g850dbg gives (the core's symbol names); E is only on the char-cell glasses.
    const core = ["RUN", "PRO", "TEXT", "CASL", "STAT", "2ndF", "CAPS", "KANA", "SML", "M", "DE", "G", "RAD", "CONST", "PRINT", "BUSY", "BATT"];
    assert.deepEqual(g850.legends.map(s => s.name).sort(), [...core].sort());
    for (const lay of [e200, g813, g815]) assert.deepEqual(lay.legends.map(s => s.name).sort(), [...core, "E"].sort());
    // An unknown look is drawn as the PC-G850V.
    assert.equal(pocket.layout("PC-1500").appearance, "PC-G850V");
  });
});
