// Copies of DOGGO Stack of other versions than the one under test, for the tests of the handover (S-048).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { hashContent } from "../../src/core/hash.ts";
import { bundle } from "./cli.ts";
import { writeFiles } from "./fixtures.ts";
import { RUNTIME, readManifestFile } from "./install.ts";
import { writeManifest } from "./older.ts";

// The file a copy made here adds a line to each time it runs, by its version.
export const RAN = "DOGGO_STACK_TEST_RAN";

// This build, saying that it is another version, and noting each run of it.
export function copyOf(version: string): string {
  const now = readFileSync(bundle, "utf8");
  const own = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version as string;
  const parts = now.split(`return "${own}";`);
  assert.equal(parts.length, 2, "the bundle says its version once");
  return (
    `${parts.join(`return "${version}";`)}\n` +
    'import { appendFileSync as noteRun } from "node:fs";\n' +
    `if (process.env.${RAN}) noteRun(process.env.${RAN}, "${version}\\n");\n`
  );
}

// A folder outside any project, where npx would keep what it fetched.
export function folder(t: TestContext): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "doggo-stack-copy-")));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

// A copy of that version, as npx would have fetched it.
export function fetched(t: TestContext, version: string): string {
  const path = join(folder(t), "doggo-stack.mjs");
  writeFileSync(path, copyOf(version));
  return path;
}

// Gives an installed project another version's runtime, on record as its own. With `text`, that is the runtime.
export function pinVersion(root: string, version: string, text = copyOf(version)): void {
  writeFiles(root, { [RUNTIME]: text });
  const manifest = readManifestFile(root);
  manifest.runtime = version;
  for (const entry of manifest.entries)
    if (entry.path === RUNTIME && entry.class === "managed") entry.hash = hashContent(text);
  writeManifest(root, manifest);
}
