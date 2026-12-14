// The fingerprint: a hash of the content of the working tree (S-012, TD-36 items 1 and 2).
//
// It covers every file git tracks and every file git does not ignore, each by path, kind and content. So the same
// content has the same fingerprint before and after it is committed, and any change to such a file changes it.
// DOGGO Stack's own records are left out: its local state, and the stories and memory folders, which the CLI and the
// agent write while a result is being recorded.
//
// Three rules (TD-36 item 2). Git lists the files. Nothing is written into the repository's .git folder: git is asked
// only to list, with its optional locks and its file system monitor off. The cost follows what changed: a cache of
// each file's size, times and hash lets an unchanged file be known without reading it, as git's own index does.
import { execFileSync } from "node:child_process";
import { createHash, type Hash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readlinkSync, readSync } from "node:fs";
import { join } from "node:path";
import { readConfig } from "./config.ts";
import { type FileChange, readProjectFile, UnsafePathError } from "./fsx.ts";

export const FINGERPRINT_CACHE_PATH = ".doggo-stack/local/fingerprint.json";
const CACHE_SCHEMA = 1;

// A file whose times are this close to the moment it was looked at may still change without its times changing,
// on a file system that keeps times to the second or to two seconds. It is read again next time (TD-47).
const RACY_NS = 3_000_000_000n;

export class FingerprintError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FingerprintError";
  }
}

export interface Fingerprint {
  // A hash of every path with the hash of what is at it, as "sha256:" and 64 hex digits.
  fingerprint: string;
  // Each path in the fingerprint, with the hash of its kind and content. Sorted by path.
  files: Map<string, string>;
  // The paths whose content was read this time. The others were known from the cache.
  hashed: string[];
  // The cache as it stands now, for the caller to write in its own transaction. Never written here.
  cache: FileChange;
}

// The folders that hold DOGGO Stack's own records, which are never part of the fingerprint (TD-36 item 1).
export const ownRecordFolders = (workspace: string) => [
  ".doggo-stack/local/",
  `${workspace}/stories/`,
  `${workspace}/memory/`,
];

// ---------------------------------------------------------------- listing

// Every path git tracks or does not ignore, relative to the root, without DOGGO Stack's own records.
// A path that git reports with a slash at the end is a folder that is a repository of its own.
function listPaths(root: string, skip: string[]): string[] {
  let out: Buffer;
  try {
    out = execFileSync(
      "git",
      ["-c", "core.fsmonitor=false", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      {
        cwd: root,
        // ls-files only reads. This also rules out the optional refresh of the index that other git commands make,
        // which is a write into .git, should a later git make one here.
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 1024 * 1024 * 1024,
      },
    );
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: Buffer };
    if (failure.code === "ENOENT") throw new FingerprintError("DOGGO Stack needs git to read the project's files.");
    const said = failure.stderr?.toString("utf8").trim().split(/\r?\n/)[0] ?? failure.message;
    throw new FingerprintError(`git could not list the project's files: ${said}`);
  }
  const paths = new Set<string>();
  for (const raw of out.toString("latin1").split("\0")) {
    if (raw === "") continue;
    const bytes = Buffer.from(raw, "latin1");
    const path = bytes.toString("utf8");
    // A name that is not UTF-8 cannot be read back by its text. Left out, a change to it would go unseen.
    if (!Buffer.from(path, "utf8").equals(bytes))
      throw new FingerprintError(
        `A file name is not valid UTF-8: ${JSON.stringify(path)}. DOGGO Stack cannot tell when it changes. Rename it.`,
      );
    const name = path.endsWith("/") ? path.slice(0, -1) : path;
    if (!skip.some((folder) => `${name}/`.startsWith(folder))) paths.add(name);
  }
  return [...paths].sort();
}

// ---------------------------------------------------------------- hashing

const READ_CHUNK = 1024 * 1024;
const NON_BLOCKING = constants.O_NONBLOCK ?? 0;

const digest = (hash: Hash) => `sha256:${hash.digest("hex")}`;

// The hash of what is at a path, by kind and content. Only a plain file is opened, and nothing is ever followed.
function hashEntry(abs: string, kind: "file" | "exec" | "link" | "dir" | "other", buffer: Buffer): string {
  const hash = createHash("sha256").update(`${kind}\0`);
  if (kind === "link") hash.update(readlinkSync(abs, { encoding: "buffer" }));
  if (kind !== "file" && kind !== "exec") return digest(hash);
  // Not blocking, in case the file was swapped for a pipe since it was looked at.
  const fd = openSync(abs, constants.O_RDONLY | NON_BLOCKING);
  try {
    if (!fstatSync(fd).isFile()) return digest(createHash("sha256").update("other\0"));
    for (;;) {
      const read = readSync(fd, buffer, 0, buffer.length, null);
      if (read === 0) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    closeSync(fd);
  }
  return digest(hash);
}

const kindOf = (stat: { isFile(): boolean; isSymbolicLink(): boolean; isDirectory(): boolean; mode: bigint }) => {
  if (stat.isSymbolicLink()) return "link";
  if (stat.isFile()) return (stat.mode & 0o111n) !== 0n ? "exec" : "file";
  // A repository inside the project, such as a submodule. What is in it is not seen (TD-47).
  if (stat.isDirectory()) return "dir";
  return "other";
};

// ---------------------------------------------------------------- the cache

interface CacheEntry {
  // Size, modification and change times in nanoseconds, file number and mode. Any change means reading again.
  stat: string;
  hash: string;
}

const HASH = /^sha256:[0-9a-f]{64}$/;

// The cache, or an empty one. A cache that cannot be used costs a full read and nothing else.
function readCache(root: string): Map<string, CacheEntry> {
  const entries = new Map<string, CacheEntry>();
  let data: unknown;
  try {
    const file = readProjectFile(root, FINGERPRINT_CACHE_PATH);
    if (!file) return entries;
    data = JSON.parse(file.content.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof UnsafePathError) return entries;
    throw error;
  }
  const record = data as { schema?: unknown; files?: unknown };
  if (typeof data !== "object" || data === null || record.schema !== CACHE_SCHEMA) return entries;
  if (typeof record.files !== "object" || record.files === null || Array.isArray(record.files)) return entries;
  for (const [path, value] of Object.entries(record.files)) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    const [stat, hash] = value as unknown[];
    if (typeof stat === "string" && typeof hash === "string" && HASH.test(hash)) entries.set(path, { stat, hash });
  }
  return entries;
}

function cacheChange(entries: Map<string, CacheEntry>): FileChange {
  const files: Record<string, [string, string]> = {};
  for (const [path, entry] of entries) files[path] = [entry.stat, entry.hash];
  return { path: FINGERPRINT_CACHE_PATH, content: `${JSON.stringify({ schema: CACHE_SCHEMA, files })}\n` };
}

// ---------------------------------------------------------------- the fingerprint

// Works out the fingerprint of the project's working tree. It only reads, and writes nothing anywhere.
// `now` is the time in milliseconds, which tests may set. With `useCache` false every file is read, as `story done`
// does once, since Done is the claim that matters (TD-47 item 30). The cache it returns is fresh either way.
export function takeFingerprint(root: string, options: { now?: number; useCache?: boolean } = {}): Fingerprint {
  const startNs = BigInt(Math.floor(options.now ?? Date.now())) * 1_000_000n;
  const paths = listPaths(root, ownRecordFolders(readConfig(root).paths.workspace));
  const cache = options.useCache === false ? new Map<string, CacheEntry>() : readCache(root);
  const next = new Map<string, CacheEntry>();
  const files = new Map<string, string>();
  const hashed: string[] = [];
  const buffer = Buffer.allocUnsafe(READ_CHUNK);

  // A path under a folder that is now a link, or no longer a folder, is not in the working tree. Git sees it the
  // same way, and reading through the link could reach outside the project.
  const folderOk = new Map<string, boolean>();
  const reachable = (path: string) => {
    const parts = path.split("/");
    for (let depth = 1; depth < parts.length; depth += 1) {
      const folder = parts.slice(0, depth).join("/");
      let ok = folderOk.get(folder);
      if (ok === undefined) {
        ok = lstatSync(join(root, folder), { throwIfNoEntry: false })?.isDirectory() === true;
        folderOk.set(folder, ok);
      }
      if (!ok) return false;
    }
    return true;
  };

  for (const path of paths) {
    if (!reachable(path)) continue;
    const abs = join(root, path);
    const stat = lstatSync(abs, { bigint: true, throwIfNoEntry: false });
    // A tracked file that was deleted. It leaves the fingerprint, as it would leave the next commit.
    if (!stat) continue;
    const key = `${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}:${stat.mode}`;
    const known = cache.get(path);
    let hash: string;
    if (known && known.stat === key) hash = known.hash;
    else {
      hash = hashEntry(abs, kindOf(stat), buffer);
      hashed.push(path);
    }
    files.set(path, hash);
    // Only times older than the margin are trusted next time.
    const trusted = startNs - RACY_NS;
    if (stat.mtimeNs < trusted && stat.ctimeNs < trusted) next.set(path, { stat: key, hash });
  }

  const whole = createHash("sha256");
  for (const [path, hash] of files) whole.update(path).update("\0").update(hash).update("\0");
  return { fingerprint: digest(whole), files, hashed, cache: cacheChange(next) };
}
