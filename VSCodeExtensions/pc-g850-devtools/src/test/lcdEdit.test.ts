// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/lcdEdit.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// (Kept in lcd.test.ts until 2026-12-02.) The picture being edited, and the page of the dot editor.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { LcdFiles, LcdPicture } from "../lcd/lcdDocument";
import { decodeLcd, encodeLcd, encodePixels, HEIGHT, LCD_BYTES, partnerPath, WIDTH } from "../lcd/lcdFile";
import { lcdPage } from "../lcd/lcdPage";

class Files implements LcdFiles {
  readonly all = new Map<string, Uint8Array>();
  read(p: string): Promise<Uint8Array | undefined> { return Promise.resolve(this.all.get(p)); }
  write(p: string, bytes: Uint8Array): Promise<void> { this.all.set(p, Uint8Array.from(bytes)); return Promise.resolve(); }
}
const pattern = (n: number): Uint8Array => Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => (i * 7 + n) % 5 === 0 ? 1 : 0);

describe("LCD picture editing", () => {
  it("writes .pixels with the value that file has for a dot", () => {
    const base = pattern(0).map(d => d * 255);
    const out = encodePixels(pattern(1), base);
    assert.deepEqual([...new Set(out)].sort(), [0, 255]);
    assert.deepEqual([...decodeLcd(out)!.dots], [...pattern(1)]);
    assert.deepEqual([...new Set(encodePixels(pattern(1)))].sort(), [0, 1]);
  });
  it("takes the other file along when it has the same picture, and only then", async () => {
    assert.deepEqual(partnerPath("/a/title.LCD"), { path: "/a/title.pixels", format: "pixels" });
    assert.equal(partnerPath("/a/title.dat"), undefined);
    const files = new Files();
    files.all.set("/a.lcd", encodeLcd(pattern(0)));
    files.all.set("/a.pixels", encodePixels(pattern(0)));
    const p = new LcdPicture("/a.lcd");
    p.load(files.all.get("/a.lcd")!);
    assert.equal(p.dirty, false);
    p.dots = pattern(1);
    assert.equal(p.dirty, true);
    assert.equal(await p.save(files), "written");
    assert.equal(p.dirty, false);
    assert.ok(p.isDisk(files.all.get("/a.lcd")));
    assert.deepEqual([...decodeLcd(files.all.get("/a.pixels")!)!.dots], [...pattern(1)]);
    // Another picture there is left as it is.
    const other = encodePixels(pattern(3));
    files.all.set("/a.pixels", other);
    p.dots = pattern(2);
    assert.equal(await p.save(files), "different");
    assert.deepEqual([...files.all.get("/a.pixels")!], [...other]);
    // The other way, and with nothing there.
    const q = new LcdPicture("/a.pixels");
    q.load(files.all.get("/a.pixels")!);
    files.all.set("/a.lcd", encodeLcd(pattern(3)));
    q.dots = pattern(4);
    assert.equal(await q.save(files), "written");
    assert.deepEqual([...decodeLcd(files.all.get("/a.lcd")!)!.dots], [...pattern(4)]);
    files.all.delete("/a.pixels");
    const r = new LcdPicture("/a.lcd");
    r.load(files.all.get("/a.lcd")!);
    r.dots = pattern(1);
    assert.equal(await r.save(files), "none");
    assert.equal(files.all.has("/a.pixels"), false);
  });
  it("asks before saving over a file that changed behind a backup or an undo", () => {
    const picture = new LcdPicture("a.pixels");
    const old = new Uint8Array(WIDTH * HEIGHT), now = new Uint8Array(WIDTH * HEIGHT).fill(1);
    picture.load(old);
    picture.dots[5] = 1;
    const backup = picture.backup();
    const again = new LcdPicture("a.pixels");
    assert.ok(again.restore(backup));
    assert.deepEqual([again.dots[5], again.dirty, again.isDisk(old), again.isDisk(now)], [1, true, true, false]);
    assert.ok(!again.restore("x"));
    picture.load(now);
    picture.forgetDisk();
    assert.ok(!picture.isDisk(now));
  });
  it("takes an empty file as a blank picture, and no other size", async () => {
    const files = new Files();
    const p = new LcdPicture("/new.lcd");
    p.load(new Uint8Array(0));
    assert.equal(p.wrongSize, undefined);
    p.dots = pattern(1);
    await p.save(files);
    assert.equal(files.all.get("/new.lcd")!.length, LCD_BYTES);
    p.load(new Uint8Array(1024));
    assert.equal(p.wrongSize, 1024);
  });
});

describe("the page of the dot editor", () => {
  const script = fs.readFileSync(path.resolve(__dirname, "..", "..", "media", "lcd.js"), "utf8");
  const page = (kind: "lcd" | "spr"): string => lcdPage(kind, name => `res/${name}`, "csp-source", "N0nce");
  it("has a button for every action of media/lcd.js it shows, and no other", () => {
    const start = script.indexOf("const actions = {"), block = script.slice(start, script.indexOf("\n  };", start));
    // The methods of the object: "undo() {", and several on a line ("left() { ... }, right() { ... }").
    const actions = new Set([...block.matchAll(/(?:^\s+|\},\s*)(\w+)\(\)\s*\{/gm)].map(m => m[1]));
    for (const kind of ["lcd", "spr"] as const) {
      const acts = [...page(kind).matchAll(/data-act="(\w+)"/g)].map(m => m[1]);
      assert.ok(acts.length > 20, kind);
      for (const act of acts) assert.ok(actions.has(act), `${kind}: ${act}`);
    }
    assert.ok(page("spr").includes("data-act=\"outline\"") && !page("lcd").includes("data-act=\"outline\""), "the sprite tools only for sprites");
  });
  it("has every element media/lcd.js looks for, in both kinds", () => {
    const ids = new Set([...script.matchAll(/(?:\$|input)\("(\w+)"\)/g)].map(m => m[1]));
    assert.ok(ids.size > 20);
    for (const kind of ["lcd", "spr"] as const) for (const id of ids) assert.ok(page(kind).includes(`id="${id}"`), `${kind}: ${id}`);
  });
  it("runs only its own script, from the extension", () => {
    const html = page("lcd");
    assert.match(html, /script-src 'nonce-N0nce'/);
    assert.deepEqual([...html.matchAll(/<script ([^>]*)>/g)].map(m => m[1]), ["nonce=\"N0nce\" src=\"res/lcd.js\""]);
    assert.match(html, /<html data-kind="lcd"/);
    assert.match(page("spr"), /<html data-kind="spr"/);
    // The screen of the PC-G850: 144 x 48 in the overview.
    assert.match(html, /id="mini" width="144" height="48"/);
    assert.equal(LCD_BYTES, 864);
  });
});
