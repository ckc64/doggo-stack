// The record a run leaves (S-037, TD-35 item 7, TD-51 item 8): its mode and goal, when it was armed and when it
// ended, how it ended and why, the stories it closed, what it used of each limit and the assumptions it took.
//
// It is one file in .doggo-stack/local/, for a person to read after the run. It is written when the run ends, and
// again when the loop is disarmed, and the next arming removes it. While a run goes on, its state is the loop's
// record, and this one is not read by anything that decides. This module builds the record and reads it, and writes
// nothing itself.
import { type LoopSettings, type RunMode, readConfig } from "./config.ts";
import {
  Damaged,
  isObject,
  isTimestamp,
  LOCAL_DIR,
  onlyKeys,
  readRecord,
  recordText,
  STORY_ID,
  type Unusable,
} from "./evidence.ts";
import { type FileChange, readProjectFile, UnsafePathError } from "./fsx.ts";
import { readLedger } from "./ledger.ts";
import { changedCount, type EndName, fixesUsed, type Loop, type LoopGoal, readLoop } from "./loop.ts";
import { loopAssumptions } from "./story.ts";

export const RUN_PATH = `${LOCAL_DIR}/run.json`;
// The session that armed the last run, which the guard notes as it lets the arming through (S-038).
export const ARMED_BY_PATH = `${LOCAL_DIR}/armed-by.json`;
// Each denial the guard made while a loop was armed, one JSON object a line, for the run's record (S-038).
export const REFUSED_PATH = `${LOCAL_DIR}/refused.jsonl`;

// A tool call the guard denied while a loop was armed: when, what was asked for, and the reason it gave.
export interface Refused {
  at: string;
  command: string;
  reason: string;
}

// How a run ended, in the four words of the goal loop (ARCHITECTURE section 6, TD-50 item 30).
export const EXITS = ["Done", "Blocked", "Waiting", "Budget"] as const;
export type Exit = (typeof EXITS)[number];

// The end a run's record gives for each way the CLI ends a run: the goal met is Done, a limit of the run is Budget,
// and a limit that says the story went wrong blocks it. A commit that a person has to make is Waiting. The context
// budget is a Budget too.
export function exitOf(why: EndName): Exit {
  if (why === "goal") return "Done";
  if (why === "commit") return "Waiting";
  return why === "minutes" || why === "stories" || why === "context" ? "Budget" : "Blocked";
}

// One limit of the run, by its setting, with how much the run used and how much was allowed. For a limit counted
// for each story, the use is the most that one story used.
export interface LimitUse {
  setting: string;
  used: number;
  allowed: number;
}

export interface RunRecord {
  mode: RunMode;
  goal: LoopGoal;
  armedAt: string;
  endedAt: string;
  // When the loop was disarmed, or null while it is still armed.
  disarmedAt: string | null;
  exit: Exit;
  why: string;
  done: string[];
  limits: LimitUse[];
  // Each assumption with the story whose notes hold it.
  assumptions: { story: string; text: string }[];
  // Each tool call the guard denied during the run.
  refused: Refused[];
}

export type RunRead = { state: "none" } | Unusable | { state: "ok"; run: RunRecord };

// What the run used of each limit, up to `endedMs`. `files` is the content then, for the files changed on the story
// the run is on. It is null when that is not known, and the story's count is then left out.
export function limitUse(
  loop: Loop,
  settings: LoopSettings,
  endedMs: number,
  files: Map<string, string> | null,
): LimitUse[] {
  const changed = loop.base && files ? changedCount(loop.base, files) : 0;
  return [
    {
      setting: "loop.maxMinutes",
      used: Math.max(0, Math.floor((endedMs - Date.parse(loop.armedAt)) / 60_000)),
      allowed: settings.maxMinutes,
    },
    { setting: "loop.maxStoriesPerRun", used: loop.done.length, allowed: settings.maxStoriesPerRun },
    {
      setting: "loop.maxGateRuns",
      used: Math.max(loop.most.gateRuns, loop.gateRuns),
      allowed: settings.maxGateRuns,
    },
    {
      setting: "loop.maxFixAttempts",
      used: Math.max(loop.most.fixAttempts, fixesUsed(loop.failing)),
      allowed: settings.maxFixAttempts,
    },
    {
      setting: "loop.maxChangedFiles",
      used: Math.max(loop.most.changedFiles, changed),
      allowed: settings.maxChangedFiles,
    },
  ];
}

// The stories the run worked on: those it closed, then the one it was on.
export const workedOn = (loop: Loop) => [
  ...loop.done,
  ...(loop.story && !loop.done.includes(loop.story) ? [loop.story] : []),
];

// How a run ended, when, and why.
export interface RunEnd {
  exit: Exit;
  why: string;
  at: string;
}

// The record of a run that ended as `end` says. `files` is the content at the end, when it is known.
export function runRecord(
  root: string,
  loop: Loop,
  end: RunEnd,
  disarmedAt: string | null,
  files: Map<string, string> | null,
): RunRecord {
  const texts = new Map(readLedger(root).stories.map((file) => [file.story.id, file.text]));
  return {
    mode: loop.mode,
    goal: loop.goal,
    armedAt: loop.armedAt,
    endedAt: end.at,
    disarmedAt,
    exit: end.exit,
    why: end.why,
    done: loop.done,
    limits: limitUse(loop, readConfig(root).loop, Date.parse(end.at), files),
    assumptions: workedOn(loop).flatMap((story) =>
      loopAssumptions(texts.get(story) ?? "").map((text) => ({ story, text })),
    ),
    refused: readRefused(root, loop.armedAt),
  };
}

// The guard's denials since `since`. A line that cannot be read is left out: the record is for a person to read.
export function readRefused(root: string, since: string): Refused[] {
  let text: string;
  try {
    text = readProjectFile(root, REFUSED_PATH)?.content.toString("utf8") ?? "";
  } catch (error) {
    if (error instanceof UnsafePathError) return [];
    throw error;
  }
  const refused: Refused[] = [];
  for (const line of text.split("\n")) {
    try {
      const data: unknown = JSON.parse(line);
      if (!isObject(data) || !isTimestamp(data.at) || !isText(data.command) || !isText(data.reason)) continue;
      if (Date.parse(data.at as string) >= Date.parse(since))
        refused.push({ at: data.at as string, command: data.command, reason: data.reason });
    } catch {}
  }
  return refused;
}

// The line that records one denial.
export const refusedLine = (refused: Refused) =>
  `${JSON.stringify({ at: refused.at, command: refused.command, reason: refused.reason })}\n`;

// When the session armed an unattended run that is still armed, or whose record is the last one, the time it was
// armed. Null otherwise: an arming the CLI then refused armed nothing, so it does not count (S-038, TD-51 item 6).
// What an older DOGGO Stack recorded is gone by too, since it only ever holds the session back, and where a run's record
// does not say enough, the session is held back (S-051). With no record of a run there is nothing to hold it to: the
// arming was refused, or a person has put an older loop's record away.
export function armedFromSession(root: string, session: string): string | null {
  const read = readRecord(root, ARMED_BY_PATH, (data) => {
    onlyKeys(data, ["schema", "session", "at"]);
    if (!isText(data.session) || !isTimestamp(data.at)) throw new Damaged("it names no session and time");
    return { session: data.session, at: data.at as string };
  });
  const note = read.state === "ok" ? read.data : read.state === "unreadable" ? read.older : undefined;
  if (note?.session !== session) return null;
  const at = time(note.at) ?? "an unknown time";
  const last = lastArmed(root);
  if (!last || last.mode === "hitl" || Date.parse(String(last.armedAt)) < Date.parse(at)) return null;
  return time(last.armedAt) ?? at;
}
const time = (value: unknown): string | null => (isTimestamp(value) ? (value as string) : null);

// The mode of the run that is armed, or else of the last one, and when it was armed. Null when no record says.
function lastArmed(root: string): { mode?: unknown; armedAt?: unknown } | null {
  const loop = readLoop(root);
  if (loop.state === "armed") return loop.loop;
  if (loop.state === "unreadable" && loop.older) return loop.older;
  const run = readRun(root);
  return run.state === "ok" ? run.run : run.state === "unreadable" ? (run.older ?? null) : null;
}

// The note of the session that is arming a run.
export const armedByChange = (session: string, at: string): FileChange => ({
  path: ARMED_BY_PATH,
  content: recordText({ session, at }),
});

// The change that records the run, for the caller's transaction.
export function runChange(run: RunRecord): FileChange {
  return {
    path: RUN_PATH,
    content: recordText({
      mode: run.mode,
      goal: run.goal,
      armedAt: run.armedAt,
      endedAt: run.endedAt,
      disarmedAt: run.disarmedAt,
      exit: run.exit,
      why: run.why,
      done: run.done,
      limits: run.limits.map((limit) => ({ setting: limit.setting, used: limit.used, allowed: limit.allowed })),
      assumptions: run.assumptions.map((assumption) => ({ story: assumption.story, text: assumption.text })),
      refused: run.refused.map((refused) => ({ at: refused.at, command: refused.command, reason: refused.reason })),
    }),
  };
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isText = (value: unknown): value is string => typeof value === "string" && value.length > 0;

// Reads the last run's record. Never throws for what is on disk: a record that cannot be used says why.
export function readRun(root: string): RunRead {
  const read = readRecord(root, RUN_PATH, (data): RunRecord => {
    onlyKeys(data, [
      "schema",
      "mode",
      "goal",
      "armedAt",
      "endedAt",
      "disarmedAt",
      "exit",
      "why",
      "done",
      "limits",
      "assumptions",
      "refused",
    ]);
    if (data.mode !== "hitl" && data.mode !== "unattended") throw new Damaged("its mode is not hitl or unattended");
    if (!isObject(data.goal)) throw new Damaged("its goal is not a record");
    if (!isTimestamp(data.armedAt) || !isTimestamp(data.endedAt)) throw new Damaged("its times are not ISO timestamps");
    if (data.disarmedAt !== null && !isTimestamp(data.disarmedAt))
      throw new Damaged("when it was disarmed is not an ISO timestamp");
    if (!EXITS.includes(data.exit as Exit)) throw new Damaged("its end is not Done, Blocked, Waiting or Budget");
    if (!isText(data.why)) throw new Damaged("it gives no reason for its end");
    if (!Array.isArray(data.done) || !data.done.every((id) => typeof id === "string" && STORY_ID.test(id)))
      throw new Damaged("its stories Done are not story ids");
    if (
      !Array.isArray(data.limits) ||
      !data.limits.every(
        (limit) => isObject(limit) && isText(limit.setting) && isCount(limit.used) && isCount(limit.allowed),
      )
    )
      throw new Damaged("its limits are not settings with what was used and allowed");
    if (
      !Array.isArray(data.assumptions) ||
      !data.assumptions.every(
        (assumption) => isObject(assumption) && STORY_ID.test(String(assumption.story)) && isText(assumption.text),
      )
    )
      throw new Damaged("its assumptions do not each name a story");
    if (
      !Array.isArray(data.refused) ||
      !data.refused.every(
        (refused) => isObject(refused) && isTimestamp(refused.at) && isText(refused.command) && isText(refused.reason),
      )
    )
      throw new Damaged("its refusals do not each give a time, a command and a reason");
    return {
      mode: data.mode,
      goal: data.goal as LoopGoal,
      armedAt: data.armedAt as string,
      endedAt: data.endedAt as string,
      disarmedAt: data.disarmedAt as string | null,
      exit: data.exit as Exit,
      why: data.why,
      done: data.done as string[],
      limits: data.limits as LimitUse[],
      assumptions: data.assumptions as RunRecord["assumptions"],
      refused: data.refused as Refused[],
    };
  });
  if (read.state === "missing") return { state: "none" };
  return read.state === "ok" ? { state: "ok", run: read.data } : read;
}
