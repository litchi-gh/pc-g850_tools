// The INCLUDE files for sources in SDCC's sdasz80 syntax (inc/sdas/*_sdas.inc), made from the extension's own
// (inc/g850.inc, inc/hardware.inc, inc/keycode.inc: EQU only): "NAME EQU $BC01" is "NAME = 0xBC01", the comments stay.
//   node scripts/sdas-includes.js          writes inc/sdas/
//   node scripts/sdas-includes.js --check  says which are not as they would be made (exit 1)
// docs/tools/34_SDAS.md, docs/design/14_SDAS.md. The test "sdas include files" checks that they are up to date.
"use strict";
const fs = require("node:fs"), path = require("node:path");

const SOURCES = [
  ["g850.inc", "g850_sdas.inc", "ROM の呼び出し口、ルーチン、ワークエリアの番地"],
  ["hardware.inc", "hardware_sdas.inc", "I/O ポート、液晶の命令、ビット"],
  ["keycode.inc", "keycode_sdas.inc", "キーコード"]
];

/** A value of g850asm (0BC01H, $BC01, 0x1F, 12) as sdasz80 writes it. */
function value(text) {
  const t = text.trim();
  let m;
  if ((m = /^\$([0-9A-F]+)$/i.exec(t)) || (m = /^0x([0-9A-F]+)$/i.exec(t)) || (m = /^([0-9][0-9A-F]*)H$/i.exec(t))) return "0x" + m[1].toUpperCase().replace(/^0(?=[0-9A-F]{2})/, "");
  if ((m = /^%([01]+)$/.exec(t)) || (m = /^([01]+)B$/i.exec(t))) return "0b" + m[1];
  if (/^\d+$/.test(t)) return t;
  throw new Error(`a value sdasz80 would not read the same: ${text}`);
}

/** The sdasz80 file made from a g850asm INCLUDE file of EQU only. */
function convert(text, from, to, what) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // The first comments say how to use the g850asm file: they are said again for sdasz80.
  let start = 0;
  while (start < lines.length && /^\s*;/.test(lines[start])) start += 1;
  const out = [
    `; ${to}: ${what}に名前を付けたものです（SDCC の sdasz80 の書式。名前 = 値 だけ）`,
    "; syntax: sdas",
    ";",
    `; 拡張の inc/${from}（g850asm の書式）から scripts/sdas-includes.js で作ったものです。直すときは`,
    `; ${from} を直して、node scripts/sdas-includes.js で作り直します。名前と値と説明は ${from} と同じです。`,
    ";",
    `;           .include "${to}"`,
    ";",
    "; sdasz80 は名前の大文字と小文字を区別します。名前は大文字で書きます。docs/tools/34_SDAS.md も見てください。"
  ];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(;.*)?$/.test(line)) { out.push(line); continue; }
    const m = /^([A-Za-z_][\w]*)(\s+)EQU(\s+)(\S+)(\s*)(;.*)?$/i.exec(line);
    if (!m) throw new Error(`${from}(${i + 1}): not an EQU: ${line}`);
    const head = `${m[1]}${m[2]}=${" ".repeat(Math.max(1, m[3].length + 2))}${value(m[4])}`;
    out.push(m[6] ? head.padEnd(line.indexOf(m[6]), " ") + (head.length >= line.indexOf(m[6]) ? " " : "") + m[6] : head);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}

/** The files as they would be made: [name, text]. */
function made(root = path.resolve(__dirname, "..")) {
  return SOURCES.map(([from, to, what]) => [to, convert(fs.readFileSync(path.join(root, "inc", from), "utf8"), from, to, what)]);
}

module.exports = { convert, made, value, SOURCES };

if (require.main === module) {
  const root = path.resolve(__dirname, ".."), folder = path.join(root, "inc", "sdas");
  const check = process.argv.includes("--check");
  let stale = 0;
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, text] of made(root)) {
    const file = path.join(folder, name);
    const now = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
    if (check) { if (now !== text) { stale += 1; console.log(`not up to date: inc/sdas/${name}`); } continue; }
    if (now !== text) fs.writeFileSync(file, text);
    console.log(`inc/sdas/${name}`);
  }
  process.exit(stale > 0 ? 1 : 0);
}
