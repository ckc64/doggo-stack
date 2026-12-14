// S-001: the package is safe to hand to `npx`. No dependencies, no install scripts, private until released.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

test("the package is private, so an accidental publish fails", () => {
  assert.equal(pkg.private, true);
});

test("the package declares no runtime dependencies", () => {
  assert.deepEqual(pkg.dependencies ?? {}, {});
  assert.deepEqual(pkg.optionalDependencies ?? {}, {});
  assert.deepEqual(pkg.peerDependencies ?? {}, {});
});

test("the package has no install scripts", () => {
  for (const name of ["preinstall", "install", "postinstall", "prepare"]) {
    assert.equal(pkg.scripts?.[name], undefined, `script "${name}" would run on install`);
  }
});

test("the package is an ES module for Node 22 or later with one command", () => {
  assert.equal(pkg.type, "module");
  assert.equal(pkg.engines.node, ">=22");
  assert.deepEqual(pkg.bin, { "doggo-stack": "dist/doggo-stack.mjs" });
  assert.deepEqual(pkg.files, ["dist", "content"]);
});

test("the packed tarball holds only dist and content", () => {
  const json = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [report] = JSON.parse(json) as [{ files: { path: string }[] }];
  const paths = report.files.map((f) => f.path);
  // npm always adds these three when they exist.
  const always = new Set(["package.json", "README.md", "LICENSE"]);
  const stray = paths.filter((p) => !always.has(p) && !p.startsWith("dist/") && !p.startsWith("content/"));
  assert.deepEqual(stray, []);
  assert.ok(paths.includes("dist/doggo-stack.mjs"), "the bundled runtime is in the tarball");
});
