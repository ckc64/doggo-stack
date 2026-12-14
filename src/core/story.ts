// Story files (TD-25, TD-43): one Markdown file per story, with YAML front matter, a criteria table and a record block.
// People and agents write the file. The CLI owns three parts of it, `status`, `approval` and the record block, and
// writes each as whole lines, so the author's own text is never rewritten (TD-44, item 1). Every write is read back,
// and is refused if anything but its own part would change.

import { isDeepStrictEqual } from "node:util";
import { CORE_SCHEMA, load, YAMLException } from "js-yaml";
import { cli } from "./command.ts";
import { pathProblem } from "./fsx.ts";
import { hashContent } from "./hash.ts";

export const STORY_TYPES = ["feature", "fix", "refactor", "chore", "docs"] as const;
// Only these three are kept in the file. The phases between Approved and Done, and Blocked, are local (ARCHITECTURE 5).
export const STATUSES = ["Draft", "Approved", "Done"] as const;
export const KINDS = ["test", "manual"] as const;
export type StoryType = (typeof STORY_TYPES)[number];
export type Status = (typeof STATUSES)[number];
export type Kind = (typeof KINDS)[number];

// The record block. The CLI writes the record between these lines at Done.
export const RECORD_START = "<!-- doggo-stack:record:start -->";
export const RECORD_END = "<!-- doggo-stack:record:end -->";
export const RECORD_NOTICE = "<!-- written by the CLI at Done. Do not edit. -->";

// What a person approved, in a terminal: the locked spec and the gate settings, each by hash (TD-36, item 4).
export interface Approval {
  spec: string;
  gates: string;
  // The day of the approval, as YYYY-MM-DD.
  date: string;
}

export interface Criterion {
  id: string;
  text: string;
  kind: Kind;
  // The line of the criterion's row in the file, counted from 1.
  line: number;
}

export interface Story {
  id: string;
  title: string;
  type: StoryType;
  after: string[];
  priority: number | null;
  tests: string[];
  status: Status;
  approval: Approval | null;
  feature: string | null;
  points: number | null;
  criteria: Criterion[];
  // The text inside the record block, without its notice line. Null when the file has no record block.
  record: string | null;
}

const FIELDS = ["id", "title", "type", "after", "priority", "tests", "status", "approval", "feature", "points"];
const REQUIRED = ["id", "title", "type", "status"];

const STORY_ID = /^S-\d{3,}$/;
const CRITERION_ID = /^AC-\d+$/;
const FEATURE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HASH = /^sha256:[0-9a-f]{64}$/;
const DELIMITER = /^---[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const TABLE_LINE = /^\s*\|/;

export class StoryError extends Error {
  readonly file: string;
  // The line the problem is on, counted from 1, or null when it is about the file as a whole.
  readonly line: number | null;
  constructor(file: string, line: number | null, problem: string) {
    super(`${file}${line === null ? "" : `:${line}`}: ${problem}`);
    this.name = "StoryError";
    this.file = file;
    this.line = line;
  }
}

type Fail = (line: number | null, problem: string) => never;

// ---------------------------------------------------------------- lines

interface Line {
  text: string;
  // The line's own ending: "\n", "\r\n", or "" for a last line without one.
  eol: string;
}

// Splits text into lines that keep their own endings, so that joining them gives back the same bytes.
function splitLines(text: string): Line[] {
  const parts = text.split("\n");
  const lines = parts.map((part, index): Line => {
    if (index === parts.length - 1) return { text: part, eol: "" };
    return part.endsWith("\r") ? { text: part.slice(0, -1), eol: "\r\n" } : { text: part, eol: "\n" };
  });
  if (lines.at(-1)?.text === "") lines.pop();
  return lines;
}

const joinLines = (lines: Line[]) => lines.map((line) => line.text + line.eol).join("");

// The ending to give a line the CLI adds: the file's own.
const eolOf = (lines: Line[]) => lines.find((line) => line.eol !== "")?.eol ?? "\n";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A value as a message shows it.
function describe(value: unknown): string {
  if (value === null || value === undefined) return "empty";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return Array.isArray(value) ? "a list" : "a set of fields";
}

const isRealDate = (date: unknown): date is string => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date;
};

// ---------------------------------------------------------------- reading

// Where the parts of a story file are, by line index, counted from 0.
interface Layout {
  lines: Line[];
  // The text of each line, without its ending, and without a byte order mark on the first.
  texts: string[];
  // The closing "---" of the front matter.
  close: number;
  record: { start: number; end: number } | null;
}

export function parseStory(text: string, file: string): Story {
  return read(text, file).story;
}

function read(text: string, file: string): { story: Story; layout: Layout } {
  const fail: Fail = (line, problem) => {
    throw new StoryError(file, line, problem);
  };
  const lines = splitLines(text);
  const texts = lines.map((line, index) => (index === 0 ? line.text.replace(/^\uFEFF/, "") : line.text));
  if (!DELIMITER.test(texts[0] ?? ""))
    fail(1, 'the file does not start with front matter. The first line must be "---", then the fields, then "---".');
  const close = texts.findIndex((line, index) => index > 0 && DELIMITER.test(line));
  if (close < 0) fail(1, 'the front matter has no closing "---" line.');

  const fields = readFields(texts, close, fail);
  const body = readBody(texts, close, fail);
  return {
    story: { ...fields, criteria: body.criteria, record: body.record },
    layout: { lines, texts, close, record: body.recordAt },
  };
}

// The line of a top level field in the front matter, as an index, or -1.
function fieldIndex(texts: string[], close: number, key: string): number {
  const name = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^(["']?)${name}\\1[ \\t]*:`);
  return texts.findIndex((line, index) => index > 0 && index < close && pattern.test(line));
}

function readFields(texts: string[], close: number, fail: Fail): Omit<Story, "criteria" | "record"> {
  const source = texts.slice(1, close);
  if (source.every((line) => /^\s*(#.*)?$/.test(line))) fail(null, "the front matter is empty.");
  let data: unknown;
  try {
    // YAML 1.2 core: no dates, no custom tags, no merge keys, and no aliases, so the text means what it shows.
    data = load(`${source.join("\n")}\n`, { schema: CORE_SCHEMA, maxAliases: 0, maxDepth: 10 });
  } catch (error) {
    if (error instanceof YAMLException) {
      // The front matter starts on the file's second line. A mark past its end is shown on its last line.
      const line = error.mark ? Math.min(error.mark.line + 2, close) : null;
      fail(line, `the front matter is not valid YAML: ${error.reason}.`);
    }
    fail(null, `the front matter could not be read: ${(error as Error).message}.`);
  }
  if (!isObject(data)) fail(null, 'the front matter must be a set of fields, such as "id: S-001".');
  const fields = data as Record<string, unknown>;
  const lineOf = (key: string) => {
    const index = fieldIndex(texts, close, key);
    return index < 0 ? null : index + 1;
  };

  for (const key of Object.keys(fields)) {
    if (!FIELDS.includes(key))
      fail(lineOf(key), `"${key}" is not a story field. The fields are: ${FIELDS.join(", ")}.`);
  }
  for (const key of REQUIRED) {
    if (!Object.hasOwn(fields, key)) fail(null, `"${key}" is missing.`);
  }

  const id = fields.id;
  if (typeof id !== "string" || !STORY_ID.test(id))
    fail(lineOf("id"), `"id" must be S- and a number of three digits or more, such as S-001. It is ${describe(id)}.`);

  const title = fields.title;
  if (typeof title !== "string" || title.trim() === "" || /[\r\n]/.test(title)) {
    const quote = typeof title === "number" || typeof title === "boolean" ? " Put it in double quotes." : "";
    fail(lineOf("title"), `"title" must be one line of text, and not empty.${quote}`);
  }

  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T => {
    const value = fields[key];
    if (typeof value !== "string" || !(allowed as readonly string[]).includes(value))
      fail(lineOf(key), `"${key}" must be one of ${allowed.join(", ")}. It is ${describe(value)}.`);
    return value as T;
  };
  const type = oneOf("type", STORY_TYPES);
  const status = oneOf("status", STATUSES);

  const after: string[] = [];
  if (fields.after !== undefined && fields.after !== null) {
    const line = lineOf("after");
    if (!Array.isArray(fields.after))
      fail(line, `"after" must be a list of story ids, such as [S-001]. It is ${describe(fields.after)}.`);
    for (const item of fields.after as unknown[]) {
      if (typeof item !== "string" || !STORY_ID.test(item))
        fail(line, `"after" holds ${describe(item)}, which is not a story id.`);
      if (item === id) fail(line, `"after" names the story itself.`);
      if (after.includes(item)) fail(line, `"after" names ${item} twice.`);
      after.push(item);
    }
  }

  const tests: string[] = [];
  if (fields.tests !== undefined && fields.tests !== null) {
    const line = lineOf("tests");
    if (!Array.isArray(fields.tests))
      fail(
        line,
        `"tests" must be a list of file paths, such as [test/sign-in.test.ts]. It is ${describe(fields.tests)}.`,
      );
    for (const item of fields.tests as unknown[]) {
      const problem = pathProblem(item);
      if (problem) fail(line, `"tests" holds ${describe(item)}, which cannot be used: ${problem}.`);
      if (tests.includes(item as string)) fail(line, `"tests" names ${item} twice.`);
      tests.push(item as string);
    }
  }

  const whole = (key: string): number | null => {
    const value = fields[key];
    if (value === undefined || value === null) return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
      fail(lineOf(key), `"${key}" must be a whole number, 1 or more. It is ${describe(value)}.`);
    return value;
  };

  let feature: string | null = null;
  if (fields.feature !== undefined && fields.feature !== null) {
    if (typeof fields.feature !== "string" || !FEATURE.test(fields.feature))
      fail(
        lineOf("feature"),
        `"feature" must be a short name in lower case letters, digits and hyphens, such as auth. It is ${describe(fields.feature)}.`,
      );
    feature = fields.feature;
  }

  return {
    id,
    title,
    type,
    after,
    priority: whole("priority"),
    tests,
    status,
    approval: readApproval(fields.approval, lineOf("approval"), id, fail),
    feature,
    points: whole("points"),
  };
}

function readApproval(value: unknown, line: number | null, id: string, fail: Fail): Approval | null {
  if (value === undefined || value === null) return null;
  const again = `The CLI writes this field. Take it out, and approve the story again with "${cli(`story approve ${id}`)}".`;
  const keys = isObject(value) ? Object.keys(value).sort().join(",") : "";
  if (keys !== "date,gates,spec") fail(line, `"approval" must hold spec, gates and date, and nothing else. ${again}`);
  const { spec, gates, date } = value as Record<string, unknown>;
  if (typeof spec !== "string" || !HASH.test(spec)) fail(line, `"approval" has a spec that is not a hash. ${again}`);
  if (typeof gates !== "string" || !HASH.test(gates))
    fail(line, `"approval" has a gates value that is not a hash. ${again}`);
  if (!isRealDate(date)) fail(line, `"approval" has a date that is not a real date, such as 2026-12-10. ${again}`);
  return { spec, gates, date };
}

// ---------------------------------------------------------------- the body

interface Body {
  criteria: Criterion[];
  record: string | null;
  recordAt: { start: number; end: number } | null;
}

// Reads the body: the criteria section and the record block. Lines inside fenced code blocks are only text.
function readBody(texts: string[], close: number, fail: Fail): Body {
  const fenced = new Set<number>();
  const starts: number[] = [];
  const ends: number[] = [];
  let section: { start: number; end: number } | null = null;
  let open = false;
  let fence: { char: string; size: number } | null = null;

  for (let index = close + 1; index < texts.length; index += 1) {
    const text = texts[index] ?? "";
    const mark = FENCE.exec(text)?.[1];
    if (fence) {
      fenced.add(index);
      if (mark && mark[0] === fence.char && mark.length >= fence.size && text.trim() === mark) fence = null;
      continue;
    }
    if (mark) {
      fence = { char: mark[0] ?? "`", size: mark.length };
      fenced.add(index);
      continue;
    }
    const trimmed = text.trim();
    const heading = HEADING.exec(text);
    const endsSection =
      trimmed === RECORD_START || trimmed === RECORD_END || (heading && (heading[1] ?? "").length <= 2);
    if (endsSection && open && section) {
      section.end = index;
      open = false;
    }
    if (trimmed === RECORD_START) starts.push(index);
    else if (trimmed === RECORD_END) ends.push(index);
    else if (heading?.[1] === "##" && (heading[2] ?? "").trim().toLowerCase() === "acceptance criteria") {
      if (section) fail(index + 1, 'there are two "## Acceptance criteria" sections.');
      section = { start: index, end: texts.length };
      open = true;
    }
  }

  if (!section) fail(null, 'the story has no "## Acceptance criteria" section.');
  const criteria = readCriteria(texts, section as { start: number; end: number }, fenced, fail);

  if (starts.length > 1 || ends.length > 1)
    fail((starts[1] ?? ends[1] ?? 0) + 1, "there is more than one record block.");
  const [start] = starts;
  const [end] = ends;
  if (start === undefined && end === undefined) return { criteria, record: null, recordAt: null };
  if (end === undefined) fail((start ?? 0) + 1, "the record block has a start line and no end line.");
  if (start === undefined) fail(end + 1, "the record block has an end line and no start line.");
  if (end < start) fail(end + 1, "the record block's end line comes before its start line.");

  const inside = texts.slice(start + 1, end);
  if (inside[0]?.trim() === RECORD_NOTICE) inside.shift();
  return { criteria, record: inside.join("\n"), recordAt: { start, end } };
}

// Splits a table row into its cells. A pipe written as \| is part of a cell.
function cells(row: string): string[] {
  let text = row.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const result: string[] = [];
  let cell = "";
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\\" && text[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (char === "|") {
      result.push(cell.trim());
      cell = "";
    } else cell += char;
  }
  result.push(cell.trim());
  return result;
}

function readCriteria(
  texts: string[],
  section: { start: number; end: number },
  fenced: Set<number>,
  fail: Fail,
): Criterion[] {
  const isRow = (index: number) => !fenced.has(index) && TABLE_LINE.test(texts[index] ?? "");
  let index = section.start + 1;
  while (index < section.end && !isRow(index)) index += 1;
  if (index >= section.end) fail(section.start + 1, 'the "Acceptance criteria" section has no table.');

  const header = cells(texts[index] ?? "").map((cell) => cell.toLowerCase());
  if (header.join("|") !== "id|criterion|verified by")
    fail(index + 1, "the criteria table must start with the header | ID | Criterion | Verified by |.");
  index += 1;
  const delimiter = cells(texts[index] ?? "");
  if (index >= section.end || !isRow(index) || delimiter.length !== 3 || !delimiter.every((c) => /^:?-+:?$/.test(c)))
    fail(index + 1, "the line under the criteria table's header must be |---|---|---|.");

  const criteria: Criterion[] = [];
  const seen = new Map<string, number>();
  for (index += 1; index < section.end; index += 1) {
    const text = texts[index] ?? "";
    if (fenced.has(index) || text.trim() === "") break;
    const line = index + 1;
    if (!TABLE_LINE.test(text))
      fail(
        line,
        "this line is part of the criteria table, because no blank line comes before it. Start it with | if it is a criterion, or put a blank line before it.",
      );
    const row = cells(text);
    if (row.length !== 3)
      fail(line, `this row of the criteria table has ${row.length} cells. It needs 3: ID, Criterion, Verified by.`);
    const [id = "", criterion = "", kind = ""] = row;
    if (!CRITERION_ID.test(id)) fail(line, `"${id}" is not a criterion id. Use AC- and a number, such as AC-1.`);
    const first = seen.get(id);
    if (first !== undefined) fail(line, `${id} is used twice, here and on line ${first}.`);
    seen.set(id, line);
    if (criterion === "") fail(line, `${id} has no criterion text.`);
    if (!(KINDS as readonly string[]).includes(kind))
      fail(line, `${id} is verified by "${kind}". It must be test or manual.`);
    criteria.push({ id, text: criterion, kind: kind as Kind, line });
  }
  for (; index < section.end; index += 1) {
    if (isRow(index))
      fail(index + 1, 'the "Acceptance criteria" section has a second table. Keep every criterion in one table.');
  }
  return criteria;
}

// ---------------------------------------------------------------- writing

// The lines of a top level field: its own line, and any indented lines that continue its value. Null when absent.
function fieldRange(layout: Layout, key: string): { start: number; end: number } | null {
  const { texts, close } = layout;
  const start = fieldIndex(texts, close, key);
  if (start < 0) return null;
  const indented = (index: number) => /^[ \t]+\S/.test(texts[index] ?? "");
  let end = start + 1;
  while (end < close) {
    if (indented(end)) end += 1;
    else if ((texts[end] ?? "").trim() === "") {
      // A blank line belongs to the value only when the value goes on after it.
      let next = end + 1;
      while (next < close && (texts[next] ?? "").trim() === "") next += 1;
      if (next < close && indented(next)) end = next;
      else break;
    } else break;
  }
  return { start, end };
}

// Reads the written text back. It must still be a story, and the same story apart from what was meant to change.
function checked(file: string, written: string, expected: Story, part: string): string {
  const plain = (story: Story) => ({ ...story, criteria: story.criteria.map(({ line: _, ...rest }) => rest) });
  let actual: Story | null = null;
  try {
    actual = parseStory(written, file);
  } catch {}
  if (!actual || !isDeepStrictEqual(plain(actual), plain(expected)))
    throw new StoryError(
      file,
      null,
      `DOGGO Stack could not write ${part} without changing other parts of the file, so it wrote nothing. Put ${part} on lines of its own, starting at the left edge, and try again.`,
    );
  return written;
}

// What a story's approval locks (TD-36 item 4, TD-46 item 5): its type, and its criteria in order, each with its id,
// its text and its kind. The title, the notes, the tests list, `after`, `priority`, `feature` and `points` are outside
// it, so they can change without a new approval.
export function specHash(story: Pick<Story, "type" | "criteria">): string {
  const criteria = story.criteria.map(({ id, text, kind }) => ({ id, text, kind }));
  return hashContent(JSON.stringify({ type: story.type, criteria }));
}

// Whether the approval a story file records still holds, given the hash of the gate settings as they are now.
// `changed` names what moved since: the locked spec, the gate settings, or both (TD-36 item 4).
export type ApprovalCheck =
  | { state: "none" }
  | { state: "current"; approval: Approval }
  | { state: "stale"; approval: Approval; changed: ("spec" | "gates")[] };

export function checkApproval(story: Story, gates: string): ApprovalCheck {
  const approval = story.approval;
  if (!approval) return { state: "none" };
  const changed: ("spec" | "gates")[] = [];
  if (approval.spec !== specHash(story)) changed.push("spec");
  if (approval.gates !== gates) changed.push("gates");
  return changed.length === 0 ? { state: "current", approval } : { state: "stale", approval, changed };
}

// Why an approval no longer holds, in words.
export function staleWhy(check: ApprovalCheck & { state: "stale" }): string {
  const parts = check.changed.map((part) =>
    part === "spec" ? "its criteria, their kinds or its type changed" : "the gate settings changed",
  );
  return `${parts.join(", and ")} after it was approved on ${check.approval.date}`;
}

export function setStatus(text: string, file: string, status: Status): string {
  if (!STATUSES.includes(status)) throw new StoryError(file, null, `"${status}" is not a status.`);
  const { story, layout } = read(text, file);
  const range = fieldRange(layout, "status");
  const lines = [...layout.lines];
  if (range) {
    const eol = lines[range.start]?.eol || eolOf(lines);
    lines.splice(range.start, range.end - range.start, { text: `status: ${status}`, eol });
  }
  return checked(file, joinLines(lines), { ...story, status }, '"status"');
}

export function setApproval(text: string, file: string, approval: Approval): string {
  const { spec, gates, date } = approval;
  if (!HASH.test(spec) || !HASH.test(gates) || !isRealDate(date))
    throw new StoryError(file, null, "the approval to write needs two sha256 hashes and a date such as 2026-12-10.");
  const { story, layout } = read(text, file);
  const entry = `approval: { spec: "${spec}", gates: "${gates}", date: "${date}" }`;
  const lines = [...layout.lines];
  const range = fieldRange(layout, "approval");
  if (range) {
    const eol = lines[range.start]?.eol || eolOf(lines);
    lines.splice(range.start, range.end - range.start, { text: entry, eol });
  } else {
    // After the status line, which every story has, in that line's own ending.
    const at = fieldRange(layout, "status")?.end ?? layout.close;
    lines.splice(at, 0, { text: entry, eol: lines[at - 1]?.eol || eolOf(lines) });
  }
  return checked(file, joinLines(lines), { ...story, approval: { spec, gates, date } }, '"approval"');
}

export function setRecord(text: string, file: string, record: string): string {
  const { story, layout } = read(text, file);
  const body = record.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  if (body.some((line) => line.trim() === RECORD_START || line.trim() === RECORD_END))
    throw new StoryError(file, null, "the record holds a line that marks the record block, so it cannot be written.");
  const eol = eolOf(layout.lines);
  const inner = [RECORD_NOTICE, ...body].map((text): Line => ({ text, eol }));
  const lines = [...layout.lines];
  if (layout.record) {
    const { start, end } = layout.record;
    lines.splice(start + 1, end - start - 1, ...inner);
  } else {
    const last = lines.at(-1);
    if (last && last.eol === "") lines[lines.length - 1] = { ...last, eol };
    if (last && last.text.trim() !== "") lines.push({ text: "", eol });
    lines.push({ text: RECORD_START, eol }, ...inner, { text: RECORD_END, eol });
  }
  return checked(file, joinLines(lines), { ...story, record: body.join("\n") }, "the record block");
}

// ---------------------------------------------------------------- new stories

// The id after the highest number already taken, with at least three digits.
// The assumptions a run took on a story, read from the "Loop assumptions" in its notes (S-037). The label is a line of
// its own, a heading or a list item, and each item of the list after it is one assumption. Under a label that is a
// list item, the list is the items nested under it. Text after the label on its own line is one assumption too.
export function loopAssumptions(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const notes = lines.findIndex((line) => /^##\s+Notes\s*$/.test(line));
  if (notes < 0) return [];
  const found: string[] = [];
  // The label's indent when it is a list item, so that an item beside it ends the list. -1 before the label is found,
  // and Infinity under a label that is not a list item.
  let under = -1;
  for (const line of lines.slice(notes + 1)) {
    if (/^#{1,2}\s/.test(line) || line.startsWith(RECORD_START)) break;
    if (under < 0) {
      const label = /^(\s*)([-*]\s+|#{3,6}\s+)?(?:\*\*|_)?Loop assumptions(?:\*\*|_)?\s*:?(?:\*\*)?\s*(.*)$/i.exec(
        line,
      );
      if (!label) continue;
      under = label[2] && /^[-*]/.test(label[2]) ? (label[1] ?? "").length : Number.POSITIVE_INFINITY;
      if (label[3]?.trim()) found.push(label[3].trim());
      continue;
    }
    if (line.trim() === "") continue;
    const item = /^(\s*)(?:[-*]|\d+[.)])\s+(.*)$/.exec(line);
    if (!item || (Number.isFinite(under) && (item[1] ?? "").length <= under)) break;
    if (item[2]?.trim()) found.push((item[2] ?? "").trim());
  }
  return found;
}

export function nextStoryId(taken: Iterable<number>): string {
  let highest = 0;
  for (const number of taken) if (number > highest) highest = number;
  return `S-${String(highest + 1).padStart(3, "0")}`;
}

// A short file name from a title: lower case words joined by hyphens, at most 48 characters.
export function slugify(title: string): string {
  const plain = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2019]/g, "")
    .toLowerCase();
  const words = plain.match(/[a-z0-9]+/g) ?? [];
  let slug = "";
  for (const word of words) {
    const next = slug === "" ? word : `${slug}-${word}`;
    if (next.length > 48) break;
    slug = next;
  }
  if (slug === "" && words[0]) slug = words[0].slice(0, 48);
  return slug === "" ? "story" : slug;
}

// The text of a new story in Draft. The title is written as a JSON string, which YAML reads as the same text.
export function newStoryText(id: string, title: string): string {
  return [
    "---",
    `id: ${id}`,
    `title: ${JSON.stringify(title)}`,
    "type: feature",
    "after: []",
    "priority: 1",
    "tests: []",
    "status: Draft",
    "---",
    "",
    "## Story",
    "As a [who] I want [what] so that [why].",
    "",
    "## Acceptance criteria",
    "| ID | Criterion | Verified by |",
    "|---|---|---|",
    "| AC-1 | One result that someone can check | test |",
    "",
    "## Notes",
    "- Anything the work needs to know: links, limits, decisions.",
    "",
    RECORD_START,
    RECORD_NOTICE,
    RECORD_END,
    "",
  ].join("\n");
}
