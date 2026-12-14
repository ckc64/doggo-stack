// S-008: `uninstall` removes what DOGGO Stack put in, and only that.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CRASHED, runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, IGNORE, installedRepo, MANIFEST, RULE, RUNTIME, read, SETTINGS, SKILL } from "../helpers/install.ts";
import { plantLock } from "../helpers/lock.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const there = (root: string, path: string) => existsSync(join(root, path));
const line = (action: string, path: string) => new RegExp(`^\\s+${action}\\s+${path.replaceAll(".", "\\.")}\\s`, "m");

test("uninstall shows what it will remove and asks first", (t) => {
  for (const answer of ["n\n", "", "later\n"]) {
    const root = installedRepo("node-agent", t);
    const before = snapshot(root);
    const result = runCli(root, ["uninstall"], { input: answer });
    assert.equal(result.status, 1);
    for (const path of [RUNTIME, CONFIG, RULE, SKILL, IGNORE]) assert.match(result.stdout, line("remove", path));
    assert.match(result.stdout, line("restore", SETTINGS), "a file of theirs is put back, not removed");
    assert.match(result.stdout, /\[y\/N\]/);
    assert.match(result.stdout, /Nothing was removed/);
    assert.equal(firstDifference(before, snapshot(root)), null, `answer ${JSON.stringify(answer)}`);
  }
  const root = installedRepo("node-agent", t);
  const result = runCli(root, ["uninstall"], { input: "y\n" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!there(root, ".doggo-stack"));
});

test("S-022: uninstall --dry-run shows what it would remove and keep, asks nothing, and removes nothing", (t) => {
  const root = installedRepo("node-agent", t);
  const mine = '{\n  "schema": 1,\n  "mine": true\n}\n';
  writeFiles(root, { [CONFIG]: mine });
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--dry-run"]);
  assert.equal(result.status, 0, result.stderr);
  for (const path of [RUNTIME, RULE, SKILL, IGNORE]) assert.match(result.stdout, line("remove", path));
  assert.match(result.stdout, line("keep", CONFIG));
  assert.doesNotMatch(result.stdout, /\[y\/N\]/);
  assert.match(
    result.stdout,
    /^Dry run: nothing was removed\. Run "node \.doggo-stack\/bin\/doggo-stack\.mjs uninstall" to remove it\.$/m,
  );
  assert.equal(firstDifference(before, snapshot(root)), null);

  // With --purge it also names what the purge would delete, and still deletes nothing.
  const purge = runCli(root, ["uninstall", "--dry-run", "--purge"]);
  assert.equal(purge.status, 0, purge.stderr);
  assert.match(purge.stdout, /^--purge would also delete what you made yourself: \.doggo-stack\/config\.json$/m);
  assert.equal(firstDifference(before, snapshot(root)), null);

  // After an interrupted run it says so, and leaves the putting right to the next command that writes.
  const cut = installedRepo("node-agent", t);
  assert.equal(runCli(cut, ["uninstall", "--yes"], { crashAfterWrites: 2 }).status, CRASHED);
  const interrupted = snapshot(cut);
  const preview = runCli(cut, ["uninstall", "--dry-run"]);
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /an earlier "uninstall" was interrupted here/);
  assert.equal(firstDifference(interrupted, snapshot(cut)), null);
});

test("a managed file the user edited is kept and reported, and the rest is removed", (t) => {
  const root = installedRepo("node-agent", t);
  writeFiles(root, { [RULE]: "# my own version of the rules\n" });
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, line("keep", RULE));
  assert.match(result.stdout, /you changed this file/);
  assert.equal(read(root, RULE), "# my own version of the rules\n");
  for (const path of [RUNTIME, CONFIG, MANIFEST, SKILL, IGNORE, ".doggo-stack"]) assert.ok(!there(root, path), path);
  assert.match(result.stdout, /Kept: \.claude\/rules\/doggo-stack\.md/, "and it says so again at the end");
});

test("a merged entry the user changed is left in place and reported, and the others are removed", (t) => {
  const root = installedRepo("node-agent", t);
  const changed = read(root, SETTINGS).replace("hook claude-code SessionStart", "hook claude-code SessionStart --mine");
  writeFiles(root, { [SETTINGS]: changed });
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, line("keep", SETTINGS));
  // The changed entry stays as the user left it. DOGGO Stack's other entries in the file go (S-029).
  const after = read(root, SETTINGS);
  assert.match(
    after,
    /"node \\"\$CLAUDE_PROJECT_DIR\/\.doggo-stack\/bin\/doggo-stack\.mjs\\" hook claude-code SessionStart --mine"/,
  );
  assert.doesNotMatch(after, /hook claude-code PreToolUse"|Bash\(gh pr merge|doggo-stack\.mjs \*\)/);
  assert.ok(!there(root, IGNORE), "the ignore block, and the file made for it, are gone");
  assert.ok(!there(root, RULE));
  assert.match(result.stdout, /Kept: \.claude\/settings\.json.*remove the entry by hand/i);
});

test("a seeded file the user edited is kept, and --purge removes it only after a second yes", (t) => {
  const mine = '{\n  "schema": 1,\n  "mine": true\n}\n';
  const edited = () => {
    const root = installedRepo("node-agent", t);
    writeFiles(root, { [CONFIG]: mine });
    return root;
  };

  const kept = edited();
  const plain = runCli(kept, ["uninstall", "--yes"]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, line("keep", CONFIG));
  assert.match(plain.stdout, /--purge/);
  assert.equal(read(kept, CONFIG), mine);
  assert.deepEqual(readdirSync(join(kept, ".doggo-stack")), ["config.json"], "nothing else of DOGGO Stack's is left");

  const purged = edited();
  const twice = runCli(purged, ["uninstall", "--purge"], { input: "y\ny\n" });
  assert.equal(twice.status, 0, twice.stderr);
  assert.equal((twice.stdout.match(/\[y\/N\]/g) ?? []).length, 2, "two questions");
  assert.ok(!there(purged, ".doggo-stack"));

  for (const [args, input] of [
    [["uninstall", "--purge"], "y\nn\n"],
    [["uninstall", "--purge"], "y\n"],
    [["uninstall", "--purge", "--yes"], ""],
    [["uninstall", "--purge", "--yes"], "n\n"],
  ] as const) {
    const root = edited();
    const before = snapshot(root);
    const result = runCli(root, [...args], { input });
    assert.equal(result.status, 1, `${args.join(" ")} with ${JSON.stringify(input)}`);
    assert.match(result.stdout, /Nothing was removed/);
    assert.equal(firstDifference(before, snapshot(root)), null, "without the second yes nothing at all is removed");
  }

  const scripted = edited();
  assert.equal(runCli(scripted, ["uninstall", "--purge", "--yes"], { input: "y\n" }).status, 0);
  assert.ok(!there(scripted, ".doggo-stack"), "--yes answers the first question only");
});

test("--purge asks nothing more when there is nothing of the user's to delete", (t) => {
  const root = installedRepo("node-agent", t);
  const result = runCli(root, ["uninstall", "--purge", "--yes"], { input: "" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!there(root, ".doggo-stack"));
});

test("a file DOGGO Stack made that holds only its entry is removed, and one the user added to is kept without it", (t) => {
  const alone = installedRepo("empty", t);
  assert.equal(runCli(alone, ["uninstall", "--yes"]).status, 0);
  assert.equal(snapshot(alone).size, 0, "the repo is empty again");

  const shared = installedRepo("empty", t);
  writeFileSync(join(shared, IGNORE), `${read(shared, IGNORE)}node_modules/\n`);
  const settings = read(shared, SETTINGS).replace('{\n  "hooks"', '{\n  "model": "x",\n  "hooks"');
  writeFileSync(join(shared, SETTINGS), settings);
  const result = runCli(shared, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(shared, IGNORE), "node_modules/\n");
  assert.deepEqual(JSON.parse(read(shared, SETTINGS)), { model: "x" });
  assert.deepEqual([...snapshot(shared).keys()], [".claude", SETTINGS, IGNORE]);
});

test("files that differ only in line ending style are ours all the same, and are removed", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  for (const path of [RULE, SKILL, CONFIG]) writeFileSync(join(root, path), read(root, path).replaceAll("\n", "\r\n"));
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!/^\s+keep\s/m.test(result.stdout), result.stdout);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("uninstall where DOGGO Stack is not installed says so and changes nothing", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /not installed/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("the copy of the runtime inside the project can uninstall, itself included", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  execFileSync(process.execPath, [join(root, RUNTIME), "uninstall", "--yes"], { cwd: root, encoding: "utf8" });
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("an install made by an older version is removed from its own record", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const manifest = JSON.parse(read(root, MANIFEST));
  writeFileSync(join(root, MANIFEST), `${JSON.stringify({ ...manifest, runtime: "0.0.0-alpha.1" }, null, 2)}\n`);
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a runtime that meets a manifest with a newer schema stops and removes nothing", (t) => {
  const root = installedRepo("node-agent", t);
  const manifest = JSON.parse(read(root, MANIFEST));
  writeFileSync(join(root, MANIFEST), JSON.stringify({ ...manifest, schema: 99, runtime: "9.9.9" }));
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /newer DOGGO Stack/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("an uninstall started while another command is running is refused", (t) => {
  const root = installedRepo("node-agent", t);
  const holder = { pid: process.pid, command: "init", startedAt: new Date().toISOString() };
  plantLock(root, holder);
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Another doggo-stack command is running/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("an option uninstall does not know is a usage error", (t) => {
  const root = installedRepo("node-agent", t);
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--force"]);
  assert.equal(result.status, 2);
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.ok(readFileSync(join(root, MANIFEST)).length > 0);
});
