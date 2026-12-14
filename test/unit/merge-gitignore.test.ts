// S-007: adding one marked block to a text file that belongs to the user, and taking it out again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type MergeOp, merge, unmerge } from "../../src/core/merge.ts";

const op: MergeOp = { format: "block", id: "local-state", comment: "#", lines: [".doggo-stack/local/"] };

function added(current: string | null) {
  const result = merge(current, op);
  assert.equal(result.status, "added");
  if (result.status !== "added") throw new Error("unreachable");
  return result;
}

function removed(current: string, created = false, recorded?: { text: string; replaced: string }) {
  const result = unmerge(current, op, { created, recorded });
  assert.equal(result.status, "removed");
  if (result.status !== "removed") throw new Error("unreachable");
  return result;
}

test("the block is added at the end and every line the file had is kept", () => {
  const original = "# dependencies\nnode_modules/\n\n# local\n.env\n";
  const result = added(original);
  assert.ok(result.text.startsWith(original));
  assert.match(
    result.added,
    /^# doggo-stack:start local-state.*\n\.doggo-stack\/local\/\n# doggo-stack:end local-state\n$/,
  );
  assert.equal(result.text, original + result.added);
});

test("a file with no newline at the end gets one before the block, and loses it again on removal", () => {
  const original = "node_modules/\n*.log";
  const result = added(original);
  assert.ok(result.text.startsWith("node_modules/\n*.log\n# doggo-stack:start"));
  assert.equal(removed(result.text, false, { text: result.added, replaced: result.replaced }).text, original);
  // The block says in its first line that it brought that line ending, so it can go even with no record.
  assert.match(result.added, /^\n# doggo-stack:start local-state \+eol /);
  const unrecorded = removed(result.text);
  assert.equal(unrecorded.text, original);
  assert.equal(unrecorded.exact, true);
  // A file that ended with a line ending of its own keeps it, and its block does not claim one.
  assert.ok(!added("a\n").added.includes("+eol"));
  assert.equal(removed(added("a\n").text).text, "a\n");
});

test("when the file does not exist it is created with only the block", () => {
  const result = added(null);
  assert.equal(result.text, result.added);
  assert.equal(removed(result.text, true).text, null, "and removed again when nothing else is in it");
});

test("a file DOGGO Stack created is kept when the user added to it", () => {
  const extended = `${added(null).text}node_modules/\n`;
  assert.equal(removed(extended, true).text, "node_modules/\n");
});

test("adding it again changes nothing", () => {
  assert.equal(merge(added("a\n").text, op).status, "present");
});

test("windows line endings are kept", () => {
  const original = "node_modules/\r\n.env\r\n";
  const result = added(original);
  assert.ok(result.text.endsWith("# doggo-stack:end local-state\r\n"));
  assert.ok(!result.added.replaceAll("\r\n", "").includes("\n"), "every line ending in the block matches the file");
  assert.equal(removed(result.text).text, original);
});

test("a block the user changed is left in place", () => {
  const changed = added("a\n").text.replace(".doggo-stack/local/", ".doggo-stack/");
  assert.equal(merge(changed, op).status, "modified");
  assert.equal(unmerge(changed, op, { created: false }).status, "modified");
});

test("a block that is already gone is reported as missing", () => {
  assert.equal(unmerge("node_modules/\n", op, { created: false }).status, "missing");
});

test("removal works when the user added lines after the block", () => {
  const result = added("a\n");
  const later = `${result.text}b\n`;
  assert.equal(removed(later, false, { text: result.added, replaced: result.replaced }).text, "a\nb\n");
  assert.equal(removed(later).text, "a\nb\n");
});

test("a line the user added after the block stays on a line of its own when the block brought the line ending", () => {
  const result = added("node_modules/\n*.log");
  const later = `${result.text}dist/\n`;
  const back = removed(later, false, { text: result.added, replaced: result.replaced });
  assert.equal(back.text, "node_modules/\n*.log\ndist/\n");
});

test("with no record, the line ending the block brought stays when the user added lines after it", () => {
  const later = `${added("node_modules/\n*.log").text}dist/\n`;
  assert.equal(removed(later).text, "node_modules/\n*.log\ndist/\n");
});
