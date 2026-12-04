// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/lcd.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The editing of pictures is in lcdEdit.test.ts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileNameAt } from "../asm/definition";
import { decodeLcd, dotPlace, encodeLcd, encodePixels, HEIGHT, LCD_BYTES, WIDTH } from "../lcd/lcdFile";

const pattern = (n: number): Uint8Array => Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => (i * 7 + n) % 5 === 0 ? 1 : 0);

describe("LCD picture files", () => {
  it("has 6 rows of 144 bytes, a byte 8 dots down with bit 0 at the top", () => {
    assert.deepEqual([WIDTH, HEIGHT, LCD_BYTES], [144, 48, 864]);
    const seen = new Set<number>();
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) {
      const p = dotPlace(x, y);
      assert.ok(p.offset >= 0 && p.offset < LCD_BYTES && p.row < 6 && p.bit < 8);
      seen.add(p.offset * 8 + p.bit);
    }
    // Every bit of the file is a dot.
    assert.equal(seen.size, LCD_BYTES * 8);
    assert.deepEqual(dotPlace(0, 0), { row: 0, column: 0, bit: 0, offset: 0 });
    assert.deepEqual(dotPlace(143, 7), { row: 0, column: 143, bit: 7, offset: 143 });
    assert.deepEqual(dotPlace(10, 20), { row: 2, column: 10, bit: 4, offset: 298 });
    assert.equal(dotPlace(143, 47).offset, 863);
  });
  it("reads .lcd and .pixels by their size, and no other", () => {
    const lcd = new Uint8Array(LCD_BYTES), pixels = new Uint8Array(WIDTH * HEIGHT);
    for (const [x, y] of [[0, 0], [143, 0], [0, 47], [143, 47], [10, 20], [72, 8], [5, 15]]) {
      const p = dotPlace(x, y);
      lcd[p.offset] |= 1 << p.bit;
      pixels[y * WIDTH + x] = 255;
    }
    const a = decodeLcd(lcd)!, b = decodeLcd(pixels)!;
    assert.deepEqual([a.format, b.format], ["lcd", "pixels"]);
    assert.deepEqual([...a.dots], [...b.dots]);
    assert.equal(a.dots.reduce((n, d) => n + d, 0), 7);
    for (const size of [0, 863, 865, 1024, 6911]) assert.equal(decodeLcd(new Uint8Array(size)), undefined);
  });
  it("writes what it reads, both ways", () => {
    for (const n of [0, 1, 2, 3]) {
      const dots = pattern(n);
      assert.deepEqual([...decodeLcd(encodeLcd(dots))!.dots], [...dots]);
      assert.deepEqual([...decodeLcd(encodePixels(dots))!.dots], [...dots]);
    }
    const bytes = Uint8Array.from({ length: LCD_BYTES }, (_, i) => (i * 37 + 11) & 255);
    assert.deepEqual([...encodeLcd(decodeLcd(bytes)!.dots)], [...bytes]);
    // A column of 01h, 02h ... 80h is a line going down to the right, as WRPSTR draws it.
    const stairs = new Uint8Array(LCD_BYTES);
    for (let i = 0; i < 8; i++) stairs[i] = 1 << i;
    const dots = decodeLcd(stairs)!.dots;
    for (let i = 0; i < 8; i++) assert.equal(dots[i * WIDTH + i], 1);
    assert.equal(dots.reduce((n, d) => n + d, 0), 8);
  });
  it("finds the file name of an INCBIN", () => {
    assert.deepEqual(fileNameAt("logo: INCBIN \"assets/title.lcd\" ; x", "INCBIN"), { name: "assets/title.lcd", start: 13, end: 31 });
    assert.equal(fileNameAt("; INCBIN \"a.bin\"", "INCBIN"), undefined);
  });
});
