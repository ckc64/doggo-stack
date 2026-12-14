// S-003: safe writes. An interrupted command leaves the old state or the new state, never a mix.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  applyTransaction,
  ChangedOnDiskError,
  type FileChange,
  JournalError,
  LockHeldError,
  type Recovery,
  UnsafePathError,
  withProject,
} from "../../src/core/fsx.ts";
import { CRASHED, runNode } from "../helpers/cli.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { deadPid, plantLock } from "../helpers/lock.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { sampleTx, seedFiles } from "../helpers/tx-sample.ts";

const child = fileURLToPath(new URL("../helpers/tx-child.ts", import.meta.url));
const lockChild = fileURLToPath(new URL("../helpers/lock-child.ts", import.meta.url));
const JOURNAL = ".doggo-stack/local/journal.json";
const lockFiles = (root: string) =>
  existsSync(join(root, ".doggo-stack/local"))
    ? readdirSync(join(root, ".doggo-stack/local")).filter((name) => name.startsWith("lock"))
    : [];

type T = { after(fn: () => void): void };

function seed(t: T): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-fsx-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFiles(root, seedFiles);
  return root;
}

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");
const apply = (root: string) => withProject(root, "sample", () => applyTransaction(root, "sample", sampleTx));
const recoverNow = (root: string): Recovery | null => withProject(root, "next", (recovered) => recovered);

test("a transaction applies every change and leaves nothing of its own behind", (t) => {
  const root = seed(t);
  const changed = apply(root);
  assert.deepEqual(changed.sort(), [
    "fresh/deep/new.txt",
    "gone/remove.txt",
    "gone/sub/also.txt",
    "replace.txt",
    "tool.sh",
  ]);
  assert.equal(read(root, "replace.txt"), "new\n");
  assert.equal(read(root, "fresh/deep/new.txt"), "hello\n");
  assert.equal(read(root, "keep.txt"), "keep\n");
  assert.ok(!existsSync(join(root, "gone")), "emptied folders are pruned");
  assert.ok(!existsSync(join(root, ".doggo-stack")), "no journal, lock or state folder is left");
  const modes = snapshot(root);
  assert.match(modes.get("tool.sh") ?? "", /^file 755 /);
});

test("a replaced file keeps its mode", (t) => {
  const root = seed(t);
  writeFileSync(join(root, "replace.txt"), "old\n", { mode: 0o600 });
  rmSync(join(root, "replace.txt"));
  writeFileSync(join(root, "replace.txt"), "old\n", { mode: 0o600 });
  apply(root);
  assert.match(snapshot(root).get("replace.txt") ?? "", /^file 600 /);
});

test("applying the same changes again does nothing", (t) => {
  const root = seed(t);
  apply(root);
  const before = snapshot(root);
  assert.deepEqual(apply(root), []);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("interrupted after any single write, the run recovers to the old state or the new state", (t) => {
  const done = seed(t);
  apply(done);
  const newState = snapshot(done);
  const seen = { old: 0, new: 0 };
  let steps = 0;

  for (let n = 0; n < 200; n += 1) {
    const root = seed(t);
    const oldState = snapshot(root);
    const result = runNode(child, [], root, { crashAfterWrites: n });
    if (result.status === 0) {
      assert.equal(firstDifference(newState, snapshot(root)), null, "an uninterrupted run reaches the new state");
      steps = n;
      break;
    }
    assert.equal(result.status, CRASHED, `crash after ${n} writes: ${result.stderr}`);

    // Before any recovery: a target path never shows a partial file.
    assert.ok(["old\n", "new\n"].includes(read(root, "replace.txt")), `replace.txt is whole after ${n} writes`);
    if (existsSync(join(root, "fresh/deep/new.txt"))) assert.equal(read(root, "fresh/deep/new.txt"), "hello\n");

    // The journal is on disk before the first change to the project's own files.
    const project = (s: ReturnType<typeof snapshot>) =>
      new Map([...s].filter(([path]) => !path.startsWith(".doggo-stack")));
    const touched = firstDifference(project(oldState), project(snapshot(root))) !== null;
    // After the commit point the files are in the new state and the journal is gone. Before it, a journal must exist.
    const committed = firstDifference(project(newState), project(snapshot(root))) === null;
    const midway = touched && !committed;
    if (midway) assert.ok(existsSync(join(root, JOURNAL)), `journal exists once files changed (after ${n} writes)`);

    const recovered = recoverNow(root);
    const after = snapshot(root);
    const isOld = firstDifference(oldState, after) === null;
    const isNew = firstDifference(newState, after) === null;
    assert.ok(
      isOld || isNew,
      `after ${n} writes: ${firstDifference(oldState, after)} / ${firstDifference(newState, after)}`,
    );
    if (midway) assert.equal(recovered?.command, "sample", "recovery says which command it rolled back");
    if (recovered) assert.deepEqual(recovered.conflicts, []);
    seen[isOld ? "old" : "new"] += 1;
  }

  assert.ok(steps > 10, `the sample run has many write steps (${steps})`);
  assert.ok(seen.old > 5, "most interruptions roll back to the old state");
  assert.ok(seen.new >= 1, "an interruption after the commit point keeps the new state");
});

test("recovery never overwrites a file the user changed after the interrupted run", (t) => {
  for (let n = 0; n < 200; n += 1) {
    const root = seed(t);
    const result = runNode(child, [], root, { crashAfterWrites: n });
    assert.equal(result.status, CRASHED, "the interesting crash point comes before the run completes");
    if (read(root, "replace.txt") !== "new\n") continue;

    writeFileSync(join(root, "replace.txt"), "mine\n");
    const recovered = recoverNow(root);
    assert.deepEqual(recovered?.conflicts, ["replace.txt"]);
    assert.equal(read(root, "replace.txt"), "mine\n", "the user's edit survives");
    assert.ok(!existsSync(join(root, "fresh")), "the rest is still rolled back");
    assert.equal(read(root, "gone/remove.txt"), "bye\n");
    return;
  }
  assert.fail("never saw replace.txt written before a crash");
});

test("a second operation is refused while the lock is held, and is told who holds it", (t) => {
  const root = seed(t);
  withProject(root, "init", () => {
    assert.throws(
      () => withProject(root, "uninstall", () => {}),
      (error: unknown) => {
        assert.ok(error instanceof LockHeldError);
        assert.equal(error.holder?.pid, process.pid);
        assert.match(error.message, /"init"/);
        assert.match(error.message, new RegExp(`process ${process.pid}`));
        return true;
      },
    );
    assert.equal(lockFiles(root).length, 1, "the first holder still has the lock, and the refused one left nothing");
  });
  assert.ok(!existsSync(join(root, ".doggo-stack")));
});

test("a lock left by a dead process is detected and cleared", (t) => {
  const root = seed(t);
  plantLock(root, { pid: deadPid(), startedAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(
    withProject(root, "doctor", () => "ran"),
    "ran",
  );
  assert.ok(!existsSync(join(root, ".doggo-stack")));
});

test("the lock is released when the command fails", (t) => {
  const root = seed(t);
  assert.throws(() =>
    withProject(root, "init", () => {
      throw new Error("boom");
    }),
  );
  assert.equal(
    withProject(root, "init", () => "ok"),
    "ok",
  );
  assert.ok(!existsSync(join(root, ".doggo-stack")));
});

test("paths that could leave the project are refused before anything is written", (t) => {
  const root = seed(t);
  symlinkSync(join(root, "keep.txt"), join(root, "link.txt"));
  mkdirSync(join(root, "real"));
  symlinkSync(join(root, "real"), join(root, "linkdir"));
  const before = snapshot(root);
  for (const path of ["../outside.txt", "/tmp/abs.txt", "a/../b.txt", "", "a//b.txt", "link.txt", "linkdir/file.txt"]) {
    assert.throws(
      () => withProject(root, "t", () => applyTransaction(root, "t", { writes: [{ path, content: "x" }] })),
      UnsafePathError,
      `path "${path}"`,
    );
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// S-010 AC-6: a command that read a file, or saw none, writes only if that is still so. Otherwise nothing is written.
test("a write that expects no file, or the content it read, is refused when the path holds something else", (t) => {
  const root = seed(t);
  const before = snapshot(root);
  const attempt = (writes: FileChange[]) =>
    withProject(root, "t", () =>
      applyTransaction(root, "t", { writes: [{ path: "fresh.txt", content: "x" }, ...writes] }),
    );
  assert.throws(
    () => attempt([{ path: "keep.txt", content: "mine", expect: null }]),
    /keep\.txt already exists\. Nothing was written/,
  );
  assert.throws(
    () => attempt([{ path: "replace.txt", content: "new\n", expect: "seen earlier\n" }]),
    /replace\.txt changed while DOGGO Stack was working on it\. Nothing was written/,
  );
  assert.throws(() => attempt([{ path: "absent.txt", content: "x", expect: "seen earlier\n" }]), ChangedOnDiskError);
  assert.equal(firstDifference(before, snapshot(root)), null);
  // When the path still holds what was seen, the write goes ahead.
  attempt([
    { path: "replace.txt", content: "new\n", expect: "old\n" },
    { path: "brand-new.txt", content: "hello\n", expect: null },
  ]);
  assert.equal(read(root, "replace.txt"), "new\n");
  assert.equal(read(root, "brand-new.txt"), "hello\n");
});

test("a transaction needs the lock", (t) => {
  const root = seed(t);
  assert.throws(() => applyTransaction(root, "t", sampleTx), /inside withProject/);
});

test("a damaged journal stops the command and is left for a person to look at", (t) => {
  const root = seed(t);
  writeFiles(root, { [JOURNAL]: "{ not json" });
  assert.throws(() => withProject(root, "init", () => {}), JournalError);
  assert.equal(read(root, JOURNAL), "{ not json");
});

test("the lock of a live process is never taken away, and the message says how to clear a lock by hand", (t) => {
  const root = seed(t);
  const path = plantLock(root, { pid: process.pid, command: "uninstall" });
  assert.throws(
    () => withProject(root, "init", () => {}),
    (error: unknown) => {
      assert.ok(error instanceof LockHeldError);
      assert.match(error.message, /"uninstall"/);
      assert.ok(error.message.includes(path), "it names the file to delete if no command is running");
      return true;
    },
  );
  assert.deepEqual(lockFiles(root), [path.split("/").at(-1)]);
});

test("a lock written on another machine or container is treated as held, because its process cannot be checked", (t) => {
  const root = seed(t);
  plantLock(root, { pid: deadPid(), host: "another-machine" });
  assert.throws(() => withProject(root, "init", () => {}), LockHeldError);
});

// Starts several processes at the same moment. At most one may be inside at any time.
async function contend(root: string, count: number): Promise<number[]> {
  const startAt = Date.now() + 400;
  const runs = Array.from(
    { length: count },
    () =>
      new Promise<number>((done) => {
        const proc = spawn(
          process.execPath,
          ["--experimental-strip-types", "--no-warnings", lockChild, String(startAt)],
          {
            cwd: root,
            stdio: "ignore",
          },
        );
        proc.on("exit", (code) => done(code ?? -1));
      }),
  );
  return Promise.all(runs);
}

test("processes that start together never hold the lock at the same time, with or without a stale lock", async (t) => {
  for (let round = 0; round < 4; round += 1) {
    const root = seed(t);
    if (round % 2 === 1) plantLock(root, { pid: deadPid() });
    const codes = await contend(root, 8);
    assert.ok(!codes.includes(3), `round ${round}: two processes were inside at once (${codes})`);
    assert.ok(
      codes.every((code) => code === 0 || code === 4),
      `round ${round}: unexpected exit codes ${codes}`,
    );
    assert.ok(codes.includes(0), `round ${round}: nobody got the lock (${codes})`);
    assert.deepEqual(lockFiles(root), [], `round ${round}: no lock is left behind`);
  }
});

// A journal is planted by hand here, to test recovery against states a crash cannot easily produce.
const b64 = (text: string) => Buffer.from(text).toString("base64");
function plantJournal(root: string, steps: unknown[]): void {
  writeFiles(root, {
    [JOURNAL]: JSON.stringify({ schema: 1, id: "abcd1234", command: "init", startedAt: "x", steps }),
  });
}

test("recovery leaves alone a file whose permissions were changed after the crash", (t) => {
  const root = seed(t);
  writeFileSync(join(root, "replace.txt"), "new\n");
  chmodSync(join(root, "replace.txt"), 0o600);
  plantJournal(root, [
    {
      kind: "write",
      path: "replace.txt",
      before: { data: b64("old\n"), mode: 0o644 },
      after: { data: b64("new\n"), mode: 0o644 },
    },
  ]);
  const recovered = recoverNow(root);
  assert.deepEqual(recovered?.conflicts, ["replace.txt"]);
  assert.equal(read(root, "replace.txt"), "new\n");
  assert.equal(statSync(join(root, "replace.txt")).mode & 0o777, 0o600);
});

test("recovery undoes a change of permissions alone", (t) => {
  const root = seed(t);
  chmodSync(join(root, "keep.txt"), 0o755);
  plantJournal(root, [
    {
      kind: "write",
      path: "keep.txt",
      before: { data: b64("keep\n"), mode: 0o644 },
      after: { data: b64("keep\n"), mode: 0o755 },
    },
  ]);
  assert.deepEqual(recoverNow(root)?.conflicts, []);
  assert.equal(statSync(join(root, "keep.txt")).mode & 0o777, 0o644);
});

test("a journal that names a path outside the project, or inside .git, is refused before any step is taken", (t) => {
  const hook = { data: b64("#!/bin/sh\necho hi\n"), mode: 0o755 };
  const cases: [string, unknown[]][] = [
    ["a folder outside", [{ kind: "rmdir", path: "../doggo-stack-outside-folder" }]],
    ["a folder outside, made on undo", [{ kind: "mkdir", path: "/tmp/doggo-stack-abs-folder" }]],
    ["a git hook", [{ kind: "remove", path: ".git/hooks/pre-commit", before: hook }]],
    ["git config, another spelling", [{ kind: "remove", path: ".GIT/config", before: hook }]],
    ["a nested repository", [{ kind: "remove", path: "vendor/lib/.git/hooks/post-checkout", before: hook }]],
    ["git with a trailing dot", [{ kind: "remove", path: ".git./hooks/x", before: hook }]],
    ["an unknown kind of step", [{ kind: "chown", path: "keep.txt" }]],
    ["a mode that is not a mode", [{ kind: "remove", path: "x.txt", before: { data: b64("x"), mode: "rwx" } }]],
    ["content that is not base64", [{ kind: "remove", path: "x.txt", before: { data: "%%%", mode: 0o644 } }]],
    ["a step with no path", [{ kind: "rmdir" }]],
  ];
  for (const [label, steps] of cases) {
    const root = seed(t);
    mkdirSync(join(root, ".git/hooks"), { recursive: true });
    plantJournal(root, [
      {
        kind: "write",
        path: "keep.txt",
        before: { data: b64("keep\n"), mode: 0o644 },
        after: { data: b64("x\n"), mode: 0o644 },
      },
      ...steps,
    ]);
    writeFileSync(join(root, "keep.txt"), "x\n");
    const before = snapshot(root);
    assert.throws(() => recoverNow(root), JournalError, label);
    assert.equal(
      firstDifference(before, snapshot(root)),
      null,
      `${label}: nothing was touched, not even the valid step`,
    );
    assert.ok(!existsSync(join(root, "../doggo-stack-outside-folder")), label);
    assert.ok(!existsSync("/tmp/doggo-stack-abs-folder"), label);
  }
});

test("DOGGO Stack never writes inside .git, whatever the spelling", (t) => {
  for (const path of [".git/config", ".GIT/hooks/pre-commit", "sub/.Git/x", ".git ./x"]) {
    const root = seed(t);
    mkdirSync(join(root, ".git"));
    assert.throws(
      () => withProject(root, "t", () => applyTransaction(root, "t", { writes: [{ path, content: "x" }] })),
      UnsafePathError,
      path,
    );
  }
});
