// S-005: `init --dry-run` shows the whole plan and writes nothing.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runCli } from "../helpers/cli.ts";
import { type FixtureName, fixtureNames, makeRepo } from "../helpers/fixtures.ts";
import { AGENTS, MEMORY, SKILLS } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

// What the plan says about each path, per fixture. Anything not listed is a plain "create".
const special: Partial<Record<FixtureName, Record<string, string>>> = {
  "node-agent": { ".claude/settings.json": "merge" },
  mobile: { ".gitignore": "merge" },
  gitignore: { ".gitignore": "merge" },
  collision: { ".claude/rules/doggo-stack.md": "STOP" },
};

const classes: Record<string, string> = {
  ".doggo-stack/bin/doggo-stack.mjs": "managed",
  ".doggo-stack/config.json": "seeded",
  ".gitignore": "merged",
  ".claude/rules/doggo-stack.md": "managed",
  ...Object.fromEntries([...SKILLS, ...AGENTS].map((path) => [path, "managed"])),
  ".claude/settings.json": "merged",
  ...Object.fromEntries(MEMORY.map((path) => [path, "seeded"])),
};

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

for (const name of fixtureNames) {
  test(`init --dry-run on the ${name} fixture prints the plan and writes nothing`, (t) => {
    const root = makeRepo(name, t);
    const before = snapshot(root);
    const result = runCli(root, ["init", "--dry-run"]);
    assert.equal(firstDifference(before, snapshot(root)), null, "the tree is byte identical");
    for (const [path, ownership] of Object.entries(classes)) {
      const action = special[name]?.[path] ?? "create";
      assert.match(
        result.stdout,
        new RegExp(`^\\s+${action}\\s+${literal(path)}\\s+${ownership}\\b`, "m"),
        `${action} ${path} ${ownership}\n${result.stdout}`,
      );
    }
    if (name === "collision") {
      assert.equal(result.status, 1);
      assert.match(result.stderr, /\.claude\/rules\/doggo-stack\.md/);
      assert.match(result.stderr, /Nothing was written/);
    } else {
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Dry run: nothing was written/);
    }
  });
}

test("the plan explains the three kinds of ownership in plain words", (t) => {
  const result = runCli(makeRepo("node-agent", t), ["init", "--dry-run"]);
  assert.match(result.stdout, /managed\s+DOGGO Stack's own files/);
  assert.match(result.stdout, /seeded\s+/);
  assert.match(result.stdout, /merged\s+your own file/i);
  assert.match(result.stdout, /Claude Code/, "it says which agent setup it found");
});

test("outside a git repo init stops and says why", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-nogit-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const args of [
    ["init", "--dry-run"],
    ["init", "--yes"],
  ]) {
    const result = runCli(dir, args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /git repository/);
    assert.match(result.stderr, /git init/);
    assert.equal(snapshot(dir).size, 0, "nothing was created");
  }
});

test("an option init does not know is a usage error, and nothing is written", (t) => {
  const root = makeRepo("empty", t);
  const result = runCli(root, ["init", "--frobnicate"]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--frobnicate/);
  assert.equal(snapshot(root).size, 0);
});
