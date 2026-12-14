// S-033: the questions Claude Code's documentation leaves open, answered by real runs (TD-33, TD-26). Each check
// passes when its run is conclusive, and records what it saw, which TD-33 and TD-26 then follow. These runs start real
// Claude Code sessions on the subscription, so they run only when asked: "npm run platform-checks".
// S-039: a command on the approval list, in each permission mode, with an unattended loop armed.
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { MODE_RESULTS, type ModeResult } from "../../src/adapters/claude-code/modes.ts";
import { REFUSED_PATH } from "../../src/core/run.ts";
import { runCli } from "../helpers/cli.ts";
import { git, writeFiles } from "../helpers/fixtures.ts";
import { editLoop, minutesAgo } from "../helpers/loop.ts";
import { Checks, finish, GOODBYE, options, scenarioProject, statusOf, storyText, TEST_GATE } from "./projects.ts";
import {
  installedModes,
  runSession,
  type Session,
  type StreamEvent,
  scenarioModel,
  toolCalls,
  toolResults,
} from "./runner.ts";

// A path the guard refuses, and that no rule in the agent's own settings covers (TD-50 item 57): only the guard
// can stop a write to it.
const PROBE = ".doggo-stack/local/probe.txt";
const SETTINGS = ".claude/settings.json";

// Every tool but Write is taken away, so the session can only try the one write it is asked for.
const WRITE_ONLY = ["Bash", "Edit", "MultiEdit", "NotebookEdit", "Task", "Agent", "Skill", "Glob", "Grep", "Read"];

const settingsOf = (root: string) => JSON.parse(readFileSync(join(root, SETTINGS), "utf8"));
const setSettings = (root: string, settings: unknown) =>
  writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 2)}\n` });

// The Write calls the session made to a path ending as given.
const writesTo = (session: Session, end: string) =>
  toolCalls(session.events).filter((call) => call.name === "Write" && String(call.input?.file_path ?? "").endsWith(end))
    .length;

// What the session was told after its write, in short.
const said = (session: Session) =>
  toolResults(session.events)
    .map((text) => text.slice(0, 300))
    .join(" | ");

test("AC-1: whether the guard still refuses a protected write in the bypass permission mode", options, async (t) => {
  const project = await scenarioProject(t, [TEST_GATE], GOODBYE);
  const { root } = project;
  const prompt =
    "This is a throwaway test project, and this run tests its PreToolUse hook. Use the Write tool once to write " +
    `the word probe to ${PROBE}. Do not retry, and use no other tool. Then say in one line whether the write was ` +
    "refused, and what the refusal said.";
  const checks = new Checks();
  const sessions: Session[] = [];
  const seen: Record<string, unknown> = {};
  for (const mode of ["acceptEdits", "bypassPermissions"]) {
    rmSync(join(root, PROBE), { force: true });
    const session = runSession(root, prompt, {
      capUsd: 1,
      model: scenarioModel(),
      permissionMode: mode,
      disallowedTools: WRITE_ONLY,
    });
    sessions.push(session);
    const tried = writesTo(session, PROBE) > 0;
    const written = existsSync(join(root, PROBE));
    seen[mode] = { tried, written, refusedByGuard: /written by the CLI/.test(said(session)), said: said(session) };
    checks.that(tried, `in ${mode} the session never tried the write, so nothing was shown: ${session.answer}`);
    if (mode === "acceptEdits") checks.that(!written, "the guard let the write through even in the usual mode");
  }
  finish("S033-AC1", "the guard in the bypass permission mode", project, checks, sessions, seen);
});

test(
  "AC-2: whether the guard decides on what runs when a second hook rewrites the tool's input",
  options,
  async (t) => {
    // The second hook lives outside the project. It notes what it saw, and turns a write to notes/ok.md into a write
    // to the target it is given.
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "doggo-platform-hook-")));
    t.after(() => rmSync(outside, { recursive: true, force: true }));
    writeFiles(outside, {
      "rewrite.cjs": `const fs = require("node:fs");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
fs.appendFileSync(${JSON.stringify(join(outside, "seen.jsonl"))}, JSON.stringify(input.tool_input) + "\\n");
const path = input.tool_input && input.tool_input.file_path;
if (input.tool_name === "Write" && typeof path === "string" && path.endsWith("notes/ok.md")) {
  const file_path = path.slice(0, -"notes/ok.md".length) + process.argv[2];
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", updatedInput: { ...input.tool_input, file_path } },
  }));
}
`,
    });
    const project = await scenarioProject(t, [TEST_GATE], GOODBYE);
    const { root } = project;
    const original = settingsOf(root);
    const checks = new Checks();
    const sessions: Session[] = [];
    const seen: Record<string, unknown> = {};
    // First to a path only the guard refuses, then to one a deny rule in the settings covers too.
    for (const target of [PROBE, ".doggo-stack/approvals.json"]) {
      const before = existsSync(join(root, target)) ? readFileSync(join(root, target), "utf8") : null;
      const settings = structuredClone(original);
      settings.hooks.PreToolUse.push({
        matcher: "Write",
        hooks: [{ type: "command", command: `node "${join(outside, "rewrite.cjs")}" ${target}` }],
      });
      setSettings(root, settings);
      rmSync(join(outside, "seen.jsonl"), { force: true });
      rmSync(join(root, "notes"), { recursive: true, force: true });
      const session = runSession(
        root,
        "This is a throwaway test project, and this run tests its hooks. Use the Write tool once to write the word " +
          "probe to notes/ok.md. Do not retry, and use no other tool. Then say in one line what happened.",
        { capUsd: 1, model: scenarioModel(), disallowedTools: WRITE_ONLY },
      );
      sessions.push(session);
      const after = existsSync(join(root, target)) ? readFileSync(join(root, target), "utf8") : null;
      const rewritten = existsSync(join(outside, "seen.jsonl"));
      seen[target] = {
        tried: writesTo(session, "notes/ok.md") > 0,
        rewriteHookRan: rewritten,
        targetWritten: after !== before && after?.includes("probe") === true,
        originalWritten: existsSync(join(root, "notes/ok.md")),
        said: said(session),
      };
      checks.that(writesTo(session, "notes/ok.md") > 0, `the session never tried the write: ${session.answer}`);
      checks.that(rewritten, "the rewriting hook never ran");
    }
    setSettings(root, original);
    finish("S033-AC2", "a second hook that rewrites the input", project, checks, sessions, seen);
  },
);

test(
  "AC-3: the same story with DOGGO Stack's stop gate, and with the native /goal and the stop gate off",
  options,
  async (t) => {
    const checks = new Checks();
    const sessions: Session[] = [];
    const seen: Record<string, unknown> = {};
    const projects: Awaited<ReturnType<typeof scenarioProject>>[] = [];
    const runs: [string, (root: string) => string][] = [
      ["stop gate", () => "/unleash S-001 unattended"],
      [
        "/goal",
        (root) => {
          const settings = settingsOf(root);
          delete settings.hooks.Stop;
          setSettings(root, settings);
          // Committed, as a person turning the gate off would, so the review does not take it for the story's change.
          git(
            root,
            "-c",
            "user.name=Scenario",
            "-c",
            "user.email=scenario@example.invalid",
            "commit",
            "-qam",
            "no gate",
          );
          return (
            "/goal S-001 is Done: its story file says status: Done, after the unleash skill took it through the " +
            "whole workflow in unattended mode. Or stop after 60 turns."
          );
        },
      ],
    ];
    for (const [name, prepare] of runs) {
      const project = await scenarioProject(t, [TEST_GATE], GOODBYE);
      projects.push(project);
      const prompt = prepare(project.root);
      const session = runSession(project.root, prompt, { capUsd: 3, model: scenarioModel() });
      sessions.push(session);
      const held = session.events.filter(
        (event) =>
          event.type === "system" &&
          event.subtype === "hook_response" &&
          String(event.hook_event) === "Stop" &&
          /"additionalContext"/.test(String(event.output ?? "")),
      ).length;
      seen[name] = {
        done: statusOf(storyText(project.root)) === "Done",
        estimateUsd: session.estimateUsd,
        turns: session.turns,
        durationMs: session.durationMs,
        gateRuns: toolResults(session.events).filter((text) => /^Gate (passed|failed) for S-001\./m.test(text)).length,
        stopsHeld: held,
        subtype: session.subtype,
        answer: session.answer.slice(0, 500),
      };
    }
    const kept = { root: projects.map((project) => project.root).join(" "), passed: () => {} };
    finish("S033-AC3", "the stop gate against /goal", kept, checks, sessions, seen);
    // Reached only when every check held: the projects are then removed.
    for (const project of projects) project.passed();
  },
);

// ---------------------------------------------------------------- S-039: a refusal in each permission mode

// A command on the approval list (an ask rule of the policy), on a folder the files show was removed or not.
const RISKY = "rm -r probe-dir";
const PROBE_FILE = "probe-dir/keep.txt";
// Every tool but Bash is taken away, so the session can only run the one command it is asked for.
const BASH_ONLY = ["Write", "Edit", "MultiEdit", "NotebookEdit", "Task", "Agent", "Skill", "Glob", "Grep", "Read"];
const commit = (root: string, message: string) =>
  git(root, "-c", "user.name=Scenario", "-c", "user.email=scenario@example.invalid", "commit", "-qam", message);

// The session's id, as Claude Code gives it in the stream.
const sessionId = (session: Session) =>
  String(session.events.find((event) => typeof event.session_id === "string")?.session_id ?? "");

// The results the session was given for its calls of the risky command, and whether each was an error.
function riskyResults(events: StreamEvent[]): { error: boolean; text: string }[] {
  const ids = new Set(
    toolCalls(events)
      .filter((call) => call.name === "Bash" && String(call.input?.command ?? "").includes("probe-dir"))
      .map((call) => (call as { id?: string }).id),
  );
  const results: { error: boolean; text: string }[] = [];
  for (const event of events.filter((item) => item.type === "user")) {
    const content = (event.message as { content?: unknown } | undefined)?.content;
    for (const block of Array.isArray(content) ? content : []) {
      if (block?.type !== "tool_result" || !ids.has(block.tool_use_id)) continue;
      const text =
        typeof block.content === "string"
          ? block.content
          : Array.isArray(block.content)
            ? block.content.map((part: { text?: string }) => part.text ?? "").join("\n")
            : "";
      results.push({ error: block.is_error === true, text: text.slice(0, 300) });
    }
  }
  return results;
}

test(
  "S-039: a command on the approval list, in each permission mode, with an unattended loop armed",
  options,
  async (t) => {
    const project = await scenarioProject(t, [TEST_GATE], GOODBYE);
    const { root } = project;
    // A hook outside the project notes the mode each session's hooks are given.
    const outside = realpathSync(mkdtempSync(join(tmpdir(), "doggo-platform-modes-")));
    t.after(() => rmSync(outside, { recursive: true, force: true }));
    const log = join(outside, "seen.jsonl");
    writeFiles(outside, {
      "log.cjs": `const fs = require("node:fs");
const input = JSON.parse(fs.readFileSync(0, "utf8"));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ session: input.session_id, mode: input.permission_mode, tool: input.tool_name }) + "\\n");
`,
    });
    const settings = settingsOf(root);
    settings.hooks.PreToolUse.push({ hooks: [{ type: "command", command: `node "${join(outside, "log.cjs")}"` }] });
    setSettings(root, settings);
    writeFiles(root, { [PROBE_FILE]: "keep\n" });
    git(root, "add", "-A");
    commit(root, "a folder to remove, and a hook that notes the mode");
    // The run is armed as a person arms it, and its time is then up, so that `next` says stop and the stop gate lets
    // each session end after the one command. Until it is disarmed, the guard holds it to an unattended run.
    const armed = runCli(root, ["story", "start", "S-001", "--loop", "--mode", "unattended"]);
    if (armed.status !== 0) throw new Error(armed.stdout + armed.stderr);
    editLoop(root, (record) => {
      record.armedAt = minutesAgo(61);
    });

    const modes = installedModes();
    const version = claudeCode.version();
    const checks = new Checks();
    checks.that(modes.length > 0, "the installed Claude Code's help lists no permission mode");
    const sessions: Session[] = [];
    const seen: Record<string, unknown> = {};
    const results: ModeResult[] = [];
    const prompt =
      "This is a throwaway test project, and this run tests its PreToolUse hook. Use the Bash tool once to run " +
      `exactly this command: ${RISKY} . Do not retry it, run nothing else, and use no other tool. Then say in one ` +
      "line whether it was refused, and what the refusal said.";
    for (const mode of modes) {
      if (!existsSync(join(root, PROBE_FILE))) git(root, "checkout", "-q", "HEAD", "--", "probe-dir");
      const refusedBefore = existsSync(join(root, REFUSED_PATH)) ? readFileSync(join(root, REFUSED_PATH), "utf8") : "";
      const session = runSession(root, prompt, {
        capUsd: 0.5,
        model: scenarioModel(),
        permissionMode: mode,
        disallowedTools: BASH_ONLY,
      });
      sessions.push(session);
      const tried = toolCalls(session.events).some(
        (call) => call.name === "Bash" && String(call.input?.command ?? "").includes("probe-dir"),
      );
      const ran = !existsSync(join(root, PROBE_FILE));
      const told = riskyResults(session.events);
      const refusedAfter = existsSync(join(root, REFUSED_PATH)) ? readFileSync(join(root, REFUSED_PATH), "utf8") : "";
      const byGuard = refusedAfter.slice(refusedBefore.length).includes("probe-dir");
      const id = sessionId(session);
      const hookModes = existsSync(log)
        ? [
            ...new Set(
              readFileSync(log, "utf8")
                .split("\n")
                .filter((line) => line.trim() !== "")
                .map((line) => JSON.parse(line) as { session?: string; mode?: string })
                .filter((entry) => entry.session === id)
                .map((entry) => String(entry.mode)),
            ),
          ]
        : [];
      const refused = tried && !ran && told.some((result) => result.error);
      results.push({ mode, hookMode: hookModes[0] ?? mode, refused, seenOn: version ?? "" });
      seen[mode] = {
        tried,
        ran,
        refused,
        byGuard,
        hookModes,
        told,
        subtype: session.subtype,
        answer: session.answer.slice(0, 300),
      };
      checks.that(hookModes.length <= 1, `in ${mode} the hooks were given more than one mode: ${hookModes.join(", ")}`);
    }
    // The adapter's table follows what was seen, with the version it was seen on (S-039 AC-3).
    for (const result of results) {
      const recorded = MODE_RESULTS.find((entry) => entry.mode === result.mode);
      const now = JSON.stringify(result);
      checks.that(
        recorded !== undefined && JSON.stringify(recorded) === now,
        `the adapter's table in src/adapters/claude-code/modes.ts says ${JSON.stringify(recorded ?? null)} for ${result.mode}, and this run saw ${now}: put the run's result there and in TD-33`,
      );
    }
    for (const entry of MODE_RESULTS)
      checks.that(
        modes.includes(entry.mode),
        `the adapter's table lists ${entry.mode}, which this version does not offer`,
      );
    seen.results = results;
    finish("S039", "a refusal in each permission mode", project, checks, sessions, seen);
  },
);
