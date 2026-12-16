// S-029: the guard's decisions, in terms no agent owns, and the command line reader under them.
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { armsLoop, callText, type GuardContext, judge, type RunContext, type ToolCall } from "../../src/core/guard.ts";
import { POLICY_DEFAULTS, RULES } from "../../src/core/policy.ts";
import { simpleCommands, unwrap } from "../../src/core/shell.ts";
import { setApproval, setRecord, setStatus } from "../../src/core/story.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { storyText } from "../helpers/stories.ts";

type T = { after(fn: () => void): void };

function folder(t: T, files: Record<string, string> = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-guard-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFiles(root, files);
  return root;
}

const HASH = `sha256:${"a".repeat(64)}`;
const STORY = "docs/stories/S-001-the-story.md";
const draft = storyText();
const approved = setStatus(
  setApproval(draft, STORY, { spec: HASH, gates: HASH, date: "2026-12-11" }),
  STORY,
  "Approved",
);

function context(t: T, extra: Partial<GuardContext> = {}, files: Record<string, string> = {}): GuardContext {
  return {
    root: folder(t, files),
    policy: POLICY_DEFAULTS,
    mode: "hitl",
    story: null,
    workspace: "docs",
    settings: claudeCode.settings,
    shellMark: claudeCode.shellMark,
    branches: () => ({ current: "feature", defaults: ["main", "master"] }),
    ...extra,
  };
}

const shell = (command: string, cwd: string | null = null): ToolCall => ({ kind: "shell", command, cwd });
const write = (path: string, content = "x"): ToolCall => ({ kind: "write", path, content });
const edit = (path: string, old: string, now: string): ToolCall => ({
  kind: "edit",
  path,
  edits: [{ old, new: now, all: false }],
});
const decided = (call: ToolCall, at: GuardContext) => judge(call, at)?.decision ?? null;

// ---------------------------------------------------------------- the reader

test("the reader finds every simple command: operators, subshells, substitutions and sh -c", () => {
  const names = (line: string) => simpleCommands(line).map((command) => unwrap(command.words).name);
  assert.deepEqual(names("cd app && npm test || echo failed; ls | wc -l"), ["cd", "npm", "echo", "ls", "wc"]);
  assert.deepEqual(names("(cd app; make) & wait"), ["cd", "make", "wait"]);
  assert.deepEqual(names('echo "$(git push --force)" `date`'), ["git", "date", "echo"]);
  assert.deepEqual(names("bash -c 'git status && git push'"), ["bash", "git", "git"]);
  assert.deepEqual(names('sudo -u ci sh -c "rm -rf x"'), ["sh", "rm"]);
  assert.deepEqual(names("A=1 B=2 env -u C timeout 5 nice -n 3 git log"), ["git"]);
  assert.deepEqual(names("npx -y prisma migrate reset"), ["prisma"]);
  assert.deepEqual(names("python3 -m pip install requests"), ["pip"]);
});

test("the reader keeps quoted text whole and reads redirect targets, and a here document is text", () => {
  const [first] = simpleCommands(`git commit -m "fix: it's done; really" -m 'a && b'`);
  assert.deepEqual(first?.words, ["git", "commit", "-m", "fix: it's done; really", "-m", "a && b"]);
  const [out] = simpleCommands("node build.js > dist/out.txt 2>&1 >> 'log file.txt' 2> /dev/null");
  assert.deepEqual(out?.writes, ["dist/out.txt", "log file.txt", "/dev/null"]);
  const heredoc = simpleCommands("cat > notes.md <<'EOF'\nrm -rf /\ngit push --force\nEOF\nls");
  assert.deepEqual(
    heredoc.map((command) => command.words[0]),
    ["cat", "ls"],
  );
});

// ---------------------------------------------------------------- AC-3: the records

test("AC-3: an edit to DOGGO Stack's evidence, local state, manifest, approvals or runtime is denied, naming the command to use", (t) => {
  const at = context(t);
  const cases: [string, RegExp][] = [
    [".doggo-stack/local/evidence/S-001/gate.test.log", /node \.doggo-stack\/bin\/doggo-stack\.mjs gate/],
    [".doggo-stack/local/loop.json", /story/],
    [".doggo-stack/local/HANDOFF.md", /node \.doggo-stack\/bin\/doggo-stack\.mjs handoff/],
    [".doggo-stack/manifest.json", /node \.doggo-stack\/bin\/doggo-stack\.mjs doctor/],
    [".doggo-stack/approvals.json", /node \.doggo-stack\/bin\/doggo-stack\.mjs gate approve/],
    [".doggo-stack/bin/doggo-stack.mjs", /installing DOGGO Stack again/],
  ];
  for (const [path, instead] of cases) {
    for (const call of [write(path), edit(join(at.root, path), "a", "b"), { kind: "change", path } as ToolCall]) {
      const verdict = judge(call, at);
      assert.equal(verdict?.decision, "deny", `${call.kind} ${path}`);
      assert.match(verdict?.reason ?? "", instead, path);
    }
  }
  assert.equal(decided(write(".Doggo-Stack/Local/loop.json"), at), "deny", "the case of a path does not get past");
  assert.equal(decided(write(join(at.root, "src", "..", ".doggo-stack", "manifest.json")), at), "deny");
  assert.equal(decided(write("/elsewhere/.doggo-stack/manifest.json"), at), null, "another project's are not ours");
});

test("AC-3: a shell command that writes or removes a record is denied, and reading one is not", (t) => {
  const at = context(t);
  for (const command of [
    "echo '{}' > .doggo-stack/local/loop.json",
    "rm -rf .doggo-stack",
    "rm -r .doggo-stack/local/evidence/S-001",
    "sed -i 's/a/b/' .doggo-stack/manifest.json",
    "cp other.mjs .doggo-stack/bin/doggo-stack.mjs",
    "mv .doggo-stack/approvals.json /tmp/x",
    "tee .doggo-stack/local/HANDOFF.md < note.txt",
    "cd .doggo-stack && rm manifest.json",
  ])
    assert.equal(decided(shell(command), at), "deny", command);
  assert.equal(decided(shell("rm manifest.json", join(at.root, ".doggo-stack")), at), "deny", "a path from the cwd");
  for (const command of [
    "cat .doggo-stack/local/evidence/S-001/gate.test.log",
    "tail -n 50 .doggo-stack/local/evidence/S-001/gate.test.log",
    "cp .doggo-stack/config.json /tmp/config.json",
    "cp notes.txt .",
    "ls .doggo-stack",
  ])
    assert.equal(decided(shell(command), at), null, command);
});

test("AC-3: the commands that are a person's are denied to the agent, however the runtime is called", (t) => {
  const at = context(t);
  for (const command of [
    "node .doggo-stack/bin/doggo-stack.mjs story approve S-001",
    'node "$CLAUDE_PROJECT_DIR/.doggo-stack/bin/doggo-stack.mjs" story signoff S-001 --note "AC-3=ok"',
    "doggo-stack story unblock S-001",
    "script -q /dev/null doggo-stack gate approve",
    'script -qc "doggo-stack gate approve" /dev/null',
    "npx doggo-stack gate baseline",
  ]) {
    const verdict = judge(shell(command), at);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /a person's to run, in their own terminal/);
  }
  for (const command of [
    "node .doggo-stack/bin/doggo-stack.mjs next --json",
    "node .doggo-stack/bin/doggo-stack.mjs gate",
    "node .doggo-stack/bin/doggo-stack.mjs story start S-001 --loop",
    'node .doggo-stack/bin/doggo-stack.mjs story block S-001 --reason "x" --do "y"',
    "node .doggo-stack/bin/doggo-stack.mjs uninstall --dry-run",
  ])
    assert.equal(decided(shell(command), at), null, command);
  assert.equal(decided(shell("node .doggo-stack/bin/doggo-stack.mjs uninstall --yes"), at), "ask");
});

test("AC-3: a story's status, approval and record are the CLI's, and an approved story's criteria are locked", (t) => {
  const at = context(t, {}, { [STORY]: approved });
  const deny = (call: ToolCall, pattern: RegExp, where = at) => {
    const verdict = judge(call, where);
    assert.equal(verdict?.decision, "deny");
    assert.match(verdict?.reason ?? "", pattern);
  };
  deny(
    edit(STORY, "status: Approved", "status: Done"),
    /node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001/,
  );
  deny(
    edit(STORY, `date: "2026-12-11"`, `date: "2026-12-12"`),
    /node \.doggo-stack\/bin\/doggo-stack\.mjs story done S-001/,
  );
  deny(write(STORY, setRecord(approved, STORY, "Done on 2026-12-11.")), /written by the CLI/);
  deny(edit(STORY, "| test |", "| manual |"), /locked by its approval of 2026-12-11.*story approve S-001/);
  deny(edit(STORY, "A known email", "Any email"), /locked/);
  assert.equal(decided(edit(STORY, "Nothing yet.", "Built on 2026-12-11."), at), null, "the notes stay open");
  assert.equal(decided(edit(STORY, "priority: 1", "priority: 2"), at), null, "so does the priority");

  const open = context(t, {}, { [STORY]: draft });
  assert.equal(decided(edit(STORY, "| test |", "| manual |"), open), null, "a Draft story's criteria are open");
  deny(edit(STORY, "status: Draft", "status: Approved"), /story approve/, open);
  assert.equal(decided(write("docs/stories/S-002-next.md", storyText({ id: "S-002" })), open), null);
  const forged = judge(write("docs/stories/S-002-next.md", storyText({ id: "S-002", status: "Approved" })), open);
  assert.equal(forged?.decision, "deny");
  assert.match(forged?.reason ?? "", /starts in Draft/);
  assert.equal(decided(edit(STORY, "not there", "x"), open), null, "an edit that cannot apply is the agent's to fail");
  // An edit that leaves a story unreadable is refused, so that the edit after it cannot write a status unseen (S-065).
  deny(
    edit(STORY, "status: Approved", "status: Approved\nstatus: Done"),
    /leaves docs\/stories\/S-001-[^ ]* unreadable as a story/,
  );
  deny(edit(STORY, "status: Draft", "status: Nonsense"), /unreadable as a story/, open);
});

// ---------------------------------------------------------------- AC-4: the approval list, and reading the command

test("AC-4: the never list is denied, and the command is read rather than matched from its start", (t) => {
  const at = context(t);
  for (const command of [
    "gh pr merge 12 --squash",
    "gh api -X PUT repos/o/r/pulls/12/merge",
    "git push --force",
    "git push -fu origin feature",
    "git push origin +feature",
    "git push --force-with-lease origin feature",
    "git -C . push origin main",
    "git -c push.default=current push origin master",
    "git push origin HEAD:main",
    "git push origin feature:refs/heads/main",
    "git push --all",
    "cd app && git push origin main",
    "bash -c 'git push origin main'",
    "echo $(git push --force)",
    "sudo -u ci env A=1 git push -f",
  ]) {
    const verdict = judge(shell(command), at);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /never the agent's to do/);
  }
  // The rules rendered for the agent match from the start, so these get past them, and not past the guard.
  const prefixes = RULES["push-default-branch"].commands.map((pattern) => pattern.split("*")[0] as string);
  assert.ok(!prefixes.some((prefix) => "git -C . push origin main".startsWith(prefix)));
  for (const command of ["git push origin feature", "git push -u origin feature", "git status", "git log --all"])
    assert.equal(decided(shell(command), at), null, command);
  const onMain = context(t, { branches: () => ({ current: "main", defaults: ["main"] }) });
  assert.equal(decided(shell("git push"), onMain), "deny", "the current branch, when it is the default");
  assert.equal(decided(shell("git push origin HEAD"), onMain), "deny");
  const trunk = context(t, { branches: () => ({ current: "feature", defaults: ["trunk", "main", "master"] }) });
  assert.equal(decided(shell("git push origin trunk"), trunk), "deny", "the remote's own default branch");
});

test("AC-4: a command on the approval list is asked about, and its everyday cousins are not", (t) => {
  const at = context(t);
  const asks = [
    "rm -rf build",
    "rm -r -f build",
    "rm --recursive build",
    "xargs rm -rf < list.txt",
    "find . -name '*.tmp' -exec rm -rf {} +",
    "find . -name '*.tmp' -delete",
    "git reset --hard HEAD~1",
    "git clean -fdx",
    "git branch -D old",
    "git push origin --delete old",
    "git push origin :old",
    "npm publish",
    "yarn npm publish",
    "firebase deploy --only hosting",
    "vercel --prod",
    "kubectl apply -f k8s/",
    "terraform apply -auto-approve",
    "pulumi destroy",
    "npx prisma migrate reset --force",
    "rails db:drop",
    'psql -c "DROP TABLE users"',
    'echo "truncate table users" | psql',
    "npm install left-pad",
    "npm i -D vitest",
    "pnpm add zod",
    "yarn add react",
    "pip install requests",
    "uv add httpx",
    "cargo add serde",
    "go get example.com/x",
  ];
  for (const command of asks) {
    const verdict = judge(shell(command), at);
    assert.equal(verdict?.decision, "ask", command);
    assert.match(verdict?.reason ?? "", /needs a person's approval first/, command);
  }
  for (const command of [
    "rm build/out.txt",
    "git reset HEAD~1",
    "git clean -n",
    "git branch -a",
    "npm install",
    "npm ci",
    "npm test",
    "npm i -g some-cli",
    "pip install -r requirements.txt",
    "yarn",
    "git commit -m 'drop table support from the importer'",
    "grep -r 'DROP TABLE' migrations",
    "vercel env pull",
  ])
    assert.equal(decided(shell(command), at), null, command);
});

test("AC-4: an edit to config, CI, the agent's settings or the dependencies is asked about", (t) => {
  const pkg = `${JSON.stringify({ name: "app", scripts: { test: "node --test" }, dependencies: { a: "1.0.0" } }, null, 2)}\n`;
  const at = context(t, {}, { "package.json": pkg });
  for (const call of [
    edit(".doggo-stack/config.json", "a", "b"),
    write(".github/workflows/ci.yml"),
    write(".gitlab-ci.yml"),
    edit(".claude/settings.json", "a", "b"),
    write(".claude/settings.local.json"),
    edit("package.json", '"a": "1.0.0"', '"a": "2.0.0"'),
    edit("package.json", '"test": "node --test"', '"test": "node --test"\n  },\n  "devDependencies": {\n    "b": "1"'),
    write("package-lock.json"),
    write("requirements.txt"),
    write("go.mod"),
    shell("echo '{}' > .claude/settings.json"),
    shell("rm -rf .claude"),
    shell("node .doggo-stack/bin/doggo-stack.mjs init --yes"),
  ])
    assert.equal(decided(call, at), "ask", JSON.stringify(call));
  assert.equal(decided(edit("package.json", '"node --test"', '"node --test --watch"'), at), null, "scripts are not");
  assert.equal(decided(write("src/app.ts"), at), null);
  assert.equal(decided(write("docs/memory/LEARNINGS.md"), at), null);
});

// ---------------------------------------------------------------- AC-5 and AC-6

test("AC-5: a verdict only denies or asks, with a reason; the agent's answer never rewrites the call", (t) => {
  const verdict = judge(shell("rm -rf build"), context(t));
  assert.deepEqual(Object.keys(verdict ?? {}).sort(), ["decision", "reason"]);
  const answer = JSON.parse(claudeCode.answer({ decision: "ask", reason: "why" }));
  assert.deepEqual(answer, {
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "why" },
  });
  assert.ok(!JSON.stringify(answer).includes("updatedInput"));
});

test("AC-6: in unattended mode what would be asked is denied, with the reason and the block command", (t) => {
  const at = context(t, { mode: "unattended", story: "S-004" });
  const verdict = judge(shell("rm -rf build"), at);
  assert.equal(verdict?.decision, "deny");
  assert.match(verdict?.reason ?? "", /^A recursive delete needs a person's approval, and this run is unattended/);
  assert.match(verdict?.reason ?? "", /node \.doggo-stack\/bin\/doggo-stack\.mjs story block S-004 --reason/);
  assert.equal(decided(edit(".claude/settings.json", "a", "b"), at), "deny");
  assert.equal(decided(shell("gh pr merge 1"), at), "deny", "the never list stays denied");
  assert.equal(decided(shell("npm test"), at), null, "and nothing else changes");
  const unknown = judge(shell("rm -rf build"), context(t, { mode: "unknown" }));
  assert.equal(unknown?.decision, "deny");
  assert.match(unknown?.reason ?? "", /cannot be read/);
});

test("the policy decides: a rule moved to never is denied, and a rule taken off the lists is not asked about", (t) => {
  const policy = { ...POLICY_DEFAULTS, never: [...POLICY_DEFAULTS.never, "deploy" as const] };
  policy.approval = POLICY_DEFAULTS.approval.filter((id) => id !== "deploy" && id !== "dependencies");
  const at = context(t, { policy });
  assert.equal(decided(shell("firebase deploy"), at), "deny");
  assert.equal(decided(shell("npm install left-pad"), at), null);
  assert.equal(decided(write(".doggo-stack/manifest.json"), at), "deny", "the records are not the policy's to drop");
});

test("the adapter reads Claude Code's tool calls, and leaves the rest alone", () => {
  const call = (tool_name: string, tool_input: object) => claudeCode.toolCall({ tool_name, tool_input, cwd: "/p" });
  assert.deepEqual(call("Bash", { command: "ls" }), { kind: "shell", command: "ls", cwd: "/p" });
  assert.deepEqual(call("Write", { file_path: "/p/a", content: "x" }), { kind: "write", path: "/p/a", content: "x" });
  assert.deepEqual(call("Edit", { file_path: "/p/a", old_string: "x", new_string: "y", replace_all: true }), {
    kind: "edit",
    path: "/p/a",
    edits: [{ old: "x", new: "y", all: true }],
  });
  assert.deepEqual(call("MultiEdit", { file_path: "/p/a", edits: [{ old_string: "x", new_string: "y" }] }), {
    kind: "edit",
    path: "/p/a",
    edits: [{ old: "x", new: "y", all: false }],
  });
  assert.deepEqual(call("NotebookEdit", { notebook_path: "/p/n.ipynb", new_source: "x" }), {
    kind: "change",
    path: "/p/n.ipynb",
  });
  assert.equal(call("Read", { file_path: "/p/a" }), null);
  assert.equal(call("Bash", {}), null);
  assert.equal(claudeCode.toolCall({ tool_name: "Bash" }), null);
});

// ---------------------------------------------------------------- S-038: the guard in an unattended run

const RUNTIME = "node .doggo-stack/bin/doggo-stack.mjs";

function run(extra: Partial<RunContext> = {}): RunContext {
  return {
    permissionMode: "acceptEdits",
    refusingModes: ["acceptEdits", "bypassPermissions"],
    loopMode: "hitl",
    next: () => "implement",
    armedFromSession: () => null,
    ...extra,
  };
}

test("S-038 AC-1: in an unattended run the agent's loop pause is denied unless next says stop or finished", (t) => {
  for (const command of [`${RUNTIME} loop pause`, "doggo-stack loop pause"]) {
    const going = judge(shell(command), context(t, { mode: "unattended", run: run() }));
    assert.equal(going?.decision, "deny");
    assert.match(
      going?.reason ?? "",
      /^In an unattended run the agent disarms the loop only when `node \.doggo-stack\/bin\/doggo-stack\.mjs next` says stop or finished, .* It says implement now: do that\.$/,
    );
    for (const next of ["stop", "finished"])
      assert.equal(decided(shell(command), context(t, { mode: "unattended", run: run({ next: () => next }) })), null);
  }
  // A person is there in human in the loop mode, and what next says cannot always be worked out.
  assert.equal(decided(shell(`${RUNTIME} loop pause`), context(t, { mode: "hitl", run: run() })), null);
  assert.equal(
    decided(shell(`${RUNTIME} loop pause`), context(t, { mode: "unattended", run: run({ next: () => null }) })),
    null,
  );
});

test("S-038 AC-2: a second arming from the session that armed an unattended run is denied", (t) => {
  const armed = run({ armedFromSession: () => "2026-12-11T09:00:00.000Z" });
  for (const command of [`${RUNTIME} story start S-002 --loop`, `${RUNTIME} story start S-002 --loop --mode hitl`]) {
    const verdict = judge(shell(command), context(t, { run: armed }));
    assert.equal(verdict?.decision, "deny");
    assert.match(verdict?.reason ?? "", /^This session armed an unattended run at 2026-12-11T09:00:00\.000Z, /);
  }
  assert.equal(decided(shell(`${RUNTIME} story start S-002 --loop`), context(t, { run: run() })), null);
  // Starting a story that a loop moves on to is not an arming.
  assert.equal(decided(shell(`${RUNTIME} story start S-002`), context(t, { mode: "unattended", run: armed })), null);
  assert.ok(armsLoop(shell(`cd sub && ${RUNTIME} story start S-002 --loop --mode=unattended`)));
  assert.ok(!armsLoop(shell(`${RUNTIME} story start S-002`)));
  assert.ok(!armsLoop(write("notes.md", "doggo-stack story start S-002 --loop")));
});

test("S-038 AC-3: every git push is denied in an unattended run, and from the session that armed one", (t) => {
  for (const command of ["git push", "git push origin feature", "git push -u origin HEAD:feature", "git push --tags"]) {
    const verdict = judge(shell(command), context(t, { mode: "unattended", run: run() }));
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /^Nothing is pushed in an unattended run, to any branch/);
    const after = run({ armedFromSession: () => "2026-12-11T09:00:00.000Z" });
    assert.equal(decided(shell(command), context(t, { mode: "hitl", run: after })), "deny", command);
  }
  assert.equal(decided(shell("git push origin feature"), context(t, { mode: "hitl", run: run() })), null);
});

test("S-038 AC-4: an unattended loop is armed only in a permission mode in which the refusals were seen to hold", (t) => {
  const arming = shell(`${RUNTIME} story start S-001 --loop --mode unattended`);
  for (const permissionMode of ["acceptEdits", "bypassPermissions"])
    assert.equal(decided(arming, context(t, { run: run({ permissionMode }) })), null, permissionMode);
  for (const permissionMode of ["default", "plan", "auto", "dontAsk"]) {
    const verdict = judge(arming, context(t, { run: run({ permissionMode }) }));
    assert.equal(verdict?.decision, "deny", permissionMode);
    assert.equal(
      verdict?.reason,
      "An unattended run is armed only in a permission mode in which DOGGO Stack's refusals were seen to hold: " +
        `acceptEdits, bypassPermissions. This session is in ${permissionMode}. A person starts the session in one of those modes.`,
    );
  }
  assert.match(
    judge(arming, context(t, { run: run({ permissionMode: null }) }))?.reason ?? "",
    /The agent did not say which mode this session is in\./,
  );
  // The config's mode is the arming's when it names none, and a loop with a person in it may start in any mode.
  const plain = shell(`${RUNTIME} story start S-001 --loop`);
  assert.equal(decided(plain, context(t, { run: run({ permissionMode: "default", loopMode: "unattended" }) })), "deny");
  assert.equal(decided(plain, context(t, { run: run({ permissionMode: "default" }) })), null);
  assert.equal(
    decided(
      shell(`${RUNTIME} story start S-001 --loop --mode=hitl`),
      context(t, { run: run({ permissionMode: "plan" }) }),
    ),
    null,
  );
});

test("S-038 AC-5: a denied call is given as the command, or the kind of change and its path", () => {
  assert.equal(callText(shell("git push origin main")), "git push origin main");
  assert.equal(callText(write("src/a.ts")), "write src/a.ts");
  assert.equal(callText(shell(`echo ${"x".repeat(600)}`)).length, 500);
});

// ---------------------------------------------------------------- S-040: the commit authorisation

const COMMIT = 'git add -A && git commit -m "S-001: Reset a password"';
const authorised = (commitOnDefaultBranch = false) => ({
  ...POLICY_DEFAULTS,
  standing: { commit: true, commitOnDefaultBranch },
});
const onBranch = (current: string | null) => () => ({ current, defaults: ["main", "master", "trunk"] });

test("S-040 AC-2: in an unattended run the guard lets through the commit next gives, with the authorisation on", (t) => {
  const at = context(t, { mode: "unattended", policy: authorised(), run: run({ next: () => "commit" }) });
  for (const command of [COMMIT, 'git commit -m "S-001: Reset a password"', "git -C . commit -am 'S-001: x'"])
    assert.equal(decided(shell(command), at), null, command);
  // On a default branch, with the second setting on too.
  const onDefault = { mode: "unattended" as const, run: run({ next: () => "commit" }), branches: onBranch("trunk") };
  assert.equal(decided(shell(COMMIT), context(t, { ...onDefault, policy: authorised(true) })), null);
  assert.equal(decided(shell(COMMIT), context(t, { ...onDefault, policy: authorised(false) })), "deny");
  // A person is there in human in the loop mode, and the agent asks before it commits.
  for (const policy of [POLICY_DEFAULTS, authorised()])
    assert.equal(decided(shell(COMMIT), context(t, { policy, run: run({ next: () => "build" }) })), null);
});

test("S-040 AC-3: in an unattended run the guard denies any other commit", (t) => {
  const deny = (command: string, extra: Partial<GuardContext>, reason: RegExp) => {
    const verdict = judge(shell(command), context(t, { mode: "unattended", policy: authorised(), ...extra }));
    assert.equal(verdict?.decision, "deny", command);
    assert.match(
      verdict?.reason ?? "",
      /^In an unattended run the agent commits only a story's work, with the command `node \.doggo-stack\/bin\/doggo-stack\.mjs next` gives once the story is Done\. /,
    );
    assert.match(verdict?.reason ?? "", reason, command);
  };
  const due = run({ next: () => "commit" });
  // Before Done.
  deny(
    COMMIT,
    { run: run({ next: () => "build" }) },
    /`node \.doggo-stack\/bin\/doggo-stack\.mjs next` says build now, not commit: do that\.$/,
  );
  deny(COMMIT, { run: run({ next: () => null }) }, /cannot be worked out now, so the commit waits\.$/);
  deny(COMMIT, {}, /cannot be worked out now/);
  // With the authorisation off.
  deny(COMMIT, { policy: POLICY_DEFAULTS, run: due }, /policy\.standing\.commit, is off, so a person commits: /);
  // On a branch the settings do not allow.
  deny(
    COMMIT,
    { run: due, branches: onBranch("main") },
    /\. The branch main is a default branch, and policy\.standing\.commitOnDefaultBranch is off\. Leave the work in the tree/,
  );
  deny(COMMIT, { run: due, branches: onBranch(null) }, /HEAD is on no branch, so a commit would be on none\./);
  // A commit the command does not give, even when it is due.
  deny("git commit --amend --no-edit", { run: due }, /`--amend` rewrites a commit that is there already/);
  deny("git commit -n -m x", { run: due }, /`--no-verify` skips the project's own commit checks/);
  deny("git commit --no-verify -m x", { run: due }, /`--no-verify`/);
  for (const sub of ["merge", "pull", "rebase", "cherry-pick", "revert", "am", "commit-tree"])
    deny(`git ${sub} other`, { run: due }, new RegExp(`\`git ${sub}\` makes commits of its own, so it is not run.$`));
  // None of these is a commit.
  for (const command of ["git add -A", "git status", "git log -1", "git diff --stat"])
    assert.equal(decided(shell(command), context(t, { mode: "unattended", run: run() })), null, command);
});

// ---------------------------------------------------------------- S-041: commit isolation

test("S-041 AC-2: the guard denies a commit that would hold a file that looks like a secret, and names it", (t) => {
  const at = context(
    t,
    { mode: "unattended", policy: authorised(), run: run({ next: () => "commit" }) },
    { ".env": "TOKEN=x\n", "keys/deploy.pem": "-\n", "src/a.js": "x\n" },
  );
  git(at.root, "init", "-q");
  const verdict = judge(shell(COMMIT), at);
  assert.equal(verdict?.decision, "deny");
  assert.match(
    verdict?.reason ?? "",
    /\. The work holds \.env, keys\/deploy\.pem, which match paths\.secrets, so it is not committed\. `node \.doggo-stack\/bin\/doggo-stack\.mjs next` says stop: disarm the loop, which blocks the story for a person, and report it\.$/,
  );
  // The project's own patterns, in place of the defaults.
  assert.equal(decided(shell(COMMIT), { ...at, secrets: ["private/**"] }), null);
  writeFiles(at.root, { "private/token.txt": "x\n" });
  assert.match(
    judge(shell(COMMIT), { ...at, secrets: ["private/**"] })?.reason ?? "",
    /holds private\/token\.txt, which matches/,
  );
});

// ---------------------------------------------------------------- S-065: what the review of the whole product found

test("S-065: a command that writes or removes a story file is denied, and one that reads it is not", (t) => {
  const at = context(t);
  for (const command of [
    "sed -i '' 's/^status: Approved$/status: Done/' docs/stories/S-001-x.md",
    "echo 'status: Done' >> docs/stories/S-001-x.md",
    "cat > docs/stories/S-002-y.md <<'EOF'\nid: S-002\nEOF",
    "cp /tmp/done.md docs/stories/S-001-x.md",
    "rm docs/stories/S-001-x.md",
    "rm -rf docs",
    "git rm docs/stories/S-001-x.md",
    "git rm -r --cached docs/stories",
    "git mv docs/stories/S-001-x.md docs/old.md",
    "git checkout -- docs/stories/S-001-x.md",
    "git checkout HEAD~1 docs/stories/S-001-x.md",
    "git checkout docs/stories/S-001-x.md",
    // A folder taken back takes the stories in it back too.
    "git restore .",
    "git checkout -- docs/stories",
    "git checkout HEAD -- docs",
    "git restore --source=HEAD~1 docs/stories/S-001-x.md",
  ]) {
    const verdict = judge(shell(command), at);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /^A command does not write or remove a story file/, command);
  }
  for (const command of [
    "cat docs/stories/S-001-x.md",
    "grep -n status docs/stories/S-001-x.md",
    "sed -n 1,5p docs/stories/S-001-x.md",
    // A file in the stories folder that is not a story.
    "cp /tmp/shot.png docs/stories/shot.png",
    "echo notes > docs/stories/notes.txt",
    "git checkout main",
    "git checkout -b feature",
    "git restore src/app.ts",
    "git restore --staged docs/stories/S-001-x.md",
    "git log -- docs/stories/S-001-x.md",
  ])
    assert.equal(decided(shell(command), at), null, command);
});

test("S-065: a command line that clears CLAUDECODE or the environment is denied, and one that only names it is not", (t) => {
  const at = context(t);
  for (const command of [
    "env -u CLAUDECODE script -q /dev/null node .doggo-stac?/bin/doggo-stac?.mjs story approve S-001",
    "printf 'y\\n' | script -q /dev/null env -i /usr/bin/node .doggo-stac?/bin/doggo-stac?.mjs story approve S-001",
    "env - node sign.mjs",
    "exec -c node sign.mjs",
    "unset CLAUDECODE; python3 sign.py",
    "CLAUDECODE= node sign.mjs",
    "export CLAUDECODE=0",
    `node -e "delete process.env.CLAUDECODE"`,
    `python3 -c "import os; os.environ.pop('CLAUDECODE')"`,
    "sudo env -i node sign.mjs",
    "nohup env -i node sign.mjs &",
    "timeout 10 env --ignore-environment node sign.mjs",
    "printf 'y\\n' | env -u X -i script -q /dev/null node .doggo-st*/bin/*.mjs story approve S-001",
    "env -C /tmp -i node sign.mjs",
    "env --ignore-e node sign.mjs",
    "perl -e '%ENV = (); exec @ARGV' node sign.mjs",
    `python3 -c "import os; os.environ.clear(); os.execvp('node', ['node', 'sign.mjs'])"`,
  ])
    assert.equal(decided(shell(command), at), "deny", command);
  for (const command of [
    "grep -rn CLAUDECODE src",
    "git grep CLAUDECODE",
    "printenv CLAUDECODE",
    "env | grep CLAUDECODE",
    "echo $CLAUDECODE",
    "env -u FOO node x.mjs",
    `git commit -m "respect CLAUDECODE"`,
    `node .doggo-stack/bin/doggo-stack.mjs handoff --step "S-004 waits" --first "the person runs story signoff S-004"`,
    `node .doggo-stack/bin/doggo-stack.mjs story block S-004 --reason "a person decides" --do "run doggo-stack story approve S-004"`,
    "node --test /home/someone/doggo-stack/test/e2e/story-approve.test.ts",
    `git commit -m "gate approve: a clearer question"`,
    // The words as text, not run.
    "echo env -i node x.mjs",
    "kubectl exec -c app web -- ls",
    "kubectl exec -it -c app web -- sh",
    `git commit -m "CLAUDECODE= in a shell no longer gets past the check"`,
    `gh pr create --title x --body "unset CLAUDECODE is refused"`,
  ])
    assert.equal(decided(shell(command), at), null, command);
  // Without the agent's mark in the context, nothing is judged by it.
  assert.equal(decided(shell("env -i node x.mjs"), context(t, { shellMark: undefined })), null);
});

test("S-065: the session that armed an unattended run commits, merges and rebases nothing once the run has ended", (t) => {
  const ended = context(t, { mode: "hitl", run: run({ armedFromSession: () => "2026-12-15T10:00:00.000Z" }) });
  for (const command of ["git commit -m wip", "git commit --amend --no-edit", "git merge feature", "git rebase main"]) {
    const verdict = judge(shell(command), ended);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /^This session ran an unattended run, so a person commits/, command);
  }
  // A session that armed none commits, with a person there.
  assert.equal(decided(shell("git commit -m wip"), context(t, { mode: "hitl", run: run() })), null);
});

test("S-065: the repository option of gh, an option written short, and git stash --all hide no rule", (t) => {
  const at = context(t);
  for (const command of ["gh -R o/r pr merge 12", "gh pr --repo o/r merge 12", "gh --repo=o/r pr merge 12"])
    assert.equal(decided(shell(command), at), decided(shell("gh pr merge 12"), at), command);
  assert.equal(decided(shell("gh -R o/r workflow run publish.yml"), at), decided(shell("gh workflow run x"), at));
  assert.notEqual(decided(shell("gh workflow run x"), at), null);
  assert.equal(decided(shell("gh -R o/r pr view 12"), at), null);
  const unattended = context(t, { mode: "unattended", policy: authorised(), run: run({ next: () => "commit" }) });
  for (const [command, reason] of [
    ["git commit --amen --no-edit", /`--amend` rewrites a commit/],
    ["git commit --am --no-edit", /`--amend` rewrites a commit/],
    ["git commit --no-verif -m x", /`--no-verify` skips/],
    ["git stash --all", /`git stash --all` takes the files git ignores out of the tree/],
    ["git stash push -a", /`git stash --all`/],
    ["git stash --a", /`git stash --all`/],
  ] as const) {
    const verdict = judge(shell(command), unattended);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", reason, command);
  }
  for (const [command, reason] of [
    ["HUSKY=0 git commit -m x", /`HUSKY=0` skips the project's own commit checks/],
    // Other hook managers' switches (the eighth review).
    ["LEFTHOOK=0 git commit -m x", /`LEFTHOOK=0` skips/],
    ["HUSKY_SKIP_HOOKS=1 git commit -m x", /`HUSKY_SKIP_HOOKS=1` skips/],
    ["SKIP_SIMPLE_GIT_HOOKS=1 git commit -m x", /`SKIP_SIMPLE_GIT_HOOKS=1` skips/],
    ["OVERCOMMIT_DISABLE=1 git commit -m x", /`OVERCOMMIT_DISABLE=1` skips/],
    ["SKIP=eslint,tests git commit -m x", /`SKIP=eslint,tests` skips/],
    ["git -c core.hooksPath=/dev/null commit -m x", /`core\.hooksPath` skips the project's own commit checks/],
    // Set in one call, it would hold for the plain commit of the next.
    ["git config core.hooksPath /dev/null", /`core\.hooksPath` skips/],
    ["git config set core.hooksPath /dev/null", /`core\.hooksPath` skips/],
    ["git config --local --add core.hooksPath x", /`core\.hooksPath` skips/],
    // A read on the same line does not let a setting through (S-065, the fourth review).
    ["git config --get core.hooksPath; git -c core.hooksPath=/dev/null commit -m x", /`core\.hooksPath` skips/],
    [
      "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x",
      /`core\.hooksPath`/,
    ],
    [`node -e "require('child_process').execSync('git config core.hooksPath x')"`, /`core\.hooksPath`/],
    ["git switch main && git add -A && git commit -m x", /A change of branch on the same line/],
    ["git checkout -b other && git commit -m x", /A change of branch on the same line/],
  ] as const) {
    const verdict = judge(shell(command), unattended);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", reason, command);
    assert.equal(decided(shell(command), context(t)), null, "a person is there in human in the loop mode");
  }
  for (const command of [
    "git config --get core.hooksPath",
    "git config core.hooksPath",
    "git config get core.hooksPath",
    "git config --unset core.hooksPath",
    "grep -n core.hooksPath .git/config",
    "git log -S core.hooksPath",
    "git switch other",
    "HUSKY=0 npm test",
  ])
    assert.doesNotMatch(judge(shell(command), unattended)?.reason ?? "", /skips|change of branch/, command);
  for (const command of ["git stash", "git stash -u", "git commit --no-edit -m x"])
    assert.doesNotMatch(judge(shell(command), unattended)?.reason ?? "", /stash --all|--amend|--no-verify/, command);
  assert.equal(decided(shell("git stash --all"), context(t)), null);
});

test("S-065: a person's command handed as text to another program to run is denied, and one written as text is not", (t) => {
  const at = context(t);
  const person = "node .doggo-stack/bin/doggo-stack.mjs story approve S-001";
  for (const command of [
    `tmux send-keys -t 0 "${person}" Enter`,
    `tmux new-window '${person}'`,
    `screen -S main -X stuff "${person}\n"`,
    `osascript -e 'tell application "Terminal" to do script "cd /p && ${person}"'`,
    `echo "${person}" | at now`,
    `ssh localhost "cd /p && ${person}"`,
    `tmux send-keys "npx doggo-stack gate approve" Enter`,
    `tmux send-keys "doggo-stack story --json signoff S-001 AC-2" Enter`,
    `tmux send-keys "doggo-stack@0.1.0 story set-aside S-001" Enter`,
    // The runtime's path as a word of another program's is not DOGGO Stack's own command (the fifth review).
    `tmux new-window -n .doggo-stack/bin/doggo-stack.mjs '${person}'`,
    // Quotes that split a word, which the shell that runs it joins.
    `tmux send-keys -t 1 'node .doggo-stack/bin/doggo-stack.mjs story ap''prove S-001' Enter`,
    `tmux send-keys -t 1 "node .doggo-stack/bin/doggo-stack.mjs story ap\\prove S-001" Enter`,
    // An alias of git's or gh's runs a shell command, and sed's e command does too.
    `git -c alias.x='!tmux send-keys -t 1 "${person}" Enter' x`,
    `git config alias.x '!tmux send-keys -t 1 "${person}" Enter'`,
    `gh alias set x --shell 'tmux send-keys -t 1 "${person}" Enter'`,
    `sed -n '1e ${person}' notes.txt`,
    // git and node run another program when told to, so they are not taken for text then (the sixth review).
    `GIT_EXTERNAL_DIFF='tmux send-keys -t 0 "${person}" Enter;:' git diff`,
    `git -c core.editor='tmux send-keys -t 0 "${person}" Enter;:' commit`,
    `git difftool -x 'tmux send-keys -t 0 "${person}" Enter;:'`,
    `git submodule foreach 'tmux send-keys -t 0 "${person}" Enter'`,
    `node --import='data:text/javascript,process.argv' .doggo-stack/bin/doggo-stack.mjs status "${person}"`,
    // Options of git's and gh's that name a program to run (the seventh review).
    `git fetch --upload-pack='tmux send-keys -t 0 "${person}" Enter' .`,
    `git push --receive-pack='tmux send-keys -t 0 "${person}" Enter' origin`,
    `git grep -O'tmux send-keys -t 0 "${person}" Enter;:' x`,
    `gh config set browser 'tmux send-keys -t 0 "${person}" Enter'`,
  ]) {
    const verdict = judge(shell(command), at);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(verdict?.reason ?? "", /does not hand one to another program to run/, command);
  }
  for (const command of [
    `echo "Run ${person} in your own terminal"`,
    `git commit -m "the founder runs ${person}"`,
    `gh pr create --title x --body "Then run ${person}."`,
    `grep -rn "doggo-stack story approve" docs`,
    `node .doggo-stack/bin/doggo-stack.mjs story block S-001 --reason "a person decides" --do "run ${person}"`,
    `tmux send-keys "node .doggo-stack/bin/doggo-stack.mjs story show S-001" Enter`,
    `tmux send-keys "doggo-stack story approver" Enter`,
    `printf '%s\\n' "Run ${person} in your own terminal" | tee docs/how-to-approve.md`,
  ])
    assert.equal(decided(shell(command), at), null, command);
});

test("S-065: in an unattended run a command handed to a program that runs it outside the agent's processes is denied", (t) => {
  const unattended = context(t, { mode: "unattended", policy: authorised(), run: run({ next: () => "build" }) });
  for (const command of [
    "tmux new-window 'npm test'",
    "tmux send-keys -t 1 y Enter",
    "tmux",
    "tmux ls",
    // tmux takes a part of a subcommand's name, and runs commands through hooks too.
    "tmux send-k -t 1 y Enter",
    "tmux set-hook -g after-new-window 'run make'",
    "screen -dmS x make",
    `osascript -e 'tell application "Terminal" to do script "make"'`,
    "echo make | at now",
    "ssh localhost make",
    "open -a Terminal run.command",
    "crontab jobs.txt",
    "systemd-run --user make",
    "zellij run -- make",
    "wezterm cli spawn -- make",
    "kitty @ launch make",
    "dtach -n /tmp/s make",
  ]) {
    const verdict = judge(shell(command), unattended);
    assert.equal(verdict?.decision, "deny", command);
    assert.match(
      verdict?.reason ?? "",
      /does not hand a command to a program that runs it outside its own processes/,
      command,
    );
    assert.equal(decided(shell(command), context(t)), null, `with a person there: ${command}`);
  }
  for (const command of ["open README.md", "npm test"])
    assert.doesNotMatch(judge(shell(command), unattended)?.reason ?? "", /outside its own processes/, command);
  // git's hooks and config, which could let the commit skip the project's checks.
  for (const call of [
    shell("chmod -x .git/hooks/pre-commit"),
    shell("rm .git/hooks/pre-commit"),
    shell("printf '[core]\\n\\thooksPath = /dev/null\\n' >> .git/config"),
    edit(".git/config", "[core]", "[core]\n\thooksPath = /dev/null"),
  ]) {
    const verdict = judge(call, unattended);
    assert.equal(verdict?.decision, "deny", JSON.stringify(call));
    assert.match(verdict?.reason ?? "", /does not change git's hooks or its config/);
  }
  assert.equal(decided(shell("chmod -x .git/hooks/pre-commit"), context(t)), null, "with a person there");
  // Taking a file back is not a change of branch.
  assert.doesNotMatch(
    judge(shell("git checkout -- src/app.ts && git commit -m x"), unattended)?.reason ?? "",
    /change of branch/,
  );
});
