// S-045: DOGGO Stack is set up in its own repository. The checks run on a copy of the working tree, never on the
// repository itself: a loop that is running here runs these tests too, and they must not touch its state or its lock.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../../src/core/config.ts";
import { CONFIG, RUNTIME } from "../helpers/install.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const BIOME = join(REPO, "node_modules/@biomejs/biome/bin/biome");
const text = (path: string) => readFileSync(join(REPO, path), "utf8").replace(/\r\n/g, "\n");

// Every file git tracks or would track, as it is now, in a repository of its own.
function copyOfThisRepo(t: TestContext): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "doggo-own-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const listed = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: REPO, encoding: "utf8" });
  for (const path of listed.split("\0").filter((name) => name && existsSync(join(REPO, name)))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(REPO, path), join(root, path));
  }
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  return root;
}

const run = (root: string, ...args: string[]) =>
  spawnSync(process.execPath, [join(root, RUNTIME), ...args], { cwd: root, encoding: "utf8" });

test("S-045 AC-1: the install in this repository is healthy, and every story in it is read", (t) => {
  const root = copyOfThisRepo(t);
  const doctor = run(root, "doctor");
  assert.equal(doctor.status, 0, doctor.stdout + doctor.stderr);
  assert.match(doctor.stdout, /The install is healthy\./);
  const status = run(root, "status", "--json");
  assert.equal(status.status, 0, status.stderr);
  const read = (JSON.parse(status.stdout) as { stories: { id: string }[] }).stories.map((story) => story.id).sort();
  const files = readdirSync(join(REPO, "docs/stories")).filter((name) => /^S-\d{3,}-.*\.md$/.test(name));
  assert.deepEqual(read, files.map((name) => name.slice(0, 5)).sort());
});

test("S-045 AC-2: the gates are the repository's own type check, linter and tests", () => {
  const scripts = (JSON.parse(text("package.json")) as { scripts: Record<string, string> }).scripts;
  const gates = parseConfig(text(CONFIG)).gates ?? [];
  assert.deepEqual(
    gates.map((gate) => [gate.name, gate.command]),
    [
      ["typecheck", "npm run typecheck"],
      ["lint", "npm run lint"],
      ["test", "npm test"],
    ],
  );
  // A story's own tests run alone: `npm test` names every test file itself, so the files go to a script that does not.
  assert.equal(gates[2]?.files, "npm run test:files -- {files}");
  assert.doesNotMatch(scripts["test:files"] ?? "", /\.test\.ts/);
});

test("S-045 AC-2: the linter and the formatter leave the installed files alone", (t) => {
  const root = copyOfThisRepo(t);
  const formatted = spawnSync(process.execPath, [BIOME, "check", "--write", "."], { cwd: root, encoding: "utf8" });
  assert.equal(formatted.status, 0, formatted.stdout + formatted.stderr);
  const doctor = run(root, "doctor");
  assert.match(doctor.stdout, /The install is healthy\./, doctor.stdout);
});

test("S-045 AC-3: the published package holds the bundle, the content, the licence and the README, and no install", (t) => {
  const root = copyOfThisRepo(t);
  // Through the shell, since npm is a script on Windows. The line is fixed.
  const packed = spawnSync("npm pack --dry-run --json --ignore-scripts", { cwd: root, encoding: "utf8", shell: true });
  assert.equal(packed.status, 0, packed.stderr);
  const [found] = JSON.parse(packed.stdout) as { files: { path: string }[] }[];
  const paths = (found?.files ?? []).map((file) => file.path);
  assert.ok(paths.includes("content/rules/doggo-stack.md"), paths.join(", "));
  for (const path of paths) assert.match(path, /^(dist\/|content\/|package\.json$|LICENSE$|README\.md$)/);
});

test("S-045 AC-4: the friction list has an outcome for each entry, and starts with what drafting M4 found", () => {
  const rows = text("docs/FRICTION.md")
    .split("\n")
    .filter((line) => /^\| F-\d+ \|/.test(line))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  assert.deepEqual(
    rows.map((row) => row[0]),
    rows.map((_, index) => `F-${String(index + 1).padStart(2, "0")}`),
  );
  for (const row of rows) {
    assert.equal(row.length, 5, row.join(" | "));
    assert.match(row[1] ?? "", /^\d{4}-\d{2}-\d{2}$/, row[0]);
    assert.ok(row[2] && row[3], row[0]);
    assert.match(row[4] ?? "", /^(Fixed|Story|Deferred|Open): \S/, row[0]);
  }
  for (const story of ["S-046", "S-047", "S-048", "S-050"])
    assert.ok(
      rows.some((row) => row[4]?.includes(story)),
      `no entry leads to ${story}`,
    );
});
