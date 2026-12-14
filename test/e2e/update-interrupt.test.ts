// S-052 AC-4, TD-39: an `update` cut short after any single write leaves a project that the next command returns to the
// version it had or the one it was getting, never a mix. Every write is tried, not one.
import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { currentClaude } from "../helpers/agent.ts";
import { bundle, CRASHED, type RunResult, runNode } from "../helpers/cli.ts";
import { fetched, folder, RAN } from "../helpers/copies.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { gate, gateRepo, step } from "../helpers/gates.ts";
import { RUNTIME, readManifestFile, SKILL } from "../helpers/install.ts";
import { ok } from "../helpers/loop.ts";
import { nextVersion, olderShapes } from "../helpers/next-version.ts";
import { OLDER } from "../helpers/older.ts";
import { PINNED } from "../helpers/printed.ts";
import { FIRST, firstRelease } from "../helpers/releases.ts";
import { installOlder } from "../helpers/shipped.ts";
import { firstDifference, type Snapshot, snapshot } from "../helpers/snapshot.ts";

// The next command, by what starts it. Each writes, or would, so each puts the project right before anything else.
type Next = (root: string, copy: string) => RunResult;
const env = currentClaude();
const pinned = (root: string, ...args: string[]) => runNode(join(root, RUNTIME), args, root, { env });
const declined: Next = (root, copy) => runNode(copy, ["update"], root, { input: "n\n" });
const repaired: Next = (root) => pinned(root, "doctor", "--repair");
const NEXT: Record<string, Next> = {
  "the update again, declined": declined,
  "doctor --repair of the runtime that is there": repaired,
  "the gate of the runtime that is there": (root) => pinned(root, "gate"),
  "doctor --repair of the copy": (root, copy) => runNode(copy, ["doctor", "--repair"], root, { env }),
  "a command of the copy that is the project's to run": (root, copy) => runNode(copy, ["gate"], root, { env }),
  "an uninstall, declined": (root, copy) => runNode(copy, ["uninstall"], root, { input: "n\n" }),
};

// The project, with the copies that an update leaves for the person to compare, and without the records and results
// that the commands above leave in the local folder.
const LOCAL = ".doggo-stack/local";
const tree = (root: string): Snapshot =>
  new Map(
    [...snapshot(root)].filter(([path]) => !`${path}/`.startsWith(`${LOCAL}/`) || path.startsWith(`${LOCAL}/update`)),
  );
// Whatever an interrupted command leaves there for the next one.
const leftovers = (root: string) =>
  [...snapshot(root).keys()].filter((path) => path.startsWith(`${LOCAL}/`) && /journal|lock|\.tmp$|undo/.test(path));

interface Cut {
  writes: number;
  root: string;
  // True when the project, DOGGO Stack's local folder aside, is not as it was.
  visible: boolean;
}

// The project after the update was cut short at each write in turn, until it is given enough writes to finish.
function* cuts(t: TestContext, project: string, copy: string): Generator<Cut> {
  const old = tree(project);
  for (let writes = 1; ; writes += 1) {
    assert.ok(writes < 300, "the update completes once it is given enough writes");
    const home = folder(t);
    const root = join(home, "project");
    cpSync(project, root, { recursive: true });
    const cut = runNode(copy, ["update", "--yes"], root, { crashAfterWrites: writes });
    if (cut.status === 0) return;
    assert.equal(cut.status, CRASHED, cut.stderr);
    yield { writes, root, visible: firstDifference(old, tree(root)) !== null };
    rmSync(home, { recursive: true, force: true });
  }
}

function putRight(t: TestContext, project: string, copy: string, names: string[]): void {
  const old = tree(project);
  const finished = join(folder(t), "project");
  cpSync(project, finished, { recursive: true });
  ok(runNode(copy, ["update", "--yes"], finished));
  const updated = tree(finished);
  assert.notEqual(firstDifference(old, updated), null);

  const side = (after: Snapshot) =>
    firstDifference(old, after) === null ? "old" : firstDifference(updated, after) === null ? "new" : null;
  for (const name of names) {
    const outcomes = { old: 0, new: 0 };
    for (const { writes, root, visible } of cuts(t, project, copy)) {
      const next = (NEXT[name] as Next)(root, copy);
      const where = `${name}, after ${writes} writes`;
      const after = side(tree(root));
      assert.ok(
        after,
        `${where}: neither old nor new. ${firstDifference(old, tree(root))}\n${next.stdout}${next.stderr}`,
      );
      assert.deepEqual(leftovers(root), [], where);
      outcomes[after] += 1;
      if (after === "old" && visible) assert.match(next.stdout, /interrupted/, `${where}: the person is told`);
      // The update can then be finished, whichever command put the project right.
      if (name !== names[0]) continue;
      ok(runNode(copy, ["update", "--yes"], root));
      assert.equal(firstDifference(updated, tree(root)), null, `${where}, then updated`);
    }
    assert.ok(outcomes.old >= 5, `${name}: many cuts roll back (${outcomes.old})`);
    assert.ok(outcomes.new >= 1, `${name}: a cut after the last change keeps the new state (${outcomes.new})`);
  }
}

test("S-052 AC-4: an update from the first pre-release, cut short after any write, is put right by the next command, whichever it is", (t) => {
  const root = makeRepo("node-agent", t);
  ok(runNode(firstRelease(t), ["init", "--yes"], root));
  // One file is the person's by now, so that the copy of this version's goes through each cut as well.
  writeFiles(root, { [SKILL]: "# Mine\n" });
  putRight(t, root, bundle, Object.keys(NEXT));
});

test("S-052 AC-4: so is an update that adds, replaces and takes out files and entries", (t) => {
  const root = makeRepo("node-agent", t);
  installOlder(root);
  putRight(t, root, bundle, ["the update again, declined", "doctor --repair of the runtime that is there"]);
});

test("S-052 AC-4: so is one that carries the manifest and the approved gates over to a new schema", (t) => {
  const root = gateRepo(t, [gate("test", step("test"))]);
  olderShapes(root, ["manifest", "approvals"]);
  // The runtime that is there may be this version's, which does not know the older shapes of this test.
  putRight(t, root, nextVersion(t), ["the update again, declined"]);
});

test("S-052 AC-4: next, status and a dry run change nothing after a cut, and lead to the command that puts it right", (t) => {
  const project = makeRepo("node-agent", t);
  ok(runNode(firstRelease(t), ["init", "--yes"], project));
  const old = tree(project);
  const older = fetched(t, OLDER);
  let seen = 0;
  let refusals = 0;
  for (const { writes, root, visible } of cuts(t, project, bundle)) {
    if (!visible || readManifestFile(root).runtime !== FIRST) continue;
    seen += 1;
    const before = snapshot(root);
    for (const start of [bundle, join(root, RUNTIME)]) {
      const next = ok(runNode(start, ["next"], root, { env })).stdout;
      assert.match(next, /^Next: recover$/m, `after ${writes} writes`);
      assert.ok(next.includes(`Run: ${PINNED} doctor --repair`), next);
      assert.match(ok(runNode(start, ["status"], root, { env })).stdout, /^Next: recover/m);
      assert.match(
        ok(runNode(start, ["uninstall", "--dry-run"], root, { env })).stdout,
        /Note: an earlier "update" was interrupted here\./,
      );
    }
    // A copy that is older than the project cannot read it. Where the project's runtime is not there to ask, it still
    // says what is wrong and what puts it right.
    for (const args of [["next"], ["status"], ["uninstall", "--dry-run"]]) {
      const { status, stdout, stderr } = runNode(older, args, root, { env });
      if (status === 0) assert.match(stdout, /interrupted|^Next: recover/m, args.join(" "));
      else {
        refusals += 1;
        assert.match(stderr, /: an earlier "update" was interrupted here, .* Nothing was changed\. Run "/);
        assert.ok(stderr.includes(`Run "${PINNED} doctor --repair" to put it right.`), stderr);
      }
    }
    assert.equal(firstDifference(before, snapshot(root)), null, `after ${writes} writes`);
    ok(pinned(root, "doctor", "--repair"));
    assert.equal(firstDifference(old, tree(root)), null, `after ${writes} writes`);
  }
  assert.ok(seen >= 3, `the project is half updated at some cuts (${seen})`);
  assert.ok(refusals >= 3, `the older copy answers itself at some of them (${refusals})`);
});

test("S-052 AC-4: a copy of another version puts a cut short update back, then has the project's runtime do the work", (t) => {
  // Three versions that each note when they run: the one the project has, the one it was getting, and another.
  const [had, getting, other] = ["0.7.0", "0.8.0", "0.9.0"];
  const project = makeRepo("node-agent", t);
  ok(runNode(fetched(t, had), ["init", "--yes"], project));
  const copy = fetched(t, other);
  let told = 0;
  for (const { writes, root } of cuts(t, project, fetched(t, getting))) {
    const ran = join(folder(t), "ran");
    // The version on record at the cut: the old one until the new manifest is in place (F-40).
    const runtime = readManifestFile(root).runtime;
    const gateRun = ok(runNode(copy, ["gate"], root, { env: { ...env, [RAN]: ran } }));
    assert.match(gateRun.stdout, /Gate passed for the project\./);
    assert.ok([had, getting].includes(readManifestFile(root).runtime));
    // Each notes it as it ends, and the copy that was started waits for the runtime it handed the command to.
    assert.equal(readFileSync(ran, "utf8"), `${runtime}\n${other}\n`, `after ${writes} writes`);
    if (/interrupted here\. The project was put back/.test(gateRun.stdout)) told += 1;
  }
  assert.ok(told >= 5, `the person is told (${told})`);
});
