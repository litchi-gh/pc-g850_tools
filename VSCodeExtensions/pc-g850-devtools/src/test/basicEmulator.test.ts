// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/basicEmulator.test.ts (2026-12-01) and made over for the PC-G850 (Z80).
// BASIC debugging on real ROMs (skipped without the server, core and ROMs; see src/test/places.ts).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import { BASIC_HELP } from "../basic/help";
import { pcG850Dialect } from "../dialects/pcG850";
import { buildProgram, findVariable, romKeywords, tokenize } from "../emu/basic";
import { BasicSession } from "../emu/basicSession";
import { EmulatorClient, Stopped } from "../emu/client";
import { Inspector } from "../emu/inspector";
import { startMachine } from "../emu/prepare";
import { core, e220Rom, rom as oneRom, romFolder, server, skipReason } from "./places";

const PROGRAM = [
  "10 A=0:B$=\"HI\"",
  "20 FOR I=1 TO 3",
  "30 A=A+I",
  "40 NEXT I",
  "50 GOSUB 100",
  "60 C=0",
  "65 C=C+1:IF C<3 THEN 65",
  "70 DIM P(2):P(1)=A:END",
  "100 A=A*2:IF A>0 THEN 110",
  "105 A=999",
  "110 RETURN"
].join("\r\n");

function nextStop(client: EmulatorClient): Promise<Stopped> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no stop")), 20000);
    client.once("stopped", (s: Stopped) => { clearTimeout(timer); resolve(s); });
  });
}

describe("BASIC programs in the machine's form", () => {
  it("are as the ROM makes them of typed lines (docs/analysis/18_BASIC_INTERNALS.md)", () => {
    const hex = (text: string): string => Buffer.from(tokenize(text, 10)).toString("hex");
    assert.equal(hex("PRINT \"HI\""), "fe6022484922");
    assert.equal(hex("IF A THEN 10 ELSE 20"), "fe5641fe541f000a3afe761f0014");
    assert.equal(hex("GOTO 1000"), "fe2b1f03e8");
    assert.equal(hex("ON A GOTO 10,20"), "fe5541fe2b1f000a2c1f0014");
    assert.equal(hex("PRINT  A"), "fe602041");
    assert.equal(hex("'COMMENT"), "3a27434f4d4d454e54");
    assert.equal(hex("REM HELLO PRINT"), "fe5948454c4c4f205052494e54");
    assert.equal(hex("pix=1"), "feae583d31");
    // Spaces as typing keeps them: one before and one after a keyword go, none at the start of a statement.
    assert.equal(hex("  PRINT 2"), "20fe6032");
    assert.equal(hex("A=1:  PRINT"), "413d313a2020fe60");
    assert.equal(hex("IF A THEN  20  ELSE  30"), "fe5641fe54201f0014203afe76201f001e");
    assert.equal(hex("DATA 1,PRINT, \"X:Y\" : PRINT 1"), "fe5e312c5052494e542c2022583a5922203a20fe6031");
    const built = buildProgram("20 END\n10 PRINT \"HI\"\n\nno number\n");
    assert.equal(Buffer.from(built.image).toString("hex"), "000a07fe60224849220d" + "001403fe5a0d" + "ff");
    assert.equal(built.skipped, 1);
    assert.throws(() => buildProgram("10 PRINT \"é\""), /本体にない文字/);
  });
  it("cut words with a period as typing does: the first keyword of the ROM's table with those letters", () => {
    const hex = (text: string): string => Buffer.from(tokenize(text, 10)).toString("hex");
    assert.equal(hex("P.\"HI\""), hex("PRINT \"HI\""));
    assert.equal(hex("F.I=1TO2:BE.1:N.I"), hex("FOR I=1 TO 2:BEEP 1:NEXT I"));
    assert.equal(hex("RA.:CL.:E."), hex("RANDOMIZE :CLEAR :END"));
    assert.equal(hex("A=PI.5"), hex("A=PIOSET 5"), "a cut word wins over a whole keyword");
    assert.equal(hex("A=Q.5"), "413d512e35", "no keyword starts with Q");
    assert.equal(hex("PRINTP.5"), hex("PRINT PRINT 5"));
    assert.equal(hex("SCORE=5"), "53434f52453d35", "no keyword inside a name");
    assert.equal(hex("GOTO *ENDING"), "fe2b2a454e44494e47");
    assert.equal(hex("A=SQR.25"), "413dfe942e3235", "a period after a whole keyword that comes first is a decimal point");
  });
  it("are the bytes the ROM makes of the same lines typed, cut words and all", { skip: skipReason }, async () => {
    const lines = ["10 P.\"HI\"", "20 F.I=1TO2:BE.1:N.I", "30 RA.:CL.:E.", "40 A=PI.5:B=Q.5", "50 PRINTP.5", "60 I.A:L.(0,0)-(9,9)",
      // Names are letters to the end (SCORE is not SC OR E), labels after GOTO and at the start too, SQR.25 is SQR .25.
      "70 SCORE=5:MAXLEN=7:IFA=BTHENA=1", "80 GOTO *ENDING:ON A GOSUB *ENDA,*ENDB", "90 *ENDING:A=SQR.25:B=INT.5:C=&HFFOR1", "100 IF A THEN 10:ELSE 20:'X", "110 GOTO 70000"];
    const client = await startMachine({ server, core, rom: oneRom });
    try {
      await client.tap("BASIC");
      await client.run(1800000);
      for (const l of lines) { await client.typeLines(l + "\n"); await client.run(2700000); }
      const ram = await client.read(0x0100, 0x1000);
      for (const l of lines) {
        const line = Buffer.from(buildProgram(l).image).subarray(0, -1);
        assert.ok(ram.indexOf(line) >= 0, `${l}: ${line.toString("hex")}`);
      }
    } finally {
      client.dispose();
    }
  });
});

describe("pausing a BASIC program", { skip: skipReason }, () => {
  const start = async (program: string): Promise<{ client: EmulatorClient; session: BasicSession }> => {
    const client = await startMachine({ server, core, rom: oneRom });
    const session = await BasicSession.load(client, "pause.bas", program);
    await session.runToFirstLine();
    await session.setBreakpoints([]);
    return { client, session };
  };
  it("waits out a long line and stops at the next one; asked twice, stops at once", async () => {
    const { client, session } = await start("10 A=1\r\n20 WAIT 128:PRINT 1\r\n30 A=2\r\n40 GOTO 20");
    try {
      await session.continue(1);
      await new Promise(resolve => setTimeout(resolve, 300));
      let stop = nextStop(client);
      const asked = Date.now();
      await session.pause();
      assert.equal((await session.stopped(await stop))?.number, 30);
      assert.ok(Date.now() - asked > 700, `half a second does not cut the line short (${Date.now() - asked} ms)`);

      await session.continue(1);
      await new Promise(resolve => setTimeout(resolve, 300));
      stop = nextStop(client);
      await session.pause();
      await session.pause();
      assert.equal(await session.stopped(await stop), undefined, "in the middle of line 20");
    } finally { session.dispose(); client.dispose(); }
  });

  it("puts a long program in, and says which line does not go in", async () => {
    const client = await startMachine({ server, core, rom: oneRom });
    try {
      const long = Array.from({ length: 200 }, (_, i) => `${(i + 1) * 10} A=A+1:B$="${"Z".repeat(50)}"`).join("\n");
      const session = await BasicSession.load(client, "long.bas", long);
      assert.equal(session.lines.length, 200);
      session.dispose();
      await assert.rejects(BasicSession.load(client, "cut.bas", `10 PRINT "A"\n20 ${"A=A+1:".repeat(50)}A=1\n30 PRINT "END"`), /20 行が長すぎます/);
      await assert.rejects(BasicSession.load(client, "big.bas", Array.from({ length: 400 }, (_, i) => `${i + 1} PRINT "${"X".repeat(100)}"`).join("\n")), /空きが足りません/);
    } finally { client.dispose(); }
  });

  it("stops at once in an INPUT (BUSY is off while it waits), and goes on to the next line when answered", async () => {
    const { client, session } = await start("10 INPUT A\r\n20 B=A*2\r\n30 END");
    try {
      await session.continue(0);
      await new Promise(resolve => setTimeout(resolve, 300));
      let stop = nextStop(client);
      await session.pause();
      assert.equal(await session.stopped(await stop), undefined, "in the middle of line 10");
      await session.setBreakpoints([20]);
      stop = nextStop(client);
      await session.continue(0);
      await client.type("21\n");
      assert.equal((await session.stopped(await stop))?.number, 20);
      assert.equal(findVariable(await session.variables(), "A")?.value, "21");
    } finally { session.dispose(); client.dispose(); }
  });
});

describe("changing BASIC variables", { skip: skipReason }, () => {
  it("is what the running program sees: a loop's counter, arrays, strings", async () => {
    const client = await startMachine({ server, core, rom: oneRom });
    try {
      const session = await BasicSession.load(client, "edit.bas", [
        "10 DIM P(1,1),R$(1)*4:N=0:B$=\"HI\":C$=B$:R$(1)=\"AB\":XY$=\"LONG ONE\"",
        "20 FOR I=1 TO 100",
        "30 N=N+1",
        "40 NEXT I",
        "50 X=P(1,0)+2:Z$=B$+C$+R$(1)",
        "60 END"
      ].join("\r\n"));
      await session.runToFirstLine();
      const to = async (line: number): Promise<void> => {
        await session.setBreakpoints([line]);
        const stop = nextStop(client);
        await session.continue(0);
        assert.equal((await session.stopped(await stop))?.number, line);
      };
      await to(30);
      await session.setVariable("I", "99");
      await to(50);
      const value = async (name: string): Promise<string | undefined> => findVariable(await session.variables(), name)?.value;
      assert.equal(await value("N"), "2", "99 and 100 are left of the loop");
      await session.setVariable("P(1,0)", "40");
      await session.setVariable("B$", "YO");
      await session.setVariable("R$(1)", "\"cd\"");
      await assert.rejects(session.setVariable("R$(1)", "LONGER"), /4 文字まで/);
      await assert.rejects(session.setVariable("B$", "EIGHT CH"), /7 文字まで/);
      assert.equal(await session.setVariable("XY$", "0123456789ABCDEF"), "\"0123456789ABCDEF\"");
      await to(60);
      assert.equal(await value("X"), "42");
      assert.equal(await value("Z$"), "\"YOHIcd\"");
      session.dispose();
    } finally {
      client.dispose();
    }
  });
});

const roms = process.env.G850_ROM ? [oneRom] : [...["PC-G850V.ROM", "PC-G850S.ROM", "PC-G815.ROM"].map(f => path.join(romFolder, f)), ...(e220Rom ? [e220Rom] : [])];
for (const file of roms) {
  const name = path.basename(file);
  describe(`BASIC debugging on ${name}`, { skip: skipReason || (fs.existsSync(file) ? false : `${name} not found`) }, () => {
    it("steps line by line, stops at breakpoints and reads the variables", async () => {
      const client = await startMachine({ server, core, rom: file });
      try {
        const session = await BasicSession.load(client, "test.bas", PROGRAM);
        assert.deepEqual(session.lines.map(l => l.number), [10, 20, 30, 40, 50, 60, 65, 70, 100, 105, 110]);
        const first = await session.runToFirstLine();
        assert.equal(first.number, 10);
        assert.ok(session.dispatchAddress! >= 0x8000 && session.dispatchAddress! < 0xc000, "the line start is in the ROM's page 0");

        const order: number[] = [10];
        for (let i = 0; i < 20 && order.at(-1) !== 70; i++) {
          const stop = nextStop(client);
          await session.step(0);
          order.push((await session.stopped(await stop))!.number);
        }
        assert.deepEqual(order, [10, 20, 30, 40, 30, 40, 30, 40, 50, 100, 110, 60, 65, 65, 65, 70]);

        // Again from the top, now to a breakpoint, and the variables there.
        await client.watchReads([]);
        await client.run(client.info!.cpuHz, { untilTyped: false });
        await session.runToFirstLine();
        await session.setBreakpoints([110, 105]);
        let stop = nextStop(client);
        await session.continue(0);
        assert.equal((await session.stopped(await stop))?.number, 110);
        let vars = new Map((await session.variables()).map(v => [v.name, v]));
        assert.equal(vars.get("A")?.value, "12");
        assert.equal(vars.get("I")?.value, "4");
        assert.equal(vars.get("B$")?.value, "\"HI\"");

        // Changed where they are; the program goes on with the new values.
        assert.equal(await session.setVariable("b$", "\"OK\""), "\"OK\"");
        await assert.rejects(session.setVariable("B$", "LONGER ONE"), /7 文字まで/);
        await assert.rejects(session.setVariable("Z9", "1"), /まだありません/);
        assert.equal(await session.setVariable("A", "-1.5E3"), "-1500");
        vars = new Map((await session.variables()).map(v => [v.name, v]));
        assert.equal(vars.get("B$")?.value, "\"OK\"");
        assert.equal(vars.get("I")?.value, "4", "the others are as they were");
        assert.equal(await session.setVariable("A", "12"), "12");

        // On to the end of the program; a pause then finds no line starting and stops the CPU where it is.
        await session.setBreakpoints([]);
        await session.continue(0);
        await new Promise(resolve => setTimeout(resolve, 500));
        stop = nextStop(client);
        await session.pause();
        const paused = await stop;
        assert.equal(paused.reason, "pause");
        assert.equal(await session.stopped(paused), undefined);
        vars = new Map((await session.variables()).map(v => [v.name, v]));
        assert.deepEqual(vars.get("P()")?.elements?.map(e => e.value), ["0", "12", "0"]);

        // What the panel's lists and watches show, with no debugger involved.
        const inspector = new Inspector(client);
        const groups = await inspector.groups();
        assert.deepEqual(groups.map(g => g.title), ["BASIC の変数", "レジスタ"]);
        assert.deepEqual(groups[0].rows.map(r => r.name), ["A", "B$", "C", "I", "P()"]);
        assert.ok(groups[0].rows.some(r => r.name === "P()" && r.children?.[1].value === "12"));
        assert.equal(await inspector.evaluate("b$"), "\"OK\"");
        assert.equal(await inspector.evaluate("P(1)"), "12");
        assert.equal(await inspector.evaluate("A"), "12");
        assert.match(await inspector.evaluate("[&H7800]"), /@7800$/);
        await assert.rejects(inspector.evaluate("Q$"), /まだありません/);
        session.dispose();
      } finally {
        client.dispose();
      }
    });
  });
}

describe("the keywords of the ROMs", { skip: fs.existsSync(oneRom) ? false : "no ROM" }, () => {
  it("are read from the ROM, with the PC-G850's codes", () => {
    const words = new Map(romKeywords(fs.readFileSync(oneRom)));
    assert.equal(words.get("PRINT"), 0x60);
    assert.equal(words.get("ELSE"), 0x76);
    assert.equal(words.size, 142);
    if (e220Rom) assert.equal(new Map(romKeywords(fs.readFileSync(e220Rom))).has("ELSE"), false, "the PC-E220 has no ELSE");
  });
  it("of other models: what the PC-G850 lacks is known to the checker and the help, and cut words follow their own table", () => {
    const g850 = new Map(romKeywords(fs.readFileSync(oneRom)));
    const files = [...["PC-E200.ROM", "PC-E220.ROM", "PC-G802.ROM", "PC-G813.ROM", "PC-G815.ROM", "PC-G850S.ROM"].map(f => path.join(romFolder, f)), e220Rom ?? ""];
    for (const file of new Set(files.filter(f => f && fs.existsSync(f)))) {
      const words = romKeywords(fs.readFileSync(file));
      for (const [word, code] of words) {
        // Where both have a word, its code is the PC-G850's.
        if (g850.has(word)) { assert.equal(code, g850.get(word), `${path.basename(file)} ${word}`); continue; }
        // MANE is in the older tables but is no statement: ERROR 10 in a program, "0." typed (tried on the PC-E200, PC-E220 and G815 ROMs, 2026-12-02).
        if (word === "MANE") continue;
        assert.ok(BASIC_HELP[word]?.only, `${path.basename(file)} has ${word}`);
        if (word !== "ROT") assert.ok(pcG850Dialect.statements.has(word), word);
      }
      const table = new Map(words);
      if (!table.has("CSAVE")) continue;
      const hex = (text: string): string => Buffer.from(tokenize(text, 10, words)).toString("hex");
      // FEh 20h is CSAVE here (BSAVE on the PC-G850); CS. is CSAVE and CLO. is CLOAD, as typing on the PC-E200 makes them.
      assert.equal(hex("CSAVE \"A\""), "fe" + table.get("CSAVE")!.toString(16).padStart(2, "0") + "224122");
      assert.equal(hex("CS.\"A\""), hex("CSAVE \"A\""));
      assert.equal(hex("CLO."), hex("CLOAD"));
    }
  });
});
