// A later DOGGO Stack whose records have another shape than this one's, for the tests of what an update carries over
// (S-051). Every schema is at 1 today, so the next one and the step to it exist only here: this build with a step put in
// its table, and a project whose files are put in the shape that step starts from.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { copyOf, folder } from "./copies.ts";
import { writeFiles } from "./fixtures.ts";
import { CONFIG, MANIFEST } from "./install.ts";

export const NEXT = "0.9.0";
export const APPROVALS = ".doggo-stack/approvals.json";

// In the older shape the manifest's folders are "folders", the approval is "approved", the config's gates are
// "checks", and its time limit counts hours.
const STEPS = `{
  manifest: [{ carry: ({ folders, ...rest }) => {
    if (!Array.isArray(folders)) throw new Error("it has no list of folders");
    return { ...rest, dirs: folders };
  } }],
  approvals: [{ carry: ({ approved, ...rest }) => {
    if (approved === "broken") throw new Error("its approval is in no shape this step knows");
    return { ...rest, gates: approved };
  } }],
  config: [{
    carry: ({ checks, loop, ...rest }) => {
      if (checks === "broken") throw new Error("its checks are in no shape this step knows");
      return {
        ...rest,
        ...(checks ? { gates: checks } : {}),
        ...(loop ? { loop: { ...loop, ...(loop.maxMinutes ? { maxMinutes: loop.maxMinutes * 60 } : {}) } } : {}),
      };
    },
    changed: [
      { setting: "loop.maxMinutes", says: "it counts minutes now, and counted hours" },
      { setting: "loop.maxGateRuns", says: "it counts each check now, and counted each run" },
    ],
  }],
}`;

function swapped(text: string, from: RegExp, to: string): string {
  assert.equal(text.match(new RegExp(from, "g"))?.length, 1, `the bundle has ${from} once`);
  return text.replace(from, () => to);
}

// That version's runtime. With `steps` false only the local records are of a new schema. With `terminal` it takes its
// input for a person's at a terminal of their own, as atTerminal does for this version's source.
export interface NextOptions {
  steps?: boolean;
  terminal?: boolean;
}

export function nextRuntime({ steps = true, terminal = false }: NextOptions = {}): string {
  let text = copyOf(NEXT);
  if (steps)
    text = swapped(
      text,
      /var MIGRATIONS = \{\s*manifest: \[\],\s*approvals: \[\],\s*config: \[\]\s*\};/,
      `var MIGRATIONS = ${STEPS};`,
    );
  if (terminal) {
    text = swapped(text, /process\.stdin\.isTTY === true && process\.stdout\.isTTY === true/, "true");
    // A person's own terminal, wherever the tests run: not a shell that Claude Code started (S-065).
    text = swapped(text, /inAgentShell\(process\.env, process\.pid, adapters\)/, "false");
  }
  text = swapped(text, /var RECORD_SCHEMA = 1;/, "var RECORD_SCHEMA = 2;");
  return swapped(text, /var CACHE_SCHEMA = 1;/, "var CACHE_SCHEMA = 2;");
}

// It as npx would have fetched it.
export function nextVersion(t: TestContext, options: NextOptions = {}): string {
  const path = join(folder(t), "doggo-stack.mjs");
  writeFileSync(path, nextRuntime(options));
  return path;
}

const json = (root: string, path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));
const put = (root: string, path: string, data: object) =>
  writeFiles(root, { [path]: `${JSON.stringify(data, null, 2)}\n` });

// Puts the committed files of an installed project in the older shape.
export function olderShapes(root: string, which: ("manifest" | "approvals" | "config")[] = ALL): void {
  if (which.includes("manifest")) {
    const { dirs, ...rest } = json(root, MANIFEST);
    put(root, MANIFEST, { ...rest, folders: dirs });
  }
  if (which.includes("approvals") && existsSync(join(root, APPROVALS))) {
    const { gates, ...rest } = json(root, APPROVALS);
    put(root, APPROVALS, { ...rest, approved: gates });
  }
  if (which.includes("config")) {
    const { gates, ...rest } = json(root, CONFIG);
    put(root, CONFIG, { ...rest, checks: gates });
  }
}
const ALL: ("manifest" | "approvals" | "config")[] = ["manifest", "approvals", "config"];
