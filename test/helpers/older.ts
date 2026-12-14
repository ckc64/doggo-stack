// A project that an older DOGGO Stack set up, for the tests of `update`. It is an install of this version, taken back:
// some of its files as that version had them, on record as its own, and some not there yet.
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { hashContent } from "../../src/core/hash.ts";
import type { Manifest } from "../../src/core/manifest.ts";
import { bundle } from "./cli.ts";
import { type FixtureName, writeFiles } from "./fixtures.ts";
import { installedRepo, MANIFEST, RUNTIME, readManifestFile, SKILL } from "./install.ts";

export const OLDER = "0.0.0-alpha.1";

export interface OlderOptions {
  // Files as the older version shipped them, by path.
  shipped?: Record<string, string>;
  // Files that the older version did not ship.
  unknown?: string[];
}

// The runtime as the older version had it: this one, saying that it is that version.
export function olderRuntime(): string {
  const now = readFileSync(bundle, "utf8");
  const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const parts = now.split(`return "${version}";`);
  assert.equal(parts.length, 2, "the bundle says its version once");
  return parts.join(`return "${OLDER}";`);
}

export function writeManifest(root: string, manifest: Manifest): void {
  writeFiles(root, { [MANIFEST]: `${JSON.stringify(manifest, null, 2)}\n` });
}

// Takes an install back to the older version.
export function makeOlder(root: string, options: OlderOptions = {}): void {
  const shipped = options.shipped ?? {
    [RUNTIME]: olderRuntime(),
    [SKILL]: "The skill of an older version.\n",
  };
  const manifest = readManifestFile(root);
  manifest.runtime = OLDER;
  for (const [path, text] of Object.entries(shipped)) {
    const entry = manifest.entries.find((item) => item.path === path);
    assert.ok(entry && entry.class !== "merged", `${path} is not a file on record`);
    entry.hash = hashContent(text);
    writeFiles(root, { [path]: text });
  }
  for (const path of options.unknown ?? []) {
    assert.ok(manifest.entries.some((item) => item.path === path));
    rmSync(join(root, path));
    manifest.entries = manifest.entries.filter((item) => item.path !== path);
  }
  writeManifest(root, manifest);
}

export function olderRepo(
  name: FixtureName,
  t: Parameters<typeof installedRepo>[1],
  options: OlderOptions = {},
): string {
  const root = installedRepo(name, t);
  makeOlder(root, options);
  return root;
}
