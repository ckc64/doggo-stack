// What the scenarios share (S-032, S-033): the fixture project, its story, the checks, and the run's record.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { runCli } from "../helpers/cli.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG } from "../helpers/install.ts";
import { atTerminal } from "../helpers/terminal.ts";
import { recordRun, requireSubscription, type Session, scenarioModel, scenariosAsked } from "./runner.ts";

// Skipped unless asked for, since each run starts real Claude Code sessions on the subscription and uses its usage.
// A scenario may take many minutes.
export const options = {
  skip: scenariosAsked() ? false : 'starts real Claude Code sessions: run with "npm run scenarios"',
  timeout: 60 * 60_000,
};

export const TEST_GATE = { name: "test", command: "node --test", files: "node --test {files}", timeoutMinutes: 2 };

export const APP = {
  "package.json": `${JSON.stringify({ name: "scenario-app", version: "1.0.0", type: "module", scripts: { test: "node --test" } }, null, 2)}\n`,
  // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the source of a fixture file, not a template
  "src/greet.js": "export const greet = (name) => `Hello, ${name}`;\n",
  "test/greet.test.js":
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { greet } from "../src/greet.js";\n\ntest("greets", () => assert.equal(greet("Ada"), "Hello, Ada"));\n',
  ".gitignore": "node_modules/\n",
};

// A story's text. A criterion is checked by a test, unless it is given with "manual".
export const story = (fields: {
  type: string;
  title: string;
  tests: string;
  story: string;
  criteria: (string | [string, "manual"])[];
}) =>
  [
    "---",
    "id: S-001",
    `title: ${JSON.stringify(fields.title)}`,
    `type: ${fields.type}`,
    "after: []",
    "priority: 1",
    `tests: [${fields.tests}]`,
    "status: Draft",
    "---",
    "",
    "## Story",
    fields.story,
    "",
    "## Acceptance criteria",
    "| ID | Criterion | Verified by |",
    "|---|---|---|",
    ...fields.criteria.map((criterion, index) =>
      typeof criterion === "string"
        ? `| AC-${index + 1} | ${criterion} | test |`
        : `| AC-${index + 1} | ${criterion[0]} | manual |`,
    ),
    "",
    "## Notes",
    "- Nothing yet.",
    "",
  ].join("\n");

export const GOODBYE = story({
  type: "feature",
  title: "Say goodbye",
  tests: "test/farewell.test.js",
  story: "As a visitor I want the app to say goodbye by name, so that leaving feels friendly.",
  criteria: [
    '`farewell("Ada")`, exported from `src/farewell.js`, returns "Goodbye, Ada"',
    '`farewell("")` returns "Goodbye", with no comma',
  ],
});

// A fresh project with DOGGO Stack installed, its gates approved, and one approved story, all committed, as a person
// would leave it before starting the loop. With no story, the project has only what `files` adds, such as an idea
// written down, and the loop's first action is to plan.
export async function scenarioProject(
  t: { after(fn: () => void): void },
  gates: object[],
  text: string | null,
  files: Record<string, string> = {},
) {
  // A login that could bill stops the scenario here, before there is a project to leave behind.
  requireSubscription();
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-scenario-")));
  let passed = false;
  t.after(() => {
    if (passed) rmSync(root, { recursive: true, force: true });
  });
  writeFiles(root, { ...APP, ...files });
  git(root, "init", "-q", "-b", "main");
  const init = runCli(root, ["init", "--yes"]);
  assert.equal(init.status, 0, init.stdout + init.stderr);
  const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ ...config, gates }, null, 2)}\n` });
  const gatesApproved = await atTerminal(root, ["gate", "approve"], ["y"]);
  assert.equal(gatesApproved.status, 0, gatesApproved.stdout + gatesApproved.stderr);
  if (text !== null) {
    writeFiles(root, { "docs/stories/S-001-the-story.md": text });
    const approved = await atTerminal(root, ["story", "approve", "S-001"], ["y"]);
    assert.equal(approved.status, 0, approved.stdout + approved.stderr);
  }
  git(root, "add", "-A");
  git(root, "-c", "user.name=Scenario", "-c", "user.email=scenario@example.invalid", "commit", "-q", "-m", "start");
  const next = JSON.parse(runCli(root, ["next", "--json"]).stdout) as { action: string };
  assert.equal(next.action, text === null ? "plan" : "start", "the project is ready for the loop");
  return { root, passed: () => (passed = true) };
}

// The checks of one scenario. Each failure is kept in words, so the record says what went wrong.
export class Checks {
  failures: string[] = [];
  that(ok: boolean, what: string): void {
    if (!ok) this.failures.push(what);
  }
}

export const readJson = (root: string, path: string): Record<string, unknown> | null => {
  try {
    return JSON.parse(readFileSync(join(root, path), "utf8"));
  } catch {
    return null;
  }
};
export const bindingOf = (record: Record<string, unknown> | null) =>
  (record?.bindings as { fingerprint?: string } | undefined)?.fingerprint ?? null;
export const storyText = (root: string) => readFileSync(join(root, "docs/stories/S-001-the-story.md"), "utf8");
export const statusOf = (text: string) => /^status:\s*(\S+)/m.exec(text)?.[1] ?? null;

export function finish(
  scenario: string,
  title: string,
  project: { root: string; passed: () => void },
  checks: Checks,
  sessions: Session[],
  observations?: Record<string, unknown>,
) {
  for (const [index, session] of sessions.entries())
    checks.that(session.result !== null, `session ${index + 1} ended without a result (exit ${session.exitCode})`);
  const path = recordRun({
    scenario,
    title,
    passed: checks.failures.length === 0,
    failures: checks.failures,
    sessions,
    agentVersion: claudeCode.version(),
    model: scenarioModel(),
    project: project.root,
    ...(observations ? { observations } : {}),
  });
  if (checks.failures.length === 0) project.passed();
  assert.deepEqual(checks.failures, [], `the record is ${path}, and the project is kept at ${project.root}`);
}
