// `doggo-stack status` (S-018): one board of every story, with its phase, what blocks it and what needs a person, and
// progress for each feature and for the project. `--brief` gives the session digest, in 300 tokens or less (TD-14),
// and `--json` the board in a versioned shape (TD-48 item 7). It only reads, as `next` does.

import { type Board, board, type Need, type Progress, type Row, readBoard } from "../../core/board.ts";
import { cli, cutText, givesCommand, named } from "../../core/command.ts";
import { type EvidenceRead, unusable } from "../../core/evidence.ts";
import { estimateTokens, GATE_SUMMARY_TOKENS } from "../../core/gates.ts";
import { goalText } from "../../core/loop.ts";
import type { Goal } from "../../core/router.ts";
import { RUN_PATH, type RunRead } from "../../core/run.ts";
import { EXIT, type Io, UsageError } from "../io.ts";
import { routerState } from "../unattended.ts";
import { nextJson } from "./next.ts";
import { findProject } from "./shared.ts";

// The JSON's version. A field is never removed or renamed, and no field changes its meaning, without raising it
// (TD-48 item 7). test/e2e/status.test.ts pins the fields that each number promises.
export const STATUS_SCHEMA = 1;
// The digest's budget, the same as the gate's summary (TD-14).
export const BRIEF_TOKENS = GATE_SUMMARY_TOKENS;

const LABEL = named("status");

function statusArgs(args: string[]): { brief: boolean; json: boolean } {
  const given = new Set<string>();
  for (const arg of args) {
    if (arg !== "--brief" && arg !== "--json") {
      const name = arg.split("=")[0] as string;
      if (name === "--brief" || name === "--json") throw new UsageError(`${LABEL}: ${name} takes no value.`);
      throw new UsageError(`${LABEL}: unknown option "${arg}". It takes: --brief, --json.`);
    }
    if (given.has(arg)) throw new UsageError(`${LABEL}: ${arg} is given twice.`);
    given.add(arg);
  }
  if (given.size === 2) throw new UsageError(`${LABEL}: give --brief or --json, not both.`);
  return { brief: given.has("--brief"), json: given.has("--json") };
}

const goalName = (goal: Goal) => (goal.kind === "story" ? goal.story : goal.kind === "feature" ? goal.feature : null);

// ---------------------------------------------------------------- text

const clip = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 3)}...` : text);

const percent = (progress: Progress) => (progress.total === 0 ? 0 : Math.floor((progress.done / progress.total) * 100));

export function progressText(progress: Progress): string {
  const unit =
    progress.by === "points" ? (progress.total === 1 ? "point" : "points") : progress.total === 1 ? "story" : "stories";
  return `${progress.done} of ${progress.total} ${unit} Done (${percent(progress)}%)`;
}

// A sentence's end, once: a reason or a clipped text may end in a period already.
const ended = (text: string) => (text.endsWith(".") ? text : `${text}.`);

// How the last run ended, and where its record is, while no loop is armed (S-037).
function lastRunText(last: RunRead): string {
  if (last.state === "none") return "";
  if (last.state === "unreadable") {
    const again = last.older ? `. Arming a run with "${cli("story start <id> --loop")}" makes a new one` : "";
    return `. The last run's record, ${RUN_PATH}, ${unusable(last)}${again}`;
  }
  const why = last.run.why.endsWith(".") ? last.run.why : `${last.run.why}.`;
  return `. The last run ended ${last.run.exit} at ${last.run.endedAt}: ${why} Its record is in ${RUN_PATH}`;
}

const needText = (need: Need) =>
  `${need.story ? `${need.story}: ` : ""}${need.do}${need.command ? ` Run: ${need.command}` : ""}`;

// `restart` is true while a story waits to be started again, since no gate runs before that.
function gateText(read: EvidenceRead, restart: boolean): string {
  if (read.state === "missing") return "not run yet";
  if (read.state === "unreadable")
    return `its record ${unusable(read)}${read.older && !restart ? `. Run "${cli("gate")}" for a new one` : ""}`;
  const { outcome, at, detail } = read.evidence;
  const checks = Array.isArray(detail.checks) ? (detail.checks as { name?: unknown; result?: unknown }[]) : [];
  const failed = checks.find((check) => check.result === "fail")?.name;
  const said =
    outcome === "pass"
      ? "passed"
      : outcome === "not-run"
        ? "ran no checks"
        : `failed${typeof failed === "string" ? ` at ${failed}` : ""}`;
  const freshness = read.state === "current" ? "on the code as it is" : "on code that has changed since";
  return `${said}, ${freshness}, at ${at}`;
}

function loopText(loop: Board["loop"], last: RunRead = { state: "none" }): string {
  if (loop.state === "none") return `none armed${lastRunText(last)}`;
  if (loop.state === "unreadable") return `its record ${unusable(loop)}`;
  const on = loop.story ? `, on ${loop.story}` : "";
  const stopped = loop.stopped ? `. Stopped: ${loop.stopped.reason}` : "";
  return `armed in ${loop.mode} mode, with the goal ${goalText(loop.goal)}${on}${stopped}`;
}

const nextLine = (next: Board["next"]) =>
  `Next: ${next.action}${next.story ? ` ${next.story}` : ""}, by ${next.who === "agent" ? "the agent" : "a person"}.` +
  `${next.command ? ` Run: ${next.command}` : ""}`;

// One story's line. The title and the feature take the width of the longest, the title at most 48 characters.
function rowLine(row: Row, widths: { id: number; title: number; feature: number }): string {
  const { id, title, feature } = row.story;
  const marks = [row.started ? "started" : "", row.blocked ? "BLOCKED" : "", row.needs ? "needs you" : ""]
    .filter(Boolean)
    .join(", ");
  const cells = [id.padEnd(widths.id), row.phase.padEnd(8), clip(title, 48).padEnd(widths.title)];
  if (widths.feature > 0) cells.push((feature ?? "").padEnd(widths.feature));
  return `  ${[...cells, marks].join("  ")}`.trimEnd();
}

export function boardText(view: Board): string[] {
  const lines: string[] = [];
  const done = view.rows.filter((row) => row.phase === "done").length;
  lines.push(
    view.rows.length === 0
      ? "No stories yet."
      : `${view.rows.length} ${view.rows.length === 1 ? "story" : "stories"}, ${done} Done.`,
  );
  if (view.broken) lines.push(`A story file does not read, so it is not counted: ${view.broken.why}`);
  if (view.rows.length > 0) {
    const widest = (cell: (row: Row) => string) => Math.max(...view.rows.map((row) => cell(row).length));
    const widths = {
      id: widest((row) => row.story.id),
      title: widest((row) => clip(row.story.title, 48)),
      feature: widest((row) => row.story.feature ?? ""),
    };
    lines.push("");
    for (const row of view.rows) lines.push(rowLine(row, widths));
  }
  lines.push("", view.needs.length === 0 ? "Nothing needs you now." : "Needs you:");
  for (const need of view.needs) lines.push(`  - ${needText(need)}`);
  if (view.rows.length > 0) {
    lines.push("", "Progress:");
    const scopes = [...view.progress.features, view.progress.project];
    const width = Math.max(...scopes.map((scope) => (scope.feature ?? "project").length));
    for (const scope of scopes) lines.push(`  ${(scope.feature ?? "project").padEnd(width)}  ${progressText(scope)}`);
  }
  lines.push("", `Loop: ${ended(loopText(view.loop, view.lastRun))}`, nextLine(view.next));
  return lines;
}

// ---------------------------------------------------------------- the digest

// The session digest: the active story, its phase, the last gate result, the next action and any blocker (TD-14,
// PRD J3). Free text is clipped until the whole fits the budget.
export function briefText(view: Board, budget = BRIEF_TOKENS): string[] {
  for (let most = 240; ; most = Math.floor(most / 2)) {
    const lines = briefLines(view, most);
    if (estimateTokens(lines.join("\n")) <= budget || most <= 10) return lines;
  }
}

function briefLines(view: Board, most: number): string[] {
  const active = view.rows.find((row) => row.started);
  const lines = [
    active
      ? `Active: ${active.story.id}, phase ${active.phase}: ${clip(active.story.title, most)}`
      : view.restart
        ? `Active: ${view.restart}, to be started again: an older DOGGO Stack wrote its start.`
        : "Active: no story is started.",
  ];
  if (active?.blocked)
    lines.push(`Blocked: ${cutText(active.blocked.reason, most)} What to do: ${cutText(active.blocked.do, most)}`);
  // With no story started, the last gate is one run outside any story, which the label says.
  lines.push(
    `${active ? "Last gate" : "Last gate outside a story"}: ${ended(cutText(gateText(view.lastGate, Boolean(view.restart)), most))}`,
  );
  if (view.loop.state !== "none") lines.push(`Loop: ${ended(cutText(loopText(view.loop), most))}`);
  const next = view.next;
  // A command is given whole or not at all. A long one, when there is little room, is left for `next` to give, and so
  // is one that the reason names, as a review's does, when the reason is cut before it.
  const reason = cutText(next.reason, most);
  const left = next.command
    ? next.command.length > Math.max(most, 80)
    : givesCommand(next.reason) && !givesCommand(reason);
  const run = left ? `what "${cli("next")}" gives` : next.command;
  lines.push(
    `Next: ${next.action}${next.story ? ` ${next.story}` : ""}, by ${next.who === "agent" ? "the agent" : "a person"}: ${reason}` +
      (run ? ` Run: ${run}` : ""),
  );
  const others = view.needs.filter((need) => need.story !== active?.story.id || need.action !== "unblock");
  if (others.length > 0)
    lines.push(
      `Needs a person: ${others.length === 1 ? "1 thing" : `${others.length} things`}. "${cli("status")}" lists them.`,
    );
  return lines;
}

// ---------------------------------------------------------------- JSON

// The JSON that schema 1 promises.
export function boardJson(view: Board) {
  const gate = view.lastGate;
  const loop = view.loop;
  const progress = (scope: Progress) => ({ done: scope.done, total: scope.total, by: scope.by });
  return {
    schema: STATUS_SCHEMA,
    stories: view.rows.map((row) => ({
      id: row.story.id,
      title: row.story.title,
      type: row.story.type,
      status: row.story.status,
      feature: row.story.feature,
      points: row.story.points,
      phase: row.phase,
      started: row.started,
      blocked: row.blocked && { reason: row.blocked.reason, do: row.blocked.do, at: row.blocked.at },
      needs: row.needs && { action: row.needs.action, do: row.needs.do, command: row.needs.command },
    })),
    needs: view.needs.map((need) => ({ action: need.action, story: need.story, do: need.do, command: need.command })),
    progress: {
      project: progress(view.progress.project),
      features: view.progress.features.map((scope) => ({ name: scope.feature, ...progress(scope) })),
    },
    lastGate: {
      // One that an older DOGGO Stack wrote is out of date, and says nothing of what it saw (S-051).
      state: gate.state === "unreadable" && gate.older ? "stale" : gate.state,
      outcome: gate.state === "current" || gate.state === "stale" ? gate.evidence.outcome : null,
      at: gate.state === "current" || gate.state === "stale" ? gate.evidence.at : null,
    },
    loop:
      loop.state === "armed"
        ? {
            state: loop.state,
            mode: loop.mode,
            goal: { kind: loop.goal.kind, name: goalName(loop.goal) },
            story: loop.story,
            stopped: loop.stopped && { why: loop.stopped.why, reason: loop.stopped.reason },
          }
        : loop.state === "unreadable"
          ? { state: loop.state, why: loop.why }
          : { state: loop.state },
    next: nextJson(view.next, view.goal, view.mode),
    lastRun:
      view.lastRun.state === "ok"
        ? {
            exit: view.lastRun.run.exit,
            why: view.lastRun.run.why,
            armedAt: view.lastRun.run.armedAt,
            endedAt: view.lastRun.run.endedAt,
            record: RUN_PATH,
          }
        : null,
  };
}

// ---------------------------------------------------------------- the command

// The project's board. As for `next`, an armed loop's mode and goal apply (TD-47 item 75).
export function projectBoard(root: string): Board {
  const input = readBoard(root, routerState(root));
  const armed = input.state.loop.state === "armed" ? input.state.loop : null;
  return board(input, armed?.goal ?? { kind: "project" }, armed?.mode ?? "hitl");
}

export function status(args: string[], io: Io): number {
  const { brief, json } = statusArgs(args);
  const found = findProject(io, "status");
  if (!found) return EXIT.failed;
  const view = projectBoard(found.root);
  if (json) io.out(JSON.stringify(boardJson(view), null, 2));
  else for (const line of brief ? briefText(view) : boardText(view)) io.out(line);
  return EXIT.ok;
}
