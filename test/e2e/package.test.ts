// S-052 AC-1: the package that `npm pack` makes, installed from its file the way npx installs one, and used.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { bundle, type RunResult, runNode } from "../helpers/cli.ts";
import { folder } from "../helpers/copies.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { RUNTIME, readManifestFile } from "../helpers/install.ts";
import { ok } from "../helpers/loop.ts";
import { VERSION } from "../helpers/releases.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url));

// Through the shell, since npm is a script on Windows. Every part of the line is the test's own. The cache is a new
// folder and npm is offline, so nothing but the package's own file can be what is installed.
function npm(t: TestContext, cwd: string, line: string): string {
  const cache = join(folder(t), "cache");
  const env = { ...process.env, npm_config_cache: cache, npm_config_update_notifier: "false" };
  const result = spawnSync(`npm ${line}`, { cwd, env, encoding: "utf8", shell: true });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

// The command as npm links it under its name, which is what npx runs: the file starts itself, with no Node named.
function linked(home: string, cwd: string, args: string): RunResult {
  const line = `"${join(home, "node_modules/.bin/doggo-stack")}" ${args}`;
  const result = spawnSync(line, { cwd, encoding: "utf8", shell: true });
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr };
}

// The package, packed and then installed from its file into an empty folder. Gives the folder of the package.
function installedPackage(t: TestContext): { home: string; path: string } {
  const packed = folder(t);
  npm(t, REPO, `pack --pack-destination "${packed}"`);
  const [file, ...more] = readdirSync(packed);
  assert.deepEqual([file, more], [`doggo-stack-${VERSION}.tgz`, []]);
  const home = folder(t);
  writeFiles(home, { "package.json": '{ "name": "home", "private": true }\n' });
  npm(t, home, `install --offline --no-audit --no-fund "${join(packed, file as string)}"`);
  return { home, path: join(home, "node_modules/doggo-stack") };
}

test("S-052 AC-1: the packed package installs from its file with no network, and sets DOGGO Stack up on a clean fixture", (t) => {
  const { home, path } = installedPackage(t);
  assert.deepEqual(readFileSync(join(path, "dist/doggo-stack.mjs")), readFileSync(bundle), "it holds this build");

  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  ok(linked(home, root, "init --yes"));
  assert.equal(readManifestFile(root).runtime, VERSION);
  const pinned = join(root, RUNTIME);
  assert.deepEqual(readFileSync(pinned), readFileSync(bundle), "the project has the runtime that was packed");
  assert.match(ok(runNode(pinned, ["doctor"], root)).stdout, /The install is healthy\./);
  ok(runNode(pinned, ["uninstall", "--yes"], root));
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-052 AC-1: installing the package runs no script and brings nothing else with it", (t) => {
  const { home, path } = installedPackage(t);
  const meta = JSON.parse(readFileSync(join(path, "package.json"), "utf8")) as Record<string, unknown>;
  // npm runs these when a package is installed, from its file or from a git address.
  const run = ["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare", "prepublish", "prepack"];
  const scripts = Object.keys((meta.scripts ?? {}) as object);
  assert.deepEqual(
    scripts.filter((name) => run.includes(name)),
    [],
  );
  for (const kind of [
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
    "bundleDependencies",
    "bundledDependencies",
  ])
    assert.equal(meta[kind], undefined, kind);
  const installed = readdirSync(join(home, "node_modules")).filter((name) => !name.startsWith("."));
  assert.deepEqual(installed, ["doggo-stack"]);

  // It works on its own: copied away from everything it was installed with, and from this repository.
  const alone = folder(t);
  mkdirSync(join(alone, "dist"));
  writeFiles(alone, { "dist/doggo-stack.mjs": readFileSync(join(path, "dist/doggo-stack.mjs"), "utf8") });
  const version = ok(runNode(join(alone, "dist/doggo-stack.mjs"), ["--version"], alone));
  assert.equal(version.stdout.trim(), VERSION);
});
