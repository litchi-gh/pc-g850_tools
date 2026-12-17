// @ts-check
// The LCD's afterimage in the emulator panel, from the shades g850dbg sends with each frame
// (0-255 a dot: the share of time it was lit, or of the LCD's scans of its row it was lit at).
// Written for this extension; the numbers of "real" are what the PC-G850 emulator's author
// measured on a PC-G850VS filmed at 120 frames a second (the emulator's docs, 6章「実機に近い残像」).
//   smooth: each dot goes to its share of time lit, darkening in 10 ms and fading in 20 ms.
//   real:   each dot has a state u that goes to the share of scans lit in 86 ms, both ways;
//           how dark it looks is u^p / (u^p + k (1 - u)^p), p = 2.06, k = 1.66 (lit half the
//           time looks about 0.36 dark), the ink and the glass mixed as light (not as sRGB numbers).
(function (root) {
  const SMOOTH_DARKEN = 0.010, SMOOTH_FADE = 0.020;
  const REAL_TAU = 0.086, REAL_P = 2.06, REAL_K = 1.66;
  // Closer than this to where it goes, a dot is there.
  const NEAR = 1 / 512;

  /** How dark a dot of state u (0-1) looks in "real" (0-1). @param {number} u */
  function darkness(u) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const a = Math.pow(u, REAL_P);
    return a / (a + REAL_K * Math.pow(1 - u, REAL_P));
  }

  /** @param {number} c 0-255 sRGB */
  const toLight = c => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  /** @param {number} l 0-1 light */
  const toSrgb = l => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055);

  /** How much light a colour gives (relative luminance, 0-1). @param {number[]} c [r, g, b] */
  const lightOf = c => 0.2126 * toLight(c[0]) + 0.7152 * toLight(c[1]) + 0.0722 * toLight(c[2]);

  /**
   * For "real": the ink's opacity (0-255) for each state u (index u * 255), so that the ink drawn
   * over the glass gives the light of the two mixed in the share darkness(u).
   * @param {number[]} ink [r, g, b] @param {number[]} glass [r, g, b]
   */
  function realTable(ink, glass) {
    const table = new Uint8Array(256);
    const lightGlass = lightOf(glass), lightInk = lightOf(ink);
    const top = toSrgb(lightGlass), bottom = toSrgb(lightInk);
    for (let i = 0; i < 256; i++) {
      const seen = toSrgb(lightGlass + (lightInk - lightGlass) * darkness(i / 255));
      table[i] = Math.round(Math.min(1, Math.max(0, (top - seen) / (top - bottom))) * 255);
    }
    return table;
  }

  /**
   * Moves each dot's level toward its target for dt seconds. Returns whether some dot is still on its way.
   * @param {Float32Array} level 0-1, changed @param {Float32Array} target 0-1 @param {number} dt seconds @param {"smooth" | "real"} mode
   */
  function step(level, target, dt, mode) {
    const darken = 1 - Math.exp(-dt / (mode === "real" ? REAL_TAU : SMOOTH_DARKEN));
    const fade = 1 - Math.exp(-dt / (mode === "real" ? REAL_TAU : SMOOTH_FADE));
    let moving = false;
    for (let i = 0; i < level.length; i++) {
      const t = target[i], l = level[i];
      if (l === t) continue;
      const next = l + (t - l) * (t > l ? darken : fade);
      if (Math.abs(t - next) < NEAR) level[i] = t;
      else { level[i] = next; moving = true; }
    }
    return moving;
  }

  /**
   * The ink's opacity of each dot (0-255) for drawing.
   * @param {Float32Array} level @param {"smooth" | "real"} mode @param {Uint8Array} table realTable's @param {Uint8Array} out
   */
  function shades(level, mode, table, out) {
    for (let i = 0; i < level.length; i++) {
      const v = Math.round(level[i] * 255);
      out[i] = mode === "real" ? table[v] : v;
    }
    return out;
  }

  const api = { darkness, realTable, step, shades };
  /** @type {any} */ (root).G850Afterimage = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
