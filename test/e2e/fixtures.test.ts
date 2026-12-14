// S-002: the fixtures and the harness that every installer story is tested with.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CRASHED, runNode } from "../helpers/cli.ts";
import { applyChanges, fixtureNames, git, makeRepo } from "../helpers/fixtures.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

test("there is a fixture for every kind of repo M1 names", () => {
  assert.deepEqual([...fixtureNames].sort(), [
    "collision",
    "dirty",
    "empty",
    "gitignore",
    "mobile",
    "node-agent",
    "non-node",
  ]);
});

for (const name of fixtureNames) {
  test(`fixture "${name}" builds into a temporary git repo`, (t) => {
    const root = makeRepo(name, t);
    assert.equal(git(root, "rev-parse", "--is-inside-work-tree").trim(), "true");
    const status = git(root, "status", "--porcelain").trim();
    if (name === "dirty") assert.notEqual(status, "", "the dirty fixture has uncommitted work");
    else assert.equal(status, "", "every other fixture starts clean");
  });
}

test("the empty fixture has no files and no commits", (t) => {
  const root = makeRepo("empty", t);
  assert.deepEqual(readdirSync(root), [".git"]);
  assert.throws(() => git(root, "rev-parse", "HEAD"));
});

test("the node-agent fixture carries the user's own agent setup", (t) => {
  const root = makeRepo("node-agent", t);
  const settings = JSON.parse(readFileSync(join(root, ".claude/settings.json"), "utf8"));
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, "echo user-hook");
  assert.ok(existsSync(join(root, "CLAUDE.md")));
});

test("the mobile fixture has nested platform projects and ignored generated folders", (t) => {
  const root = makeRepo("mobile", t);
  assert.ok(existsSync(join(root, "android/app/build.gradle")));
  assert.ok(existsSync(join(root, "ios/Runner.xcodeproj/project.pbxproj")));
  assert.ok(existsSync(join(root, "build/app/outputs/app.txt")), "generated output exists on disk");
  assert.match(git(root, "status", "--porcelain", "--ignored"), /^!! build\/$/m);
});

test("the collision fixture has a user file at a path DOGGO Stack wants", (t) => {
  const root = makeRepo("collision", t);
  assert.match(readFileSync(join(root, ".claude/rules/doggo-stack.md"), "utf8"), /the user's/);
});

test("the gitignore fixture ends without a newline", (t) => {
  const root = makeRepo("gitignore", t);
  assert.ok(readFileSync(join(root, ".gitignore"), "utf8").endsWith("*.log"));
});

test("the change helper adds, edits, appends and removes", (t) => {
  const root = makeRepo("node-agent", t);
  applyChanges(root, [
    { add: "docs/notes/new.md", content: "new\n" },
    { edit: "CLAUDE.md", content: "edited\n" },
    { append: "src/greet.js", text: "// more\n" },
    { remove: "test/greet.test.js" },
  ]);
  assert.equal(readFileSync(join(root, "docs/notes/new.md"), "utf8"), "new\n");
  assert.equal(readFileSync(join(root, "CLAUDE.md"), "utf8"), "edited\n");
  assert.match(readFileSync(join(root, "src/greet.js"), "utf8"), /\/\/ more\n$/);
  assert.ok(!existsSync(join(root, "test/greet.test.js")));
  assert.throws(() => applyChanges(root, [{ edit: "missing.txt", content: "x" }]), "an edit needs an existing file");
});

test("two snapshots of an unchanged tree are the same", (t) => {
  const root = makeRepo("node-agent", t);
  assert.equal(firstDifference(snapshot(root), snapshot(root)), null);
});

test("a snapshot notices each kind of change and names the path", (t) => {
  const cases: [string, (root: string) => void, string | RegExp][] = [
    ["content", (root) => applyChanges(root, [{ append: "CLAUDE.md", text: " " }]), "changed content: CLAUDE.md"],
    ["a new file", (root) => applyChanges(root, [{ add: "a/b.txt", content: "" }]), "added: a"],
    ["a removed file", (root) => applyChanges(root, [{ remove: "CLAUDE.md" }]), "removed: CLAUDE.md"],
    ["an empty folder", (root) => mkdirSync(join(root, "leftover")), "added: leftover"],
    ["a file mode", (root) => chmodSync(join(root, "CLAUDE.md"), 0o755), /^changed mode: CLAUDE\.md \(\d+ to 755\)$/],
  ];
  for (const [label, change, expected] of cases) {
    const root = makeRepo("node-agent", t);
    const before = snapshot(root);
    change(root);
    const found = firstDifference(before, snapshot(root)) ?? "";
    if (typeof expected === "string") assert.equal(found, expected, label);
    else assert.match(found, expected, label);
  }
});

test("the crash helper stops a run after the Nth file system change, for any N", (t) => {
  const script = fileURLToPath(new URL("../helpers/write-n.mjs", import.meta.url));
  for (let n = 0; n <= 4; n += 1) {
    const root = makeRepo("empty", t);
    const result = runNode(script, [], root, { crashAfterWrites: n });
    assert.equal(result.status, CRASHED, `crash after ${n}`);
    const written = readdirSync(root).filter((f) => f.startsWith("file-"));
    assert.equal(written.length, n, `exactly ${n} writes happened`);
  }
  const root = makeRepo("empty", t);
  assert.equal(runNode(script, [], root).status, 0, "without the helper the run completes");
  assert.equal(readdirSync(root).filter((f) => f.startsWith("file-")).length, 5);
});
