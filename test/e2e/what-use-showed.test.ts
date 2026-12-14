// What use showed in M4, and S-056 fixed: each test is named for its entry in docs/FRICTION.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadContent } from "../../src/core/content.ts";
import { evidencePath } from "../../src/core/evidence.ts";
import { runCli } from "../helpers/cli.ts";
import { done, reasons, startedProject, steps, takeSteps } from "../helpers/closing.ts";
import { git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { evidence, gate, gateCli, gateRepo, setGates, startStory, step } from "../helpers/gates.ts";
import { CONFIG, installedRepo, read, SETTINGS, SKILL } from "../helpers/install.ts";
import { arm, loopProject, nextJson, ok, pause } from "../helpers/loop.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { storyPath } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

const content = loadContent();

test("F-12: /unleash arms the loop for a story that was started before as well", () => {
  const skill = content["skills/unleash/SKILL.md"] ?? "";
  const start = skill.slice(skill.indexOf("## Start"), skill.indexOf("## The loop"));
  const arms = start.split("\n").find((line) => line.includes("`doggo-stack story start <id> --loop`")) ?? "";
  assert.match(arms, /\bno loop is armed\b/i);
  assert.match(arms, /\bstarted (already|before)\b/i);
});

test("F-23: a memory file that the person deleted is no problem, and a deleted config is one", (t) => {
  const root = installedRepo("empty", t);
  rmSync(join(root, "docs/memory/DECISIONS.md"));
  const without = runCli(root, ["doctor"]);
  assert.equal(without.status, 0, without.stdout);
  assert.doesNotMatch(without.stdout, /DECISIONS\.md/);
  rmSync(join(root, CONFIG));
  const broken = runCli(root, ["doctor"]);
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /missing: \.doggo-stack\/config\.json/);
});

test("F-35: with a story started, a baseline that cannot be used is taken again, as the gate says", async (t) => {
  const failing = gate("lint", step("lint", 1));
  const root = gateRepo(t, [failing, gate("test", step("test"))]);
  await atTerminal(root, ["gate", "baseline"], ["y"]);
  startStory(root, { tests: [] });
  const take = async (...answers: string[]) => await atTerminal(root, ["gate", "baseline"], answers);
  // One that can be used is what failed before the story, and stays as it is.
  assert.match((await take("y", "y")).stderr, /S-001 is started\. The baseline is what fails before any story starts/);
  const spoil: [string, () => void, RegExp][] = [
    [
      "other gates",
      () => setGates(root, [failing, gate("test", step("test")), gate("more", step("more"))]),
      /^The baseline was taken with other gates, so it is not used\. Take it again in a terminal with ".* gate baseline"/m,
    ],
    [
      "damaged",
      () => writeFiles(root, { [evidencePath(null, "baseline")]: "{" }),
      /^The baseline cannot be read \(.*\), so it is not used\. Take it again in a terminal with ".* gate baseline"/m,
    ],
  ];
  for (const [what, change, says] of spoil) {
    change();
    const said = gateCli(root);
    assert.equal(said.status, 1, what);
    assert.match(said.stdout, says);
    // A person is asked first whether what the story changed is set aside, and nothing runs without a yes.
    const no = await take("n");
    assert.equal(no.status, 1, what);
    assert.deepEqual(no.asked, ["Is what S-001 changed set aside? [y/N] "], what);
    assert.match(no.stdout, /Nothing was run or recorded\./);
    assert.equal(gateCli(root).status, 1, what);
    const yes = await take("y", "y");
    assert.equal(yes.status, 0, yes.stderr);
    assert.equal(gateCli(root).status, 0, what);
  }
});

// In a folder that only looks like this repository, so that nothing is lost here should one of them ever run.
test("F-39: the programs that the crash tests start refuse to run in this repository's own folder", (t) => {
  const root = makeRepo("empty", t);
  const own = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).name;
  writeFiles(root, { "package.json": `${JSON.stringify({ name: own })}\n`, "rules/one.md": "ours\n" });
  const before = snapshot(root);
  const helpers = fileURLToPath(new URL("../helpers/", import.meta.url));
  for (const name of ["lock-child.ts", "manifest-child.ts", "tx-child.ts", "write-n.mjs"]) {
    const args = ["--experimental-strip-types", "--no-warnings", join(helpers, name)];
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1, name);
    assert.match(result.stderr, /npm test/, name);
    assert.equal(firstDifference(before, snapshot(root)), null, name);
  }
});

test("F-43: git in the tests does no housekeeping of its own in the background", (t) => {
  const root = makeRepo("empty", t);
  assert.equal(git(root, "config", "--get", "maintenance.auto").trim(), "false");
  assert.equal(git(root, "config", "--get", "gc.auto").trim(), "0");
});

test("F-49: the record says that the run of the tests failed and then passed, and not that each test did", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  assert.equal(done(root).status, 0);
  assert.match(
    read(root, storyPath()),
    /^\| AC-1 \| test \| [^|]+, in a run seen failing, then in one that passed \|$/m,
  );
});

test("F-52: what next says of a sign off asks for a note on each manual criterion, and shows how to give it", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  const next = nextJson(root);
  assert.equal(next.action, "signoff");
  assert.match(String(next.do), /\bAC-2\b[^.]*\bnote of what was checked\b/);
  assert.ok(String(next.do).includes('--note "AC-2=<what was checked>"'), String(next.do));
  assert.match(String(next.command), /story signoff S-001$/);
});

type Asked = { tool_name: string; tool_input: Record<string, string> };
const shell = (command: string): Asked => ({ tool_name: "Bash", tool_input: { command } });
function decision(root: string, call: Asked): string | null {
  const input = JSON.stringify({ ...call, permission_mode: "acceptEdits", cwd: root });
  const { stdout } = ok(runCli(root, ["hook", "claude-code", "PreToolUse"], { input }));
  return stdout.trim() === "" ? null : JSON.parse(stdout).hookSpecificOutput.permissionDecision;
}

test("F-55: more commands that change dependencies are asked about, and those that only read them are not", async (t) => {
  const root = await loopProject(t);
  for (const command of [
    "npm audit fix",
    "npm audit fix --force",
    "pnpm audit --fix",
    "go mod edit -require=example.com/x@v1.2.0",
    "go mod tidy",
    "uv lock --upgrade",
    "uv lock -U",
    "uv lock --upgrade-package requests",
    "uv lock -P requests",
    "uv sync -P requests",
    "uv sync --upgrade",
    "uv pip uninstall requests",
    "fvm spawn 3.38.0 pub add http",
  ])
    assert.equal(decision(root, shell(command)), "ask", command);
  for (const command of [
    "npm audit",
    "pnpm audit",
    "go mod download",
    "go mod verify",
    "uv lock",
    "uv lock --check",
    "uv sync",
    "uv pip list",
    "fvm spawn 3.38.0 test",
  ])
    assert.equal(decision(root, shell(command)), null, command);
});

test("F-55: a call of the reviewer's that both guards refuse is recorded once, with spaces around it too", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  const input = JSON.stringify(shell("  rm -rf src "));
  const main = runCli(root, ["hook", "claude-code", "PreToolUse"], { input });
  assert.equal(JSON.parse(main.stdout).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(runCli(root, ["hook", "claude-code", "PreToolUse", "reviewer"], { input }).status, 2);
  assert.equal(ok(pause(root)).stdout.match(/rm -rf src/g)?.length, 1);
});

test("F-56: doctor says that a file the person changed needs nothing, before how to go back to DOGGO Stack's", (t) => {
  const root = installedRepo("empty", t);
  writeFiles(root, { [SKILL]: `${read(root, SKILL)}\nOur own line.\n` });
  const line =
    runCli(root, ["doctor"])
      .stdout.split("\n")
      .find((text) => text.includes(`modified: ${SKILL}`)) ?? "";
  assert.match(line, /Next: Nothing, if the change is yours: it is kept, by update and uninstall too\./);
  assert.match(line, /To give it up and have DOGGO Stack's copy back, delete the file/);
});

test("F-57: doctor says that the sandbox alone still asks, and says it is enough only with commands let run in it", async (t) => {
  const root = await loopProject(t);
  const said = (sandbox: object | null) => {
    const settings = JSON.parse(read(root, SETTINGS));
    writeFiles(root, { [SETTINGS]: `${JSON.stringify({ ...settings, sandbox: sandbox ?? undefined }, null, 2)}\n` });
    const lines = runCli(root, ["doctor", "--unattended"]).stdout.split("\n");
    return lines.find((line) => /^ {2}(ok|warning) +the sandbox is /.test(line)) ?? "";
  };
  const both = '"sandbox": { "enabled": true, "autoAllowBashIfSandboxed": true }';
  assert.match(said(null), /^ {2}warning +the sandbox is off/);
  assert.ok(said(null).includes(both));
  const alone = said({ enabled: true });
  assert.match(
    alone,
    /^ {2}warning +the sandbox is on in \.claude\/settings\.json, and "autoAllowBashIfSandboxed" is not/,
  );
  assert.match(alone, /Claude Code still asks before a shell command that no allow rule covers/);
  assert.ok(alone.includes(both));
  assert.match(said({ enabled: true, autoAllowBashIfSandboxed: true }), /^ {2}ok +the sandbox is on/);
});

const HIGH = "high: the token is logged";

test("F-60: on unchanged code, a review that drops a serious finding is refused, and the finding stays", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["review"]);
  steps.review(root, HIGH, "low: a name could be clearer");
  for (const args of [["--clean"], ["--finding", "low: a name could be clearer"]]) {
    const result = runCli(root, ["story", "review", "S-001", ...args]);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /the token is logged/);
    assert.match(result.stderr, /Fix it, run the gate/);
    assert.match(result.stderr, /a person sets it aside in a terminal with ".* story set-aside S-001"/);
    // A terminal makes no difference, since an agent can have one made.
    const there = await atTerminal(root, ["story", "review", "S-001", ...args], ["y"]);
    assert.equal(there.status, 1);
    assert.deepEqual(there.asked, []);
  }
  assert.deepEqual(evidence(root, "S-001", "review").detail.findings, [
    { severity: "high", text: "the token is logged" },
    { severity: "low", text: "a name could be clearer" },
  ]);
  assert.ok(reasons(done(root)).some((reason) => /1 open finding at critical or high/.test(reason)));
  // Nor does another serious finding take its place. Beside it, it is taken.
  const other = "critical: anyone can sign in";
  const instead = runCli(root, ["story", "review", "S-001", "--finding", other]);
  assert.equal(instead.status, 1, instead.stdout);
  assert.match(instead.stderr, /the token is logged/);
  steps.review(root, other, "critical: The token is logged.");
  // Each of the two is held, and only the one that is left out is named.
  const one = runCli(root, ["story", "review", "S-001", "--finding", other]);
  assert.equal(one.status, 1, one.stdout);
  assert.match(one.stderr, /the token is logged/i);
  assert.doesNotMatch(one.stderr.split("Nothing was recorded")[0] ?? "", /anyone can sign in/);
  // Once the code has changed, a clean review is the next thing to expect.
  writeFiles(root, { "src/sign-in.js": "exports.works = true; // no token in the log\n" });
  steps.gate(root);
  steps.review(root);
});

test("F-60: next and /unleash say what to do where a serious finding is wrong", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["review"]);
  steps.review(root, HIGH);
  const next = nextJson(root);
  assert.equal(next.action, "fix");
  assert.match(String(next.do), /Where a finding is wrong, block the story and say why/);
  assert.match(String(next.do), /a person sets it aside in a terminal with ".* story set-aside S-001", then unblocks/);
  const row = (content["skills/unleash/SKILL.md"] ?? "").split("\n").find((line) => line.startsWith("| `fix` |")) ?? "";
  assert.match(row, /\bwrong\b.*\bblock the story\b/);
});

test("F-60: a person at a terminal sets such a finding aside, and is shown it and asked first", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["review"]);
  const aside = async (...answers: string[]) => await atTerminal(root, ["story", "set-aside", "S-001"], answers);
  const findings = () => evidence(root, "S-001", "review").detail.findings;
  assert.match((await aside("y")).stderr, /no open finding at critical or high/);
  steps.review(root, HIGH, "low: a name could be clearer");
  const before = findings();
  const alone = runCli(root, ["story", "set-aside", "S-001"], { input: "y\n" });
  assert.equal(alone.status, 1);
  assert.match(alone.stdout, /the token is logged/);
  assert.match(alone.stderr, /needs a person at a terminal/);
  const no = await aside("n");
  assert.equal(no.status, 1);
  assert.match(no.stdout, /the token is logged/);
  assert.deepEqual(findings(), before);
  // Nor is it set aside when the code changed while the question was on screen.
  const meanwhile = await atTerminal(
    root,
    ["story", "set-aside", "S-001"],
    [
      () => {
        writeFiles(root, { "src/other.js": "exports.other = true;\n" });
        return "y";
      },
    ],
  );
  assert.equal(meanwhile.status, 1);
  assert.match(meanwhile.stderr, /the code of S-001 or its review changed/);
  assert.deepEqual(findings(), before);
  rmSync(join(root, "src/other.js"));
  // A story that was blocked for it stays blocked, which the command says.
  ok(runCli(root, ["story", "block", "S-001", "--reason", "The finding is wrong.", "--do", "Set it aside."]));
  const yes = await aside("y");
  assert.equal(yes.status, 0, yes.stderr);
  assert.match(yes.stdout, /story unblock S-001/);
  assert.deepEqual(findings(), [{ severity: "low", text: "a name could be clearer" }]);
  // From then on a review of the same code goes by what is left.
  steps.review(root);
});

test("F-60: the guard keeps that command from the agent, also behind a terminal it has made", async (t) => {
  const root = await loopProject(t);
  for (const command of [
    "node .doggo-stack/bin/doggo-stack.mjs story set-aside S-001",
    "script -q /dev/null node .doggo-stack/bin/doggo-stack.mjs story set-aside S-001",
    'script -qc "doggo-stack story set-aside S-001" /dev/null',
  ])
    assert.equal(decision(root, shell(command)), "deny", command);
});

test("F-39: every helper that runs on its own has that refusal", () => {
  const folder = new URL("../helpers/", import.meta.url);
  // The refusal itself, and what is loaded into another program before it starts.
  const others = ["not-here.mjs", "crash-preload.mjs"];
  const own = readdirSync(folder).filter((name) => /-child\.ts$|\.mjs$/.test(name) && !others.includes(name));
  assert.equal(own.length, 4);
  for (const name of own)
    assert.match(readFileSync(new URL(name, folder), "utf8"), /^import "\.\/not-here\.mjs";$/m, name);
});
