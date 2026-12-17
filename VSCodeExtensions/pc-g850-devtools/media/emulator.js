// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/media/emulator.js (2026-12-01) and made over for the PC-G850 (Z80).
// @ts-check
// The emulator panel's page. The machine is drawn as the PC-G850 emulator draws it, by
// media/pocket.js (the case, the keys and the symbols of each appearance, in the emulator's
// virtual units, 400 high). The appearance comes from the extension (src/emu/appearance.ts).
// The LCD is 144 x 48 dots, or 144 x 32 on the char-cell glasses (PC-E200/E220, G813, G815),
// as the server's frames say.
(function () {
  // The page's language is the extension's (<html lang>). Lettering printed on the case stays as printed.
  const EN = document.documentElement.lang === "en";
  const L = (/** @type {string} */ ja, /** @type {string} */ en) => EN ? en : ja;
  // @ts-ignore acquireVsCodeApi is given by VS Code
  const vscode = acquireVsCodeApi();
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const saved = vscode.getState() ?? {};

  const Pocket = /** @type {any} */ (globalThis).G850Pocket;
  const Afterimage = /** @type {any} */ (globalThis).G850Afterimage;

  // ---- The case: the appearance (PC-G850V and the others) and its layout ----
  /** @typedef {{ id: string, label: string, x: number, y: number, w: number, h: number }} Key */
  let lay = Pocket.layout(saved.appearance ?? "PC-G850V");
  /** @type {Key[]} */
  let keys = lay.keys;
  /** @type {Set<string>} */
  const pressed = new Set();
  /** Shows another appearance: the keys, the glass and the width change with its family. */
  function setAppearance(/** @type {string} */ appearance) {
    if (appearance === lay.appearance) return;
    for (const id of [...pressed]) key(id, false);
    latched.clear(); pcDown.clear();
    lay = Pocket.layout(appearance);
    keys = lay.keys;
    saved.appearance = lay.appearance; vscode.setState(saved);
    resize();
  }

  // ---- The glass: dots and symbols ----
  let real = !!saved.real;
  let lcdWidth = 144, lcdHeight = 48;
  let pixels = new Uint8Array(lcdWidth * lcdHeight / 8);
  /** @type {Set<string>} */
  let symbols = new Set();

  // ---- The afterimage (media/afterimage.js): chosen in the bar, and the one the machine can give ----
  /** @type {"none" | "smooth" | "real"} */
  let afterimage = saved.afterimage === "none" || saved.afterimage === "real" ? saved.afterimage : "smooth";
  /** @type {"none" | "smooth" | "real"} */
  let lcdMode = "none";
  // Each dot: where it goes (0-1, from the frames), where it is, and the ink drawn.
  let target = new Float32Array(lcdWidth * lcdHeight), level = new Float32Array(lcdWidth * lcdHeight);
  let shade = new Uint8Array(lcdWidth * lcdHeight);
  const realTable = Afterimage.realTable(Pocket.INK, Pocket.GLASS);
  // When the levels were last moved (seconds), or -1: they start where they go.
  let levelAt = -1;
  function setTarget(/** @type {string | undefined} */ shades) {
    const count = lcdWidth * lcdHeight;
    if (target.length !== count) { target = new Float32Array(count); level = new Float32Array(count); shade = new Uint8Array(count); levelAt = -1; }
    if (shades) {
      const bytes = atob(shades);
      for (let i = 0; i < count; i++) target[i] = (bytes.charCodeAt(i) || 0) / 255;
    } else for (let i = 0; i < count; i++) target[i] = (pixels[i >> 3] >> (7 - (i & 7))) & 1;
  }
  /** Moves the dots on to now; whether they are still on their way. */
  function settle() {
    const now = performance.now() / 1000;
    let moving = false;
    if (levelAt < 0) level.set(target);
    else moving = Afterimage.step(level, target, Math.min(now - levelAt, 1), lcdMode);
    levelAt = now;
    Afterimage.shades(level, lcdMode, realTable, shade);
    return moving;
  }

  // ---- What is shown: the whole case, or the glass alone ----
  // The screen only unless the body was chosen in this panel.
  let view = saved.view === "body" ? "body" : "screen";
  function viewArea() { return view === "screen" ? lay.lcd : { x: 0, y: 0, w: lay.width, h: lay.height }; }

  // ---- Putting it on the page ----
  const device = /** @type {HTMLCanvasElement} */ ($("device"));
  const g = /** @type {CanvasRenderingContext2D} */ (device.getContext("2d"));
  const chrome = document.createElement("canvas");
  const chromeG = /** @type {CanvasRenderingContext2D} */ (chrome.getContext("2d"));
  let scale = 1;
  let chromeDirty = true;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const area = viewArea();
    device.style.aspectRatio = `${area.w} / ${area.h}`;
    const cssWidth = Math.max(240, device.clientWidth);
    scale = cssWidth * ratio / area.w;
    const w = Math.round(area.w * scale), h = Math.round(area.h * scale);
    if (device.width !== w || device.height !== h) {
      device.width = w; device.height = h; chrome.width = w; chrome.height = h;
    }
    chromeDirty = true;
    paint();
  }

  function paint() {
    if (chromeDirty) {
      chromeG.setTransform(1, 0, 0, 1, 0, 0);
      chromeG.clearRect(0, 0, chrome.width, chrome.height);
      const area = viewArea();
      chromeG.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
      if (view === "screen") Pocket.drawGlass(chromeG, lay);
      else Pocket.drawCase(chromeG, lay, pressed);
      chromeDirty = false;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, device.width, device.height);
    g.drawImage(chrome, 0, 0);
    const area = viewArea();
    g.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
    Pocket.drawSymbols(g, lay, symbols);
    let moving = false;
    if (lcdMode === "none") Pocket.drawLcd(g, lay, pixels, lcdWidth, lcdHeight, real, scale);
    else { moving = settle(); Pocket.drawLcd(g, lay, pixels, lcdWidth, lcdHeight, real, scale, shade); }
    // The afterimage goes on fading (or darkening) after the frames stop.
    if (moving) schedule();
  }
  let painting = false;
  const schedule = () => { if (painting) return; painting = true; requestAnimationFrame(() => { painting = false; paint(); }); };
  new ResizeObserver(resize).observe(device);

  // ---- Keys: the mouse on the case, and the PC's keyboard ----
  /** @type {Set<string>} */
  const latched = new Set();
  const MODIFIERS = new Set(["SHIFT"]);
  function key(/** @type {string} */ name, /** @type {boolean} */ down) {
    vscode.postMessage({ type: "key", name, down });
    if (down ? !pressed.has(name) : pressed.has(name)) {
      if (down) pressed.add(name); else pressed.delete(name);
      chromeDirty = true; schedule();
    }
  }
  function keyAt(/** @type {PointerEvent} */ e) {
    if (view === "screen") return undefined;
    const r = device.getBoundingClientRect(), area = viewArea();
    const x = area.x + (e.clientX - r.left) * area.w / r.width, y = area.y + (e.clientY - r.top) * area.h / r.height;
    return keys.find(k => x >= k.x && x < k.x + k.w && y >= k.y && y < k.y + k.h);
  }
  /** @type {string | undefined} */
  let mouseKey;
  device.addEventListener("pointermove", e => { device.style.cursor = keyAt(e) ? "pointer" : "default"; });
  device.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    const k = keyAt(e);
    device.focus();
    if (!k) return;
    e.preventDefault();
    if (k.id === "RESET") { vscode.postMessage({ type: "control", action: "reset" }); return; }
    // Clicked, SHIFT stays down for the next key, as in the emulator.
    if (MODIFIERS.has(k.id)) {
      if (latched.has(k.id)) { latched.delete(k.id); key(k.id, false); } else { latched.add(k.id); key(k.id, true); }
      return;
    }
    device.setPointerCapture(e.pointerId);
    mouseKey = k.id;
    key(k.id, true);
  });
  const mouseUp = () => {
    if (!mouseKey) return;
    key(mouseKey, false);
    mouseKey = undefined;
    for (const m of latched) key(m, false);
    latched.clear();
  };
  device.addEventListener("pointerup", mouseUp);
  device.addEventListener("pointercancel", mouseUp);

  /** @type {Record<string, string>} */
  const SPECIAL = {
    Enter: "ENTER", Backspace: "BS", Insert: "INS", Tab: "TAB",
    ArrowUp: "UP", ArrowDown: "DOWN", ArrowLeft: "LEFT", ArrowRight: "RIGHT",
    Escape: "ON/BRK", F1: "BASIC", F2: "TEXT", F3: "CLS", F4: "2ndF"
  };
  /** @type {Set<string>} */
  const pcDown = new Set();
  device.addEventListener("keydown", e => {
    const special = SPECIAL[e.key];
    if (special) {
      e.preventDefault();
      if (!e.repeat && !pcDown.has(special)) { pcDown.add(special); key(special, true); }
      return;
    }
    if (e.key.length === 1 && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (!e.repeat) vscode.postMessage({ type: "type", text: e.key });
    }
  });
  device.addEventListener("keyup", e => {
    const special = SPECIAL[e.key];
    if (special && pcDown.delete(special)) { e.preventDefault(); key(special, false); }
  });
  device.addEventListener("blur", () => { for (const k of pcDown) key(k, false); pcDown.clear(); });

  // ---- Bar ----
  let running = false;
  $("run").addEventListener("click", () => vscode.postMessage({ type: "control", action: running ? "pause" : "continue" }));
  $("reset").addEventListener("click", () => vscode.postMessage({ type: "control", action: "reset" }));
  $("copy").addEventListener("click", () => vscode.postMessage({ type: "control", action: "copy" }));
  $("debugger").addEventListener("click", () => vscode.postMessage({ type: "control", action: "debugger" }));
  $("start").addEventListener("click", () => vscode.postMessage({ type: "control", action: "start" }));
  const speed = /** @type {HTMLSelectElement} */ ($("speed"));
  speed.addEventListener("change", () => vscode.postMessage({ type: "control", action: "speed", value: Number(speed.value) }));
  const viewBox = /** @type {HTMLSelectElement} */ ($("view"));
  viewBox.value = view;
  viewBox.addEventListener("change", () => { view = viewBox.value === "screen" ? "screen" : "body"; saved.view = view; vscode.setState(saved); resize(); });
  const realBox = /** @type {HTMLInputElement} */ ($("real"));
  realBox.checked = real;
  realBox.addEventListener("change", () => { real = realBox.checked; saved.real = real; vscode.setState(saved); schedule(); });
  const afterimageBox = /** @type {HTMLSelectElement} */ ($("afterimage"));
  afterimageBox.value = afterimage;
  afterimageBox.addEventListener("change", () => {
    afterimage = afterimageBox.value === "none" || afterimageBox.value === "real" ? afterimageBox.value : "smooth";
    saved.afterimage = afterimage; vscode.setState(saved);
    vscode.postMessage({ type: "lcd", mode: afterimage });
  });
  const text = /** @type {HTMLTextAreaElement} */ ($("text"));
  $("send").addEventListener("click", () => {
    if (!text.value) return;
    vscode.postMessage({ type: "type", text: text.value.endsWith("\n") ? text.value : text.value + "\n" });
    text.value = "";
  });
  text.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("send").click(); } });

  window.addEventListener("message", event => {
    const m = event.data;
    if (m.type === "frame") {
      pixels = Uint8Array.from(atob(m.pixels), c => c.charCodeAt(0));
      if (m.width) lcdWidth = m.width;
      if (m.height) lcdHeight = m.height;
      symbols = new Set(m.symbols ?? []);
      setTarget(m.shades);
      schedule();
    } else if (m.type === "lcd") {
      // The one in use: what was chosen, unless this machine's core cannot give it.
      const modes = Array.isArray(m.modes) ? m.modes : ["none"];
      for (const option of Array.from(afterimageBox.options)) option.disabled = !modes.includes(option.value);
      afterimageBox.value = m.mode;
      if (m.mode !== lcdMode) { lcdMode = m.mode; levelAt = -1; setTarget(undefined); schedule(); }
    } else if (m.type === "state") {
      running = !!m.running;
      if (m.speed !== undefined) /** @type {HTMLSelectElement} */ ($("speed")).value = String(m.speed);
      if (m.appearance) setAppearance(m.appearance);
      $("title").textContent = m.title ?? "PC-G850";
      $("status").textContent = m.attached ? (m.pausing ? L("次の行で停止します（もう一度押すとすぐ停止）", "Stopping at the next line (press again to stop at once)") : running ? L("実行中", "Running") : (m.message ?? L("停止中", "Stopped"))) : "";
      $("status").className = "status " + (running ? "running" : "stopped");
      $("run").textContent = running ? L("⏸ 一時停止", "⏸ Pause") : L("▶ 実行", "▶ Run");
      $("empty").hidden = !!m.attached;
      for (const id of ["run", "reset", "copy", "send"]) /** @type {HTMLButtonElement} */ ($(id)).disabled = !m.attached;
      attached = !!m.attached;
    } else if (m.type === "watches") {
      watches = Array.isArray(m.list) ? m.list : [];
      renderWatches([]);
    } else if (m.type === "inspection") {
      waiting = false;
      can = m.can ?? {};
      renderVariables(m.groups ?? []);
      renderWatches(m.watches ?? []);
    } else if (m.type === "edited") {
      showNote(m.error ?? "", !!m.error);
      poll();
    }
  });

  // ---- Variables and watches: read from the machine as it runs ----
  let attached = false, waiting = false;
  /** @type {string[]} */
  let watches = [];
  // Which groups and arrays are open, kept across the refreshes.
  /** @type {Set<string>} */
  const open = new Set(saved.open ?? ["basic"]);
  const escape = (/** @type {string} */ s) => s.replace(/[&<>"]/g, c => /** @type {Record<string,string>} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[c]);
  const showBox = /** @type {HTMLInputElement} */ ($("showInspect"));
  showBox.checked = saved.inspect !== false;
  const applyShow = () => { $("inspect").hidden = !showBox.checked; };
  applyShow();
  showBox.addEventListener("change", () => { saved.inspect = showBox.checked; vscode.setState(saved); applyShow(); });

  function valueHtml(/** @type {string} */ value, /** @type {string | undefined} */ edit, /** @type {string} */ target) {
    if (!edit) return `<span class="value">${escape(value)}</span>`;
    return `<span class="value edit" data-kind="${edit}" data-target="${escape(target)}"${can[edit] ? ` title="${L("ダブルクリックで書き換え", "Double-click to change")}"` : ""}>${escape(value)}</span>`;
  }
  /** @param {any[]} rows @param {string} path */
  function rowsHtml(rows, path) {
    return rows.map(r => {
      if (!r.children) return `<div class="row"><span class="name">${escape(r.name)}</span>${valueHtml(r.value, r.edit, r.target ?? r.name)}</div>`;
      const key = path + "/" + r.name;
      return `<details data-key="${escape(key)}"${open.has(key) ? " open" : ""}><summary><span class="name">${escape(r.name)}</span><span class="value">${escape(r.value)}</span></summary>${rowsHtml(r.children, key)}</details>`;
    }).join("");
  }
  /** @param {any[]} groups */
  function renderVariables(groups) {
    // Not under a value being typed; and not when nothing changed (a double click,
    // or text being selected, is not cut short).
    if (editing) return;
    const box = $("vars");
    const scroll = box.scrollTop;
    const html = groups.map(g => {
      const id = g.id ?? g.title;
      const isOpen = open.has(id) || (!g.closed && !saved.touched?.includes(id));
      return `<details class="group" data-key="${escape(id)}"${isOpen ? " open" : ""}><summary>${escape(g.title)}</summary>${rowsHtml(g.rows, id)}</details>`;
    }).join("");
    if (html === shownVariables) return;
    shownVariables = html;
    box.innerHTML = html;
    box.scrollTop = scroll;
  }

  // ---- Changing a value: double-click it, Enter sets it, Esc does not ----
  /** @type {Record<string, boolean>} */
  let can = {};
  let editing = false, shownVariables = "", shownWatches = "";
  /** @type {Record<string, () => string>} */
  const WHY_NOT = {
    basic: () => L("変数は、BASIC のデバッグ中に、ブレークポイント・ステップ・一時停止で止めると書き換えられます。", "Variables can be changed while a BASIC program being debugged is stopped at the start of a line."),
    asm: () => L("レジスタとフラグは、止めているときに書き換えられます（BASIC のデバッグ中を除きます）。", "Registers and flags can be changed while stopped (not while debugging BASIC)."),
    memory: () => L("メモリは、止めているときに書き換えられます。", "Memory can be changed while stopped.")
  };
  function showNote(/** @type {string} */ text, error = false) {
    $("varsNote").textContent = text;
    $("varsNote").classList.toggle("error", error);
  }
  $("inspect").addEventListener("dblclick", e => {
    const cell = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest(".value.edit"));
    if (!cell || editing) return;
    const kind = cell.dataset.kind ?? "", target = cell.dataset.target;
    if (!can[kind]) { showNote(WHY_NOT[kind]?.() ?? ""); return; }
    editing = true;
    showNote("");
    const shown = cell.textContent ?? "";
    // "0106h: 03 04" is typed over as 03 04, "0307h（775）  @0106" as 0307h.
    const before = kind === "basic" ? shown : shown.replace(/^[0-9A-F]{4}h: /, "").replace(/\s*[（(].*$/, "");
    const input = document.createElement("input");
    input.className = "valueinput";
    input.spellcheck = false;
    input.value = before;
    cell.textContent = "";
    cell.appendChild(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (/** @type {boolean} */ set) => {
      if (done) return;
      done = true;
      const text = input.value;
      editing = false;
      shownVariables = shownWatches = "";
      cell.textContent = shown;
      if (set && text !== before) vscode.postMessage({ type: "set", kind, target, text });
    };
    input.addEventListener("keydown", k => {
      if (k.isComposing) return;
      if (k.key === "Enter") { k.preventDefault(); finish(true); }
      else if (k.key === "Escape") { k.preventDefault(); finish(false); }
    });
    input.addEventListener("blur", () => finish(false));
  });
  // A group or array opened or closed by hand stays so.
  $("vars").addEventListener("toggle", e => {
    const d = /** @type {HTMLDetailsElement} */ (e.target);
    const key = d.dataset.key ?? "";
    if (d.open) open.add(key); else open.delete(key);
    saved.open = [...open];
    saved.touched = [...new Set([...(saved.touched ?? []), key])];
    vscode.setState(saved);
  }, true);

  /** @param {any[]} values */
  function renderWatches(values) {
    if (editing) return;
    const html = watches.map((w, i) => {
      const v = values.find(x => x.expression === w);
      const value = !v ? `<span class="value">…</span>` : v.error ? `<span class="value"><span class="error">${escape(v.error)}</span></span>` : valueHtml(v.value, v.edit, w);
      return `<div class="row"><span class="name">${escape(w)}</span>${value}<button class="remove" data-i="${i}" title="${L("削除", "Remove")}">×</button></div>`;
    }).join("") || `<div class="hint">${L("式を下の欄に入れて Enter で追加します。", "Type an expression below and press Enter to add it.")}</div>`;
    if (html === shownWatches) return;
    shownWatches = html;
    $("watchList").innerHTML = html;
  }
  $("watchList").addEventListener("click", e => {
    const b = /** @type {HTMLElement} */ (e.target);
    if (!b.classList.contains("remove")) return;
    watches.splice(Number(b.dataset.i), 1);
    vscode.postMessage({ type: "watches", list: watches });
    renderWatches([]);
    poll();
  });
  const watchInput = /** @type {HTMLInputElement} */ ($("watchInput"));
  watchInput.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !watchInput.value.trim()) return;
    watches.push(watchInput.value.trim());
    watchInput.value = "";
    vscode.postMessage({ type: "watches", list: watches });
    renderWatches([]);
    poll();
  });
  function poll() {
    if (!attached || !showBox.checked || waiting || document.visibilityState !== "visible") return;
    waiting = true;
    vscode.postMessage({ type: "inspect", watches });
    // An answer that never comes (the machine went away) does not stop the polling.
    setTimeout(() => { waiting = false; }, 3000);
  }
  setInterval(poll, 500);

  resize();
  vscode.postMessage({ type: "ready", lcd: afterimage });
  device.focus();
})();
