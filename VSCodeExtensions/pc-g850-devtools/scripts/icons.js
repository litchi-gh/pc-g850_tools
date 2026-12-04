// The icons of media/ (file-asm.svg, file-basic.svg, icon.svg, icon.png), drawn from rectangles.
//   node scripts/icons.js media
"use strict";
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const out = process.argv[2];

// 3 x 5 dot letters.
const FONT = {
  Z: ["111", "001", "010", "100", "111"], "8": ["111", "101", "111", "101", "111"], "0": ["111", "101", "101", "101", "111"],
  B: ["110", "101", "110", "101", "110"], A: ["010", "101", "111", "101", "101"], S: ["111", "100", "111", "001", "111"]
};
function letters(text, x0, y0, size, fill) {
  const shapes = [];
  [...text].forEach((ch, n) => FONT[ch].forEach((row, y) => [...row].forEach((b, x) => {
    if (b === "1") shapes.push({ x: x0 + (n * 4 + x) * size, y: y0 + y * size, w: size, h: size, fill });
  })));
  return shapes;
}
const f = v => Number(v.toFixed(2));
function svg(shapes) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">` + shapes.map(s => s.path ? `<path d="${s.path}" fill="${s.fill}"${s.opacity ? ` opacity="${s.opacity}"` : ""}/>`
    : `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}"${s.r ? ` rx="${s.r}"` : ""} fill="${s.fill}"/>`).join("") + `</svg>\n`;
}
// A file: a sheet with a folded corner, and two letters of dots.
function fileIcon(color, text) {
  const size = 1.1, w = (text.length * 4 - 1) * size;
  return [{ path: "M3 1h7l3 3v11H3z", fill: color }, { path: "M10 1v3h3z", fill: "#fff", opacity: ".55" }, ...letters(text, 8 - w / 2, 6, size, "#fff")];
}
// The extension: a pocket computer seen from the front, Z80 on its glass.
const keys = [];
for (let i = 0; i < 6; i++) keys.push({ x: 1.9 + i * 2.1, y: 9.7, w: 1.6, h: 0.9, fill: i === 5 ? "#e0803a" : "#d3d6d9" });
for (let i = 0; i < 6; i++) keys.push({ x: 1.9 + i * 2.1, y: 11.2, w: 1.6, h: 0.9, fill: "#d3d6d9" });
const icon = [
  { x: 0.5, y: 2.5, w: 15, h: 11, r: 1.4, fill: "#2f3a44" },
  { x: 1.6, y: 3.6, w: 12.8, h: 5.2, r: 0.3, fill: "#b5ca7d" },
  ...letters("Z80", 8 - 11 * 0.7 / 2, 4.45, 0.7, "#2e4229"),
  ...keys
];
fs.writeFileSync(path.join(out, "file-asm.svg"), svg(fileIcon("#c0702d", "Z8")));
fs.writeFileSync(path.join(out, "file-basic.svg"), svg(fileIcon("#3f7fbf", "BA")));
fs.writeFileSync(path.join(out, "icon.svg"), svg(icon));

// The PNG: 256 x 256, drawn 4 x 4 times finer and averaged.
const N = 256, S = 4, scale = N * S / 16;
const rgba = new Float64Array(N * N * 4);
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
function inside(s, x, y) {
  if (x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h) return false;
  const r = s.r ?? 0;
  if (!r) return true;
  const cx = Math.min(Math.max(x, s.x + r), s.x + s.w - r), cy = Math.min(Math.max(y, s.y + r), s.y + s.h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
  const sum = [0, 0, 0, 0];
  for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
    const x = (px * S + sx + 0.5) / scale, y = (py * S + sy + 0.5) / scale;
    let c;
    for (const s of icon) if (inside(s, x, y)) c = s.fill;
    if (c) { const [r, g, b] = hex(c); sum[0] += r; sum[1] += g; sum[2] += b; sum[3] += 1; }
  }
  const i = (py * N + px) * 4, a = sum[3];
  if (a) { rgba[i] = sum[0] / a; rgba[i + 1] = sum[1] / a; rgba[i + 2] = sum[2] / a; rgba[i + 3] = 255 * a / (S * S); }
}
const raw = Buffer.alloc(N * (N * 4 + 1));
for (let y = 0; y < N; y++) for (let x = 0; x < N * 4; x++) raw[y * (N * 4 + 1) + 1 + x] = Math.round(rgba[y * N * 4 + x]);
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type, "ascii"), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 6;
fs.writeFileSync(path.join(out, "icon.png"), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
