// Adding DOGGO Stack's entries to files that belong to the user, and taking them out again (TD-05, TD-39).
//
// Two rules shape everything here:
//   1. An addition is one piece of text put into the file. Nothing else in the file moves, not even whitespace.
//      Taking that same text out gives back the original, byte for byte.
//   2. An entry can be found again without any record of it: a JSON entry by a marker inside it,
//      a block of lines by its start and end comments.
//
// Everything in this file is a pure function of text. Nothing here reads or writes a file.

import { getNodeValue, type Node, type ParseError, parseTree } from "jsonc-parser";
import { pinned } from "./command.ts";

export type MergeOp =
  // One value appended to the list at `pointer` in a JSON file. Missing parents are created.
  // `marker` is text that appears inside the value and nowhere in entries that are not DOGGO Stack's.
  | { format: "json-array-entry"; pointer: string[]; value: unknown; marker: string }
  // A block of lines between two comment lines, in a line based text file.
  | { format: "block"; id: string; comment: string; lines: string[] };

export type MergeResult =
  // `added` is the exact text put in, and `replaced` the text it took the place of (usually nothing).
  // `depth` is how many missing parents were made to hold the entry. They go with it on removal, once empty.
  | { status: "added"; text: string; added: string; replaced: string; depth: number }
  // The same entry is already there.
  | { status: "present" }
  // An entry of ours is there, and someone changed it.
  | { status: "modified" }
  // The file cannot be merged into safely. It is left alone.
  | { status: "blocked"; why: string };

export type UnmergeResult =
  // `text` is the file without the entry. Null means the file held nothing else and can go.
  // `exact` is true when `text` is the file before the entry was added, byte for byte: the recorded text was swapped
  // back cleanly, or adding the entry to `text` gives the current file again. False when the file was reformatted
  // since, and the entry was taken out of it as it is now.
  | { status: "removed"; text: string | null; exact: boolean }
  | { status: "missing" }
  | { status: "modified" }
  | { status: "blocked"; why: string };

export interface UnmergeOptions {
  // True when DOGGO Stack created the file to hold its entry.
  created: boolean;
  // What the manifest recorded when the entry was added.
  recorded?: { text: string; replaced: string; depth?: number | null | undefined } | undefined;
}

const eolOf = (text: string) => (text.includes("\r\n") ? "\r\n" : "\n");
const splice = (text: string, offset: number, length: number, content: string) =>
  text.slice(0, offset) + content + text.slice(offset + length);
export const occurrences = (text: string, piece: string) => (piece === "" ? 0 : text.split(piece).length - 1);

// True for a JSON entry that is its own marker, such as a permission rule: a plain value that anyone could have
// written. Found with no record of DOGGO Stack adding it, it cannot be told from the user's own, so it is theirs.
export const selfMarked = (op: MergeOp) => op.format === "json-array-entry" && op.marker === JSON.stringify(op.value);

export function merge(current: string | null, op: MergeOp): MergeResult {
  return op.format === "block" ? mergeBlock(current, op) : mergeJson(current, op);
}

// Removal always starts from what identifies the entry in the file as it is now: the marker, or the comment lines.
// The recorded text is then used to restore the exact bytes, and only when doing so is known to be safe.
// Text that merely appears somewhere in the file is never enough on its own to take something out.
export function unmerge(current: string, op: MergeOp, options: UnmergeOptions): UnmergeResult {
  return op.format === "block" ? unmergeBlock(current, op, options) : unmergeJson(current, op, options);
}

// Whether two entries are the same one, in the same form.
export const sameOp = (a: MergeOp, b: MergeOp) => sameJson(a, b);

// Which entry it is, as a person finds it in the file (S-035).
export function entryName(op: MergeOp): string {
  if (op.format === "block") return `the block ${op.id}`;
  const where = op.pointer.join(".");
  return typeof op.value === "string" ? `${JSON.stringify(op.value)} in ${where}` : `the one in ${where}`;
}

// Whether two entries belong in the same place: the same list, or the same block.
export const samePlace = (a: MergeOp, b: MergeOp): boolean =>
  a.format === "block"
    ? b.format === "block" && a.id === b.id && a.comment === b.comment
    : b.format !== "block" && sameJson(a.pointer, b.pointer);

// Puts `to` where `from` stands, and moves nothing else in the file. Null when `from` is not there as it was written,
// or when `to` belongs in another place.
export function swap(current: string, from: MergeOp, to: MergeOp): string | null {
  if (!samePlace(from, to)) return null;
  if (from.format === "block") {
    const block = to.format === "block" && findBlock(current, from);
    if (!block || !sameLines(block.inner, from.lines)) return null;
    const was = current.slice(block.start, block.end);
    const now = blockText(to, eolOf(was), block.broughtEol);
    return splice(current, block.start, was.length, was.endsWith("\n") ? now : now.trimEnd());
  }
  const root = parseJson(current);
  const list = root && walk(root, from.pointer).found[from.pointer.length];
  if (to.format === "block" || list?.type !== "array") return null;
  const entry = children(list).find((candidate) => sameJson(getNodeValue(candidate), from.value));
  if (!entry) return null;
  // The same entry, known by another marker: the text is as it should be, in whatever layout it has now.
  if (sameJson(from.value, to.value)) return current;
  const multiline = source(current, list).includes("\n");
  const text = render(to.value, indentUnit(current), depth(list) + 1, eolOf(current), multiline);
  return splice(current, entry.offset, entry.length, text);
}

// Whether a block stands in the file as it was recorded, and this version writes the same block in other words, as when
// its comment line was changed.
export function reworded(current: string, op: MergeOp, recorded: string): boolean {
  if (op.format !== "block" || occurrences(current, recorded) !== 1) return false;
  const block = findBlock(current, op);
  if (!block) return false;
  const was = current.slice(block.start, block.end);
  return was !== blockText(op, eolOf(was), block.broughtEol);
}

// The file on either side of the recorded text, when that text is still there whole and exactly once.
function aroundRecorded(current: string, options: UnmergeOptions): { before: string; after: string } | null {
  const recorded = options.recorded;
  if (!recorded || occurrences(current, recorded.text) !== 1) return null;
  const at = current.indexOf(recorded.text);
  return { before: current.slice(0, at) + recorded.replaced, after: current.slice(at + recorded.text.length) };
}

// Tries each candidate for "the file before the entry was added", most stripped first.
// A candidate is exact when adding the entry to it gives the current file again.
function pickCandidate(current: string, op: MergeOp, candidates: (string | null)[]): UnmergeResult {
  for (const candidate of candidates) {
    const again = merge(candidate, op);
    if (again.status === "added" && again.text === current) return { status: "removed", text: candidate, exact: true };
  }
  // The file was reformatted since. Take the entry out anyway, with whatever it left empty.
  return { status: "removed", text: candidates[0] ?? null, exact: false };
}

// ---------------------------------------------------------------- JSON

type JsonOp = Extract<MergeOp, { format: "json-array-entry" }>;

function parseJson(text: string): Node | null {
  const errors: ParseError[] = [];
  const root = parseTree(text, errors, { allowTrailingComma: false, disallowComments: false });
  return root && errors.length === 0 ? root : null;
}

// Whether two JSON values are the same. Key order does not count, and neither does how the objects were built
// (the parser's objects have no prototype, so a strict comparison would call equal values different).
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length && keys.every((key) => key in right && sameJson(left[key], right[key]))
  );
}

// The data in a JSON text, or undefined when it does not parse.
export function dataOf(text: string): unknown {
  const root = parseJson(text);
  return root ? getNodeValue(root) : undefined;
}

const children = (node: Node): Node[] => node.children ?? [];
const source = (text: string, node: Node) => text.slice(node.offset, node.offset + node.length);

// Follows the pointer as far as the document goes.
// found[0] is the root, found[k] the value at pointer[0..k-1], and props[k-1] the property that holds it.
function walk(root: Node, pointer: string[]): { found: Node[]; props: Node[] } {
  const found = [root];
  const props: Node[] = [];
  let node = root;
  for (const key of pointer) {
    if (node.type !== "object") break;
    const prop = children(node).find((p) => p.children?.[0]?.value === key);
    const value = prop?.children?.[1];
    if (!prop || !value) break;
    props.push(prop);
    found.push(value);
    node = value;
  }
  return { found, props };
}

// How many objects and lists a node sits inside.
function depth(node: Node): number {
  let count = 0;
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.type !== "property") count += 1;
  return count;
}

// The file's own indent: the whitespace of its first indented line. Two spaces when it has none.
const indentUnit = (text: string) => /\n([ \t]+)\S/.exec(text)?.[1] ?? "  ";

function render(value: unknown, unit: string, level: number, eol: string, multiline: boolean): string {
  if (!multiline) return JSON.stringify(value);
  return JSON.stringify(value, null, unit).replaceAll("\n", eol + unit.repeat(level));
}

const nest = (keys: string[], leaf: unknown): unknown => keys.reduceRight((inner, key) => ({ [key]: inner }), leaf);

interface Edit {
  offset: number;
  length: number;
  content: string;
}

// Puts one more child at the end of an object or a list, in the style of what is already there.
function insertChild(text: string, container: Node, piece: (level: number, multiline: boolean) => string): Edit {
  const unit = indentUnit(text);
  const eol = eolOf(text);
  const level = depth(container) + 1;
  const last = children(container).at(-1);
  if (last) {
    const multiline = source(text, container).includes("\n");
    const content = multiline ? `,${eol}${unit.repeat(level)}${piece(level, true)}` : `, ${piece(level, false)}`;
    return { offset: last.offset + last.length, length: 0, content };
  }
  // Empty brackets. The white space between them is replaced, from after the last comment when there is one.
  const inner = text.slice(container.offset + 1, container.offset + container.length - 1);
  const comments = inner.trimEnd().length;
  const content = `${eol}${unit.repeat(level)}${piece(level, true)}${eol}${unit.repeat(level - 1)}`;
  return { offset: container.offset + 1 + comments, length: inner.length - comments, content };
}

// What stands between two values without its comma: white space, and any comments.
function withoutComma(gap: string): string {
  return gap.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|,/g, (piece) => (piece === "," ? "" : piece));
}

// Takes one child out of an object or a list, with the comma that went with it. A comment beside it is the person's,
// and stays.
function removeChild(text: string, container: Node, node: Node): string {
  const all = children(container);
  const index = all.indexOf(node);
  const previous = all[index - 1];
  const next = all[index + 1];
  const from = previous ? previous.offset + previous.length : container.offset + 1;
  const to = next ? next.offset : container.offset + container.length - 1;
  const end = node.offset + node.length;
  const before = withoutComma(text.slice(from, node.offset));
  const after = withoutComma(text.slice(end, to));
  const bare = (gap: string) => gap.trim() === "";
  const cut = (start: number, stop: number, content = "") => splice(text, start, stop - start, content);

  // With nothing but white space on the side it is cut from, the other side stays as it is.
  if (previous && bare(before)) return cut(from, end);
  if (next && bare(after)) return cut(node.offset, to);
  if (!previous && !next && bare(before + after)) return cut(from, to);
  // Between two others the comma before it stays. Otherwise there is none left to need.
  if (next) return cut(node.offset, to, after.trimStart());
  return cut(from, to, /^\s*\n/.test(after) ? before.trimEnd() + after : before + after);
}

const pathName = (pointer: string[]) => pointer.join(".");

function mergeJson(current: string | null, op: JsonOp): MergeResult {
  if (current === null) {
    const text = `${JSON.stringify(nest(op.pointer, [op.value]), null, 2)}\n`;
    return { status: "added", text, added: text, replaced: "", depth: op.pointer.length };
  }
  const root = parseJson(current);
  if (!root) return { status: "blocked", why: "it is not valid JSON" };
  if (root.type !== "object") return { status: "blocked", why: "it is not a JSON object" };

  const { found } = walk(root, op.pointer);
  const deepest = found.at(-1) ?? root;
  const eol = eolOf(current);
  const unit = indentUnit(current);
  let edit: Edit;

  if (found.length === op.pointer.length + 1) {
    // The list exists. Look for an entry of ours before adding one.
    if (deepest.type !== "array") return { status: "blocked", why: `"${pathName(op.pointer)}" is not a list` };
    const ours = children(deepest).filter((entry) => JSON.stringify(getNodeValue(entry)).includes(op.marker));
    if (ours.some((entry) => sameJson(getNodeValue(entry), op.value))) return { status: "present" };
    if (ours.length > 0) return { status: "modified" };
    edit = insertChild(current, deepest, (level, multiline) => render(op.value, unit, level, eol, multiline));
  } else {
    // Part of the path is missing. Add it as one new property of the deepest object that exists.
    const where = op.pointer.slice(0, found.length - 1);
    if (deepest.type !== "object") return { status: "blocked", why: `"${pathName(where)}" is not an object` };
    const key = op.pointer[found.length - 1] ?? "";
    const value = nest(op.pointer.slice(found.length), [op.value]);
    edit = insertChild(
      current,
      deepest,
      (level, multiline) => `${JSON.stringify(key)}: ${render(value, unit, level, eol, multiline)}`,
    );
  }

  return {
    status: "added",
    text: splice(current, edit.offset, edit.length, edit.content),
    added: edit.content,
    replaced: current.slice(edit.offset, edit.offset + edit.length),
    // found holds the root and every part of the path that was already there.
    depth: op.pointer.length + 1 - found.length,
  };
}

function unmergeJson(current: string, op: JsonOp, options: UnmergeOptions): UnmergeResult {
  const root = parseJson(current);
  if (root?.type !== "object") return { status: "blocked", why: "it is not a JSON object" };
  const { found } = walk(root, op.pointer);
  const list = found[op.pointer.length];
  if (list?.type !== "array") return { status: "missing" };
  const ours = children(list).filter((entry) => JSON.stringify(getNodeValue(entry)).includes(op.marker));
  if (ours.length === 0) return { status: "missing" };
  const entry = ours.find((candidate) => sameJson(getNodeValue(candidate), op.value));
  if (!entry) return { status: "modified" };

  // stages[n] is the file without the entry and without the n innermost parents that it left empty.
  const stages: string[] = [removeChild(current, list, entry)];
  for (let k = op.pointer.length; k >= 1; k -= 1) {
    const text = stages.at(-1) ?? "";
    const reparsed = parseJson(text);
    if (!reparsed) break;
    const at = walk(reparsed, op.pointer.slice(0, k));
    const node = at.found[k];
    const parent = at.found[k - 1];
    const prop = at.props[k - 1];
    if (!node || !parent || !prop || children(node).length > 0) break;
    // A comment in it is the person's, so it is not empty.
    if (source(text, node).slice(1, -1).trim() !== "") break;
    stages.push(removeChild(text, parent, prop));
  }
  // A file DOGGO Stack created, now down to an empty object, did not exist before.
  const gone = (text: string) => options.created && /^\s*\{\s*\}\s*$/.test(text);
  const depth = options.recorded?.depth ?? undefined;
  // With a record, exactly the parents DOGGO Stack made go with the entry. Without one, every candidate is tried.
  const candidates: (string | null)[] =
    depth === undefined ? [...stages].reverse() : [stages[Math.min(depth, stages.length - 1)] ?? ""];
  const first = candidates[0];
  if (typeof first === "string" && gone(first)) candidates.unshift(null);

  // The sure way to the exact bytes: swap the recorded text back for what it replaced.
  // It is trusted only when the result holds the same data as taking the entry out by structure.
  // Otherwise a key the user added beside ours could be left with a stray comma.
  const around = aroundRecorded(current, options);
  if (around) {
    const swapped = around.before + around.after;
    if (swapped === "" && options.created) return { status: "removed", text: null, exact: true };
    const value = dataOf(swapped);
    const sameData = (candidate: string | null) => candidate !== null && sameJson(dataOf(candidate), value);
    if (value !== undefined && candidates.some(sameData)) return { status: "removed", text: swapped, exact: true };
  }
  return pickCandidate(current, op, candidates);
}

// ---------------------------------------------------------------- blocks of lines

type BlockOp = Extract<MergeOp, { format: "block" }>;

const startMark = (op: BlockOp) => `${op.comment} doggo-stack:start ${op.id}`;
const endMark = (op: BlockOp) => `${op.comment} doggo-stack:end ${op.id}`;
// "+eol" says the block also brought the line ending before it, because the file had none at its end.
// Then that line ending can go with the block, even when there is no record of it.
const EOL_FLAG = "+eol";
const startLine = (op: BlockOp, broughtEol: boolean) =>
  `${startMark(op)}${broughtEol ? ` ${EOL_FLAG}` : ""} (added by DOGGO Stack, removed by "${pinned("uninstall")}")`;

function blockText(op: BlockOp, eol: string, broughtEol = false): string {
  return [startLine(op, broughtEol), ...op.lines, endMark(op)].join(eol) + eol;
}

// Finds the block by its comment lines. `inner` is null when the block has a start and no end.
function findBlock(
  text: string,
  op: BlockOp,
): { start: number; end: number; inner: string[] | null; broughtEol: boolean } | null {
  let offset = 0;
  let start = -1;
  let broughtEol = false;
  const inner: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const next = Math.min(offset + raw.length + 1, text.length);
    const isMark = (mark: string) => line === mark || line.startsWith(`${mark} `);
    if (start < 0) {
      if (isMark(startMark(op))) {
        start = offset;
        broughtEol = line.startsWith(`${startMark(op)} ${EOL_FLAG} `);
      }
    } else if (isMark(endMark(op))) return { start, end: next, inner, broughtEol };
    else inner.push(line);
    offset = next;
  }
  return start < 0 ? null : { start, end: text.length, inner: null, broughtEol };
}

const sameLines = (a: string[] | null, b: string[]) =>
  a !== null && a.length === b.length && a.every((line, i) => line === b[i]);

function mergeBlock(current: string | null, op: BlockOp): MergeResult {
  if (current === null) {
    const text = blockText(op, "\n");
    return { status: "added", text, added: text, replaced: "", depth: 0 };
  }
  const existing = findBlock(current, op);
  if (existing) return { status: sameLines(existing.inner, op.lines) ? "present" : "modified" };
  const eol = eolOf(current);
  // A last line with no line ending needs one before the block can start on its own line.
  const needsEol = current !== "" && !current.endsWith("\n");
  const added = (needsEol ? eol : "") + blockText(op, eol, needsEol);
  return { status: "added", text: current + added, added, replaced: "", depth: 0 };
}

function unmergeBlock(current: string, op: BlockOp, options: UnmergeOptions): UnmergeResult {
  const block = findBlock(current, op);
  if (!block) return { status: "missing" };
  if (!sameLines(block.inner, op.lines)) return { status: "modified" };

  // The sure way to the exact bytes: swap the recorded text back for what it replaced.
  const around = aroundRecorded(current, options);
  if (around) {
    // The block may have brought the line ending that now keeps two of the user's lines apart. Then it stays.
    const glue = around.before !== "" && !around.before.endsWith("\n") && around.after !== "" ? eolOf(current) : "";
    const text = around.before + glue + around.after;
    return { status: "removed", text: options.created && text === "" ? null : text, exact: glue === "" };
  }
  const without = current.slice(0, block.start) + current.slice(block.end);
  const candidates: (string | null)[] = [without];
  // The block brought the line ending before it. With nothing of the user's after the block, that goes too.
  // With lines after it, the line ending keeps them apart from the last line before, so it stays.
  if (block.broughtEol && block.end === current.length) {
    const eol = without.endsWith("\r\n") ? "\r\n" : without.endsWith("\n") ? "\n" : "";
    if (eol) candidates.unshift(without.slice(0, -eol.length));
  }
  if (options.created && without === "") candidates.unshift(null);
  return pickCandidate(current, op, candidates);
}
