// S-050: what an update does to DOGGO Stack's entries in a file of the person's, checked on generated versions and
// edits. The generator is seeded, so a failure names a seed and can be run again exactly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ParseError, parse as parseJsonc } from "jsonc-parser";
import type { MergedPartInput } from "../../src/core/manifest.ts";
import { type MergeOp, merge, unmerge } from "../../src/core/merge.ts";
import { revise } from "../../src/core/revise.ts";

interface Shipped {
  id: string;
  op: MergeOp;
}

const MARKER = ".doggo-stack/bin/doggo-stack.mjs";
const ruleOf = (list: string, name: string): Shipped => {
  const text = `Bash(${name} *)`;
  const op: MergeOp = {
    format: "json-array-entry",
    pointer: ["permissions", list],
    value: text,
    marker: JSON.stringify(text),
  };
  return { id: `permission:${list}:${text}`, op };
};
const hookOf = (event: string, form: number): Shipped => ({
  id: `hook:${event}`,
  op: {
    format: "json-array-entry",
    pointer: ["hooks", event],
    value: { ...(form ? { matcher: `form-${form}` } : {}), hooks: [{ type: "command", command: `node ${MARKER}` }] },
    marker: MARKER,
  },
});

// mulberry32, as in merge-generated.test.ts.
function generator(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  return { next, pick, chance: (p: number) => next() < p };
}
type Gen = ReturnType<typeof generator>;

// What one version ships: some of the hooks, each in one of its forms, and some of the rules.
const version = (g: Gen): Shipped[] => [
  ...["Start", "Before", "Stop", "End"].filter(() => g.chance(0.7)).map((event) => hookOf(event, g.pick([0, 1, 2]))),
  ...["deny", "ask"].flatMap((list) =>
    ["a", "b", "c", "d"].filter(() => g.chance(0.6)).map((name) => ruleOf(list, name)),
  ),
];

function original(g: Gen): string | null {
  if (g.chance(0.15)) return null;
  const data: Record<string, unknown> = {};
  if (g.chance(0.4)) data.model = "theirs";
  if (g.chance(0.5))
    data.permissions = g.pick<unknown>([{}, { deny: [] }, { deny: ["Bash(b *)"] }, { allow: ["Read"] }]);
  if (g.chance(0.5)) data.hooks = g.pick<unknown>([{}, { Before: [] }, { Before: [{ matcher: "theirs", hooks: [] }] }]);
  if (g.chance(0.3)) data.env = { NAME: "value" };
  const text = g.chance(0.2) ? JSON.stringify(data) : JSON.stringify(data, null, g.pick(["  ", "    ", "\t"]));
  return (g.chance(0.3) ? text.replaceAll("\n", "\r\n") : text) + (g.chance(0.8) ? "\n" : "");
}

interface Installed {
  text: string;
  parts: MergedPartInput[];
}
function addAll(start: string | null, ops: Shipped[], known: MergedPartInput[] = []): Installed {
  let text = start;
  const parts = [...known];
  for (const { id, op } of ops) {
    const result = merge(text, op);
    if (result.status !== "added") continue;
    text = result.text;
    const part = { id, op, text: result.added, replaced: result.replaced, depth: result.depth };
    // An entry the person took out is added again, and has its place on record still.
    const at = parts.findIndex((item) => item.id === id);
    if (at < 0) parts.push(part);
    else parts[at] = part;
  }
  return { text: text ?? "", parts };
}
function takeAll(text: string, parts: MergedPartInput[], created: boolean): string | null {
  let rest: string | null = text;
  for (const part of [...parts].reverse()) {
    if (rest === null) break;
    const result = unmerge(rest, part.op, { created, recorded: part });
    if (result.status === "removed") rest = result.text;
  }
  return rest;
}

// What the person may do to the file after the install. None changes an entry of DOGGO Stack's.
const edits: Record<string, (g: Gen, text: string) => string> = {
  "a rule after one of DOGGO Stack's": (g, text) =>
    text.replace(`"Bash(${g.pick(["a", "c"])} *)"`, (it) => `${it}, "mine-1"`),
  "a rule before one of DOGGO Stack's": (g, text) =>
    text.replace(`"Bash(${g.pick(["a", "d"])} *)"`, (it) => `"mine-2", ${it}`),
  "a comment before a rule": (g, text) => text.replace(`"Bash(${g.pick(["a", "c"])} *)"`, (it) => `/* why, */ ${it}`),
  "a comment after a rule": (g, text) => text.replace(`"Bash(${g.pick(["b", "d"])} *)"`, (it) => `${it} /* so, */`),
  "odd spacing before a rule": (g, text) =>
    text.replace(`"Bash(${g.pick(["b", "c"])} *)"`, (it) => `"mine-3"  ,   ${it}`),
  // Each on a line of its own: a line break that goes with the entry would comment out what comes after it.
  "a line comment before a rule": (g, text) =>
    text.replace(`"Bash(${g.pick(["a", "b", "d"])} *)"`, (it) => `// before, "x"\n ${it}`),
  "a line comment after a rule": (g, text) =>
    text.replace(new RegExp(`"Bash\\(${g.pick(["a", "c", "d"])} \\*\\)"(,?)`), (it) => `${it} // after, ]\n`),
  "a line comment before a hook": (_, text) => text.replace(/"(Before|Stop)": \[/, (it) => `${it} // hook, }\n`),
  "a key at the top": (_, text) => (/^\s*\{\s*\}/.test(text) ? text : text.replace("{", '{ "mine": [1, 2],')),
  "a hook of their own": (_, text) =>
    text.replace('"Before": [', (it) => `${it} {"matcher": "mine", "hooks": []},`).replace(/,(\s*)\]/, "$1]"),
  "a copy of a hook with a matcher of their own": (_, text) =>
    text
      .replace('"Before": [', (it) => `${it} {"matcher": "my copy", "hooks": [{"command": "node ${MARKER}"}]},`)
      .replace(/,(\s*)\]/, "$1]"),
  "another layout": (_, text) => (/\/\*|\/\//.test(text) ? text : `${JSON.stringify(JSON.parse(text), null, 3)}\n`),
};

// What is the person's in such a file, as it stands there.
const THEIRS = new RegExp(
  [
    /"model":\s*"theirs"/,
    /"env":\s*\{[^}]*\}/,
    /"mine":\s*\[[^\]]*\]/,
    /"mine-\d"/,
    /"allow":\s*\[[^\]]*\]/,
    /\{\s*"matcher":\s*"(?:mine|theirs)",\s*"hooks":\s*\[\s*\]\s*\}/,
    /\{\s*"matcher":\s*"my copy",\s*"hooks":\s*\[\s*\{[^}]*\}\s*\]\s*\}/,
    /\/\*.*?\*\//,
    /\/\/ (?:before, "x"|after, \]|hook, \})/,
  ]
    .map((piece) => piece.source)
    .join("|"),
  "g",
);

// What it holds. It has to be whole: the parser would pass over an error otherwise.
function data(text: string | null): unknown {
  if (text === null) return null;
  const errors: ParseError[] = [];
  const value = parseJsonc(text, errors);
  assert.deepEqual(errors, [], text);
  return JSON.parse(JSON.stringify(value));
}

test("S-050 AC-4: over generated versions and edits, an update changes DOGGO Stack's entries and nothing else", () => {
  const seen = { revised: 0, edited: 0, untouched: 0 };
  for (let seed = 1; seed <= 3000; seed += 1) {
    const g = generator(seed);
    const start = original(g);
    const created = start === null;
    const [older, newer] = [version(g), version(g)];
    if (older.length === 0) continue;
    const before = addAll(start, older);
    let text = before.text;
    const done: string[] = [];
    for (const [name, edit] of Object.entries(edits)) {
      if (!g.chance(0.15)) continue;
      const next = edit(g, text);
      // Two edits can leave a comma too many between them. Nobody's agent reads such a file.
      const errors: ParseError[] = [];
      parseJsonc(next, errors);
      if (next === text || errors.length > 0) continue;
      done.push(name);
      text = next;
    }
    const where = `seed ${seed}, ${done.join(", ") || "no edit"}:\n${start}\n-- installed, and edited:\n${text}`;
    const revision = revise(text, before.parts, newer, created, () => false);
    if (revision) seen.revised += 1;
    if (done.length > 0) seen.edited += 1;
    const after = addAll(revision ? revision.text : text, newer, revision ? revision.parts : before.parts);
    const now = `${where}\n-- updated:\n${after.text}`;

    // What this version ships is in it, once, and what it does not is not.
    // Where only the person has an entry like it, theirs is left and none is added, as an install does.
    for (const { id, op } of newer) {
      const { status } = merge(after.text, op);
      const theirs = !older.some((item) => item.id === id) && merge(text, op).status === "modified";
      assert.equal(status, theirs ? "modified" : "present", `${id}, ${now}`);
    }
    for (const { id, op } of older) {
      if (newer.some((item) => item.id === id) || (start !== null && merge(start, op).status === "present")) continue;
      // A copy of their own may still be there, which is found as a changed one.
      const left = text.includes("my copy") ? ["missing", "modified"] : ["missing"];
      assert.ok(left.includes(unmerge(after.text, op, { created }).status), `${id}, ${now}`);
    }
    // Without DOGGO Stack's entries it is what it would have been without the update, to the byte.
    data(after.text);
    const [was, is] = [takeAll(text, before.parts, created), takeAll(after.text, after.parts, created)];
    assert.deepEqual(data(is), data(was), now);
    // A comment beside an entry stays. Whose the white space right beside an entry is, nobody can tell.
    const bare = (value: string | null) => value?.replace(/\s+/g, "");
    if (done.some((name) => /comment|odd spacing/.test(name))) assert.equal(bare(is), bare(was), now);
    else assert.equal(is, was, now);
    // Each thing they wrote is there as they wrote it, its own layout included, right after the update.
    for (const own of text.match(THEIRS) ?? []) assert.ok(after.text.includes(own), `${own} is changed, ${now}`);
    // A file the person left alone is as an install of this version leaves it, and so is the record.
    if (done.length === 0) {
      seen.untouched += 1;
      assert.deepEqual(after, addAll(start, newer), now);
    }
    // And a second update finds nothing to do.
    assert.equal(
      revise(after.text, after.parts, newer, created, () => false),
      null,
      now,
    );
  }
  assert.ok(seen.revised > 2000 && seen.edited > 1000 && seen.untouched > 400, JSON.stringify(seen));
});
