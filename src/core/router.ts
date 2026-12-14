// The router (S-016, TD-08): the one next action, worked out from the files alone. `readRouterState` reads the
// story files, the local state and git, and writes nothing. `route` is a pure function of what it read, so the same
// files always give the same answer, and its cases are a table of states and actions (test/unit/router.test.ts).
//
// The order, from first to last:
//   1. A command that was interrupted is put right first, since what is on disk may be half written.
//   2. While a loop is armed, a run that has ended, or has reached a limit, stops (S-017). A loop's record that
//      cannot be read is for a person, since its limits cannot be counted. Before that, an unattended run with the
//      commit authorisation commits the work of the story it closed last, while that is not committed (S-040).
//   3. A story file that does not read, or local state that cannot be read, is put right next.
//   4. The started story is finished before another starts: one story is worked on at a time (TD-47 item 46).
//      Its next step is what stands first between it and Done, as `story done` judges it (S-015), so `next` says
//      `done` exactly when `story done` would close the story.
//   5. Otherwise the next eligible story starts: Approved as it reads now, not blocked, with every story in its
//      `after` list Done, lowest `priority` number first, then lowest id (TD-26 item 1, TD-43 item 3).
//   6. When none is eligible, the router names what a person must do, or that the goal waits on something else.
import { gatesHash, readApprovals } from "./approvals.ts";
import { CONFIG_PATH } from "./bundle.ts";
import { type DoneInput, judgeDone, reviewCommand, STEPS, type Step, verifyCommand } from "./closing.ts";
import { cli } from "./command.ts";
import { checkCommit } from "./commit.ts";
import { type RunMode, readConfig } from "./config.ts";
import { readDoneInput } from "./done-input.ts";
import { type Blocker, type Checkpoint, type Unusable, unusable } from "./evidence.ts";
import { takeFingerprint } from "./fingerprint.ts";
import { pendingRecovery } from "./fsx.ts";
import { checkpointOf, LedgerError, olderStartWhy, readLedger, type StoryFile, underWay } from "./ledger.ts";
import {
  type AwaitedCommit,
  type EndName,
  fixesUsed,
  LOOP_PATH,
  type LoopGoal,
  limitReached,
  pauseCommand,
  readLoop,
} from "./loop.ts";
import { type ApprovalCheck, checkApproval, type Story, staleWhy } from "./story.ts";

// Every action `next` can return. The names are stable: skills and the JSON read them (TD-48 item 7).
export const ACTIONS = [
  "recover",
  "fix-story",
  "repair",
  "plan",
  "add-gates",
  "approve-gates",
  "approve",
  "unblock",
  "start",
  "red",
  "build",
  "gate",
  "fix",
  "verify",
  "review",
  "signoff",
  "done",
  "commit",
  "finished",
  "stop",
  "wait",
] as const;
export type ActionName = (typeof ACTIONS)[number];
export type Who = "agent" | "person";

// Who can take each action. A person's actions are the ones T9 keeps at a terminal, and the ones that need a
// person's judgement: local state that cannot be read, and a plan whose order cannot be followed.
export const WHO: Record<ActionName, Who> = {
  recover: "agent",
  "fix-story": "agent",
  repair: "person",
  plan: "agent",
  "add-gates": "agent",
  "approve-gates": "person",
  approve: "person",
  unblock: "person",
  start: "agent",
  red: "agent",
  build: "agent",
  gate: "agent",
  fix: "agent",
  verify: "agent",
  review: "agent",
  signoff: "person",
  done: "agent",
  commit: "agent",
  finished: "agent",
  stop: "agent",
  wait: "person",
};

// What the loop works towards: the whole project, one story, or one feature (TD-43).
export type Goal = { kind: "project" } | { kind: "story"; story: string } | { kind: "feature"; feature: string };

export interface Action {
  action: ActionName;
  who: Who;
  // The story it is about, or null.
  story: string | null;
  // Why this is the next action.
  reason: string;
  // What to do, in words.
  do: string;
  // The command to run, when one does it.
  command: string | null;
  // For `wait`, the action a person must take, when there is one.
  waitingFor: ActionName | null;
}

export interface StoryState {
  story: Story;
  // The approval it records, against the gate settings as they are now.
  approval: ApprovalCheck;
  blocker: Blocker | null;
}

// The armed loop, as the router needs it. `stopped` says why its run has stopped: the end its record holds, or a
// limit reached since the last command.
export type LoopState =
  | { state: "none" }
  | Unusable
  | {
      state: "armed";
      mode: RunMode;
      goal: LoopGoal;
      // The story the run is on, or the last one it was on.
      story: string | null;
      stopped: { why: EndName; reason: string } | null;
    };

export interface RouterState {
  // The command that was interrupted, when one was. Nothing else is read then.
  interrupted: string | null;
  loop: LoopState;
  // The first story file that does not read, and why.
  broken: { path: string; why: string } | null;
  // Local state that cannot be read, such as a damaged checkpoint, or more than one story started.
  damaged: string | null;
  stories: StoryState[];
  gates: { count: number; approved: boolean };
  // The story being worked on, and what Done would judge of it.
  started: { id: string; done: DoneInput } | null;
  // With none started: the story that was being worked on when DOGGO Stack was updated, whose start is out of date
  // (S-051). Optional, so that a state built in a test needs none.
  restart?: string | null;
  // While a loop is armed, the fix attempts its run still allows on the checks that are failing, by
  // loop.maxFixAttempts. Null when no loop is armed, since then nothing counts them (S-024).
  fixesLeft: number | null;
  // While an unattended run is armed, what is wrong with the hooks it relies on, and what puts each right (S-035).
  // The CLI fills it in, since the check reads the agents' settings. Null when nothing is wrong, or not checked.
  unguarded: string | null;
  // While an unattended run with the commit authorisation is armed, the story it closed last, until the next starts,
  // when its commit is not made yet (S-040), or was made and does not hold what Done verified (S-041). Null when
  // there is none, or it was made as it should be.
  commit: { story: string; title: string; failed: { reason: string; todo: string } | null } | null;
}

// ---------------------------------------------------------------- reading

// The armed loop, whether its run has stopped, and the fix attempts it still allows. The time limit is counted to
// `nowMs`. A check that has failed n gate runs in a row has used n - 1 fix attempts.
function readLoopState(
  root: string,
  nowMs: number,
): { loop: LoopState; fixesLeft: number | null; awaited: AwaitedCommit | null } {
  const read = readLoop(root);
  if (read.state !== "armed") return { loop: read, fixesLeft: null, awaited: null };
  const { loop } = read;
  const settings = readConfig(root).loop;
  const files = loop.base ? takeFingerprint(root).files : null;
  const reached = loop.ended ? null : limitReached(loop, settings, nowMs, files);
  const stopped = loop.ended ?? (reached && { why: reached.limit, reason: reached.reason });
  const used = fixesUsed(loop.failing);
  return {
    loop: {
      state: "armed",
      mode: loop.mode,
      goal: loop.goal,
      story: loop.story,
      stopped: stopped && { why: stopped.why, reason: stopped.reason },
    },
    fixesLeft: Math.max(0, settings.maxFixAttempts - used),
    awaited: loop.commit,
  };
}

// Reads what the router needs. It writes nothing, takes no lock, and reads git without git's lock (TD-47 item 26),
// so it can run at any time, hooks included. `agentSettings` are the settings files the adapters name.
export function readRouterState(root: string, agentSettings: readonly string[], nowMs = Date.now()): RouterState {
  const empty: RouterState = {
    interrupted: null,
    loop: { state: "none" },
    broken: null,
    damaged: null,
    stories: [],
    gates: { count: 0, approved: false },
    started: null,
    fixesLeft: null,
    unguarded: null,
    commit: null,
  };
  const recovery = pendingRecovery(root);
  if (recovery) return { ...empty, interrupted: recovery.command };
  const config = readConfig(root);
  const gates = gatesHash(config.gates);
  const ledger = readLedger(root);
  const { awaited, ...loopState } = readLoopState(root, nowMs);
  const state: RouterState = {
    ...empty,
    ...loopState,
    broken: ledger.broken,
    gates: { count: config.gates.length, approved: readApprovals(root).gates?.hash === gates },
  };
  for (const file of ledger.stories) {
    try {
      const checkpoint = checkpointOf(root, file.story.id);
      state.stories.push({
        story: file.story,
        approval: checkApproval(file.story, gates),
        blocker: checkpoint.blocked,
      });
    } catch (error) {
      if (!(error instanceof LedgerError)) throw error;
      state.damaged ??= error.message;
      // Still a story of the project: the board lists it and counts it, and the router repairs first.
      state.stories.push({ story: file.story, approval: checkApproval(file.story, gates), blocker: null });
    }
  }
  if (state.broken || state.damaged) return state;
  // Every story file read, so what is left to go wrong is local: a checkpoint without its story, or two started.
  let started: StoryFile | null;
  try {
    const now = underWay(root);
    started = now.started;
    state.restart = now.restart[0]?.story.id ?? null;
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    state.damaged = error.message;
    return state;
  }
  if (started) {
    const start = checkpointOf(root, started.story.id).start as NonNullable<Checkpoint["start"]>;
    const { input } = readDoneInput(root, started.story, start, gates, agentSettings);
    state.started = { id: started.story.id, done: input };
  }
  // The commit of the story the run closed last, checked until the next story starts (S-041). The tree was clean
  // when the run was armed (S-034), so what is in it is the run's own work.
  if (!started && awaited) {
    const check = checkCommit(root, awaited, config.paths.secrets);
    const title = ledger.stories.find((file) => file.story.id === awaited.story)?.story.title ?? awaited.story;
    if (check.state !== "made")
      state.commit = {
        story: awaited.story,
        title,
        failed: check.state === "failed" ? { reason: check.reason, todo: check.todo } : null,
      };
  }
  return state;
}

// The command that commits a story's work: everything in the tree, which is the run's own work, with the story's id
// and title as the message. The characters a shell reads inside double quotes are left out of the title.
export const commitCommand = (id: string, title: string) =>
  `git add -A && git commit -m "${id}: ${title.replace(/["$`\\]/g, "")}"`;

// ---------------------------------------------------------------- routing

const make = (
  action: ActionName,
  story: string | null,
  reason: string,
  todo: string,
  command: string | null = null,
): Action => ({ action, who: WHO[action], story, reason, do: todo, command, waitingFor: null });

export const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// The next action for this goal. In unattended mode an action that needs a person is never returned: the run
// waits, and says what the person must do (TD-34 item 5).
export function route(state: RouterState, goal: Goal, mode: RunMode): Action {
  let action = decide(state, goal);
  // A run whose goal is met is disarmed as it ends.
  if (action.action === "finished" && state.loop.state === "armed")
    action = {
      ...action,
      do: "Disarm the loop, report that the goal is met, and end the run.",
      command: pauseCommand(),
    };
  if (mode !== "unattended" || action.who !== "person" || action.action === "wait") return action;
  return {
    ...action,
    action: "wait",
    who: "person",
    waitingFor: action.action,
    do: `End the run, and report what a person must do: ${action.do}`,
  };
}

function decide(state: RouterState, goal: Goal): Action {
  if (state.interrupted !== null)
    return make(
      "recover",
      null,
      `An earlier doggo-stack command, ${state.interrupted}, was interrupted, so what is on disk may be half written.`,
      "Put it right before anything else.",
      cli("doctor --repair"),
    );
  const loop = state.loop;
  if (loop.state === "unreadable")
    return make(
      "repair",
      null,
      `The loop's record, ${LOOP_PATH}, ${unusable(loop)}, so the limits of its run cannot be counted.`,
      "A person looks at what the run did, then removes the record, which disarms the loop." +
        (loop.older ? ` A new run is armed with "${cli("story start <id> --loop")}".` : ""),
      pauseCommand(),
    );
  if (loop.state === "armed" && state.commit) {
    const { story, title, failed } = state.commit;
    if (failed)
      return make(
        "stop",
        story,
        `${sentence(failed.reason)}.`,
        `End the run: disarm the loop, which blocks ${story} for a person, and report it. ${failed.todo}`,
        pauseCommand(),
      );
    if (state.unguarded)
      return make(
        "stop",
        story,
        `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${state.unguarded}`,
        `End the run without committing: disarm the loop, and report that ${story} is Done and its work is not committed, and what is not in place.`,
        pauseCommand(),
      );
    return make(
      "commit",
      story,
      `${story} is Done, and the commit authorisation, policy.standing.commit, lets this unattended run commit its work, which is not committed yet.`,
      "Commit the story's work with this command, as it is, and nothing else. Then ask again.",
      commitCommand(story, title),
    );
  }
  if (loop.state === "armed" && loop.stopped) {
    if (loop.stopped.why === "goal")
      return make("finished", null, loop.stopped.reason, "Report that the goal is met, and end the run.");
    if (loop.stopped.why === "commit")
      return make(
        "stop",
        loop.story,
        loop.stopped.reason,
        "End the run: disarm the loop, and report that a person commits the story's work.",
        pauseCommand(),
      );
    return make(
      "stop",
      loop.story,
      `The loop's run has reached a limit. ${loop.stopped.reason}`,
      "End the run: disarm the loop, and report why it stopped and what is left to do.",
      pauseCommand(),
    );
  }
  if (loop.state === "armed" && loop.mode === "unattended" && state.unguarded)
    return make(
      "stop",
      loop.story,
      `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${state.unguarded}`,
      "End the run: disarm the loop, and report what is not in place and what puts it right.",
      pauseCommand(),
    );
  if (state.broken)
    return make(
      "fix-story",
      /S-\d{3,}/.exec(state.broken.path.split("/").at(-1) ?? "")?.[0] ?? null,
      state.broken.why,
      `Correct ${state.broken.path} so that it reads as a story. Its approval and its record are the CLI's, and are not edited by hand.`,
    );
  if (state.damaged)
    return make("repair", null, sentence(state.damaged), "A person looks at the local state and puts it right.");

  const byId = new Map(state.stories.map((entry) => [entry.story.id, entry]));
  if (goal.kind === "story" && !byId.has(goal.story)) throw new LedgerError(`there is no story ${goal.story}.`);

  const current = state.started?.id ?? state.restart;
  if (current) {
    const entry = byId.get(current) as StoryState;
    const action = state.started ? routeStarted(state, entry, state.started.done) : routeRestart(state, entry);
    if (inGoal(entry.story, goal)) return action;
    return {
      ...action,
      reason: `${entry.story.id} is started, and one story is worked on at a time, so it is finished first. ${action.reason}`,
    };
  }
  return routeNext(state, byId, goal);
}

const inGoal = (story: Story, goal: Goal) =>
  goal.kind === "project" || (goal.kind === "story" ? story.id === goal.story : story.feature === goal.feature);

// What the gates need before any story can be approved or started, or null when they are ready.
function gatesNeed(state: RouterState): Action | null {
  if (state.gates.count === 0)
    return make(
      "add-gates",
      null,
      `There are no gates in ${CONFIG_PATH}, so nothing can check a story's code.`,
      `Add the project's checks, such as its lint and test commands, to "gates" in ${CONFIG_PATH}. A person then approves them.`,
    );
  if (!state.gates.approved)
    return make(
      "approve-gates",
      null,
      `The gates in ${CONFIG_PATH} are not the ones a person approved, and stories are approved and closed against approved gates only.`,
      "A person reads how they differ from the approved ones, and approves them in a terminal.",
      cli("gate approve"),
    );
  return null;
}

function unblock(entry: StoryState): Action {
  const { id } = entry.story;
  const blocker = entry.blocker as Blocker;
  return make(
    "unblock",
    id,
    `${id} is blocked: ${blocker.reason}`,
    `${blocker.do} Then a person unblocks it in a terminal.`,
    cli(`story unblock ${id}`),
  );
}

function approve(entry: StoryState): Action {
  const { id, status } = entry.story;
  const check = entry.approval;
  const reason =
    status === "Draft"
      ? `${id} is in Draft.`
      : check.state === "stale"
        ? `${id}'s approval is out of date: ${staleWhy(check)}.`
        : `${id} says Approved, and no approval is recorded in it.`;
  return make(
    "approve",
    id,
    reason,
    "A person reads its criteria and approves them in a terminal.",
    cli(`story approve ${id}`),
  );
}

// How many more fix attempts the run allows after a failed gate, so that a skill takes the number from the
// project and never states its own (S-024).
const fixesSaid = (left: number | null) =>
  left === null
    ? " No loop is armed, so nothing counts the fix attempts."
    : ` This run allows ${left} more fix ${left === 1 ? "attempt" : "attempts"}, by loop.maxFixAttempts.`;

// A story whose start is out of date is started again, once nothing else keeps it from being started.
function routeRestart(state: RouterState, entry: StoryState): Action {
  const { id } = entry.story;
  if (entry.blocker) return unblock(entry);
  const gates = gatesNeed(state);
  if (gates) return gates;
  if (entry.approval.state !== "current") return approve(entry);
  return make(
    "start",
    id,
    `${sentence(olderStartWhy(id))}.`,
    "Start it again. What was recorded for it is made again after that, on the code as it is now.",
    cli(`story start ${id}`),
  );
}

// The started story's next step: what stands first between it and Done.
function routeStarted(state: RouterState, entry: StoryState, done: DoneInput): Action {
  const { id } = entry.story;
  if (entry.blocker) return unblock(entry);
  const gates = gatesNeed(state);
  if (gates) return gates;
  if (entry.approval.state !== "current") return approve(entry);
  const problems = judgeDone(done).problems;
  const first = (step: Step) => problems.find((problem) => problem.step === step);
  const step = STEPS.find((candidate) => first(candidate));
  if (!step)
    return make(
      "done",
      id,
      `Every criterion of ${id} has its evidence on the current code.`,
      "Close it. Done is written with its record.",
      cli(`story done ${id}`),
    );
  const reason = (first(step) as { text: string }).text;
  const gate = cli("gate");
  switch (step) {
    case "red":
      return make(
        "red",
        id,
        reason,
        `Write ${id}'s tests for its test criteria, if they are not written yet, and run them before its code is written. They must fail.`,
        cli("gate --red"),
      );
    case "gate-unapproved":
      return gatesNeed({ ...state, gates: { ...state.gates, approved: false } }) as Action;
    case "gate-not-run":
      return gatesNeed({ ...state, gates: { ...state.gates, count: 0 } }) as Action;
    case "gate-missing":
      return make(
        "build",
        id,
        `${id} is started, and the gate has not run on its code yet.`,
        "Write the code it needs, so that its tests pass, then run the gate.",
        gate,
      );
    case "gate-stale":
      return make("gate", id, reason, "Run the gate on the code as it is now.", gate);
    case "gate-failed":
    case "review-findings":
      return make(
        "fix",
        id,
        reason,
        "Find the cause and fix the code, then run the gate. Never delete, skip or weaken a test to make it pass." +
          (step === "gate-failed"
            ? fixesSaid(state.fixesLeft)
            : ` Where a finding is wrong, block the story and say why: a person sets it aside in a terminal with "${cli(`story set-aside ${id}`)}", then unblocks it.`),
        gate,
      );
    case "verify": {
      return make(
        "verify",
        id,
        reason,
        "Name the test file that shows each test criterion.",
        verifyCommand(entry.story),
      );
    }
    case "review":
      return make(
        "review",
        id,
        reason,
        `Review the current code against ${id}'s criteria, with fresh eyes, and record what the review found with ` +
          `${reviewCommand(id)}.`,
      );
    case "signoff":
      return make(
        "signoff",
        id,
        reason,
        `A person checks each manual criterion, and any changes listed, and signs off in a terminal.${noteSays(entry.story)}`,
        cli(`story signoff ${id}`),
      );
  }
}

// An empty answer to "What did you check?" leaves the criterion unsigned, so the note is asked for beforehand (F-52).
function noteSays(story: Story): string {
  const manual = story.criteria.filter((criterion) => criterion.kind === "manual").map((criterion) => criterion.id);
  if (manual.length === 0) return "";
  const each = manual.length === 1 ? "needs" : "need";
  return (
    ` ${manual.join(", ")} ${each} a note of what was checked: the command asks for it, or takes it as ` +
    `${manual.map((id) => `--note "${id}=<what was checked>"`).join(" ")}.`
  );
}

// Lowest priority number first, a story with none last, then lowest id.
function byOrder(a: StoryState, b: StoryState): number {
  const priority = (entry: StoryState) => entry.story.priority ?? Number.POSITIVE_INFINITY;
  const number = (entry: StoryState) => Number(entry.story.id.slice(2));
  return priority(a) - priority(b) || number(a) - number(b);
}

// How a story is drafted, by a person or by the agent's planning skill (S-023). The title is the reader's to fill in.
const planCommand = (): string => cli('story new "<title>"');

// With nothing started: the next story to start, or what stands in the way.
function routeNext(state: RouterState, byId: Map<string, StoryState>, goal: Goal): Action {
  if (state.stories.length === 0)
    return make(
      "plan",
      null,
      "There are no stories yet.",
      "Draft stories, each with criteria that can be checked, from the idea or the requirements. They start in Draft, for a person to approve.",
      planCommand(),
    );
  const scope = state.stories.filter((entry) => inGoal(entry.story, goal));
  if (goal.kind === "feature" && scope.length === 0)
    return make(
      "plan",
      null,
      `No story has the feature ${goal.feature}.`,
      `Draft its stories, with "feature: ${goal.feature}" in each. They start in Draft, for a person to approve.`,
      planCommand(),
    );
  const isDone = (id: string) => byId.get(id)?.story.status === "Done";
  const remaining = scope.filter((entry) => entry.story.status !== "Done").sort(byOrder);
  if (remaining.length === 0) {
    if (goal.kind === "project")
      return make(
        "plan",
        null,
        "Every story is Done.",
        "Draft the next stories, if there is more to build.",
        planCommand(),
      );
    const met = goal.kind === "story" ? `${goal.story} is Done` : `Every story of the feature ${goal.feature} is Done`;
    return make("finished", null, `${met}, which was the goal.`, "Report that the goal is met, and end the run.");
  }
  const gates = gatesNeed(state);
  if (gates) return gates;

  const ready = (entry: StoryState) => entry.story.after.every(isDone);
  const eligible = remaining.find(
    (entry) =>
      entry.story.status === "Approved" && entry.approval.state === "current" && !entry.blocker && ready(entry),
  );
  if (eligible) {
    const { id } = eligible.story;
    return make(
      "start",
      id,
      `${id} is approved, every story it comes after is Done, and it comes first by priority, then by id.`,
      "Start it. The start records the content it starts from.",
      cli(`story start ${id}`),
    );
  }
  const next = remaining.find(ready);
  if (next) return next.blocker ? unblock(next) : approve(next);
  return waitOn(remaining[0] as StoryState, byId, goal);
}

// Every story left in the goal comes after one that is not Done. Follows the `after` lists from the first story to
// the cause: a story that does not exist, one outside the goal, or a circle.
function waitOn(first: StoryState, byId: Map<string, StoryState>, goal: Goal): Action {
  const path: string[] = [first.story.id];
  let entry = first;
  for (;;) {
    const id = entry.story.id;
    const dep = entry.story.after.find((after) => byId.get(after)?.story.status !== "Done") as string;
    const found = byId.get(dep);
    if (!found)
      return make(
        "wait",
        id,
        `${id} comes after ${dep}, and there is no story ${dep}.`,
        `A person corrects ${id}'s "after" list, or drafts ${dep}.`,
      );
    if (!inGoal(found.story, goal))
      return make(
        "wait",
        id,
        `${id} comes after ${dep}, which is not Done, and ${dep} is not part of the goal.`,
        `Finish ${dep} first, or work towards a goal that includes it.`,
      );
    const seen = path.indexOf(dep);
    if (seen >= 0) {
      const circle = [...path.slice(seen), dep].join(" after ");
      return make(
        "wait",
        id,
        `No story left can start, since their "after" lists go round in a circle: ${circle}.`,
        `A person corrects the "after" lists so that one of them can start first.`,
      );
    }
    path.push(dep);
    entry = found;
  }
}
