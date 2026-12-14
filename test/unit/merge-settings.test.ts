// S-007: adding one entry to a JSON file that belongs to the user, and taking it out again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type MergeOp, merge, unmerge } from "../../src/core/merge.ts";

const op: MergeOp = {
  format: "json-array-entry",
  pointer: ["hooks", "SessionStart"],
  value: { hooks: [{ type: "command", command: 'node "$DIR/.doggo-stack/bin/doggo-stack.mjs" hook start' }] },
  marker: ".doggo-stack/bin/doggo-stack.mjs",
};

// The user's file, with four space indent and their own hook.
const userFile = `{
    "permissions": {
        "allow": ["Bash(npm test:*)"]
    },
    "hooks": {
        "PreToolUse": [
            {
                "matcher": "Bash",
                "hooks": [
                    { "type": "command", "command": "echo user-hook" }
                ]
            }
        ]
    }
}
`;

function added(current: string | null, o: MergeOp = op) {
  const result = merge(current, o);
  assert.equal(result.status, "added");
  if (result.status !== "added") throw new Error("unreachable");
  return result;
}

function removed(current: string, created = false, recorded?: { text: string; replaced: string; depth?: number }) {
  const result = unmerge(current, op, { created, recorded });
  assert.equal(result.status, "removed");
  if (result.status !== "removed") throw new Error("unreachable");
  return result;
}

test("the entry is added and every byte of the user's file is still there", () => {
  const result = added(userFile);
  const parsed = JSON.parse(result.text);
  assert.deepEqual(parsed.hooks.SessionStart, [op.value]);
  assert.equal(parsed.hooks.PreToolUse[0].hooks[0].command, "echo user-hook");
  // A pure insertion: taking the added text out gives back the original, byte for byte.
  assert.equal(result.replaced, "");
  assert.equal(result.text.replace(result.added, ""), userFile);
  assert.ok(
    result.text.includes('{ "type": "command", "command": "echo user-hook" }'),
    "their one line object stays one line",
  );
  assert.match(result.text, /\n {8}"SessionStart": \[\n {12}\{/, "the new entry follows the file's own indent");
});

test("adding it again changes nothing", () => {
  assert.equal(merge(added(userFile).text, op).status, "present");
});

test("the entry joins an existing list of the same kind", () => {
  const withList = userFile.replace(
    '"PreToolUse"',
    '"SessionStart": [\n            { "hooks": [] }\n        ],\n        "PreToolUse"',
  );
  const result = added(withList);
  const list = JSON.parse(result.text).hooks.SessionStart;
  assert.deepEqual(list, [{ hooks: [] }, op.value]);
  assert.equal(result.text.replace(result.added, ""), withList);
});

test("missing parents are created, in an empty object and in a compact one", () => {
  for (const original of ["{}", "{}\n", '{"model":"x"}', '{\n  "model": "x"\n}\n', "{\n}\n"]) {
    const result = added(original);
    assert.deepEqual(JSON.parse(result.text).hooks.SessionStart, [op.value], original);
    assert.equal(
      result.text.replace(result.added, result.replaced),
      original,
      `reversible: ${JSON.stringify(original)}`,
    );
  }
});

test("when the file does not exist it is created with only the entry", () => {
  const result = added(null);
  assert.deepEqual(JSON.parse(result.text), { hooks: { SessionStart: [op.value] } });
  assert.ok(result.text.endsWith("\n"));
  assert.equal(result.added, result.text);
});

test("a file with comments is merged and the comments stay", () => {
  const commented = '{\n  // my settings\n  "hooks": {}\n}\n';
  const result = added(commented);
  assert.ok(result.text.includes("// my settings"));
  assert.equal(result.text.replace(result.added, result.replaced), commented);
});

test("a file that cannot be parsed is not touched", () => {
  for (const bad of ["{ not json", "", "[1, 2]", '"text"']) {
    const result = merge(bad, op);
    assert.equal(result.status, "blocked", bad);
  }
});

test("a file whose shape is in the way is not touched", () => {
  assert.equal(merge('{"hooks": []}', op).status, "blocked");
  assert.equal(merge('{"hooks": {"SessionStart": {}}}', op).status, "blocked");
});

test("an entry of ours that the user changed is reported, not doubled", () => {
  const changed = added(userFile).text.replace("hook start", "hook start --mine");
  assert.equal(merge(changed, op).status, "modified");
});

test("removal with the recorded text gives back the original, byte for byte", () => {
  const result = added(userFile);
  const back = removed(result.text, false, { text: result.added, replaced: result.replaced });
  assert.equal(back.text, userFile);
  assert.equal(back.exact, true);
});

test("removal still works when the user changed other parts of the file", () => {
  const result = added(userFile);
  const edited = result.text.replace("echo user-hook", "echo changed-by-user");
  const back = removed(edited, false, { text: result.added, replaced: result.replaced });
  assert.equal(back.text, userFile.replace("echo user-hook", "echo changed-by-user"));
});

test("removal without the recorded text finds the entry by its marker and restores the original", () => {
  for (const original of [userFile, "{}\n", '{\n  "model": "x"\n}\n']) {
    const back = removed(added(original).text);
    assert.equal(back.text, original, JSON.stringify(original));
    assert.equal(back.exact, true);
  }
});

test("removal after the file was reformatted still takes the entry out", () => {
  const reformatted = `${JSON.stringify(JSON.parse(added(userFile).text), null, "\t")}\n`;
  const back = removed(reformatted);
  const parsed = JSON.parse(back.text ?? "");
  assert.equal(parsed.hooks.SessionStart, undefined);
  assert.equal(parsed.hooks.PreToolUse[0].hooks[0].command, "echo user-hook");
});

test("a file DOGGO Stack created is removed when it holds nothing else, and kept when the user added to it", () => {
  const created = added(null).text;
  assert.equal(removed(created, true).text, null, "nothing else in it: the file goes");
  const extended = created.replace('{\n  "hooks"', '{\n  "model": "x",\n  "hooks"');
  const kept = removed(extended, true);
  assert.deepEqual(JSON.parse(kept.text ?? ""), { model: "x" });
});

test("an entry the user changed is left in place", () => {
  const changed = added(userFile).text.replace("hook start", "hook start --mine");
  assert.equal(unmerge(changed, op, { created: false }).status, "modified");
});

test("an entry that is already gone is reported as missing", () => {
  assert.equal(unmerge(userFile, op, { created: false }).status, "missing");
  assert.equal(unmerge("{ not json", op, { created: false }).status, "blocked");
});

test("removal never leaves broken JSON when the user added a key beside an entry that had no comma of its own", () => {
  // The entry went into an empty object, so the recorded text carries no comma.
  const result = added("{\n}\n");
  const recorded = { text: result.added, replaced: result.replaced, depth: result.depth };
  const keyBefore = result.text.replace("{\n", '{\n  "model": "x",\n');
  assert.deepEqual(JSON.parse(removed(keyBefore, false, recorded).text ?? ""), { model: "x" });
  const keyAfter = result.text.replace(/\n\}\n$/, ',\n  "model": "x"\n}\n');
  assert.deepEqual(JSON.parse(removed(keyAfter, false, recorded).text ?? ""), { model: "x" });
});

test("recorded text that is found somewhere else in the file is not trusted", () => {
  const result = added(userFile);
  // The same text sits in a comment, and the entry itself is gone. Nothing may be taken out.
  const inComment = `{\n  /* an old copy${result.added} */\n  "hooks": {}\n}\n`;
  const outcome = unmerge(inComment, op, { created: false, recorded: { text: result.added, replaced: "" } });
  assert.equal(outcome.status, "missing");
});

test("the record of how many parents were made decides what goes with the entry", () => {
  // The user had an empty "hooks" object. It was theirs, so it stays.
  const theirs = '{\n  "hooks": {},\n  "model": "x"\n}\n';
  const kept = added(theirs);
  assert.equal(kept.depth, 1);
  const tidied = kept.text.replace('"model": "x"', '"model": "y"');
  const back = removed(tidied, false, { text: "no longer in the file", replaced: "", depth: kept.depth });
  assert.deepEqual(JSON.parse(back.text ?? ""), { hooks: {}, model: "y" });
  // Here DOGGO Stack made "hooks" itself, so it goes too.
  const ours = added('{\n  "model": "x"\n}\n');
  assert.equal(ours.depth, 2);
  const gone = removed(ours.text, false, { text: "no longer in the file", replaced: "", depth: ours.depth });
  assert.deepEqual(JSON.parse(gone.text ?? ""), { model: "x" });
  assert.equal(added(userFile).depth, 1);
});
