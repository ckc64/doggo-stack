// The armed loop (S-017, TD-34, TD-35): a run of the agent towards one goal, inside limits that the CLI counts from
// its own records, not the model.
//
// `story start <id> --loop` arms a run and `loop pause` disarms it. While a run is armed its record is kept in
// .doggo-stack/local/loop.json: the mode, the goal, when it was armed, the story it is on, and what it has counted.
// The counts belong to the run and not to the story, so a run armed again after a person has unblocked a story
// starts with fresh counts, and unblocking changes nothing but the blocker (TD-47 item 55).
//
// A limit that is reached ends the run. The ones that say a story has gone wrong, such as a fix that made no
// progress, also block the story, and only a person clears a blocker. Once a run has ended its record stays, saying
// why, until `loop pause` disarms it, so `next` says stop and the commands that do a story's work refuse.
// This module builds the changes and reads the record, and writes nothing itself.
import { cli } from "./command.ts";
import type { LoopSettings, RunMode } from "./config.ts";
import {
  type Blocker,
  blockerTextProblem,
  Damaged,
  HASH,
  isObject,
  isTimestamp,
  LOCAL_DIR,
  onlyKeys,
  readRecord,
  recordText,
  STORY_ID,
  type Unusable,
} from "./evidence.ts";
import type { FileChange } from "./fsx.ts";
import { type CheckRun, failingLines, outputLines } from "./gates.ts";
import { hashContent } from "./hash.ts";

export const LOOP_PATH = `${LOCAL_DIR}/loop.json`;
export const pauseCommand = (): string => cli("loop pause");

// What a run works towards: one story, or every story of one feature (TD-43).
export type LoopGoal = { kind: "story"; story: string } | { kind: "feature"; feature: string };
const FEATURE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A gate's name, or "story tests" for the story's own tests.
const CHECK_NAME = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|story tests)$/;

// The limits of a run, as TD-35 item 2 sets them out, and the stall rule of TD-26 item 3.
export const LIMITS = ["minutes", "stories", "gate-runs", "fix-attempts", "stall", "changed-files"] as const;
export type LimitName = (typeof LIMITS)[number];
// The limits that say the story has gone wrong. Each blocks the story, for a person to look.
const BLOCKING: readonly LimitName[] = ["gate-runs", "fix-attempts", "stall", "changed-files"];
export const blocksStory = (end: EndName): end is LimitName => (BLOCKING as readonly string[]).includes(end);

// Why a run ended: a limit, its goal met, a story's work that a person has to commit (S-040), a commit that does not
// hold what Done verified (S-041), or the context budget, which the agent reaches when it saves a handoff note in an
// unattended run (S-042).
export type EndName = LimitName | "goal" | "commit" | "commit-check" | "context";
const END_NAMES: readonly string[] = [...LIMITS, "goal", "commit", "commit-check", "context"];

export interface Ended {
  why: EndName;
  reason: string;
  at: string;
}

export interface Loop {
  mode: RunMode;
  goal: LoopGoal;
  // When it was armed, as an ISO timestamp. The time limit counts from here.
  armedAt: string;
  // The story the run works on. Null until it starts one, and again once that one is Done, until the next starts.
  story: string | null;
  // The hash of every file when the story's part of the run began, to count the files changed since. Null between
  // stories.
  base: Map<string, string> | null;
  // Runs of the gate, and of `gate --red`, on the story in this run.
  gateRuns: number;
  // For each check that is failing, how many gate runs in a row it has failed. A pass takes it off the list.
  failing: Map<string, number>;
  // What the last gate run saw fail, as a hash, so that the same failure twice is seen. Null when it did not fail.
  lastFailure: string | null;
  // The stories Done in this run, in order.
  done: string[];
  // Set once the run has ended. It stays until the loop is disarmed.
  ended: Ended | null;
  // The most that one story of this run has used of each limit counted for a story, for the run's record (S-037).
  // The story the run is on is counted in as it goes.
  most: Most;
  // In an unattended run with the commit authorisation, the story closed last, until the next one starts: the commit
  // HEAD was on at Done, and the fingerprint Done recorded, so that the commit made after it can be checked (S-041).
  commit: AwaitedCommit | null;
}

export interface AwaitedCommit {
  story: string;
  head: string;
  fingerprint: string;
}

export interface Most {
  gateRuns: number;
  fixAttempts: number;
  changedFiles: number;
}

const NO_USE: Most = { gateRuns: 0, fixAttempts: 0, changedFiles: 0 };

// The fix attempts used on the checks that are failing: a check that has failed n gate runs in a row has used n - 1.
export const fixesUsed = (failing: Map<string, number>) => Math.max(0, ...[...failing.values()].map((n) => n - 1));

export type LoopRead = { state: "none" } | Unusable | { state: "armed"; loop: Loop };

// ---------------------------------------------------------------- reading and writing

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function readGoal(value: unknown): LoopGoal {
  if (!isObject(value)) throw new Damaged("its goal is not a record");
  if (value.kind === "story") {
    onlyKeys(value, ["kind", "story"]);
    if (typeof value.story !== "string" || !STORY_ID.test(value.story)) throw new Damaged("its goal names no story id");
    return { kind: "story", story: value.story };
  }
  if (value.kind === "feature") {
    onlyKeys(value, ["kind", "feature"]);
    if (typeof value.feature !== "string" || !FEATURE.test(value.feature))
      throw new Damaged("its goal names no feature");
    return { kind: "feature", feature: value.feature };
  }
  throw new Damaged("its goal is not a story or a feature");
}

function readFiles(value: unknown): Map<string, string> | null {
  if (value === null) return null;
  if (!isObject(value)) throw new Damaged("its base is not a list of files");
  const files = new Map<string, string>();
  for (const [path, hash] of Object.entries(value)) {
    if (typeof hash !== "string" || !HASH.test(hash)) throw new Damaged(`its base has no hash for ${path}`);
    files.set(path, hash);
  }
  return files;
}

// A record written before the run counted what it used has no counts. It is read as having used nothing yet.
function readMost(value: unknown): Most {
  if (value === undefined) return { ...NO_USE };
  if (!isObject(value)) throw new Damaged("what it used is not a record");
  onlyKeys(value, ["gateRuns", "fixAttempts", "changedFiles"]);
  const { gateRuns, fixAttempts, changedFiles } = value;
  if (!isCount(gateRuns) || !isCount(fixAttempts) || !isCount(changedFiles))
    throw new Damaged("what it used is not whole numbers");
  return { gateRuns, fixAttempts, changedFiles };
}

function readEnded(value: unknown): Ended | null {
  if (value === null) return null;
  if (!isObject(value)) throw new Damaged("its end is not a record");
  onlyKeys(value, ["why", "reason", "at"]);
  if (typeof value.why !== "string" || !END_NAMES.includes(value.why))
    throw new Damaged("its end names no limit DOGGO Stack counts");
  if (typeof value.reason !== "string" || blockerTextProblem(value.reason))
    throw new Damaged("its end gives no reason on one line");
  if (!isTimestamp(value.at)) throw new Damaged("its end has no ISO timestamp");
  return { why: value.why as EndName, reason: value.reason, at: value.at as string };
}

// Reads the loop's record. Never throws for what is on disk: a record that cannot be used says why.
export function readLoop(root: string): LoopRead {
  const read = readRecord(root, LOOP_PATH, (data): Loop => {
    onlyKeys(data, [
      "schema",
      "mode",
      "goal",
      "armedAt",
      "story",
      "base",
      "gateRuns",
      "failing",
      "lastFailure",
      "done",
      "ended",
      // Optional: a record from before S-037 has no "most", and one from before S-041 no "commit".
      ...(Object.hasOwn(data, "most") ? ["most"] : []),
      ...(Object.hasOwn(data, "commit") ? ["commit"] : []),
    ]);
    if (data.mode !== "hitl" && data.mode !== "unattended") throw new Damaged("its mode is not hitl or unattended");
    if (!isTimestamp(data.armedAt)) throw new Damaged("it has no ISO timestamp for when it was armed");
    if (data.story !== null && (typeof data.story !== "string" || !STORY_ID.test(data.story)))
      throw new Damaged("its story is not a story id");
    if (!isCount(data.gateRuns)) throw new Damaged("its count of gate runs is not a whole number");
    if (!isObject(data.failing)) throw new Damaged("its failing checks are not a record");
    const failing = new Map<string, number>();
    for (const [check, count] of Object.entries(data.failing)) {
      if (!CHECK_NAME.test(check) || check.length > 40) throw new Damaged("its failing checks name no check");
      if (!isCount(count) || count === 0) throw new Damaged(`its count for ${check} is not a whole number above 0`);
      failing.set(check, count);
    }
    if (data.lastFailure !== null && (typeof data.lastFailure !== "string" || !HASH.test(data.lastFailure)))
      throw new Damaged("its last failure is not a hash");
    if (!Array.isArray(data.done) || !data.done.every((id) => typeof id === "string" && STORY_ID.test(id)))
      throw new Damaged("its stories Done are not story ids");
    return {
      mode: data.mode,
      goal: readGoal(data.goal),
      armedAt: data.armedAt as string,
      story: data.story,
      base: readFiles(data.base),
      gateRuns: data.gateRuns,
      failing,
      lastFailure: data.lastFailure,
      done: data.done as string[],
      ended: readEnded(data.ended),
      most: readMost(data.most),
      commit: readCommit(data.commit),
    };
  });
  if (read.state === "missing") return { state: "none" };
  return read.state === "ok" ? { state: "armed", loop: read.data } : read;
}

function readCommit(value: unknown): AwaitedCommit | null {
  if (value === undefined || value === null) return null;
  if (!isObject(value)) throw new Damaged("its awaited commit is not a record");
  onlyKeys(value, ["story", "head", "fingerprint"]);
  if (typeof value.story !== "string" || !STORY_ID.test(value.story))
    throw new Damaged("its awaited commit names no story");
  if (typeof value.head !== "string" || !/^[0-9a-f]{40,64}$/.test(value.head))
    throw new Damaged("its awaited commit names no commit");
  if (typeof value.fingerprint !== "string" || !HASH.test(value.fingerprint))
    throw new Damaged("its awaited commit has no fingerprint");
  return { story: value.story, head: value.head, fingerprint: value.fingerprint };
}

// The change that records the loop, for the caller's transaction.
export function loopChange(loop: Loop): FileChange {
  const ended = loop.ended && { why: loop.ended.why, reason: loop.ended.reason, at: loop.ended.at };
  if (ended && blockerTextProblem(ended.reason)) throw new Error("DOGGO Stack cannot record an end with that reason.");
  return {
    path: LOOP_PATH,
    content: recordText({
      mode: loop.mode,
      goal: loop.goal,
      armedAt: loop.armedAt,
      story: loop.story,
      base: loop.base && Object.fromEntries(loop.base),
      gateRuns: loop.gateRuns,
      failing: Object.fromEntries(loop.failing),
      lastFailure: loop.lastFailure,
      done: loop.done,
      ended,
      most: loop.most,
      commit: loop.commit,
    }),
  };
}

// ---------------------------------------------------------------- the run

// A run armed now. `base` is the content the story's part of the run starts from.
export function armLoop(
  mode: RunMode,
  goal: LoopGoal,
  story: string,
  base: Map<string, string>,
  armedAt: string,
): Loop {
  return startIn(blankLoop(mode, goal, armedAt), story, base);
}

const blankLoop = (mode: RunMode, goal: LoopGoal, armedAt: string): Loop => ({
  mode,
  goal,
  armedAt,
  story: null,
  base: null,
  gateRuns: 0,
  failing: new Map(),
  lastFailure: null,
  done: [],
  ended: null,
  most: { ...NO_USE },
  commit: null,
});

// The run moves on to a story: what it counts for a story starts again.
export const startIn = (loop: Loop, story: string, base: Map<string, string>): Loop => ({
  ...loop,
  commit: null,
  story,
  base,
  gateRuns: 0,
  failing: new Map(),
  lastFailure: null,
});

export const inLoopGoal = (goal: LoopGoal, story: { id: string; feature: string | null }) =>
  goal.kind === "story" ? story.id === goal.story : story.feature === goal.feature;

export const goalText = (goal: LoopGoal) =>
  goal.kind === "story" ? `the story ${goal.story}` : `every story of the feature ${goal.feature}`;

// One line about the run, for messages.
export const describeLoop = (loop: Loop) =>
  `armed at ${loop.armedAt} in ${loop.mode} mode, with the goal ${goalText(loop.goal)}` +
  (loop.story ? `, on ${loop.story}` : "");

// What a failed check saw, as a hash: its name, how it ended, and the lines that look like failures. Digits are
// left out, so that a time or a count in the output does not make the same failure look new.
export function failureSignature(name: string, run: CheckRun | null): string {
  const lines = run ? failingLines(outputLines(run.output)).shown : [];
  const ended = run ? [run.exit, run.signal, run.timedOut, run.error] : ["not run"];
  return hashContent(JSON.stringify([name, ended, lines]).replace(/\d+/g, "0"));
}

export interface GateSeen {
  // Each check of the run, with its result. A check the baseline already had failing is not the story's failure.
  checks: { name: string; result: "pass" | "fail" | "baseline" | "not-run" }[];
  // The failure the run saw, from failureSignature, or null when it did not fail.
  failure: string | null;
}

// The run after one more gate run on its story, and whether the failure was the same as the last one.
export function countGateRun(loop: Loop, seen: GateSeen | null): { loop: Loop; repeated: boolean } {
  const failing = new Map(loop.failing);
  for (const check of seen?.checks ?? []) {
    if (check.result === "pass") failing.delete(check.name);
    else if (check.result === "fail") failing.set(check.name, (failing.get(check.name) ?? 0) + 1);
  }
  // `gate --red` is counted as a run, and is expected to fail, so it is not a failure to fix.
  const failure = seen ? seen.failure : loop.lastFailure;
  const repeated = seen !== null && failure !== null && failure === loop.lastFailure;
  const gateRuns = loop.gateRuns + 1;
  const most = {
    ...loop.most,
    gateRuns: Math.max(loop.most.gateRuns, gateRuns),
    fixAttempts: Math.max(loop.most.fixAttempts, fixesUsed(failing)),
  };
  return { loop: { ...loop, gateRuns, failing, lastFailure: failure, most }, repeated };
}

export interface Reached {
  limit: LimitName;
  reason: string;
}

// How many files differ between the base and the files now.
export function changedCount(base: Map<string, string>, files: Map<string, string>): number {
  let count = 0;
  for (const [path, hash] of files) if (base.get(path) !== hash) count += 1;
  for (const path of base.keys()) if (!files.has(path)) count += 1;
  return count;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// The first limit the run has reached, or null. `files` is the content now, when it is known, for the changed file
// limit. `gateRun` is true when a gate run is asked for: the gate run limit is then reached once the runs are used,
// and otherwise only when the last of them failed, since a fix would need another.
export function limitReached(
  loop: Loop,
  settings: LoopSettings,
  nowMs: number,
  files: Map<string, string> | null,
  gateRun = false,
): Reached | null {
  const minutes = Math.floor((nowMs - Date.parse(loop.armedAt)) / 60_000);
  if (minutes >= settings.maxMinutes)
    return {
      limit: "minutes",
      reason: `The run has gone on for ${plural(minutes, "minute", "minutes")} since it was armed, and loop.maxMinutes is ${settings.maxMinutes}.`,
    };
  if (loop.done.length >= settings.maxStoriesPerRun) {
    const shown = loop.done.slice(0, 5).join(", ") + (loop.done.length > 5 ? " and more" : "");
    return {
      limit: "stories",
      reason: `${plural(loop.done.length, "story is", "stories are")} Done in this run (${shown}), and loop.maxStoriesPerRun is ${settings.maxStoriesPerRun}.`,
    };
  }
  const story = loop.story ?? "the story";
  for (const [check, count] of loop.failing)
    if (count > settings.maxFixAttempts)
      return {
        limit: "fix-attempts",
        reason: `${check} has failed ${plural(count, "gate run", "gate runs")} in a row on ${story}, after ${plural(count - 1, "fix attempt", "fix attempts")}, and loop.maxFixAttempts is ${settings.maxFixAttempts}.`,
      };
  if (loop.gateRuns >= settings.maxGateRuns && (gateRun || loop.lastFailure !== null))
    return {
      limit: "gate-runs",
      reason: `The gate has run ${plural(loop.gateRuns, "time", "times")} on ${story} in this run, and loop.maxGateRuns is ${settings.maxGateRuns}.`,
    };
  if (loop.base && files) {
    const changed = changedCount(loop.base, files);
    if (changed > settings.maxChangedFiles)
      return {
        limit: "changed-files",
        reason: `${plural(changed, "file has", "files have")} changed since ${story}'s part of the run began, and loop.maxChangedFiles is ${settings.maxChangedFiles}.`,
      };
  }
  return null;
}

// The reason a repeated failure ends the run, whatever loop.maxFixAttempts says (TD-26 item 3).
export const stallReason = (loop: Loop, check: string) =>
  `${check} failed twice in a row on ${loop.story ?? "the story"} with the same failure, so the fix in between made no progress.`;

// What a person should do about the story that a limit blocked.
const BLOCKER_DO: Record<string, string> = {
  "gate-runs": "Look at why the gate keeps running, then fix the cause, or split the story.",
  "fix-attempts": "Look at the failure and the fixes tried, then fix the cause, or give the agent what it lacks.",
  stall: "Look at the failure and the fix tried, then fix the cause, or give the agent what it lacks.",
  "changed-files":
    "Look at the changes: keep what the story needs and undo the rest, or raise loop.maxChangedFiles if the story is that large.",
};

// The blocker a limit leaves on the story, for a person to read.
export function limitBlocker(limit: LimitName, reason: string, at: string): Blocker {
  return { reason: `A limit of the loop was reached. ${reason}`, do: BLOCKER_DO[limit] as string, at };
}

export const endLoop = (loop: Loop, why: EndName, reason: string, at: string): Loop => ({
  ...loop,
  ended: { why, reason, at },
});
