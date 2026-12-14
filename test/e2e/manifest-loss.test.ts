// S-009, TD-39 item 5: a lost or damaged manifest is rebuilt from what this version ships and from the entries
// that identify themselves. A file at a DOGGO Stack path whose content is not ours is the user's: kept and reported.
import assert from "node:assert/strict";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Manifest } from "../../src/core/manifest.ts";
import { runCli } from "../helpers/cli.ts";
import { type FixtureName, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, MANIFEST, RULE, read, readManifestFile, SETTINGS, SKILL } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

type T = Parameters<typeof makeRepo>[1];

function setUp(name: FixtureName, t: T) {
  const root = makeRepo(name, t);
  const pristine = snapshot(root);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  return { root, pristine, original: readManifestFile(root) };
}

// What a record says, apart from the exact text of merged parts, which a rebuild cannot know.
const shape = (manifest: Manifest) =>
  manifest.entries.map((entry) => [
    entry.path,
    entry.class,
    entry.adapter,
    entry.class === "merged" ? entry.created : entry.hash,
  ]);

for (const name of ["empty", "node-agent", "gitignore", "mobile", "non-node", "dirty"] as const) {
  test(`with the manifest deleted on the ${name} fixture, doctor --repair rebuilds it and uninstall removes exactly what init created`, (t) => {
    const { root, pristine, original } = setUp(name, t);
    rmSync(join(root, MANIFEST));

    const report = runCli(root, ["doctor"]);
    assert.equal(report.status, 1);
    assert.match(report.stdout, /manifest is missing.*Next: .*doctor --repair/);

    const repair = runCli(root, ["doctor", "--repair"]);
    assert.equal(repair.status, 0, repair.stdout + repair.stderr);
    assert.match(repair.stdout, /rebuilt/);
    const rebuilt = readManifestFile(root);
    assert.deepEqual(shape(rebuilt), shape(original));
    assert.equal(runCli(root, ["doctor"]).status, 0, "healthy again");

    const removal = runCli(root, ["uninstall", "--yes"]);
    assert.equal(removal.status, 0, removal.stderr);
    assert.equal(firstDifference(pristine, snapshot(root)), null);
  });
}

test("a manifest that cannot be read is rebuilt by doctor --repair", (t) => {
  const { root, pristine } = setUp("node-agent", t);
  writeFileSync(join(root, MANIFEST), "{ not json");
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 1, "uninstall will not guess past a broken record");
  assert.equal(runCli(root, ["doctor", "--repair"]).status, 0);
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.equal(firstDifference(pristine, snapshot(root)), null);
});

test("a file at a DOGGO Stack path whose content is not ours is kept and reported by --repair and by uninstall", (t) => {
  const { root } = setUp("node-agent", t);
  rmSync(join(root, MANIFEST));
  writeFiles(root, { [RULE]: "# my own rules now\n", [CONFIG]: '{ "schema": 1, "mine": true }\n' });

  const repair = runCli(root, ["doctor", "--repair"]);
  for (const path of [RULE, CONFIG]) {
    assert.match(repair.stdout, new RegExp(`${path.replaceAll(".", "\\.")}.*treated as yours`));
    assert.ok(!readManifestFile(root).entries.some((entry) => entry.path === path), `${path} is not recorded as ours`);
  }
  const after = runCli(root, ["doctor"]);
  assert.equal(after.status, 1, "doctor does not call it healthy while a file is in DOGGO Stack's way");
  assert.match(after.stdout, /problem\s+\.claude\/rules\/doggo-stack\.md is not DOGGO Stack's content.*Next: /);

  const removal = runCli(root, ["uninstall", "--yes"]);
  assert.equal(removal.status, 0, removal.stderr);
  assert.equal(read(root, RULE), "# my own rules now\n");
  assert.equal(read(root, CONFIG), '{ "schema": 1, "mine": true }\n');
});

test("uninstall with no manifest and no repair follows the same rule", (t) => {
  const plain = setUp("node-agent", t);
  rmSync(join(plain.root, MANIFEST));
  const result = runCli(plain.root, ["uninstall", "--yes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /manifest is missing/);
  assert.equal(firstDifference(plain.pristine, snapshot(plain.root)), null);

  const foreign = setUp("node-agent", t);
  rmSync(join(foreign.root, MANIFEST));
  writeFiles(foreign.root, { [RULE]: "# my own rules now\n" });
  const kept = runCli(foreign.root, ["uninstall", "--yes"]);
  assert.equal(kept.status, 0, kept.stderr);
  assert.match(kept.stdout, /Kept: \.claude\/rules\/doggo-stack\.md.*treated as yours/);
  assert.equal(read(foreign.root, RULE), "# my own rules now\n");
  assert.equal(read(foreign.root, SETTINGS), read(makeRepo("node-agent", t), SETTINGS), "the rest is gone");
});

test("a hook entry the user changed is not taken for ours when the record is gone", (t) => {
  const { root } = setUp("node-agent", t);
  rmSync(join(root, MANIFEST));
  const changed = read(root, SETTINGS).replace("hook claude-code SessionStart", "hook claude-code SessionStart --mine");
  writeFiles(root, { [SETTINGS]: changed });
  const repair = runCli(root, ["doctor", "--repair"]);
  assert.equal(repair.status, 1, "a changed entry is a finding, not a healthy install");
  assert.match(repair.stdout, /\.claude\/settings\.json was left out: DOGGO Stack's entry in it was changed/);
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  // The changed entry stays. DOGGO Stack's other entries in the file, the guard and the rules, go (S-029).
  const after = read(root, SETTINGS);
  assert.match(after, /hook claude-code SessionStart --mine/);
  assert.doesNotMatch(after, /hook claude-code PreToolUse|Bash\(gh pr merge/);
});

test("a file that was missing when the manifest was rebuilt is reported, and init adds it", (t) => {
  const { root } = setUp("node-agent", t);
  rmSync(join(root, MANIFEST));
  rmSync(join(root, SKILL));
  runCli(root, ["doctor", "--repair"]);
  const report = runCli(root, ["doctor"]);
  assert.equal(report.status, 1);
  assert.match(
    report.stdout,
    /problem\s+not set up: \.claude\/skills\/doghouse\/SKILL\.md\. Next: .*node \.doggo-stack\/bin\/doggo-stack\.mjs init/,
  );
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.equal(runCli(root, ["doctor"]).status, 0);
});

test("after a rebuild, a file that holds only DOGGO Stack's entry but not in DOGGO Stack's own layout is not deleted", (t) => {
  // DOGGO Stack would have written this file with two space indent. Written compact, someone else wrote it.
  const { root } = setUp("empty", t);
  writeFiles(root, { [SETTINGS]: JSON.stringify(JSON.parse(read(root, SETTINGS))) });
  rmSync(join(root, MANIFEST));
  assert.equal(runCli(root, ["doctor", "--repair"]).status, 0);
  const entry = readManifestFile(root).entries.find((item) => item.path === SETTINGS);
  assert.ok(
    entry?.class === "merged" && entry.created === false,
    "only a byte for byte match counts as made by DOGGO Stack",
  );
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.ok(existsSync(join(root, SETTINGS)), "the file stays, without DOGGO Stack's entry");
  assert.ok(!read(root, SETTINGS).includes(".doggo-stack/bin"));
});

test("a folder that held the user's own files when the record was rebuilt is never removed by uninstall", (t) => {
  const root = makeRepo("node-agent", t);
  writeFiles(root, { ".claude/rules/team.md": "# Team rules\n" });
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  rmSync(join(root, MANIFEST));
  assert.equal(runCli(root, ["doctor", "--repair"]).status, 0);
  assert.ok(!readManifestFile(root).dirs.includes(".claude/rules"), "the folder is not recorded as DOGGO Stack's");
  rmSync(join(root, ".claude/rules/team.md"));
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.ok(existsSync(join(root, ".claude/rules")), "the user's folder stays, even though it is empty now");
});

test("with the record intact, a folder that existed before init stays when it becomes empty", (t) => {
  const root = makeRepo("node-agent", t);
  writeFiles(root, { ".claude/rules/team.md": "# Team rules\n" });
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  rmSync(join(root, ".claude/rules/team.md"));
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);
  assert.ok(existsSync(join(root, ".claude/rules")));
});
