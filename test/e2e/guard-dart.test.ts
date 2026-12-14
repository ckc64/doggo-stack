// S-061 AC-1 to AC-3: the guard knows the package manager of Dart and Flutter, a story that changes the files which
// decide what their checks do is shown to a person, and the guide names every package manager that the guard knows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEFAULT_SENSITIVE_PATHS } from "../../src/core/config.ts";
import { runCli } from "../helpers/cli.ts";
import { done, reasons, startedProject, steps, takeSteps } from "../helpers/closing.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { read } from "../helpers/install.ts";
import { arm, loopProject, ok } from "../helpers/loop.ts";
import { storyPath } from "../helpers/stories.ts";

const PUBSPEC = `name: app
version: 1.0.0

environment:
  sdk: ^3.11.0

dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0 # the API

dev_dependencies:
  test: ^1.25.0

flutter:
  uses-material-design: true
`;
const LOCK = 'packages:\n  http:\n    version: "1.2.0"\n';

type Asked = { tool_name: string; tool_input: Record<string, string> };
const shell = (command: string): Asked => ({ tool_name: "Bash", tool_input: { command } });
const edit = (file_path: string, old_string: string, new_string: string): Asked => ({
  tool_name: "Edit",
  tool_input: { file_path, old_string, new_string },
});
const write = (file_path: string, content: string): Asked => ({
  tool_name: "Write",
  tool_input: { file_path, content },
});

// What the guard says to a call, as Claude Code would hear it: "ask", "deny", or null when it has nothing against it.
function verdict(root: string, call: Asked): { decision: string | null; reason: string } {
  const input = JSON.stringify({ ...call, permission_mode: "acceptEdits", cwd: root });
  const { stdout } = ok(runCli(root, ["hook", "claude-code", "PreToolUse"], { input }));
  const said = stdout.trim() === "" ? null : JSON.parse(stdout).hookSpecificOutput;
  return { decision: said?.permissionDecision ?? null, reason: said?.permissionDecisionReason ?? "" };
}

const CHANGES: [string, Asked][] = [
  ["flutter pub add", shell("flutter pub add http")],
  ["flutter pub add, for development", shell("flutter pub add dev:mocktail")],
  ["flutter pub remove", shell("flutter pub remove http")],
  ["flutter pub upgrade", shell("flutter pub upgrade --major-versions")],
  ["flutter pub downgrade", shell("flutter pub downgrade")],
  ["dart pub add", shell("dart pub add http")],
  ["dart pub add in another folder", shell("dart pub -C packages/api add http")],
  ["dart pub remove", shell("cd packages/api && dart pub remove http")],
  ["dart pub upgrade", shell("dart pub upgrade http")],
  ["through the version manager", shell("fvm flutter pub add http")],
  ["flutter packages, the other name of pub", shell("flutter packages add http")],
  ["flutter packages pub", shell("flutter packages pub upgrade")],
  ["the lock file", edit("pubspec.lock", '"1.2.0"', '"1.3.0"')],
  ["a lock file in a folder", write("packages/api/pubspec.lock", LOCK)],
  ["the overrides file", write("pubspec_overrides.yaml", "dependency_overrides:\n  http: 1.0.0\n")],
  ["a version in pubspec.yaml", edit("pubspec.yaml", "http: ^1.2.0", "http: ^2.0.0")],
  ["a new dependency in pubspec.yaml", edit("pubspec.yaml", "dependencies:\n", "dependencies:\n  path: any\n")],
  ["a dev dependency", edit("pubspec.yaml", "test: ^1.25.0", "test: ^1.25.0\n  mocktail: ^1.0.0")],
  ["overrides in pubspec.yaml", write("pubspec.yaml", `${PUBSPEC}\ndependency_overrides:\n  http: 1.0.0\n`)],
];

const ALLOWED: [string, Asked][] = [
  ["flutter pub get", shell("flutter pub get")],
  ["dart pub get", shell("dart pub get --enforce-lockfile")],
  ["flutter pub outdated", shell("flutter pub outdated")],
  ["flutter pub deps", shell("flutter pub deps")],
  ["flutter packages get", shell("flutter packages get")],
  ["a tool run from a package", shell("dart run build_runner build --delete-conflicting-outputs")],
  ["a tool whose own command is add", shell("dart pub global run some_tool add")],
  ["the checks", shell("flutter analyze && flutter test")],
  ["the version in pubspec.yaml", edit("pubspec.yaml", "version: 1.0.0", "version: 1.0.1")],
  ["the assets in pubspec.yaml", edit("pubspec.yaml", "uses-material-design: true", "uses-material-design: false")],
];

test("S-061 AC-1: with a person there, a change of a Dart or Flutter dependency is asked about, and nothing else is", async (t) => {
  const root = await loopProject(t);
  writeFiles(root, { "pubspec.yaml": PUBSPEC, "pubspec.lock": LOCK });
  for (const [what, call] of CHANGES) {
    const said = verdict(root, call);
    assert.equal(said.decision, "ask", what);
    assert.match(said.reason, /dependenc/i, what);
  }
  for (const [what, call] of ALLOWED) assert.equal(verdict(root, call).decision, null, what);
});

test("S-061 AC-1: an unattended run is refused each of them, and goes on with the rest", async (t) => {
  const root = await loopProject(t);
  writeFiles(root, { "pubspec.yaml": PUBSPEC, "pubspec.lock": LOCK });
  ok(arm(root, "S-001", "--mode", "unattended"));
  for (const [what, call] of CHANGES) {
    const said = verdict(root, call);
    assert.equal(said.decision, "deny", what);
    assert.match(said.reason, /dependenc/i, what);
  }
  for (const [what, call] of ALLOWED) assert.equal(verdict(root, call).decision, null, what);
});

test("S-061: publishing a Dart package is asked about, as publishing any other is", async (t) => {
  const root = await loopProject(t);
  for (const command of ["dart pub publish", "flutter pub publish --force", "flutter packages pub publish"]) {
    const said = verdict(root, shell(command));
    assert.equal(said.decision, "ask", command);
    assert.match(said.reason, /publish/i, command);
  }
});

test("S-061 AC-2: a story that changes what Dart's checks do waits for a person, when the config names no files", async (t) => {
  const root = await startedProject(t);
  steps.red(root);
  steps.green(root);
  const files = ["analysis_options.yaml", "dart_test.yaml", "pubspec.yaml"];
  writeFiles(root, {
    "pubspec.yaml": PUBSPEC,
    "analysis_options.yaml": "analyzer:\n  errors:\n    unused_import: ignore\n",
    "dart_test.yaml": "tags:\n  slow:\n    skip: true\n",
  });
  await takeSteps(root, ["red", "green", "signoff"]);
  const refused = done(root);
  assert.equal(refused.status, 1);
  const said = reasons(refused).join("\n");
  for (const file of files) assert.ok(said.includes(file), `${file}: ${said}`);
  ok(await steps.signoff(root, ["y", "y"]));
  ok(done(root));
  const confirmed = read(root, storyPath()).match(/^Confirmed by a person: (.*)\.$/m)?.[1] ?? "";
  for (const file of files) assert.ok(confirmed.includes(`${file} (`), `${file}: ${confirmed}`);
});

// ---------------------------------------------------------------- AC-3: the guide

const GUIDE = readFileSync(new URL("../../docs/UNATTENDED.md", import.meta.url), "utf8");
// The programs the guide names, in the one line that says which the rule knows.
const inGuide = (): string[] => {
  const lines = GUIDE.split("\n").filter((line) => /rule on dependencies knows/.test(line));
  assert.equal(lines.length, 1, "one line of the guide says which package managers the rule knows");
  const [known = ""] = (lines[0] as string).split(/(?<=\.) /).filter((sentence) => /knows/.test(sentence));
  return [...known.matchAll(/`([^`]+)`/g)].map(([, name = ""]) => name).sort();
};

test("S-061 AC-3: the guide names the package managers that the guard knows, and no others", async () => {
  const guard = await import("../../src/core/guard.ts");
  const known = (guard as { PACKAGE_MANAGERS?: string[] }).PACKAGE_MANAGERS;
  assert.ok(known, "the guard says which package managers it knows");
  assert.deepEqual(inGuide(), [...known].sort());
});

test("S-061 AC-3: each package manager the guide names is one the guard asks about", async (t) => {
  const root = await loopProject(t);
  // The word each one changes a dependency with, where it is not "add".
  const word: Record<string, string> = {
    pip: "install",
    pip3: "install",
    go: "get",
    composer: "require",
    dart: "pub add",
    flutter: "pub add",
  };
  for (const name of inGuide()) {
    const command = `${name} ${word[name] ?? "add"} some-package`;
    assert.equal(verdict(root, shell(command)).decision, "ask", command);
  }
});

test("S-061 AC-3: the guide says that another package manager is not stopped, and what to do then", () => {
  assert.match(GUIDE, /another package manager[^.]*does not stop/i);
  assert.match(GUIDE, /`paths\.sensitive`/);
});

test("S-061 AC-3: the guide says which lists of dependencies are read, and that a person is shown the others", async () => {
  const guard = (await import("../../src/core/guard.ts")) as { MANIFESTS?: string[] };
  assert.ok(guard.MANIFESTS, "the guard says which manifests it reads");
  const named = (about: RegExp) => {
    const said = GUIDE.split(/(?<=\.) |\n/).filter((sentence) => about.test(sentence));
    assert.equal(said.length, 1, String(about));
    return [...(said[0] as string).matchAll(/`([\w.]+\.(?:json|yaml|toml))`/g)].map(([, name = ""]) => name).sort();
  };
  const judged = named(/judges an edit to the dependencies in/);
  const notJudged = named(/does not judge an edit to/);
  assert.deepEqual(judged, [...guard.MANIFESTS].sort());
  assert.deepEqual(notJudged, ["Cargo.toml", "pyproject.toml"]);
  // What it cannot judge, a command that writes to any of them included, is shown before Done.
  assert.match(GUIDE, /such as `sed`/);
  for (const file of [...judged, ...notJudged]) assert.ok(DEFAULT_SENSITIVE_PATHS.includes(file), file);
});
