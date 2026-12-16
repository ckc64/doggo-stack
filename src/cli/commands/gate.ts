// `doggo-stack gate`: the checks every story must pass, set in the config (TD-27, TD-37, TD-46).
// `gate` runs them and records what it saw. `gate --red` runs the started story's test files and records that they
// failed. `gate baseline` records, in a terminal, the checks that fail before any story starts. `gate approve` shows
// how the gates differ from the approved ones and approves them, in a terminal.

import { APPROVALS_PATH, ApprovalsError, approvalsText, gatesHash, readApprovals } from "../../core/approvals.ts";
import { CONFIG_PATH } from "../../core/bundle.ts";
import { today } from "../../core/clock.ts";
import { cli, named } from "../../core/command.ts";
import { type Gate, readConfig } from "../../core/config.ts";
import {
  type Bindings,
  type Evidence,
  type EvidenceRead,
  evidenceChange,
  logPath,
  logsOf,
  type Outcome,
  readEvidence,
  unusable,
} from "../../core/evidence.ts";
import { type Fingerprint, takeFingerprint } from "../../core/fingerprint.ts";
import { applyTransaction, type FileChange, readProjectFile, withProject } from "../../core/fsx.ts";
import {
  type CheckSummary,
  filesCommand,
  type GateSummary,
  howItEnded,
  passed,
  renderSummary,
  runCheck,
} from "../../core/gates.ts";
import { restoreCommand } from "../../core/health.ts";
import { checkpointOf, LedgerError, type StoryFile, storyUnderWay, underWay } from "../../core/ledger.ts";
import {
  blocksStory,
  countGateRun,
  failureSignature,
  type GateSeen,
  limitReached,
  loopChange,
  pauseCommand,
  type Reached,
  readLoop,
  stallReason,
} from "../../core/loop.ts";
import { specHash } from "../../core/story.ts";
import { EXIT, type Io, parseFlags, saidYes, UsageError } from "../io.ts";
import { gateLines } from "../show.ts";
import { endChanges, runGoesOn } from "./loop.ts";
import { isExpected, needsPerson, projectRoot, reportRecovery } from "./shared.ts";

type Subcommand = (args: string[], io: Io) => number | Promise<number>;

const subcommands: Record<string, Subcommand> = { approve: gateApprove, baseline: gateBaseline };

export async function gate(args: string[], io: Io): Promise<number> {
  const [name, ...rest] = args;
  const sub = name !== undefined && Object.hasOwn(subcommands, name) ? subcommands[name] : undefined;
  if (name !== undefined && !name.startsWith("-") && !sub)
    throw new UsageError(
      `${named("gate")}: unknown subcommand "${name}". It takes: ${Object.keys(subcommands).join(", ")}, or --red.`,
    );
  const label = sub ? `gate ${name}` : "gate";
  try {
    return sub ? await sub(rest, io) : await gateRun(args, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`${named(label)}: ${error.message}`);
    return EXIT.failed;
  }
}

// The gates as approved, and as they are now, line by line: kept lines, lines taken away (-) and lines added (+).
// Order is part of what is approved, so a gate that moved shows as taken away and added.
export function gateDiff(before: Gate[], after: Gate[]): string[] {
  const key = (gate: Gate) => JSON.stringify([gate.name, gate.command, gate.timeoutMinutes, gate.files ?? null]);
  const a = before.map(key);
  const b = after.map(key);
  // The longest common subsequence, counted from the end.
  const common: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = common[i] as number[];
      const below = common[i + 1] as number[];
      row[j] = a[i] === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const lines = gateLines([...before, ...after]);
  const shown = (side: "before" | "after", index: number) => lines[side === "before" ? index : before.length + index];
  const result: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      result.push(`    ${shown("after", j)}`);
      i += 1;
      j += 1;
    } else if (j >= b.length || (i < a.length && (common[i + 1]?.[j] ?? 0) >= (common[i]?.[j + 1] ?? 0))) {
      result.push(`  - ${shown("before", i)}`);
      i += 1;
    } else {
      result.push(`  + ${shown("after", j)}`);
      j += 1;
    }
  }
  return result;
}

// Shows how the gates differ from the approved ones, and records their hash when a person confirms at a terminal.
function gateApprove(args: string[], io: Io): number {
  parseFlags("gate approve", args, []);
  const root = projectRoot(io, "gate approve");
  if (!root) return EXIT.failed;
  if (!readProjectFile(root, CONFIG_PATH)) {
    io.err(
      `${named("gate approve")}: ${CONFIG_PATH} is missing. Run "${restoreCommand(root, "init")}" to put it back, then try again.`,
    );
    return EXIT.failed;
  }
  const { gates } = readConfig(root);
  if (gates.length === 0) {
    io.err(
      `${named("gate approve")}: there are no gates in ${CONFIG_PATH} to approve. Add one under "gates", ` +
        'such as { "name": "test", "command": "npm test", "timeoutMinutes": 10 }, then run this again.',
    );
    return EXIT.failed;
  }

  // What the approval file holds now. One that cannot be read approves nothing, and approving writes a new one.
  let seen: string | null = null;
  let approved: { date: string; gates: Gate[]; hash: string } | null = null;
  let unreadable: string | null = null;
  try {
    const record = readApprovals(root);
    seen = record.text;
    approved = record.gates;
  } catch (error) {
    if (!(error instanceof ApprovalsError)) throw error;
    seen = readProjectFile(root, APPROVALS_PATH)?.content.toString("utf8") ?? null;
    unreadable = error.message;
  }
  const hash = gatesHash(gates);
  if (approved?.hash === hash) {
    io.out(`The gates in ${CONFIG_PATH} are approved already, since ${approved.date}. Nothing to do.`);
    return EXIT.ok;
  }

  if (approved) {
    io.out(`The gates in ${CONFIG_PATH} differ from the ones approved on ${approved.date}.`);
    io.out("Lines with - were approved and are gone or changed now. Lines with + are new, and not approved:");
  } else {
    if (unreadable) io.out(unreadable);
    io.out(`No gates are approved in this project yet. These are the gates in ${CONFIG_PATH}, in the order they run:`);
  }
  io.out("");
  for (const line of approved ? gateDiff(approved.gates, gates) : gateDiff([], gates)) io.out(line);
  io.out("");

  if (needsPerson(io, "gate approve", "approving the gates", "gate approve")) return EXIT.failed;
  if (!saidYes(io.ask("Approve these gates? [y/N] "))) {
    io.out("Nothing was approved.");
    return EXIT.failed;
  }

  return withProject(root, "gate approve", (recovered) => {
    reportRecovery(io, recovered);
    // What was approved must be what was shown.
    if (gatesHash(readConfig(root).gates) !== hash) {
      io.err(
        `${named("gate approve")}: the gates changed while they were on screen. Nothing was approved. Run "${cli("gate approve")}" again.`,
      );
      return EXIT.failed;
    }
    const content = approvalsText({ hash, date: today(), gates });
    applyTransaction(root, "gate approve", { writes: [{ path: APPROVALS_PATH, content, expect: seen }] });
    io.out(`Approved. Stories can now be approved against these gates. Commit ${APPROVALS_PATH} with the config.`);
    return EXIT.ok;
  });
}

// ---------------------------------------------------------------- running the gates

// A name for the story's own tests that no gate can have, since gate names have no underscore.
const STORY_TESTS = "story_tests";
// A minute, which tests shorten through the environment, as they do for crashes (S-003). A shorter minute only
// makes a check fail sooner, so it cannot let anything pass.
const MINUTE_MS =
  Number(process.env.DOGGO_STACK_TEST_MINUTE_MS) > 0 ? Number(process.env.DOGGO_STACK_TEST_MINUTE_MS) : 60_000;
const minutes = (gate: Gate) => gate.timeoutMinutes * MINUTE_MS;

// What is running, for a person watching. An agent sees only the summary, which has a budget (TD-14).
const progress = (io: Io, text: string) => {
  if (io.terminal) io.out(text);
};

// What one run of a check left: the line in the evidence, and the log beside it.
function checkRecord(check: CheckSummary, command: string): Record<string, unknown> {
  const run = check.run;
  return {
    name: check.name,
    command,
    result: check.result,
    exit: run?.exit ?? null,
    signal: run?.signal ?? null,
    timedOut: run?.timedOut ?? false,
    ms: run ? Math.round(run.ms) : null,
    log: check.log,
  };
}

const logChanges = (root: string, story: string | null, kind: string, checks: CheckSummary[]) => {
  const writes: FileChange[] = checks.flatMap((check) =>
    check.run && check.log ? [{ path: check.log, content: check.run.output }] : [],
  );
  // The logs of an earlier run of the same kind go, so that every log on disk belongs to the record beside it.
  const removes = logsOf(root, story, kind).filter((path) => !writes.some((write) => write.path === path));
  return { writes, removes };
};

// The files the checks themselves changed, which makes what they saw out of date as soon as they finish.
function changedDuring(before: Fingerprint, after: Fingerprint): string[] {
  const paths = new Set([...before.files.keys(), ...after.files.keys()]);
  return [...paths].filter((path) => before.files.get(path) !== after.files.get(path)).sort();
}

function changedNote(changed: string[]): string[] {
  if (changed.length === 0) return [];
  const shown = changed.slice(0, 3).join(", ");
  const more = changed.length > 3 ? ` and ${changed.length - 3} more` : "";
  return [
    `The checks changed ${shown}${more}, so this result is out of date already. Make the checks leave files alone, then run the gate again.`,
  ];
}

// The gate whose `files` command runs a story's test files, or why there is none.
function filesGate(gates: Gate[], story: StoryFile): Gate {
  const found = gates.find((gate) => gate.files !== undefined);
  if (!found)
    throw new LedgerError(
      `${story.story.id} lists test files, and no gate in ${CONFIG_PATH} says how to run some test files. ` +
        `Add "files" to the test gate, such as "files": "npm test {files}", then approve the gates with "${cli("gate approve")}".`,
    );
  return found;
}

// The baseline, where it was taken with the gates as they are now (TD-46 item 6).
function baselineNow(
  root: string,
  gates: string,
): { failing: Set<string>; note: string | null; evidence: Evidence | null } {
  const read = readEvidence(root, null, "baseline", { fingerprint: "", gates, spec: null });
  const problem = baselineProblem(read);
  if (problem)
    return {
      failing: new Set(),
      note: `The baseline ${problem}, so it is not used. Take it again in a terminal with "${cli("gate baseline")}".`,
      evidence: null,
    };
  const evidence = read.state === "current" || read.state === "stale" ? read.evidence : null;
  return { failing: new Set(failingIn(read) ?? []), note: null, evidence };
}

// The baseline without the checks that passed now. A check that passes has been put right, so a failure of it from now
// on is a new one, and stops the gate. Null when none of them passed.
function baselineWithout(baseline: Evidence | null, passing: string[]): Evidence | null {
  if (!baseline || passing.length === 0) return null;
  const failing = (baseline.detail.failing as string[]).filter((name) => !passing.includes(name));
  return { ...baseline, outcome: failing.length === 0 ? "pass" : "fail", detail: { ...baseline.detail, failing } };
}

// Why a baseline on record is not used, after its name. Null for one that is used, and where there is none.
// It was taken on other content, which is what a baseline is. Only other gates make it out of date.
function baselineProblem(read: EvidenceRead): string | null {
  if (read.state === "missing") return null;
  if (read.state === "unreadable") return unusable(read);
  if (read.state === "stale" && read.changed.includes("gates")) return "was taken with other gates";
  return failingIn(read) ? null : "does not list its failing checks";
}
function failingIn(read: EvidenceRead): string[] | null {
  if (read.state !== "current" && read.state !== "stale") return null;
  const { failing } = read.evidence.detail;
  return Array.isArray(failing) && failing.every((name) => typeof name === "string") ? failing : null;
}

function approvalNote(root: string, hash: string): string[] {
  let approved: string | null = null;
  try {
    approved = readApprovals(root).gates?.hash ?? null;
  } catch (error) {
    if (!(error instanceof ApprovalsError)) throw error;
  }
  if (approved === hash) return [];
  return [
    `These gates are not approved, so this result cannot close a story. Approve them in a terminal with "${cli("gate approve")}".`,
  ];
}

// What a run of checks counts towards the armed loop's limits, under the lock: the changes, and a note for the
// summary when a limit is reached. `seen` is null for `gate --red`, whose tests are meant to fail.
function countInLoop(root: string, story: string | null, seen: GateSeen | null) {
  const read = readLoop(root);
  // A run that ended while the checks ran is left as it ended. With no story started, nothing is counted.
  if (read.state !== "armed" || read.loop.ended || story === null) return { writes: [] as FileChange[], note: null };
  const { loop, repeated } = countGateRun(read.loop, seen);
  const failed = seen?.checks.find((check) => check.result === "fail")?.name;
  const reached: Reached | null =
    repeated && failed
      ? { limit: "stall", reason: stallReason(loop, failed) }
      : limitReached(loop, readConfig(root).loop, Date.now(), null);
  if (!reached) return { writes: [loopChange(loop)], note: null };
  const { writes, blocked: blocking } = endChanges(root, loop, reached.limit, reached.reason);
  const blocked = blocking || checkpointOf(root, story).blocked !== null;
  const note =
    `A limit of the loop was reached. ${reached.reason} The run has ended` +
    (blocked && blocksStory(reached.limit) ? `, and ${story} is blocked for a person to look` : "") +
    `. Disarm the loop with "${pauseCommand()}".`;
  return { writes, note };
}

// Writes a piece of evidence with its logs and the fingerprint's cache, and what the run counts towards the armed
// loop, as one transaction. Returns the loop's note, if any. `seen` is undefined for a run the loop does not count.
function record(
  root: string,
  command: string,
  evidence: Evidence,
  checks: CheckSummary[],
  after: Fingerprint,
  seen?: GateSeen | null,
  baseline: Evidence | null = null,
): string | null {
  const logs = logChanges(root, evidence.story, evidence.kind, checks);
  return withProject(root, command, () => {
    const loop = seen === undefined ? { writes: [], note: null } : countInLoop(root, evidence.story, seen);
    const also = baseline ? [evidenceChange(baseline)] : [];
    applyTransaction(root, command, {
      writes: [evidenceChange(evidence), ...also, ...logs.writes, after.cache, ...loop.writes],
      removes: logs.removes,
    });
    return loop.note;
  });
}

// What a gate run saw, for the loop's counts.
const gateSeen = (checks: CheckSummary[]): GateSeen => {
  const failed = checks.find((check) => check.result === "fail");
  return {
    checks: checks.map((check) => ({ name: check.name, result: check.result })),
    failure: failed ? failureSignature(failed.name, failed.run) : null,
  };
};

const interruptedRun = (io: Io, checks: CheckSummary[]) => {
  if (!checks.some((check) => check.run?.interrupted)) return false;
  io.err(`${named("gate")}: interrupted. The checks were stopped, and nothing was recorded.`);
  return true;
};

async function gateRun(args: string[], io: Io): Promise<number> {
  const flags = parseFlags("gate", args, ["--red"]);
  const label = flags.has("--red") ? "gate --red" : "gate";
  const root = projectRoot(io, label);
  if (!root) return EXIT.failed;
  // While a loop is armed, its limits are checked before anything runs (TD-35 item 2).
  withProject(root, label, () => runGoesOn(root, label, { gateRun: true }));
  if (flags.has("--red")) return gateRed(root, io);

  const { gates } = readConfig(root);
  const started = storyUnderWay(root);
  const scope = started?.story.id ?? null;
  const subject = scope ?? "the project";
  const hash = gatesHash(gates);
  const bindings = (fingerprint: string): Bindings => ({
    fingerprint,
    gates: hash,
    spec: started ? specHash(started.story) : null,
  });

  // Nothing to run is not a pass, and is recorded as what it is (TD-21).
  if (gates.length === 0) {
    const now = takeFingerprint(root);
    const evidence: Evidence = {
      kind: "gate",
      story: scope,
      bindings: bindings(now.fingerprint),
      outcome: "not-run",
      at: new Date().toISOString(),
      detail: { checks: [] },
    };
    record(root, "gate", evidence, [], now);
    io.out(`Gate not run for ${subject}: no checks are set in ${CONFIG_PATH}, so nothing here can count as a pass.`);
    io.out(`Add the project's checks under "gates", then approve them with "${cli("gate approve")}".`);
    return EXIT.failed;
  }

  const storyTests = started && started.story.tests.length > 0 ? started : null;
  const testsGate = storyTests ? filesGate(gates, storyTests) : null;
  const before = takeFingerprint(root);
  const baseline = baselineNow(root, hash);
  const checks: CheckSummary[] = [];
  const commands: string[] = [];
  let stopped = false;

  // The story's own tests first, so they are seen passing on the content where the gate runs (TD-46 item 7).
  if (storyTests && testsGate) {
    const command = filesCommand(testsGate.files as string, storyTests.story.tests);
    progress(io, `Running ${storyTests.story.id}'s tests...`);
    const run = await runCheck(root, command, minutes(testsGate));
    const ok = passed(run);
    checks.push({
      name: "story tests",
      result: ok ? "pass" : "fail",
      run,
      timeoutMinutes: testsGate.timeoutMinutes,
      log: logPath(scope, "gate", STORY_TESTS),
    });
    commands.push(command);
    stopped = !ok;
  }
  for (const gate of gates) {
    commands.push(gate.command);
    if (stopped) {
      checks.push({ name: gate.name, result: "not-run", run: null, timeoutMinutes: gate.timeoutMinutes, log: null });
      continue;
    }
    progress(io, `Running ${gate.name}...`);
    const run = await runCheck(root, gate.command, minutes(gate));
    const result = passed(run) ? "pass" : baseline.failing.has(gate.name) && !run.interrupted ? "baseline" : "fail";
    checks.push({
      name: gate.name,
      result,
      run,
      timeoutMinutes: gate.timeoutMinutes,
      log: logPath(scope, "gate", gate.name),
    });
    // A failure the baseline already had does not stop the rest (TD-46 item 6).
    stopped = result === "fail";
  }
  if (interruptedRun(io, checks)) return EXIT.failed;

  const after = takeFingerprint(root);
  const changed = changedDuring(before, after);
  const outcome: Outcome = checks.some((check) => check.result === "fail") ? "fail" : "pass";
  const evidence: Evidence = {
    kind: "gate",
    story: scope,
    bindings: bindings(before.fingerprint),
    outcome,
    at: new Date().toISOString(),
    detail: {
      checks: checks.map((check, index) => checkRecord(check, commands[index] as string)),
      changedDuringRun: changed,
      // The story's test files this gate ran, so that Done can tell when the list grew afterwards (S-015).
      storyTests: storyTests ? storyTests.story.tests : [],
    },
  };
  const cleared = checks
    .filter((check) => check.result === "pass" && baseline.failing.has(check.name))
    .map((check) => check.name);
  const loopNote = record(
    root,
    "gate",
    evidence,
    checks,
    after,
    gateSeen(checks),
    baselineWithout(baseline.evidence, cleared),
  );

  const counts = (["pass", "fail", "baseline", "not-run"] as const)
    .map((result) => [result, checks.filter((check) => check.result === result).length] as const)
    .filter(([, count]) => count > 0)
    .map(
      ([result, count]) =>
        `${count} ${{ pass: "passed", fail: "failed", baseline: "failed as in the baseline", "not-run": "not run" }[result]}`,
    );
  const notes: string[] = [];
  const inBaseline = checks.filter((check) => check.result === "baseline").map((check) => check.name);
  if (inBaseline.length > 0)
    notes.push(
      `${inBaseline.join(", ")} failed as in the baseline, which does not stop the gate. A new failure inside a check that already fails cannot be seen, because only exit codes are read.`,
    );
  if (cleared.length > 0)
    notes.push(
      `${cleared.join(", ")} passed, so ${cleared.length === 1 ? "it is" : "they are"} out of the baseline now: a failure of ${cleared.length === 1 ? "it" : "them"} from now on stops the gate.`,
    );
  if (baseline.note && checks.some((check) => check.result === "fail")) notes.push(baseline.note);
  notes.push(...changedNote(changed), ...approvalNote(root, hash));
  if (loopNote) notes.push(loopNote);
  const summary: GateSummary = {
    headline: `Gate ${outcome === "pass" ? "passed" : "failed"} for ${subject}. ${checks.length === 1 ? "1 check" : `${checks.length} checks`}: ${counts.join(", ")}.`,
    checks,
    notes,
  };
  for (const line of renderSummary(summary)) io.out(line);
  return outcome === "pass" ? EXIT.ok : EXIT.failed;
}

// ---------------------------------------------------------------- red

const RED_TYPES = ["feature", "fix"];

async function gateRed(root: string, io: Io): Promise<number> {
  const started = storyUnderWay(root);
  if (!started)
    throw new LedgerError(
      `no story is started, so there are no tests to see fail. Start one with "${cli("story start <id>")}".`,
    );
  const { id, type, tests } = started.story;
  if (!RED_TYPES.includes(type)) {
    io.out(
      `${id} is a ${type}, and only a feature or a fix must show its tests failing first (TD-27). Nothing was run.`,
    );
    return EXIT.ok;
  }
  if (tests.length === 0)
    throw new LedgerError(
      `${id} lists no test files, so there is nothing to see fail. Name them in its "tests" field.`,
    );
  // A test file that is not there fails for the wrong reason, and would look like red.
  for (const test of tests)
    if (!readProjectFile(root, test))
      throw new LedgerError(`${test}, which ${id} lists, does not exist. Write the test first, then run this again.`);
  const { gates } = readConfig(root);
  const testsGate = filesGate(gates, started);
  const command = filesCommand(testsGate.files as string, tests);

  const before = takeFingerprint(root);
  progress(io, `Running ${id}'s tests, which should fail...`);
  const run = await runCheck(root, command, minutes(testsGate));
  const check: CheckSummary = {
    name: "story tests",
    result: passed(run) ? "pass" : "fail",
    run,
    timeoutMinutes: testsGate.timeoutMinutes,
    log: logPath(id, "red", STORY_TESTS),
  };
  if (interruptedRun(io, [check])) return EXIT.failed;
  // Only a failure of the tests themselves is red. A hang, or a command that could not start, is not.
  const failedForReal =
    run.exit !== null && run.exit !== 0 && run.exit !== 126 && run.exit !== 127 && !run.timedOut && run.error === null;
  const after = takeFingerprint(root);
  const changed = changedDuring(before, after);
  const bindings = { fingerprint: before.fingerprint, gates: gatesHash(gates), spec: specHash(started.story) };
  // Red seen once, with these criteria and gates, is kept. Once the code is written the tests pass, and a later run
  // that sees them pass is green, not a reason to forget the red (S-015).
  const earlier = readEvidence(root, id, "red", bindings);
  if (
    !failedForReal &&
    earlier.state !== "missing" &&
    earlier.state !== "unreadable" &&
    earlier.evidence.outcome === "pass" &&
    (earlier.state === "current" || earlier.changed.every((name) => name === "fingerprint"))
  ) {
    const now = passed(run) ? "pass now, which is green" : howItEnded(check);
    // Nothing is recorded, and the run still counts towards the loop's limits.
    const loopNote = withProject(root, "gate --red", () => {
      const loop = countInLoop(root, id, null);
      if (loop.writes.length > 0) applyTransaction(root, "gate --red", { writes: loop.writes });
      return loop.note;
    });
    io.out(`Red was seen for ${id} on ${earlier.evidence.at}, and that record is kept. Its tests ${now}.`);
    if (loopNote) io.out(loopNote);
    return passed(run) ? EXIT.ok : EXIT.failed;
  }
  const evidence: Evidence = {
    kind: "red",
    story: id,
    bindings,
    outcome: failedForReal ? "pass" : "fail",
    at: new Date().toISOString(),
    detail: { seen: failedForReal, files: tests, ...checkRecord(check, command), changedDuringRun: changed },
  };
  const loopNote = record(root, "gate --red", evidence, [check], after, null);

  const ended = howItEnded(check);
  const headline = failedForReal
    ? `Red seen for ${id}: its tests failed (${ended}), as they should before the code is written.`
    : passed(run)
      ? `Red not seen for ${id}: its tests passed. A test must fail before the code that makes it pass is written (TD-27).`
      : `Red not seen for ${id}: its tests ${ended}, which is not a test failing.`;
  const notes = [...changedNote(changed), ...(loopNote ? [loopNote] : [])];
  for (const line of renderSummary({ headline, checks: [check], notes })) io.out(line);
  return failedForReal ? EXIT.ok : EXIT.failed;
}

// ---------------------------------------------------------------- the baseline

async function gateBaseline(args: string[], io: Io): Promise<number> {
  parseFlags("gate baseline", args, []);
  const root = projectRoot(io, "gate baseline");
  if (!root) return EXIT.failed;
  // Checked before anything runs, so nobody waits for checks that cannot be recorded.
  if (needsPerson(io, "gate baseline", "recording a baseline", "gate baseline", "Nothing was run or recorded."))
    return EXIT.failed;
  const { started, restart } = underWay(root);
  const underway = started ?? restart[0];
  const { gates } = readConfig(root);
  const hash = gatesHash(gates);
  // An update can make a baseline out of date while a story is under way, and so can a change to the gates. The story
  // could then not be Done while a check on it fails (S-051, F-35). Any other is taken with no story started.
  const problem = baselineProblem(readEvidence(root, null, "baseline", { fingerprint: "", gates: hash, spec: null }));
  if (underway && !problem)
    throw new LedgerError(
      `${underway.story.id} is started. The baseline is what fails before any story starts, so it is taken with no story started.`,
    );
  if (gates.length === 0)
    throw new LedgerError(`there are no gates in ${CONFIG_PATH}, so there is nothing to take a baseline of.`);
  if (underway) {
    const { id } = underway.story;
    io.out(`The baseline on record ${problem}, so it can be taken again while ${id} is started.`);
    io.out(
      `It is what failed before ${id} changed anything, so set those changes aside first, such as with ` +
        '"git stash push --include-untracked -- <files>", and put them back afterwards.',
    );
    if (!saidYes(io.ask(`Is what ${id} changed set aside? [y/N] `))) {
      io.out("Nothing was run or recorded.");
      return EXIT.failed;
    }
  }

  // Every check runs, whatever fails, since the baseline is the list of what fails.
  const before = takeFingerprint(root);
  const checks: CheckSummary[] = [];
  for (const gate of gates) {
    io.out(`Running ${gate.name}...`);
    const run = await runCheck(root, gate.command, minutes(gate));
    checks.push({
      name: gate.name,
      result: passed(run) ? "pass" : "fail",
      run,
      timeoutMinutes: gate.timeoutMinutes,
      log: logPath(null, "baseline", gate.name),
    });
    // Stopped, it runs nothing more: what was not run cannot be recorded as failing.
    if (run.interrupted) break;
  }
  if (interruptedRun(io, checks)) return EXIT.failed;
  const after = takeFingerprint(root);
  const failing = checks.filter((check) => check.result === "fail").map((check) => check.name);

  io.out("");
  for (const check of checks) io.out(`  ${check.result.padEnd(4)}  ${check.name}  ${howItEnded(check)}`);
  io.out("");
  for (const line of changedNote(changedDuring(before, after))) io.out(line);
  const question =
    failing.length === 0
      ? "Every check passes. Record that as the baseline, so that each must keep passing? [y/N] "
      : `Record ${failing.join(", ")} as failing before any story starts? A check in the baseline may keep failing without stopping a story, and every other check must pass. [y/N] `;
  if (!saidYes(io.ask(question))) {
    io.out("Nothing was recorded.");
    return EXIT.failed;
  }
  if (gatesHash(readConfig(root).gates) !== hash) {
    io.err(
      `${named("gate baseline")}: the gates changed while the checks ran. Nothing was recorded. Run "${cli("gate baseline")}" again.`,
    );
    return EXIT.failed;
  }
  const evidence: Evidence = {
    kind: "baseline",
    story: null,
    bindings: { fingerprint: before.fingerprint, gates: hash, spec: null },
    outcome: failing.length === 0 ? "pass" : "fail",
    at: new Date().toISOString(),
    detail: { failing, checks: checks.map((check, index) => checkRecord(check, gates[index]?.command ?? "")) },
  };
  record(root, "gate baseline", evidence, checks, after);
  io.out(
    failing.length === 0
      ? "Recorded: every check passes before any story starts."
      : `Recorded: ${failing.join(", ")} failing before any story starts.`,
  );
  return EXIT.ok;
}
