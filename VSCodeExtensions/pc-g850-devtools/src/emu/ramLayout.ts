// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/emu/ramLayout.ts (2026-12-01) and made over for the PC-G850 (Z80).
// How the 64KB the Z80 sees are laid out, read from the machine (docs/analysis/10_WORK_AREA.md §10.1):
// the RST entries, the machine-code area of the monitor's USER up to [7FFEh], the files and
// TEXT, the BASIC program from [79E1h] to [79E3h], the free space, the variables from [79FCh]
// up to 7700h (7800h on the older models), the fixed variables A-Z at 7800h, the ROM's work
// and stack, then the ROM: page 0 at 8000h and the page chosen at C000h.

import { L } from "../l10n";

export type RegionKind = "system" | "machinecode" | "files" | "program" | "free" | "variables" | "work" | "rom";
export interface Region { readonly start: number; readonly end: number; readonly kind: RegionKind; readonly name: string }

type Read = (address: number, length: number) => Promise<Uint8Array>;
const word = (b: Uint8Array, i: number): number => b[i] | b[i + 1] << 8;

/** The regions of the address space in order; RAM's from the pointers, "unknown" where they make no sense. */
export async function memoryLayout(read: Read, variableTop: number, page: number): Promise<Region[]> {
  const regions: Region[] = [{ start: 0, end: 0x100, kind: "system", name: L("RST の入口など", "RST entries ...") }];
  const user = word(await read(0x7ffe, 2), 0), basic = await read(0x79e1, 4), bottom = word(await read(0x79fc, 2), 0);
  const start = word(basic, 0), end = word(basic, 2);
  const ordered = user >= 0x100 && user <= start && start <= end && end < bottom && bottom <= variableTop;
  if (!ordered) regions.push({ start: 0x100, end: 0x7700, kind: "system", name: L("不明（RAM が初期化されていない）", "Unknown (RAM not set up)") });
  else {
    regions.push({ start: 0x100, end: user, kind: "machinecode", name: L("機械語（USER）", "Machine code (USER)") });
    regions.push({ start: user, end: start, kind: "files", name: L("ファイル・TEXT", "Files, TEXT") });
    regions.push({ start, end: end + 1, kind: "program", name: L("BASIC のプログラム", "BASIC program") });
    regions.push({ start: end + 1, end: bottom, kind: "free", name: L("空き", "Free") });
    regions.push({ start: bottom, end: variableTop, kind: "variables", name: L("変数", "Variables") });
  }
  if (variableTop < 0x7800) regions.push({ start: variableTop, end: 0x7800, kind: "work", name: L("ワーク", "Work") });
  regions.push({ start: 0x7800, end: 0x78d0, kind: "variables", name: L("固定変数 A〜Z", "Fixed variables A-Z") });
  regions.push({ start: 0x78d0, end: 0x8000, kind: "work", name: L("ワーク・スタック", "Work, stack") });
  regions.push({ start: 0x8000, end: 0xc000, kind: "rom", name: L("ROM 頁 0", "ROM page 0") });
  regions.push({ start: 0xc000, end: 0x10000, kind: "rom", name: L(`ROM 頁 ${page}`, `ROM page ${page}`) });
  return regions.filter(r => r.end > r.start);
}

/** What the bus has at an address. */
export function areaName(a: number, page: number): string {
  if (a >= 0xc000) return L(`ROM（頁 ${page}）`, `ROM (page ${page})`);
  if (a >= 0x8000) return L("ROM（頁 0）", "ROM (page 0)");
  return "RAM";
}
