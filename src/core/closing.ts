// Closing a story (S-015): what `story done` needs before it writes Done, and the record it writes.
//
// Done claims four things and no more (TD-38 item 2). A person approved these criteria. Every criterion has
// evidence of its kind: a test seen failing then passing, or a person's sign off. The project's checks passed on
// exactly this content, with approved settings. Nothing protected was changed without a person seeing it.
// Each piece of evidence is judged by the bindings that matter to it:
//
//   gate      the content, the gate settings and the spec, all three (TD-36)
//   red       the spec and the gate settings: the code written since changes the content, as it should (TD-47 45)
//   verify    the spec: which test shows which criterion does not change with the code
//   signoff   the content and the spec: a person signed off what they saw, and confirmed the changes listed
//   review    the content and the spec: a reviewer read this code against these criteria
//
// This module only judges what it is given, and reads and writes nothing.
import { cli } from "./command.ts";
import { type Binding, type EvidenceRead, type Unusable, unusable } from "./evidence.ts";
import { matchesAny } from "./glob.ts";
import type { Story } from "./story.ts";

// ---------------------------------------------------------------- protected changes

export type ChangeKind = "added" | "changed" | "deleted";
// Why a person must see a change: a test that was there at the start, DOGGO Stack's own files and the agent's
// settings, or a path the config calls sensitive (TD-37 items 2 and 3, TD-35 item 5).
export type ProtectedWhy = "test" | "own" | "sensitive";

export interface ProtectedChange {
  path: string;
  change: ChangeKind;
  why: ProtectedWhy;
}

export interface ProtectedPaths {
  // Which files are tests: the config's patterns.
  tests: readonly string[];
  // Changes a person must see: the config's patterns.
  sensitive: readonly string[];
  // DOGGO Stack's own files and the agent's settings, whatever the config says: patterns, and exact paths.
  own: readonly string[];
  ownFiles: ReadonlySet<string>;
}

export const WHY_SAYS: Record<ProtectedWhy, string> = {
  test: "a test that was there when the story started",
  own: "a file of DOGGO Stack's, or the agent's settings",
  sensitive: "a sensitive path in the config",
};

// Every change since the start that a person must see, by path. A test added by the story is not listed: new
// tests are the point. A test that was there at the start, changed or deleted, is.
export function protectedChanges(
  start: ReadonlyMap<string, string>,
  now: ReadonlyMap<string, string>,
  paths: ProtectedPaths,
): ProtectedChange[] {
  const result: ProtectedChange[] = [];
  for (const path of [...new Set([...start.keys(), ...now.keys()])].sort()) {
    const before = start.get(path);
    const after = now.get(path);
    if (before === after) continue;
    const change: ChangeKind = before === undefined ? "added" : after === undefined ? "deleted" : "changed";
    let why: ProtectedWhy | null = null;
    if (change !== "added" && matchesAny(path, paths.tests)) why = "test";
    else if (paths.ownFiles.has(path) || matchesAny(path, paths.own)) why = "own";
    else if (matchesAny(path, paths.sensitive)) why = "sensitive";
    if (why) result.push({ path, change, why });
  }
  return result;
}

const changeKey = (change: ProtectedChange) => `${change.change} ${change.path}`;

// True when the person confirmed exactly these changes: nothing more, and nothing less.
export function sameChanges(a: readonly ProtectedChange[], b: readonly ProtectedChange[]): boolean {
  const first = a.map(changeKey).sort();
  const second = b.map(changeKey).sort();
  return first.length === second.length && first.every((key, index) => key === second[index]);
}

// ---------------------------------------------------------------- the details each kind of evidence keeps

export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];
// A finding at one of these stops Done until a later review, on the changed content, no longer has it.
export const BLOCKING: readonly Severity[] = ["critical", "high"];

export interface Finding {
  severity: Severity;
  text: string;
}

export interface Signed {
  note: string;
  evidence: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export interface CheckLine {
  name: string;
  result: string;
  exit: number | null;
  ms: number | null;
}

// The checks a gate record lists, or null when its detail does not read as a gate's.
export function gateChecks(detail: Record<string, unknown>): CheckLine[] | null {
  const checks = detail.checks;
  if (!Array.isArray(checks)) return null;
  const lines: CheckLine[] = [];
  for (const check of checks) {
    if (!isObject(check) || typeof check.name !== "string" || typeof check.result !== "string") return null;
    const exit = typeof check.exit === "number" ? check.exit : null;
    const ms = typeof check.ms === "number" ? check.ms : null;
    lines.push({ name: check.name, result: check.result, exit, ms });
  }
  return lines;
}

export const verifyMap = (detail: Record<string, unknown>): Record<string, string> | null => {
  const map = detail.map;
  return isObject(map) && Object.values(map).every((file) => typeof file === "string")
    ? (map as Record<string, string>)
    : null;
};

export function signedCriteria(detail: Record<string, unknown>): Record<string, Signed> | null {
  const criteria = detail.criteria;
  if (!isObject(criteria)) return null;
  for (const signed of Object.values(criteria))
    if (!isObject(signed) || typeof signed.note !== "string" || !isStrings(signed.evidence)) return null;
  return criteria as Record<string, Signed>;
}

export function confirmedChanges(detail: Record<string, unknown>): ProtectedChange[] | null {
  const list = detail.protected;
  if (!Array.isArray(list)) return null;
  const ok = list.every(
    (item) =>
      isObject(item) &&
      typeof item.path === "string" &&
      ["added", "changed", "deleted"].includes(item.change as string) &&
      ["test", "own", "sensitive"].includes(item.why as string),
  );
  return ok ? (list as ProtectedChange[]) : null;
}

// True when the person said that they have seen what the story changed before it was started again.
export const confirmedEarlier = (detail: Record<string, unknown>): boolean => detail.earlier === true;

export function reviewFindings(detail: Record<string, unknown>): Finding[] | null {
  const findings = detail.findings;
  if (!Array.isArray(findings)) return null;
  const ok = findings.every(
    (item) => isObject(item) && SEVERITIES.includes(item.severity as Severity) && typeof item.text === "string",
  );
  return ok ? (findings as Finding[]) : null;
}

// The command that maps a story's tests, with every test criterion in it, since it takes no fewer.
export const verifyCommand = (story: Story): string => {
  const pairs = story.criteria.filter((item) => item.kind === "test").map((item) => `${item.id}:<test file>`);
  return cli(`story verify ${story.id} ${pairs.join(" ")}`);
};

// The command that records a review, with what its placeholder stands for, since it records nothing without it.
export const reviewCommand = (id: string): string =>
  `"${cli(`story review ${id} <findings>`)}", where <findings> is --finding "<severity>: <what>" for each one, or --clean for none`;

// ---------------------------------------------------------------- what Done needs

export interface DoneInput {
  story: Story;
  // The project's files now, by path, from a fingerprint taken without its cache.
  files: ReadonlyMap<string, string>;
  // The hash of the gate settings a person approved, in approvals.json, or null.
  approvedGates: string | null;
  gate: EvidenceRead;
  red: EvidenceRead;
  verify: EvidenceRead;
  signoff: EvidenceRead;
  review: EvidenceRead;
  // Every change since the start that a person must see.
  changes: ProtectedChange[];
  // True when the start replaced one that an older DOGGO Stack recorded, so that what came before it is in no list and
  // a person says that they have seen it (S-051).
  startedAgain?: boolean;
}

export interface CriterionResult {
  id: string;
  kind: string;
  says: string;
}

// What stands between a story and Done, by the step that puts it right. The router turns each into an action (S-016).
export const STEPS = [
  "red",
  "gate-unapproved",
  "gate-not-run",
  "gate-missing",
  "gate-stale",
  "gate-failed",
  "verify",
  "review",
  "review-findings",
  "signoff",
] as const;
export type Step = (typeof STEPS)[number];

export interface Problem {
  step: Step;
  // The reason, in words that say what to do.
  text: string;
}

export interface DoneVerdict {
  // Each reason Done is refused. Empty when Done can be written.
  problems: Problem[];
  checks: CheckLine[];
  criteria: CriterionResult[];
  findings: Finding[];
}

const RED_TYPES = ["feature", "fix"];

// Evidence that counts: current, or stale only in bindings that do not matter to its kind.
const holds = (read: EvidenceRead, ignored: readonly Binding[]) =>
  read.state === "current" || (read.state === "stale" && read.changed.every((name) => ignored.includes(name)));

// Why a piece of evidence does not hold, for the bindings that matter to it.
function staleSays(read: EvidenceRead & { state: "stale" }, ignored: readonly Binding[], what: string): string {
  const changed = read.changed.filter((name) => !ignored.includes(name));
  const says: Record<Binding, string> = {
    fingerprint: "the code changed",
    gates: "the gate settings changed",
    spec: "the criteria changed",
  };
  return `${changed.map((name) => says[name]).join(", and ")} after ${what}`;
}

// Everything that stands between the story and Done, and what the record will say once nothing does.
export function judgeDone(input: DoneInput): DoneVerdict {
  const { story, files } = input;
  const id = story.id;
  const problems: Problem[] = [];
  const add = (step: Step, text: string) => problems.push({ step, text });
  const unreadable = (step: Step, what: string, read: Unusable, again: string) =>
    add(step, `The record of ${what} ${unusable(read)}. ${read.older ? again : "Record it again."}`);

  // The gate: run, passed, on this content, with these criteria and approved settings (T2, T3, T7).
  let checks: CheckLine[] = [];
  let storyTests: string[] = [];
  const gate = input.gate;
  const runGate = `Run "${cli("gate")}".`;
  if (gate.state === "missing") add("gate-missing", `The gate was not run for ${id}. ${runGate}`);
  else if (gate.state === "unreadable") unreadable("gate-stale", "the gate", gate, runGate);
  else if (gate.state === "stale")
    add("gate-stale", `The gate's result is out of date: ${staleSays(gate, [], "it ran")}. ${runGate}`);
  else {
    const detail = gate.evidence.detail;
    checks = gateChecks(detail) ?? [];
    storyTests = isStrings(detail.storyTests) ? detail.storyTests : [];
    if (gate.evidence.outcome === "not-run")
      add(
        "gate-not-run",
        "The gate ran no checks, since none are set in the config. Nothing that ran no check can close a story.",
      );
    else if (gate.evidence.outcome === "fail") {
      const failed = checks.filter((check) => check.result === "fail").map((check) => check.name);
      add(
        "gate-failed",
        `The gate failed${failed.length > 0 ? `: ${failed.join(", ")}` : ""}. Fix the cause, then ${runGate.toLowerCase()}`,
      );
    }
    if (gate.evidence.bindings.gates !== input.approvedGates)
      add(
        "gate-unapproved",
        `The gate ran with settings that are not approved, so its result cannot close a story. Approve them in a terminal with "${cli("gate approve")}".`,
      );
    const missed = story.tests.filter((test) => !storyTests.includes(test));
    if (gate.evidence.outcome === "pass" && missed.length > 0)
      add("gate-stale", `The gate did not run ${missed.join(", ")}, which ${id} lists now. ${runGate}`);
  }

  // Red, where the type needs it: the story's tests were seen failing before the code was written (T5).
  let redFiles: string[] = [];
  const needsRed = RED_TYPES.includes(story.type);
  if (needsRed) {
    const red = input.red;
    const why = `A ${story.type} must show its tests failing before its code is written (TD-27).`;
    if (red.state === "missing") add("red", `Red was never seen for ${id}. ${why}`);
    else if (red.state === "unreadable")
      unreadable("red", "red", red, `Set the story's code aside, run "${cli("gate --red")}", and put the code back.`);
    else if (!holds(red, ["fingerprint"]))
      add(
        "red",
        `Red is out of date: ${staleSays(red as EvidenceRead & { state: "stale" }, ["fingerprint"], "it was seen")}. ${why}`,
      );
    else if (red.evidence.outcome !== "pass") add("red", `Red was not seen for ${id}: its tests did not fail. ${why}`);
    else redFiles = isStrings(red.evidence.detail.files) ? red.evidence.detail.files : [];
  }

  // Each criterion, by its kind (T6).
  const map = input.verify.state === "unreadable" ? null : readable(input.verify, ["fingerprint", "gates"], verifyMap);
  // What an older DOGGO Stack recorded of the two is said where a criterion needs it, and only there.
  const verifyOlder = olderSays("The mapping of criteria to tests", input.verify);
  if (input.verify.state === "unreadable" && !verifyOlder)
    unreadable("verify", "the mapping of criteria to tests", input.verify, "");
  const signoff = input.signoff;
  const signed = signoff.state === "unreadable" ? null : readable(signoff, ["gates"], signedCriteria);
  const confirmed = signoff.state === "unreadable" ? null : readable(signoff, ["gates"], confirmedChanges);
  const earlier = signoff.state === "unreadable" ? null : readable(signoff, ["gates"], confirmedEarlier);
  const signoffOlder = olderSays("The sign off", signoff);
  if (signoff.state === "unreadable" && !signoffOlder) unreadable("signoff", "the sign off", signoff, "");
  const signoffStale =
    signoff.state === "stale" && !holds(signoff, ["gates"])
      ? ` A sign off was given, and ${staleSays(signoff, ["gates"], "it")}, so it no longer counts.`
      : signoffOlder;

  const criteria: CriterionResult[] = [];
  const unmapped: string[] = [];
  const unsigned: string[] = [];
  for (const criterion of story.criteria) {
    if (criterion.kind === "test") {
      const file = map?.[criterion.id];
      if (file === undefined) {
        unmapped.push(criterion.id);
        continue;
      }
      if (!files.has(file)) add("verify", `${criterion.id} is shown by ${file}, which is not there any more.`);
      else if (!story.tests.includes(file))
        add("verify", `${criterion.id} is shown by ${file}, which ${id} no longer lists in "tests".`);
      else if (needsRed && redFiles.length > 0 && !redFiles.includes(file))
        add("verify", `${criterion.id} is shown by ${file}, which was not among the tests seen failing.`);
      criteria.push({
        id: criterion.id,
        kind: "test",
        says: `${file}${needsRed ? ", in a run seen failing, then in one that passed" : ", passing"}`,
      });
    } else {
      const given = signed?.[criterion.id];
      if (!given) {
        unsigned.push(criterion.id);
        continue;
      }
      const evidence = given.evidence.length > 0 ? ` (evidence: ${given.evidence.join(", ")})` : "";
      criteria.push({ id: criterion.id, kind: "manual", says: `signed off: ${given.note}${evidence}` });
    }
  }
  if (unmapped.length > 0)
    add(
      "verify",
      `${listed(unmapped)} ${unmapped.length === 1 ? "has" : "have"} no test named for ${unmapped.length === 1 ? "it" : "them"}.${verifyOlder} ` +
        `Map each to one of ${id}'s tests with "${verifyCommand(story)}".`,
    );
  if (unsigned.length > 0)
    add(
      "signoff",
      `${listed(unsigned)} ${unsigned.length === 1 ? "is" : "are"} not signed off.${signoffStale} ` +
        `A person signs off in a terminal with "${cli(`story signoff ${id}`)}".`,
    );

  // Protected changes, confirmed by a person in the same step as sign off (T12).
  if (input.changes.length > 0 && !(confirmed && sameChanges(confirmed, input.changes))) {
    const shown = input.changes.slice(0, 5).map((change) => `${change.path} (${change.change})`);
    const more = input.changes.length > 5 ? ` and ${input.changes.length - 5} more` : "";
    add(
      "signoff",
      `${id} changed files that a person must see: ${shown.join(", ")}${more}.${signoffStale} ` +
        `A person confirms them in a terminal with "${cli(`story signoff ${id}`)}".`,
    );
  }
  if (input.startedAgain && !earlier)
    add(
      "signoff",
      `${id} was started again after an update, so what it changed before then is in no list.${signoffStale} ` +
        `A person looks at it and confirms it in a terminal with "${cli(`story signoff ${id}`)}".`,
    );

  // The review, on this content: no open critical or high finding (T10).
  let findings: Finding[] = [];
  const review = input.review;
  const again = `Record a review of the current code with ${reviewCommand(id)}.`;
  if (review.state === "missing") add("review", `No review of ${id} is recorded. ${again}`);
  else if (review.state === "unreadable") unreadable("review", "the review", review, again);
  else if (!holds(review, ["gates"]))
    add(
      "review",
      `The review is out of date: ${staleSays(review as EvidenceRead & { state: "stale" }, ["gates"], "it")}. ${again}`,
    );
  else {
    findings = reviewFindings(review.evidence.detail) ?? [];
    const open = findings.filter(isSerious);
    if (open.length > 0)
      add(
        "review-findings",
        `The review has ${open.length} open ${open.length === 1 ? "finding" : "findings"} at critical or high: ${open.map((finding) => finding.text).join(" ")} Fix ${open.length === 1 ? "it" : "them"}, run the gate, and record a new review.`,
      );
  }

  return { problems, checks, criteria, findings };
}

// The findings of a review that holds for the content as it is, and which of them keep a story from Done (F-60).
export const findingsNow = (review: EvidenceRead): Finding[] => readable(review, ["gates"], reviewFindings) ?? [];
export const isSerious = ({ severity }: Finding) => BLOCKING.includes(severity);

// What to add about a record that an older DOGGO Stack wrote. Empty for any other.
const olderSays = (what: string, read: EvidenceRead) =>
  read.state === "unreadable" && read.older ? ` ${what} ${unusable(read)}.` : "";

// The part of a record's detail that `read` picks out, when the record holds for these bindings. Null otherwise.
function readable<T>(
  read: EvidenceRead,
  ignored: readonly Binding[],
  pick: (detail: Record<string, unknown>) => T | null,
) {
  if (read.state !== "current" && read.state !== "stale") return null;
  if (!holds(read, ignored)) return null;
  return pick(read.evidence.detail);
}

const listed = (ids: string[]) =>
  ids.length === 1 ? (ids[0] as string) : `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`;

// ---------------------------------------------------------------- the record

const cell = (text: string) => text.replaceAll("|", "\\|");
const seconds = (ms: number | null) => (ms === null ? "" : `${(ms / 1000).toFixed(1)}s`);

// The record block's text: what was verified, on which content, and when (TD-25, ARCHITECTURE 8).
export function recordText(input: {
  verdict: DoneVerdict;
  fingerprint: string;
  date: string;
  changes: ProtectedChange[];
  startedAgain?: boolean;
}): string {
  const { verdict, fingerprint, date, changes, startedAgain } = input;
  const lines = [`Done on ${date}. Verified on the content with fingerprint ${fingerprint}.`, ""];
  lines.push("| Check | Result | Exit | Time |", "|---|---|---|---|");
  for (const check of verdict.checks)
    lines.push(`| ${cell(check.name)} | ${cell(check.result)} | ${check.exit ?? ""} | ${seconds(check.ms)} |`);
  lines.push("", "| Criterion | Kind | Result |", "|---|---|---|");
  for (const criterion of verdict.criteria)
    lines.push(`| ${criterion.id} | ${criterion.kind} | ${cell(criterion.says)} |`);
  const lower = verdict.findings.length;
  lines.push("", `Review: no open finding at critical or high${lower > 0 ? `, and ${lower} lower` : ""}.`);
  if (changes.length > 0)
    lines.push(`Confirmed by a person: ${changes.map((change) => `${change.path} (${change.change})`).join(", ")}.`);
  if (startedAgain)
    lines.push("Confirmed by a person: what it changed before an update, after which it was started again.");
  return lines.join("\n");
}
