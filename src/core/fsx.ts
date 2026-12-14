// Safe changes to a project's files (TD-39).
//
// Every change DOGGO Stack makes goes through a transaction:
//   1. One writer at a time: each command puts a lock file of its own in place, and goes on only if no other
//      live command has one. A lock is never taken from a live process, so two commands can never both hold it.
//   2. Recover first: an unfinished journal from an earlier run is rolled back before anything else.
//   3. Write ahead: the journal records every step, with the content before and after, before the first change.
//   4. Atomic files: each file is written to a temporary name and renamed into place.
//   5. Commit: deleting the journal is the single point where the operation becomes final.
//
// So an interrupted run leaves the old state or the new state, never a mix.
// Only synchronous file calls are used, which keeps the order of changes exact.
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";

const STATE_DIR = ".doggo-stack";
const LOCAL_DIR = ".doggo-stack/local";
const JOURNAL = ".doggo-stack/local/journal.json";
// Each command's lock file is named after its process and a random nonce, so no two can ever share a name.
const LOCK_PREFIX = "lock-";

// Paths are relative to the project root and use forward slashes.
export interface FileChange {
  path: string;
  content: string | Uint8Array;
  // Permission bits. Defaults to the file's current mode, or 0o644 for a new file.
  mode?: number;
  // What the command saw at this path when it worked out the change: the content it read, or null for no file.
  // When the path holds anything else by the time of writing, nothing in the transaction is written.
  expect?: string | Uint8Array | null;
}

export interface Transaction {
  writes?: FileChange[];
  removes?: string[];
  // Folders to remove afterwards if they are empty.
  pruneDirs?: string[];
}

export interface Recovery {
  // The command that was interrupted.
  command: string;
  startedAt: string;
  // Files that were left alone because they changed after the interrupted run.
  conflicts: string[];
}

export interface LockHolder {
  pid: number;
  // The machine or container the process runs on. A process elsewhere cannot be checked from here.
  host: string;
  command: string;
  startedAt: string;
}

export class LockHeldError extends Error {
  readonly holder: LockHolder | null;
  constructor(holder: LockHolder | null, path: string) {
    const elsewhere = holder && holder.host !== hostname() ? ` on ${holder.host}` : "";
    super(
      (holder
        ? `Another doggo-stack command is running here: "${holder.command}", process ${holder.pid}${elsewhere}, started ${holder.startedAt}. Wait for it to finish.`
        : "Another doggo-stack command is starting here. Try again in a moment.") +
        ` If no doggo-stack command is running, delete ${path} and try again.`,
    );
    this.name = "LockHeldError";
    this.holder = holder;
  }
}

export class UnsafePathError extends Error {
  readonly why: string;
  constructor(path: string, why: string) {
    super(`Refusing to touch "${path}": ${why}.`);
    this.name = "UnsafePathError";
    this.why = why;
  }
}

export class JournalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JournalError";
  }
}

// A file is not what the command saw when it worked out its change, so the change could undo someone's work.
export class ChangedOnDiskError extends Error {
  constructor(path: string, expectedNone: boolean) {
    super(
      expectedNone
        ? `${path} already exists. Nothing was written.`
        : `${path} changed while DOGGO Stack was working on it. Nothing was written. Run the command again.`,
    );
    this.name = "ChangedOnDiskError";
  }
}

interface FileState {
  // Base64, so that any content survives the trip through JSON.
  data: string;
  mode: number;
}

type Step =
  | { kind: "mkdir"; path: string }
  | { kind: "write"; path: string; before: FileState | null; after: FileState }
  | { kind: "remove"; path: string; before: FileState }
  | { kind: "rmdir"; path: string };

interface Journal {
  schema: 1;
  id: string;
  command: string;
  startedAt: string;
  steps: Step[];
}

// ---------------------------------------------------------------- paths

function segments(path: string): string[] {
  return path.split("/");
}

// Git's own folder, in any spelling a file system may accept for it: any case, and with trailing dots or spaces,
// which Windows drops. DOGGO Stack never writes there: a file in it, such as a hook, would run code.
const isGitDir = (segment: string) => segment.replace(/[. ]+$/, "").toLowerCase() === ".git";

// Why a path is not a plain path inside the project, or null when it is. Looks at the text only.
export function pathProblem(path: unknown): string | null {
  if (typeof path !== "string" || path === "") return "it is not a path";
  const parts = segments(path);
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0") || /^[A-Za-z]:/.test(path))
    return "it is not a plain path inside the project";
  if (parts.some((p) => p === "" || p === "." || p === "..")) return "it is not a plain path inside the project";
  if (parts.some(isGitDir)) return "it is inside git's own folder";
  return null;
}

// Resolves a project relative path, and refuses anything that could reach outside the project.
function resolve(root: string, path: string): string {
  const problem = pathProblem(path);
  if (problem) throw new UnsafePathError(path, problem);
  // The git folder is also recognised by what it is, not only by its name, so no other spelling reaches it.
  // Exact numbers: a 64 bit file id loses its low bits as a plain number, and two folders could then look the same.
  const git = lstatSync(join(root, ".git"), { throwIfNoEntry: false, bigint: true });
  const gitId = git?.isDirectory() && git.ino !== 0n ? `${git.dev}:${git.ino}` : null;
  // A link anywhere on the way would let a write land somewhere else.
  let current = root;
  const parts = segments(path);
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const stat = lstatSync(current, { throwIfNoEntry: false, bigint: true });
    if (stat?.isSymbolicLink()) throw new UnsafePathError(path, "it goes through a symbolic link");
    if (stat && gitId === `${stat.dev}:${stat.ino}`) throw new UnsafePathError(path, "it is inside git's own folder");
    // A file where a folder is needed. Looking further would fail, and nothing may be written under it.
    if (stat && !stat.isDirectory() && index < parts.length - 1)
      throw new UnsafePathError(path, "a file is in the way of one of its folders");
  }
  return current;
}

// The names in a folder, or null when there is no folder there. Another command may remove an empty state folder
// at any moment, so a folder that disappears while it is being looked at counts as no folder.
function listDir(abs: string): string[] | null {
  const stat = lstatSync(abs, { throwIfNoEntry: false });
  if (stat?.isDirectory() !== true) return null;
  try {
    return readdirSync(abs);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function isEmptyDir(abs: string): boolean {
  return listDir(abs)?.length === 0;
}

function removeDirIfEmpty(abs: string): void {
  if (!isEmptyDir(abs)) return;
  try {
    rmdirSync(abs);
  } catch (error) {
    // Something was put in it, or it was removed, since it was looked at. Either way it is not ours to remove.
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOTEMPTY" && code !== "EEXIST" && code !== "ENOENT") throw error;
  }
}

// ---------------------------------------------------------------- file states

function readState(root: string, path: string): FileState | null {
  const abs = resolve(root, path);
  const stat = lstatSync(abs, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new UnsafePathError(path, "it is not a regular file");
  return { data: readFileSync(abs).toString("base64"), mode: stat.mode & 0o777 };
}

// What is at a project path now, for planning. Null when nothing is there. Never writes.
// Throws UnsafePathError for a path DOGGO Stack will not touch: a link, a folder, or anything reached through a link.
export function readProjectFile(root: string, path: string): { content: Buffer; mode: number } | null {
  const state = readState(root, path);
  return state ? { content: Buffer.from(state.data, "base64"), mode: state.mode } : null;
}

// Two states are the same only when both the content and the permission bits are.
const sameState = (a: FileState | null, b: FileState | null) =>
  a === null || b === null ? a === b : a.data === b.data && a.mode === b.mode;

const tmpName = (abs: string, id: string) => `${abs}.doggo-stack-${id}.tmp`;

// Writes a file so that its path only ever shows the old content or the new content.
function writeAtomic(abs: string, state: FileState, id: string): void {
  const tmp = tmpName(abs, id);
  writeFileSync(tmp, Buffer.from(state.data, "base64"), { flush: true });
  chmodSync(tmp, state.mode);
  renameSync(tmp, abs);
}

function removeTmp(abs: string, id: string): void {
  const tmp = tmpName(abs, id);
  if (existsSync(tmp)) unlinkSync(tmp);
}

// ---------------------------------------------------------------- the lock

// The lock file of each project this process holds.
const held = new Map<string, string>();

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM means the process exists and belongs to someone else.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function readLock(abs: string): LockHolder | null {
  try {
    const holder = JSON.parse(readFileSync(abs, "utf8")) as LockHolder;
    return Number.isInteger(holder.pid) ? holder : null;
  } catch {
    return null;
  }
}

// Whether the lock file at `abs` may belong to a command that is still running. When in doubt, it may.
function lockIsLive(abs: string, holder: LockHolder | null): boolean {
  if (!holder) {
    // Unreadable: a process that is writing it this very moment, or the remains of one that died doing so.
    const stat = statSync(abs, { throwIfNoEntry: false });
    return stat !== undefined && Date.now() - stat.mtimeMs < 2000;
  }
  // A process on another machine or in another container cannot be checked from here.
  if (holder.host !== hostname()) return true;
  return isAlive(holder.pid);
}

// The lock files in the state folder, other than `except`.
function lockFiles(root: string, except = ""): string[] {
  return (listDir(join(root, LOCAL_DIR)) ?? []).filter((name) => name.startsWith(LOCK_PREFIX) && name !== except);
}

// How long a command waits for another one to finish before it reports the lock.
const LOCK_WAIT_MS = 500;

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// One attempt at the lock. Returns null when it is taken, or the live lock that stands in the way.
// Two rules make it safe without any atomic "break a stale lock":
//   - A command puts its own uniquely named lock file in place first, and only then looks at the others.
//     Of two commands that overlap, the one that looks second always sees the first, and steps back.
//   - A lock file is removed only when its process is known to have ended. Its name belongs to that process alone,
//     so removing it can never remove the lock of a command that is running.
function tryAcquire(root: string, command: string): { holder: LockHolder | null; path: string } | null {
  const dir = join(root, LOCAL_DIR);
  const name = `${LOCK_PREFIX}${process.pid}-${randomBytes(4).toString("hex")}`;
  const mine = join(dir, name);
  const holder: LockHolder = { pid: process.pid, host: hostname(), command, startedAt: new Date().toISOString() };
  for (let attempt = 0; ; attempt += 1) {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(mine, JSON.stringify(holder), { flag: "wx" });
      break;
    } catch (error) {
      // A command that is finishing removes the state folders once they are empty, and may do so at any moment,
      // even between making the outer folder and the inner one. Make them again. A folder being removed at that
      // moment gives ENOENT, EINVAL on macOS, or EPERM on Windows.
      const code = (error as NodeJS.ErrnoException).code;
      if (!(code === "ENOENT" || code === "EINVAL" || code === "EPERM") || attempt >= 9) throw error;
    }
  }
  for (const other of lockFiles(root, name)) {
    const abs = join(dir, other);
    const theirs = readLock(abs);
    if (lockIsLive(abs, theirs)) {
      unlinkSync(mine);
      return { holder: theirs, path: `${LOCAL_DIR}/${other}` };
    }
    try {
      unlinkSync(abs);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  held.set(root, mine);
  return null;
}

// Takes the project lock, or throws LockHeldError.
function acquire(root: string, command: string): void {
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    const blocker = tryAcquire(root, command);
    if (!blocker) return;
    // Commands that start at the same moment can each see the other and all step back. A short random wait lets
    // one of them through, and lets a command that is just finishing finish. One still running after that is reported.
    if (Date.now() >= giveUpAt) throw new LockHeldError(blocker.holder, blocker.path);
    sleep(2 + Math.floor(Math.random() * 23));
  }
}

function release(root: string): void {
  const mine = held.get(root);
  held.delete(root);
  if (!mine) return;
  try {
    unlinkSync(mine);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

// A journal that was being written when a run stopped, so none of its steps were applied. Only the holder of the
// lock may remove it: without the lock, the same name may be a running command's journal on its way into place.
function removeJournalTmp(root: string): void {
  const journalTmp = join(root, `${JOURNAL}.tmp`);
  if (existsSync(journalTmp)) unlinkSync(journalTmp);
}

// The state folders, when nothing is left in them. Safe without the lock: a command that is starting makes them again.
// Only tidying: a folder that cannot be removed now stays, and the next command removes it.
function removeEmptyStateDirs(root: string): void {
  try {
    removeDirIfEmpty(join(root, LOCAL_DIR));
    removeDirIfEmpty(join(root, STATE_DIR));
  } catch {}
}

// Runs one command against a project: takes the lock, recovers any interrupted run, then calls `fn`.
// `fn` receives a report when something was recovered, so the command can tell the user.
export function withProject<T>(root: string, command: string, fn: (recovered: Recovery | null) => T): T {
  resolve(root, LOCAL_DIR); // refuses a state folder that is a symbolic link
  try {
    acquire(root, command);
  } catch (error) {
    // A folder made only for this attempt must not be left behind. Another command's lock keeps it in use.
    removeEmptyStateDirs(root);
    throw error;
  }
  try {
    return fn(recover(root));
  } finally {
    removeJournalTmp(root);
    release(root);
    removeEmptyStateDirs(root);
  }
}

// ---------------------------------------------------------------- the journal

// The journal is checked in full before any step of it is undone: it is a file on disk, and a file can be changed,
// damaged or planted. Anything DOGGO Stack itself would never have written stops recovery before it starts.
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isBase64 = (value: unknown) =>
  typeof value === "string" && value.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(value);
const isFileState = (value: unknown) =>
  isObject(value) &&
  isBase64(value.data) &&
  Number.isInteger(value.mode) &&
  (value.mode as number) >= 0 &&
  (value.mode as number) <= 0o777;

function stepProblem(step: unknown): string | null {
  if (!isObject(step)) return "a step that is not an object";
  const problem = pathProblem(step.path);
  if (problem) return `the path ${JSON.stringify(step.path)}: ${problem}`;
  if (step.kind === "mkdir" || step.kind === "rmdir") return null;
  if (step.kind === "write")
    return (step.before === null || isFileState(step.before)) && isFileState(step.after)
      ? null
      : "a write step without valid content";
  if (step.kind === "remove") return isFileState(step.before) ? null : "a remove step without valid content";
  return `a step of unknown kind ${JSON.stringify(step.kind)}`;
}

function readJournal(root: string): Journal | null {
  const abs = join(root, JOURNAL);
  if (!existsSync(abs)) return null;
  const refuse = (why: string, cause = "DOGGO Stack writes it in one piece, so something else changed or placed it") =>
    new JournalError(
      `The recovery journal at ${JOURNAL} cannot be used: ${why}. ${cause}. Nothing was touched. ` +
        "If no doggo-stack command was interrupted here, delete the file.",
    );
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(abs, "utf8"));
  } catch {
    throw refuse("it is not valid JSON");
  }
  if (!isObject(raw) || raw.schema !== 1 || !Array.isArray(raw.steps)) throw refuse("it has an unknown shape");
  // The id becomes part of temporary file names, so it must be exactly what DOGGO Stack writes.
  if (typeof raw.id !== "string" || !/^[0-9a-f]{8}$/.test(raw.id)) throw refuse("its id is not one DOGGO Stack writes");
  if (typeof raw.command !== "string" || typeof raw.startedAt !== "string") throw refuse("it has an unknown shape");
  for (const step of raw.steps) {
    const problem = stepProblem(step);
    if (problem) throw refuse(`it holds ${problem}`);
  }
  // The same checks a write makes, links on the way included, for every step before the first is undone.
  // So recovery either can undo every step or touches nothing.
  const changed = "The project changed after the interrupted run";
  for (const step of raw.steps as Step[]) {
    let abs: string;
    try {
      abs = resolve(root, step.path);
    } catch (error) {
      if (error instanceof UnsafePathError)
        throw refuse(`the path ${JSON.stringify(step.path)}: ${error.why}`, changed);
      throw error;
    }
    const stat = lstatSync(abs, { throwIfNoEntry: false });
    if ((step.kind === "write" || step.kind === "remove") && stat && !stat.isFile())
      throw refuse(`${JSON.stringify(step.path)} is no longer a file`, changed);
  }
  return raw as unknown as Journal;
}

function writeJournal(root: string, journal: Journal): void {
  const abs = join(root, JOURNAL);
  writeFileSync(`${abs}.tmp`, JSON.stringify(journal), { flush: true });
  renameSync(`${abs}.tmp`, abs);
}

// Turns the wanted changes into ordered steps, and records what is on disk now so each step can be undone.
function plan(root: string, tx: Transaction): Step[] {
  const steps: Step[] = [];
  const writes: Step[] = [];
  const missingDirs = new Set<string>();

  for (const change of tx.writes ?? []) {
    const before = readState(root, change.path);
    if (change.expect !== undefined) {
      const seen = change.expect === null ? null : Buffer.from(change.expect).toString("base64");
      if ((before?.data ?? null) !== seen) throw new ChangedOnDiskError(change.path, change.expect === null);
    }
    const data = Buffer.from(change.content).toString("base64");
    const after: FileState = { data, mode: change.mode ?? before?.mode ?? 0o644 };
    if (before && before.data === after.data && before.mode === after.mode) continue; // already as wanted
    writes.push({ kind: "write", path: change.path, before, after });
    const parts = segments(change.path);
    for (let depth = 1; depth < parts.length; depth += 1) {
      const dir = parts.slice(0, depth).join("/");
      if (!existsSync(join(root, dir))) missingDirs.add(dir);
    }
  }

  // Parents before children.
  for (const dir of [...missingDirs].sort((a, b) => segments(a).length - segments(b).length || a.localeCompare(b))) {
    steps.push({ kind: "mkdir", path: dir });
  }
  steps.push(...writes);

  for (const path of tx.removes ?? []) {
    const before = readState(root, path);
    if (before) steps.push({ kind: "remove", path, before });
  }

  // Children before parents.
  const prune = [...new Set(tx.pruneDirs ?? [])].sort(
    (a, b) => segments(b).length - segments(a).length || a.localeCompare(b),
  );
  for (const dir of prune) {
    // Only a folder that exists now can be removed, and only such a folder is put back on undo.
    if (existsSync(resolve(root, dir))) steps.push({ kind: "rmdir", path: dir });
  }

  // With no file to write or remove, and no folder that is already empty, there is nothing to do.
  const changesFiles = steps.some((s) => s.kind === "write" || s.kind === "remove");
  const prunesNow = steps.some((s) => s.kind === "rmdir" && isEmptyDir(join(root, s.path)));
  return changesFiles || prunesNow ? steps : [];
}

function applyStep(root: string, step: Step, id: string): void {
  const abs = join(root, step.path);
  if (step.kind === "mkdir") mkdirSync(abs);
  else if (step.kind === "write") writeAtomic(abs, step.after, id);
  else if (step.kind === "remove") unlinkSync(abs);
  else removeDirIfEmpty(abs);
}

// Undoes one step. Safe to repeat, and safe whether or not the step was ever applied.
// A file is restored only if it still holds what the interrupted run wrote: a later edit by the user is never overwritten.
function undoStep(root: string, step: Step, id: string, conflicts: string[]): void {
  const abs = resolve(root, step.path);
  if (step.kind === "mkdir") {
    removeDirIfEmpty(abs);
    return;
  }
  if (step.kind === "rmdir") {
    if (!existsSync(abs)) mkdirSync(abs, { recursive: true });
    return;
  }
  removeTmp(abs, id);
  const current = readState(root, step.path);
  if (step.kind === "write") {
    if (sameState(current, step.before)) return; // never applied, or already undone
    // Changed since in content or in permissions: it is left as it is.
    if (!sameState(current, step.after)) {
      conflicts.push(step.path);
      return;
    }
    if (step.before) writeAtomic(abs, step.before, id);
    else unlinkSync(abs);
    return;
  }
  // A removed file comes back, unless something else is there now.
  if (current === null) {
    mkdirSync(dirname(abs), { recursive: true });
    writeAtomic(abs, step.before, id);
  } else if (!sameState(current, step.before)) conflicts.push(step.path);
}

// Says whether a run was cut short here and left something behind, without touching anything. Null when not.
// What is left is either a journal, which means changes to undo, or only the lock or the state folder
// of a process that is gone, which means tidying and nothing more. `withProject` puts both right.
export function pendingRecovery(root: string): { command: string; startedAt: string } | null {
  const unknown = { command: "unknown", startedAt: "unknown" };
  const locks = lockFiles(root).map((name) => {
    const abs = join(root, LOCAL_DIR, name);
    const holder = readLock(abs);
    return { holder, live: lockIsLive(abs, holder) };
  });
  // A lock of a live process is a command at work, journal and all, not something left behind.
  if (locks.some((lock) => lock.live)) return null;
  if (existsSync(join(root, JOURNAL))) {
    try {
      const journal = JSON.parse(readFileSync(join(root, JOURNAL), "utf8")) as Partial<Journal>;
      return { command: String(journal.command ?? "unknown"), startedAt: String(journal.startedAt ?? "unknown") };
    } catch {
      return unknown;
    }
  }
  const left = locks[0];
  if (left) return left.holder ? { command: left.holder.command, startedAt: left.holder.startedAt } : unknown;
  // Both state folders are removed at the end of every command once they are empty. Empty and still here, they were left.
  if (listDir(join(root, LOCAL_DIR))?.every((name) => name === "journal.json.tmp")) return unknown;
  if (isEmptyDir(join(root, STATE_DIR))) return unknown;
  return null;
}

// Rolls back an interrupted run, if there is one. The caller must hold the lock.
export function recover(root: string): Recovery | null {
  const journal = readJournal(root);
  if (!journal) return null;
  const conflicts: string[] = [];
  for (const step of [...journal.steps].reverse()) undoStep(root, step, journal.id, conflicts);
  unlinkSync(join(root, JOURNAL));
  return { command: journal.command, startedAt: journal.startedAt, conflicts };
}

// Applies a set of changes as one unit. The caller must be inside `withProject`.
// Returns the paths that were changed. An empty list means the files were already as wanted.
export function applyTransaction(root: string, command: string, tx: Transaction): string[] {
  if (!held.has(root)) throw new Error("applyTransaction must be called inside withProject");
  const steps = plan(root, tx);
  if (steps.length === 0) return [];
  const journal: Journal = {
    schema: 1,
    id: randomBytes(4).toString("hex"),
    command,
    startedAt: new Date().toISOString(),
    steps,
  };
  writeJournal(root, journal);
  for (const step of steps) applyStep(root, step, journal.id);
  // The commit point. Before this line a crash rolls everything back. After it the change is final.
  unlinkSync(join(root, JOURNAL));
  return steps.filter((s) => s.kind === "write" || s.kind === "remove").map((s) => s.path);
}
