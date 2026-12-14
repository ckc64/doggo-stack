// S-011: `gate approve` shows how the gates differ from the approved ones, and only a person at a terminal approves.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gateDiff } from "../../src/cli/commands/gate.ts";
import { APPROVALS_PATH, approvalsText, gatesHash, parseApprovals } from "../../src/core/approvals.ts";
import { today } from "../../src/core/clock.ts";
import type { Gate } from "../../src/core/config.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, installedRepo, read } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { type Answer, atTerminal } from "../helpers/terminal.ts";

const gate = (name: string, command: string, timeoutMinutes = 10): Gate => ({ name, command, timeoutMinutes });
// What init proposes for the fixture: its test gate also says how to run a story's test files (S-013).
const TEST_GATE: Gate = { ...gate("test", "npm test"), files: "npm test {files}" };
const PROPOSED = [gate("lint", "npm run lint"), TEST_GATE];
const QUESTION = "Approve these gates? [y/N] ";
const NO_TERMINAL =
  'doggo-stack gate approve: approving the gates needs a person at a terminal, and this is not one. Nothing was changed. Run "node .doggo-stack/bin/doggo-stack.mjs gate approve" yourself, in a terminal.\n';

// A Node project with a lint and a test script, set up with --yes, so its gates are written and not approved.
function installed(t: Parameters<typeof makeRepo>[1]): string {
  const root = makeRepo("node-agent", t);
  writeFiles(root, {
    "package.json": JSON.stringify({ name: "x", scripts: { lint: "biome check .", test: "node --test" } }),
  });
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  return root;
}

const setGates = (root: string, gates: object[]) =>
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ schema: 1, gates, paths: { workspace: "docs" } }, null, 2)}\n` });
const approvals = (root: string) => parseApprovals(read(root, APPROVALS_PATH));
const approve = (root: string, answer: Answer = "y") => atTerminal(root, ["gate", "approve"], [answer]);

test("AC-4: without a terminal it shows the gates, refuses, and changes nothing", (t) => {
  const root = installed(t);
  const before = snapshot(root);
  // A yes piped in by an agent is not a person's.
  const result = runCli(root, ["gate", "approve"], { input: "y\n" });
  assert.equal(result.status, 1);
  assert.equal(
    result.stdout,
    [
      "No gates are approved in this project yet. These are the gates in .doggo-stack/config.json, in the order they run:",
      "",
      "  + lint  npm run lint  time limit 10 minutes",
      "  + test  npm test      time limit 10 minutes; a story's tests: npm test {files}",
      "",
      "",
    ].join("\n"),
  );
  assert.equal(result.stderr, NO_TERMINAL);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-4: at a terminal, a person's yes approves the gates and records their hash", async (t) => {
  const root = installed(t);
  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, [QUESTION]);
  assert.match(
    result.stdout,
    /\nApproved\. Stories can now be approved against these gates\. Commit \.doggo-stack\/approvals\.json with the config\.$/,
  );
  assert.deepEqual(approvals(root), { hash: gatesHash(PROPOSED), date: today(), gates: PROPOSED });

  // Approved, there is nothing to do, so nothing is asked, at a terminal or not.
  const again = await atTerminal(root, ["gate", "approve"]);
  assert.equal(again.status, 0);
  assert.deepEqual(again.asked, []);
  const done = `The gates in .doggo-stack/config.json are approved already, since ${today()}. Nothing to do.`;
  assert.equal(again.stdout, done);
  const piped = runCli(root, ["gate", "approve"]);
  assert.equal(piped.status, 0, piped.stderr);
  assert.equal(piped.stdout, `${done}\n`);
});

test("AC-4: a change is shown line by line against what was approved, and approving it records the new hash", async (t) => {
  const root = installed(t);
  assert.equal((await approve(root)).status, 0);
  const now = [gate("lint", "npm run lint:strict"), TEST_GATE, gate("build", "npm run build", 20)];
  setGates(root, now);

  const before = snapshot(root);
  const shown = runCli(root, ["gate", "approve"]);
  assert.equal(shown.status, 1);
  assert.equal(
    shown.stdout,
    [
      `The gates in .doggo-stack/config.json differ from the ones approved on ${today()}.`,
      "Lines with - were approved and are gone or changed now. Lines with + are new, and not approved:",
      "",
      "  - lint   npm run lint         time limit 10 minutes",
      "  + lint   npm run lint:strict  time limit 10 minutes",
      "    test   npm test             time limit 10 minutes; a story's tests: npm test {files}",
      "  + build  npm run build        time limit 20 minutes",
      "",
      "",
    ].join("\n"),
  );
  assert.equal(shown.stderr, NO_TERMINAL);
  assert.equal(firstDifference(before, snapshot(root)), null, "without a terminal nothing changes");

  const result = await approve(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(approvals(root), { hash: gatesHash(now), date: today(), gates: now });
});

test("AC-4: the order of the gates is part of what is approved", async (t) => {
  const root = installed(t);
  assert.equal((await approve(root)).status, 0);
  setGates(root, [...PROPOSED].reverse());
  const result = await approve(root, "n");
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /\n {2}- lint {2}npm run lint {2}time limit 10 minutes\n {4}test {2}npm test {6}time limit 10 minutes; a story's tests: npm test \{files\}\n {2}\+ lint {2}npm run lint {2}time limit 10 minutes\n/,
  );
});

test("AC-4: saying no, or giving no clear yes, approves nothing", async (t) => {
  const root = installed(t);
  const before = snapshot(root);
  for (const answer of ["n", "", "yes please", null]) {
    const result = await atTerminal(root, ["gate", "approve"], [answer]);
    assert.equal(result.status, 1, `answer ${JSON.stringify(answer)}`);
    assert.deepEqual(result.asked, [QUESTION]);
    assert.match(result.stdout, /\nNothing was approved\.$/);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("AC-4: the gates approved are the gates shown: a change while they are on screen approves nothing", async (t) => {
  const root = installed(t);
  const result = await approve(root, () => {
    setGates(root, [gate("test", "true")]);
    return "y";
  });
  assert.equal(result.status, 1);
  assert.equal(
    result.stderr,
    'doggo-stack gate approve: the gates changed while they were on screen. Nothing was approved. Run "node .doggo-stack/bin/doggo-stack.mjs gate approve" again.',
  );
  assert.equal(readMaybe(root, APPROVALS_PATH), null);
});

test("an approval record that changed while the gates were on screen is not overwritten", async (t) => {
  // For example a teammate's approval that arrived with a pull.
  const theirs = approvalsText({
    hash: gatesHash([gate("test", "npm test")]),
    date: "2026-12-01",
    gates: [gate("test", "npm test")],
  });

  const fresh = installed(t);
  const appeared = await approve(fresh, () => {
    writeFiles(fresh, { [APPROVALS_PATH]: theirs });
    return "y";
  });
  assert.equal(appeared.status, 1);
  assert.equal(
    appeared.stderr,
    "doggo-stack gate approve: .doggo-stack/approvals.json already exists. Nothing was written.",
  );
  assert.equal(read(fresh, APPROVALS_PATH), theirs);

  const changed = installed(t);
  assert.equal((await approve(changed)).status, 0);
  setGates(changed, [gate("test", "npm test")]);
  const result = await approve(changed, () => {
    writeFiles(changed, { [APPROVALS_PATH]: theirs.replace("2026-12-01", "2026-12-02") });
    return "y";
  });
  assert.equal(result.status, 1);
  assert.equal(
    result.stderr,
    "doggo-stack gate approve: .doggo-stack/approvals.json changed while DOGGO Stack was working on it. Nothing was written. Run the command again.",
  );
  assert.match(read(changed, APPROVALS_PATH), /2026-12-02/);
});

test("an approval record that cannot be read is said so, and approving writes a whole one", async (t) => {
  const root = installed(t);
  const records = [
    "{ broken",
    // Edited by hand: the gates no longer match the hash that was approved, so it approves nothing.
    approvalsText({ hash: gatesHash([gate("test", "true")]), date: "2026-12-01", gates: PROPOSED }),
  ];
  const why = [/\(it is not valid JSON\)/, /\(its hash does not match the gates it lists\)/];
  for (const [index, record] of records.entries()) {
    writeFiles(root, { [APPROVALS_PATH]: record });
    const result = await approve(root);
    assert.equal(result.status, 0, result.stderr);
    const [first, second] = result.stdout.split("\n");
    assert.match(
      first ?? "",
      new RegExp(`^\\.doggo-stack/approvals\\.json cannot be read ${(why[index] as RegExp).source}`),
    );
    assert.match(second ?? "", /^No gates are approved in this project yet\./);
    assert.deepEqual(approvals(root), { hash: gatesHash(PROPOSED), date: today(), gates: PROPOSED });
  }
});

test("a project with no gates has nothing to approve, and is told how to add one", (t) => {
  const root = installedRepo("non-node", t);
  const before = snapshot(root);
  const result = runCli(root, ["gate", "approve"]);
  assert.equal(result.status, 1);
  assert.equal(
    result.stderr,
    'doggo-stack gate approve: there are no gates in .doggo-stack/config.json to approve. Add one under "gates", such as { "name": "test", "command": "npm test", "timeoutMinutes": 10 }, then run this again.\n',
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a config that cannot be read is refused, with the setting and what is wrong, and nothing is approved", async (t) => {
  const root = installed(t);
  setGates(root, [{ name: "test", command: "npm test", when: "src/**" }]);
  const before = snapshot(root);
  const result = await approve(root);
  assert.equal(result.status, 1);
  assert.deepEqual(result.asked, []);
  assert.equal(
    result.stderr,
    'doggo-stack gate approve: the "test" gate in .doggo-stack/config.json has "when", which is not supported yet: in this version every gate runs every time.',
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("gate approve needs a git repo with DOGGO Stack set up in it, and its config", (t) => {
  const plain = makeRepo("node-agent", t);
  assert.equal(
    runCli(plain, ["gate", "approve"]).stderr,
    'doggo-stack gate approve: DOGGO Stack is not set up in this project. Run "npx doggo-stack init" first.\n',
  );

  const root = installed(t);
  rmSync(join(root, CONFIG));
  const missing = runCli(root, ["gate", "approve"]);
  assert.equal(missing.status, 1);
  assert.equal(
    missing.stderr,
    'doggo-stack gate approve: .doggo-stack/config.json is missing. Run "node .doggo-stack/bin/doggo-stack.mjs init" to put it back, then try again.\n',
  );

  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-nogit-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const nogit = runCli(dir, ["gate", "approve"]);
  assert.equal(nogit.status, 1);
  assert.match(nogit.stderr, /^doggo-stack gate approve: this folder is not inside a git repository\./);
});

test("a call that is wrong exits with 2 and changes nothing", (t) => {
  const root = installed(t);
  const before = snapshot(root);
  const calls: [string[], RegExp][] = [
    [["gate", "bogus"], /^doggo-stack gate: unknown subcommand "bogus"\. It takes: approve, baseline, or --red\.$/m],
    [["gate", "--bogus"], /^doggo-stack gate: unknown option "--bogus"\. It takes: --red\.$/m],
    [["gate", "constructor"], /^doggo-stack gate: unknown subcommand "constructor"/m],
    [["gate", "approve", "--yes"], /^doggo-stack gate approve: unknown option "--yes"\.$/m],
    [["gate", "approve", "lint"], /^doggo-stack gate approve: unknown argument "lint"\.$/m],
  ];
  for (const [args, pattern] of calls) {
    const result = runCli(root, args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stderr}`);
    assert.match(result.stderr, pattern);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("the difference keeps both lists in order: kept lines, lines taken away (-) and lines added (+)", () => {
  const a = gate("a", "run a");
  const b = gate("b", "run b");
  const c = gate("c", "run c");
  const lines = (diff: string[]) => diff.map((line) => line.replace(/ +time limit.*$/, "").replace(/ +/g, " "));
  assert.deepEqual(lines(gateDiff([], [a, b])), [" + a run a", " + b run b"]);
  assert.deepEqual(lines(gateDiff([a, b], [])), [" - a run a", " - b run b"]);
  assert.deepEqual(lines(gateDiff([a, b, c], [a, b, c])), [" a run a", " b run b", " c run c"]);
  assert.deepEqual(lines(gateDiff([a, b, c], [a, c])), [" a run a", " - b run b", " c run c"]);
  assert.deepEqual(lines(gateDiff([a, c], [a, b, c])), [" a run a", " + b run b", " c run c"]);
  assert.deepEqual(lines(gateDiff([a, b], [a, gate("b", "run b", 20)])), [" a run a", " - b run b", " + b run b"]);
  assert.deepEqual(lines(gateDiff([a, b, c], [c, a, b])), [" + c run c", " a run a", " b run b", " - c run c"]);
});

function readMaybe(root: string, path: string): string | null {
  try {
    return read(root, path);
  } catch {
    return null;
  }
}
