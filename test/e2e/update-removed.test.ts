// S-050: after `update` a project is as if the new version had been installed there from the start. What that version
// no longer ships is taken out, and what the person made of it stays.
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { type RunResult, runCli } from "../helpers/cli.ts";
import { type FixtureName, fixtureNames, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import {
  CONFIG,
  IGNORE,
  installedRepo,
  MANIFEST,
  MEMORY,
  RULE,
  RUNTIME,
  read,
  readManifestFile,
  SETTINGS,
} from "../helpers/install.ts";
import { ok } from "../helpers/loop.ts";
import {
  hookOp,
  installOlder,
  OLD_ASK,
  OLD_DENY,
  OLD_EVENT,
  OLD_MATCHER,
  OLD_REFERENCE,
  OLD_RULE,
  OLD_SKILL,
  olderOps,
  oldWords,
} from "../helpers/shipped.ts";
import { differences, firstDifference, snapshot } from "../helpers/snapshot.ts";

const update = (root: string, ...args: string[]): RunResult => runCli(root, ["update", ...args]);
const OLD_FILES = [OLD_RULE, OLD_REFERENCE, OLD_SKILL];
const OLD_FOLDER = ".claude/skills/old-trick";

// A fixture that the older version was installed in.
function older(t: TestContext, name: FixtureName = "node-agent"): string {
  const root = makeRepo(name, t);
  installOlder(root);
  return root;
}

// What the plan or the report says of a path: each of its lines, without the columns.
const linesOf = (text: string, path: string) =>
  text
    .split("\n")
    .filter((line) => line.startsWith("  ") && line.split(/ +/)[2] === path)
    .map((line) => line.trim().replace(/ {2,}/g, " "));

interface Settings {
  permissions: Record<string, string[]>;
  hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
}
const settingsOf = (root: string) => JSON.parse(read(root, SETTINGS)) as Settings;
const onRecord = (root: string) => readManifestFile(root).entries.map((entry) => entry.path);
const partsOf = (root: string, path: string) =>
  readManifestFile(root).entries.flatMap((entry) =>
    entry.path === path && entry.class === "merged" ? entry.parts.map((part) => part.id) : [],
  );
const healthy = (root: string) => assert.match(runCli(root, ["doctor"]).stdout, /The install is healthy\./);
const nothingToDo = (root: string) =>
  assert.match(ok(update(root)).stdout, /is already in place here\. Nothing to do\./);

// Puts text into the settings right after what `after` matches, which must be there once.
function insertAfter(root: string, path: string, after: string, text: string): void {
  const now = read(root, path);
  assert.equal(now.split(after).length, 2, `${after} is there once`);
  writeFiles(root, { [path]: now.replace(after, () => after + text) });
}

// ---------------------------------------------------------------- AC-1: files

test("S-050 AC-1: a managed file that the new version does not ship is removed, with the folders it leaves empty", (t) => {
  const root = older(t);
  const before = snapshot(root);
  const shown = ok(update(root, "--dry-run")).stdout;
  assert.equal(firstDifference(before, snapshot(root)), null);
  for (const path of OLD_FILES)
    assert.deepEqual(linesOf(shown, path), [
      `remove ${path} managed this version does not have it, and you had not changed it`,
    ]);

  ok(update(root, "--yes"));
  for (const path of [...OLD_FILES, OLD_FOLDER]) assert.ok(!existsSync(join(root, path)), path);
  const manifest = readManifestFile(root);
  for (const path of OLD_FILES) assert.ok(!onRecord(root).includes(path), path);
  assert.deepEqual(
    manifest.dirs.filter((dir) => dir.startsWith(OLD_FOLDER)),
    [],
  );
  // Its neighbours stay: the person's own skill and the new version's.
  assert.ok(existsSync(join(root, ".claude/skills/my-skill/SKILL.md")));
  assert.ok(existsSync(join(root, RULE)));
  healthy(root);
  nothingToDo(root);
});

test("S-050 AC-1: one that the person changed is kept and reported, and is theirs from then on", (t) => {
  const root = older(t);
  writeFiles(root, { [OLD_SKILL]: "Mine now.\n" });
  const { stdout } = ok(update(root, "--yes"));
  const note = "this version does not have it, and you changed it; it is yours now";
  assert.deepEqual(linesOf(stdout, OLD_SKILL), [`skip ${OLD_SKILL} managed ${note}`]);
  assert.ok(stdout.includes(`Kept: ${OLD_SKILL} (${note}).`), stdout);
  assert.equal(read(root, OLD_SKILL), "Mine now.\n");
  // The unchanged file beside it goes, with the folder only that one was in.
  assert.deepEqual(readdirSync(join(root, OLD_FOLDER)), ["SKILL.md"]);
  assert.ok(!onRecord(root).includes(OLD_SKILL));
  // The folder is still one DOGGO Stack made, so it goes when DOGGO Stack does, if it is empty by then.
  assert.ok(readManifestFile(root).dirs.includes(OLD_FOLDER));
  healthy(root);
  nothingToDo(root);
  rmSync(join(root, OLD_SKILL));
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.ok(!existsSync(join(root, OLD_FOLDER)));
});

test("S-050 AC-1: a folder with a file of the person's in it stays, and so does an empty one that they made", (t) => {
  const root = makeRepo("node-agent", t);
  mkdirSync(join(root, OLD_FOLDER), { recursive: true });
  installOlder(root);
  writeFiles(root, { [`${OLD_FOLDER}/references/mine.md`]: "mine\n" });
  ok(update(root, "--yes"));
  assert.deepEqual(readdirSync(join(root, OLD_FOLDER)), ["references"]);
  assert.deepEqual(readdirSync(join(root, OLD_FOLDER, "references")), ["mine.md"]);

  const theirs = makeRepo("node-agent", t);
  mkdirSync(join(theirs, OLD_FOLDER), { recursive: true });
  installOlder(theirs);
  ok(update(theirs, "--yes"));
  assert.deepEqual(readdirSync(join(theirs, OLD_FOLDER)), [], "the folder was there before DOGGO Stack was");
});

test("S-050 AC-1: one that is gone already goes off the record, and one that became a link is left", (t) => {
  const root = older(t);
  rmSync(join(root, OLD_FOLDER), { recursive: true });
  if (process.platform !== "win32") {
    rmSync(join(root, OLD_RULE));
    symlinkSync(join(root, "package.json"), join(root, OLD_RULE));
  }
  const { stdout } = ok(update(root, "--yes"));
  assert.deepEqual(linesOf(stdout, OLD_SKILL), []);
  if (process.platform !== "win32") {
    assert.match(
      stdout,
      /Kept: \.claude\/rules\/old-rule\.md \(this version does not have it, and .*; it is yours now\)/,
    );
    assert.ok(existsSync(join(root, OLD_RULE)));
    assert.ok(existsSync(join(root, "package.json")));
  }
  for (const path of OLD_FILES) assert.ok(!onRecord(root).includes(path), path);
  healthy(root);
  nothingToDo(root);
});

test("S-050 AC-1: a folder of a dropped file that is a file or a link by now is the person's, and the update goes on", (t) => {
  const root = older(t);
  rmSync(join(root, OLD_FOLDER), { recursive: true });
  writeFiles(root, { [OLD_FOLDER]: "a note\n" });
  ok(update(root, "--dry-run"));
  ok(update(root, "--yes"));
  assert.equal(read(root, OLD_FOLDER), "a note\n");
  healthy(root);
  nothingToDo(root);
  if (process.platform === "win32") return;

  // The folder itself, and one above it.
  for (const moved of [OLD_FOLDER, `${OLD_FOLDER}/references`]) {
    const linked = older(t);
    const elsewhere = makeRepo("empty", t);
    mkdirSync(join(elsewhere, "references"));
    rmSync(join(linked, moved), { recursive: true });
    symlinkSync(elsewhere, join(linked, moved));
    ok(update(linked, "--yes"));
    assert.deepEqual(readdirSync(join(elsewhere, "references")), [], "nothing beyond the link is touched");
    assert.ok(lstatSync(join(linked, moved)).isSymbolicLink());
    healthy(linked);
    nothingToDo(linked);
  }
});

// ---------------------------------------------------------------- AC-2: entries in the person's files

test("S-050 AC-2: an entry that the new version ships differently is replaced where it stands", (t) => {
  const root = older(t);
  const theirs = { hooks: [{ command: "echo after" }], matcher: "Edit" };
  const guards = () => settingsOf(root).hooks.PreToolUse ?? [];
  assert.deepEqual(
    guards().map((entry) => entry.matcher),
    ["Bash", OLD_MATCHER],
  );
  // The person adds one after DOGGO Stack's.
  const settings = settingsOf(root);
  settings.hooks.PreToolUse?.push(theirs);
  writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 4)}\n` });
  const shown = ok(update(root, "--yes")).stdout;
  assert.ok(
    linesOf(shown, SETTINGS).some((line) =>
      /^replace \S+ merged DOGGO Stack's own entry, which you had not changed, as this version has it$/.test(line),
    ),
    shown,
  );
  const fresh = settingsOf(installedRepo("node-agent", t)).hooks.PreToolUse?.[1];
  assert.notEqual(fresh?.matcher, OLD_MATCHER);
  assert.deepEqual(guards(), [settings.hooks.PreToolUse?.[0], fresh, theirs]);
  healthy(root);
  nothingToDo(root);
});

test("S-050 AC-2: an entry that the new version does not ship is taken out, and the plan names it", (t) => {
  const root = older(t);
  assert.ok(settingsOf(root).hooks[OLD_EVENT]);
  const shown = ok(update(root, "--yes")).stdout;
  assert.deepEqual(
    linesOf(shown, SETTINGS).filter((line) => line.startsWith("unmerge ")),
    [
      `unmerge ${SETTINGS} merged takes out the one in hooks.${OLD_EVENT}, which this version does not have`,
      `unmerge ${SETTINGS} merged takes out "${OLD_DENY}" in permissions.deny, which the policy does not hold`,
      `unmerge ${SETTINGS} merged takes out "${OLD_ASK}" in permissions.ask, which the policy does not hold`,
    ],
  );
  const { hooks, permissions } = settingsOf(root);
  assert.ok(!(OLD_EVENT in hooks), "with the list that only it was in");
  assert.ok(!permissions.deny?.includes(OLD_DENY));
  assert.ok(!permissions.ask?.includes(OLD_ASK));
  assert.ok(!partsOf(root, SETTINGS).includes("hook:old"));
});

test("S-050 AC-2: an entry that the person changed is left and reported, whether the new version has it or not", (t) => {
  const root = older(t);
  const settings = settingsOf(root);
  const [gone] = settings.hooks[OLD_EVENT] ?? [];
  const guard = settings.hooks.PreToolUse?.[1];
  assert.ok(gone && guard);
  gone.matcher = "mine";
  guard.matcher = "mine too";
  writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 4)}\n` });
  const { stdout } = ok(update(root, "--yes"));
  assert.ok(
    stdout.includes(
      `Kept: ${SETTINGS} (you changed the one in hooks.${OLD_EVENT}, which this version does not have; left as it is).`,
    ),
    stdout,
  );
  assert.ok(stdout.includes(`Kept: ${SETTINGS} (DOGGO Stack's entry in it was changed; left as it is).`), stdout);
  assert.deepEqual(settingsOf(root).hooks[OLD_EVENT], [gone]);
  assert.deepEqual(settingsOf(root).hooks.PreToolUse?.[1], guard);
  // It still calls the runtime, so it stays on record: doctor and uninstall go on naming it.
  assert.ok(partsOf(root, SETTINGS).includes("hook:old"));
  assert.match(ok(runCli(root, ["uninstall", "--yes"])).stdout, /It still calls \S+, which is gone now/);
});

test("S-050 AC-2: an entry is replaced also where the person has one of their own that calls the runtime", (t) => {
  for (const first of [true, false]) {
    const root = older(t);
    const settings = settingsOf(root);
    const [users, ours] = settings.hooks.PreToolUse ?? [];
    assert.ok(users && ours);
    const copy = { ...ours, matcher: "Read" };
    const now = first ? [users, copy, ours] : [users, ours, copy];
    settings.hooks.PreToolUse = now;
    writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 4)}\n` });
    ok(update(root, "--yes"));
    const fresh = settingsOf(installedRepo("node-agent", t)).hooks.PreToolUse?.[1];
    assert.deepEqual(
      settingsOf(root).hooks.PreToolUse,
      now.map((entry) => (entry === ours ? fresh : entry)),
    );
    assert.ok(partsOf(root, SETTINGS).includes("hook:tool.before"));
    healthy(root);
    nothingToDo(root);
  }
});

test("S-050 AC-2: an entry that the person changed to what the new version ships is the new version's", (t) => {
  const root = older(t);
  const bare = settingsOf(makeRepo("node-agent", t));
  const fresh = settingsOf(installedRepo("node-agent", t)).hooks.PreToolUse?.[1];
  const settings = settingsOf(root);
  assert.ok(fresh && settings.hooks.PreToolUse);
  settings.hooks.PreToolUse[1] = fresh;
  writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 4)}\n` });
  ok(update(root, "--yes"));
  assert.deepEqual(settingsOf(root).hooks.PreToolUse?.[1], fresh);
  healthy(root);
  nothingToDo(root);
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.deepEqual(settingsOf(root), bare);
});

test("S-050 AC-2: an entry that the new version has in another place is moved there, and one the person changed is left as well", (t) => {
  // The older version had its Stop hook under another event.
  const moved = (ops: Parameters<typeof olderOps>[0]) =>
    olderOps(ops).map((op) => (op.kind === "merge" && op.id === "hook:turn.stop" ? hookOp(op.id, "OldStop") : op));
  const stop = settingsOf(installedRepo("node-agent", t)).hooks.Stop;
  assert.equal(stop?.length, 1);
  const root = makeRepo("node-agent", t);
  installOlder(root, moved);
  const shown = ok(update(root, "--yes")).stdout;
  assert.ok(shown.includes("takes out the one in hooks.OldStop, which this version has in another place"), shown);
  assert.ok(!("OldStop" in settingsOf(root).hooks));
  assert.deepEqual(settingsOf(root).hooks.Stop, stop);
  nothingToDo(root);

  const changed = makeRepo("node-agent", t);
  installOlder(changed, moved);
  const settings = settingsOf(changed);
  const [mine] = settings.hooks.OldStop ?? [];
  assert.ok(mine);
  mine.matcher = "mine";
  writeFiles(changed, { [SETTINGS]: `${JSON.stringify(settings, null, 4)}\n` });
  const { stdout } = ok(update(changed, "--yes"));
  assert.match(
    stdout,
    /Kept: \S+ \(you changed the one in hooks\.OldStop, which this version has in another place; left/,
  );
  assert.deepEqual(settingsOf(changed).hooks.OldStop, [mine]);
  assert.deepEqual(settingsOf(changed).hooks.Stop, stop);
  nothingToDo(changed);
  // Both are on record: the new one is taken out, and the changed one is named.
  assert.match(ok(runCli(changed, ["uninstall", "--yes"])).stdout, /It still calls \S+, which is gone now/);
  assert.deepEqual(settingsOf(changed).hooks.OldStop, [mine]);
  assert.ok(!("Stop" in settingsOf(changed).hooks));
});

test("S-050 AC-2: the block in .gitignore is replaced where it stands, and so are the words an older version wrote in it", (t) => {
  for (const words of [false, true]) {
    const root = makeRepo("gitignore", t);
    installOlder(root, words ? (ops) => ops : undefined);
    if (words) oldWords(root);
    const [before = "", block = ""] = read(root, IGNORE).split(/(?=# doggo-stack:start)/);
    writeFiles(root, { [IGNORE]: `${before}${block}mine-after/\n` });
    ok(update(root, "--yes"));
    const fresh = read(installedRepo("gitignore", t), IGNORE);
    assert.equal(read(root, IGNORE), `${fresh}mine-after/\n`);
    nothingToDo(root);
    ok(runCli(root, ["uninstall", "--yes"]));
    assert.equal(read(root, IGNORE), `${read(makeRepo("gitignore", t), IGNORE)}\nmine-after/\n`);
  }
});

test("S-050 AC-2: a file that DOGGO Stack made only for an entry goes with it", (t) => {
  const root = makeRepo("empty", t);
  const path = ".claude/extra/hooks.json";
  installOlder(root, (ops) => [...ops, { ...hookOp("hook:extra", OLD_EVENT), path }]);
  assert.ok(existsSync(join(root, path)));
  const { stdout } = ok(update(root, "--yes"));
  assert.deepEqual(linesOf(stdout, path), [
    `remove ${path} merged DOGGO Stack made this file for an entry that this version does not have`,
  ]);
  assert.ok(!existsSync(join(root, ".claude/extra")));
  assert.ok(!onRecord(root).includes(path));
  assert.equal(firstDifference(snapshot(installedRepo("empty", t)), snapshot(root)), null);
});

// ---------------------------------------------------------------- AC-3: the policy

test("S-050 AC-3: a permission rule that the policy no longer holds is taken out, at the same version too", (t) => {
  const publishes = (root: string) =>
    Object.values(settingsOf(root).permissions).flatMap((rules) => rules.filter((rule) => rule.includes("publish")));
  const root = installedRepo("node-agent", t);
  const rules = publishes(root);
  assert.ok(rules.length > 1);
  const approval = POLICY_DEFAULTS.approval.filter((id) => id !== "publish");
  writeFiles(root, { [CONFIG]: JSON.stringify({ schema: 1, policy: { approval } }) });
  const { stdout } = ok(update(root, "--yes"));
  for (const rule of rules) assert.ok(stdout.includes(`takes out ${JSON.stringify(rule)} in permissions.ask`), rule);
  assert.deepEqual(publishes(root), []);
  healthy(root);
  nothingToDo(root);

  // It is as an install with that policy from the start is.
  const fresh = makeRepo("node-agent", t);
  writeFiles(fresh, { [CONFIG]: read(root, CONFIG) });
  ok(runCli(fresh, ["init", "--yes"]));
  assert.equal(read(root, SETTINGS), read(fresh, SETTINGS));
});

test("S-050 AC-3: a rule of the person's own stays when the policy drops it, and so does every rule when the config cannot be read", (t) => {
  const own = "Bash(npm publish *)";
  const root = makeRepo("node-agent", t);
  writeFiles(root, { [SETTINGS]: `${JSON.stringify({ permissions: { ask: [own] } }, null, 2)}\n` });
  ok(runCli(root, ["init", "--yes"]));
  assert.ok(!partsOf(root, SETTINGS).includes(`permission:ask:${own}`), "the rule was there first, so it is theirs");
  const before = settingsOf(root).permissions;
  const seed = read(root, CONFIG);
  writeFiles(root, { [CONFIG]: "{ not json" });
  assert.equal(update(root, "--yes").status, 1);
  assert.deepEqual(settingsOf(root).permissions, before);
  const approval = POLICY_DEFAULTS.approval.filter((id) => id !== "publish");
  writeFiles(root, { [CONFIG]: JSON.stringify({ ...JSON.parse(seed), policy: { approval } }) });
  ok(update(root, "--yes"));
  assert.deepEqual(
    settingsOf(root).permissions.ask?.filter((rule) => rule.includes("publish")),
    [own],
  );
});

// ---------------------------------------------------------------- AC-4: the rest of the file

test("S-050 AC-4: everything else in a merged file stays byte for byte, and uninstall still gives back what is the person's", (t) => {
  const root = older(t);
  const original = read(makeRepo("node-agent", t), SETTINGS);
  // Their own entries among DOGGO Stack's, in a layout and with comments no tool would write.
  const rule = `"${OLD_DENY}"`;
  const mine = `,\n            /* mine */   "Bash(my-tool *)"  `;
  insertAfter(root, SETTINGS, rule, mine);
  insertAfter(root, SETTINGS, `"${OLD_ASK}"`, `,"Bash(my-ask *)"`);
  insertAfter(root, SETTINGS, '"permissions": {', ' // "Bash(old-tool *)" was here\n        "defaultMode":   "plan",');
  const edited = read(root, SETTINGS);
  const twin = makeRepo("node-agent", t);
  installOlder(twin);
  writeFiles(twin, { [SETTINGS]: edited });
  ok(runCli(twin, ["uninstall", "--yes"]));
  const without = read(twin, SETTINGS);
  assert.ok(without.includes(mine.trim().slice(1).trim()) && without !== original);

  ok(update(root, "--yes"));
  const after = read(root, SETTINGS);
  for (const text of ['/* mine */   "Bash(my-tool *)"  ', '"Bash(my-ask *)"', '"defaultMode":   "plan",', " // "])
    assert.ok(after.includes(text), text);
  assert.ok(!after.includes(`${rule},`));
  healthy(root);
  nothingToDo(root);
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(read(root, SETTINGS), without, "as uninstall would have left it without the update");
});

// ---------------------------------------------------------------- AC-5: as if it had been installed there
// The one exception is a seeded file. It is the project's from the moment it is made, and no update touches it (S-049).

test("S-050 AC-5: a seeded file that the new version has in another form, or does not have, stays the project's", (t) => {
  const root = makeRepo("node-agent", t);
  const [memory = ""] = MEMORY;
  const extra = memory.replace(/[^/]+$/, "OLD.md");
  installOlder(root, (ops) =>
    olderOps(ops).flatMap((op) =>
      op.path === memory && op.kind === "file"
        ? [
            { ...op, content: "Older.\n" },
            { ...op, path: extra },
          ]
        : [op],
    ),
  );
  ok(update(root, "--yes"));
  assert.equal(read(root, memory), "Older.\n");
  assert.ok(existsSync(join(root, extra)));
  for (const path of [memory, extra]) assert.ok(onRecord(root).includes(path), path);
  healthy(root);
  nothingToDo(root);
  // Unchanged since it was written, so it goes with DOGGO Stack.
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(firstDifference(snapshot(makeRepo("node-agent", t)), snapshot(root)), null);
});

for (const name of fixtureNames.filter((fixture) => fixture !== "collision"))
  test(`S-050 AC-5: on ${name}, an update leaves the same files and the same manifest as the new version's init`, (t) => {
    const fresh = snapshot(installedRepo(name, t));
    const root = makeRepo(name, t);
    const bare = snapshot(root);
    installOlder(root);
    const old = differences(fresh, snapshot(root));
    for (const path of OLD_FILES) assert.ok(old.added.includes(path), path);
    for (const path of [RUNTIME, SETTINGS, IGNORE, MANIFEST]) assert.ok(old.changed.includes(path), path);
    ok(update(root, "--yes"));
    assert.deepEqual(differences(fresh, snapshot(root)), { added: [], removed: [], changed: [] });
    healthy(root);
    nothingToDo(root);
    ok(runCli(root, ["uninstall", "--yes"]));
    assert.equal(firstDifference(bare, snapshot(root)), null);
  });
