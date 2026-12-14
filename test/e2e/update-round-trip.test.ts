// S-052: from the first pre-release to this build, and out again. The first one is the build that was made from its
// tag, so what is updated here is an install as people have it, and not one that a test put together.
import assert from "node:assert/strict";
import { chmodSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { Manifest } from "../../src/core/manifest.ts";
import { compareVersions } from "../../src/core/version.ts";
import { currentClaude } from "../helpers/agent.ts";
import { bundle, type RunResult, runCli, runNode } from "../helpers/cli.ts";
import { applyChanges, type Change, fixtureNames, git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import {
  AGENTS,
  CONFIG,
  IGNORE,
  installedRepo,
  MANIFEST,
  RULE,
  RUNTIME,
  read,
  readManifestFile,
  SETTINGS,
  SKILL,
} from "../helpers/install.ts";
import { ok } from "../helpers/loop.ts";
import { FIRST, firstRelease, VERSION } from "../helpers/releases.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const pinned = (root: string, ...args: string[]): RunResult =>
  runNode(join(root, RUNTIME), args, root, { env: currentClaude() });

// The manifest without the seeded files, whose hashes are of what the version that made them wrote.
const onRecord = (root: string) => {
  const manifest = JSON.parse(read(root, MANIFEST)) as Manifest;
  return { ...manifest, entries: manifest.entries.filter((entry) => entry.class !== "seeded") };
};

test("S-052: this build is a later version than the first pre-release, so that there is something to update", () => {
  assert.ok(compareVersions(VERSION, FIRST) > 0, `${VERSION} is not after ${FIRST}`);
});

for (const name of fixtureNames) {
  test(`S-052 AC-2: on the ${name} fixture, the first pre-release, then this build, then uninstall leaves it as it was`, (t) => {
    const root = makeRepo(name, t);
    const first = firstRelease(t);
    if (name === "collision") {
      // No version installs over the person's own file, so they move it first, as init tells them to.
      assert.match(runNode(first, ["init", "--yes"], root).stderr, /Move or rename what is in the way/);
      renameSync(join(root, RULE), join(root, ".claude/rules/mine.md"));
    }
    const before = snapshot(root);
    ok(runNode(first, ["init", "--yes"], root));
    assert.equal(readManifestFile(root).runtime, FIRST);
    assert.equal(ok(pinned(root, "--version")).stdout.trim(), FIRST);

    const { stdout } = ok(runCli(root, ["update", "--yes"]));
    assert.match(stdout, new RegExp(`^Done\\. DOGGO Stack was updated from ${FIRST} to ${VERSION}\\.$`, "m"));
    assert.equal(ok(pinned(root, "--version")).stdout.trim(), VERSION);
    assert.match(ok(pinned(root, "doctor")).stdout, /The install is healthy\./);
    // As if this version had been installed from the start.
    const fresh = makeRepo(name, t);
    rmSync(join(fresh, RULE), { force: true });
    ok(runCli(fresh, ["init", "--yes"]));
    assert.deepEqual(onRecord(root), onRecord(fresh));
    for (const entry of onRecord(fresh).entries)
      assert.equal(read(root, entry.path), read(fresh, entry.path), entry.path);
    assert.match(ok(runCli(root, ["update", "--yes"])).stdout, /is already in place here\. Nothing to do\./);

    ok(pinned(root, "uninstall", "--yes"));
    assert.equal(firstDifference(before, snapshot(root)), null);
  });
}

// ---------------------------------------------------------------- AC-3: with the project changed in between

const AGENT = AGENTS[0] as string;
const MEMORY = "docs/memory/PROJECT.md";
const STORY = "docs/stories/S-001-sign-in.md";
const mine = (what: string) => `# Mine\n\nWhat the team wrote in ${what}.\n`;

// What the person writes into their settings and their ignore file, between what is there.
const inSettings = (text: string) =>
  text
    .replace('"Bash(npm test:*)"', '"Bash(npm test:*)", "Bash(our-tool *)"')
    .replace("echo user-hook", "echo changed-by-user")
    .replace(/\n\}\n$/, ',\n    "model": "x"\n}\n');

function changed(t: TestContext): { root: string; files: Record<string, string> } {
  const root = makeRepo("node-agent", t);
  ok(runNode(firstRelease(t), ["init", "--yes"], root));
  // The first pre-release is used for a while: a gate, a story, a note, and the records they leave.
  ok(pinned(root, "gate"));
  ok(pinned(root, "story", "new", "Sign in"));
  ok(pinned(root, "handoff", "--step", "Half of it", "--first", "The rest"));
  const config = JSON.parse(read(root, CONFIG));
  const files: Record<string, string> = {
    [SKILL]: mine("a skill"),
    [AGENT]: mine("the reviewer"),
    [MEMORY]: mine("the project's memory"),
    [STORY]: `${read(root, STORY)}\nA note of the team's.\n`,
    [CONFIG]: `${JSON.stringify({ ...config, loop: { maxMinutes: 45 } }, null, 2)}\n`,
    ".claude/rules/team.md": "# Team rules\n",
    "src/greet.js": "export const greet = (name) => name;\n",
  };
  writeFiles(root, files);
  writeFiles(root, { [SETTINGS]: inSettings(read(root, SETTINGS)) });
  applyChanges(root, [{ append: IGNORE, text: "dist/\n" }]);
  return { root, files };
}

test("S-052 AC-3: every file and entry of the person's is intact after the update, and the copies to compare are there", (t) => {
  const { root, files } = changed(t);
  const shown = ok(runCli(root, ["update", "--yes"])).stdout;
  assert.match(shown, new RegExp(`was updated from ${FIRST} to ${VERSION}`));
  for (const [path, text] of Object.entries(files)) assert.equal(read(root, path), text, path);

  // A managed file they changed is theirs, with this version's beside it to compare.
  const fresh = installedRepo("node-agent", t);
  for (const path of [SKILL, AGENT]) {
    const copy = `.doggo-stack/local/update/${path}`;
    assert.ok(shown.includes(`Kept: ${path} (you changed this file; it is kept as yours).`), shown);
    assert.equal(read(root, copy), read(fresh, path));
  }

  const settings = JSON.parse(read(root, SETTINGS));
  assert.equal(settings.model, "x");
  assert.ok(settings.permissions.allow.includes("Bash(our-tool *)"));
  assert.ok(JSON.stringify(settings.hooks).includes("echo changed-by-user"));
  assert.ok(read(root, IGNORE).split("\n").includes("dist/"));
  // DOGGO Stack's own entries are there beside theirs, and what it recorded is still read.
  assert.deepEqual(
    JSON.parse(read(root, SETTINGS)).permissions.deny,
    JSON.parse(read(fresh, SETTINGS)).permissions.deny,
  );
  const status = JSON.parse(ok(pinned(root, "status", "--json")).stdout);
  assert.deepEqual(
    status.stories.map((story: { id: string }) => story.id),
    ["S-001"],
  );
  assert.equal(status.lastGate.outcome, "pass");
  assert.match(read(root, ".doggo-stack/local/HANDOFF.md"), /Half of it/);
});

test("S-052 AC-3: uninstall then leaves the project with the person's changes and nothing else", (t) => {
  const { root, files } = changed(t);
  ok(runCli(root, ["update", "--yes"]));
  ok(pinned(root, "uninstall", "--yes"));

  // The same work in a project that never had DOGGO Stack.
  const expected = makeRepo("node-agent", t);
  writeFiles(expected, files);
  const work: Change[] = [{ add: IGNORE, content: "dist/\n" }];
  applyChanges(expected, work);
  writeFiles(expected, { [SETTINGS]: inSettings(read(expected, SETTINGS)) });
  assert.equal(firstDifference(snapshot(expected), snapshot(root)), null);
  assert.equal(git(root, "status", "--porcelain"), git(expected, "status", "--porcelain"));
});

test("S-052 AC-3: a runtime that the person changed is kept by the update and by the uninstall after it", (t) => {
  const root = makeRepo("node-agent", t);
  ok(runNode(firstRelease(t), ["init", "--yes"], root));
  const theirs = `${read(root, RUNTIME)}// mine\n`;
  writeFiles(root, { [RUNTIME]: theirs });
  const { stdout } = ok(runCli(root, ["update", "--yes"]));
  assert.match(stdout, /The runtime is one you changed, so it would be kept/);
  assert.equal(read(root, RUNTIME), theirs);
  assert.equal(readManifestFile(root).runtime, VERSION);
  assert.equal(read(root, `.doggo-stack/local/update/${RUNTIME}`), readFileSync(bundle, "utf8"));

  // It refuses an install that is newer than it is, so the copy that npx starts takes DOGGO Stack out.
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(read(root, RUNTIME), theirs);
  const expected = makeRepo("node-agent", t);
  writeFiles(expected, { [RUNTIME]: theirs });
  chmodSync(join(expected, RUNTIME), 0o755);
  assert.equal(firstDifference(snapshot(expected), snapshot(root)), null);
});
