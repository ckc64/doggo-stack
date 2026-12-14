// The board (S-018, TD-43 item 6, TD-14): every story with its phase, what blocks it and what needs a person, and
// progress for each feature and for the project. It is worked out from the files each time and stored nowhere
// (TD-08). `status` shows it, `status --brief` gives the session digest, and `status --json` the versioned shape a
// dashboard reads (TD-48 item 7). This module is pure: `readBoard` reads, and the rest works from what it read.

import { judgeDone, STEPS, type Step } from "./closing.ts";
import { cli } from "./command.ts";
import type { RunMode } from "./config.ts";
import { bindingsNow, type EvidenceRead, readEvidence } from "./evidence.ts";
import { takeFingerprint } from "./fingerprint.ts";
import { type Action, type Goal, type RouterState, route, type StoryState, sentence } from "./router.ts";
import { type RunRead, readRun } from "./run.ts";
import type { Story } from "./story.ts";

// Where a story stands. A started story's phase is the step that stands first between it and Done, as the router
// names it, and `close` once nothing does (TD-47 item 71).
export const PHASES = [
  "draft",
  "approved",
  "red",
  "build",
  "gate",
  "fix",
  "verify",
  "review",
  "signoff",
  "close",
  "done",
] as const;
export type Phase = (typeof PHASES)[number];

const STEP_PHASE: Record<Step, Phase> = {
  red: "red",
  "gate-unapproved": "gate",
  "gate-not-run": "gate",
  "gate-missing": "build",
  "gate-stale": "gate",
  "gate-failed": "fix",
  verify: "verify",
  review: "review",
  "review-findings": "fix",
  signoff: "signoff",
};

// Something a person must do, with the command when one does it.
export interface Need {
  action: "approve" | "unblock" | "signoff" | "approve-gates" | "repair";
  story: string | null;
  do: string;
  command: string | null;
}

export interface Row {
  story: Story;
  phase: Phase;
  started: boolean;
  blocked: { reason: string; do: string; at: string } | null;
  // What a person must do for this story now, or null.
  needs: Need | null;
}

export interface Progress {
  // A feature's name, or null for the project.
  feature: string | null;
  done: number;
  total: number;
  // What is counted: points when every story in scope has them, otherwise stories (TD-43 item 6).
  by: "points" | "stories";
}

export interface Board {
  rows: Row[];
  needs: Need[];
  progress: { project: Progress; features: Progress[] };
  next: Action;
  mode: RunMode;
  goal: Goal;
  loop: RouterState["loop"];
  // The last gate run on the active story, or on the project when no story is started.
  lastGate: EvidenceRead;
  // The story that an update left to be started again, which is then the next step (S-051).
  restart?: string | null;
  // A story file that does not read, which the board cannot count.
  broken: { path: string; why: string } | null;
  // The last run's record, read while no loop is armed (S-037).
  lastRun: RunRead;
}

// ---------------------------------------------------------------- reading

export interface BoardInput {
  state: RouterState;
  // The last gate run on the project, read only when no story is started.
  projectGate: EvidenceRead;
  // The last run's record, read only while no loop is armed. Optional, so that a board built in a test needs none.
  lastRun?: RunRead;
}

// Reads what the board needs, beside the router's state, which the CLI reads as `next` does. Like `next`, it writes
// nothing and takes no lock (TD-47 item 76).
export function readBoard(root: string, state: RouterState): BoardInput {
  const quiet = state.interrupted !== null || state.started !== null || state.broken || state.damaged;
  const projectGate: EvidenceRead = quiet
    ? { state: "missing" }
    : readEvidence(root, null, "gate", bindingsNow(root, takeFingerprint(root).fingerprint, null));
  const lastRun: RunRead = state.loop.state === "none" ? readRun(root) : { state: "none" };
  return { state, projectGate, lastRun };
}

// ---------------------------------------------------------------- the board

const byNumber = (a: StoryState, b: StoryState) => Number(a.story.id.slice(2)) - Number(b.story.id.slice(2));

function needFor(entry: StoryState, phase: Phase): Need | null {
  const { id, status } = entry.story;
  if (status === "Done") return null;
  if (entry.blocker)
    return {
      action: "unblock",
      story: id,
      do: `It is blocked: ${entry.blocker.reason} What to do: ${entry.blocker.do} Then unblock it.`,
      command: cli(`story unblock ${id}`),
    };
  if (status === "Draft")
    return {
      action: "approve",
      story: id,
      do: "Read its criteria and approve them.",
      command: cli(`story approve ${id}`),
    };
  if (entry.approval.state !== "current")
    return {
      action: "approve",
      story: id,
      do: "Its approval is out of date. Read its criteria and approve them again.",
      command: cli(`story approve ${id}`),
    };
  if (phase === "signoff")
    return {
      action: "signoff",
      story: id,
      do: "Check each manual criterion, and any changes listed, and sign off.",
      command: cli(`story signoff ${id}`),
    };
  return null;
}

// Done over all, for the stories in scope.
function progressOf(feature: string | null, stories: Story[]): Progress {
  const byPoints = stories.length > 0 && stories.every((story) => story.points !== null);
  const weight = (story: Story) => (byPoints ? (story.points as number) : 1);
  const sum = (list: Story[]) => list.reduce((total, story) => total + weight(story), 0);
  return {
    feature,
    done: sum(stories.filter((story) => story.status === "Done")),
    total: sum(stories),
    by: byPoints ? "points" : "stories",
  };
}

export function board(input: BoardInput, goal: Goal, mode: RunMode): Board {
  const { state } = input;
  const rows: Row[] = [...state.stories].sort(byNumber).map((entry) => {
    const { story } = entry;
    const started = state.started?.id === story.id;
    let phase: Phase;
    if (story.status === "Done") phase = "done";
    else if (story.status === "Draft") phase = "draft";
    else if (started && state.started) {
      // The first in the router's order, as `next` takes it (TD-47 item 71).
      const problems = judgeDone(state.started.done).problems;
      const step = STEPS.find((candidate) => problems.some((problem) => problem.step === candidate));
      phase = step ? STEP_PHASE[step] : "close";
    } else phase = "approved";
    return { story, phase, started, blocked: entry.blocker, needs: needFor(entry, phase) };
  });
  const needs: Need[] = [];
  if (state.gates.count > 0 && !state.gates.approved)
    needs.push({
      action: "approve-gates",
      story: null,
      do: "The gates are not the ones a person approved. Read how they differ, and approve them.",
      command: cli("gate approve"),
    });
  if (state.damaged) needs.push({ action: "repair", story: null, do: sentence(state.damaged), command: null });
  for (const row of rows) if (row.needs) needs.push(row.needs);
  const stories = rows.map((row) => row.story);
  const features = [...new Set(stories.flatMap((story) => (story.feature ? [story.feature] : [])))].sort();
  return {
    rows,
    needs,
    progress: {
      project: progressOf(null, stories),
      features: features.map((name) =>
        progressOf(
          name,
          stories.filter((story) => story.feature === name),
        ),
      ),
    },
    next: route(state, goal, mode),
    mode,
    goal,
    loop: state.loop,
    lastGate: state.started ? state.started.done.gate : input.projectGate,
    restart: state.restart ?? null,
    broken: state.broken,
    lastRun: input.lastRun ?? { state: "none" },
  };
}
