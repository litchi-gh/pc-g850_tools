// For the tests: the dots of the LCD from a PNG that the emulator's command line saves
// (pokecom-g850 ... --png), and running that command line.
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { inflateSync } from "node:zlib";
import { HEIGHT, WIDTH } from "../lcd/lcdFile";

/** A PNG of 8-bit gray, RGB(A) or palette colours, as the brightness (0-255) of each pixel. */
export function readPng(file: Uint8Array): { width: number; height: number; light: Uint8Array } {
  const b = Buffer.from(file);
  let at = 8, width = 0, height = 0, depth = 0, kind = 0;
  const data: Buffer[] = [];
  let palette = Buffer.alloc(0);
  while (at < b.length) {
    const n = b.readUInt32BE(at), type = b.toString("ascii", at + 4, at + 8), body = b.subarray(at + 8, at + 8 + n);
    if (type === "IHDR") { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; kind = body[9]; }
    else if (type === "PLTE") palette = Buffer.from(body);
    else if (type === "IDAT") data.push(Buffer.from(body));
    at += 12 + n;
  }
  if (depth !== 8 || ![0, 2, 3, 6].includes(kind)) throw new Error(`PNG of depth ${depth}, colour type ${kind}`);
  const step = kind === 2 ? 3 : kind === 6 ? 4 : 1, raw = inflateSync(Buffer.concat(data)), row = width * step;
  const pixels = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const x = raw[y * (row + 1) + 1 + i];
      const a = i >= step ? pixels[y * row + i - step] : 0, up = y > 0 ? pixels[(y - 1) * row + i] : 0, c = y > 0 && i >= step ? pixels[(y - 1) * row + i - step] : 0;
      const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
      const pred = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][filter];
      pixels[y * row + i] = (x + pred) & 255;
    }
  }
  const light = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const rgb = kind === 3 ? palette.subarray(pixels[i] * 3, pixels[i] * 3 + 3) : kind === 0 ? [pixels[i], pixels[i], pixels[i]] : pixels.subarray(i * step, i * step + 3);
    light[i] = Math.round((rgb[0] + rgb[1] + rgb[2]) / 3);
  }
  return { width, height, light };
}

/** The dots (a byte a dot, 1 for on) of a PNG of the 144 x 48 screen at any whole scale. */
export function pngDots(file: Uint8Array): Uint8Array {
  const { width, height, light } = readPng(file);
  const scale = width / WIDTH;
  if (!Number.isInteger(scale) || height !== HEIGHT * scale) throw new Error(`PNG of ${width} x ${height}`);
  const middle = (light.reduce((a, b) => Math.max(a, b), 0) + light.reduce((a, b) => Math.min(a, b), 255)) / 2;
  return Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
    const x = i % WIDTH, y = Math.floor(i / WIDTH);
    return light[(y * scale + (scale >> 1)) * width + x * scale + (scale >> 1)] < middle ? 1 : 0;
  });
}

const extensionRoot = path.resolve(__dirname, "..", "..");
// The emulator is a folder of its own, beside pc-g850_tools.
const emulatorApp = path.resolve(extensionRoot, "..", "..", "..", "Emulator", "app");

/** The headless emulator and the ROM to use (POKECOM_G850 and POKECOM_G850_ROM, or the ones beside this repository). */
export const emulator = {
  exe: process.env.POKECOM_G850 ?? path.join(emulatorApp, process.platform === "win32" ? "pokecom-g850.exe" : "pokecom-g850"),
  rom: process.env.POKECOM_G850_ROM ?? path.join(emulatorApp, "rom", "PC-G850V.ROM")
};
export const emulatorAvailable = fs.existsSync(emulator.exe) && fs.existsSync(emulator.rom);

/** Runs the emulator's command line with the ROM; its output and exit code (3, still running, is no failure here). */
export function pokecom(args: readonly string[], cwd: string): { code: number; out: string } {
  try {
    return { code: 0, out: execFileSync(emulator.exe, [...args, "--rom", emulator.rom], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 120000 }) };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    if (typeof e.status !== "number") throw error;
    return { code: e.status, out: (e.stdout ?? "") + (e.stderr ?? "") };
  }
}
