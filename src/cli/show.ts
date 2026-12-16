// How a plan is printed. One line per path: what happens, where, whose it is, and why. Then the gates and the
// workspace that will be in force.

import { ApprovalsError, gatesHash, readApprovals } from "../core/approvals.ts";
import { CONFIG_PATH } from "../core/bundle.ts";
import { cli } from "../core/command.ts";
import { ConfigError, type Gate, type Proposal, parseConfig } from "../core/config.ts";
import { readProjectFile, UnsafePathError } from "../core/fsx.ts";
import type { LinterNote } from "../core/linters.ts";
import type { Action, Plan } from "../core/plan.ts";
import type { Io } from "./io.ts";

const WORDS: Record<Action, string> = {
  create: "create",
  replace: "replace",
  merge: "merge",
  unmerge: "unmerge",
  remove: "remove",
  migrate: "migrate",
  adopt: "record",
  keep: "ok",
  skip: "skip",
  collision: "STOP",
  absent: "absent",
};

const LEGEND: Record<string, string> = {
  managed: "DOGGO Stack's own files. DOGGO Stack updates and removes them, unless you change them.",
  seeded: "Created once, then yours. DOGGO Stack does not touch them again.",
  merged: "Your own file. DOGGO Stack adds its own entries and leaves the rest as it is.",
  state: "DOGGO Stack's own records. Only its commands write them.",
};

// Items that say the same of the same file, one after another, shown once with how many they are. The policy's
// permission rules are many entries in one file, and each would otherwise take a line (S-029).
export function grouped<T extends { action: string; path: string; class: string; note: string }>(
  items: T[],
): { item: T; count: number }[] {
  const groups: { item: T; count: number }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    const same = last && (["action", "path", "class", "note"] as const).every((key) => last.item[key] === item[key]);
    if (last && same) last.count += 1;
    else groups.push({ item, count: 1 });
  }
  return groups;
}

export const counted = (note: string, count: number) => (count > 1 ? `${note} (${count} entries)` : note);

export function showPlan(io: Io, plan: Plan): void {
  const width = Math.max(...plan.items.map((item) => item.path.length));
  io.out("");
  for (const { item, count } of grouped(plan.items)) {
    const copy = item.copy === undefined ? "" : `; this version's copy goes to ${item.copy}`;
    const note = `${counted(item.note, count)}${copy}`;
    io.out(`  ${WORDS[item.action].padEnd(7)} ${item.path.padEnd(width)}  ${item.class.padEnd(7)}  ${note}`);
  }
  io.out("");
  for (const [name, meaning] of Object.entries(LEGEND)) {
    if (plan.items.some((item) => item.class === name)) io.out(`  ${name.padEnd(7)}  ${meaning}`);
  }
  io.out("");
}

// Each linter or formatter that covers DOGGO Stack's files, with the lines that leave them out below it, as they are to
// be added (S-046). `lead` is what each note starts with.
export function showLinters(io: Io, notes: LinterNote[], lead = "  "): void {
  for (const { tool, text, lines } of notes) {
    io.out(`${lead}${tool}: ${text}`);
    for (const line of lines) io.out(`${" ".repeat(lead.length)}    ${line}`);
  }
}

// ---------------------------------------------------------------- gates and workspace (S-011)

// What will be in force once `init` is done: the gates and workspace it proposes, or those of a config already there.
export interface GateView {
  // "proposed": init writes the config with these. "config": a config is already there, and these are its own.
  source: "proposed" | "config";
  // Null when the config that is there cannot be read.
  gates: Gate[] | null;
  problem: string | null;
  // What the proposal found, when it has something to say.
  note: string | null;
  workspace: string | null;
  workspaceNote: string | null;
  approval: { state: "none" | "same" | "differs" | "unreadable"; date: string | null; why: string | null };
}

export function gateView(root: string, proposal: Proposal): GateView {
  const view: GateView = {
    source: "proposed",
    gates: proposal.gates,
    problem: null,
    note: proposal.gatesNote,
    workspace: proposal.workspace,
    workspaceNote: proposal.workspaceNote,
    approval: { state: "none", date: null, why: null },
  };
  let existing: { content: Buffer } | null = null;
  try {
    existing = readProjectFile(root, CONFIG_PATH);
  } catch (error) {
    if (!(error instanceof UnsafePathError)) throw error;
    Object.assign(view, { source: "config", gates: null, workspace: null, note: null, workspaceNote: null });
    view.problem = `${CONFIG_PATH} cannot be read: ${error.why}.`;
  }
  if (existing) {
    Object.assign(view, { source: "config", note: null, workspaceNote: null });
    try {
      const config = parseConfig(existing.content.toString("utf8"));
      view.gates = config.gates;
      view.workspace = config.paths.workspace;
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      Object.assign(view, { gates: null, workspace: null, problem: error.message });
    }
  }
  try {
    const record = readApprovals(root).gates;
    if (record) {
      const same = view.gates !== null && record.hash === gatesHash(view.gates);
      view.approval = { state: same ? "same" : "differs", date: record.date, why: null };
    }
  } catch (error) {
    if (!(error instanceof ApprovalsError || error instanceof UnsafePathError)) throw error;
    view.approval = { state: "unreadable", date: null, why: error.message };
  }
  return view;
}

// One line per gate, in columns: name, command, time limit.
export function gateLines(gates: Gate[]): string[] {
  const name = Math.max(...gates.map((gate) => gate.name.length));
  const command = Math.max(...gates.map((gate) => gate.command.length));
  return gates.map((gate) => {
    const line = `${gate.name.padEnd(name)}  ${gate.command.padEnd(command)}  time limit ${gate.timeoutMinutes} minutes`;
    // What runs a story's own tests is approved with the rest, so it is shown with the rest.
    return gate.files === undefined ? line : `${line}; a story's tests: ${gate.files}`;
  });
}

// How the gates get approved in this run of `init`: by confirming the plan, or not at all, and why not.
export type ApprovalRoute = "confirm" | "yes" | "no-terminal" | "agent-shell";

function approvalLine(view: GateView, route: ApprovalRoute): string {
  const { state, date, why } = view.approval;
  if (state === "same") return `Approved on ${date}.`;
  if (state === "differs")
    return `They differ from the gates approved on ${date}. Run "${cli("gate approve")}" in a terminal to see how, and to approve them.`;
  if (state === "unreadable") return why ?? "";
  if (route === "yes")
    return `With --yes they are written but not approved, because approving needs a person at a terminal. Run "${cli("gate approve")}" there.`;
  if (route === "agent-shell")
    return `Claude Code started this shell, so they are written but not approved. Run "${cli("gate approve")}" in a terminal of your own.`;
  if (route === "no-terminal")
    return `This is not a terminal, so they are written but not approved. Run "${cli("gate approve")}" in a terminal.`;
  return `Confirming this plan approves them. To change them later, edit ${CONFIG_PATH}, then run "${cli("gate approve")}" in a terminal.`;
}

export function showGates(io: Io, view: GateView, route: ApprovalRoute): void {
  const own = view.source === "config" ? ` in ${CONFIG_PATH}` : "";
  if (view.gates === null) io.out(`  Gates: ${view.problem}`);
  else if (view.gates.length === 0) {
    io.out(`  Gates${own}: none.${view.note ? ` ${view.note}` : ""}`);
    io.out(`  To add one, put it under "gates" in ${CONFIG_PATH}, then run "${cli("gate approve")}" in a terminal.`);
  } else {
    io.out(`  Gates${own}, the checks every story must pass, in the order they run:`);
    for (const line of gateLines(view.gates)) io.out(`    ${line}`);
    if (view.note) io.out(`  ${view.note}`);
    io.out(`  ${approvalLine(view, route)}`);
  }
  if (view.workspace !== null) {
    io.out("");
    io.out(
      view.source === "config"
        ? `  Workspace: ${view.workspace}, as set in ${CONFIG_PATH}. Stories go in ${view.workspace}/stories, and memory in ${view.workspace}/memory.`
        : `  Workspace: ${view.workspace}. Stories go in ${view.workspace}/stories, and memory in ${view.workspace}/memory.`,
    );
    if (view.workspaceNote) io.out(`  ${view.workspaceNote}`);
  }
  io.out("");
}
