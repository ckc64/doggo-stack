// The Claude Code adapter (TD-40). It knows where Claude Code keeps things and what it calls its events.
// It returns a plan and writes nothing: core applies the plan, records it and reverses it.

import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import type { Adapter, Bundle, FileOp, NeutralEvent, UnattendedView } from "../../core/adapter.ts";
import { readProjectFile, UnsafePathError } from "../../core/fsx.ts";
import type { ToolCall } from "../../core/guard.ts";
import { restoreCommand } from "../../core/health.ts";
import { dataOf } from "../../core/merge.ts";
import type { Permission } from "../../core/policy.ts";
import { CAPABILITIES, CAVEATS, installedVersion } from "./capabilities.ts";
import { modeName, refusingModes } from "./modes.ts";

const ID = "claude-code";

const EVENTS: Record<NeutralEvent, string> = {
  "session.start": "SessionStart",
  "tool.before": "PreToolUse",
  "turn.stop": "Stop",
};

// Files that show a project already uses Claude Code.
const OWN_PATHS = [".claude", ".claude/settings.json", ".claude/settings.local.json", "CLAUDE.md"];
const SETTINGS = [".claude/settings.json", ".claude/settings.local.json"];

// The tools the guard judges: the shell, and the ones that change files. Only these call it, so a read costs nothing.
const GUARDED_TOOLS = "Bash|Edit|Write|MultiEdit|NotebookEdit";

// A permission rule in Claude Code's own syntax. A path rule starting with one slash is relative to the project.
const ruleText = (permission: Permission, settings: string[]): string[] => {
  if (permission.kind === "command") return [`Bash(${permission.pattern})`];
  if (permission.kind === "path") return [`Edit(/${permission.pattern})`];
  return settings.map((path) => `Edit(/${path})`);
};

const RULE_NOTES = {
  deny: "a deny rule from the DOGGO Stack policy",
  ask: "an ask rule from the DOGGO Stack policy",
  allow: "an allow rule for the DOGGO Stack runtime",
};

// The policy as merged entries in the project's settings, one per rule. A rule is its own marker: a rule the person
// already has is left as theirs, and never taken out by uninstall.
function permissionOps(bundle: Bundle): FileOp[] {
  const ops: FileOp[] = [];
  if (!bundle.permissions) return ops;
  for (const list of ["deny", "ask", "allow"] as const) {
    const texts = [...new Set(bundle.permissions[list].flatMap((permission) => ruleText(permission, SETTINGS)))];
    for (const text of texts)
      ops.push({
        kind: "merge",
        path: ".claude/settings.json",
        id: `permission:${list}:${text}`,
        note: RULE_NOTES[list],
        op: { format: "json-array-entry", pointer: ["permissions", list], value: text, marker: JSON.stringify(text) },
      });
  }
  return ops;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

type Data = Record<string, unknown>;
const object = (value: unknown): Data | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Data) : null;
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

// The data in one of the project's settings files. Null when it is not there, or does not parse as an object: doctor
// reports the file that holds DOGGO Stack's entries.
function settingsData(root: string, path: string): Data | null {
  let content: Buffer | null;
  try {
    content = readProjectFile(root, path)?.content ?? null;
  } catch (error) {
    if (error instanceof UnsafePathError) return null;
    throw error;
  }
  return content === null ? null : object(dataOf(content.toString("utf8")));
}

// A setting as Claude Code would take it from the project's two files: the local one is read last, so its value wins.
function setting(files: { path: string; data: Data | null }[], read: (data: Data) => unknown) {
  let found: { path: string; value: unknown } | null = null;
  for (const file of files) {
    const value = file.data ? read(file.data) : undefined;
    if (value !== undefined) found = { path: file.path, value };
  }
  return found;
}

// The sandbox alone still asks before a command that no rule allows, seen on Claude Code 2.1.340 (F-57).
const SANDBOX_ON = '"sandbox": { "enabled": true, "autoAllowBashIfSandboxed": true } in .claude/settings.json';

export const claudeCode: Adapter = {
  id: ID,
  name: "Claude Code",
  settings: SETTINGS,
  // Claude Code sets it to 1 in every shell its Bash tool starts.
  shellMark: "CLAUDECODE",

  // The native program is named claude, as the editors' extensions run it too, and its own installer runs it through a
  // link named claude to a file named for its version. The one npm installs is a script named claude that node runs.
  agentProcess(program, commandLine) {
    if (program === "claude") return true;
    const words = (commandLine() ?? "").split(/\s+/).filter((word) => word !== "");
    const claude = (word: string | undefined) => word !== undefined && basename(word) === "claude";
    if (claude(words[0])) return true;
    const interpreter = [program, basename(words[0] ?? "")].some((name) => name === "node" || name === "bun");
    // ps joins the words with spaces, so a script's path with a space in it is read from its start on.
    const start = words.slice(1).findIndex((word) => !word.startsWith("-"));
    const script = start < 0 ? "" : words.slice(start + 1).join(" ");
    // The Agent SDK starts the copy it bundles, as its own cli.js.
    return (
      interpreter && (/(^|\/)claude(\s|$)/.test(script) || /@anthropic-ai\/claude-(code|agent-sdk)\//.test(script))
    );
  },

  detect(root) {
    const paths = OWN_PATHS.filter((path) => existsSync(join(root, path)));
    return { found: paths.length > 0, paths };
  },

  capabilities() {
    return CAPABILITIES;
  },

  version: installedVersion,
  caveats: CAVEATS,

  render(bundle) {
    const ops: FileOp[] = [];
    for (const rule of bundle.rules) {
      ops.push({
        kind: "file",
        path: `.claude/rules/${rule.name}.md`,
        class: "managed",
        content: rule.content,
        note: "rules that Claude Code loads by itself, so CLAUDE.md is not edited",
      });
    }
    for (const skill of bundle.skills) {
      for (const file of skill.files) {
        ops.push({
          kind: "file",
          path: `.claude/skills/${skill.name}/${file.path}`,
          class: "managed",
          content: file.content,
          note: `the ${skill.name} skill`,
        });
      }
    }
    for (const agent of bundle.agents) {
      ops.push({
        kind: "file",
        path: `.claude/agents/${agent.name}.md`,
        class: "managed",
        content: agent.content,
        note: `the ${agent.name} subagent`,
      });
    }
    for (const event of bundle.hooks) {
      const name = EVENTS[event];
      // The project folder comes from the agent, so the entry holds no path that exists on one machine only.
      const command = `node "$CLAUDE_PROJECT_DIR/${bundle.runtime}" hook ${ID} ${name}`;
      const entry = { hooks: [{ type: "command", command }] };
      ops.push({
        kind: "merge",
        path: ".claude/settings.json",
        id: `hook:${event}`,
        note: `one hook entry (${name}) that calls the DOGGO Stack runtime`,
        op: {
          format: "json-array-entry",
          pointer: ["hooks", name],
          value: event === "tool.before" ? { matcher: GUARDED_TOOLS, ...entry } : entry,
          // The runtime path is in the command, so the entry can be recognised without any record of it.
          marker: bundle.runtime,
        },
      });
    }
    ops.push(...permissionOps(bundle));
    return ops;
  },

  hooksOff(root) {
    return SETTINGS.filter((path) => settingsData(root, path)?.disableAllHooks === true).map((path) => ({
      text: `${path} turns every hook off with "disableAllHooks", DOGGO Stack's guard and stop gate included`,
      next: `Take "disableAllHooks" out of ${path}.`,
    }));
  },

  // What a session would still ask about, read from the project's settings alone. A session without a person at it
  // refuses what it would have asked (`--print`), so each is a place an unattended run is refused.
  unattendedView(root, permissions) {
    const files = SETTINGS.map((path) => ({ path, data: settingsData(root, path) }));
    const rules = (list: string) => files.flatMap((file) => strings(object(file.data?.permissions)?.[list]));
    const asks: UnattendedView["asks"] = [];

    const sandbox = setting(files, (data) => object(data.sandbox)?.enabled);
    const auto = setting(files, (data) => object(data.sandbox)?.autoAllowBashIfSandboxed);
    if (sandbox?.value !== true)
      asks.push({
        state: "warning",
        text:
          `the sandbox is off${sandbox ? ` in ${sandbox.path}` : ""}: Claude Code asks before a shell command that no ` +
          `allow rule covers, and nobody answers in an unattended run. Turn it on with ${SANDBOX_ON}`,
      });
    else if (auto?.value !== true)
      asks.push({
        state: "warning",
        text:
          `the sandbox is on in ${sandbox.path}, and ` +
          (auto
            ? `${auto.path} sets "autoAllowBashIfSandboxed" to ${JSON.stringify(auto.value)}`
            : '"autoAllowBashIfSandboxed" is not set in the project') +
          ", so Claude Code still asks before a shell command that no allow rule covers, and nobody answers in an " +
          `unattended run. Turn both on with ${SANDBOX_ON}`,
      });
    else
      asks.push({
        state: "ok",
        text: `the sandbox is on in ${sandbox.path}, so a shell command runs inside it without asking, unless a rule says otherwise`,
      });

    const held = new Set([...rules("deny"), ...rules("ask")]);
    const allowed = new Set(rules("allow"));
    for (const rule of [...new Set(permissions.allow.flatMap((permission) => ruleText(permission, SETTINGS)))]) {
      if (held.has(rule))
        asks.push({
          state: "warning",
          text: `DOGGO Stack's runtime is not allowed: ${rule} is a deny or ask rule in the project's settings too. Take it out of that list`,
        });
      else if (!allowed.has(rule))
        asks.push({
          state: "warning",
          text: `DOGGO Stack's runtime is not allowed: no allow rule ${rule} is in the project's settings, so its commands ask. Run "${restoreCommand(root, "init")}" to add it`,
        });
      else asks.push({ state: "ok", text: `DOGGO Stack's runtime is allowed by ${rule}, so its commands do not ask` });
    }

    const ask = new Set(rules("ask")).size;
    if (ask > 0)
      asks.push({
        state: "note",
        text:
          `${ask} ask ${ask === 1 ? "rule" : "rules"} in the project's settings: a command or an edit one names is asked ` +
          "about, so an unattended run is refused there. DOGGO Stack's own are there so that a run stops before such a command",
      });

    const mode = setting(files, (data) => object(data.permissions)?.defaultMode);
    return {
      asks,
      unseen: [
        "Claude Code's user and managed settings, which are outside the project: they can add allow, ask and deny rules, turn the sandbox off and turn every hook off",
        "the permission mode a session will use, which is chosen when it starts: in the default mode Claude Code asks " +
          "before each file edit, and acceptEdits lets edits inside the project go ahead" +
          (typeof mode?.value === "string"
            ? `. The project's settings start a session in ${mode.value} (${mode.path}), unless it is started in another`
            : ""),
      ],
      advice: [
        "Run with the sandbox on: it limits what a command can reach, which DOGGO Stack's guard and rules cannot promise",
        "For a headless run, give Claude Code a cap of its own as well, such as --max-budget-usd with --print, and a " +
          "time limit on the command that starts it: DOGGO Stack counts its limits at its next command or hook, not " +
          "in the middle of a long one",
        "Never use the bypass permission mode, bypassPermissions or --dangerously-skip-permissions: it lets through " +
          "what the ask rules keep for a person",
      ],
    };
  },

  translate(agentEvent) {
    const match = (Object.entries(EVENTS) as [NeutralEvent, string][]).find(([, name]) => name === agentEvent);
    return match ? match[0] : null;
  },

  toolCall(input): ToolCall | null {
    const tool = input.tool_input;
    if (typeof tool !== "object" || tool === null) return null;
    const field = (name: string) => text((tool as Record<string, unknown>)[name]);
    const path = field("file_path");
    switch (input.tool_name) {
      case "Bash": {
        const command = field("command");
        return command === null ? null : { kind: "shell", command, cwd: text(input.cwd) };
      }
      case "Write": {
        const content = field("content");
        return path === null || content === null ? null : { kind: "write", path, content };
      }
      case "Edit": {
        const [old, now] = [field("old_string"), field("new_string")];
        if (path === null || old === null || now === null) return null;
        const all = (tool as Record<string, unknown>).replace_all === true;
        return { kind: "edit", path, edits: [{ old, new: now, all }] };
      }
      case "MultiEdit": {
        const edits = (tool as Record<string, unknown>).edits;
        if (path === null || !Array.isArray(edits)) return null;
        const read = edits.map((edit: Record<string, unknown>) => ({
          old: text(edit?.old_string),
          new: text(edit?.new_string),
          all: edit?.replace_all === true,
        }));
        if (read.some((edit) => edit.old === null || edit.new === null)) return { kind: "change", path };
        return { kind: "edit", path, edits: read as { old: string; new: string; all: boolean }[] };
      }
      case "NotebookEdit": {
        const notebook = field("notebook_path");
        return notebook === null ? null : { kind: "change", path: notebook };
      }
      default:
        return null;
    }
  },

  lastMessage(input) {
    return text(input.last_assistant_message);
  },

  session(input) {
    return text(input.session_id);
  },

  // As a person chooses it: the hook input gives the manual mode as "default" (S-039).
  permissionMode(input) {
    const given = text(input.permission_mode);
    return given === null ? null : modeName(given);
  },

  // The modes in which a real run saw a command on the approval list refused (S-039).
  refusingModes: refusingModes(),

  // Claude Code's documented way to have Claude keep working at a stop: the reason is what it reads next. Unlike a
  // block, it is not shown to the person as a hook error (S-033). Claude Code's limit on continuations in a row stays
  // in force (TD-13).
  holdStop(reason) {
    return JSON.stringify({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: reason } });
  },

  // A decision on standard output, with exit code 0. The tool's input is never rewritten (TD-33).
  answer(verdict) {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: verdict.decision,
        permissionDecisionReason: verdict.reason,
      },
    });
  },
};
