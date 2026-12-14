// S-004: the manifest is the exact record of what DOGGO Stack put in a repo.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { withProject } from "../../src/core/fsx.ts";
import { hashContent } from "../../src/core/hash.ts";
import {
  commit,
  fileEntry,
  MANIFEST_PATH,
  MANIFEST_SCHEMA,
  type Manifest,
  ManifestError,
  mergedEntry,
  newManifest,
  readManifest,
  SchemaTooNewError,
  serializeManifest,
} from "../../src/core/manifest.ts";
import type { MergeOp } from "../../src/core/merge.ts";
import { version } from "../../src/core/version.ts";
import { CRASHED, runNode } from "../helpers/cli.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const child = fileURLToPath(new URL("../helpers/manifest-child.ts", import.meta.url));

type T = { after(fn: () => void): void };

function tempDir(t: T): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-manifest-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("two copies of a text file that differ only in line endings have the same hash", () => {
  assert.equal(hashContent("one\r\ntwo\r\n"), hashContent("one\ntwo\n"));
  assert.equal(hashContent(Buffer.from("one\r\ntwo\r\n")), hashContent("one\ntwo\n"));
  assert.notEqual(hashContent("one\ntwo\n"), hashContent("one\ntwo"));
  assert.match(hashContent("x"), /^sha256:[0-9a-f]{64}$/);
});

test("line endings are left alone in content that is not text", () => {
  const a = Buffer.from([0, 1, 13, 10, 2]);
  const b = Buffer.from([0, 1, 10, 2]);
  assert.notEqual(hashContent(a), hashContent(b));
});

test("a file entry records the path, the ownership class, a content hash and the adapter", () => {
  assert.deepEqual(fileEntry(".claude/rules/doggo-stack.md", "managed", "claude-code", "rules\n"), {
    path: ".claude/rules/doggo-stack.md",
    class: "managed",
    adapter: "claude-code",
    hash: hashContent("rules\n"),
  });
  assert.equal(fileEntry(".doggo-stack/config.json", "seeded", "core", "{}\n").class, "seeded");
});

const blockOp: MergeOp = { format: "block", id: "local-state", comment: "#", lines: [".doggo-stack/local/"] };

test("a merged entry records how to find the part again, the exact text that was added, and its hash", () => {
  const text = "\n# doggo-stack\n.doggo-stack/local/\n";
  const entry = mergedEntry(".gitignore", "core", false, [
    { id: "local-state", op: blockOp, text, replaced: "", depth: 0 },
  ]);
  assert.deepEqual(entry, {
    path: ".gitignore",
    class: "merged",
    adapter: "core",
    created: false,
    parts: [{ id: "local-state", op: blockOp, text, replaced: "", depth: 0, hash: hashContent(text) }],
  });
});

test("the manifest lists the folders the install made, so uninstall can take them away again", () => {
  const manifest = newManifest([fileEntry("b/c/x.md", "managed", "core", "x")], ["b/c", "b"]);
  assert.deepEqual(manifest.dirs, ["b", "b/c"]);
  assert.deepEqual(newManifest([]).dirs, []);
});

test("the manifest states its schema version and the runtime that wrote it", () => {
  const manifest = newManifest([fileEntry("b.md", "managed", "core", "b"), fileEntry("a.md", "managed", "core", "a")]);
  assert.equal(manifest.schema, MANIFEST_SCHEMA);
  assert.equal(manifest.runtime, version());
  const text = serializeManifest(manifest);
  assert.ok(text.endsWith("\n"));
  const parsed = JSON.parse(text) as Manifest;
  assert.deepEqual(
    parsed.entries.map((e) => e.path),
    ["a.md", "b.md"],
    "entries are stored in a stable order, so the file does not churn in git",
  );
});

test("a manifest survives a round trip to disk", (t) => {
  const root = tempDir(t);
  assert.equal(readManifest(root), null, "no manifest reads as null");
  const manifest = newManifest([
    fileEntry("a.md", "managed", "claude-code", "a"),
    mergedEntry(".gitignore", "core", true, [
      { id: "local-state", op: blockOp, text: ".doggo-stack/local/\n", replaced: "", depth: 0 },
    ]),
  ]);
  writeFiles(root, { [MANIFEST_PATH]: serializeManifest(manifest) });
  assert.deepEqual(readManifest(root), JSON.parse(serializeManifest(manifest)));
});

test("a runtime that meets a newer schema stops, and says what to do", (t) => {
  const root = tempDir(t);
  writeFiles(root, { [MANIFEST_PATH]: JSON.stringify({ schema: MANIFEST_SCHEMA + 1, runtime: "9.9.9", entries: [] }) });
  const before = snapshot(root);
  assert.throws(
    () => readManifest(root),
    (error: unknown) => {
      assert.ok(error instanceof SchemaTooNewError);
      assert.match(error.message, /9\.9\.9/);
      assert.match(error.message, /Nothing was changed/);
      return true;
    },
  );
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a manifest that cannot be understood is an error, not an empty install", (t) => {
  for (const bad of [
    "{ not json",
    "[]",
    '{"schema":"one","entries":[]}',
    '{"schema":1}',
    '{"schema":1,"entries":[{}]}',
  ]) {
    const root = tempDir(t);
    writeFiles(root, { [MANIFEST_PATH]: bad });
    assert.throws(() => readManifest(root), ManifestError, bad);
  }
});

test("a manifest that names a path outside the project or inside .git is refused", (t) => {
  const entry = (path: string) => ({ path, class: "managed", adapter: "core", hash: "sha256:x" });
  for (const manifest of [
    { entries: [entry("../outside.md")], dirs: [] },
    { entries: [entry("/etc/hosts")], dirs: [] },
    { entries: [entry(".git/config")], dirs: [] },
    { entries: [entry("a/../b.md")], dirs: [] },
    { entries: [], dirs: [".git/hooks"] },
    { entries: [], dirs: ["../up"] },
  ]) {
    const root = tempDir(t);
    writeFiles(root, { [MANIFEST_PATH]: JSON.stringify({ schema: MANIFEST_SCHEMA, runtime: "0.0.0", ...manifest }) });
    assert.throws(() => readManifest(root), ManifestError, JSON.stringify(manifest));
  }
});

test("commit writes the files and the manifest as one unit", (t) => {
  const root = tempDir(t);
  const manifest = newManifest([fileEntry("a.md", "managed", "core", "a\n")]);
  withProject(root, "init", () => commit(root, "init", { writes: [{ path: "a.md", content: "a\n" }] }, manifest));
  assert.equal(readFileSync(join(root, "a.md"), "utf8"), "a\n");
  assert.deepEqual(readManifest(root), manifest);
  withProject(root, "uninstall", () => commit(root, "uninstall", { removes: ["a.md"] }, null));
  assert.ok(!existsSync(join(root, ".doggo-stack")), "removing the manifest leaves no state folder");
});

// The invariant behind "the manifest is written last": whenever a manifest is on disk,
// every file it lists is on disk too, with the content it records. Checked at every crash point, before recovery.
function assertManifestIsTrue(root: string, label: string): void {
  const path = join(root, MANIFEST_PATH);
  if (!existsSync(path)) return;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  for (const entry of manifest.entries) {
    assert.ok(existsSync(join(root, entry.path)), `${label}: the manifest lists ${entry.path}, which is not there`);
    if (entry.class !== "merged") {
      assert.equal(
        hashContent(readFileSync(join(root, entry.path))),
        entry.hash,
        `${label}: ${entry.path} has other content`,
      );
    }
  }
}

for (const mode of ["install", "uninstall"] as const) {
  test(`an interrupted ${mode} never leaves a manifest that lists a file that is not there`, (t) => {
    let completed = false;
    for (let n = 0; n < 200 && !completed; n += 1) {
      const root = tempDir(t);
      if (mode === "uninstall") assert.equal(runNode(child, ["install"], root).status, 0);
      const result = runNode(child, [mode], root, { crashAfterWrites: n });
      completed = result.status === 0;
      if (!completed) assert.equal(result.status, CRASHED, result.stderr);
      assertManifestIsTrue(root, `${mode}, crash after ${n} writes`);
    }
    assert.ok(completed, "the loop reached an uninterrupted run");
  });
}
