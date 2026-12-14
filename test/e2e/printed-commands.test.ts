// S-047: every command DOGGO Stack prints works as it is written. With the project set up it runs the pinned runtime,
// and before that it runs the package.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { BRIEF_TOKENS } from "../../src/cli/commands/status.ts";
import { USAGE } from "../../src/cli/main.ts";
import { type CheckSummary, estimateTokens, GATE_SUMMARY_TOKENS, renderSummary } from "../../src/core/gates.ts";
import { armsLoop, type GuardContext, judge, type RunContext, type ToolCall } from "../../src/core/guard.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import type { Action } from "../../src/core/router.ts";
import { holdReason, STOP_REASON_TOKENS } from "../../src/core/stop.ts";
import { currentClaude, fakeClaude } from "../helpers/agent.ts";
import { type RunResult, runCli, runNode } from "../helpers/cli.ts";
import { startedProject } from "../helpers/closing.ts";
import { git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { setGates } from "../helpers/gates.ts";
import { installedRepo, MANIFEST, RUNTIME, read, SETTINGS, SKILL, SKILLS } from "../helpers/install.ts";
import { arm, loopProject, nextJson, ok, probe, says } from "../helpers/loop.ts";
import { handWritten, NPX, PINNED, printedCommands, sources } from "../helpers/printed.ts";
import { writeStory } from "../helpers/stories.ts";
import { atTerminal } from "../helpers/terminal.ts";

type T = Parameters<typeof installedRepo>[1];

// Every text in what was printed. JSON, as `next --json` and the hooks print it, is read first, as its reader would.
const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
const said = ({ stdout, stderr }: { stdout: string; stderr: string }) => {
  const text = stdout.startsWith("{") ? strings(JSON.parse(stdout)).join("\n") : stdout;
  return `${text}\n${stderr}`;
};
const forms = (text: string) => [...new Set(printedCommands(text).map((item) => item.form))];
const listed = (text: string) => printedCommands(text).map((item) => `${item.form}: ${item.command}`);

// The project's own pinned runtime, as a person runs it from the project's root.
const pinned = (root: string, ...args: string[]): RunResult =>
  runNode(join(root, RUNTIME), args, root, { env: currentClaude() });
const hook = (root: string, event: string, input: object): RunResult =>
  runNode(join(root, RUNTIME), ["hook", "claude-code", event], root, {
    input: JSON.stringify({ hook_event_name: event, cwd: root, session_id: "s-1", ...input }),
  });
const bash = (command: string) => ({ tool_name: "Bash", tool_input: { command } });

test("the reader tells the forms apart, takes a whole command, and leaves out the name in front of an error", () => {
  assert.deepEqual(listed(`Run "${PINNED} gate approve" in a terminal. Run: ${PINNED} story new "<title>"`), [
    `pinned: ${PINNED} gate approve`,
    `pinned: ${PINNED} story new "<title>"`,
  ]);
  assert.deepEqual(listed(`Run "${NPX} init" first, or \`${NPX}@1.2.3 init\`.`), [
    `npx: ${NPX} init`,
    `npx: ${NPX}@1.2.3 init`,
  ]);
  assert.deepEqual(listed(`doggo-stack story done: no. Run "${PINNED} gate".`), [`pinned: ${PINNED} gate`]);
  assert.deepEqual(listed('It failed. Run "doggo-stack gate".\nUsage: doggo-stack <command>'), [
    "bare: doggo-stack gate",
    "bare: doggo-stack <command>",
  ]);
  assert.deepEqual(listed("Another doggo-stack command is running. See .doggo-stack/config.json."), []);
});

// A story whose title, and whose command to verify it, are about as long as they come.
const LONG = {
  title: "Sign in with an email address, and say what is wrong when it does not work ".repeat(4).trim(),
  fields: ["tests: [test/a.test.js]"],
  criteria: Array.from({ length: 12 }, (_, index): [string, string, string] => [`AC-${index + 1}`, "It works", "test"]),
};

// A story as long as they come whose next step is its review, with a loop armed on it.
async function atReview(t: T, mode: string): Promise<string> {
  const root = await loopProject(t, {
    stories: [{ ...LONG, criteria: [["AC-1", "It works", "test"]] }, { id: "S-002" }],
  });
  writeFiles(root, { "test/a.test.js": "" });
  writeStory(root, { id: "S-003" });
  ok(arm(root, "S-001", "--mode", mode));
  ok(pinned(root, "gate"));
  ok(pinned(root, "story", "verify", "S-001", "AC-1:test/a.test.js"));
  assert.equal(nextJson(root).action, "review");
  return root;
}

// What the pinned runtime says across a story's life: its output, its errors, its hooks and `next --json`.
async function everythingSaid(t: T): Promise<{ root: string; texts: [string, string][] }> {
  const texts: [string, string][] = [];
  const add = (what: string, result: { stdout: string; stderr: string }) => texts.push([what, said(result)]);

  // Set up, with no gates approved and no story.
  const fresh = installedRepo("node-agent", t);
  const run = (root: string, ...args: string[]) => add(args.join(" "), pinned(root, ...args));
  for (const args of [
    ["--help"],
    ["bogus"],
    ["next"],
    ["next", "--json"],
    ["status"],
    ["status", "--brief"],
    ["init"],
    ["gate", "approve"],
    ["gate", "baseline"],
    ["gate", "--red"],
    ["gate"],
    ["handoff"],
    ["loop"],
    ["story"],
    ["story", "new"],
    ["story", "new", "Sign in with email"],
    ["story", "approve"],
    ["story", "approve", "S-001"],
    ["story", "start", "S-001"],
    ["doctor"],
    ["doctor", "--unattended"],
    ["uninstall", "--dry-run"],
    ["uninstall"],
  ])
    run(fresh, ...args);
  add("story approve, at a terminal", await atTerminal(fresh, ["story", "approve", "S-001"], ["n"]));

  // An install with parts gone or changed, and one whose manifest does not read.
  writeFiles(fresh, { [SKILL]: "mine\n", [SETTINGS]: "{}\n" });
  rmSync(join(fresh, SKILLS.find((path) => path !== SKILL) as string));
  run(fresh, "doctor");
  run(fresh, "init", "--dry-run");
  writeFiles(fresh, { [MANIFEST]: "{ not json" });
  for (const args of [["doctor"], ["next"], ["gate"], ["init"]]) run(fresh, ...args);

  // A story on its way to Done.
  const root = await startedProject(t);
  for (const args of [
    ["status"],
    ["status", "--brief"],
    ["next"],
    ["next", "--json"],
    ["story", "start", "S-001"],
    ["story", "verify"],
    ["story", "review"],
    ["story", "block"],
    ["story", "verify", "S-001"],
    ["story", "verify", "S-001", "AC-2=test/sign-in.test.js"],
    ["story", "done", "S-001"],
    ["story", "signoff", "S-001"],
    ["story", "review", "S-001"],
    ["story", "block", "S-001"],
    ["story", "block", "S-001", "--reason", "The key is missing.", "--do", "Add it."],
    ["story", "unblock", "S-001"],
    ["next"],
    ["status", "--json"],
    ["story", "done", "S-001"],
  ])
    run(root, ...args);

  add(
    "story signoff of a test criterion",
    await atTerminal(root, ["story", "signoff", "S-001", "--note", "AC-1=seen"], ["n"]),
  );

  // The hooks, with no loop armed and with one.
  const hooks = (where: string, project: string) => {
    for (const source of ["startup", "compact"]) add(`${where}: ${source}`, hook(project, "SessionStart", { source }));
    for (const call of [
      bash(`${PINNED} story approve S-001`),
      bash(`${PINNED} uninstall --yes`),
      bash("npm install left-pad"),
      { tool_name: "Write", tool_input: { file_path: join(project, MANIFEST), content: "{}" } },
      { tool_name: "Write", tool_input: { file_path: join(project, ".doggo-stack/approvals.json"), content: "{}" } },
      { tool_name: "Write", tool_input: { file_path: join(project, ".doggo-stack/local/HANDOFF.md"), content: "x" } },
      {
        tool_name: "Edit",
        tool_input: {
          file_path: join(project, "docs/stories/S-001-the-story.md"),
          old_string: "status: Approved",
          new_string: "status: Done",
        },
      },
    ])
      add(`${where}: before ${JSON.stringify(call).slice(0, 60)}`, hook(project, "PreToolUse", call));
    add(`${where}: stop`, hook(project, "Stop", { last_assistant_message: "The code is written." }));
  };
  hooks("no loop", root);
  for (const mode of ["hitl", "unattended"]) {
    const armed = await loopProject(t);
    run(armed, "next");
    add(`arm ${mode}`, ok(arm(armed, "S-001", "--mode", mode)));
    for (const args of [
      ["story", "start", "S-001", "--loop"],
      ["uninstall", "--yes"],
      ["status"],
      ["next"],
      ["doctor", "--unattended"],
      ["story", "done", "S-001"],
    ])
      run(armed, ...args);
    hooks(`${mode} loop`, armed);
  }
  // At the review step the action has no command of its own, and what to do names one.
  for (const mode of ["hitl", "unattended"]) {
    const reviewed = await atReview(t, mode);
    for (const args of [["next"], ["next", "--json"], ["status"], ["status", "--brief"]]) run(reviewed, ...args);
    hooks(`${mode} loop at the review`, reviewed);
  }
  return { root, texts };
}

test("S-047 AC-1: every command the pinned runtime gives runs as it is printed, from the project's root", async (t) => {
  const { root, texts } = await everythingSaid(t);
  const commands = new Set<string>();
  for (const [what, text] of texts)
    for (const item of printedCommands(text)) {
      assert.equal(item.form, "pinned", `${what} gives: ${item.command}`);
      commands.add(item.command);
    }
  // Each kind of command was seen, so that the check above is not an empty one.
  for (const start of [
    "<command>",
    "--help",
    "init",
    "uninstall",
    "doctor",
    "gate",
    "gate approve",
    "gate --red",
    "story new",
    "story approve S-001",
    "story start S-001",
    "story verify S-001",
    "story review S-001",
    "story signoff S-001",
    "story unblock S-001",
    "story block S-001",
    "next",
    "status",
    "handoff --step",
    "loop pause",
  ])
    assert.ok(
      [...commands].some((command) => command.startsWith(`${PINNED} ${start}`)),
      `no text gives "${start}"`,
    );

  // Run as printed, by a shell, in a copy of the project. A placeholder is filled in first, as its reader would.
  const copy = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-printed-")));
  t?.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(root, copy, { recursive: true });
  for (const command of commands) {
    const filled = command
      .replace("<command> [options]", "status")
      .replace(/<id>/g, "S-001")
      .replace(/<[^>]*>/g, "x");
    const result = spawnSync(filled, { shell: true, cwd: copy, encoding: "utf8", input: "", env: process.env });
    const text = `${filled}\n${result.stdout}${result.stderr}`;
    assert.ok(result.status !== null && result.status < 126, `not found: ${text}`);
    assert.doesNotMatch(result.stderr, /Cannot find module|unknown (command|subcommand|option|argument)/, text);
    if (filled === command) assert.notEqual(result.status, 2, `called wrongly: ${text}`);
  }
});

test("S-047 AC-1: the command field of next --json is the pinned form, whole", async (t) => {
  const root = await loopProject(t);
  assert.equal(nextJson(root).command, `${PINNED} story start S-001`);
  ok(arm(root));
  assert.equal(nextJson(root).command, `${PINNED} gate`);
});

test("S-047 AC-1: a run whose runtime changes under it is told how to end in the form the agent may run", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  // As a formatter would, in the middle of a run.
  writeFiles(root, { [RUNTIME]: `${read(root, RUNTIME)}// changed\n` });
  const { action, command, reason } = JSON.parse(pinned(root, "next", "--json").stdout) as Action;
  assert.equal(action, "stop");
  assert.equal(command, `${PINNED} loop pause`);
  assert.match(reason, /does not match its recorded hash/);
  assert.match(pinned(root, "next").stdout, new RegExp(`Run: .*${PINNED.replaceAll(".", "\\.")} loop pause`));
  ok(pinned(root, "loop", "pause"));
});

test("S-047 AC-1: a command that maps a story's tests names every test criterion, since it takes no fewer", async (t) => {
  const root = await startedProject(t, {
    criteria: [
      ["AC-1", "Signing in works", "test"],
      ["AC-2", "The page reads well", "manual"],
      ["AC-3", "Signing out works", "test"],
    ],
  });
  const whole = `pinned: ${PINNED} story verify S-001 AC-1:<test file> AC-3:<test file>`;
  const signing = await atTerminal(root, ["story", "signoff", "S-001", "--note", "AC-1=seen"], ["n"]);
  assert.deepEqual(listed(said(signing)), [whole]);
  assert.ok(listed(said(pinned(root, "story", "done", "S-001"))).includes(whole));
});

test("S-047 AC-2: where DOGGO Stack is not set up, a command it gives runs the package", async (t) => {
  const root = makeRepo("node-agent", t);
  const texts: [string, string][] = [];
  for (const args of [
    ["--help"],
    ["bogus"],
    ["doctor"],
    ["doctor", "--unattended"],
    ["next"],
    ["status"],
    ["gate"],
    ["gate", "approve"],
    ["story", "new", "Sign in"],
    ...["approve", "start", "block", "unblock", "verify", "review", "signoff", "done"].flatMap((sub) => [
      ["story", sub],
      ["story", sub, "S-001"],
    ]),
    ["story", "new"],
    ["story", "block", "S-001", "--reason", "x", "--do", "y"],
    ["gate", "--red"],
    ["gate", "baseline"],
    ["loop", "pause"],
    ["handoff"],
    ["handoff", "--step", "x", "--first", "y"],
    ["uninstall"],
    ["init", "--dry-run"],
    ["init"],
  ])
    texts.push([args.join(" "), said(runCli(root, args, { env: currentClaude() }))]);
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-no-git-")));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  for (const args of [["init"], ["next"]]) texts.push([`${args} with no repository`, said(runCli(outside, args))]);
  const blocked = makeRepo("node-agent", t);
  writeFiles(blocked, { ".doggo-stack/config.json/keep": "mine\n" });
  texts.push(["init with a file in the way", said(runCli(blocked, ["init", "--yes"]))]);
  for (const [what, text] of texts)
    for (const item of printedCommands(text)) assert.equal(item.form, "npx", `${what} gives: ${item.command}`);
  const all = texts.map(([, text]) => text).join("\n");
  for (const command of [`"${NPX} init"`, `"${NPX} gate approve"`, `Usage: ${NPX} <command>`, `"${NPX} --help"`])
    assert.ok(all.includes(command), `${command} is not given`);

  // Once init has written the runtime, what it says next runs that.
  const [plan = "", after = ""] = runCli(root, ["init", "--yes"]).stdout.split(/^Done\. /m);
  assert.deepEqual(forms(plan), ["npx"]);
  assert.deepEqual(forms(after), ["pinned"]);
  assert.ok(after.includes(`"${PINNED} uninstall"`), after);
});

test("S-047 AC-2: with the pinned runtime gone, what puts it back is the package, at the version on record", (t) => {
  const root = installedRepo("node-agent", t);
  rmSync(join(root, RUNTIME));
  rmSync(join(root, SKILL));
  const report = said(runCli(root, ["doctor"]));
  const { runtime } = JSON.parse(read(root, MANIFEST)) as { runtime: string };
  assert.deepEqual([...new Set(listed(report))], [`npx: ${NPX}@${runtime} init`]);
});

test("S-047 AC-2: after an interrupted install is put back, init names the package, since the runtime is gone", (t) => {
  for (let writes = 4; ; writes += 8) {
    const root = makeRepo("node-agent", t);
    if (runCli(root, ["init", "--yes"], { crashAfterWrites: writes }).status === 0) break;
    const runtime = existsSync(join(root, RUNTIME));
    const again = said(runCli(root, ["init"]));
    assert.ok(!existsSync(join(root, RUNTIME)), "what the interrupted run wrote is taken out");
    const found = listed(again);
    assert.ok(found.length > 0, again);
    for (const item of found) assert.match(item, /^npx: /, `after ${writes} writes, runtime there: ${runtime}`);
  }
});

test("S-047 AC-2: doctor gives the package for a runtime that is gone or was changed, whatever else it finds", (t) => {
  const root = installedRepo("node-agent", t);
  const { runtime } = JSON.parse(read(root, MANIFEST)) as { runtime: string };
  // A changed runtime is deleted first, so what puts it back cannot be that runtime.
  writeFiles(root, { [RUNTIME]: `${read(root, RUNTIME)}// changed\n` });
  assert.deepEqual(listed(said(pinned(root, "doctor"))), [`npx: ${NPX}@${runtime} init`]);
  // Nor can it put back anything else. What does not put the install back names it still, as the rest of the project does.
  const set = read(root, SETTINGS);
  writeFiles(root, { [SETTINGS]: "{}\n" });
  for (const run of [pinned(root, "doctor"), runCli(root, ["doctor", "--unattended"], { env: currentClaude() })]) {
    const found = listed(said(run));
    assert.ok(found.length > 1, said(run));
    for (const item of found)
      assert.ok(item.startsWith(/ init$/.test(item) ? `npx: ${NPX}@${runtime} ` : `pinned: ${PINNED} `), item);
    assert.ok(found.filter((item) => / init$/.test(item)).length > 1, said(run));
  }
  writeFiles(root, { [SETTINGS]: set });
  rmSync(join(root, RUNTIME));
  writeFiles(root, { [SETTINGS]: "{}\n" });
  for (const manifest of [read(root, MANIFEST), "{ not json"]) {
    writeFiles(root, { [MANIFEST]: manifest });
    const report = said(runCli(root, ["doctor", "--unattended"], { env: currentClaude() }));
    assert.ok(printedCommands(report).length > 0);
    assert.deepEqual(forms(report), ["npx"], report);
  }
});

test("S-047 AC-2: with the runtime gone every command gives the package, with a story at work and a loop armed too", async (t) => {
  const root = await loopProject(t, { stories: [{}, { id: "S-002" }] });
  writeStory(root, { id: "S-003" });
  ok(arm(root));
  const { runtime } = JSON.parse(read(root, MANIFEST)) as { runtime: string };
  rmSync(join(root, RUNTIME));
  const commands = [
    ["--help"],
    ["next"],
    ["next", "--json"],
    ["status"],
    ["status", "--brief"],
    ["story", "start", "S-002", "--loop"],
    ["story", "approve", "S-003"],
    ["story", "done", "S-001"],
    ["gate", "approve"],
    ["init"],
    ["uninstall"],
    ["doctor"],
    ["doctor", "--unattended"],
  ];
  for (const [manifest, form] of [
    [read(root, MANIFEST), `${NPX}@${runtime} `],
    ["{ not json", `${NPX} `],
  ] as const) {
    writeFiles(root, { [MANIFEST]: manifest });
    for (const args of commands)
      for (const item of printedCommands(said(runCli(root, args, { env: currentClaude() }))))
        assert.ok(item.command.startsWith(form), `${args.join(" ")} gives: ${item.command}`);
  }
});

test("S-047 AC-2: a project inside another is not taken for it", (t) => {
  const outer = installedRepo("node-agent", t);
  const inner = join(outer, "packages/inner");
  writeFiles(outer, { "packages/inner/README.md": "# Inner\n" });
  git(inner, "init", "-q");
  for (const args of [["doctor"], ["next"], ["story", "new"], ["--help"]])
    assert.deepEqual(forms(said(runCli(inner, args))), ["npx"], args.join(" "));
  // A folder of the project itself is part of it.
  assert.deepEqual(forms(said(runCli(join(outer, "src"), ["next"]))), ["pinned"]);
});

test("S-047 AC-2: doctor gives the package beside an agent too old for what DOGGO Stack uses", (t) => {
  const report = said(runCli(makeRepo("node-agent", t), ["doctor"], { env: fakeClaude(t, "1.0.0 (Claude Code)") }));
  assert.match(report, /warning {2}the session start hook needs/);
  assert.deepEqual(forms(report), ["npx"]);
});

test("S-047 AC-3: the check of the source catches a command written out by hand, in any form", () => {
  assert.deepEqual(handWritten("io.out('Run \"doggo-stack gate approve\".');"), [
    "1: io.out('Run \"doggo-stack gate approve\".');",
  ]);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: these are lines of source, not templates
  for (const line of ["`doggo-stack ${command}`", "`npx doggo-stack@${version} init`", `"${PINNED} next"`])
    assert.equal(handWritten(`const x = ${line};`).length, 1, line);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: this is a line of source, not a template
  for (const line of ["`Run node ${RUNTIME_PATH} init`", '"Run npx doggo-stack " + "init"', "'doggo-stack ' +"])
    assert.equal(handWritten(`io.out(${line});`).length, 1, line);
  assert.equal(handWritten(`io.out('Run "node ./.doggo-stack/bin/doggo-stack.mjs gate".');`).length, 1);
  // Every command there is, so that a new one is looked for too.
  const names = [...USAGE.matchAll(/^ {2}([a-z]+) {2,}/gm)].map((match) => match[1] as string);
  assert.ok(names.length >= 9, names.join(", "));
  for (const name of [...names, "hook"]) {
    assert.deepEqual(forms(`Run "doggo-stack ${name}".`), ["bare"], name);
    assert.equal(handWritten(`io.out('Run "doggo-stack ${name}".');`).length, 1, name);
  }
  // The name in front of an error is not a command, so giving it as one is caught too.
  // biome-ignore lint/suspicious/noTemplateCurlyInString: these are lines of source, not templates
  for (const line of ['`Run "${named("gate")}".`', "`Run \\`${named(label)}\\`.`", "`Run: ${named(label)}`"])
    assert.equal(handWritten(`io.out(${line});`).length, 1, line);
  // So is one kept under a name first, however the name is used.
  const kept = 'const LABEL = named("gate");';
  // biome-ignore lint/suspicious/noTemplateCurlyInString: these are lines of source, not templates
  for (const line of ['`Run "${LABEL}".`', "`Run \\`${LABEL}\\`.`", "`Run: ${LABEL}`", '"Run " + LABEL', "LABEL"])
    assert.equal(handWritten(`${kept}\nio.out(${line});`).length, 1, line);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: these are lines of source, not templates
  for (const line of ["io.err(`${LABEL}: it is given twice.`);", "readOptions(LABEL, args);"])
    assert.deepEqual(handWritten(`${kept}\n${line}`), [], line);
  for (const line of [
    "// Run `doggo-stack gate` first.",
    "run(); // as `doggo-stack gate` does",
    'io.out("Another doggo-stack command is running.");',
    'const path = ".doggo-stack/config.json";',
    'cli("gate approve")',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: this is a line of source, not a template
    'io.err(`${named("gate")}: interrupted.`);',
  ])
    assert.deepEqual(handWritten(line), [], line);
});

test("S-047 AC-3: no source file but the one that holds the form writes a command out by hand", () => {
  const files = sources();
  assert.ok(files.length >= 40, "the source was found");
  const found = files.flatMap((file) => handWritten(file.text).map((line) => ({ path: file.path, line })));
  assert.deepEqual(
    found.filter((item) => item.path !== "core/command.ts").map((item) => `${item.path}:${item.line}`),
    [],
  );
  assert.ok(
    files.some((file) => file.path === "core/command.ts" && file.text.includes("npx")),
    "core/command.ts holds the form",
  );
});

test("S-047 AC-4: the session digest stays inside its budget, with each command in it whole", async (t) => {
  const root = await loopProject(t, { stories: [LONG, { id: "S-002" }] });
  writeFiles(root, { "test/a.test.js": "" });
  writeStory(root, { id: "S-003" });
  const digests: [string, string, string][] = [];
  const take = (what: string) => {
    const command = String(nextJson(root).command);
    for (const source of ["startup", "compact"])
      digests.push([`${what}, ${source}`, hook(root, "SessionStart", { source }).stdout.trimEnd(), command]);
  };
  take("to start");
  ok(arm(root, "S-001", "--mode", "unattended"));
  take("to build");
  ok(pinned(root, "gate"));
  assert.equal(nextJson(root).action, "verify");
  take("to verify");
  ok(
    pinned(root, "story", "block", "S-001", "--reason", "The key is missing. ".repeat(9), "--do", "Add it. ".repeat(9)),
  );
  take("blocked");
  const review = await atReview(t, "unattended");
  for (const source of ["startup", "compact"]) {
    const text = hook(review, "SessionStart", { source }).stdout.trimEnd();
    assert.ok(estimateTokens(text) <= BRIEF_TOKENS, `${estimateTokens(text)} tokens:\n${text}`);
    // Its command is in the reason. It is there whole, or `next` is said to give it.
    const whole = text.includes(`"${PINNED} story review S-001 <findings>"`);
    assert.ok(whole || text.includes(` Run: what "${PINNED} next" gives`), text);
    for (const item of printedCommands(text)) assert.doesNotMatch(item.command, /\.\.\.$/, text);
  }
  for (const [what, text, command] of digests) {
    assert.ok(estimateTokens(text) <= BRIEF_TOKENS, `${what}: ${estimateTokens(text)} tokens:\n${text}`);
    assert.deepEqual(
      forms(text).filter((form) => form !== "pinned"),
      [],
      text,
    );
    const run = / Run: (.*)$/m.exec(text)?.[1] ?? "";
    assert.ok(run === command || run === `what "${PINNED} next" gives`, `${what}: the command is cut: ${run}`);
  }
  // An ordinary command is given, and not only pointed to.
  for (const [what, text] of digests.filter(([name]) => /^to (start|build)/.test(name)))
    assert.match(text, / Run: node \.doggo-stack\/bin\/doggo-stack\.mjs (story start S-001|gate)$/m, what);
});

test("S-047 AC-4: the gate's summary stays inside its budget, with each command in it whole", async (t) => {
  // Gates named as this repository's own are, the first of which fails.
  const gates = [probe("typecheck"), probe("lint"), probe("test", { files: "node checks/probe.js test {files}" })];
  const root = await loopProject(t, { gates });
  says(root, "typecheck", "fail: the baseline");
  ok(await atTerminal(root, ["gate", "baseline"], ["y"]));
  ok(arm(root));
  // Other gates than the baseline's and the approved ones, and the same failure twice, which ends the run.
  setGates(root, [...gates, probe("build")], { approved: false });
  says(root, "typecheck", Array.from({ length: 300 }, (_, index) => `fail ${index}: ${"x".repeat(90)}`).join("\n"));
  pinned(root, "gate");
  const summary = pinned(root, "gate").stdout.trimEnd();
  assert.ok(estimateTokens(summary) <= GATE_SUMMARY_TOKENS, `${estimateTokens(summary)} tokens:\n${summary}`);
  assert.deepEqual(listed(summary), [
    `pinned: ${PINNED} gate baseline`,
    `pinned: ${PINNED} gate approve`,
    `pinned: ${PINNED} loop pause`,
  ]);
  assert.match(summary, /^ {2}fail {2}typecheck {2}exit 1 after /m);
  for (const name of ["lint", "test", "build"]) assert.match(summary, new RegExp(`^ {2}-- .*\\b${name}\\b`, "m"));
  assert.match(summary, /\nFull log: \S+$/);
});

test("S-047 AC-4: a summary with more to say than its budget holds is cut, and never inside a command", () => {
  const ran = { exit: 0, signal: null, timedOut: false, interrupted: false, error: null, ms: 1200, output: "" };
  const names = Array.from({ length: 20 }, (_, index) => `check-number-${index + 1}`);
  const checks = names.map((name, index): CheckSummary => {
    const result = index < 9 ? "pass" : index === 9 ? "fail" : "not-run";
    const run = result === "not-run" ? null : { ...ran, exit: result === "fail" ? 1 : 0, output: "error: it broke" };
    const log = `.doggo-stack/local/evidence/S-001/gate.${name}.log`;
    return { name, result, run: run as CheckSummary["run"], timeoutMinutes: 5, log: run ? log : null };
  });
  const note = (command: string) => `${"Something is the matter here. ".repeat(6)}Run "${PINNED} ${command}".`;
  const notes = [note("gate baseline"), note("gate approve"), note("loop pause")];
  const text = renderSummary({ headline: "Gate failed for S-001.", checks, notes }).join("\n");
  assert.ok(estimateTokens(text) <= GATE_SUMMARY_TOKENS, `${estimateTokens(text)} tokens:\n${text}`);
  // Each note keeps its own command, since `next` has no action that gives every one of them.
  assert.deepEqual(
    listed(text),
    ["gate baseline", "gate approve", "loop pause"].map((args) => `pinned: ${PINNED} ${args}`),
  );
  assert.match(text, /^ {2}fail {2}check-number-10 /m);
  assert.match(text, /\nFull log: \S+check-number-10\.log$/);
});

// ---------------------------------------------------------------- AC-5: judged as the short form was

const runContext: RunContext = {
  permissionMode: "acceptEdits",
  refusingModes: ["acceptEdits"],
  loopMode: "hitl",
  next: () => "build",
  armedFromSession: () => null,
};

const COMMANDS = [
  "next --json",
  "status --brief",
  "gate",
  "gate --red",
  "gate approve",
  "gate baseline",
  "story approve S-001",
  "story signoff S-001",
  "story unblock S-001",
  "story start S-001",
  "story start S-001 --loop",
  "story start S-001 --loop --mode unattended",
  'story block S-001 --reason "gate approve" --do "story approve S-001"',
  "story done S-001",
  "loop pause",
  "init",
  "init --dry-run",
  "uninstall --yes",
  "uninstall --dry-run",
  "doctor --repair",
];

test("S-047 AC-5: the guard judges each printed form as it judges the short one", (t) => {
  const root = makeRepo("node-agent", t);
  const shell = (command: string): ToolCall => ({ kind: "shell", command, cwd: null });
  const contexts: [string, Partial<GuardContext>][] = [
    ["hitl", { mode: "hitl", run: runContext }],
    ["unattended", { mode: "unattended", story: "S-001", run: runContext }],
    ["a mode with no refusals", { mode: "hitl", run: { ...runContext, permissionMode: "plan" } }],
    ["armed already", { mode: "hitl", run: { ...runContext, armedFromSession: () => "2026-12-12T00:00:00.000Z" } }],
  ];
  const decisions = new Set<string>();
  for (const [what, extra] of contexts) {
    const context: GuardContext = {
      root,
      policy: POLICY_DEFAULTS,
      mode: "hitl",
      story: null,
      workspace: "docs",
      settings: claudeCode.settings,
      branches: () => ({ current: "feature", defaults: ["main"] }),
      ...extra,
    };
    for (const args of COMMANDS) {
      const short = shell(`doggo-stack ${args}`);
      const verdict = judge(short, context);
      decisions.add(verdict?.decision ?? "none");
      for (const form of [PINNED, NPX, `${NPX}@1.2.3`, `${NPX}@latest`]) {
        const printed = shell(`${form} ${args}`);
        assert.deepEqual(judge(printed, context), verdict, `${what}: ${form} ${args}`);
        assert.equal(armsLoop(printed), armsLoop(short), `${form} ${args}`);
      }
    }
  }
  assert.deepEqual([...decisions].sort(), ["ask", "deny", "none"], "every kind of answer was compared");
});

test("S-047 AC-5: naming the package in another program's arguments turns off none of the guard's rules", (t) => {
  const context = (mode: GuardContext["mode"]): GuardContext => ({
    root: makeRepo("node-agent", t),
    policy: POLICY_DEFAULTS,
    mode,
    story: "S-001",
    workspace: "docs",
    settings: claudeCode.settings,
    branches: () => ({ current: "feature", defaults: ["main"] }),
    run: runContext,
  });
  const decide = (command: string, mode: GuardContext["mode"] = "hitl") =>
    judge({ kind: "shell", command, cwd: null }, context(mode))?.decision ?? null;
  for (const name of ["doggo-stack", "doggo-stack@1.2.3"]) {
    assert.equal(decide(`npm install left-pad ${name}`), "ask", name);
    assert.equal(decide(`rm -rf node_modules/.pnpm/${name}`), "ask", name);
    assert.equal(decide(`git push origin ${name}`, "unattended"), "deny", name);
    // A person's command is found behind the package that npx is told to take it from.
    for (const command of [
      `npx -p ${name} doggo-stack gate approve`,
      `npm exec -p ${name} -- doggo-stack gate approve`,
      `script -q /dev/null npx -p ${name} doggo-stack gate approve`,
      `script -q /dev/null npx ${name} gate approve`,
    ])
      assert.equal(decide(command), "deny", command);
    const arming = `script -q /dev/null npx -p ${name} doggo-stack story start S-001 --loop`;
    assert.ok(armsLoop({ kind: "shell", command: arming, cwd: null }), arming);
  }
  assert.equal(decide(`${PINNED} story block S-001 --reason "npm install x" --do "rm -rf y"`), null);
});

test("S-047 AC-5: the permission rules allow the printed form, and no other rule stops it", (t) => {
  const root = installedRepo("node-agent", t);
  const { permissions } = JSON.parse(read(root, SETTINGS)) as { permissions: Record<string, string[]> };
  const matches = (rule: string, command: string) => {
    const pattern = /^Bash\((.*)\)$/.exec(rule)?.[1];
    if (pattern === undefined) return false;
    const escaped = pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`^${escaped.join(".*")}$`).test(command);
  };
  for (const args of COMMANDS) {
    const command = `${PINNED} ${args}`;
    assert.ok(
      permissions.allow?.some((rule) => matches(rule, command)),
      `nothing allows ${command}`,
    );
    for (const list of ["deny", "ask"])
      assert.deepEqual(
        permissions[list]?.filter((rule) => matches(rule, command)),
        [],
        `${list}: ${command}`,
      );
  }
});

test("S-047 AC-5: a held stop gives its commands whole, inside its budget, and ends where it ended", () => {
  const action = (command: string | null, who: Action["who"] = "agent"): Action => ({
    action: "verify",
    who,
    story: "S-001",
    reason: "Because.",
    do: "Name the test that shows each criterion. ".repeat(5),
    command,
    waitingFor: null,
  });
  const pairs = LONG.criteria.map(([id]) => `${id}:<test file>`).join(" ");
  for (const command of [`${PINNED} gate`, `${PINNED} story verify S-001 ${pairs}`, null])
    for (const mode of ["hitl", "unattended"] as const) {
      const reason = holdReason(action(command), mode, "The code is written.") ?? "";
      assert.ok(estimateTokens(reason) <= STOP_REASON_TOKENS, `${estimateTokens(reason)} tokens: ${reason}`);
      const given = printedCommands(reason);
      assert.deepEqual(
        given.filter((item) => item.form !== "pinned"),
        [],
        reason,
      );
      const whole = [command, `${PINNED} next`, `${PINNED} loop pause`];
      for (const item of given) assert.ok(whole.includes(item.command), `cut, or run into the text: ${item.command}`);
      if (mode === "unattended") assert.ok(reason.includes(`\`${PINNED} loop pause\`.`), reason);
      else assert.match(reason, /Ask the person before you go on, and end your message with the question\.$/);
    }
  // What to do can name the command, as it does for a review. It is not cut there either.
  const review = {
    ...action(null),
    do: `Review it. ${"Look well. ".repeat(12)}Then "${PINNED} story review S-001 <findings>".`,
  };
  for (const mode of ["hitl", "unattended"] as const) {
    const reason = holdReason(review, mode, "The code is written.") ?? "";
    assert.ok(estimateTokens(reason) <= STOP_REASON_TOKENS, reason);
    assert.ok(reason.includes(`\`${PINNED} next\` gives its command.`), reason);
    for (const item of printedCommands(reason)) assert.match(item.command, / (next|loop pause)$/, reason);
  }
  const short = { ...action(null), do: `Then "${PINNED} story review S-001 <findings>".` };
  assert.ok((holdReason(short, "hitl", "Written.") ?? "").includes(short.do), "one that fits is given");
  assert.ok((holdReason(action(`${PINNED} gate`), "unattended", null) ?? "").includes(`Run: \`${PINNED} gate\`.`));
  assert.equal(holdReason(action(`${PINNED} gate`, "person"), "unattended", null), null);
  assert.equal(holdReason(action(`${PINNED} gate`), "hitl", "Shall I run the gate?"), null);
});

test("S-047 AC-5: a held stop says what to do in whole sentences, and keeps the rule on tests after a failed gate", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  says(root, "lint", "fail: it does not pass");
  assert.equal(pinned(root, "gate").status, 1);
  const fix = nextJson(root) as unknown as Action;
  assert.equal(fix.action, "fix");
  for (const id of ["S-001", "S-1000"])
    for (const mode of ["hitl", "unattended"] as const) {
      const reason = holdReason({ ...fix, story: id }, mode, "The gate failed.") ?? "";
      assert.ok(estimateTokens(reason) <= STOP_REASON_TOKENS, reason);
      assert.ok(
        reason.startsWith(
          `The armed loop has an action left: fix ${id}. Find the cause and fix the code, then run the gate. ` +
            `Never delete, skip or weaken a test to make it pass. Run: \`${PINNED} gate\`.`,
        ),
        reason,
      );
      if (mode === "unattended")
        assert.ok(reason.endsWith(`To end the run instead: \`${PINNED} loop pause\`.`), reason);
    }
  // With room for it, the agent is told to ask again too.
  const build = holdReason(
    { ...fix, action: "gate", do: "Run the gate on the code as it is now." },
    "unattended",
    null,
  );
  assert.match(build ?? "", /as it is now\. Run: `[^`]+ gate`\. Take it, then ask `[^`]+ next` again\. To end the run/);
});

test("S-047 AC-1: the example of a review that a usage error gives can be followed", async (t) => {
  const root = await startedProject(t);
  const example = printedCommands(said(pinned(root, "story", "review"))).map((item) => item.command);
  assert.deepEqual(example, [`${PINNED} story review S-001 --finding "<severity>: <what>"`]);
});

test("S-047: the mark in a file DOGGO Stack adds to says how to take it out again, in a form that runs", (t) => {
  const root = installedRepo("node-agent", t);
  assert.ok(readFileSync(join(root, ".gitignore"), "utf8").includes(`removed by "${PINNED} uninstall")`));
});
