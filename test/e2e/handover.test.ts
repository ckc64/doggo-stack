// S-048: a command run from another copy of DOGGO Stack, as npx starts one, is handed over to the runtime the project
// has pinned, so that everyone on the project gets the same behaviour.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { currentClaude } from "../helpers/agent.ts";
import { type RunOptions, type RunResult, runCli, runNode } from "../helpers/cli.ts";
import { fetched, folder, pinVersion, RAN } from "../helpers/copies.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { gate, setGates } from "../helpers/gates.ts";
import {
  installedRepo,
  MANIFEST,
  RUNTIME,
  RUNTIME_IN_SETTINGS,
  read,
  readManifestFile,
  SETTINGS,
} from "../helpers/install.ts";
import { writeManifest } from "../helpers/older.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { writeStory } from "../helpers/stories.ts";

const PINNED = "0.4.2";
const OTHER = "0.9.0";

interface Project {
  root: string;
  other: string;
  // Runs the other copy, as npx would, and the project's own runtime.
  viaOther: (args: string[], options?: RunOptions & { cwd?: string }) => RunResult;
  direct: (args: string[], options?: RunOptions & { cwd?: string }) => RunResult;
  // The versions that ran since the last look, in the order they ended.
  ran: () => string[];
}

function project(t: TestContext, options: { pinned?: string; other?: string } = {}): Project {
  const root = installedRepo("node-agent", t);
  pinVersion(root, options.pinned ?? PINNED);
  const other = fetched(t, options.other ?? OTHER);
  const log = join(folder(t), "ran.txt");
  const env = { ...currentClaude(), [RAN]: log };
  const run =
    (script: string) =>
    (args: string[], more: RunOptions & { cwd?: string } = {}) =>
      runNode(script, args, more.cwd ?? root, { ...more, env });
  return {
    root,
    other,
    viaOther: run(other),
    direct: run(join(root, RUNTIME)),
    ran: () => {
      const lines = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
      rmSync(log, { force: true });
      return lines;
    },
  };
}

// ---------------------------------------------------------------- AC-1: handed over

test("S-048 AC-1: a command from another copy gives the pinned runtime's own output and exit status", (t) => {
  const { root, viaOther, direct, ran } = project(t);
  writeStory(root, { id: "S-001", status: "Draft" });
  const commands = [
    ["next"],
    ["next", "--json"],
    ["status"],
    ["status", "--brief"],
    ["uninstall", "--dry-run"],
    ["story", "approve", "S-001"],
    ["story", "verify"],
    ["next", "--story", "nonsense"],
    ["no-such-command"],
    ["doctor"],
  ];
  const statuses = new Set<number>();
  for (const args of commands) {
    const expected = direct(args);
    ran();
    assert.deepEqual(viaOther(args), expected, args.join(" "));
    assert.ok(ran().includes(PINNED), `the pinned runtime ran for: ${args.join(" ")}`);
    statuses.add(expected.status);
  }
  assert.deepEqual([...statuses].sort(), [0, 1, 2], "each kind of exit status was seen");
  assert.match(viaOther(["doctor"]).stdout, new RegExp(`^DOGGO Stack ${PINNED.replaceAll(".", "\\.")} doctor`));
});

test("S-048 AC-1: arguments arrive as they were given, from any folder of the project", (t) => {
  const { root, viaOther, ran } = project(t);
  const cwd = join(root, "src/deep");
  mkdirSync(cwd, { recursive: true });
  const title = `It's "quoted", with  two spaces, $HOME, * and a \\ in it`;
  const result = viaOther(["story", "new", title], { cwd });
  assert.equal(result.status, 0, result.stderr);
  const path = /docs\/stories\/S-001-\S+\.md/.exec(result.stdout)?.[0] as string;
  assert.ok(path, result.stdout);
  assert.ok(read(root, path).includes(JSON.stringify(title)), read(root, path));
  assert.deepEqual(ran(), [PINNED, OTHER]);
});

test("S-048 AC-1: what is typed reaches the pinned runtime", (t) => {
  const { root, viaOther, ran } = project(t);
  const before = snapshot(root);
  assert.equal(viaOther(["uninstall"], { input: "n\n" }).status, 1);
  assert.equal(firstDifference(before, snapshot(root)), null);
  ran();
  const yes = viaOther(["uninstall"], { input: "y\n" });
  assert.equal(yes.status, 0, yes.stdout + yes.stderr);
  assert.match(yes.stdout, /DOGGO Stack was taken out of this project\./);
  assert.ok(ran().includes(PINNED));
  assert.ok(!existsSync(join(root, RUNTIME)));
});

test("S-048 AC-1: an older copy hands over to a newer runtime, also one whose records it cannot read", (t) => {
  const { root, viaOther, ran } = project(t, { pinned: OTHER, other: PINNED });
  assert.equal(viaOther(["next"]).status, 0);
  assert.ok(ran().includes(OTHER));
  // A command the older copy does not know may be one the newer runtime has.
  viaOther(["no-such-command"]);
  assert.ok(ran().includes(OTHER));
  writeManifest(root, { ...readManifestFile(root), schema: 99 });
  const result = viaOther(["next"]);
  assert.ok(ran().includes(OTHER));
  assert.match(result.stderr, new RegExp(`This one is version ${OTHER.replaceAll(".", "\\.")} `));
});

test("S-048 AC-1: stopping the command stops the pinned runtime, and its exit status is passed on", async (t) => {
  if (process.platform === "win32") return;
  const { root, other } = project(t);
  // A check that says it started, and then goes on for longer than the test would wait.
  writeFiles(root, {
    "checks/slow.cjs":
      'require("node:fs").writeFileSync("started.txt", String(process.pid));\nsetTimeout(() => {}, 60_000);\n',
  });
  setGates(root, [gate("slow", "node checks/slow.cjs")]);
  // Sent to the one process, as another program would, and to both at once, as a terminal does.
  for (const [signal, both] of [
    ["SIGINT", false],
    ["SIGTERM", false],
    ["SIGINT", true],
  ] as const) {
    rmSync(join(root, "started.txt"), { force: true });
    const log = join(folder(t), "ran.txt");
    const child = spawn(process.execPath, [other, "gate"], {
      cwd: root,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, [RAN]: log },
    });
    let stderr = "";
    child.stderr.on("data", (data) => {
      stderr += data;
    });
    const ended = new Promise<number | null>((done) => child.on("close", (code) => done(code)));
    // Its id, and not only the file: a file is there for a moment before what is written to it.
    const started = () => existsSync(join(root, "started.txt")) && Number(read(root, "started.txt"));
    let pid = started();
    for (let tries = 0; !pid; pid = started(), tries += 1) {
      assert.ok(tries < 400, `the check never started: ${stderr}`);
      await wait(25);
    }
    process.kill(both ? -(child.pid as number) : (child.pid as number), signal);
    assert.equal(await ended, 1, stderr);
    assert.match(stderr, /interrupted\. The checks were stopped, and nothing was recorded\./);
    assert.throws(() => process.kill(pid as number, 0), /ESRCH/, "the check it ran is stopped too");
    assert.equal(readFileSync(log, "utf8"), `${PINNED}\n${OTHER}\n`);
  }
});

test("S-048 AC-1: the pinned runtime has this process's own input and output, as a question at a terminal needs", (t) => {
  if (process.platform === "win32") return;
  const { root, other } = project(t);
  // Which file each one is, as the runtime sees it. A pipe in between would be another.
  const look =
    'import { fstatSync } from "node:fs";\nconsole.log([0, 1, 2].map((fd) => fstatSync(fd).ino).join(" "));\n';
  pinVersion(root, PINNED, look);
  const files = ["in.txt", "out.txt", "err.txt"].map((name) => join(folder(t), name));
  const open = files.map((path) => openSync(path, "w+"));
  spawnSync(process.execPath, [other, "next"], { cwd: root, stdio: [open[0], open[1], open[2]] });
  for (const fd of open) closeSync(fd);
  assert.equal(readFileSync(files[1] as string, "utf8"), `${files.map((path) => statSync(path).ino).join(" ")}\n`);
});

test("S-048 AC-1: when a signal ends the pinned runtime, the command ends by that signal too", (t) => {
  if (process.platform === "win32") return;
  const { root, other } = project(t);
  for (const signal of ["SIGTERM", "SIGINT", "SIGKILL"]) {
    pinVersion(root, PINNED, `process.kill(process.pid, "${signal}");\nsetTimeout(() => {}, 60_000);\n`);
    const ended = spawnSync(process.execPath, [other, "next"], { cwd: root });
    assert.deepEqual([ended.status, ended.signal], [null, signal]);
  }
});

// ---------------------------------------------------------------- AC-2: about the copy that was started

test("S-048 AC-2: init, update, the help and the version are the started copy's own", (t) => {
  const { root, viaOther, ran } = project(t);
  const before = snapshot(root);
  for (const args of [["--version"], ["-v"]]) assert.equal(viaOther(args).stdout, `${OTHER}\n`);
  for (const args of [[], ["--help"], ["-h"], ["help"]])
    assert.ok(viaOther(args).stdout.startsWith(`doggo-stack ${OTHER}\n`), args.join(" "));
  assert.match(viaOther(["init", "--yes"]).stderr, new RegExp(`has DOGGO Stack ${PINNED}, and this is ${OTHER}\\.`));
  assert.match(
    viaOther(["update", "--dry-run"]).stdout,
    new RegExp(`DOGGO Stack ${PINNED} is set up in .*\\. This is ${OTHER}\\.`),
  );
  assert.ok(ran().every((version) => version === OTHER));
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-048 AC-2: where DOGGO Stack is not set up, the started copy does the work", (t) => {
  const root = makeRepo("node-agent", t);
  const other = fetched(t, OTHER);
  assert.match(runNode(other, ["next"], root).stderr, /^doggo-stack next: DOGGO Stack is not set up in this project\./);
  assert.match(runNode(other, ["doctor"], root).stdout, new RegExp(`^DOGGO Stack ${OTHER} doctor`));
});

test("S-048 AC-2: outside a project the build answers an unknown command itself, a name every object has included", (t) => {
  for (const name of ["frobnicate", "constructor", "__proto__", "toString"]) {
    const { status, stderr } = runCli(folder(t), [name]);
    assert.equal(status, 2, name);
    assert.ok(stderr.startsWith(`doggo-stack: unknown command "${name}".`), stderr);
  }
});

test("S-048 AC-2: which project a command is for is git's to say, as it is for the command itself", (t) => {
  const { root, viaOther, ran } = project(t);
  mkdirSync(join(root, "inner/deeper"), { recursive: true });
  const inner = { cwd: join(root, "inner/deeper") };
  // In a subfolder, one with an empty .git folder that git passes over included, it is this project.
  viaOther(["next"], inner);
  assert.deepEqual(ran(), [PINNED, OTHER]);
  mkdirSync(join(root, "inner/.git"));
  viaOther(["next"], inner);
  assert.deepEqual(ran(), [PINNED, OTHER]);
  // A repository inside it is a project of its own, and DOGGO Stack is not set up there.
  execFileSync("git", ["init", "--quiet"], { cwd: join(root, "inner") });
  assert.match(viaOther(["next"], inner).stderr, /DOGGO Stack is not set up in this project/);
  assert.deepEqual(ran(), [OTHER]);
});

// ---------------------------------------------------------------- AC-3: once

test("S-048 AC-3: the pinned runtime never hands over, so a command runs once", (t) => {
  const { root, direct, viaOther, ran } = project(t);
  for (const args of [["next"], ["doctor"], ["uninstall", "--dry-run"]]) {
    direct(args);
    assert.deepEqual(ran(), [PINNED], args.join(" "));
    viaOther(args);
    assert.deepEqual(ran(), [PINNED, OTHER], "each ran once, and the one that handed over ended last");
  }
  // Not when it is reached by another path either.
  if (process.platform !== "win32") {
    const link = join(folder(t), "doggo-stack.mjs");
    symlinkSync(join(root, RUNTIME), link);
    const log = join(folder(t), "ran.txt");
    runNode(link, ["next"], root, { env: { [RAN]: log } });
    assert.equal(readFileSync(log, "utf8"), `${PINNED}\n`);
  }
  // A changed runtime runs itself, and what is wrong with it is doctor's to say.
  writeFiles(root, { [RUNTIME]: `${read(root, RUNTIME)}// changed\n` });
  assert.equal(direct(["next"]).stderr, "");
  assert.deepEqual(ran(), [PINNED]);
});

test("S-048 AC-3: the pinned runtime does not hand over inside another project either, where its hooks run too", (t) => {
  const { root, direct, ran } = project(t);
  // Another repository in a folder of this one, as a clone or a submodule is, with a runtime of its own on record.
  const nested = join(root, "vendor/nested");
  mkdirSync(join(root, "vendor"));
  renameSync(installedRepo("node-agent", t), nested);
  pinVersion(nested, OTHER);
  const { hooks } = JSON.parse(read(root, SETTINGS)) as { hooks: Record<string, unknown> };
  const entries = [...JSON.stringify(hooks).matchAll(/doggo-stack\.mjs\\" (hook [\w -]+)/g)].map(([, args = ""]) =>
    args.split(" "),
  );
  assert.equal(entries.length, RUNTIME_IN_SETTINGS - 1, "each hook entry of the install");
  for (const args of [...entries, ["next"], ["doctor"], ["status"]]) {
    direct(args, { cwd: nested, input: "{}" });
    assert.deepEqual(ran(), [PINNED], args.join(" "));
  }
  // The runtime of the project may be a link, and is then known by the path it was started by.
  if (process.platform === "win32") return;
  const elsewhere = join(folder(t), "elsewhere.mjs");
  renameSync(join(root, RUNTIME), elsewhere);
  symlinkSync(elsewhere, join(root, RUNTIME));
  direct(["next"], { cwd: nested });
  assert.deepEqual(ran(), [PINNED]);
});

test("S-048 AC-3: a hook is answered by the copy it was started in, and nothing is added to the answer", (t) => {
  const { root, viaOther, ran } = project(t);
  const ask = () => viaOther(["hook", "claude-code", "PreToolUse"], { input: "{}" });
  const answer = ask();
  assert.deepEqual(ran(), [OTHER]);
  writeFiles(root, { [RUNTIME]: `${read(root, RUNTIME)}// changed\n` });
  const { status, stdout, stderr } = ask();
  assert.deepEqual({ status, stdout, stderr }, { status: answer.status, stdout: answer.stdout, stderr: answer.stderr });
  assert.deepEqual(ran(), [OTHER]);
});

test("S-048 AC-3: a copy that is the pinned runtime byte for byte runs the command itself", (t) => {
  const { root, ran } = project(t);
  const twin = join(folder(t), "doggo-stack.mjs");
  copyFileSync(join(root, RUNTIME), twin);
  const log = join(folder(t), "ran.txt");
  assert.equal(runNode(twin, ["next"], root, { env: { [RAN]: log } }).status, 0);
  assert.equal(readFileSync(log, "utf8"), `${PINNED}\n`);
  assert.deepEqual(ran(), []);
});

// ---------------------------------------------------------------- AC-4: no runtime to hand over to

const broken: Record<string, (root: string) => void> = {
  "is missing": (root) => rmSync(join(root, RUNTIME)),
  "does not match its record in the manifest": (root) =>
    writeFiles(root, { [RUNTIME]: `${read(root, RUNTIME)}// changed\n` }),
};

for (const [what, breakIt] of Object.entries(broken)) {
  test(`S-048 AC-4: when the runtime ${what}, a copy of another version runs nothing and points to doctor`, (t) => {
    const { root, viaOther, ran } = project(t);
    breakIt(root);
    const before = snapshot(root);
    for (const args of [["next"], ["uninstall", "--yes"], ["story", "new", "x"], ["no-such-command"]]) {
      const result = viaOther(args);
      assert.equal(result.status, 1, args.join(" "));
      assert.equal(result.stdout, "");
      assert.ok(
        result.stderr.startsWith(`doggo-stack ${args[0]}: the project's runtime, ${RUNTIME}, ${what}`),
        result.stderr,
      );
      assert.ok(result.stderr.includes(`Run "npx doggo-stack@${PINNED} doctor"`), result.stderr);
      assert.deepEqual(ran(), [OTHER]);
    }
    assert.equal(firstDifference(before, snapshot(root)), null);
    // Doctor is what it points to, so that one runs here, and says what puts the runtime back.
    const doctor = viaOther(["doctor"]);
    assert.deepEqual(ran(), [OTHER]);
    assert.match(doctor.stdout, new RegExp(`npx doggo-stack@${PINNED} init`));
  });

  test(`S-048 AC-4: when the runtime ${what}, a copy older than the project says so too, doctor included`, (t) => {
    const { root, viaOther, ran } = project(t, { other: "0.1.0" });
    breakIt(root);
    const before = snapshot(root);
    for (const args of [["next"], ["doctor"]]) {
      const result = viaOther(args);
      assert.equal(result.status, 1, args.join(" "));
      assert.ok(result.stderr.includes(`the project's runtime, ${RUNTIME}, ${what}`), result.stderr);
      assert.ok(result.stderr.includes(`Run "npx doggo-stack@${PINNED} doctor"`), result.stderr);
      assert.deepEqual(ran(), ["0.1.0"]);
    }
    assert.equal(firstDifference(before, snapshot(root)), null);
  });

  test(`S-048 AC-4: when the runtime ${what}, a copy of the project's own version does the work, and says so`, (t) => {
    const { root, viaOther, direct, ran } = project(t, { other: PINNED });
    const expected = direct(["next", "--json"]);
    breakIt(root);
    ran();
    const result = viaOther(["next", "--json"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).action, JSON.parse(expected.stdout).action);
    assert.deepEqual(ran(), [PINNED]);
    assert.ok(result.stderr.startsWith(`Note: the project's runtime, ${RUNTIME}, ${what}`), result.stderr);
    assert.ok(result.stderr.includes(`Run "npx doggo-stack@${PINNED} doctor"`), result.stderr);
    // What the command says itself comes first, and the note last.
    const refused = viaOther(["next", "--no-such-option"]);
    assert.match(refused.stderr, /^doggo-stack next: .*\nNote: the project's runtime, .*\n$/);
    // Doctor says it in its own words.
    assert.equal(viaOther(["doctor"]).stderr, "");
    // With DOGGO Stack taken out, there is no runtime to put right.
    assert.doesNotMatch(viaOther(["uninstall", "--yes"]).stderr, /Note:/);
    assert.equal(existsSync(join(root, MANIFEST)), false);
  });
}

test("S-048 AC-4: a runtime that is a link, that cannot be read, or that is not on record, is not run", (t) => {
  if (process.platform !== "win32") {
    const closed = project(t);
    chmodSync(join(closed.root, RUNTIME), 0o000);
    // Root can read any file.
    if (process.getuid?.() !== 0) {
      const { status, stderr } = closed.viaOther(["next"]);
      assert.equal(status, 1);
      assert.match(stderr, /^doggo-stack next: the project's runtime, \S+, cannot be read, so .* doctor" for what/);
      assert.deepEqual(closed.ran(), [OTHER]);
    }
    const { root, viaOther, ran } = project(t);
    const elsewhere = join(folder(t), "runtime.mjs");
    copyFileSync(join(root, RUNTIME), elsewhere);
    rmSync(join(root, RUNTIME));
    symlinkSync(elsewhere, join(root, RUNTIME));
    assert.equal(viaOther(["next"]).status, 1);
    assert.deepEqual(ran(), [OTHER]);
  }
  const { root, viaOther, ran } = project(t);
  const manifest = readManifestFile(root);
  manifest.entries = manifest.entries.filter((entry) => entry.path !== RUNTIME);
  writeManifest(root, manifest);
  const result = viaOther(["next"]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match its record in the manifest/);
  assert.deepEqual(ran(), [OTHER]);
});

test("S-048 AC-4: with a manifest that is missing or cannot be read there is no record to go by, and the copy says that", (t) => {
  const { root, viaOther, ran } = project(t);
  writeFiles(root, { [MANIFEST]: "{ not json" });
  const unreadable = viaOther(["next"]);
  assert.equal(unreadable.status, 1);
  assert.match(unreadable.stderr, /manifest\.json cannot be understood .* doctor --repair/);
  rmSync(join(root, MANIFEST));
  assert.match(viaOther(["next"]).stderr, /DOGGO Stack is not set up in this project/);
  assert.ok(ran().every((version) => version === OTHER));
});
