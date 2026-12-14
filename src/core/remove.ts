// The uninstall plan: for everything on record, whether it goes, stays, or is put back as it was (TD-39, item 4).
// Only what still matches the record is removed. Planning only reads.
import { APPROVALS_PATH } from "./approvals.ts";
import { LOCAL_DIR, localRecords } from "./evidence.ts";
import { type FileChange, readProjectFile, type Transaction, UnsafePathError } from "./fsx.ts";
import { hashContent } from "./hash.ts";
import type { Manifest, MergedEntry } from "./manifest.ts";
import { unmerge } from "./merge.ts";

export type RemovalAction =
  // The file is DOGGO Stack's and unchanged. It is deleted.
  | "remove"
  // The user's file. DOGGO Stack's entry is taken out and the rest stays.
  | "restore"
  // Left in place, with the reason in the note.
  | "keep"
  // Already not there. Nothing to do.
  | "gone";

export interface RemovalItem {
  action: RemovalAction;
  path: string;
  // state: a record only the CLI writes, such as the approved gates. It is not in the manifest, and goes with it.
  class: "managed" | "seeded" | "merged" | "state";
  note: string;
  // True for a file of the user's that is deleted only because they asked for a purge.
  purged?: true;
}

export interface Removal {
  items: RemovalItem[];
  tx: Transaction;
}

function planMerged(root: string, entry: MergedEntry, writes: FileChange[], removes: string[]): RemovalItem {
  const item = (action: RemovalAction, note: string): RemovalItem => ({
    action,
    path: entry.path,
    class: "merged",
    note,
  });
  let original: string;
  try {
    const file = readProjectFile(root, entry.path);
    if (!file) return item("gone", "already gone");
    original = file.content.toString("utf8");
    if (!Buffer.from(original, "utf8").equals(file.content)) return item("keep", "it is not text; not touched");
  } catch (error) {
    if (error instanceof UnsafePathError) return item("keep", `${error.why}; not touched`);
    throw error;
  }

  // Parts come out in the reverse of the order they went in, so each finds the file as it left it.
  let text: string | null = original;
  let changed = 0;
  let blocked = "";
  for (const part of [...entry.parts].reverse()) {
    if (text === null) break;
    const recorded = { text: part.text, replaced: part.replaced, depth: part.depth };
    const result = unmerge(text, part.op, { created: entry.created, recorded });
    if (result.status === "removed") text = result.text;
    else if (result.status === "modified") changed += 1;
    else if (result.status === "blocked") blocked = result.why;
  }

  if (text === null) {
    removes.push(entry.path);
    return item("remove", "DOGGO Stack made this file, and nothing else is in it");
  }
  if (text !== original) writes.push({ path: entry.path, content: text });
  if (blocked) return item("keep", `${blocked}, so DOGGO Stack's entry cannot be found in it; not touched`);
  if (changed > 0) return item("keep", "DOGGO Stack's entry in it was changed; left in place");
  if (text === original) return item("gone", "DOGGO Stack's entry is already gone from it");
  return item("restore", "DOGGO Stack's entry is taken out; the rest stays as it is");
}

export function planUninstall(root: string, manifest: Manifest, options: { purge: boolean }): Removal {
  const items: RemovalItem[] = [];
  const writes: FileChange[] = [];
  const removes: string[] = [];

  for (const entry of manifest.entries) {
    if (entry.class === "merged") {
      items.push(planMerged(root, entry, writes, removes));
      continue;
    }
    const item = (action: RemovalAction, note: string, purged = false) =>
      items.push({ action, path: entry.path, class: entry.class, note, ...(purged ? { purged: true as const } : {}) });
    let disk: { content: Buffer } | null;
    try {
      disk = readProjectFile(root, entry.path);
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      item("keep", `${error.why}; not touched`);
      continue;
    }
    if (!disk) item("gone", "already gone");
    else if (hashContent(disk.content) === entry.hash) {
      removes.push(entry.path);
      item("remove", entry.class === "seeded" ? "unchanged since DOGGO Stack wrote it" : "");
    } else if (entry.class === "seeded" && options.purge) {
      removes.push(entry.path);
      item("remove", "yours, and deleted because you asked for a purge", true);
    } else if (entry.class === "seeded") item("keep", "it may hold your own work; --purge removes it");
    else item("keep", "you changed this file; it is kept as yours");
  }

  // DOGGO Stack's own records, which the manifest does not list because they change after the install (TD-46).
  const state = (path: string, note: string) => {
    try {
      if (!readProjectFile(root, path)) return;
      removes.push(path);
      items.push({ action: "remove", path, class: "state", note });
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      items.push({ action: "keep", path, class: "state", note: `${error.why}; not touched` });
    }
  };
  state(APPROVALS_PATH, "DOGGO Stack's record of the approved gates");

  // What it saw while it worked: evidence, checkpoints and the fingerprint cache (S-012). Local, and never anyone's
  // own work, so they go as one item. Anything else found in the local folder is left where it is.
  const local = localRecords(root);
  if (local.files.length > 0) {
    removes.push(...local.files);
    const count = local.files.length === 1 ? "1 file" : `${local.files.length} files`;
    const note = `DOGGO Stack's local records: ${count} of evidence, checkpoints, cache, the handoff note and what updates copied`;
    items.push({ action: "remove", path: `${LOCAL_DIR}/`, class: "state", note });
  }

  return { items, tx: { writes, removes, pruneDirs: [...manifest.dirs, ...local.folders] } };
}
