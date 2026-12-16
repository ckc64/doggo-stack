// S-009: `doctor` says whether an install is healthy, and what to do about each finding. It changes nothing.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CAPABILITIES } from "../../src/adapters/claude-code/capabilities.ts";
import type { Io } from "../../src/cli/io.ts";
import { main } from "../../src/cli/main.ts";
import { compareVersions } from "../../src/core/version.ts";
import { CURRENT_CLAUDE, currentClaude, fakeClaude } from "../helpers/agent.ts";
import { CRASHED, runCli } from "../helpers/cli.ts";
import { applyChanges, type Change, git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, IGNORE, installedRepo, MANIFEST, RULE, RUNTIME, read, SETTINGS, SKILL } from "../helpers/install.ts";
import { arm, commitAll, loopProject, ok, pause } from "../helpers/loop.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { storyPath } from "../helpers/stories.ts";

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// Runs doctor and checks the rules every run must keep: nothing changes, and every finding says what to do next.
function doctor(root: string, ...extra: string[]) {
  return doctorWith(root, {}, ...extra);
}

function doctorWith(root: string, env: Record<string, string>, ...extra: string[]) {
  const before = snapshot(root);
  const result = runCli(root, ["doctor", ...extra], { env });
  if (!extra.includes("--repair"))
    assert.equal(firstDifference(before, snapshot(root)), null, "doctor changed something");
  for (const line of result.stdout.split("\n").filter((text) => /^\s+problem\s/.test(text))) {
    assert.match(line, / Next: \S/, `a finding without a next step: ${line}`);
  }
  return result;
}

const finding = (text: string) => new RegExp(`^\\s+problem\\s.*${text}`, "m");

test("a healthy install is reported as healthy", (t) => {
  const root = installedRepo("node-agent", t);
  const result = doctor(root);
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /healthy/);
  assert.ok(!/problem/.test(result.stdout));
});

test("a managed file the user modified is reported", (t) => {
  const root = installedRepo("node-agent", t);
  writeFiles(root, { [RULE]: "# mine now\n" });
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, finding(`modified: ${literal(RULE)}`));
});

test("a missing file is reported, and init puts it back", (t) => {
  const root = installedRepo("node-agent", t);
  rmSync(join(root, SKILL));
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, finding(`missing: ${literal(SKILL)}`));
  assert.match(result.stdout, /Run "node \.doggo-stack\/bin\/doggo-stack\.mjs init" to put it back\./);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  assert.equal(doctor(root).status, 0);
});

test("a runtime that does not match its recorded hash is reported", (t) => {
  const root = installedRepo("node-agent", t);
  appendFileSync(join(root, RUNTIME), "\n// changed\n");
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, finding(`runtime ${literal(RUNTIME)} does not match`));
});

test("a merged entry that was changed or taken out is reported", (t) => {
  const changed = installedRepo("node-agent", t);
  writeFiles(changed, {
    [SETTINGS]: read(changed, SETTINGS).replace(
      "hook claude-code SessionStart",
      "hook claude-code SessionStart --mine",
    ),
  });
  assert.match(doctor(changed).stdout, finding(`DOGGO Stack's entry in ${literal(SETTINGS)} was changed`));

  const removed = installedRepo("gitignore", t);
  writeFiles(removed, { [IGNORE]: read(removed, IGNORE).replace(/\n?# doggo-stack:start[\s\S]*$/, "") });
  const result = doctor(removed);
  assert.equal(result.status, 1);
  assert.match(result.stdout, finding(`DOGGO Stack's entry is missing from ${literal(IGNORE)}`));
});

test("an old Node version is reported", (t) => {
  const root = installedRepo("node-agent", t);
  const out: string[] = [];
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => out.push(text),
    ask: () => null,
    cwd: root,
    nodeVersion: "20.11.1",
    terminal: false,
  };
  const before = snapshot(root);
  return main(["doctor"], io).then((status) => {
    assert.equal(status, 1);
    assert.match(out.join("\n"), finding("Node 20\\.11\\.1"));
    assert.equal(firstDifference(before, snapshot(root)), null);
  });
});

test("a folder that is not a git repo is reported, and nothing is created", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-nogit-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const args of [[], ["--repair"]]) {
    const result = doctor(dir, ...args);
    assert.equal(result.status, 1);
    assert.match(result.stdout, finding("not inside a git repository"));
    assert.equal(snapshot(dir).size, 0);
  }
});

test("files that differ only in line ending style are not reported as modified", (t) => {
  const root = installedRepo("node-agent", t);
  for (const path of [RULE, SKILL, CONFIG]) writeFileSync(join(root, path), read(root, path).replaceAll("\n", "\r\n"));
  const result = doctor(root);
  assert.equal(result.status, 0, result.stdout);
});

test("a file at a path DOGGO Stack uses is noted even when DOGGO Stack is not installed", (t) => {
  // For example a file that an interrupted run wrote and the person then edited, so recovery left it alone.
  const result = doctor(makeRepo("collision", t));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /not installed/);
  assert.match(result.stdout, /note\s+\.claude\/rules\/doggo-stack\.md is at a path DOGGO Stack uses.*init will stop/);
});

test("a project without DOGGO Stack is reported as such", (t) => {
  const result = doctor(makeRepo("node-agent", t));
  assert.equal(result.status, 0);
  assert.match(result.stdout, /not installed/);
});

test("an interrupted run is reported, and only --repair puts it right", (t) => {
  const root = makeRepo("node-agent", t);
  const pristine = snapshot(root);
  assert.equal(runCli(root, ["init", "--yes"], { crashAfterWrites: 8 }).status, CRASHED);
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, finding('an earlier "init" was interrupted'));
  assert.match(result.stdout, /doctor --repair/);
  const repaired = doctor(root, "--repair");
  assert.match(repaired.stdout, /put back as it was/);
  assert.equal(firstDifference(pristine, snapshot(root)), null);
});

test("doctor changes nothing unless --repair is given, whatever state it finds", (t) => {
  const states: ((root: string) => void)[] = [
    (root) => rmSync(join(root, MANIFEST)),
    (root) => writeFileSync(join(root, MANIFEST), "{ not json"),
    (root) => writeFiles(root, { [RULE]: "mine\n" }),
    (root) => rmSync(join(root, SKILL)),
  ];
  for (const breakIt of states) {
    const root = installedRepo("node-agent", t);
    breakIt(root);
    assert.equal(doctor(root).status, 1);
  }
});

test("a manifest written by a newer DOGGO Stack is reported, and even --repair leaves it alone", (t) => {
  const root = installedRepo("node-agent", t);
  writeFileSync(
    join(root, MANIFEST),
    JSON.stringify({ ...JSON.parse(read(root, MANIFEST)), schema: 99, runtime: "9.9.9" }),
  );
  const before = snapshot(root);
  for (const args of [[], ["--repair"]]) {
    const result = doctor(root, ...args);
    assert.equal(result.status, 1);
    assert.match(result.stdout, finding("newer DOGGO Stack"));
    assert.equal(firstDifference(before, snapshot(root)), null);
  }
});

test("init, then changes to the project, then doctor, then uninstall: every user change is intact", (t) => {
  const work: Change[] = [
    { edit: "src/greet.js", content: "export const greet = (name) => name;\n" },
    { add: ".claude/rules/team.md", content: "# Team rules\n" },
    { remove: "CLAUDE.md" },
    { append: IGNORE, text: "dist/\n" },
  ];
  const root = makeRepo("node-agent", t);
  assert.equal(runCli(root, ["init", "--yes"]).status, 0);
  applyChanges(root, work);
  doctor(root);
  doctor(root, "--repair");
  assert.equal(runCli(root, ["uninstall", "--yes"]).status, 0);

  const expected = makeRepo("node-agent", t);
  applyChanges(expected, [...work.filter((change) => !("append" in change)), { add: IGNORE, content: "dist/\n" }]);
  assert.equal(firstDifference(snapshot(expected), snapshot(root)), null);
});

const lines = (stdout: string, label: string) => stdout.split("\n").filter((line) => line.startsWith(`  ${label} `));

test("S-031 AC-2: doctor prints what DOGGO Stack uses against the installed Claude Code version", (t) => {
  const root = installedRepo("node-agent", t);
  const result = doctorWith(root, fakeClaude(t, "2.1.340 (Claude Code)"));
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /^Claude Code 2\.1\.340, against what DOGGO Stack uses of it:$/m);
  assert.equal(lines(result.stdout, "has").length, CAPABILITIES.length);
  for (const capability of CAPABILITIES)
    assert.match(
      result.stdout,
      new RegExp(`^  has +${literal(capability.name)}, from ${literal(capability.since ?? "")}$`, "m"),
    );
  assert.deepEqual(lines(result.stdout, "warning"), []);
  assert.match(result.stdout, /The install is healthy/);
});

test("S-031 AC-2, AC-3: what an older Claude Code lacks is marked, as a warning and never an error", (t) => {
  const root = installedRepo("node-agent", t);
  const result = doctorWith(root, fakeClaude(t, "2.0.30 (Claude Code)"));
  assert.equal(result.status, 0, result.stdout);
  assert.match(result.stdout, /The install is healthy/);
  assert.ok(!/problem/.test(result.stdout));
  const lacking = CAPABILITIES.filter(
    (capability) => capability.since !== null && compareVersions(capability.since, "2.0.30") > 0,
  );
  assert.ok(lacking.length >= 4);
  const warnings = lines(result.stdout, "warning");
  assert.equal(warnings.length, lacking.length, result.stdout);
  for (const capability of lacking)
    assert.ok(
      warnings.some(
        (line) =>
          line.includes(`${capability.name} needs Claude Code ${capability.since} or later`) &&
          line.includes(`Without it: ${capability.without}.`),
      ),
      `${capability.id} is marked missing, with what happens without it`,
    );
  assert.equal(lines(result.stdout, "has").length, CAPABILITIES.length - lacking.length);
});

test("S-031 AC-2: when Claude Code cannot be found, or does not say its version, doctor says so", (t) => {
  const root = installedRepo("node-agent", t);
  for (const env of [fakeClaude(t, "claude: command not found", 127), fakeClaude(t, "Claude Code")]) {
    const result = doctorWith(root, env);
    assert.equal(result.status, 0, result.stdout);
    assert.match(result.stdout, /^Claude Code was not found, or did not say its version, so it is not checked\./m);
    assert.equal(lines(result.stdout, "uses").length, CAPABILITIES.length);
    assert.deepEqual([...lines(result.stdout, "has"), ...lines(result.stdout, "warning")], []);
  }
});

test("S-031 AC-4, S-033 AC-1: doctor says what was seen of the guard in the bypass permission mode", (t) => {
  const root = installedRepo("node-agent", t);
  for (const env of [fakeClaude(t, "2.1.340 (Claude Code)"), fakeClaude(t, "", 1)])
    assert.match(
      doctorWith(root, env).stdout,
      /^ {2}note +In Claude Code's bypass permission mode, version 2\.1\.340 still ran DOGGO Stack's guard/m,
    );
});

// ---------------------------------------------------------------- S-036: doctor --unattended

const LOCAL_SETTINGS = ".claude/settings.local.json";
const PRECONDITIONS = "An unattended run, as arming one would check it now:";
const ASKS = "What Claude Code would still stop to ask about, from the project's settings:";
const UNSEEN = "What cannot be seen from here:";
const ADVICE = "Recommended:";
const RUNTIME_RULE = `Bash(node ${RUNTIME} *)`;

const unattendedDoctor = (root: string, env: Record<string, string> = currentClaude()) =>
  doctorWith(root, env, "--unattended");

// The lines of one part of the report, from its heading to the next.
function part(stdout: string, heading: string): string[] {
  const lines = stdout.split("\n");
  const start = lines.indexOf(heading);
  assert.ok(start >= 0, `no part "${heading}" in:\n${stdout}`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((text) => !text.startsWith("  "));
  return end < 0 ? rest : rest.slice(0, end);
}

// One of the project's Claude Code settings files, as far as these tests change it.
interface Settings {
  hooks: Record<string, unknown>;
  permissions: { allow: string[]; [key: string]: unknown };
  [key: string]: unknown;
}

// Changes one of the project's Claude Code settings files as JSON.
function editSettings(root: string, path: string, change: (settings: Settings) => void): void {
  let settings = {} as Settings;
  try {
    settings = JSON.parse(read(root, path));
  } catch {}
  change(settings);
  writeFiles(root, { [path]: `${JSON.stringify(settings, null, 2)}\n` });
}

test("S-036 AC-1: doctor --unattended reports each precondition as it holds, and exits with success when all do", async (t) => {
  const root = await loopProject(t);
  commitAll(root);
  const result = unattendedDoctor(root);
  assert.equal(result.status, 0, result.stdout);
  assert.deepEqual(part(result.stdout, PRECONDITIONS), [
    "  ok       the working tree is clean",
    "  ok       the commit authorisation, policy.standing.commit, is off, so the run commits nothing: it ends after each story is Done, for a person to commit",
    "  ok       no loop is armed in this working tree",
    "  ok       the gates are approved, and so is every story that says Approved, as they read now",
    `  ok       Claude Code ${CURRENT_CLAUDE} has every capability unattended mode needs`,
    "  ok       DOGGO Stack's hook entries, permission rules and runtime are in place, and no settings file in the project turns every hook off",
  ]);
  assert.match(result.stdout, /\nAn unattended run can start here, as far as the project shows\.\n$/);
});

test("S-036 AC-1: each precondition that fails is named with what to do, in the words arming uses, and doctor exits with failure", async (t) => {
  const root = await loopProject(t, { stories: [{ id: "S-001" }, { id: "S-002" }] });
  const story = read(root, storyPath("S-002"));
  writeFiles(root, { [storyPath("S-002")]: story.replace("| It works |", "| It works, and fast |") });
  editSettings(root, SETTINGS, (settings) => {
    delete settings.hooks.Stop;
  });
  ok(arm(root));
  commitAll(root);
  writeFiles(root, { "notes/draft.md": "draft\n" });
  const old = fakeClaude(t, "2.0.30 (Claude Code)");
  const result = unattendedDoctor(root, old);
  assert.equal(result.status, 1);
  const lines = part(result.stdout, PRECONDITIONS);
  assert.equal(lines.length, 6, result.stdout);
  const [tree, , loop, approval, agent, hooks] = lines as [string, string, string, string, string, string];
  assert.match(
    tree,
    /^ {2}problem {2}the working tree has changes that are not committed: .*notes\/draft\.md.*\. Next: A person commits them or stashes them, /,
  );
  assert.match(
    loop,
    /^ {2}problem {2}a loop is armed already in this working tree, armed at \S+ in hitl mode, .*\. Next: One loop runs at a time\. Disarm it with "node \.doggo-stack\/bin\/doggo-stack\.mjs loop pause" first\.$/,
  );
  assert.match(
    approval,
    /^ {2}problem {2}S-002's approval is out of date: .*\. Next: Approve it in a terminal with "node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-002"\.$/,
  );
  assert.match(
    agent,
    /^ {2}problem {2}Claude Code 2\.0\.30 lacks what unattended mode needs: .*\. Next: Update Claude Code to \S+ or later\.$/,
  );
  assert.equal(
    hooks,
    '  problem  DOGGO Stack\'s entry is missing from .claude/settings.json: the one in hooks.Stop. Next: Run "node .doggo-stack/bin/doggo-stack.mjs init" to add it again.',
  );
  assert.match(result.stdout, /\nAn unattended run cannot start here until each problem above is put right\.\n$/);

  // Arming refuses with the same words.
  ok(pause(root));
  const refused = runCli(root, ["story", "start", "S-001", "--loop", "--mode", "unattended"], { env: old });
  assert.equal(refused.status, 1);
  for (const text of [tree, agent, hooks]) {
    const [reason = "", todo = ""] = text.replace(/^ {2}problem {2}/, "").split(". Next: ");
    assert.ok(refused.stderr.includes(`${reason.slice(1)}. ${todo}`), `${text}\n${refused.stderr}`);
  }
});

test("S-036 AC-2: it reports from the project's settings whether the sandbox is on and whether DOGGO Stack's runtime is allowed", async (t) => {
  const root = await loopProject(t);
  const asks = () => part(unattendedDoctor(root).stdout, ASKS);
  const off = asks();
  assert.equal(
    off[0],
    '  warning  the sandbox is off: Claude Code asks before a shell command that no allow rule covers, and nobody answers in an unattended run. Turn it on with "sandbox": { "enabled": true, "autoAllowBashIfSandboxed": true } in .claude/settings.json.',
  );
  assert.equal(off[1], `  ok       DOGGO Stack's runtime is allowed by ${RUNTIME_RULE}, so its commands do not ask.`);
  assert.match(
    off[2] ?? "",
    /^ {2}note {5}\d+ ask rules in the project's settings: .* so an unattended run is refused there\./,
  );

  // Alone, it still asks, as Claude Code 2.1.340 was seen to (F-57).
  editSettings(root, LOCAL_SETTINGS, (settings) => Object.assign(settings, { sandbox: { enabled: true } }));
  assert.match(
    asks()[0] ?? "",
    /^ {2}warning {2}the sandbox is on in \.claude\/settings\.local\.json, and "autoAllowBashIfSandboxed" is not set in the project, so Claude Code still asks/,
  );
  editSettings(root, SETTINGS, (settings) => Object.assign(settings, { sandbox: { autoAllowBashIfSandboxed: true } }));
  assert.equal(
    asks()[0],
    "  ok       the sandbox is on in .claude/settings.local.json, so a shell command runs inside it without asking, unless a rule says otherwise.",
  );
  editSettings(root, SETTINGS, (settings) => Object.assign(settings, { sandbox: { autoAllowBashIfSandboxed: false } }));
  assert.match(
    asks()[0] ?? "",
    /^ {2}warning {2}the sandbox is on in \.claude\/settings\.local\.json, and \.claude\/settings\.json sets "autoAllowBashIfSandboxed" to false, so Claude Code still asks/,
  );
  // The local file is read last, so its value wins, as in Claude Code.
  editSettings(root, SETTINGS, (settings) => Object.assign(settings, { sandbox: { enabled: true } }));
  editSettings(root, LOCAL_SETTINGS, (settings) => Object.assign(settings, { sandbox: { enabled: false } }));
  assert.match(asks()[0] ?? "", /^ {2}warning {2}the sandbox is off in \.claude\/settings\.local\.json: /);

  editSettings(root, LOCAL_SETTINGS, (settings) => Object.assign(settings, { permissions: { ask: [RUNTIME_RULE] } }));
  assert.equal(
    asks()[1],
    `  warning  DOGGO Stack's runtime is not allowed: ${RUNTIME_RULE} is a deny or ask rule in the project's settings too. Take it out of that list.`,
  );
  rmSync(join(root, LOCAL_SETTINGS));
  editSettings(root, SETTINGS, (settings) => {
    settings.permissions.allow = settings.permissions.allow.filter((rule) => rule !== RUNTIME_RULE);
  });
  const result = unattendedDoctor(root);
  assert.equal(
    part(result.stdout, ASKS)[1],
    `  warning  DOGGO Stack's runtime is not allowed: no allow rule ${RUNTIME_RULE} is in the project's settings, so its commands ask. Run "node .doggo-stack/bin/doggo-stack.mjs init" to add it.`,
  );
  assert.ok(result.stdout.includes(`missing from .claude/settings.json: "${RUNTIME_RULE}" in permissions.allow`));
});

test("S-036 AC-3: it says what it cannot see, recommends the sandbox and a cap of Claude Code's own, and never the bypass mode", async (t) => {
  const root = await loopProject(t);
  const result = unattendedDoctor(root);
  const unseen = part(result.stdout, UNSEEN);
  assert.equal(unseen.length, 2);
  assert.match(
    unseen[0] ?? "",
    /^ {2}unseen {3}Claude Code's user and managed settings, which are outside the project: /,
  );
  assert.match(
    unseen[1] ?? "",
    /^ {2}unseen {3}the permission mode a session will use, which is chosen when it starts: /,
  );
  const advice = part(result.stdout, ADVICE);
  assert.equal(advice.length, 3);
  assert.match(advice[0] ?? "", /^ {2}advice {3}Run with the sandbox on/);
  assert.match(
    advice[1] ?? "",
    /^ {2}advice {3}For a headless run, give Claude Code a cap of its own as well, such as --max-budget-usd/,
  );
  assert.match(
    advice[2] ?? "",
    /^ {2}advice {3}Never use the bypass permission mode, bypassPermissions or --dangerously-skip-permissions/,
  );
  // The bypass mode is named only to say it is not to be used.
  const named = result.stdout.split("\n").filter((text) => /bypassPermissions|dangerously-skip/.test(text));
  assert.deepEqual(named, [advice[2]]);

  editSettings(root, SETTINGS, (settings) => Object.assign(settings.permissions, { defaultMode: "acceptEdits" }));
  assert.match(
    part(unattendedDoctor(root).stdout, UNSEEN)[1] ?? "",
    /\. The project's settings start a session in acceptEdits \(\.claude\/settings\.json\), unless it is started in another\.$/,
  );
});

test("S-036 AC-4: it changes nothing, and without --unattended doctor is as it was", async (t) => {
  const root = await loopProject(t);
  writeFiles(root, { "notes/draft.md": "draft\n" });
  // doctorWith checks that nothing changed, in a ready project and in one that is not.
  const plain = doctorWith(root, currentClaude());
  assert.equal(plain.status, 0, plain.stdout);
  assert.doesNotMatch(plain.stdout, /unattended run|Recommended:|unseen|advice/);
  const full = unattendedDoctor(root);
  assert.equal(full.status, 1);
  assert.ok(full.stdout.startsWith(plain.stdout), "the plain report comes first, as it was");
  commitAll(root);
  assert.equal(unattendedDoctor(root).status, 0);
});

// ---------------------------------------------------------------- S-040: the commit authorisation

test("S-040 AC-5: doctor --unattended says whether the commit authorisation is on, and whether it covers this branch", async (t) => {
  const root = await loopProject(t);
  const standing = (value: object) => {
    const config = JSON.parse(read(root, CONFIG));
    writeFiles(root, { [CONFIG]: `${JSON.stringify({ ...config, policy: { standing: value } }, null, 2)}\n` });
    commitAll(root);
  };
  const commitLine = () => {
    const result = unattendedDoctor(root);
    return { status: result.status, line: part(result.stdout, PRECONDITIONS)[1] };
  };
  commitAll(root);
  assert.deepEqual(commitLine(), {
    status: 0,
    line: "  ok       the commit authorisation, policy.standing.commit, is off, so the run commits nothing: it ends after each story is Done, for a person to commit",
  });
  standing({ commit: true });
  assert.deepEqual(commitLine(), {
    status: 1,
    line: '  problem  the commit authorisation, policy.standing.commit, is on, and the branch main is a default branch, and policy.standing.commitOnDefaultBranch is off. Next: Switch to a branch for the run\'s work, such as one made with "git switch -c <name>", or turn policy.standing.commitOnDefaultBranch on in .doggo-stack/config.json.',
  });
  git(root, "switch", "-q", "-c", "story/s-001");
  assert.deepEqual(commitLine(), {
    status: 0,
    line: "  ok       the commit authorisation, policy.standing.commit, is on, and covers a commit on story/s-001, once each story is Done",
  });
  git(root, "switch", "-q", "main");
  standing({ commit: true, commitOnDefaultBranch: true });
  assert.deepEqual(commitLine(), {
    status: 0,
    line: "  ok       the commit authorisation, policy.standing.commit, is on, and covers a commit on main, once each story is Done",
  });
});

test("S-065: a project whose .gitignore leaves out the runtime is told by init and by doctor, with the line that keeps it", (t) => {
  const root = makeRepo("node-agent", t);
  appendFileSync(join(root, ".gitignore"), "bin/\n");
  commitAll(root);
  const init = runCli(root, ["init", "--yes"]);
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, new RegExp(`^Warning: git ignores ${literal(RUNTIME)}, .*: !/\\.doggo-stack/bin/$`, "m"));
  const ignored = doctor(root);
  assert.equal(ignored.status, 1, ignored.stdout);
  assert.match(
    ignored.stdout,
    finding(`git ignores ${literal(RUNTIME)},.* Next: Add this line at the end of \\.gitignore`),
  );
  appendFileSync(join(root, ".gitignore"), "!/.doggo-stack/bin/\n");
  assert.throws(() => git(root, "check-ignore", "-q", RUNTIME), "git still ignores the runtime");
  const kept = doctor(root);
  assert.equal(kept.status, 0, kept.stdout);
  assert.ok(!kept.stdout.includes("git ignores"), kept.stdout);
});
