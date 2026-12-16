// Whether what the manifest records is still in place (S-009). Only reads.
import { execFileSync } from "node:child_process";
import { CONFIG_PATH, RUNTIME_PATH } from "./bundle.ts";
import { cli, npx } from "./command.ts";
import { gitRead, installState } from "./detect.ts";
import { readProjectFile, UnsafePathError } from "./fsx.ts";
import { shellWord } from "./gates.ts";
import { hashContent } from "./hash.ts";
import {
  type Entry,
  type FileEntry,
  MANIFEST_PATH,
  type Manifest,
  type MergedEntry,
  readManifest,
} from "./manifest.ts";
import { entryName, merge } from "./merge.ts";

// One thing that is wrong, and the one thing to do about it.
export interface Finding {
  text: string;
  next: string;
}

function readText(root: string, path: string): { text: string | null; why: string | null } {
  try {
    const file = readProjectFile(root, path);
    if (!file) return { text: null, why: null };
    const text = file.content.toString("utf8");
    return Buffer.from(text, "utf8").equals(file.content) ? { text, why: null } : { text: null, why: "it is not text" };
  } catch (error) {
    if (error instanceof UnsafePathError) return { text: null, why: error.why };
    throw error;
  }
}

function checkMerged(root: string, entry: MergedEntry, init: string): Finding[] {
  const { text, why } = readText(root, entry.path);
  if (why)
    return [
      {
        text: `${entry.path} cannot be checked: ${why}`,
        next: "Fix or replace the file. DOGGO Stack leaves it alone until then.",
      },
    ];
  if (text === null) return [{ text: `missing: ${entry.path}, which holds DOGGO Stack's entry`, next: putBack(init) }];
  const findings: Finding[] = [];
  for (const part of entry.parts) {
    const result = merge(text, part.op);
    if (result.status === "added")
      findings.push({
        text: `DOGGO Stack's entry is missing from ${entry.path}: ${entryName(part.op)}`,
        next: `Run "${init}" to add it again.`,
      });
    else if (result.status === "modified")
      findings.push({
        text: `DOGGO Stack's entry in ${entry.path} was changed: ${entryName(part.op)}`,
        next: `It is left as it is, by uninstall too. To get DOGGO Stack's entry back, delete the changed one and run "${init}".`,
      });
    else if (result.status === "blocked")
      findings.push({
        text: `${entry.path} cannot be read: ${result.why}`,
        next: "Fix the file. DOGGO Stack leaves it alone until then.",
      });
  }
  return findings;
}

// The file as the last commit holds it. Null when it holds none, or git cannot say.
function committed(root: string, path: string): Buffer | null {
  try {
    return execFileSync("git", ["show", `HEAD:${path}`], {
      cwd: root,
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

// Whether a managed file is there and differs from the copy on record, or null when it cannot be read safely.
function differs(root: string, entry: FileEntry): boolean | null {
  try {
    const content = readProjectFile(root, entry.path)?.content;
    return content !== undefined && hashContent(content) !== entry.hash;
  } catch (error) {
    if (error instanceof UnsafePathError) return null;
    throw error;
  }
}

const managedFiles = (manifest: Manifest): FileEntry[] =>
  manifest.entries.filter((entry): entry is FileEntry => entry.class === "managed");

// The managed files a formatter or a linter's fixes changed, as far as that can be told, or none (S-046 AC-4). Such a
// run rewrites the runtime, which nobody edits by hand, and most of the other files with it. It leaves a file that is
// already as it would write it, so that every one differs is not asked.
function reformatted(root: string, manifest: Manifest): FileEntry[] {
  const managed = managedFiles(manifest);
  const changed = managed.filter((entry) => differs(root, entry) === true);
  const likely = changed.length > 1 && changed.length * 2 > managed.length;
  return likely && changed.some((entry) => entry.path === RUNTIME_PATH) ? changed : [];
}

// A command that puts the install back, as it is given. A runtime that is there and is not the one on record, or cannot
// be told to be, has no say in what the install should hold, so the package does it, at the version on record. Every
// other command names the runtime as ever: it is the project's, and the one the agent may run.
export function restoreCommand(root: string, args: string): string {
  const { state } = installState(root);
  const manifest = state === "current" || state === "older" ? readManifest(root) : null;
  const runtime = manifest && managedFiles(manifest).find((entry) => entry.path === RUNTIME_PATH);
  return manifest && runtime && differs(root, runtime) !== false ? npx(args, manifest.runtime) : cli(args);
}

// A path as it goes into a command a person copies. The manifest may come from anyone, so one with anything in it that
// a shell would read is quoted.
function word(path: string): string {
  if (/^[\w./@][\w./@-]*$/.test(path)) return path;
  try {
    return shellWord(path);
  } catch {
    // Windows has no safe way to write some names. The finding still has to name the file.
    return `"${path}"`;
  }
}

const putBack = (init: string) => `Run "${init}" to put it back.`;

// What puts a deleted runtime back. It cannot do so itself, so another copy has to: the version on record, since init
// refuses to bring an older install up to date.
const reinstall = (runtime: string) => npx("init", runtime);

// The files that git ignores, which no commit would hold. A file that git tracks is none, whatever .gitignore says.
function ignoredByGit(root: string, paths: string[]): string[] {
  try {
    const out = gitRead(root, ["check-ignore", "--", ...paths]);
    return paths.filter((path) => (out ?? "").split(/\r?\n/).includes(path));
  } catch {
    return [];
  }
}

// Nobody can tell from here an edit a person made from what the formatter did around it. So the advice never asks them
// to look for one first: the files are kept as they are, in a commit or a copy, and afterwards show what each held.
function reformattedFinding(root: string, runtime: string, changed: FileEntry[]): Finding {
  const list = (paths: string[]) => paths.map(word).join(" ");
  const paths = changed.map((entry) => entry.path);
  const inHead = changed.every((entry) => {
    const content = committed(root, entry.path);
    return content !== null && hashContent(content) === entry.hash;
  });
  const head = inHead ? gitRead(root, ["rev-parse", "--short", "HEAD"]) : null;
  const ignored = ignoredByGit(root, paths);
  const copy =
    ignored.length > 0
      ? `Copy the files that git ignores out of the project, since no commit holds them: ${list(ignored)}. `
      : "";
  const back = head
    ? `take DOGGO Stack's copies back with "git checkout ${head} -- ${list(paths)}"`
    : `delete them and run "${reinstall(runtime)}", which puts DOGGO Stack's copies back: ${list(paths)}`;
  return {
    text: `${changed.length} of DOGGO Stack's own files differ from its copies, the runtime that hooks run among them. A formatter is the likely cause`,
    next:
      `Leave DOGGO Stack's files out of the formatter, so that it does not happen again. ${copy}` +
      `Commit the ${copy ? "others" : "files"} as they are, so that no edit of your own is lost. Then ${back}. ` +
      `After that, "git diff HEAD -- <file>"${copy ? ", or your copy," : ""} shows what a file held`,
  };
}

// The files of an install that git ignores, so that a commit leaves them out and a clone of the project lacks them: in a
// project that ignores every folder named bin, the runtime that the hooks run (S-065). Each comes with the line that
// keeps it, for the folder git ignores, since a file in an ignored folder cannot be kept on its own.
export function ignoredInstall(root: string, manifest: Manifest): Finding[] {
  const ignored = ignoredByGit(root, [MANIFEST_PATH, ...manifest.entries.map((entry) => entry.path)]);
  if (ignored.length === 0) return [];
  const lines = [...new Set(ignored.map((path) => keepLine(root, path)))];
  return [
    {
      text: `git ignores ${ignored.join(", ")}, so a commit leaves ${ignored.length === 1 ? "it" : "them"} out, and DOGGO Stack does not work in a clone of the project`,
      next: `Add ${lines.length === 1 ? "this line" : "these lines"} at the end of .gitignore, then commit the files: ${lines.join(" ")}`,
    },
  ];
}
function keepLine(root: string, path: string): string {
  const parts = path.split("/");
  for (let at = 1; at < parts.length; at += 1) {
    const folder = `${parts.slice(0, at).join("/")}/`;
    if (ignoredByGit(root, [folder]).length > 0) return `!/${folder}`;
  }
  return `!/${path}`;
}

export function checkInstall(root: string, manifest: Manifest): Finding[] {
  const findings: Finding[] = [];
  const init = restoreCommand(root, "init");
  const changed = reformatted(root, manifest);
  if (changed.length > 0) findings.push(reformattedFinding(root, manifest.runtime, changed));
  const said = new Set<Entry>(changed);
  for (const entry of manifest.entries) {
    if (said.has(entry)) continue;
    if (entry.class === "merged") {
      findings.push(...checkMerged(root, entry, init));
      continue;
    }
    let content: Buffer | null;
    try {
      content = readProjectFile(root, entry.path)?.content ?? null;
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      findings.push({
        text: `${entry.path} cannot be checked: ${error.why}`,
        next: "Replace it with a plain file, or remove it.",
      });
      continue;
    }
    // A memory file is the person's once it is made, so that it is gone is their choice, which an update keeps (F-23).
    if (content === null && entry.class === "seeded" && entry.path !== CONFIG_PATH) continue;
    if (content === null) findings.push({ text: `missing: ${entry.path}`, next: putBack(init) });
    else if (entry.class === "seeded" || hashContent(content) === entry.hash) continue;
    else if (entry.path === RUNTIME_PATH)
      findings.push({
        text: `the runtime ${entry.path} does not match its recorded hash, and hooks run this file`,
        next: `See with "git diff -- ${entry.path}" what changed it: a linter's fixes or another tool that rewrites code can. Then delete it and run "${reinstall(manifest.runtime)}" to put the pinned copy back.`,
      });
    else
      findings.push({
        text: `modified: ${entry.path} differs from DOGGO Stack's copy`,
        next: `Nothing, if the change is yours: it is kept, by update and uninstall too. To give it up and have DOGGO Stack's copy back, delete the file and run "${init}".`,
      });
  }
  return findings;
}
