// The ledger: a project's story files, in one folder, `stories` inside the workspace. It only reads.
import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cli } from "./command.ts";
import { readConfig } from "./config.ts";
import { CHECKPOINTS_DIR, type Checkpoint, checkpointPath, emptyCheckpoint, readCheckpoint } from "./evidence.ts";
import { readProjectFile } from "./fsx.ts";
import { parseStory, type Story, StoryError } from "./story.ts";

// A story the ledger cannot find, or whose local state cannot be read. Says what to do.
export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

export interface StoryFile {
  // The file, relative to the project root.
  path: string;
  // Its text as read, so that a later write can say what it expects to find (TD-47 item 9).
  text: string;
  story: Story;
}

// The story with this id. Its file is the one whose name starts with the id. A file that does not read as a story
// is an error with its line, never skipped, because the story it holds may be the one asked for.
export function findStory(root: string, id: string): StoryFile {
  const folder = storiesFolder(root);
  let names: string[];
  try {
    names = readdirSync(join(root, folder)).filter((name) => name.startsWith(`${id}-`) && name.endsWith(".md"));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
    names = [];
  }
  if (names.length === 0) throw new LedgerError(`there is no story ${id} in ${folder}.`);
  if (names.length > 1) throw new LedgerError(`${id} has more than one file in ${folder}: ${names.sort().join(", ")}.`);
  const path = `${folder}/${names[0]}`;
  const file = readProjectFile(root, path);
  if (!file) throw new LedgerError(`there is no story ${id} in ${folder}.`);
  const text = file.content.toString("utf8");
  const story = parseStory(text, path);
  if (story.id !== id) throw new StoryError(path, null, `its file name says ${id}, and its id says ${story.id}.`);
  return { path, text, story };
}

// The story's checkpoint, or an empty one when it has none. One that cannot be read is an error that says what to do,
// since what it holds, a start or a blocker, is not known. One that an older DOGGO Stack wrote has its blocker and no
// start, since that is out of date (S-051).
export function checkpointOf(root: string, id: string): Checkpoint {
  const read = readCheckpoint(root, id);
  if (read.state === "unreadable")
    throw new LedgerError(
      `the checkpoint of ${id} cannot be read (${read.why}). Delete ${checkpointPath(id)}, which drops its start and any blocker, and start ${id} again.`,
    );
  if (read.state === "older") return { ...emptyCheckpoint(id), blocked: read.blocked };
  return read.state === "ok" ? read.checkpoint : emptyCheckpoint(id);
}

// Why a story whose start an older DOGGO Stack recorded cannot go on from it, and what puts that right.
export const olderStartWhy = (id: string) => `the start of ${id} is out of date: an older DOGGO Stack wrote it`;
export const startAgain = (id: string) => `Start it again with "${cli(`story start ${id}`)}".`;

// True when an older DOGGO Stack recorded a start of the story, which is not taken for one.
export function startIsOlder(root: string, id: string): boolean {
  const read = readCheckpoint(root, id);
  return read.state === "older" && read.started;
}

// The story being worked on: the one whose checkpoint records a start and that is not Done. Null when there is none.
// `restart` has the stories that were being worked on when DOGGO Stack was updated: their start is out of date, so each
// is started again before anything else is (S-051). It is empty while a story is started, which is finished first.
// A checkpoint that cannot be read is an error, because the story it belongs to may be the one being worked on.
export function underWay(root: string): { started: StoryFile | null; restart: StoryFile[] } {
  const folder = lstatSync(join(root, CHECKPOINTS_DIR), { throwIfNoEntry: false });
  if (!folder) return { started: null, restart: [] };
  // A link is never followed, and anything else in the folder's place hides what is started.
  if (!folder.isDirectory())
    throw new LedgerError(`${CHECKPOINTS_DIR} is not a folder, so what is started cannot be read. Remove it.`);
  const names = readdirSync(join(root, CHECKPOINTS_DIR)).filter((name) => /^S-\d{3,}\.json$/.test(name));
  const started: StoryFile[] = [];
  const older: StoryFile[] = [];
  for (const name of names.sort()) {
    const id = name.slice(0, -".json".length);
    const into = checkpointOf(root, id).start !== null ? started : startIsOlder(root, id) ? older : null;
    if (!into) continue;
    const file = findStory(root, id);
    if (file.story.status !== "Done") into.push(file);
  }
  if (started.length > 1)
    throw new LedgerError(
      `more than one story is started: ${started.map((file) => file.story.id).join(", ")}. One story is worked on at a time.`,
    );
  return started[0] ? { started: started[0], restart: [] } : { started: null, restart: older };
}

export const startedStory = (root: string): StoryFile | null => underWay(root).started;

// The story being worked on, for a command that works on it. One whose start is out of date is an error, so that its
// work is not taken for work on no story.
export function storyUnderWay(root: string): StoryFile | null {
  const { started, restart } = underWay(root);
  if (restart[0]) throw new LedgerError(`${olderStartWhy(restart[0].story.id)}. ${startAgain(restart[0].story.id)}`);
  return started;
}

export const storiesFolder = (root: string) => `${readConfig(root).paths.workspace}/stories`;

// A story's file: its id, a dash, any name, and .md, as `story new` writes it. Other files in the folder are not
// stories and are left alone.
const STORY_FILE = /^(S-\d{3,})-.*\.md$/;

export interface Ledger {
  // Every story that reads, by file name.
  stories: StoryFile[];
  // The first file, by name, that does not read as a story, and why. Null when every one reads.
  broken: { path: string; why: string } | null;
}

// Every story in the folder (S-016). A file that does not read is reported, never skipped in silence, since the
// story it holds may be the one being worked on.
export function readLedger(root: string): Ledger {
  const folder = storiesFolder(root);
  let names: string[];
  try {
    names = readdirSync(join(root, folder)).filter((name) => STORY_FILE.test(name));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
    names = [];
  }
  const stories: StoryFile[] = [];
  let broken: Ledger["broken"] = null;
  const seen = new Set<string>();
  for (const name of names.sort()) {
    const path = `${folder}/${name}`;
    const id = (STORY_FILE.exec(name) as RegExpExecArray)[1] as string;
    // Two files with one id are one problem, which findStory reports for the first.
    if (seen.has(id)) continue;
    seen.add(id);
    try {
      stories.push(findStory(root, id));
    } catch (error) {
      if (!(error instanceof StoryError || error instanceof LedgerError)) throw error;
      broken ??= { path, why: error.message };
    }
  }
  return { stories, broken };
}

const DELIMITER = /^---[ \t]*$/;

// The number in a file's `id` line, read loosely, so that a story that does not yet read as one keeps its number.
function frontMatterNumber(text: string): number | null {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (!DELIMITER.test(lines[0] ?? "")) return null;
  for (const line of lines.slice(1)) {
    if (DELIMITER.test(line)) break;
    const match = /^id[ \t]*:[ \t]*["']?S-(\d+)/.exec(line);
    if (match) return Number(match[1]);
  }
  return null;
}

// Every story number in use in the folder, from file names and from the ids inside the files.
// Any name that starts with a number counts, story or not, so a new story's file can never land on it.
export function takenNumbers(root: string, folder: string): number[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(join(root, folder), { withFileTypes: true });
  } catch (error) {
    // No folder yet, or a file in its place, which the write will refuse.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
  const numbers: number[] = [];
  for (const entry of entries) {
    const named = /^S-(\d+)/.exec(entry.name);
    if (named) numbers.push(Number(named[1]));
    // Only plain files are read. A link is never followed.
    if (entry.isFile() && entry.name.endsWith(".md")) {
      const inside = frontMatterNumber(readFileSync(join(root, folder, entry.name), "utf8"));
      if (inside !== null) numbers.push(inside);
    }
  }
  return numbers;
}
