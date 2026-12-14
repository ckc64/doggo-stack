// Evidence and checkpoints: what DOGGO Stack saw, kept in its local state (S-012, TD-36 item 3).
//
// Both live under .doggo-stack/local/, which git ignores. They are only ever written through a transaction (S-003),
// which the caller runs: this module builds the changes and reads the records, and writes nothing itself.
//
// Each evidence record carries three bindings: the fingerprint of the content it was seen on, the hash of the gate
// settings that ran, and the hash of the story's locked spec. It counts only while all three match the present state.
// A record that does not match reads as stale, an absent one as missing and a damaged one as unreadable, and none of
// those is ever a pass. One that an older DOGGO Stack wrote, in another shape, is unreadable too, and is spoken of as
// out of date: nothing is wrong with it, and it is made again (S-051).
import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gatesHash } from "./approvals.ts";
import { readConfig } from "./config.ts";
import { FINGERPRINT_CACHE_PATH } from "./fingerprint.ts";
import { type FileChange, readProjectFile, UnsafePathError } from "./fsx.ts";
import { HANDOFF_PATH } from "./handoff.ts";
import { type Story, specHash } from "./story.ts";

export const LOCAL_DIR = ".doggo-stack/local";
export const EVIDENCE_DIR = `${LOCAL_DIR}/evidence`;
// Where `update` puts the new version's copy of each file the person has changed, at the file's own path (S-049).
export const UPDATE_DIR = `${LOCAL_DIR}/update`;
// Where `update` puts each of DOGGO Stack's own files as it was, before it brings it to a newer schema (S-051).
export const BACKUP_DIR = `${LOCAL_DIR}/backup`;
export const CHECKPOINTS_DIR = `${LOCAL_DIR}/checkpoints`;
// Raised whenever the shape of any local record changes in a way that this version would misread in an older one.
const RECORD_SCHEMA = 1;
// The folder of evidence that is about the project as a whole, such as the baseline, and not about one story.
const PROJECT_SCOPE = "project";

export const HASH = /^sha256:[0-9a-f]{64}$/;
export const STORY_ID = /^S-\d{3,}$/;
const KIND = /^[a-z]+(?:-[a-z]+)*$/;

// ---------------------------------------------------------------- bindings

export const BINDINGS = ["fingerprint", "gates", "spec"] as const;
export type Binding = (typeof BINDINGS)[number];

export interface Bindings {
  // The fingerprint of the working tree when the evidence was recorded.
  fingerprint: string;
  // The hash of the gate settings that ran: the gates in order, each with its name, command and time limit.
  gates: string;
  // The hash of the story's locked spec. Null for evidence about the project as a whole.
  spec: string | null;
}

// The bindings that evidence would need to carry now to count: the given fingerprint, the gate settings in the
// config, and the spec of the story as its file reads now.
export function bindingsNow(root: string, fingerprint: string, story: Story | null): Bindings {
  return { fingerprint, gates: gatesHash(readConfig(root).gates), spec: story ? specHash(story) : null };
}

// ---------------------------------------------------------------- reading records

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A record that cannot be used, and why. `older` holds what is in it when an older DOGGO Stack wrote it.
export interface Unusable {
  state: "unreadable";
  why: string;
  older?: Record<string, unknown>;
}

// What is said of a record that cannot be used, after its name.
export const unusable = ({ why, older }: Omit<Unusable, "state">) =>
  older ? `is out of date: ${why}` : `cannot be read (${why})`;

export type Read<T> = { state: "missing" } | Unusable | { state: "ok"; data: T };

const OLDER = "an older DOGGO Stack wrote it";

// Thrown by a record's check to say why it cannot be used.
export class Damaged extends Error {}

// Reads one JSON record of the local state. Never throws for what is on disk: a record that cannot be used says why.
export function readRecord<T>(root: string, path: string, check: (data: Record<string, unknown>) => T): Read<T> {
  let text: string;
  try {
    const file = readProjectFile(root, path);
    if (!file) return { state: "missing" };
    text = file.content.toString("utf8");
  } catch (error) {
    if (error instanceof UnsafePathError) return { state: "unreadable", why: error.why };
    throw error;
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { state: "unreadable", why: "it is not valid JSON" };
  }
  if (!isObject(data)) return { state: "unreadable", why: "it does not hold a record" };
  if (Number.isInteger(data.schema) && (data.schema as number) >= 1 && (data.schema as number) < RECORD_SCHEMA)
    return { state: "unreadable", why: OLDER, older: data };
  if (data.schema !== RECORD_SCHEMA) return { state: "unreadable", why: "it has no schema this DOGGO Stack reads" };
  try {
    return { state: "ok", data: check(data) };
  } catch (error) {
    if (error instanceof Damaged) return { state: "unreadable", why: error.message };
    throw error;
  }
}

export function onlyKeys(data: Record<string, unknown>, keys: string[]): void {
  const extra = Object.keys(data).find((key) => !keys.includes(key));
  if (extra !== undefined) throw new Damaged(`it holds ${JSON.stringify(extra)}, which DOGGO Stack does not write`);
  const absent = keys.find((key) => !Object.hasOwn(data, key));
  if (absent !== undefined) throw new Damaged(`it has no ${JSON.stringify(absent)}`);
}

export const recordText = (data: object) => `${JSON.stringify({ schema: RECORD_SCHEMA, ...data }, null, 2)}\n`;

export const isTimestamp = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && !Number.isNaN(Date.parse(value));

// ---------------------------------------------------------------- evidence

// "not-run" is a gate with nothing to run: it ran nothing, which is not the same as passing (TD-21).
export const OUTCOMES = ["pass", "fail", "not-run"] as const;
export type Outcome = (typeof OUTCOMES)[number];
const isOutcome = (value: unknown): value is Outcome => OUTCOMES.includes(value as Outcome);

export interface Evidence {
  // What was seen, such as a gate run. It is also the record's file name.
  kind: string;
  // The story it is about, or null for the project as a whole.
  story: string | null;
  bindings: Bindings;
  outcome: Outcome;
  // When it was recorded, as an ISO timestamp.
  at: string;
  // What this kind of evidence keeps besides its outcome, such as each check's exit code.
  detail: Record<string, unknown>;
}

export type EvidenceRead =
  | { state: "current"; evidence: Evidence }
  // `changed` names each binding that no longer matches.
  | { state: "stale"; evidence: Evidence; changed: Binding[] }
  | { state: "missing" }
  | Unusable;

export const evidencePath = (story: string | null, kind: string) =>
  `${EVIDENCE_DIR}/${story ?? PROJECT_SCOPE}/${kind}.json`;

// The full output of one check in a piece of evidence, kept beside it. `check` is a gate's name, or a name with an
// underscore, which no gate can have, for what DOGGO Stack runs itself.
const LOG_NAME = /^([a-z]+(?:-[a-z]+)*)\.([a-z0-9_]+(?:-[a-z0-9_]+)*)\.log$/;
export const logPath = (story: string | null, kind: string, check: string) =>
  `${EVIDENCE_DIR}/${story ?? PROJECT_SCOPE}/${kind}.${check}.log`;

// The logs of one kind of evidence that are on disk now, so that a new record can take the old ones out.
export function logsOf(root: string, story: string | null, kind: string): string[] {
  const folder = `${EVIDENCE_DIR}/${story ?? PROJECT_SCOPE}`;
  return (folderNames(root, folder) ?? [])
    .filter((entry) => entry.file && LOG_NAME.exec(entry.name)?.[1] === kind)
    .map((entry) => `${folder}/${entry.name}`)
    .sort();
}

// Only evidence that is current, and that saw a pass, counts as a pass. Stale, missing and unreadable never do.
export const countsAsPass = (read: EvidenceRead) => read.state === "current" && read.evidence.outcome === "pass";

// What is wrong with a set of bindings for evidence about `story`, or null.
function bindingsProblem(bindings: unknown, story: string | null): string | null {
  if (!isObject(bindings)) return "it has no bindings";
  const keys = Object.keys(bindings).sort().join(",");
  if (keys !== "fingerprint,gates,spec") return "its bindings are not the fingerprint, the gates and the spec";
  if (typeof bindings.fingerprint !== "string" || !HASH.test(bindings.fingerprint))
    return "its fingerprint is not a hash";
  if (typeof bindings.gates !== "string" || !HASH.test(bindings.gates)) return "its gate settings hash is not a hash";
  if (story === null) return bindings.spec === null ? null : "it is about the project, and yet binds a spec";
  return typeof bindings.spec === "string" && HASH.test(bindings.spec) ? null : "its spec hash is not a hash";
}

// The change that records a piece of evidence, for the caller's transaction. Refuses evidence that could not be read
// back, so nothing is ever recorded that would later read as unreadable.
export function evidenceChange(evidence: Evidence): FileChange {
  const { kind, story, bindings, outcome, at, detail } = evidence;
  const refuse = (why: string) => {
    throw new Error(`DOGGO Stack cannot record this evidence: ${why}.`);
  };
  if (!KIND.test(kind)) refuse(`its kind ${JSON.stringify(kind)} is not a lowercase word`);
  if (story !== null && !STORY_ID.test(story)) refuse(`${JSON.stringify(story)} is not a story id`);
  const problem = bindingsProblem(bindings, story);
  if (problem) refuse(problem);
  if (!isOutcome(outcome)) refuse("its outcome is not pass, fail or not-run");
  if (!isTimestamp(at)) refuse("its time is not an ISO timestamp");
  if (!isObject(detail)) refuse("its detail is not an object");
  const { fingerprint, gates, spec } = bindings;
  return {
    path: evidencePath(story, kind),
    content: recordText({ kind, story, bindings: { fingerprint, gates, spec }, outcome, at, detail }),
  };
}

// Reads a piece of evidence and judges it against the bindings it would need now.
export function readEvidence(root: string, story: string | null, kind: string, now: Bindings): EvidenceRead {
  if (!KIND.test(kind) || (story !== null && !STORY_ID.test(story)))
    throw new Error(`There is no evidence of kind ${JSON.stringify(kind)} for ${JSON.stringify(story)}.`);
  const read = readRecord(root, evidencePath(story, kind), (data): Evidence => {
    onlyKeys(data, ["schema", "kind", "story", "bindings", "outcome", "at", "detail"]);
    if (data.kind !== kind) throw new Damaged(`it is filed as ${kind}, and says it is ${JSON.stringify(data.kind)}`);
    if (data.story !== story) throw new Damaged(`it is filed under ${story ?? PROJECT_SCOPE}, and says otherwise`);
    const problem = bindingsProblem(data.bindings, story);
    if (problem) throw new Damaged(problem);
    if (!isOutcome(data.outcome)) throw new Damaged("its outcome is not pass, fail or not-run");
    if (!isTimestamp(data.at)) throw new Damaged("its time is not an ISO timestamp");
    if (!isObject(data.detail)) throw new Damaged("its detail is not an object");
    return {
      kind,
      story,
      bindings: data.bindings as unknown as Bindings,
      outcome: data.outcome,
      at: data.at as string,
      detail: data.detail,
    };
  });
  if (read.state !== "ok") return read;
  const changed = BINDINGS.filter((name) => read.data.bindings[name] !== now[name]);
  return changed.length === 0
    ? { state: "current", evidence: read.data }
    : { state: "stale", evidence: read.data, changed };
}

// ---------------------------------------------------------------- checkpoints

// The content of the working tree at one moment: its fingerprint, and the hash of every file in it.
export interface Snapshot {
  fingerprint: string;
  files: Map<string, string>;
}

// The phase a story is in between Approved and Done, as its checkpoint records it. `story start` records start.
// The phases after it are each seen in a piece of evidence, so the checkpoint holds no second copy of them.
export const PHASES = ["start"] as const;
export type Phase = (typeof PHASES)[number];

// Why a story cannot go on, and what a person should do about it (ARCHITECTURE 5).
export interface Blocker {
  reason: string;
  do: string;
  at: string;
}

// The most characters a blocker's reason, or what to do, may have, so that every board that shows one stays short.
export const BLOCKER_TEXT_MAX = 500;

// A story's progress between Approved and Done, which stays local (TD-47 item 4).
export interface Checkpoint {
  story: string;
  // Null until the story starts, as is `start`.
  phase: Phase | null;
  // The content when the story started (S-014). Null until then.
  // `again` when it replaced a start that an older DOGGO Stack recorded, so that what the story changed before it is
  // in no list (S-051).
  start: (Snapshot & { at: string; again?: boolean }) | null;
  // Set while the story is blocked. A blocker does not depend on a start: a story can be blocked before it starts.
  blocked: Blocker | null;
}

// What is wrong with a blocker's reason or what to do, or null.
export function blockerTextProblem(text: string): string | null {
  if (text.trim() === "") return "is empty";
  if (/[\r\n]/.test(text)) return "must be one line";
  if (text.length > BLOCKER_TEXT_MAX) return `is longer than ${BLOCKER_TEXT_MAX} characters`;
  return null;
}

export type CheckpointRead =
  | { state: "missing" }
  | Unusable
  // An older DOGGO Stack wrote it. Its start is out of date, and all that is known of it is whether there was one. Its
  // blocker is a person's to clear, so it holds.
  | { state: "older"; started: boolean; blocked: Blocker | null; data: Record<string, unknown> }
  | { state: "ok"; checkpoint: Checkpoint };

export const checkpointPath = (story: string) => `${CHECKPOINTS_DIR}/${story}.json`;

// What is wrong with a blocker as a record, or null.
function blockerProblem(blocked: unknown): string | null {
  if (!isObject(blocked)) return "its blocker is not a record";
  const keys = Object.keys(blocked).sort().join(",");
  if (keys !== "at,do,reason") return "its blocker is not a reason, what to do and a time";
  for (const key of ["reason", "do"] as const) {
    const text = blocked[key];
    if (typeof text !== "string") return `its blocker's ${key === "do" ? "what to do" : key} is not text`;
    const problem = blockerTextProblem(text);
    if (problem) return `its blocker's ${key === "do" ? "what to do" : key} ${problem}`;
  }
  return isTimestamp(blocked.at) ? null : "its blocker has no ISO timestamp";
}

export function checkpointChange(checkpoint: Checkpoint): FileChange {
  const { story, phase, start, blocked } = checkpoint;
  if (!STORY_ID.test(story)) throw new Error(`DOGGO Stack cannot record a checkpoint for ${JSON.stringify(story)}.`);
  if (
    start &&
    (!HASH.test(start.fingerprint) ||
      !isTimestamp(start.at) ||
      ![...start.files.values()].every((hash) => HASH.test(hash)))
  )
    throw new Error(`DOGGO Stack cannot record the start of ${story}: it needs hashes and an ISO timestamp.`);
  if ((phase === null) !== (start === null) || (phase !== null && !PHASES.includes(phase)))
    throw new Error(
      `DOGGO Stack cannot record the phase of ${story}: a story has a phase once it starts, and only then.`,
    );
  const problem = blocked && blockerProblem(blocked);
  if (problem) throw new Error(`DOGGO Stack cannot record the blocker of ${story}: ${problem.replace(/^its /, "")}.`);
  const saved = start
    ? {
        fingerprint: start.fingerprint,
        files: Object.fromEntries(start.files),
        at: start.at,
        ...(start.again ? { again: true } : {}),
      }
    : null;
  const blocker = blocked ? { reason: blocked.reason, do: blocked.do, at: blocked.at } : null;
  return { path: checkpointPath(story), content: recordText({ story, phase, start: saved, blocked: blocker }) };
}

export function readCheckpoint(root: string, story: string): CheckpointRead {
  if (!STORY_ID.test(story)) throw new Error(`There is no checkpoint for ${JSON.stringify(story)}.`);
  const read = readRecord(root, checkpointPath(story), (data): Checkpoint => {
    onlyKeys(data, ["schema", "story", "phase", "start", "blocked"]);
    if (data.story !== story) throw new Damaged(`it is filed under ${story}, and says otherwise`);
    const blockedProblem = data.blocked === null ? null : blockerProblem(data.blocked);
    if (blockedProblem) throw new Damaged(blockedProblem);
    const blocked = data.blocked as Blocker | null;
    const phase = data.phase;
    if (phase !== null && !PHASES.includes(phase as Phase))
      throw new Damaged("its phase is not one DOGGO Stack records");
    if ((phase === null) !== (data.start === null))
      throw new Damaged("it has a phase without a start, or a start without one");
    if (data.start === null) return { story, phase: null, start: null, blocked };
    const start = data.start;
    if (!isObject(start)) throw new Damaged("its start is not a record");
    onlyKeys(start, ["fingerprint", "files", "at", ...(Object.hasOwn(start, "again") ? ["again"] : [])]);
    if (typeof start.fingerprint !== "string" || !HASH.test(start.fingerprint))
      throw new Damaged("its start has no fingerprint");
    if (!isTimestamp(start.at)) throw new Damaged("its start has no ISO timestamp");
    const again = start.again ?? false;
    if (typeof again !== "boolean") throw new Damaged("its start does not say whether it is a second one");
    if (!isObject(start.files)) throw new Damaged("its start has no list of files");
    const files = new Map<string, string>();
    for (const [path, hash] of Object.entries(start.files)) {
      if (typeof hash !== "string" || !HASH.test(hash)) throw new Damaged(`its start has no hash for ${path}`);
      files.set(path, hash);
    }
    return {
      story,
      phase: phase as Phase,
      start: { fingerprint: start.fingerprint, files, at: start.at as string, ...(again ? { again } : {}) },
      blocked,
    };
  });
  if (read.state === "unreadable" && read.older) return olderCheckpoint(story, read.older);
  return read.state === "ok" ? { state: "ok", checkpoint: read.data } : read;
}

// A blocker that does not read is not taken for none: the record is then for a person to look at.
function olderCheckpoint(story: string, data: Record<string, unknown>): CheckpointRead {
  const { start, blocked } = data;
  const problem =
    data.story !== story
      ? `it is filed under ${story}, and says otherwise`
      : blocked === null
        ? null
        : blockerProblem(blocked);
  if (problem) return { state: "unreadable", why: `${OLDER}, and ${problem}` };
  return { state: "older", started: start !== null, blocked: blocked as Blocker | null, data };
}

// The change that sets or clears a story's blocker, and leaves the rest of its checkpoint as it is. One that an older
// DOGGO Stack wrote stays as that one had it, so that its start is still known to be out of date.
export function blockerChangeFor(root: string, story: string, blocked: Blocker | null): FileChange {
  const read = readCheckpoint(root, story);
  if (read.state === "older")
    return { path: checkpointPath(story), content: `${JSON.stringify({ ...read.data, blocked }, null, 2)}\n` };
  // Never written over: what it holds is not known.
  if (read.state === "unreadable") throw new Error(`The checkpoint of ${story} ${unusable(read)}.`);
  return checkpointChange({ ...(read.state === "ok" ? read.checkpoint : emptyCheckpoint(story)), blocked });
}

// A checkpoint with nothing in it yet, for a story that has none.
export const emptyCheckpoint = (story: string): Checkpoint => ({ story, phase: null, start: null, blocked: null });

// ---------------------------------------------------------------- what uninstall takes out

// Real folders only: a link is never followed. Null when there is no such folder.
function folderNames(root: string, path: string): { name: string; folder: boolean; file: boolean }[] | null {
  if (lstatSync(join(root, path), { throwIfNoEntry: false })?.isDirectory() !== true) return null;
  return readdirSync(join(root, path), { withFileTypes: true }).map((entry) => ({
    name: entry.name,
    folder: entry.isDirectory(),
    file: entry.isFile(),
  }));
}

// The local records that are DOGGO Stack's, by their names, and the folders that hold them, children first.
// Anything else in the local state is not touched.
export function localRecords(root: string): { files: string[]; folders: string[] } {
  const files: string[] = [];
  const folders: string[] = [];
  if (lstatSync(join(root, FINGERPRINT_CACHE_PATH), { throwIfNoEntry: false })?.isFile())
    files.push(FINGERPRINT_CACHE_PATH);
  if (lstatSync(join(root, HANDOFF_PATH), { throwIfNoEntry: false })?.isFile()) files.push(HANDOFF_PATH);
  const checkpoints = folderNames(root, CHECKPOINTS_DIR);
  if (checkpoints) {
    for (const entry of checkpoints)
      if (entry.file && STORY_ID.test(entry.name.replace(/\.json$/, "")) && entry.name.endsWith(".json"))
        files.push(`${CHECKPOINTS_DIR}/${entry.name}`);
    folders.push(CHECKPOINTS_DIR);
  }
  const scopes = folderNames(root, EVIDENCE_DIR);
  if (scopes) {
    for (const scope of scopes) {
      if (!scope.folder || !(scope.name === PROJECT_SCOPE || STORY_ID.test(scope.name))) continue;
      const folder = `${EVIDENCE_DIR}/${scope.name}`;
      for (const entry of folderNames(root, folder) ?? [])
        if (
          entry.file &&
          ((entry.name.endsWith(".json") && KIND.test(entry.name.slice(0, -5))) || LOG_NAME.test(entry.name))
        )
          files.push(`${folder}/${entry.name}`);
      folders.push(folder);
    }
    folders.push(EVIDENCE_DIR);
  }
  const backups = folderNames(root, BACKUP_DIR);
  if (backups) {
    for (const entry of backups) if (entry.file && BACKUP.test(entry.name)) files.push(`${BACKUP_DIR}/${entry.name}`);
    folders.push(BACKUP_DIR);
  }
  const copies = updateCopies(root);
  files.push(...copies.files);
  folders.push(...copies.folders);
  return { files: files.sort(), folders };
}

// The copy of a file as it was at a schema, by the name of the file, such as manifest.schema-1.json.
const BACKUP = /^(?:manifest|approvals)\.schema-\d+\.json$/;
export const backupPath = (path: string, schema: number) =>
  `${BACKUP_DIR}/${(path.split("/").at(-1) as string).replace(/\.json$/, `.schema-${schema}.json`)}`;

// The copies the last update left, and their folders, children first. Only `update` writes there.
export function updateCopies(root: string): { files: string[]; folders: string[] } {
  const files: string[] = [];
  const folders: string[] = [];
  const walk = (folder: string) => {
    const entries = folderNames(root, folder);
    if (!entries) return;
    for (const entry of entries) {
      if (entry.folder) walk(`${folder}/${entry.name}`);
      else if (entry.file) files.push(`${folder}/${entry.name}`);
    }
    folders.push(folder);
  };
  walk(UPDATE_DIR);
  return { files, folders };
}
