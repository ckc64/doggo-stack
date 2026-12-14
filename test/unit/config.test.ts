// S-011: the project config is read strictly, init proposes gates and a workspace, and an approval binds the gates.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { APPROVALS_PATH, ApprovalsError, approvalsText, gatesHash, parseApprovals } from "../../src/core/approvals.ts";
import { today } from "../../src/core/clock.ts";
import {
  ConfigError,
  configSeed,
  DEFAULT_SECRET_PATHS,
  DEFAULT_SENSITIVE_PATHS,
  DEFAULT_TEST_PATHS,
  type Gate,
  LOOP_DEFAULTS,
  parseConfig,
  proposeGates,
  proposeWorkspace,
  readConfig,
} from "../../src/core/config.ts";
import { globProblem, matchesAny, matchesGlob } from "../../src/core/glob.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { newStoryText } from "../../src/core/story.ts";
import { writeFiles } from "../helpers/fixtures.ts";

type T = { after(fn: () => void): void };

// A folder with these files in it, removed when the test ends.
function folder(t: T, files: Record<string, string> = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-config-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFiles(root, files);
  return root;
}

const config = (settings: object) => JSON.stringify({ schema: 1, ...settings });
const gate = (name: string, command: string, timeoutMinutes = 10): Gate => ({ name, command, timeoutMinutes });
const pkg = (fields: object) => ({ "package.json": JSON.stringify({ name: "fixture", ...fields }) });

test("AC-1: a config with only its schema has every default and no gates", () => {
  assert.deepEqual(parseConfig('{ "schema": 1 }'), {
    gates: [],
    paths: {
      workspace: "docs",
      tests: DEFAULT_TEST_PATHS,
      sensitive: DEFAULT_SENSITIVE_PATHS,
      secrets: DEFAULT_SECRET_PATHS,
    },
    loop: LOOP_DEFAULTS,
    policy: POLICY_DEFAULTS,
  });
  assert.deepEqual(LOOP_DEFAULTS, {
    mode: "hitl",
    maxStoriesPerRun: 1,
    maxFixAttempts: 1,
    maxMinutes: 60,
    maxGateRuns: 10,
    maxChangedFiles: 40,
  });
  for (const pattern of [...DEFAULT_TEST_PATHS, ...DEFAULT_SENSITIVE_PATHS]) assert.equal(globProblem(pattern), null);
});

test("AC-1: every setting is read as written, and the gates keep their order", () => {
  const text = config({
    gates: [
      { name: "types", command: "npx tsc --noEmit", timeoutMinutes: 5 },
      { name: "unit-tests", command: "  npm test  " },
      { name: "e2e", command: "npm run e2e", timeoutMinutes: 1440 },
    ],
    paths: { workspace: "notes/doggo-stack", tests: ["spec/**", "*.spec.ts", "spec/**"], sensitive: ["deploy/**"] },
    loop: {
      mode: "unattended",
      maxStoriesPerRun: 3,
      maxFixAttempts: 0,
      maxMinutes: 120,
      maxGateRuns: 25,
      maxChangedFiles: 80,
    },
    policy: { never: ["force-push"], approval: ["deploy", "deploy"], standing: { commit: true } },
  });
  assert.deepEqual(parseConfig(text), {
    // Left out, the time limit is 10 minutes. The command is trimmed.
    gates: [gate("types", "npx tsc --noEmit", 5), gate("unit-tests", "npm test"), gate("e2e", "npm run e2e", 1440)],
    // A pattern given twice is kept once. The lists replace the defaults: they are not added to them.
    paths: {
      workspace: "notes/doggo-stack",
      tests: ["spec/**", "*.spec.ts"],
      sensitive: ["deploy/**"],
      secrets: DEFAULT_SECRET_PATHS,
    },
    loop: {
      mode: "unattended",
      maxStoriesPerRun: 3,
      maxFixAttempts: 0,
      maxMinutes: 120,
      maxGateRuns: 25,
      maxChangedFiles: 80,
    },
    policy: { never: ["force-push"], approval: ["deploy"], standing: { commit: true, commitOnDefaultBranch: false } },
  });
  // Settings left out keep their defaults, one by one.
  assert.deepEqual(parseConfig(config({ loop: { maxMinutes: 30 } })).loop, { ...LOOP_DEFAULTS, maxMinutes: 30 });
  assert.deepEqual(parseConfig(config({ paths: { tests: ["t/**"] } })).paths, {
    workspace: "docs",
    tests: ["t/**"],
    sensitive: DEFAULT_SENSITIVE_PATHS,
    secrets: DEFAULT_SECRET_PATHS,
  });
  // A byte order mark, which some editors add, is not a problem.
  assert.deepEqual(parseConfig(`﻿${config({})}`).gates, []);
});

test("AC-1: a wrong value is refused, with the setting and what is wrong", () => {
  const ok = { name: "test", command: "npm test" };
  const cases: [string, RegExp][] = [
    ["{ schema: 1 }", /^\.doggo-stack\/config\.json is not valid JSON: .*\. Fix it, then try again\.$/],
    ["[1]", /^\.doggo-stack\/config\.json must hold one JSON object, such as \{ "schema": 1 \}\.$/],
    ["{}", /^"schema" in \.doggo-stack\/config\.json must be 1\. It is missing\.$/],
    ['{ "schema": "1" }', /^"schema" in \.doggo-stack\/config\.json must be 1\. It is "1"\.$/],
    [
      '{ "schema": 2 }',
      /written for a newer DOGGO Stack: its schema is 2, and this one reads 1\. Use the newer version here\./,
    ],
    [
      config({ gate: [] }),
      /^"gate" in \.doggo-stack\/config\.json is not a setting\. The settings are: schema, gates, paths, loop, policy\.$/,
    ],
    [
      config({ gates: { test: "npm test" } }),
      /^"gates" in \.doggo-stack\/config\.json must be a list of gates.* It is a set of fields\.$/,
    ],
    [
      config({ gates: ["npm test"] }),
      /^gate 1 in \.doggo-stack\/config\.json must be a set of fields: .* It is "npm test"\.$/,
    ],
    [
      config({ gates: [ok, { command: "x" }] }),
      /^gate 2 in \.doggo-stack\/config\.json needs a "name" .* It is missing\.$/,
    ],
    [
      config({ gates: [{ ...ok, name: "Unit Tests" }] }),
      /^gate 1 in .* needs a "name" in lower case .* It is "Unit Tests"\.$/,
    ],
    [config({ gates: [{ ...ok, name: "a".repeat(41) }] }), /^gate 1 in .* needs a "name"/],
    [
      config({ gates: [ok, ok] }),
      /^two gates in \.doggo-stack\/config\.json are named "test"\. Each gate needs a name of its own\.$/,
    ],
    [
      config({ gates: [{ ...ok, when: "src/**" }] }),
      /^the "test" gate in \.doggo-stack\/config\.json has "when", which is not supported yet: in this version every gate runs every time\.$/,
    ],
    [
      config({ gates: [{ ...ok, cmd: "npm test" }] }),
      /^the "test" gate in \.doggo-stack\/config\.json has "cmd", which is not a gate setting\. A gate has: name, command, timeoutMinutes and files\.$/,
    ],
    [
      config({ gates: [{ name: "test" }] }),
      /^the "test" gate in \.doggo-stack\/config\.json needs a "command" of one line\. It is missing\.$/,
    ],
    [
      config({ gates: [{ ...ok, command: "   " }] }),
      /^the "test" gate .* needs a "command" of one line\. It is " {3}"\.$/,
    ],
    [
      config({ gates: [{ ...ok, command: "npm test\nrm -rf x" }] }),
      /^the "test" gate .* needs a "command" of one line\./,
    ],
    [
      config({ gates: [{ ...ok, command: ["npm", "test"] }] }),
      /^the "test" gate .* needs a "command" of one line\. It is a list\.$/,
    ],
    [
      config({ gates: [{ ...ok, timeoutMinutes: 0 }] }),
      /needs a "timeoutMinutes" that is a whole number from 1 to 1440\. It is 0\.$/,
    ],
    [config({ gates: [{ ...ok, timeoutMinutes: 1.5 }] }), /needs a "timeoutMinutes" .* It is 1\.5\.$/],
    [config({ gates: [{ ...ok, timeoutMinutes: "10" }] }), /needs a "timeoutMinutes" .* It is "10"\.$/],
    [config({ gates: [{ ...ok, timeoutMinutes: 1441 }] }), /needs a "timeoutMinutes" .* It is 1441\.$/],
    [
      config({ paths: ["docs"] }),
      /^"paths" in \.doggo-stack\/config\.json must be a set of settings: workspace, tests, sensitive and secrets\. It is a list\.$/,
    ],
    [
      config({ paths: { test: [] } }),
      /^"paths\.test" in \.doggo-stack\/config\.json is not a setting\. The settings in "paths" are: workspace, tests, sensitive, secrets\.$/,
    ],
    [
      config({ paths: { workspace: "/home/docs" } }),
      /^"paths\.workspace" in \.doggo-stack\/config\.json cannot be used: /,
    ],
    [config({ paths: { workspace: "../docs" } }), /^"paths\.workspace" .* cannot be used: /],
    [config({ paths: { workspace: "docs/" } }), /^"paths\.workspace" .* cannot be used: /],
    [config({ paths: { workspace: 7 } }), /^"paths\.workspace" .* cannot be used: it is not a path\./],
    [
      config({ paths: { workspace: ".git/docs" } }),
      /^"paths\.workspace" .* cannot be used: it is inside git's own folder\./,
    ],
    [
      config({ paths: { workspace: ".doggo-stack" } }),
      /^"paths\.workspace" .* cannot be used: it is inside \.doggo-stack, which holds DOGGO Stack's own files\.$/,
    ],
    [config({ paths: { workspace: ".doggo-stack/docs" } }), /it is inside \.doggo-stack/],
    [
      config({ paths: { tests: "test/**" } }),
      /^"paths\.tests" in \.doggo-stack\/config\.json must be a list of path patterns, such as \["test\/\*\*"\]\. It is "test\/\*\*"\.$/,
    ],
    [
      config({ paths: { tests: ["test/**", "[ab].ts"] } }),
      /^"paths\.tests" in \.doggo-stack\/config\.json holds "\[ab\]\.ts", which cannot be used: only \*, \? and \*\* are understood in a pattern\.$/,
    ],
    [
      config({ paths: { sensitive: ["/etc/passwd"] } }),
      /^"paths\.sensitive" .* holds "\/etc\/passwd", which cannot be used: /,
    ],
    [
      config({ paths: { sensitive: [3] } }),
      /^"paths\.sensitive" .* holds 3, which cannot be used: it is not a pattern\.$/,
    ],
    [
      config({ loop: true }),
      /^"loop" in \.doggo-stack\/config\.json must be a set of settings: mode, maxStoriesPerRun, .* It is true\.$/,
    ],
    [
      config({ loop: { maxStories: 2 } }),
      /^"loop\.maxStories" in \.doggo-stack\/config\.json is not a setting\. The settings in "loop" are: mode, /,
    ],
    [
      config({ loop: { mode: "auto" } }),
      /^"loop\.mode" in \.doggo-stack\/config\.json must be hitl or unattended\. It is "auto"\.$/,
    ],
    [
      config({ loop: { maxStoriesPerRun: 0 } }),
      /^"loop\.maxStoriesPerRun" .* must be a whole number, 1 or more\. It is 0\.$/,
    ],
    [
      config({ loop: { maxFixAttempts: -1 } }),
      /^"loop\.maxFixAttempts" .* must be a whole number, 0 or more\. It is -1\.$/,
    ],
    [config({ loop: { maxMinutes: 1.5 } }), /^"loop\.maxMinutes" .* It is 1\.5\.$/],
    [config({ loop: { maxGateRuns: null } }), /^"loop\.maxGateRuns" .* It is null\.$/],
    [config({ loop: { maxChangedFiles: "40" } }), /^"loop\.maxChangedFiles" .* It is "40"\.$/],
  ];
  for (const [text, message] of cases) {
    assert.throws(
      () => parseConfig(text),
      (error: unknown) => error instanceof ConfigError && message.test(error.message),
      `${text} should be refused with ${message}`,
    );
  }
});

test("AC-1: a project with no config has the defaults, and a config that is there is read strictly", (t) => {
  assert.deepEqual(readConfig(folder(t)), parseConfig('{ "schema": 1 }'));
  const root = folder(t, { ".doggo-stack/config.json": config({ paths: { workspace: "notes" } }) });
  assert.equal(readConfig(root).paths.workspace, "notes");
  const broken = folder(t, { ".doggo-stack/config.json": config({ gates: "npm test" }) });
  assert.throws(() => readConfig(broken), ConfigError);
});

test("path patterns: * and ? stay within a name, ** spans folders, and a pattern with no slash matches at any depth", () => {
  const cases: [string, string[], string[]][] = [
    // pattern, paths it matches, paths it does not
    ["*.test.*", ["a.test.js", "src/deep/a.test.ts"], ["src/atest.ts", "a.test"]],
    ["**/test/**", ["test/a.js", "pkg/test/b/c.js"], ["test", "src/testing/a.js", "contest/a.js"]],
    ["test_*.py", ["test_main.py", "tests/test_main.py"], ["tests/main_test.py", "test_main.pyc"]],
    [
      ".github/workflows/**",
      [".github/workflows/ci.yml", ".github/workflows/sub/x.yml"],
      [".github/ci.yml", "a/.github/workflows/ci.yml"],
    ],
    ["package.json", ["package.json", "packages/web/package.json"], ["package.json5", "my-package.json"]],
    ["src/?.ts", ["src/a.ts"], ["src/ab.ts", "src/a/b.ts", "lib/src/a.ts"]],
    ["docs/**/*.md", ["docs/a.md", "docs/x/y/a.md"], ["docs/a.txt", "other/docs/a.md"]],
    ["a.b", ["a.b"], ["axb"]],
    ["a+b(c)$", ["a+b(c)$"], ["aab(c)$", "a+bc"]],
    [".mocharc*", [".mocharc.json", "pkg/.mocharc.yml"], ["mocharc.json"]],
    ["Jenkinsfile", ["Jenkinsfile"], ["Jenkinsfile.bak", "jenkinsfile"]],
    ["**", ["a", "a/b/c"], []],
  ];
  for (const [pattern, yes, no] of cases) {
    assert.equal(globProblem(pattern), null, pattern);
    for (const path of yes) assert.ok(matchesGlob(path, pattern), `${pattern} should match ${path}`);
    for (const path of no) assert.ok(!matchesGlob(path, pattern), `${pattern} should not match ${path}`);
  }
  assert.ok(matchesAny("src/a.spec.ts", ["*.test.*", "*.spec.*"]));
  assert.ok(!matchesAny("src/a.ts", ["*.test.*", "*.spec.*"]));
  assert.ok(!matchesAny("src/a.ts", []));
});

test("path patterns: anything that could mean more or less than it seems is refused, with why", () => {
  const cases: [unknown, RegExp][] = [
    ["", /not a pattern/],
    ["  ", /not a pattern/],
    [5, /not a pattern/],
    ["/abs/path", /inside the project, written with forward slashes/],
    ["src\\a.ts", /forward slashes/],
    ["a\0b", /forward slashes/],
    ["[ab].ts", /only \*, \? and \*\* are understood/],
    ["*.{js,ts}", /only \*, \? and \*\* are understood/],
    ["!keep.ts", /only \*, \? and \*\* are understood/],
    ["test/", /to match everything in a folder, write test\/\*\*/],
    ["a//b", /plain path inside the project/],
    ["./src/*.ts", /plain path inside the project/],
    ["src/../secret", /plain path inside the project/],
    ["a/**b", /\*\* must stand alone between slashes/],
    ["**.ts", /\*\* must stand alone between slashes/],
  ];
  for (const [pattern, why] of cases) assert.match(globProblem(pattern) ?? "accepted", why, String(pattern));
});

test("AC-2: the lint and test scripts become gates, lint first, run with the package manager in use", (t) => {
  const scripts = { scripts: { test: "node --test", lint: "biome check ." } };
  const cases: [Record<string, string>, string, string][] = [
    [pkg(scripts), "npm run lint", "npm test"],
    [{ ...pkg(scripts), "package-lock.json": "{}" }, "npm run lint", "npm test"],
    [{ ...pkg(scripts), "pnpm-lock.yaml": "" }, "pnpm run lint", "pnpm test"],
    [{ ...pkg(scripts), "yarn.lock": "" }, "yarn run lint", "yarn test"],
    // `bun test` runs Bun's own test runner, not the script.
    [{ ...pkg(scripts), "bun.lock": "" }, "bun run lint", "bun run test"],
    [{ ...pkg(scripts), "bun.lockb": "" }, "bun run lint", "bun run test"],
    // The packageManager field says it outright, and wins over a lock file.
    [{ ...pkg({ ...scripts, packageManager: "pnpm@9.12.0" }), "yarn.lock": "" }, "pnpm run lint", "pnpm test"],
    [pkg({ ...scripts, packageManager: "yarn@4.5.0" }), "yarn run lint", "yarn test"],
    [pkg({ ...scripts, packageManager: "something@1.0.0" }), "npm run lint", "npm test"],
  ];
  // The test gate also says how to run some test files only: the same command, with the files at the end.
  const testGate = (command: string) => ({ ...gate("test", command), files: `${command} {files}` });
  for (const [files, lint, testCommand] of cases) {
    assert.deepEqual(proposeGates(folder(t, files)), {
      gates: [gate("lint", lint), testGate(testCommand)],
      note: null,
    });
  }
  assert.deepEqual(proposeGates(folder(t, pkg({ scripts: { test: "vitest run" } }))).gates, [testGate("npm test")]);
  assert.deepEqual(proposeGates(folder(t, pkg({ scripts: { lint: "eslint ." } }))).gates, [
    gate("lint", "npm run lint"),
  ]);
});

test("AC-2: where there is nothing to propose, no gate is proposed, and the note says why", (t) => {
  const cases: [Record<string, string>, RegExp][] = [
    [{ "pyproject.toml": "[project]\n" }, /^This is not a Node project, so DOGGO Stack proposes no gates\.$/],
    [{ "package.json": "{ not json" }, /^package\.json cannot be read, so DOGGO Stack proposes no gates\.$/],
    [{ "package.json": "[]" }, /cannot be read/],
    [pkg({}), /^package\.json has no "lint" or "test" script, so DOGGO Stack proposes no gates\.$/],
    [pkg({ scripts: { test: " ", lint: "" } }), /no "lint" or "test" script/],
    [pkg({ scripts: { test: 5 } }), /no "lint" or "test" script/],
    [pkg({ scripts: "npm test" }), /no "lint" or "test" script/],
    [pkg({ scripts: { build: "tsc" } }), /no "lint" or "test" script/],
    // What `npm init` writes always fails, so as a gate it would fail every story.
    [
      pkg({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }),
      /the placeholder that npm writes, which always fails, so it is left out\.$/,
    ],
  ];
  for (const [files, note] of cases) {
    const proposed = proposeGates(folder(t, files));
    assert.deepEqual(proposed.gates, [], JSON.stringify(files));
    assert.match(proposed.note ?? "", note);
  }
  const placeholder = 'echo "Error: no test specified" && exit 1';
  const withLint = proposeGates(folder(t, pkg({ scripts: { test: placeholder, lint: "eslint ." } })));
  assert.deepEqual(withLint.gates, [gate("lint", "npm run lint")]);
  assert.match(withLint.note ?? "", /placeholder/);
});

test("AC-5: the workspace is docs, unless docs/stories or docs/memory holds files of the project's own", (t) => {
  const own = newStoryText("S-001", "Sign in");
  const cases: [Record<string, string>, string | null][] = [
    // files, then the first file of the project's own that is found, or null when the workspace is docs
    [{}, null],
    [{ "docs/README.md": "# Docs\n", "docs/api/index.md": "x\n" }, null],
    [{ "docs/stories/login.md": "# Login\n" }, "docs/stories/login.md"],
    [{ "docs/memory/architecture.md": "x\n" }, "docs/memory/architecture.md"],
    // Stories and memory that DOGGO Stack made, for example before an uninstall, do not count.
    [
      { "docs/stories/S-001-sign-in.md": own, "docs/memory/PROJECT.md": "x\n", "docs/memory/LEARNINGS.md": "x\n" },
      null,
    ],
    [{ "docs/stories/S-001-sign-in.md": own.replaceAll("\n", "\r\n") }, null],
    [
      { "docs/stories/S-001-sign-in.md": "# A story of the project's own, with no front matter\n" },
      "docs/stories/S-001-sign-in.md",
    ],
    [{ "docs/stories/S-001-sign-in.md": "---\nid: S-001\ntitle: never closed\n" }, "docs/stories/S-001-sign-in.md"],
    [{ "docs/stories/story-1.md": own }, "docs/stories/story-1.md"],
    [{ "docs/stories/S-001-a.md": own, "docs/stories/z.md": "x\n" }, "docs/stories/z.md"],
    // Hidden files, such as the ones file managers add, do not count.
    [{ "docs/stories/.DS_Store": "x", "docs/memory/.keep": "" }, null],
    [{ "docs/stories/old/S-001-a.md": own }, "docs/stories/old"],
    [{ "docs/stories": "a file where the folder would be\n" }, "docs/stories"],
    [{ "docs/memory/notes.md": "x\n", "docs/stories/a.md": "x\n" }, "docs/stories/a.md"],
  ];
  for (const [files, foreign] of cases) {
    const proposed = proposeWorkspace(folder(t, files));
    if (foreign === null) assert.deepEqual(proposed, { workspace: "docs", note: null }, JSON.stringify(files));
    else {
      const where = foreign.split("/").slice(0, 2).join("/");
      assert.deepEqual(
        proposed,
        {
          workspace: "docs/doggo-stack",
          note: `${where} already holds files of yours, such as ${foreign}, so DOGGO Stack keeps its own in docs/doggo-stack.`,
        },
        JSON.stringify(files),
      );
    }
  }
  const empty = folder(t);
  mkdirSync(join(empty, "docs/stories"), { recursive: true });
  assert.equal(proposeWorkspace(empty).workspace, "docs", "an empty folder holds nothing of anyone's");
});

test("S-029 AC-1: the policy has three classes; a class left out keeps its defaults, less what the other holds", () => {
  assert.deepEqual(POLICY_DEFAULTS.never, ["merge-pull-request", "force-push", "push-default-branch"]);
  assert.equal(POLICY_DEFAULTS.standing.commit, false, "the standing authorisation to commit is off");
  for (const id of ["recursive-delete", "publish", "deploy", "dependencies", "ci-config", "agent-settings"])
    assert.ok(POLICY_DEFAULTS.approval.includes(id as never), id);
  // Moving one rule takes one change.
  const moved = parseConfig(config({ policy: { never: [...POLICY_DEFAULTS.never, "deploy"] } })).policy;
  assert.ok(moved.never.includes("deploy"));
  assert.ok(!moved.approval.includes("deploy"));
  const off = parseConfig(config({ policy: { approval: ["publish"] } })).policy;
  assert.deepEqual(off, {
    never: POLICY_DEFAULTS.never,
    approval: ["publish"],
    standing: { commit: false, commitOnDefaultBranch: false },
  });
  const cases: [object, RegExp][] = [
    [{ policy: [] }, /^"policy" in .* must be a set of settings: never, approval and standing\. It is a list\.$/],
    [
      { policy: { ask: [] } },
      /^"policy\.ask" in .* is not a setting\. The settings in "policy" are: never, approval, standing\.$/,
    ],
    [{ policy: { never: "force-push" } }, /^"policy\.never" .* must be a list of rules, such as \["force-push"\]\./],
    [
      { policy: { never: ["push"] } },
      /^"policy\.never" .* holds "push", which is not a rule\. The rules are: merge-pull-request, /,
    ],
    [
      { policy: { never: ["deploy"], approval: ["deploy"] } },
      /^"policy" .* has "deploy" in both never and approval\. Put each rule in one of them\.$/,
    ],
    [
      { policy: { standing: { commit: "yes" } } },
      /^"policy\.standing\.commit" .* must be true or false\. It is "yes"\.$/,
    ],
    [{ policy: { standing: { push: true } } }, /^"policy\.standing\.push" .* is not a setting\./],
    [
      { policy: { standing: { commitOnDefaultBranch: 1 } } },
      /^"policy\.standing\.commitOnDefaultBranch" .* must be true or false\. It is 1\.$/,
    ],
  ];
  for (const [settings, message] of cases)
    assert.throws(
      () => parseConfig(config(settings)),
      (error: Error) => error instanceof ConfigError && message.test(error.message),
      JSON.stringify(settings),
    );
});

test("the config init writes holds the schema, the gates and the workspace, and reads back as the proposal", () => {
  const gates = [gate("lint", "npm run lint"), gate("test", "npm test")];
  const text = configSeed(gates, "docs/doggo-stack");
  // The policy is written out with its defaults, so that it can be seen and changed (S-029).
  assert.deepEqual(JSON.parse(text), {
    schema: 1,
    gates,
    paths: { workspace: "docs/doggo-stack" },
    policy: POLICY_DEFAULTS,
  });
  assert.ok(text.endsWith("}\n"));
  assert.match(text, /^ {2}"schema": 1,$/m, "it is laid out for people to edit");
  const read = parseConfig(text);
  assert.deepEqual(read.gates, gates);
  assert.equal(read.paths.workspace, "docs/doggo-stack");
  assert.deepEqual(read.loop, LOOP_DEFAULTS);
  assert.deepEqual(parseConfig(configSeed([], "docs")).gates, []);
});

test("an approval binds each gate's name, command and time limit, and their order", () => {
  const gates = [gate("lint", "npm run lint"), gate("test", "npm test")];
  const hash = gatesHash(gates);
  assert.match(hash, /^sha256:[0-9a-f]{64}$/);
  assert.equal(gatesHash(structuredClone(gates)), hash);
  // The order of a gate's keys is not part of it.
  assert.equal(gatesHash([{ timeoutMinutes: 10, command: "npm run lint", name: "lint" }, gates[1] as Gate]), hash);
  const changes: Gate[][] = [
    [gate("eslint", "npm run lint"), gate("test", "npm test")],
    [gate("lint", "npm run lint"), gate("test", "npm test -- --bail")],
    [gate("lint", "npm run lint"), gate("test", "npm test", 60)],
    [gate("test", "npm test"), gate("lint", "npm run lint")],
    [gate("test", "npm test")],
    [...gates, gate("build", "npm run build")],
    [],
  ];
  for (const changed of changes) assert.notEqual(gatesHash(changed), hash, JSON.stringify(changed));
});

test("S-013: a gate's files command holds {files} once, on one line, and only one gate may have one", () => {
  const read = (gates: object[]) => parseConfig(JSON.stringify({ schema: 1, gates }));
  const withFiles = { name: "test", command: "npm test", files: "  npm test {files}  " };
  assert.deepEqual(read([withFiles]).gates, [{ ...gate("test", "npm test"), files: "npm test {files}" }]);
  for (const files of ["npm test", "npm test {files} {files}", "npm test\n{files}", 5, ""])
    assert.throws(
      () => read([{ ...withFiles, files }]),
      /^ConfigError: the "test" gate in \.doggo-stack\/config\.json needs a "files" of one line with \{files\} in it once/,
      String(files),
    );
  assert.throws(
    () => read([withFiles, { name: "e2e", command: "npm run e2e", files: "npm run e2e {files}" }]),
    /^ConfigError: the "e2e" gate in \.doggo-stack\/config\.json has "files", and so has the "test" gate\./,
  );
});

test("S-013: what runs a story's tests is approved with the gates, and a gate without it hashes as before", () => {
  const plain = [gate("test", "npm test")];
  const withFiles = [{ ...gate("test", "npm test"), files: "npm test {files}" }];
  // The hash of a gate without files is the one approvals made before files existed.
  assert.equal(
    gatesHash(plain),
    gatesHash(JSON.parse('[{ "name": "test", "command": "npm test", "timeoutMinutes": 10 }]') as Gate[]),
  );
  assert.notEqual(gatesHash(withFiles), gatesHash(plain));
  assert.notEqual(gatesHash([{ ...gate("test", "npm test"), files: "npx vitest run {files}" }]), gatesHash(withFiles));
  // An approval with files reads back whole.
  const approval = { hash: gatesHash(withFiles), date: "2026-12-10", gates: withFiles };
  assert.deepEqual(parseApprovals(approvalsText(approval)), approval);
});

test("an approval record is read only when it is whole and matches itself", () => {
  const gates = [gate("test", "npm test")];
  const approval = { hash: gatesHash(gates), date: "2026-12-10", gates };
  const text = approvalsText(approval);
  assert.deepEqual(parseApprovals(text), approval);
  assert.deepEqual(JSON.parse(text), { schema: 1, gates: approval });
  assert.equal(parseApprovals('{ "schema": 1 }'), null);
  assert.equal(parseApprovals('{ "schema": 1, "gates": null }'), null);

  const record = JSON.parse(text);
  const cases: [string, RegExp][] = [
    ["{ broken", /\(it is not valid JSON\)/],
    ["[]", /\(it has no schema this DOGGO Stack reads\)/],
    [JSON.stringify({ ...record, schema: 2 }), /\(it has no schema this DOGGO Stack reads\)/],
    [JSON.stringify({ ...record, stories: {} }), /\(it holds something DOGGO Stack did not write\)/],
    [
      JSON.stringify({ ...record, gates: { ...approval, hash: undefined } }),
      /\(its record of the gates is not complete\)/,
    ],
    [JSON.stringify({ ...record, gates: { ...approval, date: 20261210 } }), /not complete/],
    [JSON.stringify({ ...record, gates: { ...approval, gates: [{ ...gates[0], when: "x" }] } }), /not complete/],
    [
      JSON.stringify({ ...record, gates: { ...approval, gates: [{ name: "test", command: "npm test" }] } }),
      /not complete/,
    ],
    // Edited by hand: the gates no longer match the hash that was approved.
    [
      JSON.stringify({ ...record, gates: { ...approval, gates: [gate("test", "true")] } }),
      /\(its hash does not match the gates it lists\)/,
    ],
  ];
  for (const [bad, why] of cases) {
    assert.throws(
      () => parseApprovals(bad),
      (error: unknown) =>
        error instanceof ApprovalsError &&
        why.test(error.message) &&
        error.message.startsWith(`${APPROVALS_PATH} cannot be read (`) &&
        error.message.endsWith(
          'Approve the gates again with "node .doggo-stack/bin/doggo-stack.mjs gate approve" in a terminal.',
        ),
      bad,
    );
  }
});

test("an approval is dated with the day it is where the person is, as YYYY-MM-DD", () => {
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(today(new Date(2026, 11, 31, 0, 0)), "2026-12-31");
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test("S-040 AC-1: the commit authorisation and its default branch setting are read as written, and both are off by default", () => {
  assert.deepEqual(POLICY_DEFAULTS.standing, { commit: false, commitOnDefaultBranch: false });
  assert.deepEqual(parseConfig(config({})).policy.standing, { commit: false, commitOnDefaultBranch: false });
  // A config written before the second setting existed keeps it off.
  assert.deepEqual(parseConfig(config({ policy: { standing: { commit: true } } })).policy.standing, {
    commit: true,
    commitOnDefaultBranch: false,
  });
  assert.deepEqual(
    parseConfig(config({ policy: { standing: { commit: true, commitOnDefaultBranch: true } } })).policy.standing,
    { commit: true, commitOnDefaultBranch: true },
  );
  assert.throws(
    () => parseConfig(config({ policy: { standing: [] } })),
    /"policy\.standing" .* must be a set of settings: commit and commitOnDefaultBranch\. It is a list\.$/,
  );
});

test("S-041 AC-3: the patterns of files that look like secrets are a setting, whose defaults cover env files, private keys and credentials", () => {
  const { secrets } = parseConfig(config({})).paths;
  assert.deepEqual(secrets, DEFAULT_SECRET_PATHS);
  for (const path of [
    ".env",
    "app/.env",
    ".env.local",
    "config/.env.production",
    "certs/server.pem",
    "tls/server.key",
    "keys/store.p12",
    "home/.ssh/id_rsa",
    "id_ed25519",
    ".aws/credentials",
    "gcp/credentials.json",
    "deploy/service-account-prod.json",
    ".netrc",
  ])
    assert.ok(matchesAny(path, secrets), path);
  for (const path of ["src/env.ts", "README.md", "docs/keys.md", "src/credentials.ts", "id_rsa.pub", "key.ts"])
    assert.ok(!matchesAny(path, secrets), path);
  // A list of its own replaces the defaults, and is checked like every list of patterns.
  assert.deepEqual(parseConfig(config({ paths: { secrets: ["private/**"] } })).paths.secrets, ["private/**"]);
  assert.throws(
    () => parseConfig(config({ paths: { secrets: ["[ab].env"] } })),
    /"paths\.secrets" .* holds "\[ab\]\.env", which cannot be used: only \*, \? and \*\* are understood in a pattern\.$/,
  );
});
