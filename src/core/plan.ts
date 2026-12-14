// The install plan: for every file and entry this version ships, what would happen to it in this project.
// Planning only reads. The result holds the changes to make and the manifest that would describe them,
// so the same plan can be shown, confirmed and then applied as one unit.
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { TaggedOp } from "./adapter.ts";
import { UPDATE_DIR, updateCopies } from "./evidence.ts";
import { type FileChange, readProjectFile, type Transaction, UnsafePathError } from "./fsx.ts";
import { hashContent } from "./hash.ts";
import {
  type Entry,
  fileEntry,
  type Manifest,
  type MergedPart,
  type MergedPartInput,
  mergedEntry,
  newManifest,
  serializeManifest,
} from "./manifest.ts";
import { entryName, merge, selfMarked, unmerge } from "./merge.ts";
import { revise } from "./revise.ts";
import { version } from "./version.ts";

export type Action =
  // The file is not there and will be written.
  | "create"
  // DOGGO Stack's own earlier copy, which the person has not changed, gives way to this version's.
  | "replace"
  // The user's file gains one entry.
  | "merge"
  // Only in an update: the user's file loses an entry that this version does not have, and nothing else.
  | "unmerge"
  // Only in an update: a file that DOGGO Stack wrote goes, since this version does not have it.
  | "remove"
  // Only in an update: a file that only DOGGO Stack's commands write is brought to this version's schema (S-051).
  | "migrate"
  // Already there with DOGGO Stack's content, and not yet on record. It is recorded and not rewritten.
  | "adopt"
  // On record and as it should be. Nothing to do.
  | "keep"
  // Left as it is, with the reason in the note.
  | "skip"
  // A file of the user's is at a path DOGGO Stack needs. Nothing at all is written while one of these stands.
  | "collision"
  // Only when rebuilding a record: this part of the install is not there.
  | "absent";

export interface PlanItem {
  action: Action;
  path: string;
  // state: a record that only DOGGO Stack's commands write, such as the approved gates.
  class: "managed" | "seeded" | "merged" | "state";
  adapter: string;
  note: string;
  // For an entry merged into a file: which entry, since one file can hold many (S-029).
  part?: string;
  // True for an entry found in place as the user's own, which is fine as it is.
  theirs?: true;
  // In an update, for a file the person changed: where this version's copy is put, for them to compare.
  copy?: string;
}

export interface Plan {
  // One item per operation, in the order the operations were given.
  items: PlanItem[];
  tx: Transaction;
  // The record of the install as it will be once `tx` is applied.
  manifest: Manifest;
  collisions: PlanItem[];
  // In an update: what an earlier one left in the local folder to compare, and this one takes out or writes over.
  stale: string[];
  // False when the files and the record are already as wanted.
  changes: boolean;
}

// The state folder is made and removed by the lock itself, so it is never listed as a folder the install made.
const STATE_DIR = ".doggo-stack";

const keyOf = (adapter: string, path: string) => `${adapter}\n${path}`;

function ancestors(path: string): string[] {
  const parts = path.split("/");
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join("/"));
}

// A file that takes entries, as it is now and as it will be.
interface Target {
  original: string | null;
  text: string | null;
  // Set when the file must not be touched, with the reason.
  unsafe: string | null;
}

function openTarget(root: string, path: string): Target {
  try {
    const file = readProjectFile(root, path);
    if (!file) return { original: null, text: null, unsafe: null };
    const text = file.content.toString("utf8");
    // Writing back text that was not read exactly would damage the file.
    if (!Buffer.from(text, "utf8").equals(file.content))
      return { original: null, text: null, unsafe: "it is not text" };
    return { original: text, text, unsafe: null };
  } catch (error) {
    if (error instanceof UnsafePathError) return { original: null, text: null, unsafe: error.why };
    throw error;
  }
}

// True when the file is byte for byte what DOGGO Stack writes into a project that does not have it: taking the parts out,
// each one exactly, leaves nothing (TD-45). The same entries in any other layout were written by someone else, so the
// file is theirs. This is the rule TD-39 applies to whole files: only an exact match is DOGGO Stack's.
function holdsOnlyOurs(text: string | null, parts: MergedPartInput[]): boolean {
  let rest = text;
  for (const part of [...parts].reverse()) {
    if (rest === null) return false;
    const result = unmerge(rest, part.op, { created: true });
    if (result.status !== "removed" || !result.exact) return false;
    rest = result.text;
  }
  return rest === null;
}

// "rebuild" works out the record of an install that is already there, and plans no change (TD-39, item 5). "update"
// brings an install to this version (S-049). It differs from an install in four ways: a seeded file that was deleted
// is not made again, the copy of a file the person changed is put in the local folder, the record of such a file
// is this version's, so that the file is DOGGO Stack's again once the person takes the copy, and what is on record and
// not in `ops` is taken out where the person has not changed it (S-050).
export type PlanMode = "install" | "rebuild" | "update";

// `holds` names the entries that stay in an update although `ops` does not have them, because nobody can tell whether
// this version would have them here.
export function planInstall(
  root: string,
  ops: TaggedOp[],
  current: Manifest | null,
  mode: PlanMode = "install",
  holds: (part: MergedPartInput) => boolean = () => false,
): Plan {
  const install = mode !== "rebuild";
  const update = mode === "update";
  const recorded = new Map((current?.entries ?? []).map((entry) => [keyOf(entry.adapter, entry.path), entry]));
  const items: PlanItem[] = [];
  const writes: FileChange[] = [];
  const copies = new Map<string, string | Uint8Array>();
  const entries = new Map<string, Entry>();
  const dirs = new Set(current?.dirs ?? []);

  // Folders that will be made for a new file are DOGGO Stack's. For a file found in place, who made the folders around it
  // is not known. Such a folder counts as DOGGO Stack's only when everything in it is (TD-45), checked once the plan is
  // complete: a folder that held the user's own files must never be removed, even after they empty it.
  const foundDirs = new Set<string>();
  const noteDirs = (path: string, found: boolean) => {
    for (const dir of ancestors(path)) {
      if (dir === STATE_DIR) continue;
      if (!existsSync(join(root, dir))) dirs.add(dir);
      else if (found) foundDirs.add(dir);
    }
  };
  // Files that are DOGGO Stack's once the plan is applied: written by it, or found holding exactly what it writes.
  const owned = new Set<string>();

  // True when a file, as found, holds an entry that only DOGGO Stack writes: one with a marker of its own.
  const signed = (text: string | null, path: string) =>
    text !== null &&
    ops.some(
      (other) =>
        other.kind === "merge" &&
        other.path === path &&
        other.op.format === "json-array-entry" &&
        !selfMarked(other.op) &&
        text.includes(other.op.marker),
    );

  const targets = new Map<string, Target>();
  interface Draft {
    path: string;
    adapter: string;
    parts: MergedPartInput[];
    added: boolean;
    adopted: boolean;
  }
  const drafts = new Map<string, Draft>();
  const planned = new Set(ops.map((op) => keyOf(op.adapter, op.path)));

  // What an update takes out, and what it did to the entries it goes on with, by the file and the entry.
  const removed: PlanItem[] = [];
  const goes: string[] = [];
  const revised = new Map<string, "replaced" | "added">();
  if (update)
    for (const [key, entry] of recorded) {
      if (entry.class !== "merged") continue;
      const target = targets.get(entry.path) ?? openTarget(root, entry.path);
      targets.set(entry.path, target);
      const item = (action: Action, note: string) =>
        removed.push({ action, path: entry.path, class: "merged", adapter: entry.adapter, note });
      const shipped = ops.flatMap((op) =>
        op.kind === "merge" && keyOf(op.adapter, op.path) === key ? [{ id: op.id, op: op.op }] : [],
      );
      const has = (part: MergedPartInput) => shipped.some(({ id }) => id === part.id) || holds(part);
      if (target.unsafe) {
        if (!planned.has(key)) item("skip", `${target.unsafe}; not touched`);
        continue;
      }
      if (target.text === null) {
        // With the file gone there is nothing to take out.
        recorded.set(key, { ...entry, parts: entry.parts.filter(has) });
        continue;
      }
      const revision = revise(target.text, entry.parts, shipped, entry.created, holds);
      if (!revision) {
        const blocked = entry.parts.map((part) => merge(target.text, part.op)).find((it) => it.status === "blocked");
        if (blocked?.status === "blocked" && !planned.has(key)) item("skip", `${blocked.why}; not touched`);
        continue;
      }
      target.text = revision.text;
      recorded.set(key, mergedEntry(entry.path, entry.adapter, entry.created, revision.parts));
      for (const id of revision.replaced) revised.set(`${key}\n${id}`, "replaced");
      for (const id of revision.added) revised.set(`${key}\n${id}`, "added");
      const why = (part: MergedPartInput) => {
        if (shipped.some(({ id }) => id === part.id)) return "which this version has in another place";
        return selfMarked(part.op) ? "which the policy does not hold" : "which this version does not have";
      };
      for (const part of revision.out) item("unmerge", `takes out ${entryName(part.op)}, ${why(part)}`);
      for (const part of revision.left) item("skip", `you changed ${entryName(part.op)}, ${why(part)}; left as it is`);
    }

  for (const op of ops) {
    const key = keyOf(op.adapter, op.path);
    const before = recorded.get(key);

    if (op.kind === "file") {
      const item = (action: Action, note: string, copy?: string) =>
        items.push({
          action,
          path: op.path,
          class: op.class,
          adapter: op.adapter,
          note,
          ...(copy === undefined ? {} : { copy }),
        });
      const record = before && before.class !== "merged" ? before : undefined;
      const fresh = fileEntry(op.path, op.class, op.adapter, op.content);
      // In an update, what the person has in the place of a managed file stays, and this version's copy goes into the
      // local folder. The file is on record as this version has it.
      const offer = (note: string) => {
        const copy = `${UPDATE_DIR}/${op.path}`;
        copies.set(copy, op.content);
        entries.set(key, fresh);
        item("skip", note, copy);
      };
      const write = () => {
        writes.push({ path: op.path, content: op.content, ...(op.mode === undefined ? {} : { mode: op.mode }) });
        noteDirs(op.path, false);
        entries.set(key, fresh);
        owned.add(op.path);
      };

      let disk: { content: Buffer } | null;
      try {
        disk = readProjectFile(root, op.path);
      } catch (error) {
        if (!(error instanceof UnsafePathError)) throw error;
        if (record && update && op.class === "managed") {
          offer(`${error.why}; not touched`);
          continue;
        }
        if (record) entries.set(key, record);
        item(record ? "skip" : "collision", `${error.why}; not touched`);
        continue;
      }

      if (!disk) {
        if (update && record && op.class === "seeded") {
          entries.set(key, record);
          item("keep", "you deleted it; it is not made again");
        } else if (install) {
          write();
          item("create", op.note);
        } else item("absent", "not there");
        continue;
      }
      const onDisk = hashContent(disk.content);
      if (onDisk === fresh.hash) {
        entries.set(key, update && op.class === "managed" ? fresh : (record ?? fresh));
        owned.add(op.path);
        if (!record) noteDirs(op.path, true);
        item(record ? "keep" : "adopt", record ? "already in place" : "already here with DOGGO Stack's content");
      } else if (op.class === "seeded" && (install || record)) {
        // Whatever is here is the project's. It is recorded with the hash of what DOGGO Stack would have written,
        // so it is known to be edited and uninstall keeps it.
        entries.set(key, record ?? fresh);
        if (!record) noteDirs(op.path, true);
        item(record ? "keep" : "skip", record ? "yours; left as it is" : "already here and yours; left as it is");
      } else if (record && onDisk === record.hash) {
        if (install) {
          write();
          const versions = current && current.runtime !== version() ? `, ${current.runtime} to ${version()}` : "";
          item("replace", `DOGGO Stack's own earlier copy, which you had not changed${versions}`);
        } else {
          entries.set(key, record);
          owned.add(op.path);
          item("keep", "already in place");
        }
      } else if (record && update) offer("you changed this file; it is kept as yours");
      else if (record) {
        entries.set(key, record);
        item("skip", "you changed this file; it is kept as yours");
      } else if (install) item("collision", "a file of yours is already at this path");
      // Rebuilding a lost record: content that is not what DOGGO Stack ships is never taken for DOGGO Stack's (TD-39).
      else item("collision", "not DOGGO Stack's content, so it is treated as yours");
      continue;
    }

    // An entry merged into a file that belongs to the user.
    const item = (action: Action, note: string, theirs = false) =>
      items.push({
        action,
        path: op.path,
        class: "merged",
        adapter: op.adapter,
        note,
        part: op.id,
        ...(theirs ? { theirs: true as const } : {}),
      });
    const target = targets.get(op.path) ?? openTarget(root, op.path);
    targets.set(op.path, target);
    const draft = drafts.get(key) ?? { path: op.path, adapter: op.adapter, parts: [], added: false, adopted: false };
    drafts.set(key, draft);
    const known = before?.class === "merged" ? before.parts.find((part) => part.id === op.id) : undefined;
    const keepRecord = () => {
      if (known) draft.parts.push(known);
    };

    if (target.unsafe) {
      keepRecord();
      item("skip", `${target.unsafe}; not touched`);
      continue;
    }
    const result = merge(target.text, op.op);
    if (result.status === "added") {
      if (!install) {
        item("absent", "DOGGO Stack's entry is not in it");
        continue;
      }
      target.text = result.text;
      draft.parts.push({ id: op.id, op: op.op, text: result.added, replaced: result.replaced, depth: result.depth });
      draft.added = true;
      if (target.original === null) item("create", `a new file with ${op.note}`);
      else item("merge", `adds ${op.note}`);
    } else if (result.status === "present") {
      if (known) {
        keepRecord();
        const how = revised.get(`${key}\n${op.id}`);
        if (how === "replaced")
          item("replace", "DOGGO Stack's own entry, which you had not changed, as this version has it");
        else if (how === "added") item("merge", `adds ${op.note}`);
        else item("keep", "already in place");
      } else if (selfMarked(op.op) && (current !== null || !signed(target.original, op.path))) {
        // An entry that is its own marker, such as a permission rule, is the same text whoever wrote it (S-029). It
        // is the user's, and stays when DOGGO Stack goes, unless the record is lost and the file still holds an entry
        // that only DOGGO Stack writes: then DOGGO Stack was here, and it is recognised as DOGGO Stack's (TD-39).
        item("skip", "already in it, as yours; left as it is", true);
      } else {
        // The entry is there and nothing says what exactly was written. It is recorded by what identifies it.
        draft.parts.push({ id: op.id, op: op.op, text: "", replaced: "", depth: null });
        draft.adopted = true;
        item("adopt", "DOGGO Stack's entry is already in it");
      }
    } else if (result.status === "modified") {
      keepRecord();
      item("skip", "DOGGO Stack's entry in it was changed; left as it is");
    } else {
      keepRecord();
      item("skip", `${result.why}; not touched`);
    }
  }

  for (const [key, draft] of drafts) {
    const target = targets.get(draft.path);
    const before = recorded.get(key);
    // An entry on record that this plan does not have stays on record, in its place, while it is still in the file: a
    // rule the policy has dropped, or every rule when the config cannot be read (TD-50 item 37). One that the person
    // took out of the file too is nobody's any more.
    const there = (part: MergedPart) =>
      target === undefined ||
      target.unsafe !== null ||
      (target.original !== null &&
        unmerge(target.original, part.op, { created: false, recorded: part }).status !== "missing");
    const shipped = new Set(
      ops.flatMap((op) => (op.kind === "merge" && keyOf(op.adapter, op.path) === key ? [op.id] : [])),
    );
    const was = before?.class === "merged" ? before.parts.filter((part) => shipped.has(part.id) || there(part)) : [];
    const parts: MergedPartInput[] = [
      ...was.map((part) => draft.parts.find((item) => item.id === part.id) ?? part),
      ...draft.parts.filter((item) => !was.some((part) => part.id === item.id)),
    ];
    if (parts.length === 0) continue;
    let created = false;
    if (before?.class === "merged") created = before.created;
    else if (target?.original === null) created = true;
    else if (draft.adopted && !draft.added) created = holdsOnlyOurs(target?.text ?? null, draft.parts);
    if (created) owned.add(draft.path);
    if (draft.adopted) noteDirs(draft.path, true);
    entries.set(key, mergedEntry(draft.path, draft.adapter, created, parts));
  }
  for (const [path, target] of targets) {
    if (target.unsafe || target.text === target.original) continue;
    if (target.text === null) {
      goes.push(path);
      continue;
    }
    writes.push({ path, content: target.text });
    noteDirs(path, false);
  }

  // A folder found in place is DOGGO Stack's only when it holds nothing but DOGGO Stack's files and folders. An empty folder
  // is not: DOGGO Stack never makes one. A link, or a folder that cannot be read, is not either. The look stops at the
  // first thing that is not DOGGO Stack's, so a large folder of the user's is never read through.
  const onlyOurs = (dir: string): boolean => {
    try {
      const names = readdirSync(join(root, dir));
      return (
        names.length > 0 &&
        names.every((name) => {
          const path = `${dir}/${name}`;
          const stat = lstatSync(join(root, path));
          return stat.isDirectory() ? onlyOurs(path) : stat.isFile() && owned.has(path);
        })
      );
    } catch {
      return false;
    }
  };
  for (const dir of foundDirs) if (onlyOurs(dir)) dirs.add(dir);

  // What is on record and was not part of this plan stays on record. In an update it goes, when it is DOGGO Stack's and
  // not changed: this version does not have it. A seeded file is the project's, whichever version made it.
  const off: string[] = [];
  for (const [key, entry] of recorded) {
    if (planned.has(key)) continue;
    if (!update || entry.class === "seeded" || (entry.class === "merged" && entry.parts.length > 0)) {
      entries.set(key, entry);
      continue;
    }
    off.push(entry.path);
    if (entry.class === "merged" || ops.some((op) => op.path === entry.path)) continue;
    const item = (action: Action, note: string) =>
      removed.push({
        action,
        path: entry.path,
        class: entry.class,
        adapter: entry.adapter,
        note: `this version does not have it, and ${note}`,
      });
    try {
      const disk = readProjectFile(root, entry.path);
      if (!disk) continue;
      if (hashContent(disk.content) === entry.hash) {
        goes.push(entry.path);
        item("remove", "you had not changed it");
      } else item("skip", "you changed it; it is yours now");
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      item("skip", `${error.why}; it is yours now`);
    }
  }
  // A file that only held entries goes as one thing, whatever was in it.
  const whole = new Set([...targets.keys()].filter((path) => goes.includes(path)));
  for (const item of removed) {
    if (item.action === "unmerge" && whole.has(item.path)) continue;
    items.push(item);
  }
  for (const path of whole) {
    const adapter = removed.find((item) => item.path === path)?.adapter ?? "";
    const note = "DOGGO Stack made this file for an entry that this version does not have";
    items.push({ action: "remove", path, class: "merged", adapter, note });
  }

  // A folder that DOGGO Stack made goes with the last of what was in it. One that still holds something stays, and stays
  // on record, so that it can go when that has gone.
  const made = new Set(dirs);
  // What is a file or a link by now, or lies beyond a link, is not that folder any more.
  const isFolder = (dir: string) =>
    [...ancestors(dir), dir].every(
      (path) => lstatSync(join(root, path), { throwIfNoEntry: false })?.isDirectory() === true,
    );
  const empties = (dir: string): boolean =>
    made.has(dir) &&
    !writes.some((write) => write.path.startsWith(`${dir}/`)) &&
    readdirSync(join(root, dir), { withFileTypes: true }).every((child) =>
      child.isDirectory() ? empties(`${dir}/${child.name}`) : goes.includes(`${dir}/${child.name}`),
    );
  const prune: string[] = [];
  for (const dir of new Set([...off, ...goes].flatMap(ancestors))) {
    if (!made.has(dir)) continue;
    if (!isFolder(dir)) {
      if (!writes.some((write) => write.path.startsWith(`${dir}/`))) dirs.delete(dir);
    } else if (empties(dir)) {
      // With those in it, such as one that was empty before.
      for (const each of made)
        if (each === dir || each.startsWith(`${dir}/`)) {
          prune.push(each);
          dirs.delete(each);
        }
    }
  }

  // The local folder holds the last update's copies and no earlier one's. A copy that is there already is not written
  // again, and to clear it is no reason for an update: an install with nothing else to do is as it should be.
  const earlier = update ? updateCopies(root) : { files: [], folders: [] };
  const removes = earlier.files.filter((path) => !copies.has(path));
  const stale = [...removes];
  if (removes.length > 0) prune.push(...earlier.folders);
  removes.push(...goes);
  for (const [path, content] of copies) {
    const disk = readProjectFile(root, path);
    if (disk?.content.equals(Buffer.from(content))) continue;
    writes.push({ path, content });
    if (disk) stale.push(path);
  }

  const manifest = newManifest([...entries.values()], [...dirs]);
  const sameRecord = current !== null && serializeManifest(current) === serializeManifest(manifest);
  return {
    items,
    tx: removes.length > 0 || prune.length > 0 ? { writes, removes, pruneDirs: prune } : { writes },
    manifest,
    collisions: items.filter((entry) => entry.action === "collision"),
    stale,
    changes: writes.length > 0 || !sameRecord,
  };
}
