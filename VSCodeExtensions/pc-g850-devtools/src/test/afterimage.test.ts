// The LCD's afterimage the emulator panel draws (media/afterimage.js), from the shades g850dbg sends.
import assert from "node:assert/strict";
import * as path from "node:path";
import { describe, it } from "node:test";

const root = path.join(__dirname, "..", "..");
type Mode = "smooth" | "real";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const afterimage = require(path.join(root, "media", "afterimage.js")) as {
  darkness(u: number): number;
  realTable(ink: number[], glass: number[]): Uint8Array;
  step(level: Float32Array, target: Float32Array, dt: number, mode: Mode): boolean;
  shades(level: Float32Array, mode: Mode, table: Uint8Array, out: Uint8Array): Uint8Array;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pocket = require(path.join(root, "media", "pocket.js")) as { INK: number[]; GLASS: number[] };

describe("LCD afterimage (media/afterimage.js)", () => {
  it("looks as dark as measured on a PC-G850VS for a dot lit part of the time", () => {
    assert.equal(afterimage.darkness(0), 0);
    assert.equal(afterimage.darkness(1), 1);
    // The curve is fitted to what was measured: half 0.36, a third 0.12, two thirds 0.69 of the light.
    assert.ok(Math.abs(afterimage.darkness(1 / 2) - 0.36) < 0.03);
    assert.ok(Math.abs(afterimage.darkness(1 / 3) - 0.12) < 0.03);
    assert.ok(Math.abs(afterimage.darkness(2 / 3) - 0.69) < 0.03);
  });

  it("draws the ink from none to all, darker as the state goes up", () => {
    const table = afterimage.realTable(pocket.INK, pocket.GLASS);
    assert.equal(table[0], 0);
    assert.equal(table[255], 255);
    for (let i = 1; i < 256; i++) assert.ok(table[i] >= table[i - 1]);
    const half = table.findIndex(v => v >= 128);
    assert.ok(half > 0 && half < 255);
  });

  it("darkens quicker than it fades in smooth, and both alike in real", () => {
    const after = (mode: Mode, from: number, to: number, dt: number): number => {
      const level = Float32Array.of(from);
      afterimage.step(level, Float32Array.of(to), dt, mode);
      return level[0];
    };
    // 10 ms: smooth is a time constant on in darkening, half one in fading.
    assert.ok(Math.abs(after("smooth", 0, 1, 0.010) - (1 - Math.exp(-1))) < 1e-6);
    assert.ok(Math.abs(after("smooth", 1, 0, 0.010) - Math.exp(-0.5)) < 1e-6);
    // 86 ms: real is a time constant on, both ways.
    assert.ok(Math.abs(after("real", 0, 1, 0.086) - (1 - Math.exp(-1))) < 1e-6);
    assert.ok(Math.abs(after("real", 1, 0, 0.086) - Math.exp(-1)) < 1e-6);
  });

  it("comes to rest where it goes, and says so", () => {
    const level = new Float32Array(2), target = Float32Array.of(1, 0.5);
    let moving = true, steps = 0;
    while (moving && steps < 1000) { moving = afterimage.step(level, target, 1 / 60, "real"); steps++; }
    assert.equal(moving, false);
    assert.deepEqual([...level], [1, 0.5]);
    const out = afterimage.shades(level, "smooth", new Uint8Array(256), new Uint8Array(2));
    assert.deepEqual([...out], [255, 128]);
  });
});
