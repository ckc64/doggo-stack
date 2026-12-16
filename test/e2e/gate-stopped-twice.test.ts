// S-062: a gate that is stopped says so, however many stop signals reach it and whenever they come. A second Ctrl-C,
// or the one that a copy handing the command over passes on, must not end it before it has said that it was
// interrupted and recorded nothing (F-71).
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { bundle } from "../helpers/cli.ts";
import { fetched, pinVersion } from "../helpers/copies.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { gate, gateRepo, nodeTest, ran, setGates, startStory, step } from "../helpers/gates.ts";
import { installedRepo, RUNTIME } from "../helpers/install.ts";

const POSIX = process.platform !== "win32";
const TERMINAL = fileURLToPath(new URL("../helpers/terminal.ts", import.meta.url));
const MAIN = fileURLToPath(new URL("../../src/cli/main.ts", import.meta.url));
const INTERRUPTED = /interrupted\. The checks were stopped, and nothing was recorded\./;
// How long the signals go on for at most. Stopping takes a fraction of that.
const FLOOD_MS = 3_000;

// A check that says it started, with its process id, and then goes on for longer than a test would wait.
const SLOW = {
  "checks/slow.cjs":
    'require("node:fs").writeFileSync("started.txt", String(process.pid));\nsetTimeout(() => {}, 60_000);\n',
};
const slow = (extra = {}) => gate("slow", "node checks/slow.cjs", extra);
// A check after it, which notes in ran.txt that it ran.
const after = gate("after", step("after"));

// What the gate has recorded: every file it keeps as evidence, with its content.
function records(root: string): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else found.set(path, readFileSync(path, "utf8"));
    }
  };
  walk(join(root, ".doggo-stack/local/evidence"));
  return found;
}

interface Stopped {
  code: number | null;
  signal: NodeJS.Signals | null;
  stderr: string;
  check: number;
}

// Starts the command, waits for its check to start, sends one stop signal, and then another at each turn of this
// process's event loop, by turns SIGINT and SIGTERM, until it has ended. So a second signal lands at every moment
// after the first: while the check is being stopped, once it has ended, and while the gate says what happened. The
// first lands as soon as the check has started, which is also the moment after DOGGO Stack started it.
async function stopTwice(t: TestContext, root: string, start: () => ChildProcess, group: boolean): Promise<Stopped> {
  rmSync(join(root, "started.txt"), { force: true });
  const child = start();
  t.after(() => child.kill("SIGKILL"));
  let stderr = "";
  child.stderr?.on("data", (data) => {
    stderr += data;
  });
  const ended = new Promise<[number | null, NodeJS.Signals | null]>((done) =>
    child.on("close", (code, signal) => done([code, signal])),
  );
  let closed = false;
  void ended.then(() => {
    closed = true;
  });
  // Its id, and not only the file: a file is there for a moment before what is written to it.
  const started = () =>
    existsSync(join(root, "started.txt")) && Number(readFileSync(join(root, "started.txt"), "utf8"));
  let check = started();
  for (let tries = 0; !check; check = started(), tries += 1) {
    assert.ok(tries < 400 && !closed, `the check never started: ${stderr}`);
    await wait(25);
  }
  const target = group ? -(child.pid as number) : (child.pid as number);
  const send = (signal: NodeJS.Signals) => {
    try {
      process.kill(target, signal);
    } catch {
      // It has ended.
    }
  };
  send("SIGINT");
  // For as long as it takes to stop, up to a limit: a stream of signals with no end would leave it no turn of its own
  // in which to end.
  const until = performance.now() + FLOOD_MS;
  let turn = 0;
  while (!closed && performance.now() < until) {
    await new Promise(setImmediate);
    send(turn % 2 === 0 ? "SIGINT" : "SIGTERM");
    turn += 1;
  }
  const [code, signal] = await ended;
  return { code, signal, stderr, check: check as number };
}

function assertStopped(stopped: Stopped, before: Map<string, string>, root: string): void {
  assert.equal(stopped.signal, null, `it ended by ${stopped.signal}, before it could say so: ${stopped.stderr}`);
  assert.equal(stopped.code, 1, stopped.stderr);
  assert.match(stopped.stderr, INTERRUPTED);
  assert.throws(() => process.kill(stopped.check, 0), /ESRCH/, "the check it ran is stopped too");
  assert.deepEqual(records(root), before, "nothing was recorded");
}

// The runtime of this build, run as a person or a script would.
const runtime = (root: string, args: string[]) => () =>
  spawn(process.execPath, [bundle, ...args], { cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"] });

// ---------------------------------------------------------------- AC-1: the gate

test("S-062 AC-1: a gate stopped again while it stops its checks says that it was interrupted, and records nothing", async (t) => {
  if (!POSIX) return;
  const root = gateRepo(t, [slow(), after]);
  writeFiles(root, SLOW);
  for (const group of [false, true]) {
    const before = records(root);
    assertStopped(await stopTwice(t, root, runtime(root, ["gate"]), group), before, root);
  }
  assert.deepEqual(ran(root), [], "no check runs after the one that was stopped");
});

// ---------------------------------------------------------------- AC-2: each form of the gate

test("S-062 AC-2: the gate of a started story, stopped again while its tests are being stopped, says so", async (t) => {
  if (!POSIX) return;
  const root = gateRepo(t, [slow({ files: "node checks/slow.cjs {files}" })]);
  writeFiles(root, SLOW);
  startStory(root, { tests: ["test/story.test.js"], files: { "test/story.test.js": nodeTest(true) } });
  const before = records(root);
  assertStopped(await stopTwice(t, root, runtime(root, ["gate"]), true), before, root);
});

test("S-062 AC-2: a red run stopped twice says so, and records no red", async (t) => {
  if (!POSIX) return;
  const root = gateRepo(t, [slow({ files: "node checks/slow.cjs {files}" })]);
  writeFiles(root, SLOW);
  startStory(root, { type: "fix", tests: ["test/story.test.js"], files: { "test/story.test.js": nodeTest(false) } });
  const before = records(root);
  assertStopped(await stopTwice(t, root, runtime(root, ["gate", "--red"]), true), before, root);
});

test("S-062 AC-2: a baseline stopped twice at a terminal says so, and records no baseline", async (t) => {
  if (!POSIX) return;
  const root = gateRepo(t, [slow(), after]);
  writeFiles(root, SLOW);
  // A person's terminal, which a child process with piped input never is, in a process of its own to be stopped. It
  // ends as the CLI's own entry point does.
  const script = [
    `import { atTerminal } from ${JSON.stringify(TERMINAL)};`,
    `import { end } from ${JSON.stringify(MAIN)};`,
    'const run = await atTerminal(process.cwd(), ["gate", "baseline"], ["y"]);',
    "process.stderr.write(run.stderr);",
    "end(run.status);",
  ].join("\n");
  const start = () =>
    spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", "--input-type=module", "-e", script], {
      cwd: root,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  const before = records(root);
  assertStopped(await stopTwice(t, root, start, true), before, root);
  assert.deepEqual(ran(root), [], "no check runs after the one that was stopped");
});

test("S-062 AC-2: a gate started from another copy, which hands it over to the pinned runtime, says so", async (t) => {
  if (!POSIX) return;
  const root = installedRepo("node-agent", t);
  pinVersion(root, "0.4.2");
  const other = fetched(t, "0.9.0");
  setGates(root, [slow()]);
  writeFiles(root, SLOW);
  const start = () =>
    spawn(process.execPath, [other, "gate"], { cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  // To the copy alone, as another program would, and to both at once, as a terminal does.
  for (const group of [false, true]) {
    const before = records(root);
    const stopped = await stopTwice(t, root, start, group);
    assertStopped(stopped, before, root);
    assert.ok(existsSync(join(root, RUNTIME)));
  }
});
