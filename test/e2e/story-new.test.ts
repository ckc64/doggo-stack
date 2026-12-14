// S-010: `story new` starts a Draft story at the next free id in the stories folder, and never overwrites a file.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { parseStory } from "../../src/core/story.ts";
import { runCli } from "../helpers/cli.ts";
import { makeRepo, writeFiles } from "../helpers/fixtures.ts";
import { CONFIG, installedRepo, read } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

const newStory = (cwd: string, ...args: string[]) => runCli(cwd, ["story", "new", ...args]);
const config = (settings: object) => ({ [CONFIG]: `${JSON.stringify({ schema: 1, ...settings }, null, 2)}\n` });

test("AC-6: creates S-001 as a Draft in the stories folder of a project with no stories", (t) => {
  const root = installedRepo("node-agent", t);
  const result = newStory(root, "Sign in with email");
  assert.equal(result.status, 0, result.stderr);
  const path = "docs/stories/S-001-sign-in-with-email.md";
  assert.match(result.stdout, new RegExp(`Created ${path}, story S-001, in Draft\\.`));
  assert.match(result.stdout, /Next: .*"node \.doggo-stack\/bin\/doggo-stack\.mjs story approve S-001"/);
  const created = parseStory(read(root, path), path);
  assert.equal(created.id, "S-001");
  assert.equal(created.title, "Sign in with email");
  assert.equal(created.status, "Draft");
  assert.equal(created.approval, null);
});

test("AC-6: takes the number after the highest one in the folder, from file names and ids alike", (t) => {
  const root = installedRepo("node-agent", t);
  writeFiles(root, {
    "docs/stories/S-004-older.md": "---\nid: S-004\ntitle: Older\n---\n",
    // Renamed by hand: the id inside still holds its number.
    "docs/stories/renamed.md": "---\nid: S-012\ntitle: Renamed\n---\n",
    // Not a story, and its name still takes the number, so no new file can ever land on it.
    "docs/stories/S-009-notes.txt": "notes\n",
  });
  const result = newStory(root, "Next one");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(parseStory(read(root, "docs/stories/S-013-next-one.md"), "x").id, "S-013");
});

test("AC-6: the same title twice makes two stories, and the first is left as it was", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(newStory(root, "Same title").status, 0);
  const first = read(root, "docs/stories/S-001-same-title.md");
  assert.equal(newStory(root, "Same title").status, 0);
  assert.equal(read(root, "docs/stories/S-001-same-title.md"), first);
  assert.equal(parseStory(read(root, "docs/stories/S-002-same-title.md"), "x").id, "S-002");
});

test("AC-6: words make one title, `--` lets a title start with a hyphen, and any folder of the repo works", (t) => {
  const root = installedRepo("node-agent", t);
  assert.equal(newStory(join(root, "src"), "Sign", "in").status, 0);
  assert.equal(parseStory(read(root, "docs/stories/S-001-sign-in.md"), "x").title, "Sign in");
  assert.equal(newStory(root, "--", "-x marks the spot").status, 0);
  assert.equal(parseStory(read(root, "docs/stories/S-002-x-marks-the-spot.md"), "x").title, "-x marks the spot");
});

test("a call that is wrong exits with 2 and writes nothing", (t) => {
  const root = installedRepo("node-agent", t);
  const before = snapshot(root);
  const calls: [string[], RegExp][] = [
    [["story"], /doggo-stack story: say what to do\. It takes: new/],
    [["story", "bogus"], /doggo-stack story: unknown subcommand "bogus"\. It takes: new/],
    [["story", "constructor"], /doggo-stack story: unknown subcommand "constructor"/],
    [
      ["story", "new"],
      /doggo-stack story new: give the story a title, for example: node \.doggo-stack\/bin\/doggo-stack\.mjs story new "Sign in with email"/,
    ],
    [["story", "new", "   "], /give the story a title/],
    [["story", "new", "--force", "x"], /doggo-stack story new: unknown option "--force"/],
    [["story", "new", "two\nlines"], /the title must be one line/],
  ];
  for (const [args, pattern] of calls) {
    const result = runCli(root, args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stderr}`);
    assert.match(result.stderr, pattern);
  }
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("refuses in a project where DOGGO Stack is not set up, and writes nothing", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  const result = newStory(root, "Too early");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DOGGO Stack is not set up in this project\. Run "npx doggo-stack init" first/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("uses the workspace folder named in the config", (t) => {
  const root = installedRepo("node-agent", t);
  writeFiles(root, config({ paths: { workspace: "planning" } }));
  assert.equal(newStory(root, "Planned").status, 0);
  assert.equal(parseStory(read(root, "planning/stories/S-001-planned.md"), "x").id, "S-001");
});

test("a workspace outside the project, or a config that cannot be read, is refused and nothing is written", (t) => {
  const root = installedRepo("node-agent", t);
  for (const [content, pattern] of [
    [
      config({ paths: { workspace: "../elsewhere" } }),
      /"paths\.workspace" in \.doggo-stack\/config\.json cannot be used: it is not a plain path inside the project/,
    ],
    [config({ paths: { workspace: ".git/stories" } }), /cannot be used: it is inside git's own folder/],
    [{ [CONFIG]: "{ not json" }, /\.doggo-stack\/config\.json is not valid JSON/],
  ] as const) {
    writeFiles(root, content);
    const before = snapshot(root);
    const result = newStory(root, "Nowhere");
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
    assert.equal(firstDifference(before, snapshot(root)), null);
  }
});
