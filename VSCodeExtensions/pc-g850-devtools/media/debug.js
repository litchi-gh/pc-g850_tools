// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/media/debug.js (2026-12-01) and made over for the PC-G850 (Z80).
// @ts-check
// The debug panel's page: what the PC-G850 emulator's debug window shows
// (Emulator/src/desktop/Debugger.cs, HexView.cs): the Z80, the memory map, the 64KB.
(function () {
  // The page's language is the extension's (<html lang>).
  const EN = document.documentElement.lang === "en";
  const L = (/** @type {string} */ ja, /** @type {string} */ en) => EN ? en : ja;
  // @ts-ignore given by VS Code
  const vscode = acquireVsCodeApi();
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const hex = (/** @type {number} */ n, /** @type {number} */ w) => n.toString(16).toUpperCase().padStart(w, "0");
  const saved = vscode.getState() ?? {};

  /** @type {any} */
  let registers;
  /** @type {any} */
  let pointers;
  let attached = false;
  let columns = saved.columns === 8 ? 8 : 16;
  let caret = -1, nibble = 0, pendingHigh = 0;
  /** @type {{address:number, data:Uint8Array}} */
  let memory = { address: 0, data: new Uint8Array(0) };
  /** @type {any[] | undefined} */
  let layout;

  // ---- The memory: 64KB, a row of 16 (or 8) bytes in groups of eight, each with its checksum ----
  const hexBox = $("hex"), spacer = $("hexSpacer"), rows = $("hexRows");
  const LINE = 18;
  const totalRows = () => 0x10000 / columns;
  const visibleRows = () => Math.max(1, Math.ceil(hexBox.clientHeight / LINE) + 1);
  const topRow = () => Math.min(totalRows() - 1, Math.floor(hexBox.scrollTop / LINE));
  const topAddress = () => topRow() * columns;
  function layoutHex() { spacer.style.height = `${totalRows() * LINE}px`; }
  const kindOf = (/** @type {number} */ a) => a >= 0x8000 ? "rom" : "ram";
  function areaName(/** @type {number} */ a) {
    if (a >= 0xc000) return L(`ROM（頁 ${registers?.PAGE ?? "?"}）`, `ROM (page ${registers?.PAGE ?? "?"})`);
    if (a >= 0x8000) return L("ROM（頁 0）", "ROM (page 0)");
    const region = layout?.find(r => a >= r.start && a < r.end);
    return region ? `RAM: ${region.name}` : "RAM";
  }
  function byteAt(/** @type {number} */ a) {
    const i = a - memory.address;
    return i >= 0 && i < memory.data.length ? memory.data[i] : undefined;
  }
  function renderHex() {
    rows.style.transform = `translateY(${topRow() * LINE}px)`;
    const html = [];
    const first = topAddress();
    for (let r = 0; r < visibleRows(); r++) {
      const row = first + r * columns;
      if (row >= 0x10000) break;
      let line = `<span class="addr">${hex(row, 4)}</span>  `;
      for (let g = 0; g < columns / 8; g++) {
        if (g > 0) line += "  - ";
        let sum = 0, known = true;
        for (let i = 0; i < 8; i++) {
          const a = row + g * 8 + i, b = byteAt(a);
          if (b === undefined) known = false; else sum += b;
          const text = b === undefined ? "··" : a === caret && nibble === 1 ? hex(pendingHigh, 1) + "_" : hex(b, 2);
          line += `<span class="b ${kindOf(a)}${a === caret ? " caret" : ""}" data-a="${a}">${text}</span>${i < 7 ? " " : ""}`;
        }
        line += ` : <span class="sum">${known ? hex(sum & 255, 2) : "··"}</span>`;
      }
      html.push(line);
    }
    rows.innerHTML = html.join("\n");
    const shown = caret >= 0 ? caret : first;
    $("region").textContent = `${hex(first, 4)}-${hex(Math.min(0xffff, first + visibleRows() * columns - 1), 4)}   ${areaName(first)}` +
      (caret >= 0 ? L(`   カーソル ${hex(caret, 4)} (${areaName(caret)})`, `   Caret ${hex(caret, 4)} (${areaName(caret)})`) : "");
    // Not while it is being typed in.
    if (document.activeElement !== $("address")) /** @type {HTMLInputElement} */ ($("address")).value = hex(shown, 4);
    markMap();
  }
  function jump(/** @type {number} */ address) {
    address &= 0xffff;
    caret = address; nibble = 0;
    hexBox.scrollTop = Math.floor(address / columns) * LINE;
    renderHex();
    request(true);
  }
  hexBox.addEventListener("scroll", () => { renderHex(); request(false); });
  rows.addEventListener("mousedown", e => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (!t.dataset.a) return;
    caret = Number(t.dataset.a); nibble = 0;
    hexBox.focus(); renderHex();
  });
  hexBox.addEventListener("keydown", e => {
    if (caret < 0) return;
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
    if (move !== undefined) {
      e.preventDefault(); caret = Math.max(0, Math.min(0xffff, caret + move)); nibble = 0;
      const row = Math.floor(caret / columns);
      if (row < topRow()) hexBox.scrollTop = row * LINE;
      else if (row >= topRow() + visibleRows() - 1) hexBox.scrollTop = (row - visibleRows() + 2) * LINE;
      renderHex(); return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || !/^[0-9a-fA-F]$/.test(e.key)) return;
    e.preventDefault();
    const digit = parseInt(e.key, 16);
    if (kindOf(caret) !== "ram") { note(L(`${hex(caret, 4)} は RAM ではないため書き換えられません。`, `${hex(caret, 4)} is not RAM and cannot be changed.`)); return; }
    if (nibble === 0) { pendingHigh = digit; nibble = 1; renderHex(); return; }
    const value = pendingHigh << 4 | digit;
    const i = caret - memory.address;
    if (i >= 0 && i < memory.data.length) memory.data[i] = value;
    vscode.postMessage({ type: "write", address: caret, value });
    nibble = 0; caret = Math.min(0xffff, caret + 1);
    renderHex();
  });

  // ---- The memory map: a bar of the 64KB, widths by size with a floor ----
  const COLORS = {
    light: { program: "#0067c0", variables: "#00998f", files: "#6e6ea0", free: "#e8e8e8", work: "#a082c8", machinecode: "#e66e0a", system: "#787878", rom: "#3c3c96" },
    dark: { program: "#4ca0ff", variables: "#38c4ba", files: "#9696c8", free: "#3a3a3a", work: "#a082d2", machinecode: "#ff963c", system: "#6e6e6e", rom: "#6464c8" }
  };
  const KIND_NAMES = EN
    ? { system: "System", machinecode: "Machine code", files: "Files, TEXT", program: "BASIC program", free: "Free", variables: "Variables", work: "Work, stack", rom: "ROM" }
    : { system: "システム", machinecode: "機械語", files: "ファイル・TEXT", program: "BASIC のプログラム", free: "空き", variables: "変数", work: "ワーク・スタック", rom: "ROM" };
  const ORDER = ["system", "machinecode", "files", "program", "free", "variables", "work", "rom"];
  const dark = () => document.body.classList.contains("vscode-dark") || document.body.classList.contains("vscode-high-contrast");
  const size = (/** @type {number} */ n) => n >= 1024 ? (n % 1024 === 0 ? `${n / 1024}KB` : `${(n / 1024).toFixed(1)}KB`) : `${n}B`;
  function widths(/** @type {any[]} */ regions, /** @type {number} */ total) {
    const n = regions.length, min = 6, w = new Array(n).fill(0), small = new Array(n).fill(false);
    for (let pass = 0; pass < 4; pass++) {
      const big = regions.reduce((s, r, i) => small[i] ? s : s + (r.end - r.start), 0);
      const left = total - small.filter(Boolean).length * min;
      let changed = false;
      for (let i = 0; i < n; i++) {
        if (small[i]) { w[i] = min; continue; }
        w[i] = big > 0 ? left * (regions[i].end - regions[i].start) / big : 0;
        if (w[i] < min) { small[i] = true; changed = true; }
      }
      if (!changed) break;
    }
    return w;
  }
  function renderMap(/** @type {HTMLElement} */ box, /** @type {any[]} */ regions) {
    if (!regions.length) { box.hidden = true; return; }
    box.hidden = false;
    const palette = dark() ? COLORS.dark : COLORS.light;
    const total = Math.max(100, box.clientWidth - 2);
    const w = widths(regions, total);
    const escaped = (/** @type {string} */ t) => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
    const parts = regions.map((r, i) => {
      const label = `${r.name}  ${size(r.end - r.start)}`;
      const text = w[i] > label.length * 6.5 + 8 ? label : w[i] > r.name.length * 7 + 8 ? r.name : "";
      return `<div class="seg ${r.kind}" data-width="${w[i]}" data-color="${/** @type {any} */ (palette)[r.kind]}" data-start="${r.start}" title="${escaped(r.name)}\n${hex(r.start, 4)}〜${hex(r.end - 1, 4)}  (${(r.end - r.start).toString(16).toUpperCase()}h = ${(r.end - r.start).toLocaleString()} ${L("バイト", "bytes")})">${escaped(text)}</div>`;
    }).join("");
    const kinds = ORDER.filter(k => regions.some(r => r.kind === k));
    box.innerHTML = `<div class="bar">${parts}</div>` +
      `<div class="ends"><span>0000</span><span class="marker"></span><span>FFFF</span></div>` +
      `<div class="legend">${kinds.map(k => `<span><i data-color="${/** @type {any} */ (palette)[k]}"></i>${/** @type {any} */ (KIND_NAMES)[k]}</span>`).join("")}</div>`;
    // The page's policy lets no style="" through: they are set here.
    for (const e of /** @type {NodeListOf<HTMLElement>} */ (box.querySelectorAll("[data-color]"))) {
      e.style.backgroundColor = e.dataset.color ?? "";
      if (e.dataset.width) e.style.width = `${e.dataset.width}px`;
    }
    box.dataset.regions = JSON.stringify(regions.map((r, i) => [r.start, r.end, w[i]]));
    for (const seg of box.querySelectorAll(".seg")) seg.addEventListener("click", () => jump(Number(/** @type {HTMLElement} */ (seg).dataset.start)));
  }
  function markMap() {
    const at = caret >= 0 ? caret : topAddress(), box = $("ramMap");
    const marker = /** @type {HTMLElement | null} */ (box.querySelector(".marker"));
    if (!marker || !box.dataset.regions) return;
    let x = 0, found = -1;
    for (const [s, e, w] of JSON.parse(box.dataset.regions)) { if (at >= s && at < e) { found = x + w * (at - s) / Math.max(1, e - s); break; } x += w; }
    marker.style.display = found < 0 ? "none" : "block";
    marker.style.left = `${found}px`;
  }

  // ---- CPU ----
  const FLAGS = /** @type {Array<[string, number]>} */ ([["CY", 0x01], ["Z", 0x40], ["S", 0x80], ["PV", 0x04]]);
  function renderCpu(/** @type {any} */ r, /** @type {boolean} */ running) {
    const cells = [["A", hex(r.A, 2)], ["F", hex(r.F, 2)], ["B", hex(r.BC >> 8, 2)], ["C", hex(r.BC & 255, 2)], ["D", hex(r.DE >> 8, 2)], ["E", hex(r.DE & 255, 2)], ["H", hex(r.HL >> 8, 2)], ["L", hex(r.HL & 255, 2)],
      ["BC", hex(r.BC, 4)], ["DE", hex(r.DE, 4)], ["HL", hex(r.HL, 4)], ["IX", hex(r.IX, 4)], ["IY", hex(r.IY, 4)], ["SP", hex(r.SP, 4)], ["PC", hex(r.PC, 4)], ["I", hex(r.I, 2)],
      ["AF'", hex(r["AF'"], 4)], ["BC'", hex(r["BC'"], 4)], ["DE'", hex(r["DE'"], 4)], ["HL'", hex(r["HL'"], 4)]];
    stopped = !running;
    if (!editingRegister) {
      const html = cells.map(([n, v]) => `<div class="tile" data-reg="${n}"${stopped ? ` title="${L("ダブルクリックで書き換え", "Double-click to change")}"` : ""}><span>${n}</span><b>${v}</b></div>`).join("");
      if (html !== shownRegisters) { shownRegisters = html; $("registers").innerHTML = html; }
    }
    const [text, cls] = r.off ? [L("電源OFF", "Power OFF"), "off"] : !running ? [L("停止中", "Stopped"), "stopped"] : r.halt ? ["HALT", "halt"] : [L("実行中", "Running"), "run"];
    $("badge").textContent = text; $("badge").className = "badge " + cls;
    $("cycles").textContent = L(`サイクル ${Number(r.cycles).toLocaleString()}　IFF1=${r.IFF1} IM=${r.IM} R=${hex(r.R, 2)} ROM 頁 ${r.PAGE}`, `Cycles ${Number(r.cycles).toLocaleString()}  IFF1=${r.IFF1} IM=${r.IM} R=${hex(r.R, 2)} ROM page ${r.PAGE}`);
    for (const [name, bit] of FLAGS) $("flag" + name).classList.toggle("on", (r.F & bit) !== 0);
    if (pointers) {
      const p = pointers;
      $("pointers").textContent = [
        L(`機械語（USER）  0100〜${hex(p.user - 1, 4)}   [7FFE]=${hex(p.user, 4)}`, `Machine code (USER) 0100-${hex(p.user - 1, 4)}   [7FFE]=${hex(p.user, 4)}`),
        L(`BASIC          ${hex(p.start + 1, 4)}〜${hex(p.end, 4)}   [79E1]=${hex(p.start, 4)} [79E3]=${hex(p.end, 4)}`, `BASIC program  ${hex(p.start + 1, 4)}-${hex(p.end, 4)}   [79E1]=${hex(p.start, 4)} [79E3]=${hex(p.end, 4)}`),
        L(`変数           ${hex(p.bottom, 4)}〜${hex(p.top - 1, 4)}   [79FC]=${hex(p.bottom, 4)}`, `Variables      ${hex(p.bottom, 4)}-${hex(p.top - 1, 4)}   [79FC]=${hex(p.bottom, 4)}`),
        L(`空き           ${Math.max(0, p.bottom - p.end - 1)} バイト`, `Free           ${Math.max(0, p.bottom - p.end - 1)} bytes`)
      ].join("\n");
    }
  }

  // ---- Changing registers (double-click) and flags, while stopped ----
  let stopped = false, editingRegister = false, shownRegisters = "";
  const whileStopped = () => note(L("レジスタは、止めているときに書き換えられます。", "Registers can be changed while stopped."));
  $("registers").addEventListener("dblclick", e => {
    const tile = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest(".tile"));
    if (!tile || editingRegister) return;
    if (!stopped) { whileStopped(); return; }
    const cell = /** @type {HTMLElement} */ (tile.querySelector("b"));
    const before = cell.textContent ?? "";
    editingRegister = true;
    const input = document.createElement("input");
    input.className = "regvalue";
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
      const text = input.value.trim();
      editingRegister = false;
      shownRegisters = "";
      cell.textContent = before;
      // The tiles are hexadecimal, so what is typed into them is too.
      if (set && text && text !== before) vscode.postMessage({ type: "register", name: tile.dataset.reg, text: /^[0-9A-Fa-f]+$/.test(text) ? "$" + text : text });
    };
    input.addEventListener("keydown", k => {
      if (k.isComposing) return;
      if (k.key === "Enter") { k.preventDefault(); finish(true); }
      else if (k.key === "Escape") { k.preventDefault(); finish(false); }
    });
    input.addEventListener("blur", () => finish(false));
  });
  for (const [name] of FLAGS) {
    $("flag" + name).addEventListener("dblclick", () => {
      if (!stopped) { whileStopped(); return; }
      vscode.postMessage({ type: "register", name, text: $("flag" + name).classList.contains("on") ? "0" : "1" });
    });
  }

  // ---- Talking to the extension ----
  let ticks = 0, opened = false;
  function request(/** @type {boolean} */ withLayout) {
    if (!attached) return;
    vscode.postMessage({ type: "refresh", address: topAddress(), length: Math.min(0x10000 - topAddress(), visibleRows() * columns), layout: withLayout });
  }
  function note(/** @type {string} */ text) { $("note").textContent = text; }
  window.addEventListener("message", event => {
    const m = event.data;
    if (m.type === "machine") {
      attached = m.attached;
      if (!attached) { $("badge").textContent = L("マシンなし", "No machine"); $("badge").className = "badge off"; note(L("エミュレータのパネルかデバッグでマシンを動かすと、ここに表示します。", "Start a machine in the emulator panel or by debugging, and it shows here.")); }
      else request(true);
    } else if (m.type === "snapshot") {
      registers = m.registers; pointers = m.pointers;
      memory = { address: m.memory.address, data: Uint8Array.from(atob(m.memory.data), c => c.charCodeAt(0)) };
      renderCpu(m.registers, m.running);
      if (m.layout) { layout = m.layout; renderMap($("ramMap"), layout ?? []); }
      // Opened on the machine-code area.
      if (!opened) { opened = true; jump(0x100); return; }
      renderHex();
    } else if (m.type === "changed") request(false);
    else if (m.type === "note") note(m.text);
    else if (m.type === "jump") jump(m.address);
  });

  // ---- Bar ----
  for (const b of document.querySelectorAll("[data-jump]")) {
    b.addEventListener("click", () => {
      const j = /** @type {HTMLElement} */ (b).dataset.jump;
      if (j === "user") jump(0x100);
      else if (j === "basic") jump(pointers ? pointers.start + 1 : 0x100);
      else if (j === "rom") jump(0x8000);
      else if (registers) jump(registers[/** @type {string} */ (j)]);
    });
  }
  const address = /** @type {HTMLInputElement} */ ($("address"));
  address.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    const v = parseInt(address.value.trim().replace(/^(&H|0x|\$|&)/i, ""), 16);
    if (!Number.isNaN(v)) jump(v);
  });
  $("refresh").addEventListener("click", () => request(true));
  $("load").addEventListener("click", () => vscode.postMessage({ type: "bin", save: false, address: caret >= 0 ? caret : topAddress() }));
  $("save").addEventListener("click", () => vscode.postMessage({ type: "bin", save: true, address: caret >= 0 ? caret : topAddress() }));
  const columnBox = /** @type {HTMLSelectElement} */ ($("columns"));
  columnBox.value = String(columns);
  columnBox.addEventListener("change", () => {
    const keep = caret >= 0 ? caret : topAddress();
    columns = Number(columnBox.value) === 8 ? 8 : 16; saved.columns = columns; vscode.setState(saved);
    layoutHex(); jump(keep);
  });
  const live = /** @type {HTMLInputElement} */ ($("live"));
  setInterval(() => { if (live.checked && attached) request(++ticks % 4 === 0); }, 250);
  window.addEventListener("resize", () => { renderHex(); if (layout) renderMap($("ramMap"), layout); });

  layoutHex();
  renderHex();
  vscode.postMessage({ type: "ready" });
})();
