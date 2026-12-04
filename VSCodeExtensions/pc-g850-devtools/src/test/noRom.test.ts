// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/noRom.test.ts (2026-12-02) and made over for the PC-G850 (Z80).
// The debug server and the emulator's core without a ROM of a real machine: a stand-in ROM
// that only loops. For systems where no ROM is at hand.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { EmulatorClient } from "../emu/client";
import { Program } from "../emu/program";
import { core, server } from "./places";

const available = process.platform === "win32" && [server, core].every(f => fs.existsSync(f));
const host = { readText: () => undefined, readBinary: () => undefined };

describe("the machine without a ROM", { skip: available ? false : "g850dbg (npm run build:server) or the emulator's core not found" }, () => {
  let client: EmulatorClient, folder: string;
  before(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "g850norom-ロム-"));
    // 22 pages of JR to itself (18h FEh): whatever runs ends up going round on the spot, with no interrupts.
    const rom = Buffer.alloc(22 * 0x4000);
    for (let i = 0; i < rom.length; i += 2) rom.set([0x18, 0xfe], i);
    fs.writeFileSync(path.join(folder, "blank.rom"), rom);
    client = new EmulatorClient({ server, core });
    const info = await client.open(path.join(folder, "blank.rom"));
    assert.deepEqual([info.width, info.height, info.pages], [144, 48, 22]);
    await client.run(10000);
    // The stack, which a ROM would have set.
    await client.setRegister("SP", 0x7f00);
  });
  after(() => { client?.dispose(); fs.rmSync(folder, { recursive: true, force: true }); });

  const call = async (source: string, registers: Record<string, number> = {}) => {
    const program = Program.build(path.join(folder, "t.asm"), "        ORG 0100H\n" + source + "        END\n", { host });
    assert.deepEqual(program.errors, []);
    await client.write(program.origin, program.binary);
    await client.call(program.resolve("start")!, registers);
    return client.run(9000000);
  };

  it("runs machine code and gives its registers and memory", async () => {
    const r = await call("start:  XOR A\n        LD B,10\nloop:   ADD A,B\n        DJNZ loop\n        LD (0180H),A\n        RET\n");
    assert.equal(r.reason, "return");
    assert.equal(r.registers!.A, 55);
    assert.equal((await client.read(0x180, 1))[0], 55);
    await client.write(0x190, Uint8Array.of(0x12, 0x34));
    const s = await call("start:  LD A,(HL)\n        INC HL\n        LD E,(HL)\n        LD D,A\n        RET\n", { HL: 0x190 });
    assert.equal(s.registers!.DE, 0x1234);
  });

  it("stops at breakpoints, steps and disassembles", async () => {
    const program = Program.build(path.join(folder, "s.asm"), "        ORG 0100H\nstart:  LD A,1\nhere:   INC A\n        RET\n        END\n", { host });
    await client.write(program.origin, program.binary);
    await client.breakpoints([program.resolve("here")!]);
    await client.call(program.resolve("start")!);
    const r = await client.run(9000000);
    assert.deepEqual([r.reason, r.pc], ["breakpoint", program.resolve("here")]);
    await client.breakpoints([]);
    assert.match((await client.disassemble(program.resolve("here")!, 1))[0].text, /^INC\s+A$/);
    const done = await client.run(9000000);
    assert.deepEqual([done.reason, done.registers!.A], ["return", 2]);
  });

  it("gives the screen and keeps its state", async () => {
    const screen = await client.screen();
    assert.deepEqual([screen.width, screen.height], [144, 48]);
    assert.ok(Buffer.from(screen.pixels, "base64").length > 0);
    await client.write(0x1a0, Uint8Array.of(0x5a));
    const state = await client.saveState();
    await client.write(0x1a0, Uint8Array.of(0));
    await client.loadState(state);
    assert.equal((await client.read(0x1a0, 1))[0], 0x5a);
  });

  it("gives up with a message for what is not a core, or not a ROM", async () => {
    const file = path.join(folder, "not.dll");
    fs.writeFileSync(file, "x");
    const broken = new EmulatorClient({ server, core: file });
    await assert.rejects(broken.registers());
    broken.dispose();
    fs.writeFileSync(path.join(folder, "short.rom"), Buffer.alloc(1000));
    const other = new EmulatorClient({ server, core });
    await assert.rejects(other.open(path.join(folder, "short.rom")), /16KB/);
    other.dispose();
  });
});
