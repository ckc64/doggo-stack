// The seam between DOGGO Stack and one coding agent (TD-17, TD-40).
//
// An adapter does four things: it detects its agent, reports what the agent can do, renders the content bundle
// into a plan of file operations, and translates the agent's hook names into neutral events.
// It never writes, records or removes anything. Core applies the plan, records it and reverses it,
// so install and uninstall behave the same for every agent.
import type { ToolCall, Verdict } from "./guard.ts";
import type { Finding } from "./health.ts";
import type { FileClass } from "./manifest.ts";
import type { MergeOp } from "./merge.ts";
import type { Permissions } from "./policy.ts";

// What an unattended run would meet in the agent, as far as the project's own settings show it (S-036).
export interface UnattendedView {
  // What the agent would still stop to ask about. A warning does not stop a run from starting: the run is refused
  // where the agent would have asked, since nobody answers.
  asks: { state: "ok" | "warning" | "note"; text: string }[];
  // What cannot be seen from the project.
  unseen: string[];
  // What DOGGO Stack recommends for a run with this agent.
  advice: string[];
}

// The events core knows about. Each adapter maps them to its agent's own names.
export type NeutralEvent = "session.start" | "tool.before" | "turn.stop";

// What DOGGO Stack wants installed, in terms no agent owns.
export interface Bundle {
  // Where the pinned runtime lives inside the project. Hook commands call it.
  runtime: string;
  rules: { name: string; content: string }[];
  skills: { name: string; files: { path: string; content: string }[] }[];
  // Subagents, one Markdown file each, such as the reviewer (S-026).
  agents: { name: string; content: string }[];
  // The events DOGGO Stack wants to be called for.
  hooks: NeutralEvent[];
  // The policy as permission rules, for the agent's own settings (S-029). Null when the policy cannot be known.
  permissions: Permissions | null;
}

// One step of a plan. `note` names the thing in a few words ("one hook entry"), and is shown before anything is written.
export type FileOp =
  | { kind: "file"; path: string; class: FileClass; content: string | Uint8Array; mode?: number; note: string }
  | { kind: "merge"; path: string; id: string; op: MergeOp; note: string };

// A step with the id of whoever asked for it: an adapter, or core itself.
export type TaggedOp = FileOp & { adapter: string };

export interface AgentSetup {
  // True when the project already holds files of this agent.
  found: boolean;
  paths: string[];
}

// Something DOGGO Stack relies on, and the lowest agent version known to have it (TD-40 item 6).
export interface Capability {
  // A short, fixed name, for tests and for the checks an unattended run will make (M3b).
  id: string;
  // What the agent can do, in a few words.
  name: string;
  // The lowest version on record as having it. Null when no record says: never a guess.
  since: string | null;
  // What DOGGO Stack uses it for, and what happens without it.
  use: string;
  without: string;
}

export interface Adapter {
  id: string;
  name: string;
  // The agent's own settings files. A story that changes one needs a person's confirmation at Done (TD-35 item 5).
  settings: string[];
  // The variable the agent sets in the environment of each shell it starts. A person's command refuses to run where it
  // is set, even at a terminal, and the guard refuses a command line that names it (S-065).
  shellMark: string;
  // Whether a process is the agent itself, by the name of its program and, for one that an interpreter such as node
  // runs, by its command line, which is asked for only then. A person's command refuses to run under it (S-065).
  agentProcess(program: string, commandLine: () => string | null): boolean;
  detect(root: string): AgentSetup;
  capabilities(): Capability[];
  // The installed agent's version. Null when the agent cannot be found, or does not say.
  version(): string | null;
  // What DOGGO Stack cannot count on with this agent, which doctor says (S-031).
  caveats: string[];
  render(bundle: Bundle): FileOp[];
  // What in the agent's own settings files in the project turns every hook off, which an unattended run refuses
  // (S-035). It only reads. Settings outside the project are not its to read.
  hooksOff(root: string): Finding[];
  // What an unattended run would meet in the agent, from its settings files in the project and the permission rules
  // DOGGO Stack renders. It only reads.
  unattendedView(root: string, permissions: Permissions): UnattendedView;
  translate(agentEvent: string): NeutralEvent | null;
  // The tool call in what the agent passes its hook before tool use. Null for a call the guard does not judge.
  toolCall(input: Record<string, unknown>): ToolCall | null;
  // The session, and the permission mode it is in, from what the agent passes its hooks. Null when not given. The
  // mode is named as a person chooses it, so that a refusal can name it.
  session(input: Record<string, unknown>): string | null;
  permissionMode(input: Record<string, unknown>): string | null;
  // The permission modes, by the names permissionMode gives, in which a real run saw a command on the approval list
  // refused. An unattended run is armed only in one of them (S-038, S-039).
  refusingModes: string[];
  // What that hook prints to give the agent the guard's verdict.
  answer(verdict: Verdict): string;
  // What the agent said last, from what it passes its hook at a stop. Null when that is not known.
  lastMessage(input: Record<string, unknown>): string | null;
  // What the stop hook prints to hold the stop back, with the reason the agent reads (S-030).
  holdStop(reason: string): string;
}
