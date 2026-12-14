// S-020, TD-48: an install made under the tool's earlier name, CKForge, is recognised by its folder. Nothing is
// migrated and nothing is installed beside it: each command says how to take it out with its own runtime.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

// What an install under the earlier name keeps in a project: its folder, with the runtime and the manifest in it.
const EARLIER = {
  ".ckforge/bin/ckforge.mjs": "// the pinned runtime of the earlier install\n",
  ".ckforge/manifest.json": '{ "schema": 1, "runtime": "0.0.0", "dirs": [], "entries": [] }\n',
};
const UNINSTALL = '"node .ckforge/bin/ckforge.mjs uninstall"';

function earlierInstall(t: Parameters<typeof makeRepo>[1]): string {
  const root = makeRepo("node-agent", t);
  writeFiles(root, EARLIER);
  return root;
}

test("init stops on an install made under the earlier name, writes nothing, and says how to take it out", (t) => {
  const root = earlierInstall(t);
  const before = snapshot(root);
  for (const args of [["init", "--yes"], ["init", "--dry-run"], ["init"]]) {
    const result = runCli(root, args, { input: "y\n" });
    assert.equal(result.status, 1, `${args.join(" ")}: ${result.stdout}`);
    assert.match(result.stderr, /an install of CKForge, this tool's name before DOGGO Stack, is in \.ckforge/);
    assert.ok(result.stderr.includes(UNINSTALL), result.stderr);
    assert.equal(firstDifference(before, snapshot(root)), null, `${args.join(" ")} changed something`);
  }
});

test("doctor reports an install made under the earlier name, with the command that takes it out", (t) => {
  const root = earlierInstall(t);
  const before = snapshot(root);
  const result = runCli(root, ["doctor"]);
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /^\s+problem\s+an install of CKForge, .* is in \.ckforge\. Next: Take it out with/m);
  assert.ok(result.stdout.includes(UNINSTALL), result.stdout);
  assert.equal(firstDifference(before, snapshot(root)), null, "doctor changed something");
});

test("uninstall, with nothing of DOGGO Stack's to take out, points to the earlier install instead", (t) => {
  const root = earlierInstall(t);
  const before = snapshot(root);
  const result = runCli(root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /DOGGO Stack is not installed in this project\. Nothing to do\./);
  assert.ok(result.stdout.includes(UNINSTALL), result.stdout);
  assert.equal(firstDifference(before, snapshot(root)), null, "uninstall changed something");
});

test("where there is no earlier install, nothing is said about it", (t) => {
  const root = makeRepo("node-agent", t);
  const results = [runCli(root, ["init", "--yes"]), runCli(root, ["doctor"]), runCli(root, ["uninstall", "--yes"])];
  for (const result of results) {
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.ok(!/ckforge/i.test(result.stdout + result.stderr), result.stdout + result.stderr);
  }
});
