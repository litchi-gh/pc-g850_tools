// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/test/cli.test.ts (the skill's part, 2026-12-01) and made over for the PC-G850 (Z80).
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { guideText, guideTopics, installSkill, installStub, skillFolder, STUB_MARK } from "../cli/skill";

const extensionRoot = path.resolve(__dirname, "..", "..");

describe("skill", () => {
  const skill = skillFolder(extensionRoot);
  const text = (f: string): string => fs.readFileSync(path.join(skill, f), "utf8");
  const files = (): string[] => fs.readdirSync(skill, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(skill, path.join(e.parentPath, e.name)).replace(/\\/g, "/"));

  it("has a name, a description, and links that lead somewhere", () => {
    assert.match(text("SKILL.md"), /^---\nname: pc-g850\ndescription: \S[^\n]*\n---\n/);
    for (const f of files().filter(f => f.endsWith(".md"))) {
      assert.ok(!text(f).includes("\r"), `${f} has CRLF`);
      for (const [, to] of text(f).matchAll(/\]\((?!https?:)([^)#]+)\)/g)) assert.ok(fs.existsSync(path.join(skill, path.dirname(f), to)), `${f}: ${to}`);
    }
  });
  it("names only files of the repository that are there", () => {
    const repo = path.resolve(skill, "..", "..");
    if (!fs.existsSync(path.join(repo, "docs"))) return;
    for (const f of files().filter(f => f.endsWith(".md")))
      for (const [, name] of text(f).matchAll(/`((?:docs|Assembler)\/[\w./-]+\.(?:md|inc))`/g)) assert.ok(fs.existsSync(path.join(repo, name)), `${f}: ${name}`);
  });
  it("prints the skill, its links turned into commands", () => {
    const all = guideText(extensionRoot) ?? "";
    assert.ok(!all.startsWith("---"));
    assert.ok(all.includes("`g850 guide assembly`"));
    // The references are the files of references/ (more come as the skill grows).
    for (const t of ["assembly", "basic", "emulator", "game", "hardware"]) assert.ok(guideTopics(extensionRoot).includes(t), t);
    assert.deepEqual(guideTopics(extensionRoot), fs.readdirSync(path.join(skill, "references")).filter(f => f.endsWith(".md")).map(f => f.slice(0, -3)).sort());
    for (const t of guideTopics(extensionRoot)) assert.ok(!/\]\([a-z]+\.md/.test(guideText(extensionRoot, t) ?? "x"), t);
    assert.equal(guideText(extensionRoot, "../SKILL"), undefined);
  });
  it("puts the skill into a project, keeping files that were changed", () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), "g850skill-"));
    try {
      const done = installSkill(project, extensionRoot, false);
      assert.equal(done.written.length, files().length * 2);
      for (const place of [".claude", ".agents"]) assert.match(fs.readFileSync(path.join(project, place, "skills", "pc-g850", "SKILL.md"), "utf8"), /^---\nname: pc-g850\n/);
      assert.deepEqual(installSkill(project, extensionRoot, false), { written: [], kept: [] });
      const mine = path.join(project, ".claude", "skills", "pc-g850", "SKILL.md");
      fs.writeFileSync(mine, "mine");
      assert.deepEqual(installSkill(project, extensionRoot, false), { written: [], kept: [mine] });
      assert.equal(fs.readFileSync(mine, "utf8"), "mine");
      installSkill(project, extensionRoot, true);
      assert.notEqual(fs.readFileSync(mine, "utf8"), "mine");
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });
  it("puts the entry of the skill into a home folder (g850 setup)", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "g850home-"));
    try {
      const r = spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), "setup", "--home", home], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const description = /description: .*/.exec(text("SKILL.md"))?.[0];
      for (const place of [".claude", ".agents"]) {
        const t = fs.readFileSync(path.join(home, place, "skills", "pc-g850", "SKILL.md"), "utf8");
        assert.match(t, /^---\nname: pc-g850\ndescription: \S/);
        assert.ok(description && t.includes(description) && t.includes(STUB_MARK) && t.includes("npx -y pc-g850-tools@latest guide"));
      }
      assert.deepEqual(installStub(home, extensionRoot, false), { written: [], kept: [] });
      // A whole skill that someone put there stays, unless --force.
      const other = path.join(home, ".agents", "skills", "pc-g850");
      fs.writeFileSync(path.join(other, "SKILL.md"), "---\nname: pc-g850\n---\nmine");
      fs.mkdirSync(path.join(other, "references")); fs.writeFileSync(path.join(other, "references", "old.md"), "old");
      assert.deepEqual(installStub(home, extensionRoot, false).kept, [path.join(other, "SKILL.md")]);
      installStub(home, extensionRoot, true);
      assert.ok(fs.readFileSync(path.join(other, "SKILL.md"), "utf8").includes(STUB_MARK) && !fs.existsSync(path.join(other, "references")));
      assert.equal(spawnSync(process.execPath, [path.join(extensionRoot, "out", "cli", "main.js"), "setup", "somewhere"], { encoding: "utf8" }).status, 2);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});
