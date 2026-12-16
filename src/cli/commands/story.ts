// `doggo-stack story`: the commands that work on story files and on a story's local progress (TD-25, TD-46).
// `new` writes a Draft (S-010). `approve` locks a story's criteria, in a terminal, and `start` records the content it
// starts from (S-014), and with --loop arms a loop on it (S-017). `block` records why a story cannot go on, and
// `unblock`, in a terminal, clears it.
// `verify`, `signoff`, `review` and `done` close a story (S-015), in story-close.ts.

import { gatesHash, readApprovals } from "../../core/approvals.ts";
import { CONFIG_PATH } from "../../core/bundle.ts";
import { today } from "../../core/clock.ts";
import { cli, named } from "../../core/command.ts";
import { type Gate, type RunMode, readConfig } from "../../core/config.ts";
import { blockerChangeFor, blockerTextProblem, checkpointChange } from "../../core/evidence.ts";
import { takeFingerprint } from "../../core/fingerprint.ts";
import { applyTransaction, withProject } from "../../core/fsx.ts";
import {
  checkpointNumbers,
  checkpointOf,
  findStory,
  LedgerError,
  olderStartWhy,
  type StoryFile,
  startAgain,
  storiesFolder,
  takenNumbers,
  underWay,
} from "../../core/ledger.ts";
import {
  armLoop,
  goalText,
  inLoopGoal,
  type Loop,
  type LoopGoal,
  loopChange,
  pauseCommand,
  startIn,
} from "../../core/loop.ts";
import { REFUSED_PATH, RUN_PATH } from "../../core/run.ts";
import {
  type ApprovalCheck,
  checkApproval,
  KINDS,
  newStoryText,
  nextStoryId,
  parseStory,
  setApproval,
  setStatus,
  slugify,
  specHash,
  staleWhy,
} from "../../core/story.ts";
import { EXIT, type Io, saidYes, UsageError } from "../io.ts";
import { hookProblems, hookWarning, loopFree, refusalText, unattendedRefusals } from "../unattended.ts";
import { runGoesOn } from "./loop.ts";
import { isExpected, needsPerson, projectRoot, reportRecovery } from "./shared.ts";
import { storyDone, storyReview, storySetAside, storySignoff, storyVerify } from "./story-close.ts";
import { blockedWhy, requireApproval, storyArgs } from "./story-shared.ts";

type Subcommand = (args: string[], io: Io) => number;

const subcommands: Record<string, Subcommand> = {
  new: storyNew,
  approve: storyApprove,
  start: storyStart,
  block: storyBlock,
  unblock: storyUnblock,
  verify: storyVerify,
  signoff: storySignoff,
  review: storyReview,
  "set-aside": storySetAside,
  done: storyDone,
};

export function story(args: string[], io: Io): number {
  const [name, ...rest] = args;
  const names = Object.keys(subcommands).join(", ");
  if (name === undefined) throw new UsageError(`${named("story")}: say what to do. It takes: ${names}.`);
  const run = Object.hasOwn(subcommands, name) ? subcommands[name] : undefined;
  if (!run) throw new UsageError(`${named("story")}: unknown subcommand "${name}". It takes: ${names}.`);
  try {
    return run(rest, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`${named(`story ${name}`)}: ${error.message}`);
    return EXIT.failed;
  }
}

// ---------------------------------------------------------------- new

// Words after `new` make the title. `--` ends the options, so a title may start with a hyphen.
function readTitle(args: string[]): string {
  const words: string[] = [];
  let options = true;
  for (const arg of args) {
    if (options && arg === "--") options = false;
    else if (options && arg.startsWith("-") && arg !== "-")
      throw new UsageError(`${named("story new")}: unknown option "${arg}". It takes none.`);
    else words.push(arg);
  }
  const title = words.join(" ").trim();
  if (title === "")
    throw new UsageError(
      `${named("story new")}: give the story a title, for example: ${cli('story new "Sign in with email"')}`,
    );
  if (/[\r\n]/.test(title)) throw new UsageError(`${named("story new")}: the title must be one line.`);
  return title;
}

// Creates a story in Draft at the next free id. It never overwrites a file (S-010, AC-6).
function storyNew(args: string[], io: Io): number {
  const title = readTitle(args);
  const root = projectRoot(io, "story new");
  if (!root) return EXIT.failed;

  return withProject(root, "story new", (recovered) => {
    reportRecovery(io, recovered);
    const folder = storiesFolder(root);
    const id = nextStoryId([...takenNumbers(root, folder), ...checkpointNumbers(root)]);
    const path = `${folder}/${id}-${slugify(title)}.md`;
    const content = newStoryText(id, title);
    // A title that would not read back as written is caught here, before anything is written.
    if (parseStory(content, path).title !== title) throw new Error(`the title did not read back as written: ${title}`);
    // Nothing may be at the path. The number is above every one in the folder, and the write checks again.
    applyTransaction(root, "story new", { writes: [{ path, content, expect: null }] });
    io.out(`Created ${path}, story ${id}, in Draft.`);
    io.out(
      `Next: write the story and its acceptance criteria, then approve it in a terminal with "${cli(`story approve ${id}`)}".`,
    );
    return EXIT.ok;
  });
}

// ---------------------------------------------------------------- approve

// The gates as approved, which a story's approval binds. Refuses while the gates in the config are not those
// (TD-46 item 4).
function approvedGates(root: string, gates: Gate[], hash: string): { date: string } {
  if (gates.length === 0)
    throw new LedgerError(
      `there are no gates in ${CONFIG_PATH}, and a story is approved against the project's checks. ` +
        `Add them under "gates", then approve them in a terminal with "${cli("gate approve")}".`,
    );
  const approved = readApprovals(root).gates;
  if (approved?.hash !== hash)
    throw new LedgerError(
      `${approved ? `the gates in ${CONFIG_PATH} differ from the ones approved on ${approved.date}` : "no gates are approved in this project yet"}, ` +
        `and a story's approval binds the approved gates. Approve them first, in a terminal, with "${cli("gate approve")}".`,
    );
  return { date: approved.date };
}

const KIND_SAYS: Record<(typeof KINDS)[number], string> = {
  test: "each must be shown by a test that passes",
  manual: "a person must sign each one off, in a terminal",
};

// What a person sees before approving: the criteria by kind, with a count of each (TD-38 item 3).
function approvalLines(file: StoryFile, check: ApprovalCheck, gatesDate: string): string[] {
  const { id, type, title, criteria, status } = file.story;
  const lines = [`${id}, a ${type}: ${title}`];
  if (check.state === "stale") lines.push(`Its approval is out of date: ${staleWhy(check)}.`);
  else if (status === "Approved" && check.state === "none")
    lines.push("Its status says Approved, and no approval is recorded in it.");
  const count = (kind: string) => criteria.filter((criterion) => criterion.kind === kind).length;
  const plural = criteria.length === 1 ? "criterion" : "criteria";
  lines.push(
    "",
    `${criteria.length} acceptance ${plural}: ${KINDS.map((kind) => `${count(kind)} ${kind}`).join(", ")}.`,
  );
  const width = Math.max(...criteria.map((criterion) => criterion.id.length));
  for (const kind of KINDS) {
    const these = criteria.filter((criterion) => criterion.kind === kind);
    if (these.length === 0) continue;
    lines.push("", `${these.length} ${kind}: ${KIND_SAYS[kind]}.`);
    for (const criterion of these) lines.push(`  ${criterion.id.padEnd(width)}  ${criterion.text}`);
  }
  if (count("test") === criteria.length)
    lines.push("", "Every criterion is a test, so no person looks at the result before Done.");
  lines.push(
    "",
    `Approving locks these criteria, their kinds and the type, with the gates approved on ${gatesDate}. ` +
      "Changing any of them later needs a new approval.",
    "",
  );
  return lines;
}

// Shows a story's criteria by kind and, when a person confirms at a terminal, writes the approval into its file.
function storyApprove(args: string[], io: Io): number {
  const { id } = storyArgs("approve", args);
  const root = projectRoot(io, "story approve");
  if (!root) return EXIT.failed;
  const file = findStory(root, id);
  const { story } = file;
  if (story.status === "Done") throw new LedgerError(`${id} is Done, and a story that is Done is not approved again.`);
  if (story.criteria.length === 0)
    throw new LedgerError(
      `${id} has no acceptance criteria, so there is nothing to approve. Add rows to the table in ${file.path}.`,
    );
  const { gates } = readConfig(root);
  const hash = gatesHash(gates);
  const check = checkApproval(story, hash);
  if (story.status === "Approved" && check.state === "current") {
    io.out(`${id} is approved already, since ${check.approval.date}. Nothing to do.`);
    return EXIT.ok;
  }
  const gatesApproved = approvedGates(root, gates, hash);
  if (needsPerson(io, "story approve", "approving a story", `story approve ${id}`)) return EXIT.failed;

  for (const line of approvalLines(file, check, gatesApproved.date)) io.out(line);
  if (!saidYes(io.ask(`Approve ${id}? [y/N] `))) {
    io.out("Nothing was approved.");
    return EXIT.failed;
  }

  return withProject(root, "story approve", (recovered) => {
    reportRecovery(io, recovered);
    // What is approved must be what was shown: the same file, and the same gates, still approved.
    const now = findStory(root, id);
    if (now.path !== file.path || now.text !== file.text) {
      io.err(
        `${named("story approve")}: ${file.path} changed while it was on screen. Nothing was approved. ` +
          `Run "${cli(`story approve ${id}`)}" again.`,
      );
      return EXIT.failed;
    }
    const gatesNow = readConfig(root).gates;
    if (gatesHash(gatesNow) !== hash || readApprovals(root).gates?.hash !== hash) {
      io.err(
        `${named("story approve")}: the gates changed while the story was on screen. Nothing was approved. ` +
          `Run "${cli(`story approve ${id}`)}" again.`,
      );
      return EXIT.failed;
    }
    const approval = { spec: specHash(story), gates: hash, date: today() };
    const content = setApproval(setStatus(file.text, file.path, "Approved"), file.path, approval);
    applyTransaction(root, "story approve", { writes: [{ path: file.path, content, expect: file.text }] });
    io.out(`Approved ${id}. ${file.path} now records the approval: commit it with the story.`);
    io.out(`Next: start it with "${cli(`story start ${id}`)}".`);
    return EXIT.ok;
  });
}

// ---------------------------------------------------------------- start

const FEATURE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// What `--loop`, `--mode` and `--feature` ask for, or null without `--loop`.
function loopArgs(values: Map<string, string[]>, flags: Set<string>): { mode?: RunMode; feature?: string } | null {
  const mode = values.get("--mode")?.[0];
  const feature = values.get("--feature")?.[0];
  if (!flags.has("--loop")) {
    if (mode !== undefined || feature !== undefined)
      throw new UsageError(`${named("story start")}: --mode and --feature arm a loop, and are given with --loop.`);
    return null;
  }
  if (mode !== undefined && mode !== "hitl" && mode !== "unattended")
    throw new UsageError(`${named("story start")}: --mode is hitl or unattended, and was given "${mode}".`);
  if (feature !== undefined && !FEATURE.test(feature))
    throw new UsageError(
      `${named("story start")}: "${feature}" is not a feature name: lower case letters, digits and dashes.`,
    );
  return { ...(mode ? { mode: mode as RunMode } : {}), ...(feature ? { feature } : {}) };
}

// Records the start of an approved story: the fingerprint, the hash of every file, and its phase (TD-36, TD-37).
// What was there at the start is what Done later compares against, so a start is never recorded twice.
// With `--loop` it arms a loop on the story too (S-017). While a loop is armed, the story it starts must be part of
// the loop's goal, and the run moves on to it.
function storyStart(args: string[], io: Io): number {
  const { id, values, flags } = storyArgs("start", args, { options: ["--mode", "--feature"], flags: ["--loop"] });
  const arming = loopArgs(values, flags);
  const root = projectRoot(io, "story start");
  if (!root) return EXIT.failed;
  return withProject(root, "story start", (recovered) => {
    reportRecovery(io, recovered);
    const config = readConfig(root);
    const armed = arming ? noLoopYet(root) : runGoesOn(root, "story start");
    const { story } = findStory(root, id);
    requireApproval(story, gatesHash(config.gates));
    const checkpoint = checkpointOf(root, id);
    if (checkpoint.blocked) throw new LedgerError(blockedWhy(id, checkpoint));
    let goal: LoopGoal | null = null;
    let warning: string[] = [];
    if (arming) {
      goal = arming.feature ? { kind: "feature", feature: arming.feature } : { kind: "story", story: id };
      if (!inLoopGoal(goal, story))
        throw new LedgerError(
          `${id} is not part of the feature ${arming.feature}, so a loop with that goal cannot start on it.`,
        );
      // An unattended run starts only from a known state (S-034, TD-35 item 1). The approval and the single loop
      // are checked above for every loop.
      if ((arming.mode ?? config.loop.mode) === "unattended") {
        const refusals = unattendedRefusals(root);
        if (refusals.length > 0)
          throw new LedgerError(`an unattended run cannot be armed here. ${refusalText(refusals)}`);
      } else warning = hookWarning(hookProblems(root));
    } else if (armed && !inLoopGoal(armed.goal, story))
      throw new LedgerError(
        `a loop is armed with the goal ${goalText(armed.goal)}, and ${id} is not part of it. ` +
          `Disarm the loop with "${pauseCommand()}" first, or start a story of its goal.`,
      );
    const { started, restart: outdated } = underWay(root);
    const at = new Date().toISOString();
    if (started?.story.id === id && checkpoint.start) {
      if (!arming && (!armed || armed.story === id)) {
        io.out(`${id} is started already, since ${checkpoint.start.at}. Nothing was changed.`);
        return EXIT.ok;
      }
      // Arming on a story that is started already, or a loop that moves on to it: its part of the run begins now.
      const now = takeFingerprint(root);
      const run = arming
        ? armLoop(arming.mode ?? config.loop.mode, goal as LoopGoal, id, now.files, at)
        : startIn(armed as Loop, id, now.files);
      // The last run's record stays until the next run is armed (S-037).
      applyTransaction(root, "story start", {
        writes: [loopChange(run), now.cache],
        removes: arming ? [RUN_PATH, REFUSED_PATH] : [],
      });
      io.out(`${id} is started already, since ${checkpoint.start.at}, and its start is kept.`);
      io.out(arming ? armedLine(run) : `The loop moves on to ${id}.`);
      for (const line of warning) io.err(line);
      return EXIT.ok;
    }
    if (started)
      throw new LedgerError(
        `${started.story.id} is started, and one story is worked on at a time. Take it to Done before starting ${id}.`,
      );
    // A story whose start is out of date is started again before any other: its work is in the tree.
    const restart = outdated.map((file) => file.story.id);
    if (restart[0] && !restart.includes(id))
      throw new LedgerError(
        `${olderStartWhy(restart[0])}. ${startAgain(restart[0])} One story is worked on at a time, so take it to Done before starting ${id}.`,
      );
    const now = takeFingerprint(root);
    const startedAgain = restart.includes(id);
    const start = { fingerprint: now.fingerprint, files: now.files, at, ...(startedAgain ? { again: true } : {}) };
    const run = arming
      ? armLoop(arming.mode ?? config.loop.mode, goal as LoopGoal, id, now.files, at)
      : armed && startIn(armed, id, now.files);
    applyTransaction(root, "story start", {
      writes: [
        checkpointChange({ ...checkpoint, phase: "start", start }),
        now.cache,
        ...(run ? [loopChange(run)] : []),
      ],
      removes: arming ? [RUN_PATH, REFUSED_PATH] : [],
    });
    const count = now.files.size === 1 ? "1 file" : `${now.files.size} files`;
    io.out(
      `Started ${id}. The content of the project's ${count} is recorded, so that Done can tell what the story changed.`,
    );
    if (startedAgain)
      io.out(
        "Its earlier start is out of date, since an older DOGGO Stack wrote it, so what the story changed before now is " +
          `in no list. Before Done a person looks at it, and confirms it with "${cli(`story signoff ${id}`)}".`,
      );
    if (run) io.out(arming ? armedLine(run) : `The loop moves on to ${id}.`);
    for (const line of warning) io.err(line);
    io.out(
      story.type === "feature" || story.type === "fix"
        ? `Next: write its tests, name them in its "tests" field, and run "${cli("gate --red")}" to see them fail before the code is written.`
        : `Next: make the change, then run "${cli("gate")}". A ${story.type} needs no failing tests first.`,
    );
    return EXIT.ok;
  });
}

// Refuses a second loop in the same working tree, naming the first (TD-35 item 1).
function noLoopYet(root: string): null {
  const busy = loopFree(root);
  if (busy) throw new LedgerError(`${busy.reason}. ${busy.todo}`);
  return null;
}

const armedLine = (run: Loop) =>
  `Armed a loop in ${run.mode} mode, with the goal ${goalText(run.goal)}. Its limits are counted from now. ` +
  `Disarm it with "${pauseCommand()}".`;

// ---------------------------------------------------------------- block and unblock

// A blocker's reason, or what to do, from its option.
function blockerText(values: Map<string, string[]>, option: string): string {
  const value = values.get(option)?.[0];
  if (value === undefined)
    throw new UsageError(
      `${named("story block")}: say why, and what a person should do, for example: ${cli('story block S-001 --reason "The API key is missing." --do "Add it to .env."')}`,
    );
  const problem = blockerTextProblem(value);
  if (problem) throw new UsageError(`${named("story block")}: ${option} ${problem}.`);
  return value.trim();
}

// Records why a story cannot go on, and what a person should do. Nothing else in the checkpoint changes.
// An agent may block a story, so no terminal is needed.
function storyBlock(args: string[], io: Io): number {
  const { id, values } = storyArgs("block", args, { options: ["--reason", "--do"] });
  const reason = blockerText(values, "--reason");
  const todo = blockerText(values, "--do");
  const root = projectRoot(io, "story block");
  if (!root) return EXIT.failed;
  return withProject(root, "story block", (recovered) => {
    reportRecovery(io, recovered);
    const { story } = findStory(root, id);
    if (story.status === "Done") throw new LedgerError(`${id} is Done, so there is nothing to block.`);
    const checkpoint = checkpointOf(root, id);
    if (checkpoint.blocked)
      throw new LedgerError(`${blockedWhy(id, checkpoint)} A blocker is not replaced, so the first reason is kept.`);
    const blocked = { reason, do: todo, at: new Date().toISOString() };
    applyTransaction(root, "story block", { writes: [blockerChangeFor(root, id, blocked)] });
    io.out(`Blocked ${id}: ${reason}`);
    io.out(`What a person should do: ${todo}`);
    io.out(`Once that is done, a person unblocks it in a terminal with "${cli(`story unblock ${id}`)}".`);
    return EXIT.ok;
  });
}

// Clears a story's blocker when a person confirms at a terminal. A block is for a person to look at, whether an agent
// or a limit set it, so an agent cannot clear it. Nothing else in the checkpoint changes.
function storyUnblock(args: string[], io: Io): number {
  const { id } = storyArgs("unblock", args);
  const root = projectRoot(io, "story unblock");
  if (!root) return EXIT.failed;
  findStory(root, id);
  const shown = checkpointOf(root, id).blocked;
  if (!shown) {
    io.out(`${id} is not blocked. Nothing to do.`);
    return EXIT.ok;
  }
  io.out(`${id} is blocked, since ${shown.at}: ${shown.reason}`);
  io.out(`What a person should do: ${shown.do}`);
  if (needsPerson(io, "story unblock", "unblocking a story", `story unblock ${id}`)) return EXIT.failed;
  if (!saidYes(io.ask(`Is that done? Unblock ${id}? [y/N] `))) {
    io.out("Nothing was changed.");
    return EXIT.failed;
  }
  return withProject(root, "story unblock", (recovered) => {
    reportRecovery(io, recovered);
    const checkpoint = checkpointOf(root, id);
    const now = checkpoint.blocked;
    if (!now || now.reason !== shown.reason || now.do !== shown.do || now.at !== shown.at) {
      io.err(
        `${named("story unblock")}: the blocker of ${id} changed while it was on screen. Nothing was changed. ` +
          `Run "${cli(`story unblock ${id}`)}" again.`,
      );
      return EXIT.failed;
    }
    applyTransaction(root, "story unblock", { writes: [blockerChangeFor(root, id, null)] });
    io.out(`Unblocked ${id}. Nothing else was changed.`);
    return EXIT.ok;
  });
}
