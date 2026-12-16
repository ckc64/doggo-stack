// Story files of a test's choosing, for the tests of `story approve`, `start`, `block` and `unblock` (S-014).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkpointPath } from "../../src/core/evidence.ts";
import { RECORD_END, RECORD_NOTICE, RECORD_START } from "../../src/core/story.ts";
import { writeFiles } from "./fixtures.ts";

export interface StoryOptions {
  id?: string;
  title?: string;
  type?: string;
  status?: string;
  // Each criterion as [id, text, kind].
  criteria?: [string, string, string][];
  // More front matter lines, such as "priority: 2".
  fields?: string[];
  notes?: string;
}

export const CRITERIA: [string, string, string][] = [
  ["AC-1", "A known email and the right password sign in", "test"],
  ["AC-2", "A wrong password is refused, and says so", "test"],
  ["AC-10", "The sign in page looks right on a phone", "manual"],
];

export function storyText(options: StoryOptions = {}): string {
  const criteria = options.criteria ?? CRITERIA;
  return [
    "---",
    `id: ${options.id ?? "S-001"}`,
    `title: ${JSON.stringify(options.title ?? "Sign in with email")}`,
    `type: ${options.type ?? "feature"}`,
    ...(options.fields ?? ["after: []", "priority: 1", "tests: []"]),
    `status: ${options.status ?? "Draft"}`,
    "---",
    "",
    "## Story",
    "As a person I want to sign in with my email so that my work is mine.",
    "",
    "## Acceptance criteria",
    "| ID | Criterion | Verified by |",
    "|---|---|---|",
    ...criteria.map(([id, text, kind]) => `| ${id} | ${text} | ${kind} |`),
    "",
    "## Notes",
    `- ${options.notes ?? "Nothing yet."}`,
    "",
    ...(options.status === "Done" ? [DONE_RECORD, ""] : []),
  ].join("\n");
}

// The record block that `story done` writes with the status, which a story that is Done holds (S-065).
export const DONE_RECORD = [RECORD_START, RECORD_NOTICE, "Done on 2026-12-16. Written by a test.", RECORD_END].join(
  "\n",
);

// A story's text as `story done` leaves it: the status Done, and the record block at the end.
export const markDone = (text: string) =>
  `${text.replace(/^status: .*$/m, "status: Done").replace(/\n*$/, "\n")}\n${DONE_RECORD}\n`;

export const storyPath = (id = "S-001") => `docs/stories/${id}-the-story.md`;

export function writeStory(root: string, options: StoryOptions = {}): string {
  const path = storyPath(options.id);
  writeFiles(root, { [path]: storyText(options) });
  return path;
}

// The checkpoint as it is on disk, or null when there is none.
export function checkpointFile(root: string, id = "S-001"): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(join(root, checkpointPath(id)), "utf8"));
  } catch {
    return null;
  }
}
