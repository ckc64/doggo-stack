// Closing a story (S-015): `story verify` maps each test criterion to a test, `story signoff` has a person sign off
// each manual criterion and confirm the protected changes, in a terminal, `story review` records a review, and
// `story done` writes Done, with the record, only when the evidence on the current content says so (TD-09).

import { lstatSync } from "node:fs";
import { join } from "node:path";
import { gatesHash } from "../../core/approvals.ts";
import { today } from "../../core/clock.ts";
import {
  type Finding,
  findingsNow,
  isSerious,
  judgeDone,
  type ProtectedChange,
  protectedChanges,
  recordText,
  SEVERITIES,
  type Severity,
  type Signed,
  verifyCommand,
  WHY_SAYS,
} from "../../core/closing.ts";
import { cli, named } from "../../core/command.ts";
import { readConfig } from "../../core/config.ts";
import { readDoneInput, readProtectedPaths } from "../../core/done-input.ts";
import {
  type Bindings,
  blockerTextProblem,
  type Checkpoint,
  type Evidence,
  evidenceChange,
  readEvidence,
  unusable,
} from "../../core/evidence.ts";
import { type Fingerprint, takeFingerprint } from "../../core/fingerprint.ts";
import { applyTransaction, pathProblem, withProject } from "../../core/fsx.ts";
import {
  checkpointOf,
  findStory,
  LedgerError,
  olderStartWhy,
  type StoryFile,
  startAgain,
  startIsOlder,
} from "../../core/ledger.ts";
import { setRecord, setStatus, specHash } from "../../core/story.ts";
import { agentSettings } from "../adapters.ts";
import { EXIT, type Io, saidYes, UsageError } from "../io.ts";
import { hookProblems, hookWarning, refusalText } from "../unattended.ts";
import { doneInLoop, runGoesOn } from "./loop.ts";
import { needsPerson, projectRoot, reportRecovery } from "./shared.ts";
import { blockedWhy, requireApproval, storyArgs } from "./story-shared.ts";

// ---------------------------------------------------------------- what the four share

interface InProgress {
  file: StoryFile;
  checkpoint: Checkpoint & { start: NonNullable<Checkpoint["start"]> };
  gates: string;
}

// The story, approved as it reads now and started. `doing` says what needs it, as in "only an approved story can be
// verified".
function inProgress(root: string, id: string, doing: string): InProgress {
  const file = findStory(root, id);
  const gates = gatesHash(readConfig(root).gates);
  requireApproval(file.story, gates, doing);
  const checkpoint = checkpointOf(root, id);
  if (!checkpoint.start && startIsOlder(root, id)) throw new LedgerError(`${olderStartWhy(id)}. ${startAgain(id)}`);
  if (!checkpoint.start)
    throw new LedgerError(
      `${id} is not started, so there is no start to compare its changes with. Start it with "${cli(`story start ${id}`)}".`,
    );
  return { file, checkpoint: checkpoint as InProgress["checkpoint"], gates };
}

// Records one piece of evidence about a story on the content as it is, with the fingerprint's cache.
function record(
  root: string,
  command: string,
  kind: string,
  id: string,
  bindings: Bindings,
  now: Fingerprint,
  detail: Record<string, unknown>,
) {
  const evidence: Evidence = { kind, story: id, bindings, outcome: "pass", at: new Date().toISOString(), detail };
  applyTransaction(root, command, { writes: [evidenceChange(evidence), now.cache] });
}

// Pairs such as AC-1:test/sign-in.test.ts, by criterion. "=" is taken as well as ":", but the agent is shown ":":
// Claude Code will not let a command run unasked when a word of it reads as a variable, such as AC-1=x (S-032).
function pairs(command: string, words: string[], what: string, example: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const word of words) {
    const match = /^(AC-\d+)[:=](.*)$/.exec(word);
    if (!match)
      throw new UsageError(
        `${named(`story ${command}`)}: "${word}" is not a criterion and ${what}, such as ${example}.`,
      );
    const [, criterion = "", value = ""] = match;
    if (result.has(criterion)) throw new UsageError(`${named(`story ${command}`)}: ${criterion} is given twice.`);
    result.set(criterion, value);
  }
  return result;
}

const isFile = (root: string, path: string) =>
  lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true;

const listed = (items: string[]) =>
  items.length === 1 ? (items[0] as string) : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

// ---------------------------------------------------------------- verify

// Maps each test criterion to one of the story's tests (T6). Every test criterion is named in one call, and a later
// call replaces the mapping. The record is judged by the spec alone: which test shows which criterion does not
// change with the code, and `story done` checks each file again.
export function storyVerify(args: string[], io: Io): number {
  const { id, extras } = storyArgs("verify", args, { extras: true });
  const example = "AC-1:test/sign-in.test.ts";
  if (extras.length === 0)
    throw new UsageError(
      `${named("story verify")}: name a test for each test criterion, for example: ${cli(`story verify ${id} ${example}`)}`,
    );
  const map = pairs("verify", extras, "a test file", example);
  const root = projectRoot(io, "story verify");
  if (!root) return EXIT.failed;
  return withProject(root, "story verify", (recovered) => {
    reportRecovery(io, recovered);
    runGoesOn(root, "story verify");
    const { file, gates } = inProgress(root, id, "be verified");
    const story = file.story;
    for (const criterion of map.keys()) {
      const found = story.criteria.find((item) => item.id === criterion);
      if (!found) throw new LedgerError(`${id} has no criterion ${criterion}.`);
      if (found.kind === "manual")
        throw new LedgerError(
          `${criterion} is manual, so no test shows it. A person signs it off in a terminal with "${cli(`story signoff ${id}`)}".`,
        );
    }
    const missing = story.criteria.filter((item) => item.kind === "test" && !map.has(item.id)).map((item) => item.id);
    if (missing.length > 0)
      throw new LedgerError(
        `${listed(missing)} ${missing.length === 1 ? "has" : "have"} no test named. Name a test for every test criterion of ${id} in one call.`,
      );
    for (const [criterion, test] of map) {
      if (!story.tests.includes(test))
        throw new LedgerError(
          `${test}, named for ${criterion}, is not one of ${id}'s tests. Add it to its "tests" field first.`,
        );
      if (!isFile(root, test)) throw new LedgerError(`${test}, named for ${criterion}, does not exist.`);
    }
    const now = takeFingerprint(root);
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story) };
    // A feature or a fix maps a criterion only to a test that was seen failing (T5, TD-27).
    if (story.type === "feature" || story.type === "fix") {
      const red = readEvidence(root, id, "red", bindings);
      const holds =
        (red.state === "current" || (red.state === "stale" && red.changed.every((name) => name === "fingerprint"))) &&
        red.evidence.outcome === "pass";
      if (red.state === "unreadable" && red.older)
        throw new LedgerError(
          `the record of red ${unusable(red)}, so no test of ${id} can be mapped yet. Set the story's code aside, run ` +
            `"${cli("gate --red")}", and put the code back.`,
        );
      if (!holds)
        throw new LedgerError(
          `red has not been seen for ${id} with its criteria and gates as they are now, so no test of it can be mapped yet. ` +
            `Run "${cli("gate --red")}" before the code is written.`,
        );
      const seen = Array.isArray(red.evidence.detail.files) ? (red.evidence.detail.files as string[]) : [];
      for (const [criterion, test] of map)
        if (!seen.includes(test))
          throw new LedgerError(
            `${test}, named for ${criterion}, was not among the tests seen failing. A test that never failed shows nothing.`,
          );
    }
    record(root, "story verify", "verify", id, bindings, now, { map: Object.fromEntries(map) });
    io.out(`Mapped each test criterion of ${id} to a test:`);
    const width = Math.max(...[...map.keys()].map((criterion) => criterion.length));
    for (const [criterion, test] of map) io.out(`  ${criterion.padEnd(width)}  ${test}`);
    return EXIT.ok;
  });
}

// ---------------------------------------------------------------- review

// Records a review of the current content against the criteria (T10, TD-46 item 8). A finding at critical or high
// stops Done until a review of later content no longer has it. An agent may record one: the reviewer of M3a will.
export function storyReview(args: string[], io: Io): number {
  const { id, values, flags } = storyArgs("review", args, { repeated: ["--finding"], flags: ["--clean"] });
  const given = values.get("--finding") ?? [];
  const label = named("story review");
  if (flags.has("--clean") && given.length > 0) throw new UsageError(`${label}: give --clean or --finding, not both.`);
  if (!flags.has("--clean") && given.length === 0)
    throw new UsageError(
      `${label}: say what the review found: --finding "high: what is wrong" for each finding, or --clean when it found nothing.`,
    );
  const findings: Finding[] = given.map((text) => {
    const match = /^\s*([a-zA-Z]+)\s*:\s*(.*)$/.exec(text);
    const severity = match?.[1]?.toLowerCase() ?? "";
    if (!match || !SEVERITIES.includes(severity as Severity))
      throw new UsageError(
        `${label}: "${text}" does not start with a severity. Start each finding with ${SEVERITIES.join(", ")} and a colon, such as "high: the token is logged".`,
      );
    const said = (match[2] ?? "").trim();
    const problem = blockerTextProblem(said);
    if (problem) throw new UsageError(`${label}: a finding ${problem}.`);
    return { severity: severity as Severity, text: said };
  });
  const root = projectRoot(io, "story review");
  if (!root) return EXIT.failed;
  return withProject(root, "story review", (recovered) => {
    reportRecovery(io, recovered);
    runGoesOn(root, "story review");
    const { file, gates } = inProgress(root, id, "be reviewed");
    const now = takeFingerprint(root);
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(file.story) };
    // A serious finding goes with a change to the code. On the same code, only a person sets one aside (F-60).
    const dropped = droppedFindings(findingsNow(readEvidence(root, id, "review", bindings)), findings);
    if (dropped.length > 0) {
      const them = dropped.length === 1 ? "it" : "them";
      throw new LedgerError(
        `the last review of this same code has ${openSays(dropped)} This one leaves ${them} out, so nothing was ` +
          `recorded. Fix ${them}, run the gate, and record a review of the new code. To add what another review of ` +
          `this code found, give ${them} again in the same words beside it. Where the review was wrong, a person sets ` +
          `${them} aside in a terminal with "${cli(`story set-aside ${id}`)}".`,
      );
    }
    record(root, "story review", "review", id, bindings, now, { findings });
    if (findings.length === 0) {
      io.out(`Recorded a review of ${id} on the current content, with no findings.`);
      return EXIT.ok;
    }
    const counts = SEVERITIES.map(
      (severity) => [severity, findings.filter((f) => f.severity === severity).length] as const,
    )
      .filter(([, count]) => count > 0)
      .map(([severity, count]) => `${count} ${severity}`);
    io.out(`Recorded a review of ${id} on the current content: ${counts.join(", ")}.`);
    if (findings.some((finding) => finding.severity === "critical" || finding.severity === "high"))
      io.out("A finding at critical or high stops Done. Fix it, run the gate, and record a review of the new code.");
    return EXIT.ok;
  });
}

// The serious findings on record that a review leaves out. One is the same by its words, at critical or at high.
function droppedFindings(before: Finding[], findings: Finding[]): Finding[] {
  const words = (text: string) =>
    text
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[.!?]+$/, "");
  const kept = findings.filter(isSerious).map(({ text }) => words(text));
  return before.filter((finding) => isSerious(finding) && !kept.includes(words(finding.text)));
}
const openSays = (open: Finding[]) =>
  `${open.length} open ${open.length === 1 ? "finding" : "findings"} at critical or high: ` +
  open.map(({ text }) => (/[.!?]$/.test(text) ? text : `${text}.`)).join(" ");

// ---------------------------------------------------------------- set-aside

// A person sets the serious findings of a review aside, where the review was wrong (F-60). The other findings stay on
// record. It is a command of its own, so that the guard can keep it from the agent, as it does a sign off.
export function storySetAside(args: string[], io: Io): number {
  const { id } = storyArgs("set-aside", args);
  const root = projectRoot(io, "story set-aside");
  if (!root) return EXIT.failed;
  const look = () => {
    const { file, checkpoint, gates } = inProgress(root, id, "have a finding set aside");
    const now = takeFingerprint(root);
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(file.story) };
    const findings = findingsNow(readEvidence(root, id, "review", bindings));
    return { findings, open: findings.filter(isSerious), now, bindings, blocked: checkpoint.blocked !== null };
  };
  const { open } = look();
  if (open.length === 0)
    throw new LedgerError(`${id} has no open finding at critical or high in a review of its code as it is now.`);
  io.out(`The last review of ${id} has ${openSays(open)}`);
  const what = open.length === 1 ? "it" : "each of them";
  if (needsPerson(io, "story set-aside", "setting a finding aside", `story set-aside ${id}`)) return EXIT.failed;
  if (!saidYes(io.ask(`Was the review wrong, and is ${what} set aside? [y/N] `))) {
    io.out("Nothing was changed.");
    return EXIT.failed;
  }
  return withProject(root, "story set-aside", (recovered) => {
    reportRecovery(io, recovered);
    const { findings, open: still, now, bindings, blocked } = look();
    if (openSays(still) !== openSays(open))
      throw new LedgerError(
        `the code of ${id} or its review changed while the question was on screen. Nothing was changed. ` +
          `Run "${cli(`story set-aside ${id}`)}" again.`,
      );
    const left = findings.filter((finding) => !isSerious(finding));
    record(root, "story set-aside", "review", id, bindings, now, { findings: left });
    io.out(`Set aside. The review of ${id} has no open finding at critical or high now.`);
    if (blocked) io.out(`${id} is still blocked. Unblock it with "${cli(`story unblock ${id}`)}".`);
    return EXIT.ok;
  });
}

// ---------------------------------------------------------------- signoff

// A person signs off each manual criterion, with a note and any evidence the agent gathered, and confirms the list of
// protected changes, in one step at a terminal (T9, T12). The agent can prepare the command:
//   doggo-stack story signoff S-001 --evidence AC-3=shots/phone.png --note "AC-3=Checked on a phone"
// A later sign off replaces the earlier one. It holds for the content it was given on.
export function storySignoff(args: string[], io: Io): number {
  const { id, values } = storyArgs("signoff", args, { repeated: ["--evidence", "--note"] });
  const evidence = new Map<string, string[]>();
  for (const word of values.get("--evidence") ?? []) {
    const [criterion, path] = [...pairs("signoff", [word], "a path", "AC-3=shots/phone.png")][0] as [string, string];
    const problem = pathProblem(path);
    if (problem)
      throw new UsageError(
        `${named("story signoff")}: the evidence ${JSON.stringify(path)} cannot be used: ${problem}.`,
      );
    evidence.set(criterion, [...(evidence.get(criterion) ?? []), path]);
  }
  const notes = pairs("signoff", values.get("--note") ?? [], "a note", '"AC-3=Checked on a phone"');
  for (const [criterion, note] of notes) {
    const problem = blockerTextProblem(note);
    if (problem) throw new UsageError(`${named("story signoff")}: the note for ${criterion} ${problem}.`);
  }
  const root = projectRoot(io, "story signoff");
  if (!root) return EXIT.failed;

  const { file, checkpoint, gates } = inProgress(root, id, "be signed off");
  const story = file.story;
  const manual = story.criteria.filter((criterion) => criterion.kind === "manual");
  for (const criterion of new Set([...evidence.keys(), ...notes.keys()])) {
    const found = story.criteria.find((item) => item.id === criterion);
    if (!found) throw new LedgerError(`${id} has no criterion ${criterion}.`);
    if (found.kind !== "manual")
      throw new LedgerError(
        `${criterion} is a test criterion. A test shows it, mapped with "${verifyCommand(story)}".`,
      );
  }
  for (const [criterion, paths] of evidence)
    for (const path of paths)
      if (!isFile(root, path)) throw new LedgerError(`${path}, the evidence for ${criterion}, does not exist.`);
  const shown = takeFingerprint(root);
  const changes = protectedChanges(checkpoint.start.files, shown.files, readProtectedPaths(root, agentSettings));
  const { again: startedAgain = false } = checkpoint.start;
  if (manual.length === 0 && changes.length === 0 && !startedAgain) {
    io.out(`${id} has no manual criterion and changed nothing protected, so there is nothing to sign off.`);
    return EXIT.ok;
  }
  if (needsPerson(io, "story signoff", "signing off a story", `story signoff ${id}`)) return EXIT.failed;

  const signed: Record<string, Signed> = {};
  for (const criterion of manual) {
    io.out("");
    io.out(`${criterion.id}  ${criterion.text}`);
    const paths = evidence.get(criterion.id) ?? [];
    if (paths.length > 0) io.out(`  Evidence the agent gathered: ${paths.join(", ")}`);
    let note = notes.get(criterion.id)?.trim();
    if (note !== undefined) io.out(`  Note: ${note}`);
    else note = (io.ask("  What did you check? ") ?? "").trim();
    const problem = blockerTextProblem(note);
    if (problem) {
      io.out(
        `  ${criterion.id} is not signed off: a sign off needs a note of what was checked, one line of up to 500 characters.`,
      );
      continue;
    }
    if (saidYes(io.ask(`  Sign off ${criterion.id}? [y/N] `))) signed[criterion.id] = { note, evidence: paths };
  }
  let confirmed: ProtectedChange[] | null = changes.length === 0 ? [] : null;
  if (changes.length > 0) {
    io.out("");
    io.out(
      `${id} changed ${changes.length === 1 ? "a file" : `${changes.length} files`} that a person must see before Done:`,
    );
    const width = Math.max(...changes.map((change) => change.path.length));
    for (const change of changes)
      io.out(`  ${change.change.padEnd(7)}  ${change.path.padEnd(width)}  ${WHY_SAYS[change.why]}`);
    if (saidYes(io.ask(changes.length === 1 ? "Confirm this change? [y/N] " : "Confirm these changes? [y/N] ")))
      confirmed = changes;
  }
  // What the story changed before an update is in no list, so the person looks for it (S-051).
  let earlier = !startedAgain;
  if (startedAgain) {
    io.out("");
    io.out(
      `${id} was started again after an update, at ${checkpoint.start.at}. What it changed before then is ${changes.length > 0 ? "not in the list above" : "in no list"}.`,
    );
    io.out(
      'Look for it with "git diff", and in its commits: tests that were changed or deleted, and changes to the gates, ' +
        "the agent's settings and the sensitive paths.",
    );
    earlier = saidYes(io.ask("Have you seen those changes, and do you confirm them? [y/N] "));
  }
  const signedIds = Object.keys(signed);
  if (signedIds.length === 0 && (confirmed === null || changes.length === 0) && !(startedAgain && earlier)) {
    io.out("");
    io.out("Nothing was signed off.");
    return EXIT.failed;
  }

  return withProject(root, "story signoff", (recovered) => {
    reportRecovery(io, recovered);
    // What was signed off must be what was on screen: the same content, and the same criteria.
    const now = takeFingerprint(root);
    const again = findStory(root, id);
    if (now.fingerprint !== shown.fingerprint || specHash(again.story) !== specHash(story)) {
      io.err(
        `${named("story signoff")}: files changed while the sign off was on screen. Nothing was recorded. Run "${cli(`story signoff ${id}`)}" again.`,
      );
      return EXIT.failed;
    }
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story) };
    record(root, "story signoff", "signoff", id, bindings, now, {
      criteria: signed,
      protected: confirmed,
      ...(startedAgain ? { earlier } : {}),
    });
    const unsigned = manual.filter((criterion) => !signed[criterion.id]).map((criterion) => criterion.id);
    io.out("");
    if (signedIds.length > 0) io.out(`Signed off ${listed(signedIds)} on the current content.`);
    if (changes.length > 0) io.out(confirmed ? "The changes are confirmed." : "The changes are not confirmed.");
    if (startedAgain)
      io.out(`What ${id} changed before it was started again is ${earlier ? "confirmed" : "not confirmed"}.`);
    if (unsigned.length > 0) io.out(`${listed(unsigned)} ${unsigned.length === 1 ? "is" : "are"} not signed off.`);
    return unsigned.length === 0 && confirmed !== null && earlier ? EXIT.ok : EXIT.failed;
  });
}

// ---------------------------------------------------------------- done

// Writes Done, with the record, when the evidence on the current content says so, and otherwise names every reason
// it cannot (TD-09). It takes the fingerprint once without its cache, since Done is the claim that matters.
// It needs no terminal: every part a person must give was given in its own step.
export function storyDone(args: string[], io: Io): number {
  const { id } = storyArgs("done", args);
  const root = projectRoot(io, "story done");
  if (!root) return EXIT.failed;
  return withProject(root, "story done", (recovered) => {
    reportRecovery(io, recovered);
    const found = findStory(root, id);
    if (found.story.status === "Done") {
      io.out(`${id} is Done already. Nothing to do.`);
      return EXIT.ok;
    }
    const run = runGoesOn(root, "story done");
    // While a loop is armed, the hooks it relies on are checked: an unattended run closes nothing without them, and
    // in human in the loop mode a person is told (S-035).
    const problems = run ? hookProblems(root) : [];
    if (run?.mode === "unattended" && problems.length > 0)
      throw new LedgerError(
        `${id} is not closed: an unattended run is armed, and it relies on DOGGO Stack's hooks, which are not all in place. ${refusalText(problems)}`,
      );
    const { file, checkpoint, gates } = inProgress(root, id, "be Done");
    if (checkpoint.blocked) throw new LedgerError(blockedWhy(id, checkpoint));
    const { input, now } = readDoneInput(root, file.story, checkpoint.start, gates, agentSettings, {
      useCache: false,
    });
    const verdict = judgeDone(input);
    for (const line of hookWarning(problems)) io.err(line);
    if (verdict.problems.length > 0) {
      io.err(`${named("story done")}: ${id} cannot be Done yet.`);
      for (const problem of verdict.problems) io.err(`  - ${problem.text}`);
      return EXIT.failed;
    }
    const { changes, startedAgain } = input;
    const text = recordText({ verdict, fingerprint: now.fingerprint, date: today(), changes, startedAgain });
    const content = setRecord(setStatus(file.text, file.path, "Done"), file.path, text);
    const loop = doneInLoop(root, id, now.files, now.fingerprint);
    applyTransaction(root, "story done", {
      writes: [{ path: file.path, content, expect: file.text }, now.cache, ...loop.writes],
    });
    io.out(`${id} is Done: verified on the current content, as its record says.`);
    io.out(`${file.path} now holds the record. Commit it with the work.`);
    if (loop.note) io.out(loop.note);
    return EXIT.ok;
  });
}
