// S-051: DOGGO Stack's own records are carried over when it is updated, so that approvals and work under way are
// neither lost nor misread. The version updated to here has another shape for each of them (next-version.ts).
import assert from "node:assert/strict";
import { cpSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import type { Manifest } from "../../src/core/manifest.ts";
import { currentClaude } from "../helpers/agent.ts";
import { type RunOptions, type RunResult, runCli, runNode } from "../helpers/cli.ts";
import { done, reasons, startedProject, steps, TEST_FILE, takeSteps } from "../helpers/closing.ts";
import { fetched, folder } from "../helpers/copies.ts";
import { git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { gate, gateRepo, step } from "../helpers/gates.ts";
import { CONFIG, installedRepo, MANIFEST, RUNTIME, read, readManifestFile, SETTINGS } from "../helpers/install.ts";
import { arm, commitAll, loopProject, ok, pause, says } from "../helpers/loop.ts";
import { APPROVALS, NEXT, type NextOptions, nextVersion, olderShapes } from "../helpers/next-version.ts";
import { writeManifest } from "../helpers/older.ts";
import { PINNED } from "../helpers/printed.ts";
import { installOlder, OLD_EVENT, OLD_SKILL } from "../helpers/shipped.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { markDone } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

const BACKUP = ".doggo-stack/local/backup";
const copies: Record<string, string> = {
  [MANIFEST]: `${BACKUP}/manifest.schema-1.json`,
  [APPROVALS]: `${BACKUP}/approvals.schema-1.json`,
};
const OUT_OF_DATE = /is out of date: an older DOGGO Stack wrote it/;
const json = (root: string, path: string) => JSON.parse(read(root, path));
const put = (root: string, path: string, data: object) =>
  writeFiles(root, { [path]: `${JSON.stringify(data, null, 2)}\n` });

// The project's own runtime, as a hook or the agent runs it.
const pinned = (root: string, args: string[], options: RunOptions = {}): RunResult =>
  runNode(join(root, RUNTIME), args, root, { env: currentClaude(), ...options });
const nextOf = (root: string) => JSON.parse(ok(pinned(root, ["next", "--json"])).stdout) as Record<string, unknown>;

// A project with approved gates, its files in the older shape, and the version that has another.
function olderProject(t: TestContext): { root: string; next: string; update: (...args: string[]) => RunResult } {
  const root = gateRepo(t, [gate("test", step("test"))]);
  olderShapes(root);
  const next = nextVersion(t);
  return { root, next, update: (...args) => runNode(next, ["update", ...args], root) };
}

// ---------------------------------------------------------------- AC-1: carried over, with a copy first

test("S-051 AC-1: the plan says which records are brought to the new schema and where each is copied first, and a dry run writes nothing", (t) => {
  const { root, update } = olderProject(t);
  const before = snapshot(root);
  const { stdout } = ok(update("--dry-run"));
  for (const [path, copy] of Object.entries(copies))
    assert.match(
      stdout,
      new RegExp(`^ {2}migrate +${path} +state +from schema 1 to 2; a copy of it as it is goes to ${copy} first$`, "m"),
    );
  assert.match(stdout, /^ {2}state +DOGGO Stack's own records\./m);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-051 AC-1: the manifest and the approved gates are of the new schema, each with a copy as it was, and still say the same", (t) => {
  const { root, next, update } = olderProject(t);
  const was: Record<string, string> = { [MANIFEST]: read(root, MANIFEST), [APPROVALS]: read(root, APPROVALS) };
  const approved = JSON.parse(was[APPROVALS] as string).approved;
  ok(update("--yes"));
  for (const [path, copy] of Object.entries(copies)) assert.equal(read(root, copy), was[path]);
  assert.deepEqual(json(root, APPROVALS), { schema: 2, gates: approved });

  // The manifest is what an install by the new version writes, so nothing of the older shape is left in it. Only the
  // config is on record as it was seeded, which the new version does with its own schema in it.
  const fresh = makeRepo("node-agent", t);
  ok(runNode(next, ["init", "--yes"], fresh));
  assert.equal(json(root, MANIFEST).schema, 2);
  const withoutConfig = (text: string) => {
    const manifest = JSON.parse(text) as Manifest;
    return { ...manifest, entries: manifest.entries.filter((entry) => entry.path !== CONFIG) };
  };
  assert.deepEqual(withoutConfig(read(root, MANIFEST)), withoutConfig(read(fresh, MANIFEST)));
  assert.equal(readManifestFile(root).entries.length, readManifestFile(fresh).entries.length);
  assert.equal(git(root, "status", "--porcelain", "--", BACKUP), "", "git ignores the copies");

  // The gates are still approved, and the install is healthy.
  assert.equal(nextOf(root).action, "plan");
  assert.match(ok(pinned(root, ["doctor"])).stdout, /The install is healthy\./);
  assert.match(ok(update("--yes")).stdout, /is already in place here\. Nothing to do\./);
});

test("S-051 AC-1: each copy is written before the file it is of, so a cut short update has the copy or the file as it was", (t) => {
  const { root, next } = olderProject(t);
  const journal = ".doggo-stack/local/journal.json";
  for (let writes = 1; ; writes += 1) {
    assert.ok(writes < 30, "the update writes a journal");
    const copy = join(folder(t), "project");
    cpSync(root, copy, { recursive: true });
    assert.equal(runNode(next, ["update", "--yes"], copy, { crashAfterWrites: writes }).status, 137);
    if (!existsSync(join(copy, journal))) continue;
    const order = (json(copy, journal).steps as { path: string }[]).map((each) => each.path);
    for (const [path, backup] of Object.entries(copies)) {
      assert.ok(order.includes(backup), backup);
      assert.ok(order.indexOf(backup) < order.indexOf(path), `${backup} comes before ${path}`);
    }
    break;
  }
});

test("S-051 AC-1: approved gates of the older schema, as a merge can bring back, are read as approved and carried over at the same version", (t) => {
  const { root, update } = olderProject(t);
  const older = read(root, APPROVALS);
  ok(update("--yes"));
  rmSync(join(root, ".doggo-stack/local"), { recursive: true });
  writeFiles(root, { [APPROVALS]: older });
  assert.equal(nextOf(root).action, "plan", "they count as approved before they are carried over");
  const { stdout } = ok(update("--yes"));
  assert.match(stdout, new RegExp(`Done\\. DOGGO Stack ${NEXT} was put right\\.`));
  assert.equal(json(root, APPROVALS).schema, 2);
  assert.equal(read(root, copies[APPROVALS] as string), older);
  assert.ok(!existsSync(join(root, copies[MANIFEST] as string)), "only what was carried over is copied");
});

test("S-051 AC-1: a project with no approved gates has its manifest carried over, and an update with no new schema copies nothing", (t) => {
  const root = installedRepo("node-agent", t);
  ok(runNode(fetched(t, "0.8.0"), ["update", "--yes"], root));
  assert.ok(!existsSync(join(root, BACKUP)));
  olderShapes(root, ["manifest"]);
  const { stdout } = ok(runNode(nextVersion(t), ["update", "--yes"], root));
  assert.equal(stdout.match(/^ {2}migrate /gm)?.length, 1);
  assert.equal(json(root, MANIFEST).schema, 2);
  assert.ok(!existsSync(join(root, APPROVALS)));
});

test("S-051 AC-1: uninstall takes the copies out, and the project is as it was", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  ok(runCli(root, ["init", "--yes"]));
  olderShapes(root, ["manifest"]);
  ok(runNode(nextVersion(t), ["update", "--yes"], root));
  assert.ok(existsSync(join(root, copies[MANIFEST] as string)));
  ok(pinned(root, ["uninstall", "--yes"]));
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// ---------------------------------------------------------------- AC-2: a migration that fails

const damage: [string, (root: string) => void, RegExp][] = [
  [
    "approved gates that are not JSON",
    (root) => writeFiles(root, { [APPROVALS]: "{ not json" }),
    /\.doggo-stack\/approvals\.json cannot be read \(it is not valid JSON\)/,
  ],
  [
    "approved gates that do not match their hash",
    (root) => {
      const data = json(root, APPROVALS);
      data.approved.gates[0].command = "true";
      put(root, APPROVALS, data);
    },
    /\.doggo-stack\/approvals\.json cannot be read \(its hash does not match the gates it lists\)/,
  ],
  [
    "approved gates that the step cannot carry over",
    (root) => put(root, APPROVALS, { schema: 1, approved: "broken" }),
    /\.doggo-stack\/approvals\.json cannot be read \(it could not be brought from schema 1 to 2: its approval is in no shape this step knows\)/,
  ],
  [
    "a manifest that the step cannot carry over",
    (root) => {
      const { folders, ...rest } = json(root, MANIFEST);
      assert.ok(folders);
      put(root, MANIFEST, rest);
    },
    /\.doggo-stack\/manifest\.json cannot be understood \(it could not be brought from schema 1 to 2: it has no list of folders\)/,
  ],
  [
    "a config that the step cannot carry over",
    (root) => put(root, CONFIG, { ...json(root, CONFIG), checks: "broken" }),
    /\.doggo-stack\/config\.json cannot be read: it could not be brought from schema 1 to 2: its checks are in no shape this step knows\. Fix it, then try again\./,
  ],
  [
    "a manifest that is not one once it is carried over",
    (root) => put(root, MANIFEST, { ...json(root, MANIFEST), entries: [{}] }),
    /\.doggo-stack\/manifest\.json cannot be understood \(entry 1 is incomplete\)/,
  ],
];
for (const [name, path] of [
  ["approved gates", APPROVALS],
  ["a manifest", MANIFEST],
] as const)
  damage.push([
    `${name} of a schema that no version writes`,
    (root) => put(root, path, { ...json(root, path), schema: 0 }),
    new RegExp(`${path.replaceAll(".", "\\.")} cannot be (read|understood) \\(it has no schema`),
  ]);
for (const [name, break_, says] of damage)
  test(`S-051 AC-2: with ${name}, every file stays as it was, and the update says which one could not be read`, (t) => {
    const { root, update } = olderProject(t);
    break_(root);
    const before = snapshot(root);
    for (const args of [["--dry-run"], ["--yes"]]) {
      const result = update(...args);
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stderr, says);
      assert.match(result.stderr, /Nothing was changed\./);
      assert.equal(firstDifference(before, snapshot(root)), null);
    }
  });

test("S-051 AC-2: what the update says to do about approved gates it cannot read puts it right", async (t) => {
  const root = gateRepo(t, [gate("test", step("test"))]);
  const manifest = read(root, MANIFEST);
  olderShapes(root);
  const config = read(root, CONFIG);
  writeFiles(root, { [APPROVALS]: "{ not json" });
  const next = nextVersion(t);
  const { stderr } = runNode(next, ["update", "--yes"], root);
  assert.match(
    stderr,
    new RegExp(
      `Delete it, approve the gates again with "${PINNED} gate approve" in a terminal, then run "npx doggo-stack@latest update" again\\.`,
    ),
  );
  rmSync(join(root, APPROVALS));
  // The version that is here approves them again. It is this one, so it is given the files in the shape it knows.
  writeFiles(root, { [MANIFEST]: manifest, [CONFIG]: config.replace('"checks"', '"gates"') });
  const approved = await atTerminal(root, ["gate", "approve"], ["y"]);
  assert.equal(approved.status, 0, approved.stderr);
  olderShapes(root);
  ok(runNode(next, ["update", "--yes"], root));
  assert.equal(json(root, APPROVALS).schema, 2);
});

test("S-051 AC-2: what the update says to do about a manifest it cannot carry over puts it right", (t) => {
  const breaks: ((manifest: Record<string, unknown>) => object)[] = [
    ({ folders: _, ...rest }) => rest,
    (manifest) => ({ ...manifest, entries: [{}] }),
  ];
  for (const broken of breaks) {
    const root = installedRepo("node-agent", t);
    const paths = () => readManifestFile(root).entries.map((entry) => entry.path);
    const was = paths();
    olderShapes(root, ["manifest"]);
    put(root, MANIFEST, broken(json(root, MANIFEST)));
    const next = nextVersion(t);
    assert.match(
      runNode(next, ["update", "--yes"], root).stderr,
      new RegExp(
        `Delete it, then run "${PINNED} doctor --repair", which makes it again from the files that are here\\.`,
      ),
    );
    // The version that is here makes it again, in the shape it knows.
    rmSync(join(root, MANIFEST));
    ok(pinned(root, ["doctor", "--repair"]));
    assert.deepEqual(paths(), was);
    olderShapes(root, ["manifest"]);
    ok(runNode(next, ["update", "--yes"], root));
    assert.equal(json(root, MANIFEST).schema, 2);
  }
});

test("S-051 AC-2: approved gates that cannot be read are no reason to refuse an update that brings no new schema", (t) => {
  const root = gateRepo(t, [gate("test", step("test"))]);
  writeFiles(root, { [APPROVALS]: "{ not json" });
  ok(runNode(fetched(t, "0.8.0"), ["update", "--yes"], root));
  assert.equal(read(root, APPROVALS), "{ not json");
  assert.equal(readManifestFile(root).runtime, "0.8.0");
});

// ---------------------------------------------------------------- AC-3: the local records

// Updates a project whose local records this version wrote to the one that has a new schema for them.
function updated(t: TestContext, root: string, options: NextOptions = {}): string {
  olderShapes(root);
  return ok(runNode(nextVersion(t, options), ["update", "--yes"], root)).stdout;
}
const START = `${PINNED} story start S-001`;

test("S-051 AC-3: a story that was started and fully checked is started again first, and no command takes the old start for one", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  // The update says so before it asks, while the story can still be taken to Done.
  const notice = /^S-001 is started, .*To avoid that, take it to Done first\.$/m;
  const older = read(root, APPROVALS).replace('"gates"', '"approved"');
  assert.match(updated(t, root), notice);
  const next = nextOf(root);
  assert.deepEqual([next.action, next.story, next.who, next.command], ["start", "S-001", "agent", START]);
  assert.match(String(next.reason), /^The start of S-001 is out of date: an older DOGGO Stack wrote it\./);
  const before = snapshot(root);
  for (const args of [
    ["gate"],
    ["gate", "--red"],
    ["story", "verify", "S-001", `AC-1:${TEST_FILE}`],
    ["story", "review", "S-001", "--clean"],
    ["story", "done", "S-001"],
  ]) {
    const result = pinned(root, args);
    assert.equal(result.status, 1, `${args.join(" ")}: ${result.stdout}`);
    assert.match(
      result.stderr,
      new RegExp(`start of S-001 is out of date: an older DOGGO Stack wrote it\\. Start it again with "${START}"\\.`),
      args.join(" "),
    );
  }
  assert.equal(firstDifference(before, snapshot(root)), null, "nothing was recorded");
  // The digest gives no command that is refused until then.
  const brief = ok(pinned(root, ["status", "--brief"])).stdout;
  assert.match(brief, /^Active: S-001, to be started again: an older DOGGO Stack wrote its start\.$/m);
  assert.doesNotMatch(brief, /for a new one/);
  // With this version in place already, it is too late to take the story to Done first.
  writeFiles(root, { [APPROVALS]: older });
  const again = ok(runNode(nextVersion(t), ["update", "--yes"], root)).stdout;
  assert.match(again, /was put right\./);
  assert.doesNotMatch(again, notice);
});

test("S-051 AC-3: with a new schema for the local records alone, the committed files stay and the work is started again", async (t) => {
  const root = await loopProject(t);
  ok(runCli(root, ["story", "start", "S-001"]));
  const approvals = read(root, APPROVALS);
  const { stdout } = ok(runNode(nextVersion(t, { steps: false }), ["update", "--yes"], root));
  assert.doesNotMatch(stdout, /^ {2}migrate /m);
  assert.match(stdout, /^S-001 is started, /m);
  assert.ok(!existsSync(join(root, BACKUP)));
  assert.equal(read(root, APPROVALS), approvals);
  assert.equal(json(root, MANIFEST).schema, 1);
  assert.deepEqual([nextOf(root).action, nextOf(root).story], ["start", "S-001"]);
});

test("S-051 AC-3: each piece of evidence is out of date, with the command that makes it again, and the story closes on new evidence only", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root);
  updated(t, root);
  const started = ok(pinned(root, ["story", "start", "S-001"]));
  assert.match(started.stdout, /Its earlier start is out of date, .* a person looks at it, and confirms it with/);
  const result = done(root);
  assert.equal(result.status, 1);
  const said = reasons(result);
  const expected: [RegExp, string][] = [
    [/^The record of red is out of date/, "gate --red"],
    [/^The record of the gate is out of date/, "gate"],
    [/^AC-1 has no test named for it\. The mapping of criteria to tests is out of date/, "story verify S-001 AC-1:"],
    [/^The record of the review is out of date/, "story review S-001"],
    [/^AC-2 is not signed off\. The sign off is out of date/, "story signoff S-001"],
    [/^S-001 was started again after an update, so what it changed before then is in no list\./, "story signoff S-001"],
  ];
  for (const [says, command] of expected) {
    const line = said.find((reason) => says.test(reason));
    assert.ok(line, `${says} is not among:\n${said.join("\n")}`);
    assert.match(line, OUT_OF_DATE);
    assert.ok(line.includes(`${PINNED} ${command}`), line);
  }
  assert.equal(said.length, expected.length, said.join("\n"));
  const verify = pinned(root, ["story", "verify", "S-001", `AC-1:${TEST_FILE}`]);
  assert.equal(verify.status, 1);
  assert.match(
    verify.stderr,
    /the record of red is out of date: an older DOGGO Stack wrote it, so no test of S-001 can/,
  );
});

test("S-051 AC-3: with the story started again and its evidence made again, it is Done once a person has seen what it changed before", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  updated(t, root, { terminal: true });
  ok(pinned(root, ["story", "start", "S-001"]));
  const works = read(root, "src/sign-in.js");
  // Red needs the code set aside, which `next` says.
  const next = nextOf(root);
  assert.equal(next.action, "red");
  assert.match(String(next.reason), OUT_OF_DATE);
  writeFiles(root, { "src/sign-in.js": "exports.works = false;\n" });
  steps.red(root);
  writeFiles(root, { "src/sign-in.js": works });
  steps.gate(root);
  steps.verify(root);
  steps.review(root);
  const refused = done(root);
  assert.equal(refused.status, 1);
  const earlier = /^S-001 was started again after an update, so what it changed before then is in no list\./;
  assert.deepEqual(reasons(refused).length, 2, refused.stderr);
  assert.match(String(reasons(refused)[1]), earlier);
  assert.deepEqual([nextOf(root).action, nextOf(root).who], ["signoff", "person"]);

  const signoff = (input: string) =>
    pinned(root, ["story", "signoff", "S-001", "--note", "AC-2=Read the page"], { input });
  const no = signoff("n\nn\n");
  assert.equal(no.status, 1);
  assert.match(
    no.stdout,
    /What it changed before then is in no list\.\nLook for it with "git diff", and in its commits/,
  );
  assert.match(no.stdout, /Nothing was signed off\./);
  assert.equal(reasons(done(root)).length, 2);
  // Signing the criterion alone does not confirm the rest.
  const half = signoff("y\nn\n");
  assert.equal(half.status, 1);
  assert.match(half.stdout, /Signed off AC-2 .*\nWhat S-001 changed before it was started again is not confirmed\./);
  const left = reasons(done(root));
  assert.equal(left.length, 1, left.join("\n"));
  assert.match(String(left[0]), earlier);
  assert.match(ok(signoff("y\ny\n")).stdout, /What S-001 changed before it was started again is confirmed\./);
  ok(done(root));
  assert.match(
    read(root, "docs/stories/S-001-the-story.md"),
    /^Confirmed by a person: what it changed before an update, after which it was started again\.$/m,
  );
});

test("S-051 AC-3: a baseline that the update made out of date can be taken again while a story is under way, and its failing check stops no gate", async (t) => {
  for (const restarted of [false, true]) {
    const root = await loopProject(t);
    says(root, "lint", "fail");
    const first = await atTerminal(root, ["gate", "baseline"], ["y"]);
    assert.equal(first.status, 0, first.stderr);
    ok(runCli(root, ["story", "start", "S-001"]));
    assert.match(
      updated(t, root, { terminal: true }),
      /^The baseline is recorded in another shape too\..* gate baseline"\.$/m,
    );
    if (restarted) ok(pinned(root, ["story", "start", "S-001"]));

    const baseline = (input: string) => pinned(root, ["gate", "baseline"], { input });
    const before = snapshot(root);
    const no = baseline("n\n");
    assert.equal(no.status, 1);
    assert.match(
      no.stdout,
      /set those changes aside first.*\n?.*Is what S-001 changed set aside\?.*Nothing was run or recorded\./s,
    );
    assert.equal(firstDifference(before, snapshot(root)), null);
    assert.match(ok(baseline("y\ny\n")).stdout, /Recorded: lint failing before any story starts\./);

    // It is of this version now, so it is taken with no story started, as any other.
    const again = baseline("y\ny\n");
    assert.equal(again.status, 1);
    assert.match(again.stderr, /S-001 is started\. The baseline is what fails before any story starts/);
    if (!restarted) ok(pinned(root, ["story", "start", "S-001"]));
    assert.match(ok(pinned(root, ["gate"])).stdout, /lint failed as in the baseline, which does not stop the gate/);
  }
});

test("S-051 AC-3: a started story that is reached through a link does not stop the update over its notice", async (t) => {
  const root = await loopProject(t);
  ok(runCli(root, ["story", "start", "S-001"]));
  const story = join(root, "docs/stories/S-001-the-story.md");
  const elsewhere = join(folder(t), "story.md");
  cpSync(story, elsewhere);
  rmSync(story);
  symlinkSync(elsewhere, story);
  assert.match(updated(t, root), /was updated from /);
});

test("S-051 AC-3: a blocker is not lost with the start, and the story that was under way comes before another", async (t) => {
  const root = await loopProject(t, {
    stories: [
      { id: "S-001", fields: ["tests: []", "priority: 1"] },
      { id: "S-002", fields: ["tests: []", "priority: 2"] },
    ],
  });
  ok(runCli(root, ["story", "start", "S-002"]));
  updated(t, root, { terminal: true });
  const next = nextOf(root);
  assert.deepEqual([next.action, next.story], ["start", "S-002"], "S-001 would come first by priority");
  const other = pinned(root, ["story", "start", "S-001"]);
  assert.equal(other.status, 1);
  assert.match(
    other.stderr,
    /start of S-002 is out of date: .*Start it again with ".* story start S-002"\. One story is worked on at a time/,
  );

  // Blocked and then cleared, it is still the one that comes first.
  const checkpoint = ".doggo-stack/local/checkpoints/S-002.json";
  const was = json(root, checkpoint);
  ok(pinned(root, ["story", "block", "S-002", "--reason", "It waits.", "--do", "Look."]));
  assert.deepEqual([nextOf(root).action, nextOf(root).story], ["unblock", "S-002"]);
  const { blocked: blocker, ...rest } = json(root, checkpoint);
  assert.equal(blocker.reason, "It waits.");
  assert.deepEqual({ ...rest, blocked: null }, was, "the rest is as the older version had it");
  assert.match(ok(pinned(root, ["story", "unblock", "S-002"], { input: "y\n" })).stdout, /Unblocked S-002\./);
  assert.deepEqual(json(root, checkpoint), was);
  assert.deepEqual([nextOf(root).action, nextOf(root).story], ["start", "S-002"]);
  ok(pinned(root, ["story", "start", "S-002"]));
  assert.deepEqual([nextOf(root).action, nextOf(root).story], ["build", "S-002"]);
  assert.equal(json(root, checkpoint).start.again, true, "so that Done asks a person about what came before");

  const blockedRoot = await loopProject(t);
  ok(runCli(blockedRoot, ["story", "start", "S-001"]));
  ok(runCli(blockedRoot, ["story", "block", "S-001", "--reason", "The key is missing.", "--do", "Add the key."]));
  updated(t, blockedRoot);
  const blocked = nextOf(blockedRoot);
  assert.deepEqual([blocked.action, blocked.who], ["unblock", "person"]);
  assert.match(String(blocked.reason), /The key is missing\./);
  const refused = pinned(blockedRoot, ["story", "start", "S-001"]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /S-001 is blocked: The key is missing\. What to do: Add the key\./);
  assert.match(ok(pinned(blockedRoot, ["status"])).stdout, /S-001.*BLOCKED/);
});

test("S-051 AC-3: an older checkpoint whose blocker does not read is for a person, and one of a story that is Done is in nobody's way", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }, { id: "S-002" }] });
  ok(runCli(root, ["story", "start", "S-001"]));
  updated(t, root);
  const checkpoint = ".doggo-stack/local/checkpoints/S-001.json";
  const was = json(root, checkpoint);
  put(root, checkpoint, { ...was, blocked: "yes" });
  const next = nextOf(root);
  assert.deepEqual([next.action, next.who], ["repair", "person"]);
  assert.match(
    String(next.reason),
    /checkpoint of S-001 cannot be read \(an older DOGGO Stack wrote it, and its blocker is not a record\)/,
  );
  put(root, checkpoint, was);
  const story = "docs/stories/S-001-the-story.md";
  writeFiles(root, { [story]: markDone(read(root, story)) });
  assert.deepEqual([nextOf(root).action, nextOf(root).story], ["start", "S-002"]);
});

test("S-051 AC-3: an armed loop's record is out of date, its limits are not taken as unused, and a new run is armed once it is disarmed", async (t) => {
  const root = await loopProject(t);
  ok(arm(root));
  // An update refuses while a loop is armed, so the record comes to the new version as it does after a pull.
  const loop = read(root, ".doggo-stack/local/loop.json");
  ok(pause(root));
  updated(t, root);
  writeFiles(root, { ".doggo-stack/local/loop.json": loop });
  const next = nextOf(root);
  assert.deepEqual([next.action, next.who], ["repair", "person"]);
  assert.match(
    String(next.reason),
    /^The loop's record, .*loop\.json, is out of date: an older DOGGO Stack wrote it, so the limits/,
  );
  assert.match(String(next.do), new RegExp(`"${PINNED} story start <id> --loop"`));
  assert.match(
    ok(pinned(root, ["status"])).stdout,
    /\nLoop: its record is out of date: an older DOGGO Stack wrote it\./,
  );
  const again = pinned(root, ["story", "start", "S-001", "--loop"]);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /is here and is out of date: an older DOGGO Stack wrote it/);
  assert.match(
    ok(pinned(root, ["loop", "pause"])).stdout,
    /No loop is armed now\. Arm a new run with ".* story start <id> --loop"\./,
  );
  ok(pinned(root, ["story", "start", "S-001", "--loop"]));
});

// What the project's guard says to a shell command of that session, or null when it has no objection.
function guardSays(root: string, command: string, session = "session-1"): { decision: string; reason: string } | null {
  const call = { session_id: session, permission_mode: "acceptEdits", hook_event_name: "PreToolUse", cwd: root };
  const input = JSON.stringify({ ...call, tool_name: "Bash", tool_input: { command } });
  const { stdout } = ok(pinned(root, ["hook", "claude-code", "PreToolUse"], { input }));
  if (stdout === "") return null;
  const said = JSON.parse(stdout).hookSpecificOutput;
  return { decision: said.permissionDecision, reason: said.permissionDecisionReason };
}
const LOOP = ".doggo-stack/local/loop.json";
const RUN = ".doggo-stack/local/run.json";
const arming = (id: string) => `node ${RUNTIME} story start ${id} --loop`;

test("S-051 AC-3: the session that armed an unattended run before the update is still held to it, and another is not", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }, { id: "S-002" }] });
  assert.equal(guardSays(root, `${arming("S-001")} --mode unattended`), null);
  ok(arm(root, "S-001", "--mode", "unattended"));
  ok(pause(root));
  updated(t, root);
  const held = () => {
    assert.match(String(guardSays(root, "git push origin feature")?.reason), /^Nothing is pushed in an unattended run/);
    assert.match(String(guardSays(root, arming("S-001"))?.reason), /^This session armed an unattended run at \d{4}-/);
  };
  held();
  assert.equal(guardSays(root, "git push origin feature", "session-2"), null);
  const run = json(root, RUN);
  // A record that does not say enough frees no session, and one of a run with a person in the loop does.
  for (const unclear of [
    { ...run, mode: undefined },
    { ...run, armedAt: undefined },
  ]) {
    put(root, RUN, unclear);
    held();
  }
  // The note alone does not hold it: an arming that the older version refused leaves one too.
  for (const none of [() => put(root, RUN, { ...run, mode: "hitl" }), () => rmSync(join(root, RUN))]) {
    none();
    assert.equal(guardSays(root, "git push origin feature"), null);
    assert.equal(guardSays(root, arming("S-001")), null);
  }
});

test("S-051 AC-3: a loop that was armed before a pull is held to the mode its record says, and the guard says that the record is out of date", async (t) => {
  for (const mode of ["unattended", "hitl"]) {
    const root = await loopProject(t);
    assert.equal(guardSays(root, `${arming("S-001")} --mode ${mode}`), null);
    ok(arm(root, "S-001", "--mode", mode));
    const loop = read(root, LOOP);
    // To the version that would take over, the run in progress has an older record. It is still named as a run.
    const refused = runNode(nextVersion(t, { steps: false }), ["update", "--yes"], root);
    assert.equal(refused.status, 1);
    assert.match(
      refused.stderr,
      /a loop is armed in this project, and its record, \S+loop\.json, is out of date: .*Nothing was changed\. Disarm it with/,
    );
    ok(pause(root));
    updated(t, root);
    rmSync(join(root, RUN));
    writeFiles(root, { [LOOP]: loop });
    const needsPerson = guardSays(root, "git reset --hard", "session-2");
    assert.equal(needsPerson?.decision, "deny");
    const pausing = guardSays(root, `node ${RUNTIME} loop pause`, "session-2");
    if (mode === "unattended") {
      assert.match(String(needsPerson?.reason), /this run is unattended, so nobody can approve it/);
      for (const command of ["git push origin feature", "git commit -m work"])
        assert.equal(guardSays(root, command, "session-2")?.decision, "deny", command);
      const repair = /only when .* says stop or finished.* It says repair now/;
      assert.match(String(pausing?.reason), repair);
      // Nor when what `next` reads cannot be read, as after a pull that ended in a conflict.
      for (const path of [APPROVALS, CONFIG]) {
        const was = read(root, path);
        writeFiles(root, { [path]: "<<<<<<< ours" });
        assert.match(String(guardSays(root, `node ${RUNTIME} loop pause`)?.reason), repair, path);
        writeFiles(root, { [path]: was });
      }
    } else {
      assert.match(
        String(needsPerson?.reason),
        /the armed loop's record is out of date: an older DOGGO Stack wrote it\. Disarm the loop with `.* loop pause` first\.$/,
      );
      assert.equal(pausing, null);
      // The session that armed it was never held, and is not once the loop is put away as `next` says.
      const free = () => assert.equal(guardSays(root, "git push origin feature"), null);
      free();
      ok(pinned(root, ["loop", "pause"]));
      free();
      assert.equal(guardSays(root, arming("S-001")), null);
    }
  }
});

test("S-051 AC-3: the last run's record, the project's gate and the baseline are out of date too, each with what makes it again", async (t) => {
  const root = await loopProject(t);
  const baseline = await atTerminal(root, ["gate", "baseline"], ["y"]);
  assert.equal(baseline.status, 0, baseline.stderr);
  ok(runCli(root, ["gate"]));
  ok(arm(root));
  ok(pause(root));
  // The story is out of the way, so that the last gate is the project's.
  rmSync(join(root, ".doggo-stack/local/checkpoints"), { recursive: true });
  updated(t, root);
  const { stdout } = ok(pinned(root, ["status"]));
  assert.match(
    stdout,
    new RegExp(
      `The last run's record, \\S+run\\.json, is out of date: an older DOGGO Stack wrote it\\. Arming a run with "${PINNED} story start <id> --loop" makes a new one\\.`,
    ),
  );
  const brief = ok(pinned(root, ["status", "--brief"])).stdout;
  assert.match(
    brief,
    new RegExp(
      `Last gate outside a story: its record is out of date: an older DOGGO Stack wrote it\\. Run "${PINNED} gate" for a new one\\.`,
    ),
  );
  const board = JSON.parse(ok(pinned(root, ["status", "--json"])).stdout);
  assert.deepEqual(board.lastGate, { state: "stale", outcome: null, at: null });
  assert.equal(board.lastRun, null);
  // What a baseline lists matters where a check fails.
  says(root, "lint", "fail");
  const gateRun = pinned(root, ["gate"]).stdout;
  assert.match(
    gateRun,
    new RegExp(
      `The baseline is out of date: an older DOGGO Stack wrote it, so it is not used\\. Take it again in a terminal with "${PINNED} gate baseline"`,
    ),
  );
  // The gate's own record is made again by that run.
  assert.equal(JSON.parse(ok(pinned(root, ["status", "--json"])).stdout).lastGate.state, "current");
});

// ---------------------------------------------------------------- AC-4: a teammate's first command

test("S-051 AC-4: after a teammate pulls an updated install, whichever command comes first works", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }, { id: "S-002" }] });
  commitAll(root);
  const teammate = join(folder(t), "theirs");
  git(root, "clone", "-q", root, teammate);
  // Their older version leaves every kind of record behind, a run that is armed included.
  ok(pinned(teammate, ["gate"]));
  ok(pinned(teammate, ["story", "start", "S-001", "--loop"]));
  ok(pinned(teammate, ["gate"]));
  ok(pinned(teammate, ["loop", "pause"]));
  ok(pinned(teammate, ["handoff", "--step", "Half of S-001", "--first", "Write the rest"]));

  olderShapes(root);
  ok(runNode(nextVersion(t), ["update", "--yes"], root));
  commitAll(root);
  git(teammate, "pull", "-q", "--ff-only");
  assert.equal(readManifestFile(teammate).runtime, NEXT);

  const first = (args: string[], options: RunOptions = {}) => {
    const copy = join(folder(t), "first");
    cpSync(teammate, copy, { recursive: true });
    const result = pinned(copy, args, options);
    assert.doesNotMatch(result.stderr, /\n\s+at /, `${args.join(" ")} is cut short by a fault`);
    return result;
  };
  for (const args of [["next"], ["status"], ["status", "--brief"], ["status", "--json"]])
    assert.match(ok(first(args)).stdout, /story start S-001/, args.join(" "));
  assert.match(ok(first(["doctor"])).stdout, /The install is healthy\./);
  assert.match(ok(first(["story", "start", "S-001"])).stdout, /Started S-001\./);
  ok(first(["story", "start", "S-001", "--loop"]));
  assert.match(ok(first(["loop", "pause"])).stdout, /No loop is armed/);
  ok(first(["story", "new", "Another story"]));
  const session = ok(first(["hook", "claude-code", "SessionStart"], { input: '{"source":"startup"}' }));
  assert.match(session.stdout, /Next: start S-001.*out of date/);
  assert.match(session.stdout, /Half of S-001/, "the handoff note is text, of no schema");
  const refused = first(["gate"]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, OUT_OF_DATE);

  // With the loop still armed when they pulled, the same commands work, and lead to disarming it.
  const armed = join(folder(t), "armed");
  cpSync(teammate, armed, { recursive: true });
  writeFiles(armed, { ".doggo-stack/local/loop.json": JSON.stringify({ schema: 1, mode: "hitl" }) });
  for (const args of [["next"], ["status"], ["status", "--brief"]])
    assert.match(ok(pinned(armed, args)).stdout, /loop pause/, args.join(" "));
  ok(pinned(armed, ["hook", "claude-code", "Stop"], { input: "{}" }));
  ok(pinned(armed, ["loop", "pause"]));
  assert.equal(nextOf(armed).action, "start");
});

// ---------------------------------------------------------------- AC-5: the config

test("S-051 AC-5: a config of an older schema is read as it was written, and update leaves it byte for byte", async (t) => {
  const root = await loopProject(t, { loop: { maxMinutes: 2 } });
  const next = nextVersion(t);
  olderShapes(root);
  const config = read(root, CONFIG);
  ok(runNode(next, ["update", "--yes"], root));
  assert.equal(read(root, CONFIG), config);
  // Its gates are found under their older name, and are the approved ones.
  assert.equal(nextOf(root).action, "start");
  ok(pinned(root, ["story", "start", "S-001", "--loop"]));
  ok(pinned(root, ["gate"]));
  ok(pinned(root, ["loop", "pause"]));
  // Two hours, as it was written, and not two minutes.
  const limits = json(root, ".doggo-stack/local/run.json").limits as { setting: string; allowed: number }[];
  assert.equal(limits.find((limit) => limit.setting === "loop.maxMinutes")?.allowed, 120);
  assert.equal(read(root, CONFIG), config);
});

test("S-051 AC-5: update says which settings the config holds have changed their meaning, before it asks and when there is nothing to do", (t) => {
  const { root, update } = olderProject(t);
  const held = { ...json(root, CONFIG), loop: { maxMinutes: 2 } };
  put(root, CONFIG, held);
  const says =
    /"loop\.maxMinutes" in \.doggo-stack\/config\.json has another meaning in this version: it counts minutes now, and counted hours\./;
  const leaves = /The config is of schema 1, and is yours, so it is left as it is and read as it was written\./;
  const other = /loop\.maxGateRuns/;
  const dry = ok(update("--dry-run")).stdout;
  for (const text of [says, leaves]) assert.match(dry, text);
  assert.doesNotMatch(dry, other, "the config does not hold it");
  const { stdout } = ok(update("--yes"));
  assert.match(stdout, says);
  assert.ok(stdout.search(says) < stdout.indexOf("Done."));
  const again = ok(update("--yes")).stdout;
  assert.match(again, /Nothing to do\./);
  assert.match(again, says);

  // With none of them in it, or written for the new schema, there is nothing to say.
  const { loop, ...none } = held;
  assert.ok(loop);
  put(root, CONFIG, none);
  assert.doesNotMatch(ok(update("--yes")).stdout, /another meaning/);
  put(root, CONFIG, { schema: 2, gates: held.checks, loop: { maxMinutes: 2 } });
  assert.doesNotMatch(ok(update("--yes")).stdout, /another meaning/);
});

test("S-051 AC-5: a setting that is wrong in a config of an older schema is still refused, with what is wrong", (t) => {
  const { root, update } = olderProject(t);
  ok(update("--yes"));
  put(root, CONFIG, { ...json(root, CONFIG), typo: true });
  const result = pinned(root, ["next"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /"typo" in \.doggo-stack\/config\.json is not a setting\./);
  for (const schema of [0, "1", 3, null]) {
    put(root, CONFIG, { schema });
    assert.equal(pinned(root, ["next"]).status, 1, String(schema));
  }
});

// ---------------------------------------------------------------- what S-050's last review left open (F-33)

test("S-050: with a config that cannot be read, the rules of the policy stay and the hooks and files are still brought to this version", (t) => {
  const root = makeRepo("node-agent", t);
  installOlder(root);
  const settings = () =>
    json(root, SETTINGS) as { hooks: Record<string, unknown>; permissions: Record<string, string[]> };
  const rules = settings().permissions;
  assert.ok(settings().hooks[OLD_EVENT]);
  writeFiles(root, { [CONFIG]: "{ not json" });
  const { stdout } = runCli(root, ["update", "--yes"]);
  assert.match(stdout, /So the permission rules and the memory files are left as they are\./);
  assert.deepEqual(settings().permissions, rules, "no rule goes, and none comes");
  assert.equal(settings().hooks[OLD_EVENT], undefined);
  assert.ok(settings().hooks.SessionStart, "a hook that this version adds is in");
  assert.ok(!existsSync(join(root, OLD_SKILL)));
});

test("S-050: an empty folder of DOGGO Stack's goes with the folder above it, and neither is forgotten when that one stays", (t) => {
  const skill = ".claude/skills/old-trick";
  const inner = `${skill}/references`;
  const older = (theirs: boolean) => {
    const root = makeRepo("node-agent", t);
    installOlder(root);
    // The inner folder is on record and empty, and what was in it is off the record: a file that an update left to the
    // person, since they had changed it, and that they then deleted.
    const manifest = readManifestFile(root);
    const held = `${inner}/how.md`;
    writeManifest(root, { ...manifest, entries: manifest.entries.filter((entry) => entry.path !== held) });
    rmSync(join(root, held));
    assert.ok(existsSync(join(root, inner)) && manifest.dirs.includes(inner));
    if (theirs) writeFiles(root, { [`${skill}/mine.md`]: "mine\n" });
    ok(runCli(root, ["update", "--yes"]));
    return root;
  };
  const gone = older(false);
  assert.ok(!existsSync(join(gone, skill)));
  assert.deepEqual(
    readManifestFile(gone).dirs.filter((dir) => dir.startsWith(skill)),
    [],
  );
  const kept = older(true);
  assert.equal(read(kept, `${skill}/mine.md`), "mine\n");
  assert.ok(readManifestFile(kept).dirs.includes(skill), "it stays on record, so that it can go when theirs has gone");
});
