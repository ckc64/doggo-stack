// The manifest: the exact record of what DOGGO Stack put in a project (TD-05, TD-39).
// Update and uninstall work from it, so DOGGO Stack can change and remove its own files and never the user's.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cli } from "./command.ts";
import { applyTransaction, pathProblem, type Transaction } from "./fsx.ts";
import { hashContent } from "./hash.ts";
import type { MergeOp } from "./merge.ts";
import { CarryError, carried, schemaOf } from "./schema.ts";
import { version } from "./version.ts";

export const MANIFEST_PATH = ".doggo-stack/manifest.json";

// Raised whenever the shape of the manifest changes in a way an older runtime cannot read. Whatever the shape,
// `runtime` is the version that wrote it, and each entry has its `path` and `hash`: the handover reads those in a
// manifest of any schema (S-048).
export const MANIFEST_SCHEMA = schemaOf("manifest");

// managed: DOGGO Stack owns the file and may replace or remove it while it is unmodified.
// seeded:  created once from a template, then the project's. Never touched again.
export type FileClass = "managed" | "seeded";

export interface FileEntry {
  path: string;
  class: FileClass;
  // Which adapter asked for the file, so a second adapter can be removed without touching the first (TD-40).
  adapter: string;
  hash: string;
}

// One piece of text DOGGO Stack added to a file that belongs to the user.
export interface MergedPart {
  id: string;
  // How the part is found again in the file as it is now, with or without the text below.
  op: MergeOp;
  // The exact text added and the text it took the place of, so removal can give back the same bytes.
  // Both are empty when the manifest was rebuilt and the text is no longer known.
  text: string;
  replaced: string;
  // How many missing parents were made to hold the part. They go with it on removal, once empty.
  // Null when the manifest was rebuilt and this is no longer known.
  depth: number | null;
  hash: string;
}

export type MergedPartInput = Omit<MergedPart, "hash">;

// merged: the user's file, to which DOGGO Stack added the recorded parts.
export interface MergedEntry {
  path: string;
  class: "merged";
  adapter: string;
  // True when the file did not exist and DOGGO Stack created it to hold its part.
  created: boolean;
  parts: MergedPart[];
}

export type Entry = FileEntry | MergedEntry;

export interface Manifest {
  schema: number;
  // The DOGGO Stack version that wrote this manifest.
  runtime: string;
  // Folders the install made. Uninstall removes them again when they are empty.
  dirs: string[];
  entries: Entry[];
}

export class ManifestError extends Error {
  readonly why: string;
  constructor(why: string, next = `Run "${cli("doctor --repair")}" to rebuild it.`) {
    super(`The manifest at ${MANIFEST_PATH} cannot be understood (${why}). Nothing was changed. ${next}`);
    this.name = "ManifestError";
    this.why = why;
  }
}

export class SchemaTooNewError extends Error {
  readonly writtenBy: string;
  constructor(found: number, writtenBy: string) {
    super(
      `This project was set up by a newer DOGGO Stack (version ${writtenBy}, manifest schema ${found}). ` +
        `This one is version ${version()} and reads schema ${MANIFEST_SCHEMA} at most. Nothing was changed. Use the newer version here.`,
    );
    this.name = "SchemaTooNewError";
    this.writtenBy = writtenBy;
  }
}

export function fileEntry(
  path: string,
  fileClass: FileClass,
  adapter: string,
  content: string | Uint8Array,
): FileEntry {
  return { path, class: fileClass, adapter, hash: hashContent(content) };
}

export function mergedEntry(path: string, adapter: string, created: boolean, parts: MergedPartInput[]): MergedEntry {
  return {
    path,
    class: "merged",
    adapter,
    created,
    parts: parts.map((part) => ({ ...part, hash: hashContent(part.text) })),
  };
}

const byPath = (a: Entry, b: Entry) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function newManifest(entries: Entry[], dirs: string[] = []): Manifest {
  return {
    schema: MANIFEST_SCHEMA,
    runtime: version(),
    dirs: [...new Set(dirs)].sort(),
    entries: [...entries].sort(byPath),
  };
}

// Entries are stored in path order, so the committed file changes only where the install changed.
export function serializeManifest(manifest: Manifest): string {
  const ordered = { ...manifest, dirs: [...manifest.dirs].sort(), entries: [...manifest.entries].sort(byPath) };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function checkEntry(entry: unknown, index: number): Entry {
  const where = `entry ${index + 1}`;
  if (!isObject(entry) || !isString(entry.path) || !isString(entry.adapter))
    throw new ManifestError(`${where} is incomplete`);
  // The manifest is committed with the project, so it may come from anyone. A path it names is acted on only when
  // it is a plain path inside the project, outside git's own folder (TD-45).
  const problem = pathProblem(entry.path);
  if (problem) throw new ManifestError(`${where} names ${JSON.stringify(entry.path)}, and ${problem}`);
  if (entry.class === "managed" || entry.class === "seeded") {
    if (!isString(entry.hash)) throw new ManifestError(`${where} has no hash`);
    return entry as unknown as FileEntry;
  }
  if (entry.class === "merged") {
    const partOk = (part: unknown) =>
      isObject(part) &&
      isString(part.id) &&
      isString(part.text) &&
      isString(part.replaced) &&
      isString(part.hash) &&
      (part.depth === null || Number.isInteger(part.depth)) &&
      isObject(part.op) &&
      (part.op.format === "json-array-entry" || part.op.format === "block");
    const partsOk = Array.isArray(entry.parts) && entry.parts.every(partOk);
    if (typeof entry.created !== "boolean" || !partsOk) throw new ManifestError(`${where} has no valid merged parts`);
    return entry as unknown as MergedEntry;
  }
  throw new ManifestError(`${where} has an unknown ownership class`);
}

// Reads the manifest, one of an older schema as this version would have written it. Returns null when there is none.
// Throws before reading any further when a newer DOGGO Stack wrote it: an old runtime must not guess.
export function readManifest(root: string): Manifest | null {
  const abs = join(root, MANIFEST_PATH);
  if (!existsSync(abs)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(abs, "utf8"));
  } catch {
    throw new ManifestError("it is not valid JSON");
  }
  if (!isObject(raw) || !Number.isInteger(raw.schema) || (raw.schema as number) < 1)
    throw new ManifestError("it has no schema version");
  const schema = raw.schema as number;
  if (schema > MANIFEST_SCHEMA) throw new SchemaTooNewError(schema, isString(raw.runtime) ? raw.runtime : "unknown");
  if (schema === MANIFEST_SCHEMA) return checkManifest(raw);
  try {
    return checkManifest(carried("manifest", raw));
  } catch (error) {
    if (!(error instanceof CarryError || error instanceof ManifestError)) throw error;
    // The version that wrote it may read it well, and then does not rebuild it while it is there.
    throw new ManifestError(
      error instanceof CarryError ? error.message : error.why,
      `Delete it, then run "${cli("doctor --repair")}", which makes it again from the files that are here.`,
    );
  }
}

function checkManifest(raw: Record<string, unknown>): Manifest {
  if (!isString(raw.runtime) || !Array.isArray(raw.entries))
    throw new ManifestError("it has no runtime version or no entries");
  if (!Array.isArray(raw.dirs) || !raw.dirs.every(isString)) throw new ManifestError("it has no list of folders");
  for (const dir of raw.dirs) {
    const problem = pathProblem(dir);
    if (problem) throw new ManifestError(`its list of folders names ${JSON.stringify(dir)}, and ${problem}`);
  }
  return { schema: MANIFEST_SCHEMA, runtime: raw.runtime, dirs: raw.dirs, entries: raw.entries.map(checkEntry) };
}

// Applies file changes and the manifest that describes them as one unit. Call inside `withProject`.
//
// Order matters for what a crash can leave on disk before recovery runs:
//   - a manifest is written after every file it lists, so it never claims a file that is not there yet;
//   - passing null removes the manifest before any file it lists, for the same reason.
export function commit(root: string, command: string, tx: Transaction, manifest: Manifest | null): string[] {
  const writes = [...(tx.writes ?? [])];
  const removes = [...(tx.removes ?? [])];
  if (manifest) writes.push({ path: MANIFEST_PATH, content: serializeManifest(manifest) });
  else removes.unshift(MANIFEST_PATH);
  return applyTransaction(root, command, { writes, removes, pruneDirs: tx.pruneDirs ?? [] });
}
