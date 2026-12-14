// S-012: the fingerprint. Evidence is tied to the exact content it was recorded on, and a commit is not a change.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FINGERPRINT_CACHE_PATH, takeFingerprint } from "../../src/core/fingerprint.ts";
import { applyTransaction, withProject } from "../../src/core/fsx.ts";
import { applyChanges, git, makeRepo, writeFiles } from "../helpers/fixtures.ts";

type T = Parameters<typeof makeRepo>[1];

const posixOnly = process.platform === "win32" && "Windows keeps no execute bit, and links need extra rights there";

// A moment well after every file in a test was written, so that the cache trusts their times (see the racy tests).
const later = () => Date.now() + 60_000;

const fingerprint = (root: string) => takeFingerprint(root).fingerprint;

// Takes the fingerprint and keeps its cache, as a command does inside its transaction.
function takeAndKeep(root: string, now = later()) {
  const result = takeFingerprint(root, { now });
  withProject(root, "test", () => applyTransaction(root, "test", { writes: [result.cache] }));
  return result;
}

// The dirty fixture: a committed Node project with an edited file and a new one not yet added.
// The gitignore fixture adds ignore rules for node_modules, .env and logs.
function project(t: T): string {
  const root = makeRepo("gitignore", t);
  applyChanges(root, [
    { edit: "src/greet.js", content: "export const greet = () => 'hi';\n" },
    { add: "notes.txt", content: "work in progress\n" },
  ]);
  return root;
}

// ---------------------------------------------------------------- AC-1

test("AC-1: the fingerprint is the same before and after the content is committed", (t) => {
  const root = project(t);
  const before = fingerprint(root);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "work");
  assert.equal(fingerprint(root), before);
});

test("AC-1: committing a deletion, or part of the work, does not change it either", (t) => {
  const root = project(t);
  rmSync(join(root, "test/greet.test.js"));
  const before = fingerprint(root);
  // Only the deletion is committed. The edit and the new file stay as they are.
  git(root, "rm", "-q", "--cached", "test/greet.test.js");
  git(root, "commit", "-q", "-m", "remove a test");
  assert.equal(fingerprint(root), before);
  git(root, "add", "src/greet.js");
  git(root, "commit", "-q", "-m", "edit");
  assert.equal(fingerprint(root), before);
});

test("AC-1: a fingerprint is the same with the cache and without it", (t) => {
  const root = project(t);
  takeAndKeep(root);
  const cached = takeFingerprint(root, { now: later() });
  assert.deepEqual(cached.hashed, []);
  rmSync(join(root, FINGERPRINT_CACHE_PATH));
  assert.equal(fingerprint(root), cached.fingerprint);
});

// ---------------------------------------------------------------- AC-2

const changes: [string, (root: string) => void][] = [
  ["a tracked file is edited", (root) => writeFiles(root, { "src/greet.js": "export const greet = () => 'yo';\n" })],
  ["an untracked file is edited", (root) => writeFiles(root, { "notes.txt": "work in progresS\n" })],
  ["a file is added", (root) => writeFiles(root, { "src/new.js": "export {};\n" })],
  ["a file is added in a new folder", (root) => writeFiles(root, { "lib/deep/new.js": "export {};\n" })],
  ["a tracked file is removed", (root) => rmSync(join(root, "package.json"))],
  ["an untracked file is removed", (root) => rmSync(join(root, "notes.txt"))],
  ["a file is renamed", (root) => renameSync(join(root, "notes.txt"), join(root, "todo.txt"))],
  // The same content in the same place in the order: only the path tells them apart.
  ["a file is renamed and keeps its place", (root) => renameSync(join(root, "notes.txt"), join(root, "notes.md"))],
  ["a file becomes empty", (root) => writeFiles(root, { "notes.txt": "" })],
  ["the ignore rules change", (root) => writeFiles(root, { ".gitignore": "node_modules/\n" })],
  ["DOGGO Stack's config changes", (root) => writeFiles(root, { ".doggo-stack/config.json": '{ "schema": 1 }\n' })],
  ["a file outside the stories and memory folders changes", (root) => writeFiles(root, { "docs/notes.md": "x\n" })],
];

for (const [what, change] of changes) {
  test(`AC-2: the fingerprint changes when ${what}`, (t) => {
    const root = project(t);
    const before = fingerprint(root);
    change(root);
    assert.notEqual(fingerprint(root), before);
  });
}

test("AC-2: a tracked file that the ignore rules match is still in the fingerprint", (t) => {
  const root = project(t);
  writeFiles(root, { "debug.log": "kept on purpose\n" });
  git(root, "add", "-f", "debug.log");
  const before = fingerprint(root);
  writeFiles(root, { "debug.log": "changed\n" });
  assert.notEqual(fingerprint(root), before);
});

test("AC-2: a change that keeps the size and the modification time is still seen", (t) => {
  const root = project(t);
  const path = join(root, "notes.txt");
  // A whole second, so that the time can be put back exactly. Only the change time then tells the two apart.
  const second = new Date(Math.floor(Date.now() / 1000) * 1000 - 3_600_000);
  utimesSync(path, second, second);
  const before = takeAndKeep(root);
  writeFileSync(path, "work in progreSS\n");
  utimesSync(path, second, second);
  assert.equal(statSync(path, { bigint: true }).mtimeNs, BigInt(second.getTime()) * 1_000_000n);
  const after = takeFingerprint(root, { now: later() });
  assert.deepEqual(after.hashed, ["notes.txt"]);
  assert.notEqual(after.fingerprint, before.fingerprint);
});

test("AC-2: making a file executable, and replacing a file with a link, change it", { skip: posixOnly }, (t) => {
  const root = project(t);
  const before = fingerprint(root);
  chmodSync(join(root, "notes.txt"), 0o755);
  const executable = fingerprint(root);
  assert.notEqual(executable, before);
  rmSync(join(root, "notes.txt"));
  symlinkSync("package.json", join(root, "notes.txt"));
  assert.notEqual(fingerprint(root), executable);
});

const unchanged: [string, (root: string) => void][] = [
  ["an ignored file is added", (root) => writeFiles(root, { ".env": "SECRET=1\n" })],
  ["a file in an ignored folder changes", (root) => writeFiles(root, { "node_modules/pkg/index.js": "x\n" })],
  ["a file matching an ignore pattern is added", (root) => writeFiles(root, { "build.log": "x\n" })],
  ["DOGGO Stack's local state changes", (root) => writeFiles(root, { ".doggo-stack/local/anything.json": "{}\n" })],
  ["a story is written", (root) => writeFiles(root, { "docs/stories/S-001-a.md": "---\nid: S-001\n---\n" })],
  ["a memory file is written", (root) => writeFiles(root, { "docs/memory/LEARNINGS.md": "# Learnings\n" })],
  ["the files are only touched", (root) => utimesSync(join(root, "package.json"), new Date(), new Date())],
];

for (const [what, change] of unchanged) {
  test(`AC-2: the fingerprint stays the same when ${what}`, (t) => {
    const root = project(t);
    const before = fingerprint(root);
    change(root);
    assert.equal(fingerprint(root), before);
  });
}

test("AC-2: the stories and memory folders are found in the workspace the config names", (t) => {
  const root = project(t);
  writeFiles(root, { ".doggo-stack/config.json": '{ "schema": 1, "paths": { "workspace": "docs/doggo-stack" } }\n' });
  const before = fingerprint(root);
  writeFiles(root, { "docs/doggo-stack/stories/S-001-a.md": "x\n", "docs/doggo-stack/memory/PROJECT.md": "x\n" });
  assert.equal(fingerprint(root), before);
  // With the workspace moved, docs/stories holds the project's own files, and they count.
  writeFiles(root, { "docs/stories/theirs.md": "x\n" });
  assert.notEqual(fingerprint(root), before);
});

test("AC-2: a tracked file under a folder that became a link is gone, and nothing outside is read", {
  skip: posixOnly,
}, (t) => {
  const root = project(t);
  const outside = makeRepo("empty", t);
  writeFiles(outside, { "greet.js": "export const greet = () => 'hi';\n" });
  const before = takeFingerprint(root);
  rmSync(join(root, "src"), { recursive: true });
  symlinkSync(outside, join(root, "src"));
  const after = takeFingerprint(root);
  assert.notEqual(after.fingerprint, before.fingerprint);
  assert.ok(!after.files.has("src/greet.js"), "a path through a link is not part of the working tree");
});

// ---------------------------------------------------------------- AC-3

// Every file and folder under .git, with its size, times and content. Any write shows up here.
function gitFolder(root: string): Map<string, string> {
  const seen = new Map<string, string>();
  for (const entry of readdirSync(join(root, ".git"), { withFileTypes: true, recursive: true })) {
    const path = join(entry.parentPath, entry.name);
    const stat = lstatSync(path, { bigint: true });
    const content = entry.isFile() ? createHash("sha256").update(readFileSync(path)).digest("hex") : "";
    seen.set(path, `${stat.mode} ${stat.size} ${stat.mtimeNs} ${stat.ctimeNs} ${content}`);
  }
  return seen;
}

test("AC-3: working out the fingerprint writes nothing into .git", (t) => {
  const root = project(t);
  // The index's record of a file's times is out of date once the file is touched. This is when git status would
  // rewrite the index, if it were let. An hour back, so that the times differ even where git counts whole seconds.
  const anHourAgo = new Date(Date.now() - 3_600_000);
  utimesSync(join(root, "package.json"), anHourAgo, anHourAgo);
  writeFiles(root, { "src/added.js": "export {};\n" });
  git(root, "add", "src/added.js");
  writeFiles(root, { "src/added.js": "export const a = 1;\n" });
  const before = gitFolder(root);
  takeFingerprint(root);
  takeAndKeep(root);
  takeFingerprint(root, { now: later() });
  assert.deepEqual(gitFolder(root), before);
  // The check itself sees a write: a plain git status, with its optional locks on, rewrites the index here.
  const { GIT_OPTIONAL_LOCKS: _, ...env } = process.env;
  execFileSync("git", ["status", "--porcelain"], { cwd: root, env, stdio: "ignore" });
  assert.notDeepEqual(gitFolder(root), before, "git status wrote into .git, and the check saw it");
});

// ---------------------------------------------------------------- AC-4

test("AC-4: after one file changes, the next fingerprint hashes that file and no other", (t) => {
  const root = project(t);
  const first = takeAndKeep(root);
  assert.deepEqual(first.hashed, [...first.files.keys()], "the first time, every file is read");
  assert.ok(first.hashed.length >= 5);

  writeFiles(root, { "src/greet.js": "export const greet = () => 'hello';\n" });
  const edited = takeAndKeep(root);
  assert.deepEqual(edited.hashed, ["src/greet.js"]);
  assert.notEqual(edited.fingerprint, first.fingerprint);

  writeFiles(root, { "src/more.js": "export {};\n" });
  assert.deepEqual(takeAndKeep(root).hashed, ["src/more.js"]);

  rmSync(join(root, "src/more.js"));
  const removed = takeAndKeep(root);
  assert.deepEqual(removed.hashed, []);
  assert.equal(removed.fingerprint, edited.fingerprint);
});

test("AC-4: a file written just before a fingerprint is read again next time, because its times are not yet trusted", (t) => {
  const root = project(t);
  const now = Date.now();
  const first = takeAndKeep(root, now);
  // Every file here was written within the last few seconds, so none of them is trusted from the cache.
  assert.deepEqual(takeFingerprint(root, { now }).hashed, first.hashed);
  takeAndKeep(root);
  assert.deepEqual(takeFingerprint(root, { now: later() }).hashed, []);
});

test("AC-4: a damaged cache only costs a full read", (t) => {
  const root = project(t);
  const first = takeAndKeep(root);
  for (const damage of ["not json", '{ "schema": 9, "files": {} }', '{ "schema": 1, "files": { "notes.txt": 5 } }']) {
    writeFiles(root, { [FINGERPRINT_CACHE_PATH]: damage });
    const again = takeFingerprint(root, { now: later() });
    assert.equal(again.fingerprint, first.fingerprint, damage);
    assert.ok(again.hashed.length > 0, damage);
  }
  // A folder where the cache should be is not an error either.
  rmSync(join(root, FINGERPRINT_CACHE_PATH));
  mkdirSync(join(root, FINGERPRINT_CACHE_PATH));
  assert.equal(takeFingerprint(root).fingerprint, first.fingerprint);
});

// ---------------------------------------------------------------- outside a repository

test("outside a git repository the fingerprint is refused with the reason", (t) => {
  const root = makeRepo("empty", t);
  rmSync(join(root, ".git"), { recursive: true });
  assert.throws(() => takeFingerprint(root), /git could not list the project's files/);
});
