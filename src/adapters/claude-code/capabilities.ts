// What DOGGO Stack uses of Claude Code, with the lowest version known to have each (S-031, TD-40 item 6).
// Each version is the earliest release whose entry in Claude Code's changelog adds the feature, or shows it already
// there. Where no entry says, it is the version a real session was seen to have it on, which TD-52 records, and
// otherwise null, and doctor says it is not on record: never a guess. TD-50 lists the changelog line behind each.

import { spawnSync } from "node:child_process";
import type { Capability } from "../../core/adapter.ts";

export const CAPABILITIES: Capability[] = [
  {
    id: "hooks",
    name: "hooks in the project settings, before tool use and at a stop",
    since: "1.0.38",
    use: "the guard and the stop gate",
    without: "no fast feedback on protected paths, and no automatic keep going. The CLI still checks Done",
  },
  {
    id: "hook-project-folder",
    name: "the project folder in hook commands ($CLAUDE_PROJECT_DIR)",
    since: "1.0.58",
    use: "finding the runtime from any folder of the project",
    without: "the hook commands cannot find the runtime, so no hook does anything",
  },
  {
    id: "hook-decision",
    name: "a hook's permission decision, deny or ask",
    since: "1.0.59",
    use: "the guard's answer",
    without: "the guard's answer is not heard. The permission rules still apply",
  },
  {
    id: "session-start",
    name: "the session start hook",
    since: "1.0.62",
    use: "the digest at the start of a session",
    without: "no digest when a session starts. The status command says the same",
  },
  {
    id: "stop-hold",
    name: "a stop hook that keeps the turn going, with what Claude reads next",
    since: "2.1.163",
    use: "the stop gate",
    without: "the loop goes on only as far as the skill carries it",
  },
  {
    id: "stop-message",
    name: "the last message, given to the stop hook",
    since: "2.1.47",
    use: "letting a stop through, in human in the loop mode, when the message asks the person something",
    without: "in human in the loop mode the stop gate lets every stop through",
  },
  {
    id: "skills",
    name: "skills in .claude/skills",
    since: "2.0.20",
    use: "the slash commands, such as /unleash and /watchdog",
    without: "no slash commands. The doggo-stack commands still work",
  },
  {
    id: "subagents",
    name: "subagents in .claude/agents",
    since: "1.0.60",
    use: "the watchdog, which reviews with a fresh context",
    without: "the review runs in the main session, so it is less independent",
  },
  {
    id: "subagent-hooks",
    name: "hooks in a subagent's front matter",
    since: "2.1.0",
    use: "keeping the watchdog to commands that only read",
    without: "the watchdog's shell commands are not checked",
  },
  {
    id: "rules",
    name: "rule files in .claude/rules",
    since: "2.0.64",
    use: "DOGGO Stack's rules, without editing CLAUDE.md",
    without: "the rules are not loaded",
  },
  {
    id: "permission-rules",
    name: "permission rules in the project settings, with an ask list and * anywhere in a rule",
    since: "2.1.0",
    use: "the policy, enforced by Claude Code itself",
    without: "only the guard enforces the policy",
  },
  {
    id: "hook-permission-mode",
    name: "the session's permission mode, given to the hook before tool use",
    since: "2.1.340",
    use: "arming an unattended run only in a mode where DOGGO Stack's refusals were seen to hold",
    without: "the mode cannot be told, so the guard refuses to arm an unattended run",
  },
];

// What Claude Code prints for "claude --version", such as "2.1.3 (Claude Code)". On Windows it may be claude.cmd,
// which only a shell finds. The command is fixed: nothing from outside goes into it.
export function installedVersion(): string | null {
  const options = { encoding: "utf8" as const, timeout: 5000, windowsHide: true };
  const result =
    process.platform === "win32"
      ? spawnSync("claude --version", { ...options, shell: true })
      : spawnSync("claude", ["--version"], options);
  if (result.status !== 0 || typeof result.stdout !== "string") return null;
  return /(\d+\.\d+\.\d+)/.exec(result.stdout)?.[1] ?? null;
}

export const CAVEATS = [
  "In Claude Code's bypass permission mode, version 2.1.340 still ran DOGGO Stack's guard and kept its refusals " +
    "(S-033). Other versions are not checked, so do not count on it. The CLI still checks Done.",
  "The guard judges a tool call as the model asked for it. When another hook rewrites the call, only the deny and " +
    "ask rules in the settings judge what runs (S-033).",
];
