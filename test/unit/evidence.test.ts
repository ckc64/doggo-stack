// S-012: the local evidence store. Evidence counts only on the content, the checks and the spec it was recorded with.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  type Bindings,
  bindingsNow,
  type Checkpoint,
  checkpointChange,
  countsAsPass,
  type Evidence,
  type EvidenceRead,
  evidenceChange,
  localRecords,
  readCheckpoint,
  readEvidence,
} from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { applyTransaction, type FileChange, withProject } from "../../src/core/fsx.ts";
import { parseStory, specHash } from "../../src/core/story.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";

const hash = (char: string) => `sha256:${char.repeat(64)}`;
const bindings: Bindings = { fingerprint: hash("a"), gates: hash("b"), spec: hash("c") };

const gateRun = (overrides: Partial<Evidence> = {}): Evidence => ({
  kind: "gate",
  story: "S-012",
  bindings,
  outcome: "pass",
  at: "2026-12-10T15:00:00.000Z",
  detail: { checks: [{ name: "test", exit: 0 }] },
  ...overrides,
});

function record(root: string, ...changes: FileChange[]): string[] {
  return withProject(root, "test", () => applyTransaction(root, "test", { writes: changes }));
}

// ---------------------------------------------------------------- AC-5

test("AC-5: evidence and checkpoints are kept under .doggo-stack/local/, written in one transaction", (t) => {
  const root = makeRepo("empty", t);
  const checkpoint: Checkpoint = {
    story: "S-012",
    phase: "start",
    start: { fingerprint: hash("d"), files: new Map([["src/a.js", hash("e")]]), at: "2026-12-10T14:00:00.000Z" },
    blocked: { reason: "The API key is missing.", do: "Add it to .env.", at: "2026-12-10T15:00:00.000Z" },
  };
  const written = record(
    root,
    evidenceChange(gateRun()),
    evidenceChange(gateRun({ kind: "baseline", story: null, bindings: { ...bindings, spec: null } })),
    checkpointChange(checkpoint),
  );
  assert.deepEqual(written, [
    ".doggo-stack/local/evidence/S-012/gate.json",
    ".doggo-stack/local/evidence/project/baseline.json",
    ".doggo-stack/local/checkpoints/S-012.json",
  ]);
  assert.deepEqual(readCheckpoint(root, "S-012"), { state: "ok", checkpoint });
  assert.deepEqual(readEvidence(root, "S-012", "gate", bindings), { state: "current", evidence: gateRun() });
});

test("AC-5: each evidence record carries the fingerprint, the gate settings hash and the spec hash", (t) => {
  const root = makeRepo("empty", t);
  record(root, evidenceChange(gateRun()));
  const saved = JSON.parse(readFileSync(join(root, ".doggo-stack/local/evidence/S-012/gate.json"), "utf8"));
  assert.deepEqual(saved.bindings, { fingerprint: hash("a"), gates: hash("b"), spec: hash("c") });
  // Evidence without all three cannot be recorded at all.
  const { spec: _spec, ...noSpec } = bindings;
  for (const wrong of [
    { ...bindings, fingerprint: "sha256:short" },
    { ...bindings, gates: "" },
    noSpec as Bindings,
    { ...bindings, spec: null },
  ])
    assert.throws(() => evidenceChange(gateRun({ bindings: wrong })), /cannot record this evidence/);
  // Evidence about the project as a whole binds no spec.
  assert.throws(() => evidenceChange(gateRun({ story: null })), /binds a spec/);
});

test("AC-5: the store never writes by itself, so every write goes through the transaction of S-003", () => {
  const writers =
    /\b(writeFileSync|appendFileSync|mkdirSync|rmSync|rmdirSync|unlinkSync|renameSync|copyFileSync|createWriteStream)\s*\(/;
  for (const file of ["evidence.ts", "fingerprint.ts"]) {
    const source = readFileSync(fileURLToPath(new URL(`../../src/core/${file}`, import.meta.url)), "utf8");
    assert.ok(!writers.test(source), `${file} calls something that writes`);
  }
});

test("AC-5: the bindings now come from the fingerprint, the config's gates and the story's spec", (t) => {
  const root = makeRepo("empty", t);
  writeFiles(root, {
    ".doggo-stack/config.json": JSON.stringify({ schema: 1, gates: [{ name: "test", command: "npm test" }] }),
  });
  const story = parseStory(storyText(), "S-012.md");
  const { fingerprint } = takeFingerprint(root);
  const now = bindingsNow(root, fingerprint, story);
  assert.equal(now.fingerprint, fingerprint);
  assert.equal(now.spec, specHash(story));
  writeFiles(root, {
    ".doggo-stack/config.json": JSON.stringify({ schema: 1, gates: [{ name: "test", command: "npm t" }] }),
  });
  assert.notEqual(bindingsNow(root, fingerprint, story).gates, now.gates, "the gate settings are in it");
  assert.equal(bindingsNow(root, fingerprint, null).spec, null);
});

// ---------------------------------------------------------------- AC-6

const notAPass = (read: EvidenceRead) => assert.equal(countsAsPass(read), false, JSON.stringify(read));

test("AC-6: current evidence of a pass counts, and a failure does not", (t) => {
  const root = makeRepo("empty", t);
  record(root, evidenceChange(gateRun()), evidenceChange(gateRun({ kind: "red", outcome: "fail" })));
  assert.equal(countsAsPass(readEvidence(root, "S-012", "gate", bindings)), true);
  notAPass(readEvidence(root, "S-012", "red", bindings));
});

test("AC-6: evidence whose bindings no longer match reads as stale, and names what changed", (t) => {
  const root = makeRepo("empty", t);
  record(root, evidenceChange(gateRun()));
  for (const [name, value] of [
    ["fingerprint", hash("1")],
    ["gates", hash("2")],
    ["spec", hash("3")],
  ] as const) {
    const read = readEvidence(root, "S-012", "gate", { ...bindings, [name]: value });
    assert.equal(read.state, "stale");
    assert.deepEqual(read.state === "stale" && read.changed, [name]);
    notAPass(read);
  }
  const all = readEvidence(root, "S-012", "gate", { fingerprint: hash("1"), gates: hash("2"), spec: hash("3") });
  assert.deepEqual(all.state === "stale" && all.changed, ["fingerprint", "gates", "spec"]);
});

test("AC-6: absent evidence reads as missing", (t) => {
  const root = makeRepo("empty", t);
  const read = readEvidence(root, "S-012", "gate", bindings);
  assert.deepEqual(read, { state: "missing" });
  notAPass(read);
  assert.deepEqual(readCheckpoint(root, "S-012"), { state: "missing" });
});

const path = ".doggo-stack/local/evidence/S-012/gate.json";
const good = () => JSON.parse(evidenceChange(gateRun()).content as string);

const damaged: [string, () => string][] = [
  ["empty", () => ""],
  ["not JSON", () => '{ "schema": 1, '],
  ["a list", () => "[]"],
  ["of a newer schema", () => JSON.stringify({ ...good(), schema: 2 })],
  ["with a field DOGGO Stack does not write", () => JSON.stringify({ ...good(), verified: true })],
  ["without its bindings", () => JSON.stringify({ ...good(), bindings: undefined })],
  ["with a binding that is not a hash", () => JSON.stringify({ ...good(), bindings: { ...bindings, gates: "x" } })],
  ["without a spec, for a story", () => JSON.stringify({ ...good(), bindings: { ...bindings, spec: null } })],
  ["filed under another story", () => JSON.stringify({ ...good(), story: "S-013" })],
  ["of another kind than its name", () => JSON.stringify({ ...good(), kind: "red" })],
  ["with an outcome that is not pass or fail", () => JSON.stringify({ ...good(), outcome: "passed" })],
  ["with a time that is not a timestamp", () => JSON.stringify({ ...good(), at: "yesterday" })],
  ["with a detail that is not an object", () => JSON.stringify({ ...good(), detail: "ok" })],
];

for (const [what, text] of damaged) {
  test(`AC-6: a record ${what} reads as unreadable, even when it says pass`, (t) => {
    const root = makeRepo("empty", t);
    writeFiles(root, { [path]: text() });
    const read = readEvidence(root, "S-012", "gate", bindings);
    assert.equal(read.state, "unreadable", JSON.stringify(read));
    notAPass(read);
  });
}

test("AC-6: a folder or a link where a record should be reads as unreadable", (t) => {
  const root = makeRepo("empty", t);
  mkdirSync(join(root, path), { recursive: true });
  notAPass(readEvidence(root, "S-012", "gate", bindings));
  assert.equal(readEvidence(root, "S-012", "gate", bindings).state, "unreadable");
  if (process.platform === "win32") return;
  rmSync(join(root, path), { recursive: true });
  writeFiles(root, { "elsewhere.json": evidenceChange(gateRun()).content as string });
  symlinkSync(join(root, "elsewhere.json"), join(root, path));
  assert.equal(readEvidence(root, "S-012", "gate", bindings).state, "unreadable");
});

test("AC-6: a damaged checkpoint reads as unreadable, and is never taken for a fresh start", (t) => {
  const root = makeRepo("empty", t);
  const at = ".doggo-stack/local/checkpoints/S-012.json";
  const start = { fingerprint: hash("d"), files: { "a.js": hash("e") }, at: "2026-12-10T14:00:00.000Z" };
  const blocked = { reason: "Why.", do: "What.", at: "2026-12-10T15:00:00.000Z" };
  const good = { schema: 1, story: "S-012", phase: "start", start, blocked };
  // The good one reads, so each case below is unreadable for its own fault alone.
  writeFiles(root, { [at]: JSON.stringify(good) });
  assert.equal(readCheckpoint(root, "S-012").state, "ok");
  for (const text of [
    "{",
    JSON.stringify({ ...good, story: "S-013" }),
    JSON.stringify({ schema: 1, story: "S-012" }),
    JSON.stringify({ ...good, start: { ...start, files: { "a.js": "x" } } }),
    JSON.stringify({ ...good, start: { ...start, fingerprint: undefined } }),
    // A phase without a start, a start without a phase, and a phase DOGGO Stack does not record.
    JSON.stringify({ ...good, start: null }),
    JSON.stringify({ ...good, phase: null }),
    JSON.stringify({ ...good, phase: "red" }),
    // A blocker that lacks a part, has an empty or a second line, runs too long, or has no time.
    JSON.stringify({ ...good, blocked: { reason: "Why.", at: blocked.at } }),
    JSON.stringify({ ...good, blocked: { ...blocked, do: " " } }),
    JSON.stringify({ ...good, blocked: { ...blocked, reason: "Why.\nAnd more." } }),
    JSON.stringify({ ...good, blocked: { ...blocked, do: "x".repeat(501) } }),
    JSON.stringify({ ...good, blocked: { ...blocked, at: "today" } }),
    JSON.stringify({ ...good, blocked: "Why." }),
  ]) {
    writeFiles(root, { [at]: text });
    assert.equal(readCheckpoint(root, "S-012").state, "unreadable", text);
  }
});

// ---------------------------------------------------------------- the spec hash the evidence carries

function storyText(edit: (lines: string[]) => string[] = (lines) => lines): string {
  return edit([
    "---",
    "id: S-012",
    'title: "The fingerprint"',
    "type: feature",
    "feature: ledger",
    "after: [S-011]",
    "priority: 1",
    "points: 3",
    "tests: [test/unit/fingerprint.test.ts]",
    "status: Approved",
    "---",
    "",
    "## Story",
    "As a developer I want evidence tied to content.",
    "",
    "## Acceptance criteria",
    "| ID | Criterion | Verified by |",
    "|---|---|---|",
    "| AC-1 | The same content has the same fingerprint | test |",
    "| AC-2 | A person reads the output | manual |",
    "",
    "## Notes",
    "- A note.",
    "",
  ]).join("\n");
}

const specOf = (edit?: (lines: string[]) => string[]) => specHash(parseStory(storyText(edit), "S-012.md"));
const replace = (from: string, to: string) => (lines: string[]) => lines.map((line) => (line === from ? to : line));

test("the spec hash covers the criteria, their kinds and the story type", () => {
  const base = specOf();
  const changes = [
    replace("| AC-1 | The same content has the same fingerprint | test |", "| AC-1 | Any content | test |"),
    replace("| AC-2 | A person reads the output | manual |", "| AC-2 | A person reads the output | test |"),
    replace("| AC-2 | A person reads the output | manual |", "| AC-3 | A person reads the output | manual |"),
    replace("| AC-2 | A person reads the output | manual |", ""),
    replace("type: feature", "type: chore"),
  ];
  for (const change of changes) assert.notEqual(specOf(change), base);
});

test("the spec hash leaves out the title, the notes, the tests and the planning fields", () => {
  const base = specOf();
  const changes = [
    replace('title: "The fingerprint"', 'title: "Another title"'),
    replace("- A note.", "- Another note."),
    replace("As a developer I want evidence tied to content.", "As anyone."),
    replace("tests: [test/unit/fingerprint.test.ts]", "tests: []"),
    replace("after: [S-011]", "after: []"),
    replace("priority: 1", "priority: 2"),
    replace("feature: ledger", "feature: other"),
    replace("points: 3", "points: 5"),
    replace("status: Approved", "status: Draft"),
  ];
  for (const change of changes) assert.equal(specOf(change), base);
});

// ---------------------------------------------------------------- what uninstall takes out

test("the local records are listed by name, and nothing else in the local folder is", (t) => {
  const root = makeRepo("empty", t);
  record(
    root,
    evidenceChange(gateRun()),
    evidenceChange(gateRun({ kind: "baseline", story: null, bindings: { ...bindings, spec: null } })),
    checkpointChange({ story: "S-012", phase: null, start: null, blocked: null }),
    takeFingerprint(root).cache,
  );
  writeFiles(root, {
    ".doggo-stack/local/notes.txt": "someone's\n",
    ".doggo-stack/local/evidence/S-012/gate.log.bak": "x\n",
    ".doggo-stack/local/checkpoints/draft.json": "{}\n",
  });
  assert.deepEqual(localRecords(root).files, [
    ".doggo-stack/local/checkpoints/S-012.json",
    ".doggo-stack/local/evidence/S-012/gate.json",
    ".doggo-stack/local/evidence/project/baseline.json",
    ".doggo-stack/local/fingerprint.json",
  ]);
});
