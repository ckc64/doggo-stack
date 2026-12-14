// A byte for byte record of a folder tree, to prove a round trip leaves nothing behind.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

// Path to a short description: kind, mode and a hash of the content.
export type Snapshot = Map<string, string>;

const mode = (path: string) => (lstatSync(path).mode & 0o777).toString(8);

// Records every file, folder and link under root. The .git folder is left out, because git rewrites it at will.
export function snapshot(root: string, skip: string[] = [".git"]): Snapshot {
  const entries: Snapshot = new Map();
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (skip.includes(path)) continue;
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) entries.set(path, `link ${readlinkSync(full)}`);
      else if (entry.isDirectory()) {
        entries.set(path, `dir ${mode(full)}`);
        walk(full, path);
      } else entries.set(path, `file ${mode(full)} ${createHash("sha256").update(readFileSync(full)).digest("hex")}`);
    }
  };
  walk(root, "");
  return entries;
}

// The first difference between two snapshots, in words, or null when they are the same.
export function firstDifference(before: Snapshot, after: Snapshot): string | null {
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  for (const path of paths) {
    const a = before.get(path);
    const b = after.get(path);
    if (a === b) continue;
    if (a === undefined) return `added: ${path}`;
    if (b === undefined) return `removed: ${path}`;
    const [kindA, modeA] = a.split(" ");
    const [kindB, modeB] = b.split(" ");
    if (kindA !== kindB) return `changed kind: ${path} (${kindA} to ${kindB})`;
    if (kindA !== "link" && modeA !== modeB) return `changed mode: ${path} (${modeA} to ${modeB})`;
    return `changed content: ${path}`;
  }
  return null;
}

// Every difference between two snapshots, by kind.
export function differences(
  before: Snapshot,
  after: Snapshot,
): { added: string[]; removed: string[]; changed: string[] } {
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  return {
    added: paths.filter((path) => !before.has(path)),
    removed: paths.filter((path) => !after.has(path)),
    changed: paths.filter((path) => before.has(path) && after.has(path) && before.get(path) !== after.get(path)),
  };
}
