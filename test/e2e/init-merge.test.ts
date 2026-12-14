// S-007: DOGGO Stack's entries in files that belong to the user. Theirs stay exactly as they were.
import assert from "node:assert/strict";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { MergedEntry } from "../../src/core/manifest.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import {
  IGNORE,
  MANIFEST,
  RULE,
  RUNTIME,
  RUNTIME_IN_SETTINGS,
  read,
  readManifestFile,
  SETTINGS,
  withoutParts,
} from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

type T = Parameters<typeof makeRepo>[1];

function installed(name: Parameters<typeof makeRepo>[0], t: T): string {
  const root = makeRepo(name, t);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  return root;
}

const count = (text: string, piece: string) => text.split(piece).length - 1;
const merged = (root: string, path: string) =>
  readManifestFile(root).entries.find((entry) => entry.path === path) as MergedEntry;

test("a hook entry is added to the user's settings, and their hooks, key order and formatting stay as they were", (t) => {
  const pristine = makeRepo("node-agent", t);
  const original = read(pristine, SETTINGS);
  const root = installed("node-agent", t);
  const text = read(root, SETTINGS);

  const settings = JSON.parse(text);
  assert.deepEqual(Object.keys(settings), ["permissions", "hooks"]);
  assert.deepEqual(Object.keys(settings.hooks), ["PreToolUse", "SessionStart", "Stop"], "ours come after theirs");
  assert.deepEqual(Object.keys(settings.permissions), ["allow", "deny", "ask"]);
  assert.equal(settings.permissions.allow[0], "Bash(npm test:*)", "their rule stays first");
  assert.equal(settings.hooks.PreToolUse[0].hooks[0].command, "echo user-hook");
  assert.equal(settings.hooks.PreToolUse.length, 2, "the guard's entry comes after theirs");
  assert.equal(settings.hooks.SessionStart.length, 1);

  const { parts } = merged(root, SETTINGS);
  assert.ok(parts.length > 2);
  assert.equal(withoutParts(text, parts), original, "insertions only, and not a byte of theirs moved");
  assert.ok(
    text.includes('{ "type": "command", "command": "echo user-hook" }'),
    "their one line object is still one line",
  );
  assert.match(text, /\n {8}"SessionStart": \[\n {12}\{/, "the entry follows the file's own four space indent");
});

test("an existing .gitignore gains one marked block and keeps every line it had", (t) => {
  for (const name of ["gitignore", "mobile"] as const) {
    const original = read(makeRepo(name, t), IGNORE);
    const root = installed(name, t);
    const text = read(root, IGNORE);
    assert.ok(text.startsWith(original), name);
    assert.equal(count(text, "# doggo-stack:start local-state"), 1);
    assert.equal(count(text, "# doggo-stack:end local-state"), 1);
    const block = text.slice(original.length).trim().split("\n");
    assert.equal(block.length, 3);
    assert.equal(block[1], ".doggo-stack/local/");
    assert.equal(merged(root, IGNORE).created, false);
  }
});

test("when neither file exists, each is created with only DOGGO Stack's entry", (t) => {
  const root = installed("empty", t);
  const ignore = read(root, IGNORE);
  assert.match(
    ignore,
    /^# doggo-stack:start local-state[^\n]*\n\.doggo-stack\/local\/\n# doggo-stack:end local-state\n$/,
  );
  const settings = JSON.parse(read(root, SETTINGS));
  assert.deepEqual(Object.keys(settings), ["hooks", "permissions"]);
  assert.deepEqual(Object.keys(settings.hooks), ["SessionStart", "PreToolUse", "Stop"]);
  assert.equal(merged(root, IGNORE).created, true);
  assert.equal(merged(root, SETTINGS).created, true);
});

test("each entry can be recognised with no manifest: the hook by the runtime path, the block by its marker", (t) => {
  const root = installed("node-agent", t);
  const hook = JSON.parse(read(root, SETTINGS)).hooks.SessionStart[0];
  assert.ok(JSON.stringify(hook).includes(RUNTIME));
  assert.match(read(root, IGNORE), /^# doggo-stack:start local-state/m);

  rmSync(join(root, MANIFEST));
  const preview = runCli(root, ["init", "--dry-run"]);
  assert.equal(preview.status, 0, preview.stderr);
  for (const path of [SETTINGS, IGNORE]) {
    assert.match(
      preview.stdout,
      new RegExp(`^\\s+record\\s+${path.replaceAll(".", "\\.")}\\s+merged`, "m"),
      preview.stdout,
    );
  }
  assert.ok(!/^\s+(create|merge)\s/m.test(preview.stdout), "nothing would be added a second time");
});

test("running init again adds nothing twice, with the manifest or without it", (t) => {
  const root = installed("node-agent", t);
  const once = { settings: read(root, SETTINGS), ignore: read(root, IGNORE) };

  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.deepEqual({ settings: read(root, SETTINGS), ignore: read(root, IGNORE) }, once);

  rmSync(join(root, MANIFEST));
  const again = runCli(root, ["init", "--yes"]);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual({ settings: read(root, SETTINGS), ignore: read(root, IGNORE) }, once);
  assert.equal(count(once.settings, RUNTIME), RUNTIME_IN_SETTINGS);
  assert.ok(existsSync(join(root, MANIFEST)), "and the record is back");
});

test("a settings file that cannot be parsed is not touched: init reports it, skips that entry and does the rest", (t) => {
  const root = makeRepo("node-agent", t);
  const broken = '{ "hooks": { not json';
  writeFileSync(join(root, SETTINGS), broken);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(root, SETTINGS), broken);
  assert.match(result.stdout, /^\s+skip\s+\.claude\/settings\.json\s+merged\s+it is not valid JSON/m);
  assert.match(result.stdout, /Skipped \.claude\/settings\.json/);
  assert.ok(existsSync(join(root, RULE)), "the rest was installed");
  assert.ok(!readManifestFile(root).entries.some((entry) => entry.path === SETTINGS), "nothing is recorded for it");
  const doctor = runCli(root, ["doctor"]);
  assert.equal(doctor.status, 1);
  assert.match(doctor.stdout, /problem\s+\.claude\/settings\.json was left out: it is not valid JSON/);

  // Once the person has mended the file, the same command adds what was skipped.
  writeFiles(root, { [SETTINGS]: '{ "hooks": {} }\n' });
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.equal(JSON.parse(read(root, SETTINGS)).hooks.SessionStart.length, 1);
  const ids = merged(root, SETTINGS).parts.map((part) => part.id);
  assert.ok(ids.length > 2);
  assert.equal(new Set(ids).size, ids.length, "each entry once");
});

test("an entry of ours that the user changed is left alone and not added beside itself", (t) => {
  const root = installed("node-agent", t);
  const changed = read(root, SETTINGS).replace("hook claude-code SessionStart", "hook claude-code SessionStart --mine");
  writeFiles(root, { [SETTINGS]: changed });
  const before = snapshot(root);
  const result = runCli(root, ["init", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.equal(count(read(root, SETTINGS), RUNTIME), RUNTIME_IN_SETTINGS);
});

test("a settings file with comments keeps them", (t) => {
  const root = makeRepo("node-agent", t);
  const commented = '{\n  // my own notes\n  "model": "x" /* keep */\n}\n';
  writeFiles(root, { [SETTINGS]: commented });
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  const text = read(root, SETTINGS);
  assert.ok(text.includes("// my own notes") && text.includes("/* keep */"));
  assert.equal(withoutParts(text, merged(root, SETTINGS).parts), commented);
});
