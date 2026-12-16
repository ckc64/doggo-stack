// The README (S-055): what it has to say, that what it names exists, and that it covers what tripped people in use.
// Whether it reads well is a person's to judge.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { MODE_RESULTS } from "../../src/adapters/claude-code/modes.ts";
import { USAGE } from "../../src/cli/main.ts";
import { desiredOps } from "../../src/core/bundle.ts";
import { DEFAULT_WORKSPACE, LOOP_DEFAULTS } from "../../src/core/config.ts";
import { loadContent } from "../../src/core/content.ts";
import { cliSurface, commandProblems, namedCommands } from "../helpers/content-checks.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
// Read as Unix text: a Windows checkout has CRLF line endings.
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const README = read("README.md");
const GUIDE = read("docs/UNATTENDED.md");
const pkg = JSON.parse(read("package.json"));
const surface = cliSurface(USAGE);

// The text under a heading, down to the next one of the same level or a higher one.
function section(text: string, heading: RegExp): string {
  const lines = text.split("\n");
  const at = lines.findIndex((line) => /^#+ /.test(line) && heading.test(line));
  if (at === -1) return "";
  const level = /^#+/.exec(lines[at] as string)?.[0].length ?? 1;
  const end = lines.findIndex((line, index) => index > at && new RegExp(`^#{1,${level}} `).test(line));
  return lines.slice(at + 1, end === -1 ? undefined : end).join("\n");
}

const headingsOf = (text: string) =>
  text
    .split("\n")
    .filter((line) => /^#+ /.test(line))
    .map((line) => line.replace(/^#+ /, ""));

// The anchor GitHub gives a heading: lower case, without punctuation, with dashes for spaces.
const anchorOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\w\- ]/g, "")
    .replace(/ /g, "-");

// Each link in the text that leads nowhere. A link to a web page is not followed.
function brokenLinks(text: string, from: string): string[] {
  const broken: string[] = [];
  for (const [, target = ""] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^https?:/.test(target)) continue;
    const [file = "", anchor] = target.split("#");
    const path = file === "" ? from : normalize(join(dirname(from), file));
    if (!existsSync(join(root, path))) broken.push(target);
    else if (anchor !== undefined && !headingsOf(file === "" ? text : read(path)).some((h) => anchorOf(h) === anchor))
      broken.push(target);
  }
  return broken;
}

// The commands of the text as its reader types them, with npx taken for the short name that the check knows.
const asShort = (text: string) => text.replace(/npx doggo-stack(@latest)?/g, "doggo-stack");

// Each slash command the text names, in a code span or at the start of a line of a code block.
function slashCommands(text: string): string[] {
  const spans = [...text.matchAll(/`\/([a-z]+)[^`\n]*`/g)].map((found) => found[1] as string);
  const blocks = [...text.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].flatMap((block) =>
    [...(block[1] as string).matchAll(/^\s*\/([a-z]+)/gm)].map((found) => found[1] as string),
  );
  return [...new Set([...spans, ...blocks])];
}
const skills = Object.keys(loadContent())
  .map((key) => /^skills\/([a-z]+)\/SKILL\.md$/.exec(key)?.[1])
  .filter((name) => name !== undefined);

test("S-055 AC-1: the README says what DOGGO Stack is, what it adds, and how to install, use, update and remove it", () => {
  const opening = README.slice(0, README.indexOf("\n## "));
  assert.match(opening, /Claude Code/);
  assert.match(opening, /\bmarks?\b[^.]*\bDone\b/);
  assert.match(section(README, /^## Install$/), /npx doggo-stack init\n/);
  const adds = section(README, /What it puts in your project/);
  for (const place of [".doggo-stack/", ".claude/", "docs/memory/", "docs/stories/", ".gitignore"])
    assert.ok(adds.includes(`\`${place}\``), place);
  const first = section(README, /^## Your first story$/);
  const steps = ["gate approve", "/chew", "story approve S-001", "/unleash S-001", "Done"].map((step) =>
    first.indexOf(step),
  );
  assert.ok(!steps.includes(-1), `each step of a first story is there: ${steps}`);
  assert.deepEqual(
    steps,
    [...steps].sort((a, b) => a - b),
    "in the order a person takes them",
  );
  const last = first.split("\n").find((line) => /^5\. /.test(line)) ?? "";
  assert.match(last, /\bmarks the story Done\b[^\n]*\binto its file\b[^\n]*\bCommit the work\b/);
  assert.match(section(README, /^## Update$/), /npx doggo-stack@latest update\n/);
  assert.match(section(README, /^## Take it out$/), /doggo-stack\.mjs uninstall\n/);
});

test("S-055 AC-1: the README's table has each place init writes to, and no other", () => {
  const table = section(README, /What it puts in your project/);
  const places = [...table.matchAll(/^\| `([^`]+)`/gm)].map((found) => found[1] as string);
  const written = desiredOps([claudeCode], loadContent(), Buffer.from(""), undefined, DEFAULT_WORKSPACE).map(
    (op) => op.path,
  );
  assert.ok(written.length > 10);
  const under = (path: string, place: string) => (place.endsWith("/") ? path.startsWith(place) : path === place);
  for (const path of written)
    assert.ok(
      places.some((place) => under(path, place)),
      `init writes ${path}`,
    );
  // The stories come later, from /chew.
  for (const place of places.filter((name) => name !== "docs/stories/"))
    assert.ok(
      written.some((path) => under(path, place)),
      `init writes nothing to ${place}`,
    );
  const count = (pattern: RegExp) => new Set(written.filter((path) => pattern.test(path))).size;
  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
  assert.match(table, new RegExp(`\\b${words[count(/\/SKILL\.md$/)]} skills\\b`, "i"));
  assert.match(table, new RegExp(`\\b${words[count(/^docs\/memory\//)]} short files\\b`, "i"));
  assert.equal(count(/^\.claude\/agents\//), 1, "a reviewer");
  assert.equal(count(/^\.claude\/rules\//), 1, "one short file of rules");
});

test("S-055 AC-1: while the package cannot be published, and only then, the README says so and how to use a clone", () => {
  const status = README.split("\n").find((line) => line.startsWith("> **Status:**")) ?? "";
  assert.equal(/not on npm yet/.test(README), pkg.private === true, "the note goes when the package can be published");
  if (pkg.private !== true) return;
  assert.match(status, /not on npm yet/);
  for (const script of [...status.matchAll(/`npm run ([a-z:]+)`/g)].map((found) => found[1] as string))
    assert.ok(pkg.scripts[script], `there is no script ${script}`);
  assert.ok(status.includes("`npm run build`"));
  assert.ok(status.includes(`\`node <the clone>/${pkg.bin["doggo-stack"]}\``), "the file that the build makes");
  // DOGGO Stack prints such commands as well, some of them for one version.
  assert.match(status, /\bDOGGO Stack prints\b/);
  // Each form of npx on the page is one the note says how to replace.
  for (const form of new Set(README.match(/npx doggo-stack(@[a-z]+)?/g)))
    assert.ok(status.includes(`\`${form}\``), `the note does not name ${form}`);
});

test("S-055 AC-2: the README states what is needed, as the package and the checks have it", () => {
  const needs = section(README, /^## What you need$/);
  const node = /^>=(\d+)$/.exec(pkg.engines.node)?.[1];
  assert.ok(node && needs.includes(`Node ${node} or later`), "the version of Node");
  assert.match(needs, /\bgit\b/);
  assert.match(needs, /macOS or Linux/);
  assert.match(needs, /Windows is not supported/);
  for (const version of new Set(MODE_RESULTS.map((result) => result.seenOn)))
    assert.ok(needs.includes(version), `Claude Code ${version}`);
});

test("S-055 AC-3: every command and every skill the README names exists, and every link in it resolves", () => {
  assert.ok(namedCommands(asShort(README)).length >= 8, "the README names its commands in a form this test reads");
  assert.deepEqual(commandProblems(asShort(README), surface), []);
  // A command written short, such as `doctor`, is one of the CLI's, or one of these: words of a config, and programs.
  const words = ["files", "loop", "policy", "test", "gh", "npx"];
  const short = [...README.matchAll(/`([a-z]+(?: [a-z]+)*)`/g)]
    .map((found) => found[1] as string)
    .filter((span) => !words.includes(span) && !/^(npm|npx|node) /.test(span));
  assert.ok(short.length >= 3);
  assert.deepEqual(commandProblems(short.map((span) => `\`doggo-stack ${span}\``).join(" "), surface), []);
  const named = slashCommands(README);
  assert.deepEqual([...named].sort(), [...skills].sort(), "the README names each skill, and no other");
  assert.deepEqual(brokenLinks(README, "README.md"), []);
  assert.deepEqual(brokenLinks(GUIDE, "docs/UNATTENDED.md"), []);
});

test("S-055 AC-3: a command, a skill or a link that does not exist is caught", () => {
  assert.equal(commandProblems(asShort("Run `npx doggo-stack frobnicate`."), surface).length, 1);
  assert.equal(commandProblems(asShort("```sh\nnpx doggo-stack@latest update --force\n```"), surface).length, 1);
  assert.deepEqual(slashCommands("Type `/bark S-001`, or\n\n```text\n/howl\n```\n"), ["bark", "howl"]);
  const text =
    "# One\n\n[a](docs/UNATTENDED.md#limits) [b](docs/GONE.md) [c](#one) [d](#two) [e](docs/UNATTENDED.md#no)";
  assert.deepEqual(brokenLinks(text, "README.md"), ["docs/GONE.md", "#two", "docs/UNATTENDED.md#no"]);
});

test("S-055 AC-4: the README covers what tripped a newcomer here and in the second project, and points to the guide", () => {
  const tripped = section(README, /^## Where people have tripped$/);
  const commands = section(README, /Commands you run yourself/);
  for (const [entry, text, pattern] of [
    [
      "F-01 and F-02, a linter or a formatter on DOGGO Stack's files",
      tripped,
      /linter or formatter[^\n]*`[^`]*doctor`/,
    ],
    ["F-05, the short name is not on the PATH", commands, /no `doggo-stack` command on your PATH/],
    [
      "F-06, a story's own tests that run every test",
      tripped,
      /`files`[^\n]*only the files it is given[^\n]*`gate approve`/,
    ],
    ["F-11, a formatter that checks Markdown", tripped, /Markdown[^\n]*`docs\/stories\/`/],
    [
      "F-18, a story that touches many files",
      tripped,
      new RegExp(`${LOOP_DEFAULTS.maxChangedFiles} files[^\\n]*"loop": \\{ "maxChangedFiles"`),
    ],
    ["F-21, when a sign off is needed", section(README, /^## Your first story$/), /waits for your sign off/],
    ["F-61, a check that fails again after its fix", tripped, /\bone fix\b[^\n]*\bblocked\b/],
    ["F-61, the files command is changed before a story", tripped, /`\{files\}`[^\n]*\bbefore you start a story\b/i],
    ["F-61, the rule on merging knows gh", tripped, /never merges a pull request with `gh`/],
    ["F-25, lines pasted together", tripped, /\bpast(e|ing)\b[^\n]*`&&`/i],
    ["F-30, a rule taken out of the policy", tripped, /`policy`[^\n]*npx doggo-stack@latest update/],
    ["F-44, checks that change files", tripped, /\brun each check once, and commit\b/i],
    ["F-52, a sign off that wants a note", section(README, /^## Your first story$/), /asks what you checked/],
  ] as [string, string, RegExp][])
    assert.match(text, pattern, entry);
  assert.match(section(README, /^## Without you at the keyboard$/), /\]\(docs\/UNATTENDED\.md\)/);
});

test("S-055 AC-5: the README says what a person could take for more than it is: the time limit, and a baseline", () => {
  const tripped = section(README, /^## Where people have tripped$/);
  assert.match(tripped, new RegExp(`${LOOP_DEFAULTS.maxMinutes} minutes[^\\n]*\`maxMinutes\``));
  const first = section(README, /^## Your first story$/);
  assert.match(first, /gate baseline`[\s\S]*a new failure inside it cannot be seen/);
  assert.match(first, /\bbefore you start a story\b[^\n]*gate baseline`/i);
  // Red is one exit code for all of a story's test files (F-49).
  const limits = section(README, /^## What it does not do$/);
  assert.match(limits, /\breads only whether that run failed\b[^.]*\bdoes not compile\b/);
  assert.doesNotMatch(README, /\bbefore the code is written\b/);
  // The agent records the review, and a later record replaces an earlier one.
  assert.match(limits, /\bthe agent records what the reviewer found\b/i);
  // The rule on dependencies does not know every package manager, nor read every list of them (F-54).
  assert.match(
    tripped,
    /\bpackage manager that DOGGO Stack knows\b[^\n]*\]\(docs\/UNATTENDED\.md#what-a-run-never-does\)/,
  );
  assert.match(first, /\bsign off\b[^\n]*`\.doggo-stack\/config\.json`/);
});

test("S-055 AC-4: the README shows how to raise a limit, in a form the config takes, and how to go on after it", () => {
  const tripped = section(README, /^## Where people have tripped$/);
  // `init` writes no `loop` into the config, so there is nothing there to raise.
  const example = /`("loop": \{[^`]*\})`/.exec(tripped)?.[1] ?? "";
  const loop = JSON.parse(`{${example}}`).loop;
  assert.ok(Object.keys(loop).length > 0 && Object.keys(loop).every((name) => name in LOOP_DEFAULTS), example);
  assert.match(tripped, /files[^\n]*`[^`]*story unblock S-001`/);
});

test("S-055: the guide's table of limits has the defaults that the code has", () => {
  const limits = section(GUIDE, /^## Limits$/);
  const { mode: _mode, ...numbers } = LOOP_DEFAULTS;
  for (const [name, value] of Object.entries(numbers))
    assert.match(limits, new RegExp(`^\\| \`${name}\` *\\| ${value} *\\|`, "m"), name);
});

test("S-055: the guide has everything committed after its last change to a file", () => {
  const before = section(GUIDE, /^## Before you start$/);
  const commit = before.search(/\*\*Commit everything/);
  for (const edit of ["policy.standing.commit", "autoAllowBashIfSandboxed", "filesystem.allowWrite"])
    assert.ok(before.lastIndexOf(edit) < commit && before.includes(edit), edit);
  assert.ok(before.indexOf("doctor --unattended") > commit, "doctor sees the tree as the run would");
});

test("S-055 AC-5: the README says that nothing is sent anywhere, and no code can send anything", () => {
  assert.match(README, /sends nothing anywhere/);
  const code = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" }).filter((path) =>
    path.endsWith(".ts"),
  );
  assert.ok(code.length > 30);
  for (const path of code)
    assert.doesNotMatch(
      read(join("src", path)),
      /\b(fetch|WebSocket|EventSource|XMLHttpRequest)\(|["'](node:)?(https?|http2|net|tls|dgram|dns|dns\/promises|inspector)["']/,
      path,
    );
  // The programs it starts by name: git and Claude Code to ask them something, ps to read which processes a person's
  // command was started from (S-065), and taskkill to stop a check on Windows. A project's own checks are started as the
  // person wrote them.
  const started = code.flatMap((path) =>
    [...read(join("src", path)).matchAll(/\b(?:spawn|execFile|exec)(?:Sync)?\(\s*["'`]([\w.-]+)/g)].map(
      (found) => found[1] as string,
    ),
  );
  assert.deepEqual([...new Set(started)].sort(), ["claude", "git", "ps", "taskkill"]);
});

test("S-055: the guide has the sandbox let commands run unasked, and says how to try the gates in it and allow what they need", () => {
  const before = section(GUIDE, /^## Before you start$/);
  const example = [...before.matchAll(/```json\n([\s\S]*?)```/g)]
    .map((block) => JSON.parse(block[1] as string))
    .find((data) => data.sandbox !== undefined)?.sandbox;
  // With the first alone, Claude Code 2.1.340 still asks before a command that no rule allows (F-57).
  assert.equal(example?.enabled, true);
  assert.equal(example?.autoAllowBashIfSandboxed, true);
  assert.equal(example?.allowUnsandboxedCommands, false, "what the sandbox stops is not tried again outside it");
  assert.ok(Array.isArray(example?.filesystem?.allowWrite), "a tool's cache folder (F-46)");
  assert.equal(example?.network?.allowLocalBinding, true, "a test runner's local port (F-46)");
  // On Linux a sandbox that cannot start leaves commands running without one, by Claude Code's documentation.
  assert.match(before, /\bLinux\b[^\n]*`bubblewrap` and `socat`[^\n]*\bwithout it\b[^\n]*`sandbox\.failIfUnavailable`/);
  assert.match(before, /`network\.allowLocalBinding`[^\n]*\bonly macOS\b/);
  assert.match(before, /\btry your gates\b[^.]*\bsandbox\b/i);
});
