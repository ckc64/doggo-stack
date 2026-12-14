// Bringing DOGGO Stack's entries in one of the person's files to what another version ships (S-050): those it has in
// another form, those it does not have, and those that are new. A pure function of text, as merge.ts is.
//
// Two rules shape it:
//   1. In a file that is as the install left it, the outcome is what an install of this version would have written, the
//      order of the entries included.
//   2. In any other file nothing of the person's moves. An entry is changed where it stands, and a new one is added
//      at the end.
// Either way each entry is recorded as it would go into the file without DOGGO Stack's, so that taking them all out gives
// back what it would have given before.
import type { MergedPartInput } from "./manifest.ts";
import {
  type MergeOp,
  merge,
  occurrences,
  reworded,
  sameOp,
  samePlace,
  swap,
  type UnmergeResult,
  unmerge,
} from "./merge.ts";

export interface Revision {
  // Null when DOGGO Stack made the file and nothing is left in it.
  text: string | null;
  // The entries as they are on record afterwards. One that is still to be added is not among them.
  parts: MergedPartInput[];
  // By id: what was put in the place of an older form, and what is new.
  replaced: Set<string>;
  added: Set<string>;
  // What this version does not have there: taken out, and left because the person changed it.
  out: MergedPartInput[];
  left: MergedPartInput[];
}

// The name on record of an entry that the person changed, when this version has one by the same name in another place.
// Both are on record then, so that uninstall finds the new one and can name the changed one.
const nameOfLeft = ({ id, op }: MergedPartInput) => `${id}@${op.format === "block" ? op.id : op.pointer.join(".")}`;

const partOf = (id: string, op: MergeOp, result: { added: string; replaced: string; depth: number }) => ({
  id,
  op,
  text: result.added,
  replaced: result.replaced,
  depth: result.depth,
});

// Whether the entry stands where an install would have put it in the file as it was then.
function placed(before: string | null, part: MergedPartInput, after: string): boolean {
  if (part.op.format === "block") return (before ?? "") + part.text === after;
  const again = merge(before, part.op);
  return again.status === "added" && again.text === after;
}

// `known` is what is on record for the file, in the order it was added, and `ops` what this version has for it. An
// entry that `holds` is true of stays, although it is not among `ops`. Null when there is nothing to revise.
export function revise(
  current: string,
  known: MergedPartInput[],
  ops: { id: string; op: MergeOp }[],
  created: boolean,
  holds: (part: MergedPartInput) => boolean,
): Revision | null {
  const shipped = new Map(ops.map(({ id, op }) => [id, op]));
  const recorded = new Set(known.map((part) => part.id));
  const take = (text: string, part: MergedPartInput) => unmerge(text, part.op, { created, recorded: part });
  if (known.some((part) => take(current, part).status === "blocked")) return null;

  const gone = new Set(known.filter((part) => !shipped.has(part.id) && !holds(part)));
  const older = new Set(
    known.filter((part) => {
      const op = shipped.get(part.id);
      return op !== undefined && (!sameOp(op, part.op) || reworded(current, op, part.text));
    }),
  );
  const isNew = ({ id, op }: { id: string; op: MergeOp }) => !recorded.has(id) && merge(current, op).status === "added";
  if (gone.size === 0 && older.size === 0 && !ops.some(isNew)) return null;

  // The file without DOGGO Stack's entries. One that the person changed is theirs to keep, and stays in it.
  let base: string | null = current;
  let untouched = true;
  const ours = new Set<MergedPartInput>();
  for (const part of [...known].reverse()) {
    const result: UnmergeResult | null = base === null ? null : take(base, part);
    if (base === null || result?.status !== "removed") {
      untouched = false;
      continue;
    }
    untouched &&= placed(result.text, part, base);
    base = result.text;
    ours.add(part);
  }

  if (untouched && known.every((part) => shipped.has(part.id) || gone.has(part))) {
    const whole = install(base, ops);
    const stays = (part: MergedPartInput) => {
      const op = shipped.get(part.id);
      return op !== undefined && samePlace(part.op, op);
    };
    const there = new Set(known.filter(stays).map((part) => part.id));
    if (whole)
      return {
        ...whole,
        replaced: new Set([...older].filter(stays).map((part) => part.id)),
        added: new Set(whole.parts.map((part) => part.id).filter((id) => !there.has(id))),
        out: known.filter((part) => !stays(part)),
        left: [],
      };
  }
  if (gone.size === 0 && older.size === 0) return null;

  let text: string | null = current;
  const out = new Set<MergedPartInput>();
  const left = new Set<MergedPartInput>();
  const replaced = new Set<string>();
  const kept = new Map<MergedPartInput, MergedPartInput>();
  for (const part of [...known].reverse()) {
    const op = shipped.get(part.id);
    if (!gone.has(part) && !older.has(part)) {
      kept.set(part, part);
      continue;
    }
    const result: UnmergeResult | null = text === null ? null : take(text, part);
    if (text === null || result?.status !== "removed") {
      // Changed by the person, or not there any more. What this version ships in its place is for the plan to say.
      if (result?.status !== "modified") {
        if (older.has(part)) kept.set(part, part);
      } else if (op && samePlace(part.op, op)) {
        // Changed to what this version ships, it is this version's. How it got there is not known.
        const here = merge(text, op).status === "present";
        kept.set(part, here ? { id: part.id, op, text: "", replaced: "", depth: null } : part);
      } else {
        left.add(part);
        kept.set(part, op ? { ...part, id: nameOfLeft(part) } : part);
      }
      continue;
    }
    // In its place, unless this version has it in another one, or the person has the same entry already. An entry of
    // their own that looks like DOGGO Stack's, such as a copy of a hook with another matcher, is no reason to leave it.
    const inPlace: string | null = op && merge(result.text, op).status !== "present" ? swap(text, part.op, op) : null;
    if (op && inPlace !== null) {
      text = inPlace;
      replaced.add(part.id);
      kept.set(part, { ...part, op });
    } else {
      text = result.text;
      out.add(part);
    }
  }

  // What each entry is recorded with: its own text while that still stands in the file, and otherwise the text it would
  // have had as DOGGO Stack's first. The folders of keys it brought along are counted anew, since an entry that had
  // brought them may be gone.
  let file: string | null = base;
  const parts: MergedPartInput[] = [];
  for (const part of known) {
    const now = kept.get(part);
    if (!now) continue;
    const result = ours.has(part) ? merge(file, now.op) : null;
    if (result?.status !== "added") {
      parts.push(now);
      continue;
    }
    file = result.text;
    const stands = now.op === part.op && now.depth === result.depth && occurrences(text ?? "", now.text) === 1;
    parts.push(stands ? now : partOf(now.id, now.op, result));
  }
  const inOrder = (set: Set<MergedPartInput>) => known.filter((part) => set.has(part));
  return { text, parts, replaced, added: new Set(), out: inOrder(out), left: inOrder(left) };
}

// The file with every entry of this version added to it, as an install does. Null when one does not go in as it should.
function install(
  base: string | null,
  ops: { id: string; op: MergeOp }[],
): { text: string | null; parts: MergedPartInput[] } | null {
  let text = base;
  const parts: MergedPartInput[] = [];
  for (const { id, op } of ops) {
    const result = merge(text, op);
    if (result.status === "present") continue;
    if (result.status !== "added") return null;
    text = result.text;
    parts.push(partOf(id, op, result));
  }
  return { text, parts };
}
