// S-007: the merge checked against hundreds of generated files, not only hand written ones.
// The generator is seeded, so a failure names a seed and can be run again exactly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type MergeOp, merge, unmerge } from "../../src/core/merge.ts";

const hookOp: MergeOp = {
  format: "json-array-entry",
  pointer: ["hooks", "SessionStart"],
  value: {
    hooks: [{ type: "command", command: 'node "$DIR/.doggo-stack/bin/doggo-stack.mjs" hook claude-code SessionStart' }],
  },
  marker: ".doggo-stack/bin/doggo-stack.mjs",
};
const blockOp: MergeOp = { format: "block", id: "local-state", comment: "#", lines: [".doggo-stack/local/"] };

// A small, fast, seeded generator (mulberry32).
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

const userHook = (n: number) => ({ matcher: "Bash", hooks: [{ type: "command", command: `echo user-${n}` }] });

function settingsData(g: Gen): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (g.chance(0.5)) data.model = "user-model";
  if (g.chance(0.4)) data.permissions = { allow: g.chance(0.5) ? ["Bash(npm test:*)"] : [] };
  const hooks = g.pick([
    undefined,
    {},
    { PreToolUse: [userHook(1)] },
    { SessionStart: [] },
    { SessionStart: [userHook(2)] },
    { Stop: [], SessionStart: [userHook(3)], PreToolUse: [userHook(4)] },
  ]);
  if (hooks !== undefined) data.hooks = hooks;
  if (g.chance(0.3)) data.env = g.chance(0.5) ? {} : { NAME: "value" };
  return data;
}

interface Styled {
  text: string;
  data: Record<string, unknown>;
}

function settingsText(g: Gen): Styled {
  const data = settingsData(g);
  const eol = g.pick(["\n", "\r\n"]);
  const style = g.pick(["pretty", "pretty", "compact", "spaced"]);
  let text: string;
  if (style === "compact") text = JSON.stringify(data);
  else if (style === "spaced") text = JSON.stringify(data).replaceAll(",", ", ").replaceAll(":", ": ");
  else {
    const indent = g.pick(["  ", "    ", "\t"]);
    text = JSON.stringify(data, null, indent).replaceAll("\n", eol);
    // A comment of the user's after the opening brace, when the object has something in it.
    if (Object.keys(data).length > 0 && g.chance(0.3))
      text = text.replace(`{${eol}`, `{${eol}${indent}// my settings${eol}`);
  }
  if (g.chance(0.7)) text += eol;
  return { text, data };
}

// Empty lists and objects on DOGGO Stack's path cannot be told apart from ones DOGGO Stack made, without a record.
function withoutEmptyPath(data: unknown): unknown {
  const copy = structuredClone(data) as Record<string, Record<string, unknown[]>>;
  const hooks = copy.hooks;
  if (hooks && Array.isArray(hooks.SessionStart) && hooks.SessionStart.length === 0) delete hooks.SessionStart;
  if (hooks && Object.keys(hooks).length === 0) delete copy.hooks;
  return copy;
}

const parse = (text: string) => JSON.parse(text.replace(/\/\/ my settings/g, "")) as Record<string, unknown>;

test("generated settings files: the entry goes in and comes out again, and nothing of the user's changes", () => {
  let added = 0;
  for (let seed = 1; seed <= 500; seed += 1) {
    const g = generator(seed);
    const { text: original } = settingsText(g);
    // The data as written, which is what must survive (the spaced style also puts spaces inside strings).
    const data = parse(original);
    const where = `seed ${seed}: ${JSON.stringify(original)}`;
    const result = merge(original, hookOp);
    if (result.status !== "added") {
      assert.equal(result.status, "blocked", where);
      continue;
    }
    added += 1;

    // One insertion and nothing else.
    assert.equal(result.text.split(result.added).length - 1, 1, where);
    assert.equal(
      result.text.replace(result.added, () => result.replaced),
      original,
      where,
    );
    const merged = parse(result.text) as { hooks: { SessionStart: unknown[] } };
    assert.deepEqual(merged.hooks.SessionStart.at(-1), hookOp.value, where);
    const expected = structuredClone(data) as { hooks?: { SessionStart?: unknown[] } };
    expected.hooks = {
      ...(expected.hooks ?? {}),
      SessionStart: [...(expected.hooks?.SessionStart ?? []), hookOp.value],
    };
    assert.deepEqual(merged, expected, where);
    assert.equal(merge(result.text, hookOp).status, "present", where);

    // With the record: back to the same bytes.
    const recorded = { text: result.added, replaced: result.replaced, depth: result.depth };
    const back = unmerge(result.text, hookOp, { created: false, recorded });
    assert.ok(back.status === "removed" && back.exact, where);
    assert.equal(back.text, original, where);

    // Without the record: the same data, and a result that the merge turns back into the current file.
    const guessed = unmerge(result.text, hookOp, { created: false });
    assert.ok(guessed.status === "removed" && guessed.text !== null, where);
    assert.deepEqual(withoutEmptyPath(parse(guessed.text)), withoutEmptyPath(data), where);
    if (guessed.exact) {
      const again = merge(guessed.text, hookOp);
      assert.ok(again.status === "added" && again.text === result.text, where);
    }

    // The user adds a key of their own at the top after the install. Removal keeps it and stays valid JSON.
    const eol = result.text.includes("\r\n") ? "\r\n" : "\n";
    const edited = result.text.replace("{", `{${eol}  "added-later": true,`);
    const kept = unmerge(edited, hookOp, { created: false, recorded });
    assert.ok(kept.status === "removed" && kept.text !== null, where);
    assert.deepEqual(parse(kept.text), { "added-later": true, ...data }, where);
  }
  assert.ok(added >= 450, `most generated files take the entry (${added} of 500)`);
});

test("generated ignore files: the block goes in and comes out again, byte for byte, with or without the record", () => {
  const lines = ["node_modules/", "*.log", "", "# build output", "dist/", ".env", "  indented/", "!keep.me"];
  for (let seed = 1; seed <= 500; seed += 1) {
    const g = generator(seed);
    const eol = g.pick(["\n", "\r\n"]);
    const count = Math.floor(g.next() * 6);
    let original = Array.from({ length: count }, () => g.pick(lines)).join(eol);
    if (count > 0 && g.chance(0.6)) original += eol;
    const where = `seed ${seed}: ${JSON.stringify(original)}`;

    const result = merge(original, blockOp);
    assert.ok(result.status === "added", where);
    assert.ok(result.text.startsWith(original), where);
    assert.equal(merge(result.text, blockOp).status, "present", where);
    const recorded = { text: result.added, replaced: result.replaced, depth: result.depth };
    for (const record of [recorded, undefined]) {
      const back = unmerge(result.text, blockOp, { created: false, recorded: record });
      assert.ok(back.status === "removed", where);
      assert.equal(back.text, original, `${where}, ${record ? "with" : "without"} the record`);
    }
    // A line added after the block stays on a line of its own.
    const later = unmerge(`${result.text}later/${eol}`, blockOp, { created: false, recorded });
    assert.ok(later.status === "removed" && later.text !== null, where);
    assert.ok(later.text.endsWith(`later/${eol}`) && !later.text.includes(`*.loglater/`), where);
    const keptLines = later.text.split(eol).filter((line) => line !== "");
    assert.deepEqual(keptLines, [...original.split(eol).filter((line) => line !== ""), "later/"], where);
  }
});
