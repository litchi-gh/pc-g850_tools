// Copied from pc-e500_tools/VSCodeExtensions/pc-e500-devtools/scripts/npm-package.js (2026-12-02) and made over for the PC-G850.
// Makes the npm package pc-g850-tools: the command g850 with its skill, INCLUDE files and the
// debug server, from what npm run compile, build:server and copy:skill made.
//
//   node scripts/npm-package.js [FOLDER]   → FOLDER/pc-g850-tools-VERSION.tgz (default: npm-dist)
//
// Publishing is a separate step: npm publish FOLDER/pc-g850-tools-VERSION.tgz
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const out = path.resolve(process.argv[2] ?? path.join(root, "npm-dist"));
const stage = path.join(out, "package");
const extension = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

for (const need of ["out/cli/main.js", "out/server", "skills/pc-g850/SKILL.md", "inc"])
  if (!fs.existsSync(path.join(root, need))) { console.error(`${need} is missing: run npm run compile, npm run build:server and npm run copy:skill first.`); process.exit(2); }

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
const copy = (from, to = from, filter = () => true) => fs.cpSync(path.join(root, from), path.join(stage, to), { recursive: true, filter: f => filter(path.relative(path.join(root, from), f).replace(/\\/g, "/")) });
// The JavaScript, without the tests and maps; the server without its debug files.
copy("out", "out", f => !/^test(\/|$)/.test(f) && !f.endsWith(".map") && !f.endsWith(".pdb"));
for (const f of ["inc", "skills", "schemas", "LICENSE", "ThirdPartyNotices.txt"]) copy(f);

const repository = "https://github.com/litchi-gh/pc-g850_tools";
fs.writeFileSync(path.join(stage, "package.json"), JSON.stringify({
  name: "pc-g850-tools",
  version: extension.version,
  description: "g850: write, check and run programs for the SHARP PC-G850 series (Z80 assembler, BASIC, emulator tests) and the skill for AI assistants",
  keywords: ["pc-g850", "z80", "pocket-computer", "assembler", "basic", "claude-code", "codex", "agent-skills"],
  license: extension.license,
  repository: { type: "git", url: `git+${repository}.git` },
  homepage: repository,
  bin: { g850: "out/cli/main.js" },
  engines: { node: ">=18" }
}, undefined, 2) + "\n");
fs.writeFileSync(path.join(stage, "README.md"), `# pc-g850-tools

SHARP PC-G850 シリーズ（CPU は Z80）のプログラムを、書く、確かめる、動かすコマンド \`g850\` と、AI（Claude Code、Codex）用のスキルです。シャープ株式会社とは関係のない、個人が作った非公式のツールです。

\`\`\`sh
npx -y pc-g850-tools@latest setup
\`\`\`

これで、Claude Code と Codex が、どのフォルダでも PC-G850 のプログラムを作れるようになります。スキルの本文は \`g850 guide\` が出すので、いつも最新の版を使います。

\`\`\`sh
npm install -g pc-g850-tools   # g850 をいつでも使えるようにする（更新も同じ）
g850 --help
g850 skill                     # 今のフォルダにスキルの全部を写す
\`\`\`

\`g850 run\` と \`g850 test\` には、PC-G850 エミュレータのコアと ROM、.NET 10 のランタイムが要ります。説明は ${repository} にあります。

---

The command \`g850\` (write, check and run programs for the SHARP PC-G850 series) and the skill for Claude Code and Codex. It is an unofficial tool, not related to Sharp Corporation. \`npx -y pc-g850-tools@latest setup\` puts the skill's entry into your home folder; its text comes from \`g850 guide\`, so it is always the latest. \`g850 run\` and \`g850 test\` need the core of the PC-G850 emulator, a ROM and the .NET 10 runtime: see ${repository}.
`);

// npm is a .cmd on Windows: it runs through the shell, with the one argument quoted.
const file = execSync(`npm pack --silent --pack-destination "${out}"`, { cwd: stage, encoding: "utf8" }).trim().split(/\r?\n/).pop();
fs.rmSync(stage, { recursive: true, force: true });
console.log(path.join(out, file));
