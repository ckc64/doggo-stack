// S-006: `init` adds DOGGO Stack beside what the project already has, and the project loses nothing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadContent } from "../../src/core/content.ts";
import { hashContent } from "../../src/core/hash.ts";
import type { MergedEntry } from "../../src/core/manifest.ts";
import { bundle, runCli } from "../helpers/cli.ts";
import { fixtureNames, git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import {
  AGENTS,
  CONFIG,
  expectedAdditions,
  IGNORE,
  MANIFEST,
  MEMORY,
  MERGED,
  RULE,
  RUNTIME,
  read,
  readManifestFile,
  SETTINGS,
  SKILL,
  SKILLS,
  withoutParts,
} from "../helpers/install.ts";
import { plantLock } from "../helpers/lock.ts";
import { differences, firstDifference, snapshot } from "../helpers/snapshot.ts";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

for (const name of fixtureNames.filter((fixture) => fixture !== "collision")) {
  test(`init --yes on the ${name} fixture creates exactly the planned files and changes nothing else`, (t) => {
    const root = makeRepo(name, t);
    const before = snapshot(root);
    const originals = Object.fromEntries(
      MERGED.filter((path) => before.has(path)).map((path) => [path, read(root, path)]),
    );
    const result = runCli(root, ["init", "--yes"]);
    assert.equal(result.status, 0, result.stderr);

    const diff = differences(before, snapshot(root));
    assert.deepEqual(diff.added, expectedAdditions(before));
    assert.deepEqual(diff.removed, []);
    assert.deepEqual(diff.changed, Object.keys(originals).sort(), "only files that take an entry are changed");

    // In a file of the user's, the recorded text is the whole of the change.
    const manifest = readManifestFile(root);
    for (const [path, original] of Object.entries(originals)) {
      const entry = manifest.entries.find((item) => item.path === path) as MergedEntry;
      assert.equal(entry.created, false);
      assert.ok(entry.parts.length > 0 && entry.parts.every((part) => part.text.length > 0));
      assert.equal(withoutParts(read(root, path), entry.parts), original, `${path} is otherwise untouched`);
    }
    assert.ok(!existsSync(join(root, ".doggo-stack/local")), "no lock or journal is left behind");
  });
}

test("the manifest lists every file with its ownership class and the adapter that asked for it", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const manifest = readManifestFile(root);
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.runtime, pkg.version);
  assert.deepEqual(
    manifest.entries.map((entry) => [entry.path, entry.class, entry.adapter]),
    [
      ...[RULE, SETTINGS, ...SKILLS, ...AGENTS]
        .sort()
        .map((path) => [path, path === SETTINGS ? "merged" : "managed", "claude-code"]),
      [RUNTIME, "managed", "core"],
      [CONFIG, "seeded", "core"],
      [IGNORE, "merged", "core"],
      ...[...MEMORY].sort().map((path) => [path, "seeded", "core"]),
    ],
  );
  assert.ok(!manifest.entries.some((entry) => entry.path === MANIFEST), "the manifest does not list itself");
});

test("the runtime is copied into the project, can be run from there, and its hash is on record", (t) => {
  const root = makeRepo("empty", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const copy = readFileSync(join(root, RUNTIME));
  assert.ok(copy.equals(readFileSync(bundle)), "byte for byte the file that ran");
  assert.equal(statSync(join(root, RUNTIME)).mode & 0o777, 0o755);
  const entry = readManifestFile(root).entries.find((item) => item.path === RUNTIME);
  assert.ok(entry?.class === "managed" && entry.hash === hashContent(copy));
  const out = execFileSync(process.execPath, [join(root, RUNTIME), "--version"], { cwd: root, encoding: "utf8" });
  assert.equal(out.trim(), pkg.version);
});

test("the hook entry that was installed runs and never fails, and other hook calls say nothing", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const settings = JSON.parse(read(root, SETTINGS)) as { hooks: { SessionStart: { hooks: { command: string }[] }[] } };
  const command = settings.hooks.SessionStart[0]?.hooks[0]?.command ?? "";
  assert.match(command, /\.doggo-stack\/bin\/doggo-stack\.mjs/);
  assert.ok(!command.includes(root), "no path that exists on this machine only");
  const out = execFileSync("sh", ["-c", command], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: "utf8",
    input: '{"hook_event_name":"SessionStart"}',
  });
  assert.match(out, /^Active: no story is started\.$/m, "the session start digest (S-028)");
  for (const args of [["hook"], ["hook", "no-such-agent", "Whatever"], ["hook", "claude-code", "NoSuchEvent"]]) {
    const result = runCli(root, args);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""], `doggo-stack ${args.join(" ")}`);
  }
});

test("without --yes nothing is written until the person says yes", (t) => {
  for (const answer of ["n\n", "", "maybe\n"]) {
    const root = makeRepo("node-agent", t);
    const before = snapshot(root);
    const result = runCli(root, ["init"], { input: answer });
    assert.equal(result.status, 1, `answer ${JSON.stringify(answer)}`);
    assert.match(result.stdout, /\[y\/N\]/);
    assert.match(result.stdout, /Nothing was written/);
    assert.equal(firstDifference(before, snapshot(root)), null, `answer ${JSON.stringify(answer)}`);
  }
  for (const answer of ["y\n", "YES\n"]) {
    const root = makeRepo("node-agent", t);
    const result = runCli(root, ["init"], { input: answer });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(existsSync(join(root, MANIFEST)));
  }
});

test("a second init changes nothing", (t) => {
  for (const name of ["empty", "node-agent", "gitignore"] as const) {
    const root = makeRepo(name, t);
    assert.equal(runCli(root, ["init", "--yes"]).status, 0);
    const installed = snapshot(root);
    const again = runCli(root, ["init", "--yes"]);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /already set up/);
    assert.equal(firstDifference(installed, snapshot(root)), null, name);
    assert.equal(firstDifference(installed, snapshot(root)), null);
    const asked = runCli(root, ["init"], { input: "" });
    assert.equal(asked.status, 0, "with nothing to do there is nothing to ask");
  }
});

test("S-022 AC-1: init seeds PROJECT.md, DECISIONS.md and LEARNINGS.md from their templates, and never changes them again", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const content = loadContent();
  for (const path of MEMORY) assert.equal(read(root, path), content[`templates/memory/${path.split("/").at(-1)}`]);

  // Once the project has filled one in, it is the project's: init, doctor and uninstall leave it as it is.
  writeFileSync(join(root, MEMORY[0] as string), "# PROJECT\n\nA shop for dog toys.\n");
  const again = runCli(root, ["init", "--yes"]);
  assert.match(again.stdout, /already set up/);
  assert.equal(runCli(root, ["doctor"]).status, 0);
  assert.equal(read(root, MEMORY[0] as string), "# PROJECT\n\nA shop for dog toys.\n");
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.equal(read(root, MEMORY[0] as string), "# PROJECT\n\nA shop for dog toys.\n");
  for (const path of MEMORY.slice(1)) assert.ok(!existsSync(join(root, path)), `${path} was not changed, so it goes`);
});

test("S-022 AC-1: a memory file the project already has is kept as it is, and the others are seeded beside it", (t) => {
  const root = makeRepo("node-agent", t);
  writeFiles(root, { "docs/memory/PROJECT.md": "# Ours\n" });
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(root, "docs/memory/PROJECT.md"), "# Ours\n");
  assert.match(result.stdout, /Skipped docs\/memory\/PROJECT\.md: already here and yours; left as it is\./);
  for (const path of MEMORY.slice(1)) assert.ok(existsSync(join(root, path)), path);
});

test("S-022 AC-2: init ends by pointing to /doghouse to finish setting up, and /unleash to start work", (t) => {
  const root = makeRepo("node-agent", t);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout.trimEnd().split("\n").at(-1) ?? "",
    /\/doghouse[^.]*finish setting up.*\/unleash[^.]*start work/,
  );
});

test("a file of the user's at one of our paths is never overwritten: init stops and writes nothing at all", (t) => {
  const root = makeRepo("collision", t);
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\.claude\/rules\/doggo-stack\.md/);
  assert.match(result.stderr, /never overwrites/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("on a dirty working tree init says so before it asks, and touches only its own paths", (t) => {
  const root = makeRepo("dirty", t);
  const before = snapshot(root);
  const result = runCli(root, ["init"], { input: "y\n" });
  assert.equal(result.status, 0, result.stderr);
  const warned = result.stdout.indexOf("uncommitted changes");
  assert.ok(warned >= 0 && warned < result.stdout.indexOf("[y/N]"), result.stdout);
  const diff = differences(before, snapshot(root));
  assert.deepEqual([diff.removed, diff.changed], [[], []]);
  assert.deepEqual(diff.added, expectedAdditions(before));
  assert.match(git(root, "status", "--porcelain"), / M src\/greet\.js/, "the user's uncommitted edit is still there");
});

test("on a clean tree there is no warning about uncommitted changes", (t) => {
  const result = runCli(makeRepo("node-agent", t), ["init"], { input: "n\n" });
  assert.ok(!result.stdout.includes("uncommitted changes"));
});

test("the ignore block works: machine local state is ignored by git, and the rest is there to commit", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.equal(git(root, "check-ignore", ".doggo-stack/local/lock").trim(), ".doggo-stack/local/lock");
  const status = git(root, "status", "--porcelain", "--untracked-files=all");
  for (const path of [RUNTIME, CONFIG, MANIFEST, RULE, SKILL, IGNORE]) assert.ok(status.includes(`?? ${path}`), path);
  assert.ok(status.includes(` M ${SETTINGS}`));
});

test("init started in a folder inside the repo sets up the repo, not the folder", (t) => {
  const root = makeRepo("node-agent", t);
  const result = runCli(join(root, "src"), ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(join(root, MANIFEST)));
  assert.ok(!existsSync(join(root, "src/.doggo-stack")));
});

// Rewrites the manifest of an installed fixture, to build the states "installed by another version".
function installedWith(t: Parameters<typeof makeRepo>[1], change: (manifest: Record<string, unknown>) => void): string {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const manifest = JSON.parse(read(root, MANIFEST)) as Record<string, unknown>;
  change(manifest);
  writeFileSync(join(root, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  return root;
}

test("on a repo with an older DOGGO Stack install init changes nothing and points to update", (t) => {
  const root = installedWith(t, (manifest) => {
    manifest.runtime = "0.0.0-alpha.1";
  });
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /0\.0\.0-alpha\.1/);
  assert.match(result.stderr, /Moving an install to a newer version is the job of "npx doggo-stack@latest update"\./);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a runtime that meets a manifest with a newer schema stops and changes nothing", (t) => {
  const root = installedWith(t, (manifest) => {
    manifest.schema = 99;
    manifest.runtime = "9.9.9";
  });
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /newer DOGGO Stack/);
  assert.match(result.stderr, /9\.9\.9/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a manifest that cannot be read stops init, with the way out", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  writeFileSync(join(root, MANIFEST), "{ not json");
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /doctor --repair/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a second init started while one is running is refused", (t) => {
  const root = makeRepo("node-agent", t);
  // This test process is alive, so a lock in its name is a command that is still running.
  const holder = { pid: process.pid, command: "init", startedAt: new Date().toISOString() };
  plantLock(root, holder);
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Another doggo-stack command is running/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});
