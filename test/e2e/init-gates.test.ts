// S-011: init proposes the gates and the workspace, shows them in the plan, and approves the gates only when a
// person confirms at a terminal.
import assert from "node:assert/strict";
import { existsSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APPROVALS_PATH, approvalsText, gatesHash, parseApprovals } from "../../src/core/approvals.ts";
import { today } from "../../src/core/clock.ts";
import { type Gate, readConfig } from "../../src/core/config.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, installedRepo, read, SKILL } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { atTerminal } from "../helpers/terminal.ts";

const LINT_AND_TEST = {
  "package.json": `${JSON.stringify({ name: "fixture-app", scripts: { lint: "biome check .", test: "node --test" } }, null, 2)}\n`,
};
const PROPOSED: Gate[] = [
  { name: "lint", command: "npm run lint", timeoutMinutes: 10 },
  { name: "test", command: "npm test", timeoutMinutes: 10, files: "npm test {files}" },
];

// A Node project with a lint and a test script, and no DOGGO Stack.
function project(t: Parameters<typeof makeRepo>[1]): string {
  const root = makeRepo("node-agent", t);
  writeFiles(root, LINT_AND_TEST);
  return root;
}

const approvals = (root: string) => parseApprovals(read(root, APPROVALS_PATH));
const approved = (root: string) => existsSync(join(root, APPROVALS_PATH));

test("AC-2: init proposes the lint and test scripts as gates, shows them in the plan, and writes them to the config", (t) => {
  const root = project(t);
  const preview = runCli(root, ["init", "--dry-run"]);
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(
    preview.stdout,
    /^ {2}Gates, the checks every story must pass, in the order they run:\n {4}lint {2}npm run lint {2}time limit 10 minutes\n {4}test {2}npm test {6}time limit 10 minutes; a story's tests: npm test \{files\}\n {2}Confirming this plan approves them\./m,
  );

  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(read(root, CONFIG)), {
    schema: 1,
    gates: PROPOSED,
    paths: { workspace: "docs" },
    policy: POLICY_DEFAULTS,
  });
  assert.deepEqual(readConfig(root).gates, PROPOSED);
});

test("AC-2: where it finds no gate to propose, init proposes none, and the plan says how to add one", (t) => {
  const cases: [string, RegExp][] = [
    ["non-node", /This is not a Node project, so DOGGO Stack proposes no gates\./],
    ["empty", /This is not a Node project/],
  ];
  for (const [name, why] of cases) {
    const root = makeRepo(name as "non-node" | "empty", t);
    const result = runCli(root, ["init", "--yes"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, new RegExp(`^ {2}Gates: none\\. ${why.source}`, "m"));
    assert.match(
      result.stdout,
      /^ {2}To add one, put it under "gates" in \.doggo-stack\/config\.json, then run "npx doggo-stack gate approve" in a terminal\.$/m,
    );
    assert.deepEqual(readConfig(root).gates, []);
    assert.ok(!/gates are not approved/.test(result.stdout), "nothing to approve, so nothing is said about approving");
  }

  // npm's placeholder test script always fails: as a gate it would fail every story.
  const placeholder = makeRepo("node-agent", t);
  writeFiles(placeholder, {
    "package.json": JSON.stringify({ name: "x", scripts: { test: 'echo "Error: no test specified" && exit 1' } }),
  });
  const result = runCli(placeholder, ["init", "--dry-run"]);
  assert.match(result.stdout, /Gates: none\. The "test" script in package\.json is the placeholder that npm writes/);
});

test("AC-3: confirming the plan at a terminal approves the gates it showed, and records their hash", async (t) => {
  const root = project(t);
  const result = await atTerminal(root, ["init"], ["y"]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, ["Write these changes? [y/N] "]);
  assert.match(result.stdout, /Confirming this plan approves them\./);
  assert.match(result.stdout, /^The gates are approved, so stories can be approved against them\.$/m);
  assert.deepEqual(approvals(root), { hash: gatesHash(PROPOSED), date: today(), gates: PROPOSED });
  assert.equal(approvals(root)?.hash, gatesHash(readConfig(root).gates), "what is approved is what the config holds");

  // Run again, it says the gates are approved and asks nothing.
  const again = await atTerminal(root, ["init"]);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(again.asked, []);
  assert.match(again.stdout, /already set up here\. Nothing to do\./);
  assert.ok(!/not approved/.test(again.stdout));
});

test("S-065: at a terminal in a shell that Claude Code started, init writes the gates but does not approve them", async (t) => {
  const root = project(t);
  const result = await atTerminal(root, ["init"], ["y"], { agentShell: true });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.asked, ["Write these changes? [y/N] "]);
  assert.match(
    result.stdout,
    /^ {2}Claude Code started this shell, so they are written but not approved\. Run "npx doggo-stack gate approve" in a terminal of your own\.$/m,
  );
  assert.deepEqual(readConfig(root).gates, PROPOSED);
  assert.ok(!approved(root));
});

test("AC-3: with --yes the gates are written but not approved, and the output says to run gate approve", async (t) => {
  for (const run of [
    (root: string) => runCli(root, ["init", "--yes"]),
    // At a terminal too: --yes means no one looked at the plan.
    (root: string) => atTerminal(root, ["init", "--yes"]),
  ]) {
    const root = project(t);
    const result = await run(root);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /^ {2}With --yes they are written but not approved, because approving needs a person at a terminal\. Run "npx doggo-stack gate approve" there\.$/m,
    );
    assert.match(
      result.stdout,
      /^The gates are not approved yet\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve" in a terminal before you approve a story\.$/m,
    );
    assert.deepEqual(readConfig(root).gates, PROPOSED);
    assert.ok(!approved(root));

    const again = runCli(root, ["init"]);
    assert.match(
      again.stdout,
      /already set up here\. Nothing to do\.\nThe gates are not approved as they stand\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve"/,
    );
  }
});

test("AC-3: a yes that does not come from a terminal writes the plan and approves nothing", (t) => {
  // An agent that runs init and pipes in a yes is not a person at a terminal.
  const root = project(t);
  const result = runCli(root, ["init"], { input: "y\n" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /^ {2}This is not a terminal, so they are written but not approved\. Run "npx doggo-stack gate approve" in a terminal\.$/m,
  );
  assert.match(result.stdout, /The gates are not approved yet\./);
  assert.deepEqual(readConfig(root).gates, PROPOSED);
  assert.ok(!approved(root));
});

test("AC-3: saying no at the terminal writes nothing and approves nothing", async (t) => {
  for (const answer of ["n", "", null, "yes please"]) {
    const root = project(t);
    const before = snapshot(root);
    const result = await atTerminal(root, ["init"], [answer]);
    assert.equal(result.status, 1, `answer ${JSON.stringify(answer)}`);
    assert.match(result.stdout, /Nothing was written\./);
    assert.equal(firstDifference(before, snapshot(root)), null);
  }
});

test("AC-3: a project with no gates gets no approval record", async (t) => {
  const root = makeRepo("non-node", t);
  const result = await atTerminal(root, ["init"], ["y"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!approved(root));
  assert.ok(!/approved/.test(result.stdout));
});

test("AC-3: the gates approved are the gates shown: a change while the plan is on screen writes nothing", async (t) => {
  const root = project(t);
  const before = snapshot(root);
  const result = await atTerminal(
    root,
    ["init"],
    [
      () => {
        // A new script would change the gates the config is written with.
        writeFiles(root, { "package.json": JSON.stringify({ scripts: { test: "node --test" } }) });
        return "y";
      },
    ],
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the project changed while the plan was on screen\. Nothing was written\./);
  const after = snapshot(root);
  after.delete("package.json");
  before.delete("package.json");
  assert.equal(firstDifference(before, after), null);
});

test("AC-3: init approves only where nothing is approved: it never replaces an approval or approves a change", async (t) => {
  const root = project(t);
  assert.equal((await atTerminal(root, ["init"], ["y"])).status, 0);
  const record = read(root, APPROVALS_PATH);

  // A file of DOGGO Stack's goes missing, so init has work to do. The gates in the config are as approved.
  rmSync(join(root, SKILL));
  const same = await atTerminal(root, ["init", "--dry-run"]);
  assert.match(
    same.stdout,
    new RegExp(`^ {2}Gates in \\.doggo-stack/config\\.json, .*\\n(?: {4}.*\\n)+ {2}Approved on ${today()}\\.$`, "m"),
  );

  // Now the gates in the config differ from the approved ones. Confirming the plan must not approve the change.
  const config = JSON.parse(read(root, CONFIG));
  config.gates[1].command = "npm test -- --passWithNoTests";
  writeFiles(root, { [CONFIG]: JSON.stringify(config) });
  const changed = await atTerminal(root, ["init"], ["y"]);
  assert.equal(changed.status, 0, changed.stderr);
  assert.match(
    changed.stdout,
    new RegExp(
      `^ {2}They differ from the gates approved on ${today()}\\. Run "node .doggo-stack/bin/doggo-stack.mjs gate approve" in a terminal to see how, and to approve them\\.$`,
      "m",
    ),
  );
  assert.ok(existsSync(join(root, SKILL)), "the plan was carried out");
  assert.equal(read(root, APPROVALS_PATH), record, "the approval is as it was");
  assert.match(
    (await atTerminal(root, ["init"])).stdout,
    /Nothing to do\.\nThe gates are not approved as they stand\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve" in a terminal to review them\./,
  );
});

test("AC-3: a config that is already there is the one in force: its gates are shown, and approved when confirmed", async (t) => {
  // For example one kept by an uninstall, or written by hand before init.
  const root = project(t);
  const own: Gate[] = [{ name: "check", command: "make check", timeoutMinutes: 30 }];
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ schema: 1, gates: own, paths: { workspace: "notes" } })}\n` });
  const result = await atTerminal(root, ["init"], ["y"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /^ {2}Gates in \.doggo-stack\/config\.json, the checks every story must pass, in the order they run:\n {4}check {2}make check {2}time limit 30 minutes$/m,
  );
  assert.match(
    result.stdout,
    /^ {2}Workspace: notes, as set in \.doggo-stack\/config\.json\. Stories go in notes\/stories, and memory in notes\/memory\.$/m,
  );
  assert.deepEqual(approvals(root)?.gates, own);
  assert.ok(
    existsSync(join(root, "notes/memory/PROJECT.md")),
    "the memory is seeded in the workspace the config names",
  );

  // A config that cannot be read approves nothing, and the plan says what is wrong with it.
  const broken = project(t);
  writeFiles(broken, {
    [CONFIG]: '{ "schema": 1, "gates": [{ "name": "test", "command": "npm test", "when": "src/**" }] }',
  });
  const shown = await atTerminal(broken, ["init"], ["y"]);
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(
    shown.stdout,
    /^ {2}Gates: the "test" gate in \.doggo-stack\/config\.json has "when", which is not supported yet/m,
  );
  assert.ok(!approved(broken));
});

test("AC-3: a config that is already there and changes while the plan is on screen approves nothing", async (t) => {
  // The plan itself is the same, since the config is the project's and is left as it is. The gates are not.
  const root = project(t);
  writeFiles(root, {
    [CONFIG]: `${JSON.stringify({ schema: 1, gates: [{ name: "check", command: "make check" }] })}\n`,
  });
  const before = snapshot(root);
  const result = await atTerminal(
    root,
    ["init"],
    [
      () => {
        writeFiles(root, {
          [CONFIG]: `${JSON.stringify({ schema: 1, gates: [{ name: "check", command: "true" }] })}\n`,
        });
        return "y";
      },
    ],
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the project changed while the plan was on screen\. Nothing was written\./);
  const after = snapshot(root);
  for (const shot of [before, after]) shot.delete(CONFIG);
  assert.equal(firstDifference(before, after), null);
});

test("AC-3: an approval record that appears while the plan is on screen is not overwritten, and nothing is written", async (t) => {
  // For example a teammate's approval that arrived with a pull.
  const root = project(t);
  writeFiles(root, { [CONFIG]: `${JSON.stringify({ schema: 1, gates: PROPOSED })}\n` });
  const theirs = approvalsText({ hash: gatesHash([]), date: "2026-12-01", gates: [] });
  const before = snapshot(root);
  const result = await atTerminal(
    root,
    ["init"],
    [
      () => {
        writeFiles(root, { [APPROVALS_PATH]: theirs });
        return "y";
      },
    ],
  );
  assert.equal(result.status, 1);
  assert.equal(result.stderr, "doggo-stack init: .doggo-stack/approvals.json already exists. Nothing was written.");
  assert.equal(read(root, APPROVALS_PATH), theirs);
  const after = snapshot(root);
  after.delete(APPROVALS_PATH);
  assert.equal(firstDifference(before, after), null);
});

test("AC-3: an approval record that cannot be read is said so, and init leaves it for gate approve", async (t) => {
  const root = project(t);
  writeFiles(root, { [APPROVALS_PATH]: "{ broken" });
  const result = await atTerminal(root, ["init"], ["y"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /^ {2}\.doggo-stack\/approvals\.json cannot be read \(it is not valid JSON\)\. Approve the gates again/m,
  );
  assert.equal(read(root, APPROVALS_PATH), "{ broken");
});

test("AC-5: the workspace is docs, and the plan says so", (t) => {
  const root = project(t);
  const result = runCli(root, ["init", "--yes"]);
  assert.match(result.stdout, /^ {2}Workspace: docs\. Stories go in docs\/stories, and memory in docs\/memory\.$/m);
  assert.equal(readConfig(root).paths.workspace, "docs");
});

test("AC-5: when docs/stories or docs/memory holds the project's own files, the workspace is docs/doggo-stack, and the plan says why", (t) => {
  for (const mine of ["docs/stories/login.md", "docs/memory/architecture.md"]) {
    const root = project(t);
    writeFiles(root, { [mine]: "# The project's own\n" });
    const result = runCli(root, ["init", "--yes"]);
    assert.equal(result.status, 0, result.stderr);
    const folder = mine.split("/").slice(0, 2).join("/");
    assert.match(
      result.stdout,
      /^ {2}Workspace: docs\/doggo-stack\. Stories go in docs\/doggo-stack\/stories, and memory in docs\/doggo-stack\/memory\.$/m,
    );
    assert.match(
      result.stdout,
      new RegExp(
        `^ {2}${folder} already holds files of yours, such as ${mine}, so DOGGO Stack keeps its own in docs/doggo-stack\\.$`,
        "m",
      ),
    );
    assert.equal(readConfig(root).paths.workspace, "docs/doggo-stack");
    // The workspace in the config is the one the commands use.
    assert.equal(runCli(root, ["story", "new", "First"]).status, 0);
    assert.ok(existsSync(join(root, "docs/doggo-stack/stories/S-001-first.md")));
    assert.ok(existsSync(join(root, "docs/doggo-stack/memory/PROJECT.md")), "the memory is seeded in the workspace");
    assert.equal(read(root, mine), "# The project's own\n");
  }
});

test("AC-5: stories DOGGO Stack made before an uninstall do not move the workspace", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(runCli(root, ["story", "new", "Kept"]).status, 0);
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.ok(existsSync(join(root, "docs/stories/S-001-kept.md")), "the story is the project's work, and stays");
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.equal(readConfig(root).paths.workspace, "docs");
});

test("init with the gates approved, then uninstall, gives the project back byte for byte", async (t) => {
  const root = project(t);
  const before = snapshot(root);
  assert.equal((await atTerminal(root, ["init"], ["y"])).status, 0);
  assert.ok(approved(root));
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /^ {2}remove {3}\.doggo-stack\/approvals\.json +state {4}DOGGO Stack's record of the approved gates$/m,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("an approval record that is a link is not followed, and uninstall leaves it", (t) => {
  const root = installedRepo("node-agent", t);
  const record = approvalsText({ hash: gatesHash([]), date: "2026-12-10", gates: [] });
  writeFiles(root, { "elsewhere.json": record });
  symlinkSync("../elsewhere.json", join(root, APPROVALS_PATH));
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /keep +\.doggo-stack\/approvals\.json +state +it goes through a symbolic link; not touched/,
  );
  assert.equal(read(root, "elsewhere.json"), record);
});
