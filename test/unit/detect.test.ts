// S-005: detection reads the project and reports what it found. It never writes.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { detect } from "../../src/core/detect.ts";
import { MANIFEST_PATH, MANIFEST_SCHEMA, newManifest, serializeManifest } from "../../src/core/manifest.ts";
import { compareVersions, version } from "../../src/core/version.ts";
import { fixtureNames, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { plantLock } from "../helpers/lock.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const adapters = [claudeCode];

for (const name of fixtureNames) {
  test(`detection changes nothing in the ${name} fixture`, (t) => {
    const root = makeRepo(name, t);
    const before = snapshot(root);
    const found = detect(root, adapters);
    assert.equal(found.root, root);
    assert.equal(found.git, "ok");
    assert.equal(firstDifference(before, snapshot(root)), null);
  });
}

test("the repo is found from a folder inside it", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(detect(join(root, "src"), adapters).root, root);
});

test("outside a git repo there is no project root", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-nogit-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const found = detect(dir, adapters);
  assert.equal(found.root, null);
  assert.equal(found.git, "not-a-repo");
});

test("the Node version is checked against the lowest one supported", (t) => {
  const root = makeRepo("empty", t);
  assert.deepEqual(detect(root, adapters, "20.11.1").node, { version: "20.11.1", ok: false });
  assert.deepEqual(detect(root, adapters, "22.0.0").node, { version: "22.0.0", ok: true });
  assert.equal(detect(root, adapters).node.version, process.versions.node);
});

test("the agent setup that is already there is reported", (t) => {
  const withAgent = detect(makeRepo("node-agent", t), adapters).agents;
  assert.deepEqual(withAgent, [
    { id: "claude-code", name: "Claude Code", found: true, paths: [".claude", ".claude/settings.json", "CLAUDE.md"] },
  ]);
  const without = detect(makeRepo("non-node", t), adapters).agents;
  assert.deepEqual(without, [{ id: "claude-code", name: "Claude Code", found: false, paths: [] }]);
});

test("uncommitted work is noticed", (t) => {
  assert.equal(detect(makeRepo("dirty", t), adapters).dirty, true);
  assert.equal(detect(makeRepo("node-agent", t), adapters).dirty, false);
  assert.equal(detect(makeRepo("empty", t), adapters).dirty, false);
});

test("an existing install is recognised: none, this version, older, newer, unreadable", (t) => {
  const stateWith = (manifest: string | null) => {
    const root = makeRepo("empty", t);
    if (manifest !== null) writeFiles(root, { [MANIFEST_PATH]: manifest });
    return detect(root, adapters).install;
  };
  const written = (runtime: string, schema = MANIFEST_SCHEMA) =>
    JSON.stringify({ ...newManifest([]), runtime, schema });

  assert.deepEqual(stateWith(null), { state: "none" });
  assert.deepEqual(stateWith(serializeManifest(newManifest([]))), { state: "current", version: version() });
  assert.deepEqual(stateWith(written("0.0.0-alpha.1")), { state: "older", version: "0.0.0-alpha.1" });
  assert.equal(stateWith(written("999.0.0")).state, "newer");
  const newerSchema = stateWith(written("999.0.0", MANIFEST_SCHEMA + 1));
  assert.equal(newerSchema.state, "newer");
  assert.match(newerSchema.state === "newer" ? newerSchema.why : "", /Nothing was changed/);
  const broken = stateWith("{ not json");
  assert.equal(broken.state, "unreadable");
  assert.match(broken.state === "unreadable" ? broken.why : "", /doctor --repair/);
});

test("an interrupted run is noticed without touching it", (t) => {
  const root = makeRepo("empty", t);
  assert.equal(detect(root, adapters).interrupted, null);
  const journal = { schema: 1, id: "abcd1234", command: "init", startedAt: "2026-12-10T00:00:00.000Z", steps: [] };
  writeFiles(root, { ".doggo-stack/local/journal.json": JSON.stringify(journal) });
  const before = snapshot(root);
  assert.deepEqual(detect(root, adapters).interrupted, { command: "init", startedAt: "2026-12-10T00:00:00.000Z" });
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("what a run that died left behind is noticed too: an empty state folder, or the lock of a dead process", (t) => {
  const emptyFolder = makeRepo("empty", t);
  mkdirSync(join(emptyFolder, ".doggo-stack/local"), { recursive: true });
  assert.notEqual(detect(emptyFolder, adapters).interrupted, null);
  rmdirSync(join(emptyFolder, ".doggo-stack/local"));
  assert.notEqual(detect(emptyFolder, adapters).interrupted, null, "the outer folder alone, left empty, counts too");

  const deadLock = makeRepo("empty", t);
  // A process id far above any real one: nothing is running under it.
  const dead = { pid: 2 ** 30, command: "init", startedAt: "2026-12-10T00:00:00.000Z" };
  plantLock(deadLock, dead);
  assert.deepEqual(detect(deadLock, adapters).interrupted, { command: "init", startedAt: dead.startedAt });

  const liveLock = makeRepo("empty", t);
  plantLock(liveLock, { ...dead, pid: process.pid });
  assert.equal(detect(liveLock, adapters).interrupted, null, "a command that is running is not something left behind");
});

test("versions are compared part by part, and a pre-release comes before its release", () => {
  assert.ok(compareVersions("0.1.0", "0.0.9") > 0);
  assert.ok(compareVersions("0.10.0", "0.9.0") > 0);
  assert.ok(compareVersions("1.0.0-alpha.1", "1.0.0") < 0);
  assert.ok(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.10") < 0);
  assert.equal(compareVersions("1.2.3", "1.2.3"), 0);
});
