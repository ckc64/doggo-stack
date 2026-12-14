// Detection: what is this project, and what is already in it. It only reads (S-005).
import { execFileSync } from "node:child_process";
import type { Adapter } from "./adapter.ts";
import { pendingRecovery } from "./fsx.ts";
import { legacyInstall } from "./legacy.ts";
import { ManifestError, readManifest, SchemaTooNewError } from "./manifest.ts";
import { compareVersions, version } from "./version.ts";

export const MIN_NODE_MAJOR = 22;

export type InstallState =
  | { state: "none" }
  | { state: "current" | "older"; version: string }
  // Set up by a newer DOGGO Stack. This one must not touch it.
  | { state: "newer"; version: string; why: string }
  // There is a manifest and it cannot be understood.
  | { state: "unreadable"; why: string };

export interface Detection {
  // The top folder of the git repo, or null when there is none.
  root: string | null;
  git: "ok" | "not-a-repo" | "not-installed";
  node: { version: string; ok: boolean };
  // True when the repo has uncommitted changes.
  dirty: boolean;
  agents: { id: string; name: string; found: boolean; paths: string[] }[];
  install: InstallState;
  // An install made under this tool's earlier name, which init must not install beside (TD-48).
  legacy: boolean;
  // An earlier run that was cut short and not yet put right.
  interrupted: { command: string; startedAt: string } | null;
}

// Runs a git command that only reads. Returns null when git says no, and throws when git is not there at all.
export function gitRead(cwd: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      // Without this, even `git status` may rewrite its index file.
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    }).replace(/\r?\n$/, "");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw error;
    return null;
  }
}

export function installState(root: string): InstallState {
  try {
    const manifest = readManifest(root);
    if (!manifest) return { state: "none" };
    const order = compareVersions(manifest.runtime, version());
    if (order > 0) {
      const why = `This project was set up by DOGGO Stack ${manifest.runtime}, which is newer than this one (${version()}). Nothing was changed. Use the newer version here.`;
      return { state: "newer", version: manifest.runtime, why };
    }
    return { state: order < 0 ? "older" : "current", version: manifest.runtime };
  } catch (error) {
    if (error instanceof SchemaTooNewError) return { state: "newer", version: error.writtenBy, why: error.message };
    if (error instanceof ManifestError) return { state: "unreadable", why: error.message };
    throw error;
  }
}

// The files with changes that are not committed, untracked ones included and those git ignores left out, as git
// names them from the root. Empty when the tree is clean. Null when git cannot say.
export function uncommitted(root: string): string[] | null {
  const out = gitRead(root, ["-c", "core.quotepath=false", "status", "--porcelain", "-z", "--untracked-files=all"]);
  if (out === null) return null;
  const paths: string[] = [];
  const entries = out.split("\0");
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] ?? "";
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    // A rename or a copy is followed by the path it came from, which is not a change of its own.
    if (entry[0] === "R" || entry[0] === "C") index += 1;
  }
  return paths;
}

// The top folder of the repository this folder is in, or null outside one.
const topFolder = (cwd: string) => gitRead(cwd, ["rev-parse", "--show-toplevel"]);

// The same for a caller that has nothing to say when git is not there.
export function repositoryOf(cwd: string): string | null {
  try {
    return topFolder(cwd);
  } catch {
    return null;
  }
}

export function detect(cwd: string, adapters: Adapter[], nodeVersion: string = process.versions.node): Detection {
  let root: string | null = null;
  let gitState: Detection["git"] = "ok";
  let dirty = false;
  try {
    root = topFolder(cwd);
    if (root === null) gitState = "not-a-repo";
    else dirty = (gitRead(root, ["status", "--porcelain"]) ?? "") !== "";
  } catch {
    gitState = "not-installed";
  }
  // Without a repo, the folder itself is looked at, so `doctor` can still say what it sees.
  const base = root ?? cwd;
  return {
    root,
    git: gitState,
    node: { version: nodeVersion, ok: Number(nodeVersion.split(".")[0]) >= MIN_NODE_MAJOR },
    dirty,
    agents: adapters.map((adapter) => ({ id: adapter.id, name: adapter.name, ...adapter.detect(base) })),
    install: installState(base),
    legacy: legacyInstall(base),
    interrupted: pendingRecovery(base),
  };
}
