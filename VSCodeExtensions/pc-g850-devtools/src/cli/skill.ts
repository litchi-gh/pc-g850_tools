// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/src/cli/skill.ts (2026-12-01) and made over for the PC-G850 (Z80).
// The skill for AI assistants (skills/pc-g850): where it is, its text for a command to print,
// putting it into a project (.claude/skills for Claude Code, .agents/skills for Codex), and the entry that
// `g850 setup` puts into a home folder (2026-12-02).
import * as fs from "node:fs";
import * as path from "node:path";

export const SKILL_NAME = "pc-g850";
const PLACES = [`.claude/skills/${SKILL_NAME}`, `.agents/skills/${SKILL_NAME}`];

/** The skill: at the top of the repository, and in the extension as it is installed (npm run copy:skill). */
export function skillFolder(extension: string): string {
  const repository = path.resolve(extension, "..", "..", "skills", SKILL_NAME);
  return path.basename(path.dirname(extension)) === "VSCodeExtensions" && fs.existsSync(repository) ? repository : path.join(extension, "skills", SKILL_NAME);
}

/** The skill's front matter (name and description) and its text. */
function split(text: string): { head: string; body: string } {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text);
  if (!m) throw new Error("SKILL.md has no front matter");
  return { head: m[0].replace(/\r\n/g, "\n"), body: text.slice(m[0].length).replace(/\r\n/g, "\n") };
}

/** The topics of a guide command: the files of references/. */
export function guideTopics(extension: string): string[] {
  return fs.readdirSync(path.join(skillFolder(extension), "references")).filter(f => f.endsWith(".md")).map(f => f.slice(0, -3)).sort();
}

/**
 * The skill as a command prints it: the text of SKILL.md (no topic) or of a reference, with the
 * links to the references turned into the command that prints them (`command guide NAME`).
 */
export function guideText(extension: string, topic?: string, command = "g850"): string | undefined {
  const folder = skillFolder(extension);
  if (topic !== undefined && !guideTopics(extension).includes(topic)) return undefined;
  const file = topic === undefined ? path.join(folder, "SKILL.md") : path.join(folder, "references", `${topic}.md`);
  let text = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  if (topic === undefined) text = split(text).body.replace(/^\n+/, "");
  return text.replace(/\[([^\]]*)\]\((?:references\/)?([a-z]+)\.md(#[^)]*)?\)/g, (all, label: string, name: string, at: string | undefined) =>
    guideTopics(extension).includes(name) ? `\`${command} guide ${name}\`${at ? `（${at.slice(1)}）` : ""}${label.includes(".md") ? "" : `（${label}）`}` : all);
}

/** What `g850 setup` puts in a home folder: the skill's name and description, and where its text comes from. */
export const STUB_MARK = "<!-- g850 setup -->";
export function stubText(extension: string): string {
  return split(fs.readFileSync(path.join(skillFolder(extension), "SKILL.md"), "utf8")).head + `
# PC-G850 シリーズのプログラム

${STUB_MARK}
このスキルの本文は、コマンドが出す（いつも最新の版）。**作業を始める前に、次を実行して出力を全部読み、その指示に従う。**

1. \`npx -y pc-g850-tools@latest guide\` を実行する（いつも最新の版が出る）。npx がないか、ネットにつながらずに失敗したときだけ、\`g850 guide\` を実行する。
2. 本文の \`g850 guide 名前\` は、その作業になったときに実行して読む。
3. 本文の \`g850 …\` は、\`g850\` があればそれで、なければ \`npx -y pc-g850-tools@latest …\` で実行する。

このファイルは \`g850 setup\` が置いた入口で、書き換えない。
`;
}

/**
 * Puts the entry of the skill into a home folder (Claude Code: ~/.claude/skills, Codex: ~/.agents/skills).
 * A SKILL.md that is not one of these entries is kept unless `force`.
 */
export function installStub(home: string, extension: string, force: boolean): { written: string[]; kept: string[] } {
  const text = stubText(extension), written: string[] = [], kept: string[] = [];
  for (const place of PLACES) {
    const to = path.join(home, place, "SKILL.md");
    const old = fs.existsSync(to) ? fs.readFileSync(to, "utf8") : undefined;
    if (old === text) continue;
    if (old !== undefined && !old.includes(STUB_MARK) && !force) { kept.push(to); continue; }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    // A whole copy that was there: its references and scripts would be old.
    if (force) for (const folder of ["references", "scripts"]) fs.rmSync(path.join(home, place, folder), { recursive: true, force: true });
    fs.writeFileSync(to, text);
    written.push(to);
  }
  return { written, kept };
}

/** Copies the skill; files that are there and differ are kept unless `force`. */
export function installSkill(project: string, extension: string, force: boolean): { written: string[]; kept: string[] } {
  const from = skillFolder(extension), written: string[] = [], kept: string[] = [];
  // Relative names and statSync rather than Dirent.parentPath, which Node.js before 18.20 and 20.12 lacks (Ubuntu 24.04's apt has 18.19).
  const names = (fs.readdirSync(from, { recursive: true }) as string[]).filter(n => fs.statSync(path.join(from, n)).isFile());
  for (const place of PLACES) for (const name of names) {
    const to = path.join(project, place, name), text = fs.readFileSync(path.join(from, name), "utf8");
    const old = fs.existsSync(to) ? fs.readFileSync(to, "utf8") : undefined;
    if (old === text) continue;
    if (old !== undefined && !force) { kept.push(to); continue; }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, text);
    written.push(to);
  }
  return { written, kept };
}
