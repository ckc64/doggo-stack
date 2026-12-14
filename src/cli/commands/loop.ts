// `doggo-stack loop pause` (S-017): disarms the armed loop and says how its run went. Also the check that each
// command doing a story's work makes first while a loop is armed: the limits are counted by the CLI, on every call,
// and not left to the model (TD-35 item 2).
import { cli, named } from "../../core/command.ts";
import { checkCommit, headCommit } from "../../core/commit.ts";
import { readConfig } from "../../core/config.ts";
import { BLOCKER_TEXT_MAX, checkpointChange, unusable } from "../../core/evidence.ts";
import { takeFingerprint } from "../../core/fingerprint.ts";
import { applyTransaction, type FileChange, withProject } from "../../core/fsx.ts";
import { checkpointOf, LedgerError, readLedger, startedStory } from "../../core/ledger.ts";
import {
  blocksStory,
  changedCount,
  describeLoop,
  type EndName,
  endLoop,
  goalText,
  LOOP_PATH,
  type Loop,
  limitBlocker,
  limitReached,
  loopChange,
  pauseCommand,
  type Reached,
  readLoop,
} from "../../core/loop.ts";
import { type Action, route, sentence } from "../../core/router.ts";
import { exitOf, type Refused, RUN_PATH, type RunEnd, runChange, runRecord } from "../../core/run.ts";
import { EXIT, type Io, parseFlags, UsageError } from "../io.ts";
import { routerState } from "../unattended.ts";
import { isExpected, projectRoot, reportRecovery } from "./shared.ts";

type Subcommand = (args: string[], io: Io) => number;

const subcommands: Record<string, Subcommand> = { pause: loopPause };

export function loop(args: string[], io: Io): number {
  const [name, ...rest] = args;
  const names = Object.keys(subcommands).join(", ");
  if (name === undefined) throw new UsageError(`${named("loop")}: say what to do. It takes: ${names}.`);
  const run = Object.hasOwn(subcommands, name) ? subcommands[name] : undefined;
  if (!run) throw new UsageError(`${named("loop")}: unknown subcommand "${name}". It takes: ${names}.`);
  try {
    return run(rest, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`${named(`loop ${name}`)}: ${error.message}`);
    return EXIT.failed;
  }
}

// ---------------------------------------------------------------- ending a run

// The blocker that a limit leaves on the story the run is on, when the story is started and not blocked already:
// the first reason is kept (TD-47 item 54). Null when there is none to leave.
export function blockerChange(root: string, loop: Loop, why: EndName, reason: string, at: string): FileChange | null {
  if (why === "goal" || !blocksStory(why) || !loop.story) return null;
  if (startedStory(root)?.story.id !== loop.story) return null;
  const checkpoint = checkpointOf(root, loop.story);
  return checkpoint.blocked ? null : checkpointChange({ ...checkpoint, blocked: limitBlocker(why, reason, at) });
}

// The changes that end a run at a limit, or with its goal met, its record included (S-037). A limit that says the
// story has gone wrong also blocks the story, for a person to look. `files` is the content now, when it is known.
export function endChanges(
  root: string,
  loop: Loop,
  why: EndName,
  reason: string,
  files: Map<string, string> | null = filesNow(root, loop),
): { writes: FileChange[]; blocked: boolean } {
  const at = new Date().toISOString();
  const blocker = blockerChange(root, loop, why, reason, at);
  const ended = endLoop(loop, why, reason, at);
  const run = runRecord(root, ended, { exit: exitOf(why), why: reason, at }, null, files);
  return { writes: [loopChange(ended), runChange(run), ...(blocker ? [blocker] : [])], blocked: blocker !== null };
}

// A text cut to the length a blocker and a run's end may have.
const clip = (text: string) => (text.length > BLOCKER_TEXT_MAX ? `${text.slice(0, BLOCKER_TEXT_MAX - 3)}...` : text);

// A commit that does not hold what Done verified (S-041): why, as the run's end gives it, and the blocker it leaves on
// the story, which is Done, for a person to look. The first blocker is kept.
function commitFailure(root: string, loop: Loop): { why: string; todo: string; blocker: FileChange | null } | null {
  if (!loop.commit) return null;
  const check = checkCommit(root, loop.commit, readConfig(root).paths.secrets);
  if (check.state !== "failed") return null;
  const why = clip(`${sentence(check.reason)}.`);
  const todo = clip(check.todo);
  const checkpoint = checkpointOf(root, loop.commit.story);
  const blocked = { reason: why, do: todo, at: new Date().toISOString() };
  return { why, todo, blocker: checkpoint.blocked ? null : checkpointChange({ ...checkpoint, blocked }) };
}

// Whether the run's story is blocked now, and what a person does then.
function blockedNote(root: string, loop: Loop): string | null {
  if (!loop.story || startedStory(root)?.story.id !== loop.story) return null;
  if (!checkpointOf(root, loop.story).blocked) return null;
  return `${loop.story} is blocked for a person to look. Once that is done, a person unblocks it in a terminal with "${cli(`story unblock ${loop.story}`)}".`;
}

// What a command that cannot go on says about the run.
function endedWhy(root: string, loop: Loop, reason: string): string {
  const blocked = blockedNote(root, loop);
  return (
    `the loop's run has ended. ${reason}` +
    (blocked ? ` ${blocked}` : "") +
    ` Disarm the loop with "${pauseCommand()}", then go on by hand or arm a new run.`
  );
}

// The content now, when the run counts the files changed on its story. Read through the cache.
const filesNow = (root: string, loop: Loop) => (loop.base ? takeFingerprint(root).files : null);

// Called under the lock by each command that does a story's work, before it does anything. With no loop armed it
// returns null. Refuses when the run has ended, and when a limit is reached, after recording the end. `gateRun` is
// true for the commands that run the gate.
export function runGoesOn(root: string, label: string, options: { gateRun?: boolean } = {}): Loop | null {
  const read = readLoop(root);
  if (read.state === "none") return null;
  if (read.state === "unreadable")
    throw new LedgerError(
      `the loop's record, ${LOOP_PATH}, ${unusable(read)}, so its limits cannot be counted. ` +
        `Remove it with "${pauseCommand()}", which disarms the loop.`,
    );
  const armed = read.loop;
  if (armed.ended) throw new LedgerError(endedWhy(root, armed, armed.ended.reason));
  // The commit of the story closed last comes first: nothing else goes on until it is made, and made as it should be.
  const failure = commitFailure(root, armed);
  if (failure) {
    const at = new Date().toISOString();
    const ended = endLoop(armed, "commit-check", failure.why, at);
    const run = runRecord(root, ended, { exit: exitOf("commit-check"), why: failure.why, at }, null, null);
    applyTransaction(root, label, {
      writes: [loopChange(ended), runChange(run), ...(failure.blocker ? [failure.blocker] : [])],
    });
    throw new LedgerError(
      endedWhy(root, armed, `${failure.why} ${armed.commit?.story} is blocked for a person to look. ${failure.todo}`),
    );
  }
  if (armed.commit && checkCommit(root, armed.commit, readConfig(root).paths.secrets).state === "due")
    throw new LedgerError(
      `${armed.commit.story} is Done, and its work is not committed yet, so nothing else goes on until it is: run the commit that "${cli("next")}" gives.`,
    );
  const reached = limitReached(armed, readConfig(root).loop, Date.now(), filesNow(root, armed), options.gateRun);
  if (!reached) return armed;
  applyTransaction(root, label, { writes: endChanges(root, armed, reached.limit, reached.reason).writes });
  throw new LedgerError(endedWhy(root, armed, reached.reason));
}

// What closing a story does to the armed run, under the lock and in the same transaction as Done: the story is
// counted, and the run ends when its goal is met or it has closed as many stories as it may (TD-35 item 2).
export function doneInLoop(
  root: string,
  id: string,
  files: Map<string, string>,
  fingerprint: string,
): { writes: FileChange[]; note: string | null } {
  const read = readLoop(root);
  if (read.state !== "armed" || read.loop.ended || read.loop.story !== id) return { writes: [], note: null };
  const changed = read.loop.base ? changedCount(read.loop.base, files) : 0;
  const config = readConfig(root);
  // With the commit authorisation, the run commits the story's work next, and checks that commit (S-040, S-041).
  const head = read.loop.mode === "unattended" && config.policy.standing.commit ? headCommit(root) : null;
  const loop: Loop = {
    ...read.loop,
    most: { ...read.loop.most, changedFiles: Math.max(read.loop.most.changedFiles, changed) },
    story: null,
    base: null,
    gateRuns: 0,
    failing: new Map(),
    lastFailure: null,
    done: [...read.loop.done, id],
    commit: head ? { story: id, head, fingerprint } : null,
  };
  const goal = loop.goal;
  const ledger = readLedger(root);
  const met =
    goal.kind === "story"
      ? goal.story === id
      : !ledger.broken &&
        ledger.stories.every(
          (file) => file.story.feature !== goal.feature || file.story.id === id || file.story.status === "Done",
        );
  const at = new Date().toISOString();
  const ending = (why: EndName, reason: string) => {
    const ended = endLoop(loop, why, reason, at);
    return [loopChange(ended), runChange(runRecord(root, ended, { exit: exitOf(why), why: reason, at }, null, null))];
  };
  // Without the commit authorisation, an unattended run leaves each story's work for a person to commit, so it ends
  // at each Done: the next story would start on a tree that is not clean (S-040).
  const commitNote =
    loop.mode === "unattended" && !config.policy.standing.commit
      ? `${id} is Done, and its work is not committed. The commit authorisation, policy.standing.commit, is off, so an unattended run ends after each story is Done: a person commits the work, then arms the next run.`
      : null;
  if (met) {
    const reason = `The goal is met: ${goalText(goal)} is Done.${commitNote ? ` ${commitNote}` : ""}`;
    return {
      writes: ending("goal", reason),
      note: `${reason} The run has ended. Disarm the loop with "${pauseCommand()}".`,
    };
  }
  if (commitNote)
    return {
      writes: ending("commit", commitNote),
      note: `${commitNote} The run has ended. Disarm the loop with "${pauseCommand()}".`,
    };
  const reached = limitReached(loop, config.loop, Date.now(), null);
  if (!reached) return { writes: [loopChange(loop)], note: null };
  return {
    writes: ending(reached.limit, reached.reason),
    note: `A limit of the loop was reached. ${reached.reason} The run has ended. Disarm the loop with "${pauseCommand()}".`,
  };
}

// How a run ended that a person, or the agent, disarmed before the CLI ended it (S-037): a story it blocked, the goal
// met, or a wait for a person, as the router sees it now.
function pausedEnd(root: string, armed: Loop, at: string): RunEnd {
  if (armed.story && startedStory(root)?.story.id === armed.story) {
    const blocked = checkpointOf(root, armed.story).blocked;
    if (blocked) return { exit: "Blocked", why: `${armed.story} is blocked: ${blocked.reason}`, at };
  }
  let action: Action;
  try {
    action = route(routerState(root), armed.goal, armed.mode);
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    return {
      exit: "Waiting",
      why: `The loop was disarmed, and what comes next cannot be worked out: ${error.message}`,
      at,
    };
  }
  if (action.action === "finished") return { exit: "Done", why: action.reason, at };
  if (action.who === "agent" && action.action !== "stop")
    return {
      exit: "Waiting",
      why:
        `The loop was disarmed before its run ended, with the agent's next action still to take: ` +
        `${action.action}${action.story ? ` ${action.story}` : ""}.`,
      at,
    };
  return { exit: "Waiting", why: action.reason, at };
}

// ---------------------------------------------------------------- pause

const minutesSince = (at: string) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60_000));

// Disarms the loop. A limit that is reached and not yet recorded blocks the story first, so that pausing never
// steps over it. A record that cannot be read is removed: it arms nothing that can be counted.
function loopPause(args: string[], io: Io): number {
  parseFlags("loop pause", args, []);
  const root = projectRoot(io, "loop pause");
  if (!root) return EXIT.failed;
  return withProject(root, "loop pause", (recovered) => {
    reportRecovery(io, recovered);
    const read = readLoop(root);
    if (read.state === "none") {
      io.out("No loop is armed. Nothing to do.");
      return EXIT.ok;
    }
    if (read.state === "unreadable") {
      applyTransaction(root, "loop pause", { removes: [LOOP_PATH] });
      io.out(
        read.older
          ? "The loop's record was out of date, since an older DOGGO Stack wrote it, and was removed. No loop is armed " +
              `now. Arm a new run with "${cli("story start <id> --loop")}".`
          : `The loop's record could not be read (${read.why}), and was removed. No loop is armed now.`,
      );
      return EXIT.ok;
    }
    const armed = read.loop;
    const files = filesNow(root, armed);
    const at = new Date().toISOString();
    // A commit that does not hold what Done verified ends the run Blocked, whatever else it reached (S-041).
    const failure = commitFailure(root, armed);
    const reached = armed.ended || failure ? null : limitReached(armed, readConfig(root).loop, Date.now(), files);
    const blocker = failure
      ? failure.blocker
      : reached && blockerChange(root, armed, reached.limit, reached.reason, at);
    const end: RunEnd = failure
      ? {
          exit: exitOf("commit-check"),
          why: failure.why,
          at: armed.ended?.why === "commit-check" ? armed.ended.at : at,
        }
      : armed.ended
        ? { exit: exitOf(armed.ended.why), why: armed.ended.reason, at: armed.ended.at }
        : reached
          ? { exit: exitOf(reached.limit), why: reached.reason, at }
          : pausedEnd(root, armed, at);
    const run = runRecord(root, armed, end, at, files);
    const writes = [...(blocker ? [blocker] : []), runChange(run)];
    applyTransaction(root, "loop pause", { writes, removes: [LOOP_PATH] });
    for (const line of summary(armed, reached)) io.out(line);
    const blocked = blockedNote(root, armed);
    if (blocked) io.out(blocked);
    if (failure) io.out(`${failure.why} ${armed.commit?.story} is blocked for a person to look. ${failure.todo}`);
    for (const line of refusals(run.refused)) io.out(line);
    io.out(`The run ended ${end.exit}. Its record is in ${RUN_PATH}, until the next run is armed.`);
    return EXIT.ok;
  });
}

// What DOGGO Stack refused during the run, for the person to see (S-061). Each command is the agent's own text, so it is
// shown as a quoted string, on one line.
function refusals(refused: Refused[]): string[] {
  if (refused.length === 0) return [];
  return [
    `DOGGO Stack refused ${refused.length === 1 ? "a command" : `${refused.length} commands`} during the run:`,
    ...refused.map(
      ({ command }) => `  ${JSON.stringify(command.length > 160 ? `${command.slice(0, 157)}...` : command)}`,
    ),
  ];
}

// How the run went, in a few lines.
function summary(armed: Loop, reached: Reached | null): string[] {
  const done = armed.done.length === 0 ? "no story" : armed.done.join(", ");
  const lines = [
    `Disarmed the loop ${describeLoop(armed)}.`,
    `It ran for ${minutesSince(armed.armedAt)} minutes, and closed ${done}.`,
  ];
  const end = armed.ended ?? (reached && { why: reached.limit, reason: reached.reason });
  if (!end) lines.push("It had reached no limit.");
  else if (end.why === "goal") lines.push(`It ended with its goal met: ${goalText(armed.goal)}.`);
  else lines.push(`It ended at a limit. ${end.reason}`);
  return lines;
}
