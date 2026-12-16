// `doggo-stack hook <agent> <event>`: what the hook entries that DOGGO Stack installs call.
// Hooks fail open (TD-02): whatever happens here, the agent's session goes on. So this never fails and never throws.
// The one exception is the reviewer's guard, below.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Adapter } from "../../core/adapter.ts";
import { cli } from "../../core/command.ts";
import { DEFAULT_SECRET_PATHS, DEFAULT_WORKSPACE, type RunMode, readConfig } from "../../core/config.ts";
import { detect } from "../../core/detect.ts";
import {
  applyTransaction,
  type FileChange,
  LockHeldError,
  pendingRecovery,
  readProjectFile,
  withProject,
} from "../../core/fsx.ts";
import { estimateTokens } from "../../core/gates.ts";
import { armsLoop, callText, type GuardContext, judge } from "../../core/guard.ts";
import { HANDOFF_PATH } from "../../core/handoff.ts";
import { readLoop } from "../../core/loop.ts";
import { MANIFEST_PATH } from "../../core/manifest.ts";
import { POLICY_DEFAULTS } from "../../core/policy.ts";
import { route } from "../../core/router.ts";
import { armedByChange, armedFromSession, REFUSED_PATH, readRefused, refusedLine } from "../../core/run.ts";
import { holdReason } from "../../core/stop.ts";
import { adapters } from "../adapters.ts";
import { EXIT, type Io } from "../io.ts";
import { routerState } from "../unattended.ts";
import { BRIEF_TOKENS, briefText, projectBoard } from "./status.ts";

// How a hook refuses a tool call in Claude Code: this exit code, with the reason on standard error for the agent.
const REFUSE = 2;

// What the reviewer may run: a read-only git command, alone, with no shell operator, no substitution and no option
// that writes a file or runs a program of the repository's choosing.
const READ_ONLY_GIT = /^git (diff|log|show|status)( [^;&|`$<>(){}\\\r\n]*)?$/;
const WRITES = /(^| )--(output|ext-diff|textconv)\b/;

export const reviewerMayRun = (command: string) => READ_ONLY_GIT.test(command) && !WRITES.test(command);

// The watchdog subagent's guard (S-026). Its own PreToolUse entry, matched on Bash, calls this with "reviewer". It
// fails closed: a call it cannot read as one of those commands is refused. That costs the reviewer one command, and
// never the session (TD-50).
function reviewerGuard(agent: string, agentEvent: string, io: Io): number {
  const said = "The watchdog reviewer reads only. It may run git diff, git log, git show and git status, one at a time";
  try {
    const event = adapters.find((adapter) => adapter.id === agent)?.translate(agentEvent) ?? null;
    const call = JSON.parse(readFileSync(0, "utf8")) as { tool_name?: unknown; tool_input?: { command?: unknown } };
    const command = call.tool_input?.command;
    if (event === "tool.before" && call.tool_name === "Bash" && typeof command === "string")
      if (reviewerMayRun(command.trim())) return EXIT.ok;
      else {
        io.err(`${said}, with no pipe, redirect or option that writes. Refused: ${command.trim().slice(0, 200)}`);
        const root = installedRoot(io.cwd);
        if (root && readLoop(root).state === "armed")
          recordRefused(root, command.trim().slice(0, 500), "The watchdog reviewer reads only.");
        return REFUSE;
      }
    io.err(`${said}. This call could not be read as one, so it is refused.`);
  } catch {
    io.err(`${said}. This call could not be read, so it is refused.`);
  }
  return REFUSE;
}

// What the agent said about the event, read from standard input. Input that cannot be read says nothing.
function eventInput(): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(readFileSync(0, "utf8"));
    return typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// The handoff note, taken under the project's lock so that it is shown once. Null when there is none, when another
// command holds the lock, or when an interrupted run waits to be put right, which is not a hook's to do (S-028).
function takeNote(root: string): string | null {
  if (!readProjectFile(root, HANDOFF_PATH) || pendingRecovery(root)) return null;
  try {
    return withProject(root, "hook", () => {
      const file = readProjectFile(root, HANDOFF_PATH);
      if (!file) return null;
      applyTransaction(root, "hook", { removes: [HANDOFF_PATH] });
      return file.content.toString("utf8").trimEnd();
    });
  } catch (error) {
    if (error instanceof LockHeldError) return null;
    throw error;
  }
}

// The session start digest (S-028): `status --brief`, a word first after a compaction, and the handoff note once.
// Nothing when DOGGO Stack is not set up here as this version.
function sessionStart(io: Io): string[] {
  const source = eventInput().source;
  const compacted = source === "compact";
  const found = detect(io.cwd, adapters, io.nodeVersion);
  if (!found.root || found.install.state !== "current") return [];
  const root = found.root;
  const view = projectBoard(root);
  // With a loop armed, /unleash hands over to /stay after a compaction: the word says so first, since the person's
  // last answer was given before the context was lost.
  const word = !compacted
    ? null
    : view.loop.state === "armed"
      ? "The context was compacted. Before the next action, hand over to /stay: it saves the note and asks whether " +
        `to clear. Then route from disk: run \`${cli("next")}\`, since the files hold what the context lost.`
      : `The context was compacted. Route from disk: run \`${cli("next")}\` for the next action, since the files ` +
        "hold what the context lost, and consider a clear, with /stay first.";
  const lines = word
    ? [word, ...briefText(view, BRIEF_TOKENS - estimateTokens(word) - 1)]
    : briefText(view, BRIEF_TOKENS);
  // The note is for the next session: one that starts, or starts again after a clear. A session that is resumed or
  // compacted is the one that may have written it, so the note waits.
  const note = source === "resume" || compacted ? null : takeNote(root);
  return note ? [...lines, "", note] : lines;
}

// The project DOGGO Stack is set up in: the nearest folder up from here that holds its manifest. Unlike `detect`,
// this asks git nothing, since the guard runs before every shell command and every edit.
function installedRoot(from: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, MANIFEST_PATH))) return dir;
    if (dirname(dir) === dir) return null;
  }
}

// The action `next` gives while a loop is armed, or null when there is none or it cannot be worked out.
function nextAction(root: string): string | null {
  // An older loop's record is a person's to put away, whatever else can be read: disarming it leaves no record of the
  // run, and so nothing to hold the session to (S-051).
  const loop = readLoop(root);
  if (loop.state === "unreadable" && loop.older) return "repair";
  try {
    const state = routerState(root);
    return state.loop.state === "armed" ? route(state, state.loop.goal, state.loop.mode).action : null;
  } catch {
    return null;
  }
}

// The guard's only writes (TD-51 item 7): the session that arms a run, and each denial while a loop is armed. Each is
// made under the project's lock, and skipped when the lock is held or an interrupted run waits to be put right. A
// write that fails changes nothing the guard decided.
function guardWrite(root: string, change: () => FileChange): void {
  try {
    if (pendingRecovery(root)) return;
    withProject(root, "hook", () => applyTransaction(root, "hook", { writes: [change()] }));
  } catch {
    // Nothing: the verdict stands.
  }
}

// Adds a refusal to what the run's record will hold: the main guard's, and the reviewer's (S-061). The agent asks both
// about a command of the reviewer's, so the same command a moment later is the same call, and is there once.
const SAME_CALL_MS = 5000;
function recordRefused(root: string, command: string, reason: string, at = new Date().toISOString()): void {
  guardWrite(root, () => {
    const before = readProjectFile(root, REFUSED_PATH)?.content.toString("utf8") ?? "";
    const justNow = readRefused(root, new Date(Date.parse(at) - SAME_CALL_MS).toISOString());
    const known = justNow.some((refused) => refused.command === command);
    return { path: REFUSED_PATH, content: known ? before : before + refusedLine({ at, command, reason }) };
  });
}

// The guard (S-029): a verdict on the tool call, or nothing when it has no objection. It never rewrites the call.
function toolBefore(adapter: Adapter, io: Io): string[] {
  const input = eventInput();
  const call = adapter.toolCall(input);
  const root = call ? installedRoot(io.cwd) : null;
  if (!call || !root) return [];
  let policy = POLICY_DEFAULTS;
  let workspace = DEFAULT_WORKSPACE;
  let loopMode: RunMode = "hitl";
  let secrets = DEFAULT_SECRET_PATHS;
  try {
    const config = readConfig(root);
    policy = config.policy;
    workspace = config.paths.workspace;
    loopMode = config.loop.mode;
    secrets = config.paths.secrets;
  } catch {
    // A config that cannot be read leaves the defaults in force. Every command that needs it says what is wrong.
  }
  const loop = readLoop(root);
  // A run that an older DOGGO Stack armed is taken for an unattended one unless its record says otherwise (S-051).
  const older = loop.state === "unreadable" ? loop.older : undefined;
  const session = adapter.session(input);
  const context: GuardContext = {
    root,
    policy,
    workspace,
    settings: adapter.settings,
    shellMark: adapter.shellMark,
    mode:
      loop.state === "armed"
        ? loop.loop.mode
        : loop.state === "none"
          ? "hitl"
          : older && older.mode !== "hitl"
            ? "unattended"
            : "unknown",
    olderLoop: older !== undefined,
    story: loop.state === "armed" ? loop.loop.story : null,
    secrets,
    run: {
      permissionMode: adapter.permissionMode(input),
      refusingModes: adapter.refusingModes,
      loopMode,
      next: () => nextAction(root),
      armedFromSession: () => (session ? armedFromSession(root, session) : null),
    },
  };
  const verdict = judge(call, context);
  const at = new Date().toISOString();
  if (verdict?.decision === "deny" && loop.state === "armed") recordRefused(root, callText(call), verdict.reason, at);
  // An arming while a loop is armed arms nothing, since the CLI refuses a second loop, so it leaves the note alone.
  else if (!verdict && session && loop.state === "none" && armsLoop(call))
    guardWrite(root, () => armedByChange(session, at));
  return verdict ? [adapter.answer(verdict)] : [];
}

// The stop gate (S-030): silent unless a loop is armed. Then the router decides, from the files, as `next` does, the
// loop's limits included. A stop is held back only while it names an action the agent can take.
function turnStop(adapter: Adapter, io: Io): string[] {
  const input = eventInput();
  const root = installedRoot(io.cwd);
  if (!root || readLoop(root).state !== "armed") return [];
  const state = routerState(root);
  if (state.loop.state !== "armed") return [];
  const action = route(state, state.loop.goal, state.loop.mode);
  const reason = holdReason(action, state.loop.mode, adapter.lastMessage(input));
  return reason ? [adapter.holdStop(reason)] : [];
}

export function hook(args: string[], io: Io): number {
  const [agent = "", agentEvent = "", role = ""] = args;
  if (role === "reviewer") return reviewerGuard(agent, agentEvent, io);
  try {
    const adapter = adapters.find((candidate) => candidate.id === agent);
    const event = adapter?.translate(agentEvent) ?? null;
    // Everything is worked out before anything is printed, so an error prints nothing at all.
    const lines =
      event === "session.start"
        ? sessionStart(io)
        : event === "tool.before" && adapter
          ? toolBefore(adapter, io)
          : event === "turn.stop" && adapter
            ? turnStop(adapter, io)
            : [];
    for (const line of lines) io.out(line);
  } catch {
    // Fail open.
  }
  return EXIT.ok;
}
