// The first pre-release, as it was built from its tag, for the tests of an update between two real builds (S-052).
// test/releases/README.md says how it was made.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { gunzipSync } from "node:zlib";
import { folder } from "./copies.ts";

export const FIRST = "0.1.0-alpha.1";
export const VERSION = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"))
  .version as string;

// The SHA-256 of the file as it was built, as shasum gives it.
const HASH = "0e9d9410a4913199bdcd7d7738822160bf2ef8b15f98bea885acc6019d3c83e3";

// It as npx would have fetched it, in a folder outside any project.
export function firstRelease(t: TestContext): string {
  const packed = readFileSync(new URL(`../releases/doggo-stack-${FIRST}.mjs.gz`, import.meta.url));
  const bundle = gunzipSync(packed);
  assert.equal(
    createHash("sha256").update(bundle).digest("hex"),
    HASH,
    "the kept build is the one that was made from the tag",
  );
  const path = join(folder(t), "doggo-stack.mjs");
  writeFileSync(path, bundle);
  return path;
}
