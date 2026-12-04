// The icons of the Windows apps, drawn from rectangles and polygons on a 16 x 16 grid (as the VS Code
// extension's scripts/icons.js draws its icons):
//   RomDump/src/G850RomDump.Gui/app.ico    an IC (a ROM chip)
//   Transfer/src/G850Transfer.Gui/app.ico  a pocket computer and two arrows, out and in
// Run from pc-g850_tools: node scripts/app-icons.js [folder for PNG previews]
// Windows のアプリのアイコン。16 × 16 の升目に四角と多角形で描く（拡張の scripts/icons.js と同じ描き方）。
"use strict";
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const root = path.join(__dirname, "..");
const preview = process.argv[2];

// Dot letters, 5 high (M is 5 wide, the others 3), one dot between letters.
const FONT = {
  R: ["110", "101", "110", "101", "101"], O: ["111", "101", "101", "101", "111"], M: ["10001", "11011", "10101", "10001", "10001"]
};
const textWidth = text => [...text].reduce((w, ch) => w + FONT[ch][0].length + 1, -1);
function letters(text, x0, y0, size, fill) {
  const shapes = [];
  let at = 0;
  for (const ch of text) {
    FONT[ch].forEach((row, y) => [...row].forEach((b, x) => {
      if (b === "1") shapes.push({ x: x0 + (at + x) * size, y: y0 + y * size, w: size, h: size, fill });
    }));
    at += FONT[ch][0].length + 1;
  }
  return shapes;
}

// RomDump: a DIP chip seen from above, four legs a side, the notch and the dot of pin 1, ROM on its top.
const LEG = "#c9ced4", BODY = "#2b3038", NOTCH = "#4b525c";
const rom = [];
for (let i = 0; i < 4; i++) {
  rom.push({ x: 1, y: 3.2 + i * 2.7, w: 2.4, h: 1.3, fill: LEG });
  rom.push({ x: 12.6, y: 3.2 + i * 2.7, w: 2.4, h: 1.3, fill: LEG });
}
rom.push({ x: 2.8, y: 1.2, w: 10.4, h: 13.6, r: 0.8, fill: BODY });
rom.push({ x: 6.8, y: 0.2, w: 2.4, h: 2.4, r: 1.2, fill: NOTCH });
rom.push({ x: 2.8, y: 0.2, w: 10.4, h: 1, fill: "transparent" });
rom.push({ x: 4, y: 2.6, w: 1.2, h: 1.2, r: 0.6, fill: NOTCH });
rom.push(...letters("ROM", 8 - textWidth("ROM") * 0.7 / 2, 6.3, 0.7, "#e8c35a"));

// G850Transfer: a pocket computer below, an arrow out (orange) and an arrow in (blue) above it.
const keys = [];
for (let i = 0; i < 5; i++) keys.push({ x: 1.6 + i * 2.2, y: 12.4, w: 1.6, h: 0.9, fill: i === 4 ? "#e0803a" : "#d3d6d9" });
const transfer = [
  { x: 0.5, y: 7.2, w: 12.4, h: 7.6, r: 1.2, fill: "#2f3a44" },
  { x: 1.5, y: 8.2, w: 10.4, h: 3.4, r: 0.3, fill: "#b5ca7d" },
  { x: 2.4, y: 9.4, w: 5.2, h: 1, fill: "#2e4229" },
  ...keys,
  { x: 5, y: 1.4, w: 6.6, h: 1.6, fill: "#e0803a" },
  { poly: [[11.2, 0], [15.4, 2.2], [11.2, 4.4]], fill: "#e0803a" },
  { x: 8.6, y: 4.6, w: 6.4, h: 1.6, fill: "#3f8fd8" },
  { poly: [[9, 3.2], [4.8, 5.4], [9, 7.6]], fill: "#3f8fd8" }
];

// ---- Drawing: each size 4 x 4 times finer and averaged ----
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
function inside(s, x, y) {
  if (s.poly) {
    let odd = false;
    for (let i = 0, j = s.poly.length - 1; i < s.poly.length; j = i++) {
      const [xi, yi] = s.poly[i], [xj, yj] = s.poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) odd = !odd;
    }
    return odd;
  }
  if (x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h) return false;
  const r = s.r ?? 0;
  if (!r) return true;
  const cx = Math.min(Math.max(x, s.x + r), s.x + s.w - r), cy = Math.min(Math.max(y, s.y + r), s.y + s.h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function png(shapes, n) {
  const S = 4, scale = n * S / 16, raw = Buffer.alloc(n * (n * 4 + 1));
  for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
    const sum = [0, 0, 0, 0];
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const x = (px * S + sx + 0.5) / scale, y = (py * S + sy + 0.5) / scale;
      let c;
      for (const s of shapes) if (inside(s, x, y)) c = s.fill;
      if (c && c !== "transparent") { const [r, g, b] = hex(c); sum[0] += r; sum[1] += g; sum[2] += b; sum[3] += 1; }
    }
    const i = py * (n * 4 + 1) + 1 + px * 4, a = sum[3];
    if (a) { raw[i] = Math.round(sum[0] / a); raw[i + 1] = Math.round(sum[1] / a); raw[i + 2] = Math.round(sum[2] / a); raw[i + 3] = Math.round(255 * a / (S * S)); }
  }
  const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type, "ascii"), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
// An .ico of PNG images (Windows Vista and later read them).
function ico(shapes) {
  const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], images = sizes.map(n => png(shapes, n));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((n, i) => {
    const e = 6 + 16 * i;
    head[e] = n & 255; head[e + 1] = n & 255; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(images[i].length, e + 8); head.writeUInt32LE(at, e + 12); at += images[i].length;
  });
  return Buffer.concat([head, ...images]);
}
for (const [name, shapes, file] of [["romdump", rom, "RomDump/src/G850RomDump.Gui/app.ico"], ["transfer", transfer, "Transfer/src/G850Transfer.Gui/app.ico"]]) {
  fs.writeFileSync(path.join(root, file), ico(shapes));
  if (preview) for (const n of [16, 32, 256]) fs.writeFileSync(path.join(preview, `${name}-${n}.png`), png(shapes, n));
}
