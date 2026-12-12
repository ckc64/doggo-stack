// S-046: a project's linter and formatter leave the install alone. `init` and `doctor` name the config that covers
// DOGGO Stack's files and give the lines that leave them out, and neither edits the config. Biome is the repository's
// own, so what is said of its config is checked against what it does.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { leftOut } from "../../src/core/linters.ts";
import { runCli } from "../helpers/cli.ts";
import { git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { FILES, MANIFEST, RULE, RUNTIME, read, readManifestFile } from "../helpers/install.ts";
import { differences, snapshot } from "../helpers/snapshot.ts";

const BIOME = fileURLToPath(new URL("../../node_modules/@biomejs/biome/bin/biome", import.meta.url));

type Files = Record<string, string>;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

// A project with these files added and committed, as its owner would have them before `init`.
function project(t: TestContext, files: Files): string {
  const root = makeRepo("node-agent", t);
  writeFiles(root, files);
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", "linter");
  return root;
}

// What is said of a tool, and the lines given with it, which stand below it, each on its own and further in.
function said(stdout: string, tool: string): { text: string; lines: string[] } | null {
  const all = stdout.split("\n");
  const at = all.findIndex((line) => new RegExp(`^ {2}(note {5})?${tool}: `).test(line));
  if (at < 0) return null;
  const lines: string[] = [];
  for (const line of all.slice(at + 1)) {
    if (!/^ {6,}\S/.test(line)) break;
    lines.push(line.trim());
  }
  return { text: (all[at] ?? "").replace(/^ {2}(note {5})?/, ""), lines };
}

function ok(root: string, ...args: string[]): string {
  const result = runCli(root, args);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

const planned = (root: string, tool: string) => said(ok(root, "init", "--dry-run"), tool);

// Biome's findings on the whole project, each as its file and its kind, with no timings in them.
function biome(root: string, ...args: string[]): { status: number; findings: string[] } {
  const run = spawnSync(process.execPath, [BIOME, "check", "--reporter=json", "--max-diagnostics=none", ...args, "."], {
    cwd: root,
    encoding: "utf8",
  });
  const report = JSON.parse(run.stdout) as { diagnostics: { category: string; location: { path: unknown } }[] };
  const findings = report.diagnostics.map((one) => `${JSON.stringify(one.location.path)} ${one.category}`);
  return { status: run.status ?? -1, findings: findings.sort() };
}

// ---------------------------------------------------------------- AC-1: the plan names the tool and gives the lines

const BOTH = '"!.claude", "!.doggo-stack"';
const V1 = "https://biomejs.dev/schemas/1.9.4/schema.json";

// Each project's files, the tool, and the lines the plan gives for it. No lines: the plan says nothing of the tool.
const cases: [name: string, files: Files, tool: string, lines: string[]][] = [
  ["a Biome config with no files", { "biome.json": "{}\n" }, "Biome", [`"files": { "includes": ["**", ${BOTH}] }`]],
  [
    "a Biome config whose files say nothing of includes",
    { "biome.json": json({ files: { ignoreUnknown: true } }) },
    "Biome",
    [`"includes": ["**", ${BOTH}]`],
  ],
  [
    "a Biome config with comments, and includes of its own",
    { "biome.jsonc": '{\n  // ours\n  "files": { "includes": ["**", "!dist"], },\n}\n' },
    "Biome",
    [BOTH],
  ],
  [
    "a Biome config that leaves one of the two folders out",
    { "biome.json": json({ files: { includes: ["**", "!.claude"] } }) },
    "Biome",
    ['"!.doggo-stack"'],
  ],
  [
    "a Biome config that extends one with includes",
    { "biome.json": json({ extends: ["./base.json"] }), "base.json": json({ files: { includes: ["**", "!dist"] } }) },
    "Biome",
    [`"files": { "includes": [${BOTH}] }`],
  ],
  [
    "a Biome 1 config",
    { "biome.json": json({ $schema: V1 }) },
    "Biome",
    ['"files": { "ignore": [".claude", ".doggo-stack"] }'],
  ],
  [
    "a Biome 1 config with files it ignores",
    { "biome.json": json({ files: { ignore: ["dist", ".claude/**"] } }) },
    "Biome",
    ['".doggo-stack"'],
  ],
  [
    "a Biome 1 config that leaves both out",
    { "biome.json": json({ files: { ignore: [".claude", "**/.doggo-stack/**"] } }) },
    "Biome",
    [],
  ],
  [
    "a Biome config that leaves both out",
    { "biome.json": json({ files: { includes: ["**", "!.claude", "!.doggo-stack"] } }) },
    "Biome",
    [],
  ],
  [
    "a Biome config that extends one that leaves both out",
    {
      "biome.json": json({ extends: ["./base.json"] }),
      "base.json": json({ files: { includes: ["**", "!.claude", "!.doggo-stack"] } }),
    },
    "Biome",
    [],
  ],
  ["a Biome config for src alone", { "biome.json": json({ files: { includes: ["src/**"] } }) }, "Biome", []],
  [
    "a Biome config that follows .gitignore",
    {
      "biome.json": json({ vcs: { enabled: true, clientKind: "git", useIgnoreFile: true } }),
      ".gitignore": ".claude/\n",
    },
    "Biome",
    ['"files": { "includes": ["**", "!.doggo-stack"] }'],
  ],
  [
    "a Biome 2.1 config, where a folder is left out by what is in it",
    { "biome.json": json({ $schema: "https://biomejs.dev/schemas/2.1.4/schema.json" }) },
    "Biome",
    ['"files": { "includes": ["**", "!.claude/**", "!.doggo-stack/**"] }'],
  ],
  [
    "a Biome 2.1 config with the lines of a later one, which leave nothing out there",
    {
      "biome.json": json({ files: { includes: ["**", "!.claude", "!.doggo-stack"] } }),
      "package.json": json({ name: "fixture-app", version: "1.0.0", devDependencies: { "@biomejs/biome": "2.1.4" } }),
    },
    "Biome",
    ['"!.claude/**", "!.doggo-stack/**"'],
  ],
  [
    "a Biome 1 named only in package.json",
    {
      "biome.json": "{}\n",
      "package.json": json({ name: "fixture-app", version: "1.0.0", devDependencies: { "@biomejs/biome": "^1.9.0" } }),
    },
    "Biome",
    ['"files": { "ignore": [".claude", ".doggo-stack"] }'],
  ],
  ["a Biome 1 config that includes src alone", { "biome.json": json({ files: { include: ["src/**"] } }) }, "Biome", []],
  [
    "a Biome config with every part off",
    { "biome.json": json({ linter: { enabled: false }, formatter: { enabled: false }, assist: { enabled: false } }) },
    "Biome",
    [],
  ],
  [
    "a Biome config whose parts are for src alone",
    {
      "biome.json": json({
        linter: { includes: ["src/**"] },
        formatter: { includes: ["src/**"] },
        assist: { enabled: false },
      }),
    },
    "Biome",
    [],
  ],
  [
    "a Biome config with every part off, and the formatter on for one language",
    {
      "biome.json": json({
        linter: { enabled: false },
        formatter: { enabled: false },
        assist: { enabled: false },
        javascript: { formatter: { enabled: true } },
      }),
    },
    "Biome",
    [`"files": { "includes": ["**", ${BOTH}] }`],
  ],
  [
    "a Biome config with every part off, and one on for some files",
    {
      "biome.json": json({
        linter: { enabled: false },
        formatter: { enabled: false },
        assist: { enabled: false },
        overrides: [{ includes: ["**/*.json"], formatter: { enabled: true } }],
      }),
    },
    "Biome",
    [`"files": { "includes": ["**", ${BOTH}] }`],
  ],
  [
    "a Biome config whose parts are for no files",
    { "biome.json": json({ linter: { includes: [] }, formatter: { includes: [] }, assist: { includes: [] } }) },
    "Biome",
    [],
  ],
  [
    "a Biome config that only formats",
    { "biome.json": json({ linter: { enabled: false }, assist: { enabled: false } }) },
    "Biome",
    [`"files": { "includes": ["**", ${BOTH}] }`],
  ],
  [
    "a Biome config that extends one named without ./, with every part off",
    {
      "biome.json": json({ extends: ["base.json"] }),
      "base.json": json({ linter: { enabled: false }, formatter: { enabled: false }, assist: { enabled: false } }),
    },
    "Biome",
    [],
  ],
  [
    "an ESLint config",
    { "eslint.config.js": "export default [{ rules: {} }];\n" },
    "ESLint",
    ['{ ignores: [".doggo-stack/"] },'],
  ],
  [
    "an ESLint config that checks Markdown and JSON too",
    {
      "eslint.config.mjs": 'import markdown from "@eslint/markdown";\nexport default [markdown.configs.recommended];\n',
    },
    "ESLint",
    ['{ ignores: [".claude/", ".doggo-stack/"] },'],
  ],
  [
    "an ESLint config that leaves the folder out",
    { "eslint.config.ts": 'export default [{ ignores: ["dist/", ".doggo-stack/"] }];\n' },
    "ESLint",
    [],
  ],
  [
    "an ESLint config that names the folder, and does not leave it out",
    {
      "eslint.config.js":
        '// not ".doggo-stack/" yet\nexport default [{ ignores: [".doggo-stack/local/**", "!.doggo-stack/"] }, { files: [".doggo-stack/**"] }];\n',
    },
    "ESLint",
    ['{ ignores: [".doggo-stack/"] },'],
  ],
  [
    "an ESLint config that leaves the folder out of one of its configs only",
    {
      "eslint.config.js": 'export default [{ ignores: [".doggo-stack/"], rules: {} }, { rules: { semi: "error" } }];\n',
    },
    "ESLint",
    ['{ ignores: [".doggo-stack/"] },'],
  ],
  [
    "an ESLint config that names the folder in a comment at the end of a line",
    {
      "eslint.config.js": 'export default [\n  { ignores: ["dist/"] }, // later: { ignores: [".doggo-stack/"] }\n];\n',
    },
    "ESLint",
    ['{ ignores: [".doggo-stack/"] },'],
  ],
  [
    "an ESLint config that takes the folder back in",
    { "eslint.config.js": 'export default [{ ignores: ["**/.*/", "!.doggo-stack/"] }];\n' },
    "ESLint",
    ['{ ignores: [".doggo-stack/"] },'],
  ],
  [
    "an ESLint config with a named list, after a pattern that looks like a comment",
    {
      "eslint.config.js":
        'export default defineConfig([{ files: ["src/**/*.js"] }, globalIgnores([".doggo-stack/**"], "theirs"), { files: ["**/*.ts"] }]);\n',
    },
    "ESLint",
    [],
  ],
  [
    "an ESLint config that leaves the folder out through a list of its own",
    { "eslint.config.js": 'const out = ["dist", "**/.doggo-stack/**"];\nexport default [{ ignores: out }];\n' },
    "ESLint",
    [],
  ],
  // The older kind of config skips every folder whose name starts with a dot.
  ["an older ESLint config", { ".eslintrc.json": "{}\n" }, "ESLint", []],
  ["a Prettier config", { ".prettierrc": "{}\n" }, "Prettier", [".claude/", ".doggo-stack/"]],
  [
    "a Prettier config in package.json",
    { "package.json": json({ name: "fixture-app", version: "1.0.0", type: "module", prettier: {} }) },
    "Prettier",
    [".claude/", ".doggo-stack/"],
  ],
  [
    "a Prettier config with an ignore file",
    { "prettier.config.mjs": "export default {};\n", ".prettierignore": "dist\n.claude\n" },
    "Prettier",
    [".doggo-stack/"],
  ],
  [
    "a Prettier config, where .gitignore takes a folder back in and .prettierignore leaves it out",
    { ".prettierrc": "{}\n", ".gitignore": ".*\n!.claude\n", ".prettierignore": ".claude/\n" },
    "Prettier",
    [],
  ],
  [
    "a Prettier 2 config, which does not read .gitignore",
    {
      ".prettierrc": "{}\n",
      ".gitignore": ".claude/\n",
      "package.json": json({ name: "fixture-app", version: "1.0.0", devDependencies: { prettier: "^2.8.0" } }),
    },
    "Prettier",
    [".claude/", ".doggo-stack/"],
  ],
  [
    "a Prettier config with no version to go by, which reads .gitignore as Prettier 3 does",
    { ".prettierrc": "{}\n", ".gitignore": ".claude/\n" },
    "Prettier",
    [".doggo-stack/"],
  ],
  [
    "a Prettier config that leaves both out",
    { ".prettierrc.json": "{}\n", ".prettierignore": ".*/\n" },
    "Prettier",
    [],
  ],
];

for (const [name, files, tool, lines] of cases) {
  test(`S-046 AC-1: ${name}: the plan ${lines.length > 0 ? "gives the lines that leave the files out" : "says nothing"}`, (t) => {
    const found = planned(project(t, files), tool);
    assert.deepEqual(found?.lines ?? [], lines);
    if (lines.length === 0) return assert.equal(found, null);
    const config = Object.keys(files).find((path) => !/^(base\.json|\.gitignore|\.prettierignore)$/.test(path)) ?? "";
    assert.ok(found?.text.includes(config), `it names ${config}: ${found?.text}`);
  });
}

test("S-046 AC-1: a project with no linter or formatter is told nothing of one", (t) => {
  const stdout = ok(makeRepo("node-agent", t), "init", "--dry-run");
  for (const tool of ["Biome", "ESLint", "Prettier"]) assert.equal(said(stdout, tool), null);
});

test("S-046 AC-1: each tool is named when a project has more than one, and init edits none of their files", (t) => {
  const files: Files = {
    "biome.json": "{}\n",
    "eslint.config.js": "export default [];\n",
    ".prettierrc": "{}\n",
    ".prettierignore": "dist\n",
  };
  const root = project(t, files);
  const stdout = ok(root, "init", "--yes");
  for (const tool of ["Biome", "ESLint", "Prettier"]) assert.ok(said(stdout, tool)?.lines.length, tool);
  for (const [path, content] of Object.entries(files)) assert.equal(read(root, path), content, path);
});

test("S-046 AC-1: a base config that cannot be read is named beside the lines", (t) => {
  const found = planned(project(t, { "biome.json": json({ extends: ["@example/biome"] }) }), "Biome");
  assert.match(found?.text ?? "", /@example\/biome was not read/);
  assert.deepEqual(found?.lines, [`"files": { "includes": ["**", ${BOTH}] }`]);
});

test("S-046 AC-1: a config that is a link is read, as its tool reads it", {
  skip: process.platform === "win32",
}, (t) => {
  const root = project(t, { "config/biome.json": "{}\n" });
  symlinkSync("config/biome.json", join(root, "biome.json"));
  assert.ok(planned(root, "Biome")?.text.includes("biome.json"));
});

test("S-046 AC-1: what only this copy of the project ignores is not taken for what Prettier ignores", (t) => {
  const root = project(t, { ".prettierrc": "{}\n" });
  writeFiles(root, { ".git/info/exclude": ".claude/\n.doggo-stack/\n" });
  assert.deepEqual(planned(root, "Prettier")?.lines, [".claude/", ".doggo-stack/"]);
});

// Prettier reads an ignore file as git does, so what is made of one is held against git, with each list as the only one.
test("S-046 AC-1: an ignore file leaves out what git would, whatever its patterns", (t) => {
  const lists = [
    ".claude",
    ".claude/",
    "/.claude",
    "/.claude/*",
    ".claude/*\n!.claude/skills",
    ".claude\n!.claude/skills",
    ".*\n!.claude",
    "skills/",
    "**/skills",
    ".claude/**/SKILL.md",
    "*.md",
    "*.m[dj]",
    "*.m[!d]s",
    "# .claude\n\n.doggo-stack  ",
    "\\#x\n.doggo-stac?",
    ".claude/rules/doggo-stack.md/",
    "claude",
    "!.claude",
    "/**\n!.claude",
  ];
  const paths = [".claude/rules/doggo-stack.md", ".claude/skills/dig/SKILL.md", ".doggo-stack/bin/doggo-stack.mjs"];
  const root = project(t, {});
  for (const list of lists) {
    writeFiles(root, { ".gitignore": `${list}\n` });
    const asked = spawnSync("git", ["check-ignore", "--no-index", ...paths], { cwd: root, encoding: "utf8" });
    const byGit = asked.stdout.split(/\r?\n/).filter(Boolean);
    assert.deepEqual(
      paths.filter((path) => leftOut(path, `${list}\n`)),
      byGit,
      JSON.stringify(list),
    );
  }
});

// What the plan says of a list of includes, against what Biome does with it: a badly formatted file in each folder is
// reported by Biome exactly when the plan names the folder.
test("S-046 AC-1: the folders the plan names are the ones Biome checks, whatever the includes say", (t) => {
  const lists = [
    ["**"],
    ["**", "!.claude"],
    ["!.claude", "**"],
    ["**", "!.claude", "**/*.json"],
    ["**", "!**/.claude/**"],
    ["**", "!.claude/"],
    ["**", "!!.doggo-stack"],
    ["!.claude", "!.doggo-stack"],
    ["**", "!.*"],
    ["**", "!**/.*"],
    ["**", "!.claude/**", "!.doggo-stack/**/*"],
    ["**", "!.{claude,doggo-stack}"],
    ["src/**", ".claude/*.json"],
    ["./**", "!./.claude"],
    ["*.json"],
    ["src"],
    [],
  ];
  const root = project(t, { ".claude/settings.json": '{"a":1,\n"b":2}', ".doggo-stack/probe.json": '{"a":1,\n"b":2}' });
  for (const includes of lists) {
    writeFiles(root, { "biome.json": json({ files: { includes } }) });
    const checked = biome(root).findings.join("\n");
    const text = planned(root, "Biome")?.text ?? "";
    for (const folder of [".claude", ".doggo-stack"])
      assert.equal(
        new RegExp(`\\${folder}\\b`).test(text),
        checked.includes(`${folder}/`),
        `${folder} with ${JSON.stringify(includes)}: ${text || "nothing said"}`,
      );
  }
});

// ---------------------------------------------------------------- AC-2: doctor says the same, as a note

test("S-046 AC-2: doctor reports the same as a note, with the same exit status, until the lines are there", (t) => {
  const root = project(t, {
    "biome.json": json({ files: { includes: ["**"] } }),
    "eslint.config.js": "export default [];\n",
    ".prettierrc": "{}\n",
  });
  const plan = ok(root, "init", "--yes");
  const before = snapshot(root);
  const stdout = ok(root, "doctor");
  assert.match(stdout, /^The install is healthy\.$/m);
  assert.doesNotMatch(stdout, /^ {2}problem/m);
  for (const tool of ["Biome", "ESLint", "Prettier"]) {
    assert.match(stdout, new RegExp(`^ {2}note {5}${tool}: `, "m"));
    assert.deepEqual(said(stdout, tool), said(plan, tool));
  }
  assert.deepEqual(differences(before, snapshot(root)), { added: [], removed: [], changed: [] });

  writeFiles(root, {
    "biome.json": `{ "files": { "includes": ["**", ${said(stdout, "Biome")?.lines[0]}] } }\n`,
    "eslint.config.js": `export default [\n  ${said(stdout, "ESLint")?.lines[0]}\n];\n`,
    ".prettierignore": `${said(stdout, "Prettier")?.lines.join("\n")}\n`,
  });
  const after = ok(root, "doctor");
  for (const tool of ["Biome", "ESLint", "Prettier"]) assert.equal(said(after, tool), null, tool);
});

// ---------------------------------------------------------------- AC-3: with the lines in place, on Biome itself

// A project that Biome has something to say about, so that the same result is more than no result.
const linted: Files = { "src/unused.js": "export function f() {\n  debugger;\n}\n" };

test("S-046 AC-3: with the lines in place Biome gives the same result after init, and formats none of its files", (t) => {
  const root = project(t, { ...linted, "biome.json": "{}\n" });
  const given = planned(root, "Biome")?.lines ?? [];
  assert.equal(given.length, 1, "the plan gives one line to add");
  writeFiles(root, { "biome.json": `{\n  ${given[0]}\n}\n` });
  const before = biome(root);
  assert.ok(
    before.findings.some((one) => one.includes("noDebugger")),
    before.findings.join("\n"),
  );

  ok(root, "init", "--yes");
  assert.deepEqual(biome(root), before);

  const installed = snapshot(root);
  biome(root, "--write");
  const { added, removed, changed } = differences(installed, snapshot(root));
  assert.deepEqual(
    [...added, ...removed, ...changed].filter((path) => FILES.includes(path)),
    [],
  );
  assert.match(ok(root, "doctor"), /^The install is healthy\.$/m);
});

test("S-046 AC-3: the lines for a config that extends another do the same, and the rest is still checked", (t) => {
  const root = project(t, {
    ...linted,
    "base.json": json({ files: { includes: ["**", "!dist"] } }),
    "biome.json": json({ extends: ["./base.json"] }),
  });
  const given = planned(root, "Biome")?.lines[0] ?? "";
  writeFiles(root, { "biome.json": `{\n  "extends": ["./base.json"],\n  ${given}\n}\n` });
  const before = biome(root);
  assert.ok(
    before.findings.some((one) => one.includes("noDebugger")),
    before.findings.join("\n"),
  );
  ok(root, "init", "--yes");
  assert.deepEqual(biome(root), before);
  assert.equal(said(ok(root, "doctor"), "Biome"), null);
});

test("S-046 AC-3: without the lines Biome does fail on the install, so the test above can tell", (t) => {
  const root = project(t, { ...linted, "biome.json": "{}\n" });
  const before = biome(root).findings;
  ok(root, "init", "--yes");
  const added = biome(root).findings.filter((one) => !before.includes(one));
  assert.ok(
    added.some((one) => one.includes(RUNTIME)),
    added.join("\n"),
  );
});

// ---------------------------------------------------------------- AC-4: a formatter run, told from edits of a person's

const managed = (root: string) =>
  readManifestFile(root)
    .entries.filter((entry) => entry.class === "managed")
    .map((entry) => entry.path);
const problems = (stdout: string) => stdout.split("\n").filter((line) => line.startsWith("  problem"));
const edit = (root: string, paths: string[]) => {
  for (const path of paths) writeFiles(root, { [path]: `${read(root, path)}\n\n` });
};

test("S-046 AC-4: after a real formatter run doctor has one finding, which names the cause and puts the files right", (t) => {
  const root = project(t, { "biome.json": "{}\n" });
  ok(root, "init", "--yes");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "doggo-stack");
  const recorded = snapshot(root);
  biome(root, "--write");
  // A formatter leaves a file that is already as it would write it, so a run need not change every one.
  const changed = differences(recorded, snapshot(root)).changed;
  const ours = managed(root).filter((path) => changed.includes(path));
  assert.ok(ours.includes(RUNTIME) && ours.length > 1, ours.join(", "));

  const result = runCli(root, ["doctor"]);
  assert.equal(result.status, 1);
  const found = problems(result.stdout);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0] ?? "", /formatter is the likely cause/);
  assert.ok(said(result.stdout, "Biome"), "the note with the lines stands beside it");

  // The command it gives is run as it is given, and puts back those files and nothing else.
  const command = /"git (checkout [0-9a-f]+ -- [^"]+)"/.exec(found[0] ?? "")?.[1] ?? "";
  git(root, ...command.split(" "));
  assert.deepEqual(
    differences(recorded, snapshot(root)).changed,
    changed.filter((path) => !ours.includes(path)),
  );
  assert.match(ok(root, "doctor"), /^The install is healthy\.$/m);
});

test("S-046 AC-4: with every managed file changed and no commit that holds them, it says to delete them and run init", (t) => {
  const root = project(t, {});
  ok(root, "init", "--yes");
  edit(root, managed(root));
  const found = problems(runCli(root, ["doctor"]).stdout);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0] ?? "", /formatter is the likely cause.* Next: .*delete/i);
  // The version on record: the latest may be newer than the install, and init refuses to bring one up to date.
  assert.ok(found[0]?.includes(`"npx doggo-stack@${readManifestFile(root).runtime} init"`), found[0]);
  for (const path of managed(root)) {
    assert.ok(found[0]?.includes(path), path);
    rmSync(join(root, path));
  }
  ok(root, "init", "--yes");
  assert.match(ok(root, "doctor"), /^The install is healthy\.$/m);
});

test("S-046 AC-4: when the last commit holds the files as the formatter left them, it does not say to take them from it", (t) => {
  const root = project(t, {});
  ok(root, "init", "--yes");
  edit(root, managed(root));
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "formatted on commit");
  const found = problems(runCli(root, ["doctor"]).stdout);
  assert.equal(found.length, 1, found.join("\n"));
  assert.doesNotMatch(found[0] ?? "", /git checkout/);
  assert.match(found[0] ?? "", /"npx doggo-stack@/);
});

// A person's own edit, not committed and under the formatter's, is what the advice could lose. Each way is followed as
// it is given, and the edit is there afterwards, where the advice says it is.
for (const [name, held] of [
  ["the last commit holds the files as installed", true],
  ["no commit holds them", false],
] as const) {
  test(`S-046 AC-4: an edit made by hand is kept, and shown, when ${name}`, (t) => {
    const root = project(t, {});
    ok(root, "init", "--yes");
    if (held) {
      git(root, "add", "-A");
      git(root, "commit", "-q", "-m", "doggo-stack");
    }
    writeFiles(root, { [RULE]: `${read(root, RULE)}- A rule of my own.\n` });
    edit(root, managed(root));
    const found = problems(runCli(root, ["doctor"]).stdout)[0] ?? "";
    const steps = [
      /\bcommit the files as they are\b/i,
      held ? /"git checkout / : /"npx doggo-stack/,
      /"git diff HEAD -- <file>"/,
    ];
    const places = steps.map((step) => found.search(step));
    assert.ok(!places.includes(-1), found);
    assert.deepEqual(
      places,
      [...places].sort((a, b) => a - b),
      "in that order",
    );

    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "as they are");
    const command = /"git (checkout [0-9a-f]+ -- [^"]+)"/.exec(found)?.[1];
    if (held) git(root, ...(command ?? "").split(" "));
    else {
      assert.equal(command, undefined);
      for (const path of managed(root)) rmSync(join(root, path));
      ok(root, "init", "--yes");
    }
    assert.match(ok(root, "doctor"), /^The install is healthy\.$/m);
    assert.match(git(root, "diff", "HEAD", "--", RULE), /^-- A rule of my own\.$/m);
  });
}

test("S-046 AC-4: files that git ignores are named to be copied first, since no commit holds them", (t) => {
  const root = project(t, { ".gitignore": ".claude/rules/\n" });
  ok(root, "init", "--yes");
  edit(root, managed(root));
  const found = problems(runCli(root, ["doctor"]).stdout)[0] ?? "";
  const copy = /\bcopy [^:]*git ignores[^:]*: (\S+)\. /i.exec(found)?.[1];
  assert.equal(copy, RULE, found);
  assert.ok(found.search(/\bcopy\b/i) < found.search(/\bdelete them\b/), "before anything is deleted");
});

test("S-046 AC-4: a path in the manifest that the shell would read is quoted in the command", (t) => {
  const root = project(t, {});
  ok(root, "init", "--yes");
  const path = ".doggo-stack/bin/$(id) x.mjs";
  const manifest = readManifestFile(root);
  manifest.entries.push({ path, class: "managed", adapter: "core", hash: "sha256:0" });
  writeFiles(root, { [path]: "x\n", [MANIFEST]: json(manifest) });
  edit(root, managed(root));
  const found = problems(runCli(root, ["doctor"]).stdout)[0] ?? "";
  assert.ok(found.includes(process.platform === "win32" ? `"${path}"` : `'${path}'`), found);
});

test("S-046 AC-4: when the runtime alone was changed, as by a linter's fixes, its finding says that a tool may have", (t) => {
  const root = project(t, {});
  ok(root, "init", "--yes");
  edit(root, [RUNTIME]);
  const found = problems(runCli(root, ["doctor"]).stdout);
  assert.equal(found.length, 1, found.join("\n"));
  assert.match(found[0] ?? "", /the runtime \S+ does not match its recorded hash.*a linter's fixes/);
  // The step is followed as given. The runtime cannot put itself back once it is deleted, so another copy has to.
  assert.ok(found[0]?.includes(`delete it and run "npx doggo-stack@${readManifestFile(root).runtime} init"`), found[0]);
  rmSync(join(root, RUNTIME));
  ok(root, "init", "--yes");
  assert.match(ok(root, "doctor"), /^The install is healthy\.$/m);
});

test("S-046 AC-4: files a person changed are a finding each, as before", (t) => {
  const root = project(t, {});
  ok(root, "init", "--yes");
  const others = managed(root).filter((path) => path !== RUNTIME);
  // The runtime and a file or two, then every file but the runtime, which a formatter would have changed first.
  for (const paths of [[RUNTIME, RULE], others]) {
    const copies = paths.map((path) => [path, read(root, path)] as const);
    edit(root, paths);
    const found = problems(runCli(root, ["doctor"]).stdout);
    assert.equal(found.length, paths.length, found.join("\n"));
    assert.doesNotMatch(found.join("\n"), /formatter/);
    writeFiles(root, Object.fromEntries(copies));
  }
});
