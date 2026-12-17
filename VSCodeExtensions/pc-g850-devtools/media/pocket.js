// Ported from Emulator/src/desktop/PocketSurface.cs, Emulator/src/ui/PocketLayout.cs, LcdGlass.cs and GraphicLogo.cs (2026-12-03), by their author, for this extension.
// @ts-check
// The machine as the PC-G850 emulator draws it: the case, the keys, the glass and its symbols, in the
// emulator's virtual units (400 high, the width by the family). The places, colours and lettering are
// the emulator's, measured on photos of each model (PocketLayout.cs); canvas stands in for GDI+.
// エミュレータと同じ本体の絵（ケース・キー・ガラス・表示シンボル）。座標は高さ 400 の仮想の座標で、位置・色・印字は
// エミュレータのもの（各機種の写真で測った値）。描き方は GDI+ を canvas に置き換えた。
(function (root) {
  "use strict";

  // ---- Appearances (HardwareSettings.cs) ----
  const APPEARANCES = {
    G850: ["PC-G850", "PC-G850S", "PC-G850V", "PC-G850VS"],
    E200: ["PC-E200", "PC-E220", "PC-G801", "PC-G802", "PC-G811"],
    G813: ["PC-G803", "PC-G805", "PC-G813", "PC-G820", "PC-G830"],
    G815: ["PC-G815"]
  };
  /** @param {string} appearance */
  function familyOf(appearance) {
    for (const f of ["E200", "G813", "G815"]) if (APPEARANCES[/** @type {"E200"} */ (f)].includes(appearance)) return f;
    return "G850";
  }

  // ---- Colours ----
  /** @typedef {[number, number, number, number?]} Color */
  /** @param {Color} c */
  const css = c => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})`;
  /** @returns {Color} */
  const argb = (/** @type {number} */ a, /** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) => [r, g, b, a];
  /** PocketSurface.Mix: truncated, keeps a's alpha. @param {Color} a @param {Color} b @param {number} t @returns {Color} */
  const mix = (a, b, t) => [Math.trunc(a[0] + (b[0] - a[0]) * t), Math.trunc(a[1] + (b[1] - a[1]) * t), Math.trunc(a[2] + (b[2] - a[2]) * t), a[3]];
  /** @type {Color} */ const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
  /** @type {Color} */ const PRINT = [236, 236, 232], GOLD = [236, 198, 112], TAN = [214, 186, 150];
  /** @type {Color} */ const INK = [38, 46, 40], GHOST = [160, 172, 145], GLASS = [188, 208, 176];

  // ---- Faces (the emulator's, with the same stand-ins) ----
  const LATIN = "Arial, Helvetica, sans-serif";
  const KANA = "\"Yu Gothic UI\", \"Yu Gothic\", Meiryo, \"MS Gothic\", \"Hiragino Sans\", \"Noto Sans CJK JP\", sans-serif";
  const NARROW = "\"Arial Narrow\", \"Liberation Sans Narrow\", Arial, sans-serif";
  const HEAVY = "\"Arial Black\", Arial, sans-serif";
  const GOTHIC = "\"Century Gothic\", \"URW Gothic\", Arial, sans-serif";

  // ---- The layout (PocketLayout.cs) ----
  /** @typedef {{ x: number, y: number, w: number, h: number }} Rect */
  /** @typedef {{ id: string, label: string, x: number, y: number, w: number, h: number, shift: string, style: number, lower: string }} Key */
  const GEOMETRY = {
    G850: { k: 0.77, ox: 84, oy: 40, width: 800, body: [87, 43, 1031, 514], panel: [102, 86, 625, 232], lcd: [155, 139, 527, 155], dots: [210.3, 148, 407, 137] },
    E200: { k: 0.651, ox: 23.4, oy: 17.4, width: 862, body: [26, 22, 1322, 608], panel: [91, 155, 749, 187], lcd: [154, 179, 617, 149], dots: [173, 197, 588, 110] },
    G813: { k: 0.489, ox: -6.1, oy: 411.9, width: 820, body: [0, 418, 1665, 810], panel: [8, 480, 1037, 378], lcd: [165, 628, 770, 190], dots: [175, 652, 758, 140] },
    G815: { k: 0.537, ox: 102.4, oy: 472.4, width: 856, body: [108, 478, 1582, 737], panel: [125, 528, 960, 352], lcd: [272, 660, 710, 178], dots: [281, 680, 693, 132] }
  };

  /**
   * Everything that places the picture of one appearance.
   * @param {string} appearance PC-G850V and the others of HardwareSettings
   */
  function layout(appearance) {
    if (!familyOf(appearance) || ![...APPEARANCES.G850, ...APPEARANCES.E200, ...APPEARANCES.G813, ...APPEARANCES.G815].includes(appearance)) appearance = "PC-G850V";
    const family = familyOf(appearance), geo = GEOMETRY[/** @type {"G850"} */ (family)];
    const K = geo.k;
    const X = (/** @type {number} */ px) => (px - geo.ox) * K, Y = (/** @type {number} */ py) => (py - geo.oy) * K, L = (/** @type {number} */ p) => p * K;
    /** @returns {Rect} */
    const P = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => ({ x: X(x), y: Y(y), w: w * K, h: h * K });
    const R = (/** @type {number[]} */ a) => P(a[0], a[1], a[2], a[3]);
    const lay = {
      appearance, family, X, Y, L, P,
      width: geo.width, height: 400,
      body: R(geo.body), panel: R(geo.panel), lcd: R(geo.lcd), dots: R(geo.dots),
      charLcd: family !== "G850",
      rows: family === "G850" ? 48 : 32,
      /** Cells with no dot between the characters (E200 series and the G813's case; not the G815). */
      gaps: family === "E200" || family === "G813",
      /** @type {Key[]} */ keys: [],
      legends: legendsOf(family),
      cap: family === "E200" ? L(7.75) : family === "G813" || family === "G815" ? L(10) : R(geo.lcd).h * 0.05
    };
    lay.keys = buildKeys(lay);
    return lay;
  }
  /** @typedef {ReturnType<typeof layout>} Layout */

  /** @param {{ X: (n: number) => number, Y: (n: number) => number, L: (n: number) => number, family: string, appearance: string }} lay @returns {Key[]} */
  function buildKeys(lay) {
    /** @type {Key[]} */
    const keys = [];
    const { X, Y, L } = lay;
    const add = (/** @type {string} */ id, /** @type {string} */ label, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, gold = "", style = 0, white = "") =>
      keys.push({ id, label, x: X(x), y: Y(y), w: L(w), h: L(h), shift: gold, style, lower: white });
    const model = lay.appearance;
    const ids = [["2ndF", "SIN", "COS", "TAN", "FSE", "CLS"], ["NPR", "DEG", "LN", "LOG", "1/x", "MDF"], ["PI", "SQRT", "x²", "^", "(", ")"]];
    const numeric = [["7", "8", "9", "/", "R-CM"], ["4", "5", "6", "*", "M+"], ["1", "2", "3", "-", ""], ["0", ".", "=", "+", ""]];
    const commands = ["INPUT", "PRINT", "CONT", "RUN", "LIST", "SAVE", "LOAD"];
    if (lay.family === "G850") {
      const sx = [751, 804, 856, 908, 961, 1014], sy = [120, 171, 219, 266], sw = 37, sh = 24;
      add("BASIC", "BASIC", sx[0], sy[0], sw, sh, "ASMBL", 1);
      add("TEXT", "TEXT", sx[1], sy[0], sw, sh, "C", 3);
      add("CONST", "CONST", sx[2], sy[0], sw, sh);
      add("ANS", "ANS", sx[3], sy[0], sw, sh, "コントラスト");
      add("OFF", "OFF", sx[4], sy[0], sw, sh);
      add("ON/BRK", "ON", sx[5], sy[0], sw, sh, "", 0, "BREAK");
      const labels = [["2ndF", "sin", "cos", "tan", "F↔E", "CLS"], ["nPr", "→DEG", "ln", "log", "1/x", "MDF"], ["π", "√‾", "x²", "yˣ∧", "(", ")"]];
      const seconds = [["", "sin⁻¹", "cos⁻¹", "tan⁻¹", "DIGIT", "CA"], ["nCr", "→D.MS", "eˣ", "10ˣ", "n!", "STAT"], ["RND", "³√‾", "x³", "→rθ", "→xy", "BASE-n"]];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const id = ids[r][c];
        add(id, labels[r][c], sx[c], sy[r + 1], sw, sh, seconds[r][c], id === "2ndF" ? 2 : id === "CLS" ? 5 : 0);
      }
      const nx = [751, 815, 878, 942, 1006], ny = [316, 370, 424, 478], nw = 48, nh = 29;
      const nlabels = [["7", "8", "9", "/", "R·CM"], ["4", "5", "6", "＊", "M+"], ["1", "2", "3", "−", ""], ["0", "•", "=", "+", ""]];
      const nseconds = [["°", "′", "″", "", ""], ["", "", "", "", "M−"], ["", "", "", "(−)", ""], ["", "DRG", "Exp", "", ""]];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
        if (numeric[r][c] === "") continue;
        add(numeric[r][c], nlabels[r][c], nx[c], ny[r], nw, nh, nseconds[r][c], c === 4 ? 0 : 6);
      }
      add("ENTER", "↵", nx[4], ny[2], nw, ny[3] - ny[2] + nh, "P↔NP", 4);
      add("TAB", "TAB", 115, 340, 35, 26);
      const shift1 = ["!", "\"", "#", "$", "%", "&", "'", "<", ">", "@"];
      for (let i = 0; i < 10; i++) add("QWERTYUIOP"[i], "QWERTYUIOP"[i], 171 + i * 51.6, 340, 36, 26, shift1[i]);
      add("BS", "BS", 689, 340, 37, 26);
      add("CAPS", "CAPS", 116, 387, 43, 27, "", 0, "小文字");
      const shift2 = ["[", "]", "{", "}", "¥", "¦", "~", "⌂", "="];
      for (let i = 0; i < 9; i++) add("ASDFGHJKL"[i], "ASDFGHJKL"[i], 184 + i * 51.9, 387, 36, 27, shift2[i]);
      add(";", ";", 651, 387, 35, 27, ":");
      add("ENTER", "↵", 676, 389, 54, 75, "P↔NP", 4);
      add("SHIFT", "SHIFT", 116, 436, 76, 27, "", 2);
      for (let i = 0; i < 7; i++) add("ZXCVBNM"[i], "ZXCVBNM"[i], 209 + i * 52, 436, 35, 27, commands[i]);
      add(",", ",", 573, 436, 35, 27, "?");
      add("UP", "▲", 625, 436, 37, 27, "", 9);
      add("RESET", "", 161, 493, 12, 12, "", 7);
      add("KANA", "カナ", 195, 484, 49, 26, "", 0, "−");
      add("SPACE", "", 260, 484, 244, 26, "", 8);
      add("INS", "INS", 521, 484, 31, 26, "", 0, "DEL");
      add("LEFT", "◀", 571, 484, 36, 26, "", 9); add("DOWN", "▼", 622, 484, 38, 26, "", 9); add("RIGHT", "▶", 675, 484, 37, 26, "", 9);
    } else if (lay.family === "E200") {
      const g802 = model === "PC-G802" || model === "PC-G811", g801 = model === "PC-G801", e200 = model === "PC-E200", e220 = !e200 && !g802 && !g801, named = !e220;
      const sx = [890, 956.1, 1022.2, 1088.3, 1154.4, 1220.5], sy = [148, 204, 260], sw = 40, sh = 27;
      const labels = named
        ? [["2ndF", "sin", "cos", "tan", "F↔E", "CLS"], ["nPr", "→DEG", "ln", "log", "1/x", "MDF"], ["π", "√‾", "x²", "yˣ∧", "(", ")"]]
        : [["2ndF", "sin", "cos", "tan", "FSE", "C·CE"], ["hyp", "→DEG", "ln", "log", "1/x", "MDF"], ["n!", "yˣ", "√‾", "x²", "(", ")"]];
      const seconds = named
        ? [["", "sin⁻¹", "cos⁻¹", "tan⁻¹", "DIGIT", "CA"], ["nCr", "→D.MS", "eˣ", "10ˣ", "n!", "STAT"], ["RND", "³√‾", "x³", "→rθ", "→xy", g802 ? "BASE-n" : ""]]
        : [["", "sin⁻¹", "cos⁻¹", "tan⁻¹", "DIGIT", "CA"], ["archyp", "→D.MS", "eˣ", "10ˣ", "→rθ", "STAT"], ["π", "ˣ√y", "³√‾", "Δ%", "→xy", "ASMBL"]];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const id = ids[r][c];
        const style = id === "2ndF" ? 2 : id === "CLS" ? 5 : e200 ? 13 : id === "MDF" || id === ")" ? 14 : 10;
        add(id, labels[r][c], sx[c], sy[r], sw, sh, seconds[r][c], style);
      }
      const nx = [889.5, 970.7, 1051.9, 1133.1, 1214.3], ny = [333, 401, 469, 537], nw = 56, nh = 35;
      const nlabels = named
        ? [["7", "8", "9", "/", "R·CM"], ["4", "5", "6", "＊", "M+"], ["1", "2", "3", "−", ""], ["0", "•", g802 ? "=" : "Exp", "+", ""]]
        : [["7", "8", "9", "÷/", "RM"], ["4", "5", "6", "×＊", "M+"], ["1", "2", "3", "−", ""], ["0", "•", "+/−", "+", ""]];
      const nseconds = named
        ? [["", "", "", "", ""], ["", "", "", "", "M−"], ["", "", "", "(−)", ""], ["", "DRG", g802 ? "Exp" : "", "", ""]]
        : [["", "", "", "", "x→M"], ["", "", "", "", "M−"], ["", "", "", "(−)", ""], ["", "DRG", "Exp", "", ""]];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
        if (numeric[r][c] === "") continue;
        add(numeric[r][c], nlabels[r][c], nx[c], ny[r], nw, nh, nseconds[r][c], (e200 || g801) && c === 4 ? 12 : 6);
      }
      add("ENTER", named ? "↵" : "(=)", nx[4], ny[2], nw, ny[3] - ny[2] + nh, "P↔NP", 4);
      add("ON/BRK", "ON", 100, 380, 38, 33, "", 10, "BREAK");
      add("OFF", "OFF", 100, 440, 38, 33, "", 10);
      add("RESET", "", 158.5, 449.5, 14, 14, "", 7);
      const shift1 = ["!", "\"", "#", "$", "%", "&", "⎕", "<", ">", "@"];
      for (let i = 0; i < 10; i++) add("QWERTYUIOP"[i], "QWERTYUIOP"[i], 180 + i * 62.8, 380, 41, 33, shift1[i], 13);
      add("BS", "BS", 806, 380, 43, 33, "", 10);
      const shift2 = ["[", "]", "{", "}", named ? "¥" : "\\", "¦", "~", "⌂", "="];
      for (let i = 0; i < 9; i++) add("ASDFGHJKL"[i], "ASDFGHJKL"[i], 193 + i * 62.8, 440, 41, 33, shift2[i], 13);
      add("INS", "INS", 792, 440, 57, 33, named ? "DEL" : "", 10);
      add("BASIC", named ? "BASIC" : "CAL", 96, 500, 45, 34, e220 ? "TEXT" : g802 ? "ASMBL" : "", 11);
      add("TEXT", named ? "TEXT" : "BASIC", 160, 500, 45, 34, e220 ? "ENG" : "CASL", 11);
      for (let i = 0; i < 7; i++) add("ZXCVBNM"[i], "ZXCVBNM"[i], 224 + i * 62.8, 500, 41, 34, commands[i], 13);
      add(",", ",", 224 + 7 * 62.8, 500, 41, 34, "?", 10);
      add(";", ";", 224 + 8 * 62.8, 500, 41, 34, ":", 10);
      add("CONST", named ? "CONST" : "DEL", 792, 500, 57, 34, "", 10);
      add("SHIFT", "SHIFT", 95, 560, 78, 33, "", 2);
      add("CAPS", "CAPS", 190, 560, 43, 33, "", 10, named ? "小文字" : "");
      add("KANA", named ? "カナ" : "ANS", 252, 560, 43, 33, named ? "−" : "", 10);
      add("TAB", "TAB", 323, 560, 63, 33, "", 10);
      add("SPACE", "SPACE", 415, 560, 103, 33, "", 8);
      add("DOWN", "↓", 539, 560, 41, 33, e220 ? "STO" : "", 10);
      add("UP", "↑", 601, 560, 41, 33, e220 ? "RCL" : "", 10);
      add("LEFT", "◀", 665, 560, 41, 33, "", 9); add("RIGHT", "▶", 729, 560, 41, 33, "", 9);
      add("ANS", named ? "ANS" : "CONST", 792, 560, 57, 33, "", 10);
    } else if (lay.family === "G813") {
      const sx = [1095, 1176.4, 1257.8, 1339.2, 1420.6, 1502], sy = [610, 681, 752], sw = 60, sh = 36;
      const labels = [["2ndF", "sin", "cos", "tan", "F↔E", "CLS"], ["nPr", "→DEG", "ln", "log", "1/x", "MDF"], ["π", "√‾", "x²", "yˣ∧", "(", ")"]];
      const seconds = [["", "sin⁻¹", "cos⁻¹", "tan⁻¹", "DIGIT", "CA"], ["nCr", "→D.MS", "eˣ", "10ˣ", "n!", "STAT"], ["RND", "³√‾", "x³", "→rθ", "→xy", "BASE-n"]];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const id = ids[r][c];
        add(id, labels[r][c], sx[c], sy[r], sw, sh, seconds[r][c], id === "2ndF" ? 2 : id === "CLS" ? 5 : 10);
      }
      const nx = [1105, 1204, 1303, 1402, 1501], ny = [845, 932, 1019, 1106], nw = 72, nh = 45;
      const nlabels = [["7", "8", "9", "/", "R·CM"], ["4", "5", "6", "＊", "M+"], ["1", "2", "3", "−", ""], ["0", "•", "=", "+", ""]];
      const nseconds = [["", "", "", "", ""], ["", "", "", "", "M−"], ["", "", "", "(−)", ""], ["", "DRG", "Exp", "", ""]];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
        if (numeric[r][c] === "") continue;
        add(numeric[r][c], nlabels[r][c], nx[c], ny[r], nw, nh, nseconds[r][c], 6);
      }
      add("ENTER", "↵", nx[4], ny[2], nw, ny[3] - ny[2] + nh, "P↔NP", 4);
      add("ON/BRK", "ON", 82, 898, 60, 44, "", 10, "BREAK");
      add("OFF", "OFF", 82, 972, 60, 44, "", 10);
      add("RESET", "", 166, 983, 18, 18, "", 7);
      const shift1 = ["!", "\"", "#", "$", "%", "&", "⎕", "<", ">", "@"];
      for (let i = 0; i < 10; i++) add("QWERTYUIOP"[i], "QWERTYUIOP"[i], 182 + i * 81.5, 898, 63, 44, shift1[i], 13);
      add("BS", "BS", 995, 896, 58, 44, "", 10);
      const shift2 = ["[", "]", "{", "}", "¥", "¦", "~", "⌂", "="];
      for (let i = 0; i < 9; i++) add("ASDFGHJKL"[i], "ASDFGHJKL"[i], 200 + i * 81.5, 972, 63, 44, shift2[i], 13);
      add("INS", "INS", 975, 970, 78, 44, "", 10, "DEL");
      add("BASIC", "BASIC", 75, 1046, 63, 45, model === "PC-G820" ? "" : "ASMBL", 11);
      add("TEXT", "TEXT", 157, 1046, 61, 45, model === "PC-G803" || model === "PC-G805" || model === "PC-G820" ? "CASL" : "C", 11);
      for (let i = 0; i < 7; i++) add("ZXCVBNM"[i], "ZXCVBNM"[i], 245 + i * 81.5, 1046, 63, 45, commands[i], 13);
      add(",", ",", 245 + 7 * 81.5, 1046, 61, 45, "?", 10);
      add(";", ";", 245 + 8 * 81.5, 1046, 61, 45, ":", 10);
      add("CONST", "CONST", 975, 1044, 78, 45, "", 10);
      add("SHIFT", "SHIFT", 75, 1121, 100, 47, "", 2);
      add("CAPS", "CAPS", 200, 1121, 52, 47, "", 10, "小文字");
      add("KANA", "カナ", 282, 1121, 56, 47, "−", 10);
      add("TAB", "TAB", 372, 1121, 85, 47, "", 10);
      add("SPACE", "SPACE", 495, 1121, 125, 47, "", 8);
      add("DOWN", "↓", 653, 1121, 59, 47, "", 10);
      add("UP", "↑", 735, 1121, 60, 47, "", 10);
      add("LEFT", "◀", 815, 1121, 60, 47, "", 9); add("RIGHT", "▶", 897, 1121, 58, 47, "", 9);
      add("ANS", "ANS", 975, 1121, 78, 47, "", 10);
    } else {
      const sx = [1118, 1192.4, 1266.8, 1341.2, 1415.6, 1490], sy = [640, 706, 772], sw = 50, sh = 32;
      const labels = [["2ndF", "sin", "cos", "tan", "F↔E", "CLS"], ["nPr", "→DEG", "ln", "log", "1/x", "MDF"], ["π", "√‾", "x²", "yˣ∧", "(", ")"]];
      const seconds = [["", "sin⁻¹", "cos⁻¹", "tan⁻¹", "DIGIT", "CA"], ["nCr", "→D.MS", "eˣ", "10ˣ", "n!", "STAT"], ["RND", "³√‾", "x³", "→rθ", "→xy", "BASE-n"]];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
        const id = ids[r][c];
        add(id, labels[r][c], sx[c], sy[r], sw, sh, seconds[r][c], id === "2ndF" ? 2 : id === "CLS" ? 5 : 10);
      }
      const nx = [1125, 1219, 1313, 1407, 1501], ny = [852, 933, 1014, 1095], nw = 65, nh = 45;
      const nlabels = [["7", "8", "9", "/", "R·CM"], ["4", "5", "6", "＊", "M+"], ["1", "2", "3", "−", ""], ["0", "•", "=", "+", ""]];
      const nseconds = [["", "", "", "", ""], ["", "", "", "", "M−"], ["", "", "", "(−)", ""], ["", "DRG", "Exp", "", ""]];
      for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
        if (numeric[r][c] === "") continue;
        add(numeric[r][c], nlabels[r][c], nx[c], ny[r], nw, nh, nseconds[r][c], 6);
      }
      add("ENTER", "↵", nx[4], ny[2], nw, ny[3] - ny[2] + nh, "P↔NP", 4);
      add("ON/BRK", "ON", 190, 905, 52, 40, "", 10, "BREAK");
      add("OFF", "OFF", 190, 975, 52, 42, "", 10);
      add("RESET", "", 263, 988, 18, 18, "", 7);
      const shift1 = ["!", "\"", "#", "$", "%", "&", "⎕", "<", ">", "@"];
      for (let i = 0; i < 10; i++) add("QWERTYUIOP"[i], "QWERTYUIOP"[i], 287 + i * 74.2, 905, 46, 40, shift1[i], 13);
      add("BS", "BS", 1028, 905, 52, 40, "", 10);
      const shift2 = ["[", "]", "{", "}", "¥", "¦", "~", "⌂", "="];
      for (let i = 0; i < 9; i++) add("ASDFGHJKL"[i], "ASDFGHJKL"[i], 302 + i * 75, 977, 46, 40, shift2[i], 13);
      add("INS", "INS", 1010, 977, 70, 40, "DEL", 10);
      add("BASIC", "BASIC", 180, 1045, 52, 43, "ASMBL", 11);
      add("TEXT", "TEXT", 255, 1045, 57, 43, "C", 11);
      for (let i = 0; i < 7; i++) add("ZXCVBNM"[i], "ZXCVBNM"[i], 340 + i * 75, 1045, 47, 43, commands[i], 13);
      add(",", ",", 340 + 7 * 75, 1045, 47, 43, "?", 10);
      add(";", ";", 340 + 8 * 75, 1045, 47, 43, ":", 10);
      add("CONST", "CONST", 1007, 1045, 73, 43, "", 10);
      add("SHIFT", "SHIFT", 180, 1112, 80, 43, "", 2);
      add("CAPS", "CAPS", 295, 1112, 50, 43, "", 10, "小文字");
      add("KANA", "カナ", 368, 1112, 54, 43, "−", 10);
      add("TAB", "TAB", 450, 1112, 82, 43, "", 10);
      add("SPACE", "SPACE", 565, 1112, 117, 43, "", 8);
      add("DOWN", "▼", 712, 1112, 50, 43, "", 9);
      add("UP", "▲", 790, 1112, 50, 43, "", 9);
      add("LEFT", "◀", 862, 1112, 56, 43, "", 9); add("RIGHT", "▶", 935, 1112, 55, 43, "", 9);
      add("ANS", "ANS", 1008, 1112, 72, 43, "", 10);
    }
    return keys;
  }

  // ---- The symbols on the glass (LcdGlass.cs): the name drawn, g850dbg's name, ink left and right, the row's middle, boxed ----
  /** @typedef {{ text: string, name: string, left: number, right: number, middle: number, boxed: boolean }} Legend */
  const SERVER_NAME = /** @type {Record<string, string>} */ ({ "カナ": "KANA", "小": "SML" });
  /** @type {Array<[string, number, number, number, boolean]>} */
  const G850_MEASURED = [
    ["RUN", 1338, 1385, 541, false], ["PRO", 1388, 1445, 541, false], ["TEXT", 1340, 1408, 577, false], ["CASL", 1342, 1408, 612, false],
    ["STAT", 1342, 1405, 647, false], ["2ndF", 1343, 1412, 683, false], ["M", 1426, 1446, 683, true], ["CAPS", 1345, 1418, 717, false],
    ["カナ", 1345, 1405, 752, false], ["小", 1410, 1440, 752, false], ["DE", 1345, 1378, 788, false], ["G", 1380, 1402, 788, false],
    ["RAD", 1404, 1455, 788, false], ["CONST", 1348, 1420, 823, false], ["PRINT", 1348, 1430, 858, false],
    ["BUSY", 188, 258, 852, false], ["BATT", 192, 268, 885, true]
  ];
  /** @type {Array<[string, number, number, boolean, boolean]>} */
  const G815_MEASURED = [
    ["BUSY", 290, 332, true, false], ["CAPS", 372, 412, true, false], ["カナ", 442, 460, true, false], ["小", 505, 515, true, false],
    ["2ndF", 599, 633, true, false], ["DE", 655, 673, true, false], ["G", 673, 683, true, false], ["RAD", 683, 715, true, false],
    ["CONST", 734, 785, true, false], ["M", 829, 839, true, true], ["E", 908, 916, true, false], ["BATT", 937, 963, true, true],
    ["RUN", 360, 390, false, false], ["PRO", 412, 443, false, false], ["CASL", 458, 497, false, false], ["TEXT", 530, 570, false, false],
    ["STAT", 788, 825, false, false], ["PRINT", 856, 900, false, false]
  ];
  /** @type {Array<[string, number, number, boolean, boolean]>} */
  const G813_MEASURED = [
    ["BUSY", 185, 228, true, false], ["CAPS", 275, 320, true, false], ["カナ", 352, 372, true, false], ["小", 422, 432, true, false],
    ["2ndF", 525, 563, true, false], ["DE", 587, 605, true, false], ["G", 605, 615, true, false], ["RAD", 615, 652, true, false],
    ["CONST", 673, 728, true, false], ["M", 780, 790, true, true], ["E", 863, 871, true, false], ["BATT", 897, 926, true, true],
    ["RUN", 244, 278, false, false], ["PRO", 305, 340, false, false], ["CASL", 372, 415, false, false], ["TEXT", 451, 493, false, false],
    ["STAT", 733, 772, false, false], ["PRINT", 822, 868, false, false]
  ];
  /** @param {string} family @returns {Legend[]} */
  function legendsOf(family) {
    const legend = (/** @type {string} */ text, /** @type {number} */ left, /** @type {number} */ right, /** @type {number} */ middle, /** @type {boolean} */ boxed) =>
      ({ text, name: SERVER_NAME[text] ?? text, left, right, middle, boxed });
    if (family === "G815") {
      const X = (/** @type {number} */ px) => (px - 102.4) * 0.537, Y = (/** @type {number} */ py) => (py - 472.4) * 0.537;
      return G815_MEASURED.map(([t, l, r, above, b]) => legend(t, X(l), X(r), Y(above ? 670 : 822), b));
    }
    if (family === "G813") {
      const X = (/** @type {number} */ px) => (px + 6.1) * 0.489, Y = (/** @type {number} */ py) => (py - 411.9) * 0.489;
      return G813_MEASURED.map(([t, l, r, above, b]) => legend(t, X(l), X(r), Y(above ? 642 : 805), b));
    }
    if (family === "E200") {
      // The G813's places in character cells, laid on the PC-E220 photo's cells.
      const X = (/** @type {number} */ px) => (px - 23.4) * 0.651, Y = (/** @type {number} */ py) => (py - 17.4) * 0.651;
      return G813_MEASURED.map(([t, l, r, above, b]) => {
        const cell = (l - 175) / 31.6, cells = (r - l) / 31.6, left = 173 + cell * 24.5;
        return legend(t, X(left), X(left + cells * 24.5), Y(above ? 189 : 317), b);
      });
    }
    const g = { x: (155 - 84) * 0.77, y: (139 - 40) * 0.77, w: 527 * 0.77, h: 155 * 0.77 };
    const X = (/** @type {number} */ px) => g.x + (px - 155) / 1335 * g.w;
    return G850_MEASURED.map(([t, l, r, m, b]) => legend(t, X(l), X(r), g.y + (m - 495) / 410 * g.h, b));
  }

  // ---- The GRAPHIC logo (GraphicLogo.cs) ----
  const LOGO = { left: 10, top: 87.5, right: 269, bottom: 117 };
  const LR = 1.2;
  /** @type {number[][][]} */
  const LOGO_OUTLINES = [
    [[10, 88, 6], [45, 88, LR], [45, 95, 0], [18.8, 95, 1], [18.8, 110, 1], [36, 110, 1], [36, 106.3, 0.5], [27.4, 106.3, 0], [27.4, 99, 0], [45, 99, 0], [45, 117, LR], [10, 117, 6]],
    [[47.5, 88, LR], [84.6, 88, LR], [84.6, 104.9, LR], [83, 106.4, 0], [90.3, 117, LR], [80.5, 117, LR], [76.5, 106.4, 0], [56.5, 106.4, 0], [56.5, 117, LR], [47.5, 117, LR], [47.5, 99, 0], [77, 99, 1], [77, 95, 1], [47.5, 95, 0]],
    [[92, 117, LR], [93.9, 88, 2.5], [106.4, 88, LR], [129.3, 117, LR], [119.3, 117, 0], [112.7, 110.4, 0.5], [101.1, 110.4, 0.5], [101.1, 117, 0]],
    [[133.5, 88, LR], [170, 88, LR], [170, 106, LR], [141.8, 106, 0], [141.8, 117, LR], [133.5, 117, LR], [133.5, 99, 0], [162, 99, 1], [162, 95, 1], [133.5, 95, 0]],
    [[174.4, 88, LR], [183.8, 88, LR], [183.8, 99, 0], [206, 99, 0], [206, 88, LR], [216, 88, LR], [216, 117, LR], [206, 117, LR], [206, 106, 0], [183.8, 106, 0], [183.8, 117, LR], [174.4, 117, LR]],
    [[219, 88, LR], [229, 88, LR], [229, 117, LR], [219, 117, LR]],
    [[232, 87.5, 6], [269, 87.5, LR], [269, 94, LR], [242.5, 94, 1.5], [242.5, 109, 1.5], [269, 109, LR], [269, 116, LR], [232, 116, 6]],
    [[101.1, 105, 0.5], [101.1, 97.6, 0.5], [108.5, 105, 0.5]]
  ];
  /** Corners rounded by a quadratic curve, as GraphicLogo.Rounded. @param {number[][]} pts */
  function roundedPolygon(pts) {
    /** @type {number[][]} */
    const list = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y, r] = pts[i];
      if (r <= 0) { list.push([x, y]); continue; }
      const prev = pts[(i + pts.length - 1) % pts.length], next = pts[(i + 1) % pts.length];
      const ax = prev[0] - x, ay = prev[1] - y, bx = next[0] - x, by = next[1] - y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), rr = Math.min(r, Math.min(la, lb) / 2);
      const p0 = [x + ax / la * rr, y + ay / la * rr], p1 = [x + bx / lb * rr, y + by / lb * rr];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, u = 1 - t;
        list.push([u * u * p0[0] + 2 * u * t * x + t * t * p1[0], u * u * p0[1] + 2 * u * t * y + t * t * p1[1]]);
      }
    }
    return list;
  }
  const LOGO_POLYGONS = LOGO_OUTLINES.map(roundedPolygon);
  /** @param {CanvasRenderingContext2D} g @param {(x: number, y: number) => number[]} map @param {Color} color */
  function fillLogo(g, map, color) {
    g.beginPath();
    for (const poly of LOGO_POLYGONS) poly.forEach((p, i) => { const [x, y] = map(p[0], p[1]); if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }), g.closePath();
    g.fillStyle = css(color); g.fill("evenodd");
  }

  // ---- Drawing helpers (GDI+ to canvas) ----
  /** GDI+ Round: arcs of the radius at every corner. @param {CanvasRenderingContext2D} g @param {Rect} r @param {number} radius */
  function roundPath(g, r, radius) { cornersPath(g, r, radius, radius, radius, radius); }
  /** PocketSurface.Corners: each corner its own radius (0 is square). @param {CanvasRenderingContext2D} g @param {Rect} r */
  function cornersPath(g, r, /** @type {number} */ tl, /** @type {number} */ tr, /** @type {number} */ br, /** @type {number} */ bl) {
    const right = r.x + r.w, bottom = r.y + r.h, D = Math.PI / 180;
    g.beginPath();
    if (tl > 0) g.arc(r.x + tl, r.y + tl, tl, 180 * D, 270 * D); else g.moveTo(r.x, r.y);
    if (tr > 0) g.arc(right - tr, r.y + tr, tr, 270 * D, 360 * D); else g.lineTo(right, r.y);
    if (br > 0) g.arc(right - br, bottom - br, br, 0, 90 * D); else g.lineTo(right, bottom);
    if (bl > 0) g.arc(r.x + bl, bottom - bl, bl, 90 * D, 180 * D); else g.lineTo(r.x, bottom);
    g.closePath();
  }
  /** A gradient down the rectangle (LinearGradientBrush at 90°). @param {CanvasRenderingContext2D} g @param {Rect} r @param {Color} c0 @param {Color} c1 */
  function down(g, r, c0, c1) { const grad = g.createLinearGradient(0, r.y, 0, r.y + r.h); grad.addColorStop(0, css(c0)); grad.addColorStop(1, css(c1)); return grad; }
  /** A gradient across the rectangle (LinearGradientBrush at 0°). @param {CanvasRenderingContext2D} g @param {Rect} r @param {Color} c0 @param {Color} c1 */
  function across(g, r, c0, c1) { const grad = g.createLinearGradient(r.x, 0, r.x + r.w, 0); grad.addColorStop(0, css(c0)); grad.addColorStop(1, css(c1)); return grad; }
  const LTRB = (/** @type {number} */ l, /** @type {number} */ t, /** @type {number} */ r, /** @type {number} */ b) => ({ x: l, y: t, w: r - l, h: b - t });
  /** @param {CanvasRenderingContext2D} g @param {Color} color @param {number} width */
  function pen(g, color, width) { g.strokeStyle = css(color); g.lineWidth = width; g.lineJoin = "miter"; g.lineCap = "butt"; }
  /** @param {CanvasRenderingContext2D} g @param {number[][]} points */
  function polyline(g, points, close = false) {
    g.beginPath(); points.forEach(([x, y], i) => i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)); if (close) g.closePath(); g.stroke();
  }
  /** @param {CanvasRenderingContext2D} g */
  function line(g, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  /** @param {CanvasRenderingContext2D} g @param {Color} color */
  function ellipse(g, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, color) {
    g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); g.fillStyle = css(color); g.fill();
  }
  const fontOf = (/** @type {string} */ family, /** @type {number} */ size, bold = false, italic = false) => `${italic ? "italic " : ""}${bold ? "bold " : ""}${size}px ${family}`;
  const KANA_CHAR = /[　-﻿｡-￿]/, WIDE_CHAR = /[^\u0000-ÿ]/;

  /**
   * KeyText: centred in the area, shrunk when it does not fit; Japanese in the Japanese face.
   * The line is centred as GDI+ centres it: the face's line spacing about the middle, the baseline its ascent below.
   * @param {CanvasRenderingContext2D} g @param {string} text @param {Rect} area @param {number} size @param {Color} color
   * @param {{ bold?: boolean, italic?: boolean }} style @param {string} family
   */
  function keyText(g, text, area, size, color, style, family) {
    if (KANA_CHAR.test(text)) family = KANA;
    g.font = fontOf(family, size, style.bold, style.italic);
    const measured = g.measureText(text).width;
    if (measured > area.w - 1) { size = Math.max(3, size * (area.w - 1) / measured); g.font = fontOf(family, size, style.bold, style.italic); }
    const m = g.measureText(text);
    const ascent = m.fontBoundingBoxAscent ?? size * 0.905, descent = m.fontBoundingBoxDescent ?? size * 0.212;
    const spacing = (ascent + descent) * 1.0288;
    g.fillStyle = css(color); g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillText(text, area.x + area.w / 2, area.y + area.h / 2 - spacing / 2 + ascent);
  }
  /** TextAt: in Arial (or the Japanese face), left at x or centred in width, shrunk to fit. */
  function textAt(/** @type {CanvasRenderingContext2D} */ g, /** @type {string} */ text, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ size, /** @type {Color} */ color, bold = false, width = 0) {
    const family = WIDE_CHAR.test(text) ? KANA : LATIN;
    g.font = fontOf(family, size, bold);
    const measured = g.measureText(text).width;
    const actual = width > 0 && measured > width - 3 ? size * (width - 3) / measured : size;
    if (width > 0) keyText(g, text, { x, y, w: width, h: size * 1.5 }, Math.max(4, actual), color, { bold }, family);
    else { g.font = fontOf(family, Math.max(4, actual), bold); g.fillStyle = css(color); g.textAlign = "left"; g.textBaseline = "top"; g.fillText(text, x, y); }
  }
  /** @type {Map<string, { left: number, width: number, capTop: number, capHeight: number }>} */
  const inks = new Map();
  /** The ink of text and the capital H of its face, at 100 pixels. @param {CanvasRenderingContext2D} g */
  function inkOf(g, /** @type {string} */ family, /** @type {string} */ text, /** @type {boolean} */ bold) {
    const key = `${family}|${bold}|${text}`;
    let known = inks.get(key);
    if (known) return known;
    g.save(); g.font = fontOf(family, 100, bold); g.textAlign = "left"; g.textBaseline = "alphabetic";
    const m = g.measureText(text), h = g.measureText("H");
    g.restore();
    known = { left: -m.actualBoundingBoxLeft, width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, capTop: -h.actualBoundingBoxAscent, capHeight: h.actualBoundingBoxAscent + h.actualBoundingBoxDescent };
    // Fonts not loaded yet measure nothing; ask again next time.
    if (known.width > 0) inks.set(key, known);
    return known;
  }
  /** LetteringIn: the outline stretched so that its ink spans left..right and the capitals top..bottom. @param {CanvasRenderingContext2D} g @param {Color} color */
  function letteringIn(g, /** @type {string} */ family, /** @type {string} */ text, /** @type {number} */ left, /** @type {number} */ right, /** @type {number} */ top, /** @type {number} */ bottom, color, bold = true) {
    const ink = inkOf(g, family, text, bold);
    g.save();
    g.translate(left, top); g.scale((right - left) / Math.max(1, ink.width), (bottom - top) / Math.max(1, ink.capHeight)); g.translate(-ink.left, -ink.capTop);
    g.font = fontOf(family, 100, bold); g.fillStyle = css(color); g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(text, 0, 0);
    g.restore();
  }
  /** Lettering: the same, in Arial or the Japanese face by the text. */
  function lettering(/** @type {CanvasRenderingContext2D} */ g, /** @type {string} */ text, /** @type {number} */ left, /** @type {number} */ right, /** @type {number} */ top, /** @type {number} */ bottom, /** @type {Color} */ color, bold = true) {
    letteringIn(g, WIDE_CHAR.test(text) ? KANA : LATIN, text, left, right, top, bottom, color, bold);
  }
  /** DrawSlanted: the C-LANGUAGE of the G813, sheared. @param {CanvasRenderingContext2D} g @param {Rect} area @param {Color} color */
  function slanted(g, /** @type {string} */ text, area, color) {
    const ink = inkOf(g, HEAVY, text, true);
    g.save();
    g.translate(area.x, area.y); g.scale(area.w / Math.max(1, ink.width * 1.12), area.h / Math.max(1, ink.capHeight)); g.transform(1, 0, -0.22, 1, 0, 0); g.translate(-ink.left + ink.capHeight * 0.22, -ink.capTop);
    g.font = fontOf(HEAVY, 100, true); g.fillStyle = css(color); g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText(text, 0, 0);
    g.restore();
  }
  /** DrawVertical: read from the bottom up, centred at x, y. @param {CanvasRenderingContext2D} g @param {Color} color */
  function vertical(g, /** @type {string} */ text, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ size, color) {
    g.save(); g.translate(x, y); g.rotate(-Math.PI / 2);
    keyText(g, text, { x: -size * 5, y: -size * 0.8, w: size * 10, h: size * 1.6 }, size, color, {}, LATIN);
    g.restore();
  }

  // ---- Lettering in place of the emulator's pictures ----
  // The emulator prints SHARP, C-LANGUAGE and PROGRAM FILE from pictures (src/desktop/Assets). The extension
  // carries no pictures of the maker's lettering: the same words are drawn in a face, stretched to the
  // picture's area.
  // エミュレータは SHARP、C-LANGUAGE、PROGRAM FILE を絵で描く。拡張はメーカーの印字の絵を持たず、同じ語を書体で絵の範囲に伸ばして描く。
  /** DrawPicture: the text in the face, stretched to the area. @param {CanvasRenderingContext2D} g @param {Rect} area @param {Color} [tint] */
  function picture(g, /** @type {string} */ _name, /** @type {string} */ text, area, /** @type {string} */ face, tint) {
    letteringIn(g, face, text, area.x, area.x + area.w, area.y, area.y + area.h, tint ?? WHITE);
  }

  // ---- The case ----
  /** @param {string} model @returns {[Color, Color, Color, Color]} top, bottom, panel, end */
  function bodyColors(model) {
    switch (model) {
      case "PC-G850": return [[112, 114, 110], [84, 86, 83], [16, 16, 16], [92, 94, 91]];
      case "PC-G850S": return [[116, 118, 114], [88, 90, 87], [18, 18, 18], [96, 98, 95]];
      case "PC-G850VS": return [[50, 54, 74], [34, 37, 52], [40, 41, 48], [38, 41, 56]];
      default: return [[58, 63, 88], [40, 44, 64], [52, 54, 62], [44, 48, 66]];
    }
  }
  /** The glass: rounded, a gradient down, a thin dark rim. @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function glassPanel(g, lay, /** @type {number} */ radius) {
    const glass = lay.lcd;
    roundPath(g, glass, radius); g.fillStyle = down(g, glass, [198, 216, 184], [176, 198, 166]); g.fill();
    pen(g, argb(110, 0, 0, 0), 1); g.stroke();
  }

  /** PocketSurface.DrawBody for the PC-G850 series. @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function bodyG850(g, lay) {
    const { X, Y, L, P } = lay, model = lay.appearance;
    const [top, bottom, panelColor, endColor] = bodyColors(model);
    const side = LTRB(X(86), Y(161), X(98), Y(452));
    roundPath(g, side, L(5)); g.fillStyle = across(g, side, mix(bottom, WHITE, 0.14), mix(bottom, BLACK, 0.25)); g.fill();
    pen(g, argb(170, 0, 0, 0), 1.4); g.stroke();
    const face = P(90, 43, 1027, 514);
    const bodyPath = () => cornersPath(g, face, L(34), L(24), L(20), L(26));
    bodyPath(); g.fillStyle = down(g, face, top, bottom); g.fill();
    g.save(); bodyPath(); g.clip();
    const end = P(1072, 43, 45, 514);
    g.fillStyle = across(g, end, mix(endColor, WHITE, 0.06), mix(endColor, BLACK, 0.2)); g.fillRect(end.x, end.y, end.w, end.h);
    const ridge = P(1066, 58, 8, 480);
    g.fillStyle = across(g, P(1064, 50, 10, 10), argb(60, 255, 255, 255), argb(0, 255, 255, 255)); g.fillRect(ridge.x, ridge.y, ridge.w, ridge.h);
    pen(g, argb(150, 0, 0, 0), 1);
    line(g, X(1065), Y(60), X(1065), Y(540));
    line(g, X(1074), Y(210), X(1117), Y(210)); line(g, X(1074), Y(492), X(1117), Y(492));
    const cover = P(90, 43, 980, 43);
    g.fillStyle = down(g, cover, argb(56, 255, 255, 255), argb(14, 255, 255, 255)); g.fillRect(cover.x, cover.y, cover.w, cover.h);
    pen(g, argb(200, 0, 0, 0), L(3)); line(g, lay.panel.x, Y(85), X(1064), Y(85));
    pen(g, argb(80, 255, 255, 255), 1); line(g, X(125), Y(45), X(1040), Y(45));
    g.restore();
    bodyPath(); pen(g, argb(170, 0, 0, 0), 1.4); g.stroke();
    cornersPath(g, lay.panel, 0, L(16), L(16), 0); g.fillStyle = css(panelColor); g.fill();
    pen(g, argb(220, 0, 0, 0), L(2.6)); g.stroke();
    picture(g, "sharp.png", "SHARP", LTRB(X(160), Y(109.5), X(295), Y(129.5)), HEAVY);
    const plate = "POCKET COMPUTER " + model;
    letteringIn(g, LATIN, plate, X(312), X(312) + L(205) * inkOf(g, LATIN, plate, false).width / inkOf(g, LATIN, "POCKET COMPUTER PC-G850V", false).width, Y(120.5), Y(132), WHITE, false);
    fillLogo(g, (x, y) => [X(532 + (x - LOGO.left) * 145.5 / (LOGO.right - LOGO.left)), Y(97.3 + (y - LOGO.top) * 16.6 / (LOGO.bottom - LOGO.top))], WHITE);
    picture(g, "clanguage.png", "C-LANGUAGE", LTRB(X(546), Y(119.6), X(661.2), Y(132.9)), LATIN);
    glassPanel(g, lay, L(3));
    g.fillStyle = css(PRINT);
    for (let row = 0; row < 6; row++) {
      const y = Y(156 + 23.3 * row) - L(1.7);
      g.fillRect(X(129), y, L(18), L(3.4)); g.fillRect(X(690), y, L(18), L(3.4));
    }
    const dots = lay.dots, dotW = dots.w / 144;
    for (let col = 0; col < 24; col++) {
      const x = dots.x + (col * 6 + 2.5) * dotW;
      if (col % 5 === 0) keyText(g, String(col), { x: x - L(14), y: Y(300), w: L(28), h: L(14) }, L(12), PRINT, {}, LATIN);
      else ellipse(g, x - L(1.7), Y(307) - L(1.7), L(3.4), L(3.4), PRINT);
    }
    pen(g, PRINT, L(1.6)); polyline(g, [[X(957), Y(131)], [X(957), Y(117)], [X(1003), Y(117)]]);
    pen(g, PRINT, L(1.3));
    polyline(g, [[X(1000), Y(298)], [X(1000), Y(288)], [X(1007), Y(288)]]);
    polyline(g, [[X(1047), Y(296)], [X(1054), Y(296)], [X(1054), Y(286)]]);
    for (const [bx, by] of [[866, 508], [992, 508], [609, 458]]) g.strokeRect(X(bx), Y(by), L(7), L(8));
    keyText(g, "RESET", { x: X(140), y: Y(468), w: L(56), h: L(15) }, L(13), PRINT, {}, LATIN);
  }

  /** @param {string} model @returns {[Color, Color, Color, Color, Color]} top, bottom, band, ribs, logo */
  function e200Colors(model) {
    if (model === "PC-E200") return [[128, 128, 126], [96, 96, 95], [125, 125, 123], [150, 150, 148], [224, 66, 56]];
    if (model === "PC-G801") return [[114, 114, 113], [86, 86, 86], [112, 112, 111], [132, 132, 131], [226, 226, 222]];
    if (model === "PC-G802") return [[52, 54, 60], [30, 31, 36], [36, 37, 42], [140, 142, 150], [206, 176, 100]];
    if (model === "PC-G811") return [[52, 54, 60], [30, 31, 36], [36, 37, 42], [140, 142, 150], [124, 170, 222]];
    return [[56, 59, 68], [32, 33, 39], [44, 46, 54], [150, 154, 164], [204, 172, 142]];
  }
  const goldE200 = (/** @type {string} */ model) => ["PC-E200", "PC-G801", "PC-G802", "PC-G811"].includes(model);

  /** DrawBodyE200. @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function bodyE200(g, lay) {
    const { X, Y, L, P } = lay, model = lay.appearance;
    const [top, bottom, band, ribs, logo] = e200Colors(model);
    const face = P(28, 22, 1317, 608);
    const bodyPath = () => cornersPath(g, face, L(34), L(46), L(30), L(30));
    bodyPath(); g.fillStyle = down(g, face, top, bottom); g.fill();
    g.save(); bodyPath(); g.clip();
    const strip = P(108, 30, 1172, 27);
    const grey = model === "PC-E200" || model === "PC-G801";
    g.fillStyle = css(grey ? mix(band, BLACK, 0.12) : mix(band, BLACK, 0.3)); g.fillRect(strip.x, strip.y, strip.w, strip.h);
    g.strokeStyle = down(g, strip, ribs, mix(ribs, BLACK, grey ? 0.3 : 0.6)); g.lineWidth = L(3.2); g.lineCap = "butt";
    for (let x = 111; x < 1278; x += 6.3) line(g, X(x), strip.y + L(2), X(x), strip.y + strip.h - L(2));
    const logoBand = P(108, 57, 1172, 66);
    g.fillStyle = css(band); g.fillRect(logoBand.x, logoBand.y, logoBand.w, logoBand.h);
    pen(g, argb(170, 0, 0, 0), L(2)); line(g, logoBand.x, logoBand.y, logoBand.x + logoBand.w, logoBand.y);
    pen(g, argb(70, 255, 255, 255), L(1.4)); line(g, logoBand.x, logoBand.y + logoBand.h, logoBand.x + logoBand.w, logoBand.y + logoBand.h);
    pen(g, argb(150, 0, 0, 0), L(2.4)); line(g, X(28), Y(126), X(1345), Y(126));
    pen(g, argb(40, 255, 255, 255), L(1.2)); line(g, X(28), Y(128.5), X(1345), Y(128.5));
    g.restore();
    bodyPath(); pen(g, argb(170, 0, 0, 0), 1.4); g.stroke();
    picture(g, "sharp.png", "SHARP", LTRB(X(138), Y(80), X(294), Y(101)), HEAVY);
    letteringIn(g, LATIN, "POCKET COMPUTER", X(324), X(484), Y(86), Y(97), WHITE, false);
    letteringIn(g, LATIN, model, X(502), X(569), Y(86), Y(97), WHITE, false);
    if (model === "PC-E200") picture(g, "programfile.png", "PROGRAM FILE", LTRB(X(885), Y(78), X(1258), Y(106.4)), HEAVY, logo);
    else if (model === "PC-G801") {
      letteringIn(g, LATIN, "SCIENTIFIC  CALCULATIONS", X(1062.6), X(1224.1), Y(70), Y(77.4), logo, false);
      letteringIn(g, LATIN, "BASIC / CASL / TEXT  EDITOR", X(1062.6), X(1224.1), Y(81.4), Y(89), logo, false);
      letteringIn(g, LATIN, "MACHINE  LANGUAGE  MONITOR", X(1041.3), X(1224.1), Y(93.4), Y(101), logo, false);
    } else if (model === "PC-G802" || model === "PC-G811") letteringIn(g, GOTHIC, "Assembler", X(941), X(1247), Y(76), Y(105), logo, true);
    else letteringIn(g, GOTHIC, "ENGINEER SOFTWARE & ASSEMBLER", X(769), X(1260), Y(79), Y(94), logo, false);
    roundPath(g, lay.panel, L(14)); g.fillStyle = css([26, 22, 24]); g.fill();
    pen(g, argb(60, 255, 255, 255), L(1.4)); g.stroke();
    for (const y of [222, 248, 275]) {
      ellipse(g, X(63), Y(y - 4), L(8), L(8), [14, 14, 16]);
      pen(g, argb(70, 255, 255, 255), L(1));
      g.beginPath(); g.ellipse(X(63) + L(4), Y(y - 4) + L(4), L(4), L(4), 0, 200 * Math.PI / 180, 320 * Math.PI / 180); g.stroke();
    }
    glassPanel(g, lay, L(3));
    /** @type {Color} */ const mark = [200, 200, 196];
    for (let col = 0; col < 24; col++) {
      const x = X(173 + col * 24.5 + 10.2);
      if (col % 5 === 0) keyText(g, String(col), { x: x - L(14), y: Y(164), w: L(28), h: L(14) }, L(13), mark, {}, LATIN);
      else ellipse(g, x - L(2), Y(172) - L(2), L(4), L(4), mark);
    }
    for (let row = 0; row < 4; row++) {
      const y = Y(209 + 27.5 * row);
      pen(g, argb(70, 200, 200, 196), L(1)); line(g, X(114), y, X(143), y);
      g.fillStyle = css(mark); g.fillRect(X(143), y - L(1.6), L(11), L(3.2)); g.fillRect(X(772), y - L(1.6), L(11), L(3.2));
    }
    if (goldE200(model)) {
      roundPath(g, P(91, 372, 56, 110), L(6)); g.fillStyle = css(argb(70, 0, 0, 0)); g.fill();
      pen(g, argb(50, 255, 255, 255), L(1.2)); g.stroke();
    }
    keyText(g, "RESET", LTRB(X(148), Y(426), X(191), Y(442)), L(13), PRINT, {}, LATIN);
  }

  /** DrawBodyG813 (and the G803, G805, G820, G830, the same case). @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function bodyG813(g, lay) {
    const { X, Y, L, P } = lay, model = lay.appearance;
    const face = P(0, 418, 1665, 810);
    const g803 = model === "PC-G803", g805 = model === "PC-G805", g820 = model === "PC-G820", g830 = model === "PC-G830", lit = g805 || g820 || g830;
    /** @type {[Color, Color]} */
    const [shellTop, shellBottom] = g803 ? [[46, 54, 62], [32, 38, 45]] : g805 ? [[158, 154, 145], [122, 119, 114]]
      : g820 ? [[140, 123, 86], [106, 93, 58]] : g830 ? [[110, 105, 101], [84, 80, 77]] : [[92, 102, 122], [70, 77, 92]];
    roundPath(g, face, L(18)); g.fillStyle = down(g, face, shellTop, shellBottom); g.fill();
    g.save(); roundPath(g, face, L(18)); g.clip();
    pen(g, argb(70, 0, 0, 0), L(3)); for (let x = 20; x < 1650; x += 14) line(g, X(x), Y(418), X(x), Y(424));
    pen(g, argb(60, 255, 255, 255), L(2)); line(g, X(0), Y(428), X(1665), Y(428));
    g.restore();
    roundPath(g, face, L(18)); pen(g, argb(170, 0, 0, 0), 1.4); g.stroke();
    const panel = lay.panel;
    cornersPath(g, panel, L(6), L(14), L(14), L(6)); g.fillStyle = down(g, panel, [40, 40, 46], [22, 22, 26]); g.fill();
    pen(g, argb(200, 0, 0, 0), L(2.4)); g.stroke();
    if (!lit) {
      pen(g, argb(60, 255, 255, 255), L(1));
      for (let y = 560; y < 852; y += 6) line(g, X(12), Y(y), X(160), Y(y));
      for (let y = 824; y < 852; y += 6) line(g, X(160), Y(y), X(1040), Y(y));
    }
    /** @type {Color} */ const cream = [234, 230, 212];
    if (g805) {
      picture(g, "sharp.png", "SHARP", LTRB(X(101.9), Y(537.8), X(300.8), Y(565.2)), HEAVY, [214, 194, 146]);
      letteringIn(g, LATIN, "POCKET COMPUTER", X(330.5), X(538.9), Y(531.5), Y(545.1), cream, false);
      letteringIn(g, LATIN, model, X(328.8), X(418.5), Y(551.7), Y(565.2), cream, false);
      letteringIn(g, GOTHIC, "Assembler", X(630.8), X(937.3), Y(536.1), Y(566.9), [56, 108, 196], true);
      pen(g, [214, 192, 124], L(3.4)); line(g, X(30), Y(583.7), X(1042), Y(583.7));
    } else if (g820) {
      picture(g, "sharp.png", "SHARP", LTRB(X(98.3), Y(532.7), X(298.5), Y(562.6)), HEAVY, [214, 194, 146]);
      letteringIn(g, LATIN, "POCKET COMPUTER", X(325.8), X(532.8), Y(527.2), Y(544.9), cream, true);
      letteringIn(g, LATIN, model, X(325.8), X(415.7), Y(547.6), Y(565.3), cream, true);
      letteringIn(g, LATIN, "SCIENTIFIC CALCULATIONS", X(656.7), X(942.7), Y(525.9), Y(543.6), cream, true);
      letteringIn(g, LATIN, "BASIC/CASL/TEXT EDITOR", X(656.7), X(942.7), Y(549), Y(566.7), cream, true);
      pen(g, [214, 192, 124], L(3.4)); line(g, X(25), Y(585.8), X(1042), Y(585.8));
    } else if (g830) {
      /** @type {Color} */ const goldPrint = [226, 192, 124], grey = [206, 206, 200];
      picture(g, "sharp.png", "SHARP", LTRB(X(94.3), Y(535.9), X(291.5), Y(566.4)), HEAVY, goldPrint);
      letteringIn(g, LATIN, "POCKET COMPUTER", X(319.4), X(529.7), Y(530.3), Y(548.4), grey, false);
      letteringIn(g, LATIN, model, X(320.1), X(410.3), Y(552.7), Y(569.5), grey, false);
      letteringIn(g, GOTHIC, "Assembler", X(646.6), X(937.1), Y(524.1), Y(546.5), goldPrint, true);
      letteringIn(g, LATIN, "C-LANGUAGE", X(710.7), X(873.7), Y(554.6), Y(573.9), goldPrint, true);
      pen(g, [214, 192, 124], L(3.4)); line(g, X(25), Y(589.4), X(1042), Y(589.4));
    } else {
      picture(g, "sharp.png", "SHARP", LTRB(X(100), Y(505), X(298), Y(535)), HEAVY);
      letteringIn(g, LATIN, "POCKET COMPUTER", X(325), X(530), Y(519), Y(534), [236, 236, 236], false);
      letteringIn(g, LATIN, model, X(555), X(638), Y(519), Y(534), [236, 236, 236], false);
    }
    glassPanel(g, lay, L(5));
    /** @type {Color} */ const mark = [220, 220, 216];
    for (let col = 0; col < 24; col++) {
      const x = X(175 + col * 31.6 + 13.2);
      if (col % 5 === 0) {
        keyText(g, String(col), { x: x - L(20), y: Y(605), w: L(40), h: L(20) }, L(19), mark, {}, LATIN);
        ellipse(g, x - L(3), Y(832) - L(3), L(6), L(6), mark);
      } else ellipse(g, x - L(3), Y(616) - L(3), L(6), L(6), mark);
    }
    /** @type {Color} */ const gold = [214, 176, 72];
    if (g803) letteringIn(g, GOTHIC, "Assembler", X(1071.6), X(1374.1), Y(508.9), Y(538), [206, 176, 100], true);
    else if (!lit) {
      slanted(g, "C", LTRB(X(1078), Y(482), X(1135), Y(545)), gold);
      slanted(g, "-LANGUAGE", LTRB(X(1140), Y(500), X(1365), Y(540)), gold);
    }
    g.fillStyle = css(argb(120, 0, 0, 0)); for (let x = 1404; x < 1580; x += 13.5) g.fillRect(X(x), Y(432), L(7), L(106));
    const plate = P(1600, 725, 69, 445);
    cornersPath(g, plate, L(10), L(4), L(4), L(10));
    g.fillStyle = css(g803 ? [36, 42, 49] : g805 ? [132, 129, 122] : g820 ? [112, 97, 64] : g830 ? [92, 88, 84] : [66, 73, 88]); g.fill();
    pen(g, argb(150, 0, 0, 0), L(2)); g.stroke();
    vertical(g, "SYSTEM BUS", X(1631), Y(950), L(20), g805 ? [78, 78, 74] : g820 ? [206, 192, 156] : g830 ? [206, 152, 74] : [190, 196, 206]);
    vertical(g, "CONTRAST", X(1622), Y(645), L(14), g805 ? [72, 72, 68] : g820 ? [196, 182, 146] : g830 ? [196, 146, 72] : [150, 156, 166]);
    pen(g, PRINT, L(1.8));
    for (const [bx, by] of [[876, 1094], [1282, 1153], [1482, 1153]]) g.strokeRect(X(bx), Y(by), L(9), L(11));
    polyline(g, [[X(1497), Y(790)], [X(1497), Y(800)], [X(1507), Y(800)]]);
    polyline(g, [[X(1567), Y(800)], [X(1577), Y(800)], [X(1577), Y(790)]]);
    keyText(g, "RESET", { x: X(145), y: Y(958), w: L(60), h: L(20) }, L(20), PRINT, {}, LATIN);
  }

  /** DrawBodyG815. @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function bodyG815(g, lay) {
    const { X, Y, L, P } = lay, model = lay.appearance;
    const face = P(108, 478, 1582, 737);
    roundPath(g, face, L(16)); g.fillStyle = down(g, face, [132, 136, 142], [106, 110, 116]); g.fill();
    g.save(); roundPath(g, face, L(16)); g.clip();
    pen(g, argb(60, 0, 0, 0), L(3)); for (let x = 125; x < 1680; x += 13) line(g, X(x), Y(478), X(x), Y(484));
    pen(g, argb(60, 255, 255, 255), L(2)); line(g, X(108), Y(488), X(1690), Y(488));
    g.restore();
    roundPath(g, face, L(16)); pen(g, argb(170, 0, 0, 0), 1.4); g.stroke();
    cornersPath(g, lay.panel, 0, L(14), L(14), 0); g.fillStyle = down(g, lay.panel, [34, 34, 38], [18, 18, 22]); g.fill();
    pen(g, argb(200, 0, 0, 0), L(2.4)); g.stroke();
    picture(g, "sharp.png", "SHARP", LTRB(X(215), Y(575), X(395), Y(605)), HEAVY);
    letteringIn(g, LATIN, "POCKET COMPUTER", X(420), X(610), Y(570), Y(586), [236, 236, 236], false);
    letteringIn(g, LATIN, model, X(420), X(497), Y(589), Y(605), [236, 236, 236], false);
    fillLogo(g, (x, y) => [X(722 + (x - LOGO.left) * 256 / (LOGO.right - LOGO.left)), Y(560 + (y - LOGO.top) * 32 / (LOGO.bottom - LOGO.top))], [240, 244, 244]);
    picture(g, "clanguage.png", "C-LANGUAGE", LTRB(X(725), Y(594), X(875), Y(611)), LATIN);
    pen(g, [200, 196, 170], L(2.2)); line(g, X(135), Y(622), X(1075), Y(622));
    glassPanel(g, lay, L(5));
    /** @type {Color} */ const mark = [220, 220, 216];
    for (let col = 0; col < 24; col++) {
      const x = X(281 + col * 28.9 + 12);
      if (col % 5 === 0) {
        keyText(g, String(col), { x: x - L(18), y: Y(637), w: L(36), h: L(18) }, L(17), mark, {}, LATIN);
        ellipse(g, x - L(2.5), Y(845) - L(2.5), L(5), L(5), mark);
      } else ellipse(g, x - L(2.5), Y(647) - L(2.5), L(5), L(5), mark);
    }
    g.fillStyle = css(argb(110, 0, 0, 0)); for (let x = 1398; x < 1575; x += 13) g.fillRect(X(x), Y(482), L(6), L(96));
    const plate = P(1631, 748, 63, 415);
    cornersPath(g, plate, L(10), L(4), L(4), L(10)); g.fillStyle = css([100, 104, 110]); g.fill();
    pen(g, argb(150, 0, 0, 0), L(2)); g.stroke();
    vertical(g, "SYSTEM BUS", X(1662), Y(955), L(18), [225, 228, 232]);
    vertical(g, "CONTRAST", X(1651), Y(655), L(13), [200, 204, 210]);
    pen(g, [230, 230, 226], L(1.8));
    for (const [bx, by] of [[919, 1080], [1304, 1143], [1494, 1143]]) g.strokeRect(X(bx), Y(by), L(8), L(10));
    polyline(g, [[X(1484), Y(798)], [X(1484), Y(810)], [X(1494), Y(810)]]);
    polyline(g, [[X(1536), Y(810)], [X(1546), Y(810)], [X(1546), Y(798)]]);
    keyText(g, "RESET", { x: X(248), y: Y(957), w: L(52), h: L(18) }, L(17), PRINT, {}, LATIN);
  }

  /** The PLAY BACK frame round the ◀ ▼ ▶ keys (DrawTransportFrame and its kin). @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function transportFrame(g, lay) {
    const { X, Y, L } = lay;
    /** @type {Record<string, number[]>} width, left, right, top, bottom, the gap's left and right, the text's left and right, its top, height and size */
    const open = { E200: [2.2, 659, 776, 544, 600, 668, 767, 670, 765, 536, 16, 15], G813: [2.6, 807, 960, 1104, 1172, 818, 950, 820, 948, 1093, 22, 22], G815: [2.4, 855, 998, 1094, 1162, 866, 988, 868, 986, 1084, 20, 19] };
    const f = open[lay.family];
    g.lineJoin = "round";
    if (f) {
      const [w, left, right, top, bottom, gapL, gapR, textL, textR, textTop, textH, size] = f;
      g.strokeStyle = css(PRINT); g.lineWidth = L(w); g.lineJoin = "round"; g.lineCap = "butt";
      polyline(g, [[X(gapL), Y(top)], [X(left), Y(top)], [X(left), Y(bottom)], [X(right), Y(bottom)], [X(right), Y(top)], [X(gapR), Y(top)]]);
      keyText(g, "PLAY BACK", { x: X(textL), y: Y(textTop), w: X(textR) - X(textL), h: L(textH) }, L(size), PRINT, {}, LATIN);
      return;
    }
    g.strokeStyle = css(PRINT); g.lineWidth = L(2.2); g.lineJoin = "round"; g.lineCap = "butt";
    polyline(g, [[X(562), Y(476)], [X(615), Y(476)], [X(615), Y(519)], [X(667), Y(519)], [X(667), Y(476)], [X(719), Y(476)], [X(719), Y(538)], [X(562), Y(538)]], true);
    keyText(g, "PLAY BACK", { x: X(590), y: Y(521), w: L(100), h: L(15) }, L(13), PRINT, {}, LATIN);
  }

  // ---- Keys ----
  /** @param {number} style @returns {[Color, Color]} */
  function keyColors(style) {
    switch (style) {
      case 1: return [[196, 226, 222], [146, 190, 186]];
      case 3: return [[186, 230, 230], [128, 192, 194]];
      case 2: return [[244, 204, 124], [210, 160, 78]];
      case 5: return [[236, 186, 186], [198, 138, 140]];
      case 6: return [[70, 72, 74], [30, 31, 33]];
      case 10: case 14: return [[152, 156, 164], [100, 104, 112]];
      case 11: return [[104, 196, 170], [32, 132, 106]];
      case 12: return [[96, 134, 214], [40, 72, 160]];
      case 13: return [[70, 72, 80], [26, 27, 31]];
      default: return [[84, 86, 90], [40, 41, 44]];
    }
  }
  /** @type {[Color, Color]} */
  const GREY_COLORS = [[126, 132, 134], [86, 92, 95]];
  const darkKeys = (/** @type {Layout} */ lay) => lay.family === "G815" || ["PC-G805", "PC-G820", "PC-G830"].includes(lay.appearance);
  /** @param {Layout} lay */
  function legendColor(lay) {
    /** @type {Color} */
    const c = lay.family === "G815" ? [226, 226, 222] : lay.appearance === "PC-G820" ? [222, 184, 142] : lay.family === "G813" || goldE200(lay.appearance) ? [226, 176, 84] : TAN;
    return c;
  }
  /** @param {Layout} lay @returns {Color} */
  const boxColor = lay => lay.family === "G815" ? [232, 224, 150] : legendColor(lay);
  /** @param {Layout} lay */
  const boxedLegend = (lay, /** @type {string} */ text) => ["TEXT", "ENG", "STAT", "ASMBL", "BASE-n"].includes(text) || text === "C" && (lay.family === "G813" || lay.family === "G815") || text === "CASL" && (lay.appearance === "PC-E200" || lay.appearance === "PC-G801");
  /** @param {Layout} lay @param {Key} k */
  const mainReturn = (lay, k) => !lay.charLcd && k.id === "ENTER" && k.x < lay.X(740);
  /** @param {Layout} lay @param {Key} k */
  const functionKey = (lay, k) => k.x > lay.X(740) && k.y + k.h < lay.Y(300);
  /** @param {Layout} lay @param {Key} k */
  const greyKey = (lay, k) => !lay.charLcd && (k.style === 9 || mainReturn(lay, k) || k.id === "," || k.id === ";" || functionKey(lay, k) && k.style === 0);
  const returnTopLeft = (/** @type {Layout} */ lay, /** @type {Rect} */ r) => r.x + (lay.X(705) - lay.X(676));
  /** The L-shaped ↵: narrow above, two keys wide below. @param {CanvasRenderingContext2D} g @param {Layout} lay @param {Rect} r */
  function returnPath(g, lay, r, /** @type {number} */ radius) {
    const xn = returnTopLeft(lay, r), ys = r.y + (lay.Y(435) - lay.Y(389)), D = Math.PI / 180, right = r.x + r.w, bottom = r.y + r.h;
    g.beginPath();
    g.arc(xn + radius, r.y + radius, radius, 180 * D, 270 * D);
    g.arc(right - radius, r.y + radius, radius, 270 * D, 360 * D);
    g.arc(right - radius, bottom - radius, radius, 0, 90 * D);
    g.arc(r.x + radius, bottom - radius, radius, 90 * D, 180 * D);
    g.arc(r.x + radius, ys + radius, radius, 180 * D, 270 * D);
    g.lineTo(xn, ys);
    g.closePath();
  }
  const MAIN_MARK = [38.5, 46.6, 16, 51.6, 59.7, 33.5, 44.75, 66.6, 26, 55.2], PAD_MARK = [25.8, 35.2, 12, 52.3, 65.5, 19, 46, 74, 9.2, 59];
  /** @param {number[]} m @param {(dx: number, dy: number) => number[]} at */
  function arrowPoints(m, at) {
    const [stemL, stemR, top, barTop, barBottom, back, headTop, headBottom, tipX, tipY] = m;
    return [at(stemR, top), at(stemR, barBottom), at(back, barBottom), at(back, headBottom), at(tipX, tipY), at(back, headTop), at(back, barTop), at(stemL, barTop), at(stemL, top)];
  }
  /** The white triangle of a cursor key. @param {CanvasRenderingContext2D} g @param {Layout} lay @param {Rect} r */
  function arrow(g, lay, /** @type {string} */ label, r) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, w = lay.L(12), h = lay.L(9);
    const tri = label === "▲" ? [[cx, cy - h], [cx + w, cy + h], [cx - w, cy + h]]
      : label === "▼" ? [[cx - w, cy - h], [cx + w, cy - h], [cx, cy + h]]
        : label === "◀" ? [[cx - w, cy], [cx + h, cy - w * 0.85], [cx + h, cy + w * 0.85]]
          : [[cx + w, cy], [cx - h, cy - w * 0.85], [cx - h, cy + w * 0.85]];
    g.beginPath(); tri.forEach(([x, y], i) => i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)); g.closePath();
    g.fillStyle = css([244, 244, 240]); g.fill();
  }
  /** @param {CanvasRenderingContext2D} g @param {Rect} r */
  function resetHole(g, r, /** @type {number} */ rad, /** @type {number} */ rimAlpha) {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    g.beginPath(); g.ellipse(cx, cy, rad, rad, 0, 0, Math.PI * 2);
    g.fillStyle = css([8, 8, 10]); g.fill(); pen(g, argb(rimAlpha, 255, 255, 255), 1); g.stroke();
  }
  /** The shadow under the key, its face, rim and light top edge. @param {CanvasRenderingContext2D} g @param {Rect} r */
  function keyFace(g, /** @type {() => void} */ shape, r, /** @type {number} */ drop, /** @type {number} */ shadowAlpha, /** @type {Color} */ upper, /** @type {Color} */ lower, /** @type {number} */ shineLeft, /** @type {number} */ shineRight, /** @type {number} */ shineAlpha) {
    g.save(); g.translate(0, drop); shape(); g.fillStyle = css(argb(shadowAlpha, 0, 0, 0)); g.fill(); g.restore();
    shape(); g.fillStyle = down(g, r, upper, lower); g.fill();
    pen(g, argb(200, 0, 0, 0), 1); g.stroke();
    pen(g, argb(shineAlpha, 255, 255, 255), 0.8); line(g, shineLeft, r.y + 1, shineRight, r.y + 1);
  }

  /** DrawKey: one key and what is printed above it. @param {CanvasRenderingContext2D} g @param {Layout} lay @param {Key} k */
  function drawKey(g, lay, k, /** @type {boolean} */ isDown) {
    const { L } = lay;
    /** @type {Rect} */ const at = { x: k.x, y: k.y, w: k.w, h: k.h };
    const r = { ...at, y: at.y + (isDown ? L(1.6) : 0) };
    if (lay.charLcd) { drawCharKey(g, lay, k, at, r, isDown); return; }
    if (k.style === 7) { resetHole(g, r, L(5), 90); return; }
    const legendLeft = mainReturn(lay, k) ? returnTopLeft(lay, at) : at.x;
    const legend = LTRB(legendLeft - L(16), at.y - L(16.5), at.x + at.w + L(16), at.y - L(2.5));
    if (k.shift) keyText(g, k.shift, legend, L(k.shift.length > 3 ? 12.5 : 14), GOLD, { bold: true }, LATIN);
    if (k.lower) keyText(g, k.lower, legend, L(k.lower.length > 3 ? 12.5 : 14), PRINT, { bold: k.lower === "BREAK" }, LATIN);
    const radius = L(k.style === 6 ? 6 : 5);
    const shape = mainReturn(lay, k) ? () => returnPath(g, lay, r, radius) : () => roundPath(g, r, radius);
    let [upper, lower] = greyKey(lay, k) ? GREY_COLORS : keyColors(k.style);
    if (isDown) { upper = mix(upper, BLACK, 0.25); lower = mix(lower, BLACK, 0.25); }
    const shineLeft = (mainReturn(lay, k) ? returnTopLeft(lay, r) : r.x) + radius;
    keyFace(g, shape, r, isDown ? L(1) : L(2.6), 150, upper, lower, shineLeft, r.x + r.w - radius, 70);
    if (k.style === 8) return;
    if (k.style === 4) {
      const m = mainReturn(lay, k) ? MAIN_MARK : PAD_MARK;
      pen(g, [240, 240, 236], L(1.9)); g.lineJoin = "round";
      polyline(g, arrowPoints(m, (dx, dy) => [r.x + L(dx), r.y + L(dy)]), true);
      return;
    }
    if (k.style === 9) { arrow(g, lay, k.label, r); return; }
    /** @type {Color} */ const ink = [1, 2, 3, 5].includes(k.style) ? [252, 252, 250] : [244, 244, 240];
    const isSlanted = k.label.length === 1 && /^[\p{L}\p{N}]$/u.test(k.label) || ["π", "nPr", "1/x", "x²", "yˣ∧", "R·CM", "M+"].includes(k.label);
    const face = k.label.length >= 4 || k.style === 1 || k.style === 3 ? NARROW : LATIN;
    const size = k.style === 6 ? L(k.label.length > 1 ? 17 : 27) : k.label.length === 1 ? L(21) : L(k.label.length > 3 ? 15 : 17);
    keyText(g, k.label, r, size, [1, 3, 2, 5].includes(k.style) ? argb(235, 255, 255, 255) : ink, { bold: true, italic: isSlanted }, face);
  }

  /** DrawE200Key: the keys of the E200 series, the G813 and the G815. @param {CanvasRenderingContext2D} g @param {Layout} lay @param {Key} k @param {Rect} at @param {Rect} r */
  function drawCharKey(g, lay, k, at, r, /** @type {boolean} */ isDown) {
    const { L } = lay, model = lay.appearance, g813 = lay.family === "G813";
    if (k.style === 7) { resetHole(g, r, L(7), 70); return; }
    const up = g813 ? 1.45 : lay.family === "G815" ? 1.3 : 1;
    const legend = LTRB(at.x - L(14) * up, at.y - L(19) * up, at.x + at.w + L(14) * up, at.y - L(3) * up);
    if (k.shift) {
      if (boxedLegend(lay, k.shift)) {
        const box = LTRB(at.x - L(4) * up, at.y - L(19) * up, at.x + at.w + L(4) * up, at.y - L(3) * up);
        const bc = boxColor(lay);
        g.fillStyle = css([bc[0], bc[1], bc[2], 190]); g.fillRect(box.x, box.y, box.w, box.h);
        pen(g, bc, L(1.6));
        polyline(g, [[box.x, at.y + at.h * 0.55], [box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, at.y + at.h * 0.55]]);
        keyText(g, k.shift, box, L(15) * up, [60, 52, 44], {}, LATIN);
      } else keyText(g, k.shift, legend, g813 ? L(k.shift.length > 4 ? 19 : 23) : L(k.shift.length > 4 ? 15 : 17) * up, legendColor(lay), {}, LATIN);
    }
    const lowerScale = WIDE_CHAR.test(k.lower) ? 0.72 : 1;
    const lowerArea = { ...legend };
    if (k.lower === "BREAK" && lay.family === "E200") lowerArea.y -= L(9);
    if (k.lower) keyText(g, k.lower, lowerArea, (g813 ? L(k.lower.length > 3 ? 20 : 23) : L(k.lower.length > 3 ? 15 : 17) * up) * lowerScale, PRINT, {}, LATIN);
    const radius = L(k.style === 6 ? 8 : 6) * (g813 ? 1.4 : up);
    let [upper, lower] = k.style === 9 ? keyColors(10) : k.style === 8 ? keyColors(13) : k.style === 4 ? keyColors(6) : keyColors(k.style);
    if (k.style === 2 && (g813 || goldE200(model))) [upper, lower] = [[252, 242, 196], [222, 204, 146]];
    if (model === "PC-E200" && [9, 10, 14].includes(k.style)) [upper, lower] = [[92, 94, 100], [44, 45, 50]];
    if ((model === "PC-E200" || model === "PC-G801") && k.style === 12) [upper, lower] = keyColors(6);
    if (darkKeys(lay) && ![6, 13, 4].includes(k.style)) [upper, lower] = [[84, 86, 92], [34, 35, 39]];
    if (isDown) { upper = mix(upper, BLACK, 0.25); lower = mix(lower, BLACK, 0.25); }
    keyFace(g, () => roundPath(g, r, radius), r, (isDown ? L(1.5) : L(4)) * (g813 ? 1.4 : up), 170, upper, lower, r.x + radius, r.x + r.w - radius, 80);
    if (k.style === 4) {
      let mark = r;
      if (k.label === "(=)") {
        keyText(g, "(=)", { x: r.x, y: r.y + r.h * 0.06, w: r.w, h: r.h * 0.22 }, L(19), [246, 246, 242], { bold: true }, LATIN);
        mark = LTRB(r.x, r.y + r.h * 0.25, r.x + r.w, r.y + r.h);
      }
      pen(g, [240, 240, 236], L(g813 ? 3.6 : lay.family === "G815" ? 3.1 : 2.6)); g.lineJoin = "round";
      polyline(g, arrowPoints(PAD_MARK, (dx, dy) => [mark.x + dx / 48 * mark.w, mark.y + dy / 83 * mark.h]), true);
      return;
    }
    if (darkKeys(lay) && [2, 5, 11].includes(k.style)) {
      /** @type {Color} */
      const name = model === "PC-G820" ? (k.style === 2 ? [240, 240, 234] : k.style === 5 ? [244, 218, 216] : [92, 190, 182])
        : model === "PC-G830" ? (k.style === 2 ? [228, 172, 84] : k.style === 5 ? [234, 86, 102] : [84, 200, 132])
          : k.style === 2 ? [240, 222, 96] : k.style === 5 ? [242, 112, 124] : [52, 196, 140];
      keyText(g, k.label, r, g813 ? L(k.label.length > 4 ? 26 : 24) : L(k.label.length > 4 ? 21 : 20) * up, name, { bold: true }, NARROW);
      return;
    }
    if (k.style === 2 && g813) { keyText(g, k.label, r, L(k.label.length > 4 ? 27 : 25), [40, 34, 24], { bold: true }, NARROW); return; }
    if (k.style === 2 && goldE200(model)) { keyText(g, k.label, r, L(k.label.length > 4 ? 19 : 18), [40, 34, 24], { bold: true }, NARROW); return; }
    if (k.style === 9) { arrow(g, lay, k.label, r); return; }
    /** @type {Color} */ const ink = k.style === 2 ? [70, 56, 40] : k.style === 12 ? [132, 178, 246] : [246, 246, 242];
    const face = k.label.length >= 4 ? NARROW : LATIN;
    let size = k.style === 6 || k.style === 12 ? L(k.label.length > 2 ? 22 : k.label.length > 1 ? 25 : 32) : k.label.length === 1 ? L(k.style === 13 ? 26 : 24) : L(k.label.length > 3 ? 19 : 21);
    size *= up;
    const isSlanted = ["n!", "yˣ", "x²", "nPr", "π", "yˣ∧", "1/x"].includes(k.label);
    keyText(g, k.label, r, size, ink, { bold: true, italic: isSlanted }, face);
  }

  // ---- The whole picture ----
  /**
   * The case, its frame and the keys (DrawChrome without the symbols): what changes only with a key.
   * @param {CanvasRenderingContext2D} g in virtual units @param {Layout} lay @param {Set<string>} pressed
   */
  function drawCase(g, lay, pressed) {
    if (lay.family === "E200") bodyE200(g, lay);
    else if (lay.family === "G813") bodyG813(g, lay);
    else if (lay.family === "G815") bodyG815(g, lay);
    else bodyG850(g, lay);
    transportFrame(g, lay);
    for (const k of lay.keys) drawKey(g, lay, k, pressed.has(k.id));
  }
  /** The glass alone, square and out to the edges (DrawGlass). @param {CanvasRenderingContext2D} g @param {Layout} lay */
  function drawGlass(g, lay) {
    const r = lay.lcd;
    g.fillStyle = down(g, r, [198, 216, 184], [176, 198, 166]); g.fillRect(r.x, r.y, r.w, r.h);
  }
  /**
   * The symbols round the glass, lit or off (DrawSymbols).
   * @param {CanvasRenderingContext2D} g @param {Layout} lay @param {Set<string>} lit g850dbg's names @param {Color} [litColor] @param {Color} [offColor]
   */
  function drawSymbols(g, lay, lit, litColor = INK, offColor = GHOST) {
    const cap = lay.cap;
    for (const s of lay.legends) {
      const color = lit.has(s.name) ? litColor : offColor;
      if (s.boxed) {
        const left = s.left - cap * 0.3, height = cap * 1.7;
        g.fillStyle = css(color);
        g.fillRect(left, s.middle - height / 2, s.right - s.left + cap * 0.6, height);
        if (s.text === "BATT") g.fillRect(left - height * 0.1, s.middle - height * 0.2, height * 0.1 + 0.5, height * 0.4);
        lettering(g, s.text, s.left, s.right, s.middle - cap / 2, s.middle + cap / 2, GLASS, false);
      } else lettering(g, s.text, s.left, s.right, s.middle - cap / 2, s.middle + cap / 2, color, false);
    }
  }
  /** @type {HTMLCanvasElement | undefined} */
  let dotCanvas;
  /**
   * The dots (DrawLcd): packed, one dot a cell, or the real look, each dot apart, when the screen has a pixel or more a dot.
   * @param {CanvasRenderingContext2D} g in virtual units @param {Layout} lay @param {Uint8Array} pixels packed, 8 dots a byte, the top-left first
   * @param {number} width dots across @param {number} height dots down @param {boolean} real @param {number} scale screen pixels a virtual unit
   * @param {Uint8Array} [shade] with the afterimage (media/afterimage.js): the ink's opacity of each dot, 0-255, in place of the packed dots
   */
  function drawLcd(g, lay, pixels, width, height, real, scale, shade) {
    const d = lay.dots, rows = Math.min(height, lay.rows);
    const ink = shade
      ? (/** @type {number} */ x, /** @type {number} */ y) => shade[y * width + x] ?? 0
      : (/** @type {number} */ x, /** @type {number} */ y) => { const i = y * width + x; return ((pixels[i >> 3] ?? 0) >> (7 - (i & 7))) & 1 ? 255 : 0; };
    const gap = (/** @type {number} */ x, /** @type {number} */ y) => lay.gaps && (x % 6 === 5 || y % 8 === 7);
    if (real && d.w * scale >= width && d.h * scale >= rows) {
      // RealLcd: each dot 82% of its cell across and 86% down; the dots that are off show faintly.
      const cw = d.w / width, ch = d.h / rows, dw = cw * 0.82, dh = ch * 0.86;
      g.fillStyle = css([INK[0], INK[1], INK[2], 18]);
      for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) if (!gap(x, y) && ink(x, y) < 255) g.fillRect(d.x + x * cw, d.y + y * ch, dw, dh);
      g.fillStyle = css(INK);
      for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
        const a = gap(x, y) ? 0 : ink(x, y);
        if (a === 0) continue;
        // Grey (the afterimage) over the faint dot that is off.
        g.globalAlpha = a === 255 ? 1 : a / 255;
        g.fillRect(d.x + x * cw, d.y + y * ch, dw, dh);
      }
      g.globalAlpha = 1;
      return;
    }
    if (typeof document === "undefined") return;
    dotCanvas ??= document.createElement("canvas");
    if (dotCanvas.width !== width || dotCanvas.height !== rows) { dotCanvas.width = width; dotCanvas.height = rows; }
    const c = /** @type {CanvasRenderingContext2D} */ (dotCanvas.getContext("2d"));
    const image = c.createImageData(width, rows), data = image.data;
    for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = INK[0]; data[i + 1] = INK[1]; data[i + 2] = INK[2]; data[i + 3] = gap(x, y) ? 0 : ink(x, y);
    }
    c.putImageData(image, 0, 0);
    // The emulator draws into the region cut to whole units.
    g.save(); g.imageSmoothingEnabled = false;
    g.drawImage(dotCanvas, Math.trunc(d.x), Math.trunc(d.y), Math.trunc(d.w), Math.trunc(d.h));
    g.restore();
  }

  const api = { APPEARANCES, familyOf, layout, drawCase, drawGlass, drawSymbols, drawLcd, INK, GLASS };
  /** @type {any} */ (root).G850Pocket = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
