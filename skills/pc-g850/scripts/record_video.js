// Copied from pc-e500_tools/skills/pc-e500/scripts/record_video.js (2026-12-02) and made over for the PC-G850 (Z80).
// PC-G850 シリーズのプログラムを動かして、プレイ動画（1920×1080、30 コマ/秒、MP4）を撮るひな形。
// 液晶はエミュレータの「画面だけ」の表示と同じ形（ガラスの色、表示シンボル、ドットの大きさと残像）、音はブザーの音。
// 使い方は、スキルの references/video.md（g850 guide video）。このファイルを作業フォルダにコピーし、
// 「ここを書き換える」の所を直してから実行する:
//   node record_video.js
// 要るもの: Node.js 18 以上、g850 のツール（g850 check が通ること。Windows）、ffmpeg。
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), zlib = require("zlib");
const { spawn, spawnSync } = require("child_process");

// ==== ここを書き換える ====
const SETTINGS = {
  program: "game.asm",        // 動かすプログラム（.asm か .bas）。このファイルのフォルダからの相対パス
  out: "play.mp4",            // 動画（このファイルのフォルダからの相対パス）
  seconds: 60,                // 最長の秒。until が true になったら、その前でも止める
  rom: undefined,             // g850 run の --rom と同じ（ROM のファイルか、"G850VS" のような名前の一部）。undefined はいつもの ROM
  emulator: undefined,        // g850 run の --emulator と同じ（エミュレータのフォルダ）。undefined はいつもの探し方
  basic: undefined,           // 最初に打つ行。undefined なら .asm は "CALL 開始"、.bas は "RUN"
  keys: [                     // 決まった時刻に押すキー: [押し始める秒, キーの名前, 押している秒]
    // [3.0, "SPACE", 0.15],
  ],
  botHz: 60,                  // bot を 1 秒に何回呼ぶか（30、60、120、240 のどれか）
  tail: 1,                    // until が true になってから撮り続ける秒
  split: [],                  // 分ける秒。[120] なら play_1.mp4（0〜2:00）と play_2.mp4（2:00〜最後）も作る
  fade: 1,                    // 最後と、分けた所の終わりのフェードアウトの秒（分けた所の始まりは 0.5 秒のフェードイン）
  loudness: -18,              // 音の大きさ（LUFS）。null なら変えない
};

// 自動で操作する。m は下の「m の中身」。押しておくキーの名前の配列を返す（何も押さないなら []）。
// keys の時刻に押すキーと合わせて押す。いらなければ、このまま（null を返す）
async function bot(m) {
  return null;
}

// 止める条件。true を返すと、tail 秒撮って止める。1 コマ（1/30 秒）に 1 回呼ぶ
async function until(m) {
  return false;
}
// m の中身:
//   m.t                   動画の始めからの秒
//   await m.u8("名前")    ラベル（.asm）かアドレス（数）の 1 バイト。m.s8、m.u16、m.s16 も同じ
//   await m.read(名前, 長さ)  バイトの配列
//   m.addr("名前")        ラベルのアドレス（.asm）
//   await m.basic("A")    BASIC の変数の値（文字列。重いので 1 秒に数回まで）
//   m.text                画面の文字（ROM のフォントと同じ形の所だけ。直接描いた絵は □ か空白になる）
// ==== ここまで ====

const FPS = 30, SUB = 8;                       // 1 コマを 8 回に分けて進める（1/240 秒ずつ）
const here = path.dirname(path.resolve(__filename));
const programFile = path.resolve(here, SETTINGS.program), out = path.resolve(here, SETTINGS.out);

// ---- g850 のツールの場所（pc-g850-devtools 拡張機能）----
function findTools() {
  const ok = d => d && fs.existsSync(path.join(d, "out", "emu", "prepare.js")) && fs.existsSync(path.join(d, "out", "cli", "options.js"));
  const list = [process.env.G850_TOOLS];
  // スキルのフォルダの中から動かしたとき（拡張機能の skills/pc-g850/scripts、リポジトリの skills/pc-g850/scripts）
  list.push(path.resolve(here, "..", "..", ".."), path.resolve(here, "..", "..", "..", "VSCodeExtensions", "pc-g850-devtools"));
  // PATH の g850（拡張機能の bin/g850）
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    for (const name of ["g850", "g850.cmd"]) {
      const f = path.join(dir, name);
      if (!fs.existsSync(f)) continue;
      try { list.push(path.resolve(path.dirname(fs.realpathSync(f)), "..")); } catch { /* 読めない */ }
    }
  }
  // VS Code に入れた拡張機能（新しい版から）
  const home = os.homedir();
  for (const base of [path.join(home, ".vscode", "extensions"), path.join(home, ".vscode-server", "extensions")]) {
    try { list.push(...fs.readdirSync(base).filter(n => /\.pc-g850-devtools-\d/.test(n)).sort().reverse().map(n => path.join(base, n))); } catch { /* ない */ }
  }
  const found = list.find(ok);
  if (!found) throw new Error("g850 のツールが見つかりません。環境変数 G850_TOOLS に、bin/g850 があるフォルダ（pc-g850-devtools）を入れてください。");
  return found;
}

// ---- ffmpeg ----
function findFfmpeg() {
  const f = process.env.FFMPEG || "ffmpeg";
  const r = spawnSync(f, ["-version"], { stdio: "ignore" });
  if (r.status === 0) return f;
  throw new Error("ffmpeg が見つかりません。入れてから（Windows: winget install Gyan.FFmpeg）" +
    "もう一度実行するか、環境変数 FFMPEG に ffmpeg のパスを入れてください。");
}

// ---- パネル、ガラス、表示シンボル（エミュレータの PocketLayout.LcdRegion、DotRegion、GlassPanel、LcdGlass と同じ形）----
const VW = 1920, VH = 1080;
// 仮想の座標（PC-G850V の写真の画素 × 0.77）。ガラスは写真の 155,139 から 527×155、ドットは 210.3,148 から 407×137
const GLASS = { x: (155 - 84) * 0.77, y: (139 - 40) * 0.77, w: 527 * 0.77, h: 155 * 0.77 };
const DOTS = { x: (210.3 - 84) * 0.77, y: (148 - 40) * 0.77, w: 407 * 0.77, h: 137 * 0.77 };
const S = 1600 / GLASS.w;                      // ガラスの幅を 1600 画素にする
const TX = VW / 2 - (GLASS.x + GLASS.w / 2) * S, TY = VH / 2 - (GLASS.y + GLASS.h / 2) * S;
const DX0 = Math.round(DOTS.x * S + TX), DY0 = Math.round(DOTS.y * S + TY);
const DW = Math.round((DOTS.x + DOTS.w) * S + TX) - DX0, DH = Math.round((DOTS.y + DOTS.h) * S + TY) - DY0;
// 表示シンボルの名前（g850dbg の screen().symbols）と点灯のビット（エミュレータの g850.cpp の symbols_ の順）
const SYMBOL_BITS = ["RUN", "PRO", "TEXT", "CASL", "STAT", "2ndF", "CAPS", "KANA", "SML", "M", "DE", "G", "RAD", "CONST", "PRINT", "BUSY", "BATT", "E"];
// 表示シンボルの字の濃さ: [名前, ビット, ink（点灯・消灯の色で塗る）か cut（塗った四角から抜く字）, x, y, 幅, 高さ]
// エミュレータと同じ書体（Arial、カナは Yu Gothic UI）と位置で、この動画の大きさに描いたもの
const LABELS = {
  head: [
    ["RUN", 0, "ink", 1576, 344, 60, 27],
    ["PRO", 1, "ink", 1636, 344, 72, 27],
    ["TEXT", 2, "ink", 1579, 386, 84, 26],
    ["CASL", 3, "ink", 1581, 425, 82, 28],
    ["STAT", 4, "ink", 1581, 466, 79, 27],
    ["2ndF", 5, "ink", 1582, 507, 86, 27],
    ["M", 9, "ink", 1675, 499, 41, 43],
    ["M", 9, "cut", 1682, 507, 27, 27],
    ["CAPS", 6, "ink", 1585, 546, 90, 27],
    ["カナ", 7, "ink", 1585, 583, 75, 31],
    ["小", 8, "ink", 1663, 584, 39, 30],
    ["DE", 10, "ink", 1585, 628, 42, 26],
    ["G", 11, "ink", 1627, 627, 29, 28],
    ["RAD", 12, "ink", 1655, 628, 65, 26],
    ["CONST", 13, "ink", 1588, 667, 90, 28],
    ["PRINT", 14, "ink", 1588, 708, 102, 27],
    ["BUSY", 15, "ink", 198, 701, 87, 27],
    ["BATT", 16, "ink", 192, 731, 112, 43],
    ["BATT", 16, "cut", 203, 739, 94, 27]
  ],
  data:
    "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" };

function erfc(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return x >= 0 ? y : 2 - y;
}
// 角の丸い四角までの距離（中は負）。座標はエミュレータの仮想の座標
function roundRect(x, y, w, h, r) {
  const cx = (x + w / 2) * S + TX, cy = (y + h / 2) * S + TY, hx = w / 2 * S - r * S, hy = h / 2 * S - r * S, rr = r * S;
  return (px, py) => {
    const qx = Math.abs(px - cx) - hx, qy = Math.abs(py - cy) - hy;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
  };
}
const mix = (f, i, c, a) => { if (a <= 0) return; if (a > 1) a = 1; for (let k = 0; k < 3; k++) f[i + k] += (c[k] - f[i + k]) * a; };
const lerp = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t); };

// 液晶のまわりのパネル（PC-G850V の色。ロゴ、型番、行の目印、桁の目盛りは描かない）と、ガラス（上から下へ明るい緑から少し暗い緑）
const PANEL = [52, 54, 62], GLASS_TOP = [198, 216, 184], GLASS_BOTTOM = [176, 198, 166];
function drawBase() {
  const f = new Float32Array(VW * VH * 3);
  const m = 14;
  const panel = roundRect(GLASS.x - m, GLASS.y - m, GLASS.w + m * 2, GLASS.h + m * 2, 6), glass = roundRect(GLASS.x, GLASS.y, GLASS.w, GLASS.h, 1.5);
  const sigma = 18 * S / 2, shadowDy = 4 * S;
  for (let y = 0; y < VH; y++) {
    const py = y + 0.5, vy = (py - TY) / S;
    for (let x = 0; x < VW; x++) {
      const px = x + 0.5, i = (y * VW + x) * 3;
      const r = Math.hypot(px - VW / 2, py - VH / 2);
      const bg = lerp([46, 47, 44], [14, 15, 14], (r - 100) / (VW * 0.62 - 100));
      f[i] = bg[0]; f[i + 1] = bg[1]; f[i + 2] = bg[2];
      const ds = panel(px, py - shadowDy);
      if (ds < sigma * 4) mix(f, i, [0, 0, 0], 0.55 * 0.5 * erfc(ds / (sigma * Math.SQRT2)));
      const d1 = panel(px, py);
      if (d1 < 1) mix(f, i, PANEL, 0.5 - d1);
      const d2 = glass(px, py);
      if (d2 < 1) mix(f, i, lerp(GLASS_TOP, GLASS_BOTTOM, (vy - GLASS.y) / GLASS.h), 0.5 - d2);
    }
  }
  return f;
}
const labelMasks = (() => {
  const all = zlib.inflateRawSync(Buffer.from(LABELS.data, "base64"));
  let at = 0;
  return LABELS.head.map(([name, bit, kind, x, y, w, h]) => { const a = all.subarray(at, at + w * h); at += w * h; return { name, bit, kind, x, y, w, h, a }; });
})();
// 標準のコントラスト（50）の色: 点灯、消えた表示シンボル、塗った四角から抜いた字（ガラスの地の色）
const LIT = [38, 46, 40], OFF = [160, 172, 145], BARE = [188, 208, 176];
let base;
const chromeCache = new Map();
function chromeFor(bits) {
  if (!chromeCache.has(bits)) {
    base ??= drawBase();
    const f = Float32Array.from(base);
    for (const l of labelMasks) {
      const color = l.kind === "cut" ? BARE : (bits >> l.bit) & 1 ? LIT : OFF;
      for (let yy = 0; yy < l.h; yy++) for (let xx = 0; xx < l.w; xx++) mix(f, ((l.y + yy) * VW + l.x + xx) * 3, color, l.a[yy * l.w + xx] / 255);
    }
    const b = Buffer.alloc(VW * VH * 3);
    for (let i = 0; i < b.length; i++) b[i] = Math.round(f[i]);
    chromeCache.set(bits, b);
  }
  return chromeCache.get(bits);
}

// ---- ドット（エミュレータの RealLcd: 横 82%、縦 86% の大きさ、消えたドットは 7% の濃さ）と残像（LcdMotion: 点く 10 ms、消える 20 ms）----
function spans(size, cells, fill) {
  const ov = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  const r = [], step = cells / size;
  for (let i = 0; i < size; i++) {
    const a = i * step, b = a + step, k = Math.min(cells - 1, Math.floor(a));
    r.push([k, ov(a, b, k, k + fill) / step, Math.min(k + 1, cells - 1), k + 1 < cells ? ov(a, b, k + 1, k + 1 + fill) / step : 0]);
  }
  return r;
}
const W = 144, H = 48;
const cols = spans(DW, W, 0.82), rows = spans(DH, H, 0.86);
const INK = LIT, UA = 0.07;
const level = new Float32Array(W * H);
let levelReady = false;
const RISE = 1 - Math.exp(-(1 / FPS) / 0.010), FALL = 1 - Math.exp(-(1 / FPS) / 0.020);
// duty: 1 コマの間にドットが点いていた割合（0〜1）。ちらつきで見せる灰色は、ここで灰色になる
function settle(duty) {
  for (let i = 0; i < W * H; i++) {
    const on = duty[i];
    if (!levelReady) { level[i] = on; continue; }
    const l = level[i];
    if (l === on) continue;
    let n = l + (on - l) * (on > l ? RISE : FALL);
    if (Math.abs(on - n) < 0.5 / 255) n = on;
    level[i] = n;
  }
  levelReady = true;
}
function render(bg) {
  const f = Buffer.from(bg);
  for (let y = 0; y < DH; y++) {
    const [r0, v0, r1, v1] = rows[y];
    const line = ((DY0 + y) * VW + DX0) * 3;
    for (let x = 0; x < DW; x++) {
      const [c0, u0, c1, u1] = cols[x];
      let a = 0;
      const add = (idx, w) => { if (w > 0) a += (UA + (1 - UA) * level[idx]) * w; };
      add(r0 * W + c0, u0 * v0); add(r0 * W + c1, u1 * v0); add(r1 * W + c0, u0 * v1); add(r1 * W + c1, u1 * v1);
      if (a <= 0) continue;
      if (a > 1) a = 1;
      const i = line + x * 3;
      f[i] = f[i] + (INK[0] - f[i]) * a; f[i + 1] = f[i + 1] + (INK[1] - f[i + 1]) * a; f[i + 2] = f[i + 2] + (INK[2] - f[i + 2]) * a;
    }
  }
  return f;
}

// ---- 撮る ----
(async () => {
  const tools = findTools(), ffmpeg = findFfmpeg();
  const { Program } = require(path.join(tools, "out", "emu", "program"));
  const { startMachine, loadProgram, basicCall } = require(path.join(tools, "out", "emu", "prepare"));
  const { machine, parseArguments } = require(path.join(tools, "out", "cli", "options"));
  const { BasicSession } = require(path.join(tools, "out", "emu", "basicSession"));
  const { readBasicVariables, findVariable, variableTop } = require(path.join(tools, "out", "emu", "basic"));
  const args = [];
  if (SETTINGS.rom !== undefined) args.push("--rom", String(SETTINGS.rom));
  if (SETTINGS.emulator !== undefined) args.push("--emulator", String(SETTINGS.emulator));
  const config = machine(parseArguments(args, new Set(["rom", "emulator"])));
  console.error(`ツール ${tools}\nROM ${config.rom}`);

  const source = fs.readFileSync(programFile, "utf8");
  const isBasic = /\.(bas|basic|g850)$/i.test(programFile);
  const client = await startMachine(config, s => console.error(s));
  const HZ = client.info.cpuHz;
  if (client.info.height !== H) throw new Error(`この形は液晶が 144×48 の機種（PC-G850 系）だけです（${client.info.family} は 144×${client.info.height}）。`);
  let program;
  if (isBasic) {
    await BasicSession.load(client, path.basename(programFile), source, s => console.error(s));
  } else {
    const host = { readText: f => { try { return fs.readFileSync(f, "utf8"); } catch { return undefined; } },
                   readBinary: f => { try { return fs.readFileSync(f); } catch { return undefined; } } };
    program = Program.build(programFile, source, { host, includeDirectories: [path.join(tools, "inc")] });
    if (program.errors.length) { for (const e of program.errors) console.error(e.message ?? e); process.exit(1); }
    await loadProgram(client, program, s => console.error(s));
  }
  await client.tap("CLS");
  const typed = await client.typeLines((SETTINGS.basic ?? (isBasic ? "RUN" : basicCall(program.entry()))) + "\n", HZ / 20);
  if (typed.skipped) console.error(`キーで入力できない文字を省きました: ${typed.skipped}`);
  await client.audio();                            // ここまでの音は捨てる

  const addr = n => {
    if (typeof n === "number") return n;
    if (!program) throw new Error(`ラベル ${n} は .asm のときだけ使えます`);
    return program.resolve(n);
  };
  const read = async (n, len) => [...await client.read(addr(n), len)];
  const m = {
    t: 0, text: "", addr, read,
    u8: async n => (await read(n, 1))[0],
    s8: async n => { const v = (await read(n, 1))[0]; return v >= 0x80 ? v - 0x100 : v; },
    u16: async n => { const v = await read(n, 2); return v[0] | (v[1] << 8); },
    s16: async n => { const v = await read(n, 2), u = v[0] | (v[1] << 8); return u >= 0x8000 ? u - 0x10000 : u; },
    basic: async name => {
      const { variables } = await readBasicVariables((a, l) => client.read(a, l), variableTop(client.info.family));
      return findVariable(variables, name)?.value;
    },
  };

  const tmpVideo = out.replace(/\.mp4$/i, "") + "_tmp.mp4", tmpAudio = out.replace(/\.mp4$/i, "") + "_tmp.pcm";
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const ff = spawn(ffmpeg, ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${VW}x${VH}`, "-r", String(FPS),
    "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "14", "-preset", "medium", "-tune", "animation", tmpVideo], { stdio: ["pipe", "inherit", "inherit"] });
  const audio = fs.openSync(tmpAudio, "w");

  const held = new Set();
  const want = async keys => {
    for (const k of [...held]) if (!keys.has(k)) { await client.key(k, false); held.delete(k); }
    for (const k of keys) if (!held.has(k)) { await client.key(k, true); held.add(k); }
  };
  const duty = new Float32Array(W * H);
  const every = Math.max(1, Math.round(FPS * SUB / SETTINGS.botHz));
  let cycles = 0, frames = 0, stopAt = Infinity, botKeys = [];
  for (let f = 0; f < SETTINGS.seconds * FPS && f < stopAt; f++) {
    duty.fill(0);
    let scr;
    for (let k = 0; k < SUB; k++) {
      m.t = f / FPS + k / (FPS * SUB);
      if ((f * SUB + k) % every === 0) botKeys = (await bot(m)) ?? [];
      const keys = new Set(botKeys);
      for (const [at, key, d] of SETTINGS.keys) if (m.t >= at && m.t < at + d) keys.add(key);
      await want(keys);
      // run は命令の切れ目で止まる（少し行き過ぎる）。進んだサイクルを数えて、次で差し引く
      const goal = Math.round((f * SUB + k + 1) * HZ / (FPS * SUB));
      cycles += (await client.run(Math.max(1, goal - cycles))).cycles;
      scr = await client.screen();
      const px = Buffer.from(scr.pixels, "base64");
      for (let i = 0; i < W * H; i++) duty[i] += (px[i >> 3] >> (7 - (i & 7))) & 1;
    }
    for (let i = 0; i < W * H; i++) duty[i] /= SUB;
    m.t = (f + 1) / FPS; m.text = scr.text ?? "";
    if (stopAt === Infinity && await until(m)) { stopAt = f + 1 + Math.round(SETTINGS.tail * FPS); console.error(`${m.t.toFixed(1)} 秒で until が true`); }
    settle(duty);
    const bits = scr.symbols.reduce((b, name) => SYMBOL_BITS.includes(name) ? b | (1 << SYMBOL_BITS.indexOf(name)) : b, 0);
    const frame = render(chromeFor(bits));
    if (!ff.stdin.write(frame)) await new Promise(r => ff.stdin.once("drain", r));
    fs.writeSync(audio, await client.audio());
    frames++;
    if (frames % (FPS * 10) === 0) console.error(`${frames / FPS} 秒`);
  }
  await want(new Set());
  ff.stdin.end();
  await new Promise(r => ff.on("close", r));
  fs.closeSync(audio);
  client.dispose();

  // ---- 音の大きさをそろえ、フェードを付けて書き出す ----
  // 核の音は ±6000 の 2 つの値で、鳴っていない間も片方に留まる（直流）。20 Hz より下を削ってから測る
  const total = frames / FPS;
  const pcm = ["-f", "s16le", "-ar", "48000", "-ac", "1"];
  let gain = 0;
  if (SETTINGS.loudness !== null) {
    const r = spawnSync(ffmpeg, ["-hide_banner", ...pcm, "-i", tmpAudio, "-af", "highpass=f=20,lowpass=f=7000,loudnorm=print_format=json", "-f", "null", "-"], { encoding: "utf8" });
    const i = Number((/"input_i"\s*:\s*"([-\d.]+)"/.exec(r.stderr) ?? [])[1]);
    if (Number.isFinite(i) && i > -70) gain = SETTINGS.loudness - i;
  }
  const write = (from, to, file) => {
    const len = to - from, vf = [], af = ["highpass=f=20", "lowpass=f=7000", `volume=${gain.toFixed(2)}dB`, "alimiter=limit=0.89:level=false"];
    if (from > 0) { vf.push("fade=in:st=0:d=0.5"); af.push("afade=in:st=0:d=0.5"); }
    if (SETTINGS.fade > 0) { vf.push(`fade=out:st=${(len - SETTINGS.fade).toFixed(3)}:d=${SETTINGS.fade}`); af.push(`afade=out:st=${(len - SETTINGS.fade).toFixed(3)}:d=${SETTINGS.fade}`); }
    const r = spawnSync(ffmpeg, ["-y", "-loglevel", "error", "-ss", String(from), "-t", String(len), "-i", tmpVideo,
      "-ss", String(from), "-t", String(len), ...pcm, "-i", tmpAudio,
      ...(vf.length ? ["-vf", vf.join(",")] : []), "-af", af.join(","),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "medium", "-tune", "animation",
      "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", file], { stdio: "inherit" });
    if (r.status !== 0) throw new Error(`ffmpeg が失敗しました: ${file}`);
    console.error(`${file}（${from.toFixed(1)}〜${to.toFixed(1)} 秒）`);
  };
  write(0, total, out);
  const cuts = [0, ...SETTINGS.split.filter(s => s > 0 && s < total), total];
  if (cuts.length > 2) for (let n = 0; n + 1 < cuts.length; n++) write(cuts[n], cuts[n + 1], out.replace(/\.mp4$/i, `_${n + 1}.mp4`));
  fs.unlinkSync(tmpVideo); fs.unlinkSync(tmpAudio);
  console.error(`${frames} コマ（${total.toFixed(1)} 秒）、音 ${gain >= 0 ? "+" : ""}${gain.toFixed(1)} dB`);
})().catch(e => { console.error(e.message ?? e); process.exit(1); });
