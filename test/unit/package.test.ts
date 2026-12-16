// S-001: the package is safe to hand to `npx`. No dependencies, and no install scripts.
// S-063: what its page on npm says, what it holds, and what it runs on.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CAPABILITIES } from "../../src/adapters/claude-code/capabilities.ts";
import { compareVersions } from "../../src/core/version.ts";
import { worked, workflow } from "../helpers/workflows.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
// Read as Unix text: a Windows checkout has CRLF line endings.
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const pkg = JSON.parse(read("package.json"));
// The release lines of Node that are supported (TD-56, item 2).
const SUPPORTED = [22, 24, 26];
const PUBLIC = "https://github.com/ckc64/doggo-stack";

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
  assert.deepEqual(pkg.files, ["dist", "content", "CHANGELOG.md"]);
});

// ---------------------------------------------------------------- S-063

test("S-063 AC-1: package.json names the public repository, its home page and where to report a problem", () => {
  assert.deepEqual(pkg.repository, { type: "git", url: `git+${PUBLIC}.git` });
  assert.equal(pkg.homepage, `${PUBLIC}#readme`);
  assert.deepEqual(pkg.bugs, { url: `${PUBLIC}/issues` });
});

test("S-063 AC-2: the packed package holds the built CLI, content/, the README, the licence, the changelog and package.json, and nothing else", () => {
  const json = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [report] = JSON.parse(json) as [{ files: { path: string }[] }];
  const paths = report.files.map((f) => f.path).sort();
  assert.deepEqual(
    paths.filter((path) => !path.startsWith("content/")),
    ["CHANGELOG.md", "LICENSE", "README.md", "dist/doggo-stack.mjs", "package.json"],
  );
  // All of content/, and no file of it that git does not keep.
  const content = execFileSync("git", ["ls-files", "-z", "content"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((path) => path !== "")
    .sort();
  assert.deepEqual(
    paths.filter((path) => path.startsWith("content/")),
    content,
  );
  // npm runs these when a package is installed, from its file or from a git address.
  const run = ["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare", "prepublish", "prepack"];
  assert.deepEqual(
    Object.keys(pkg.scripts ?? {}).filter((name) => run.includes(name)),
    [],
  );
});

// The text under a heading of the README, down to the next heading.
function section(heading: string): string {
  const text = read("README.md");
  const at = text.indexOf(`\n## ${heading}\n`);
  assert.notEqual(at, -1, `the README has no heading "${heading}"`);
  const rest = text.slice(at + heading.length + 5);
  return rest.slice(0, rest.search(/\n#+ |$/));
}

test("S-063 AC-4: the README names the supported versions of Node, and the oldest Claude Code that doctor is content with", () => {
  const needs = section("What you need");
  const lines = `${SUPPORTED.slice(0, -1).join(", ")} and ${SUPPORTED.at(-1)}`;
  assert.ok(needs.includes(`Node ${lines}`), `the README names Node ${lines}`);
  assert.equal(pkg.engines.node, `>=${SUPPORTED[0]}`, "a newer version should work, and is not refused");
  // The newest version that a check of doctor needs, so that the README and doctor cannot disagree.
  const newest = CAPABILITIES.map((capability) => capability.since)
    .filter((since): since is string => since !== null)
    .sort(compareVersions)
    .at(-1);
  assert.ok(needs.includes(`Claude Code ${newest} or later`), `the README names Claude Code ${newest} or later`);
});

test("S-063 AC-5: CI runs each supported Node version, and a run started by hand here runs what the public repository runs", () => {
  const ci = workflow(root, "ci.yml");
  const { check, windows } = ci.jobs;
  assert.ok(check && windows);
  assert.ok("workflow_dispatch" in ci.on, "it can be started by hand");
  assert.deepEqual(check.strategy?.matrix.node, SUPPORTED);
  const runs = (isPrivate: boolean, event: string) => {
    const values = { "github.event.repository.private": isPrivate, "github.event_name": event };
    return { os: worked(check.strategy?.matrix.os as string, values), windows: worked(windows.if as string, values) };
  };
  const linux = { os: ["ubuntu-latest"], windows: false };
  const all = { os: ["ubuntu-latest", "macos-latest"], windows: true };
  // Here, Linux alone for each change, since macOS uses up the free minutes ten times as fast. All of it by hand.
  assert.deepEqual(runs(true, "pull_request"), linux);
  assert.deepEqual(runs(true, "push"), linux);
  assert.deepEqual(runs(true, "workflow_dispatch"), all);
  // In the public repository, all of it each time.
  for (const event of ["pull_request", "push", "workflow_dispatch"]) assert.deepEqual(runs(false, event), all, event);
});
