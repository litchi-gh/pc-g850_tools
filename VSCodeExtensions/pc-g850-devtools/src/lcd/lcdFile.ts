// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/lcd/lcdFile.ts (2026-12-01) and made over for the PC-G850 (Z80).
// Pictures of the 144 x 48 LCD of the PC-G850 series in files:
// - .lcd, 864 bytes: the 6 rows of the screen, top to bottom, each 144 bytes, one for each
//   column left to right; a byte is 8 dots down, bit 0 at the top. It is what the LCD's
//   display RAM has for the screen: a row is a page of the display RAM (port 40h, Bn) and a
//   byte the data of a column (port 41h), with the start line at a page's top. So a row is
//   what WRPSTR (BFD0h) writes with HL at row * 144, B = 144, D = row, E = 0. The 2 pages the
//   screen does not show and the column of the symbols (144) are not in the file.
// - .pixels, 6912 bytes: a byte a dot, row by row, 0 for off.
export const WIDTH = 144;
export const HEIGHT = 48;
/** Rows of 8 dots (the 6 lines of text). */
export const ROWS = HEIGHT / 8;
export const LCD_BYTES = WIDTH * ROWS;

export type LcdFormat = "lcd" | "pixels";

export interface DotPlace {
  /** The row of 8 dots (0-5): the line of text, a page of the display RAM. */
  readonly row: number;
  readonly column: number;
  readonly bit: number;
  /** Byte in a .lcd file. */
  readonly offset: number;
}

/** Where a dot is in a .lcd file. */
export function dotPlace(x: number, y: number): DotPlace {
  const row = y >> 3;
  return { row, column: x, bit: y & 7, offset: row * WIDTH + x };
}

/** The dots of a file, one byte each (0 or 1), by its size; undefined when it is neither. */
export function decodeLcd(bytes: Uint8Array): { format: LcdFormat; dots: Uint8Array } | undefined {
  const dots = new Uint8Array(WIDTH * HEIGHT);
  if (bytes.length === LCD_BYTES) {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const p = dotPlace(x, y);
        dots[y * WIDTH + x] = (bytes[p.offset] >> p.bit) & 1;
      }
    }
    return { format: "lcd", dots };
  }
  if (bytes.length === dots.length) return { format: "pixels", dots: dots.map((_, i) => (bytes[i] ? 1 : 0)) };
  return undefined;
}

/** The .lcd file of a picture (a byte a dot, 0 for off). Every bit is a dot, so nothing of a file before is kept. */
export function encodeLcd(dots: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(LCD_BYTES);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const p = dotPlace(x, y);
      if (dots[y * WIDTH + x]) bytes[p.offset] |= 1 << p.bit;
    }
  }
  return bytes;
}

/** The .pixels file of a picture; dots that were on keep the value they had in `base`. */
export function encodePixels(dots: Uint8Array, base?: Uint8Array): Uint8Array {
  const old = base?.length === dots.length ? base : undefined;
  const on = old?.find(b => b !== 0) ?? 1;
  return Uint8Array.from(dots, (d, i) => (d ? old?.[i] || on : 0));
}

export function encode(format: LcdFormat, dots: Uint8Array, base?: Uint8Array): Uint8Array {
  return format === "lcd" ? encodeLcd(dots) : encodePixels(dots, base);
}

/** Whether two pictures are the same. */
export function sameDots(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** The other of "name.lcd" and "name.pixels", with the case of the extension kept simple. */
export function partnerPath(path: string): { path: string; format: LcdFormat } | undefined {
  const m = /^(.*)\.(lcd|pixels)$/i.exec(path);
  if (!m) return undefined;
  return m[2].toLowerCase() === "lcd" ? { path: m[1] + ".pixels", format: "pixels" } : { path: m[1] + ".lcd", format: "lcd" };
}

/** What a file is by its name. */
export function formatOf(path: string): LcdFormat {
  return /\.pixels$/i.test(path) ? "pixels" : "lcd";
}
