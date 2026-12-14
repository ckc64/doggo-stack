// S-008: `init` then `uninstall` gives the project back as it was. Trying DOGGO Stack costs nothing.
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkpointChange, evidenceChange } from "../../src/core/evidence.ts";
import { takeFingerprint } from "../../src/core/fingerprint.ts";
import { applyTransaction, withProject } from "../../src/core/fsx.ts";
import { runCli } from "../helpers/cli.ts";
import {
  applyChanges,
  type Change,
  type FixtureName,
  fixtureNames,
  makeRepo,
  writeFiles,
} from "../helpers/fixtures.ts";
import { IGNORE, read, SETTINGS } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

type T = Parameters<typeof makeRepo>[1];

function run(root: string, ...args: string[]): void {
  const result = runCli(root, args);
  assert.equal(result.status, 0, `doggo-stack ${args.join(" ")}\n${result.stdout}${result.stderr}`);
}

for (const name of fixtureNames.filter((fixture) => fixture !== "collision")) {
  test(`init then uninstall restores the ${name} fixture byte for byte`, (t) => {
    const root = makeRepo(name, t);
    const before = snapshot(root);
    run(root, "init", "--yes");
    assert.notEqual(firstDifference(before, snapshot(root)), null, "something was installed");
    run(root, "uninstall", "--yes");
    assert.equal(firstDifference(before, snapshot(root)), null);
    // And again: a second round leaves no trace either.
    run(root, "init", "--yes");
    run(root, "uninstall", "--yes");
    assert.equal(firstDifference(before, snapshot(root)), null, "second round");
  });
}

test("a settings file in a style of its own comes back byte for byte", (t) => {
  const styles: Record<string, string> = {
    "windows line endings": '{\r\n  "model": "x",\r\n  "hooks": {\r\n    "Stop": []\r\n  }\r\n}\r\n',
    tabs: '{\n\t"hooks": {\n\t\t"PreToolUse": [\n\t\t\t{ "matcher": "Bash", "hooks": [] }\n\t\t]\n\t}\n}\n',
    "one line": '{"model":"x","permissions":{"allow":[]}}',
    "an empty object": "{}",
    "an empty object over two lines": "{\n}\n",
    "an empty hooks object": '{\n  "hooks": {}\n}\n',
    "comments and no newline at the end": '{\n  // mine\n  "model": "x" /* keep */\n}',
    "a list of ours already started by them":
      '{\n  "hooks": {\n    "SessionStart": [\n      { "hooks": [] }\n    ]\n  }\n}\n',
  };
  for (const [style, text] of Object.entries(styles)) {
    const root = makeRepo("node-agent", t);
    writeFiles(root, { [SETTINGS]: text });
    const before = snapshot(root);
    run(root, "init", "--yes");
    assert.equal(
      JSON.parse(read(root, SETTINGS).replace(/\/\/ mine|\/\* keep \*\//g, "")).hooks.SessionStart.at(-1).hooks.length,
      1,
    );
    run(root, "uninstall", "--yes");
    assert.equal(read(root, SETTINGS), text, style);
    assert.equal(firstDifference(before, snapshot(root)), null, style);
  }
});

test("an ignore file in a style of its own comes back byte for byte", (t) => {
  const styles: Record<string, string> = {
    "windows line endings": "node_modules/\r\n.env\r\n",
    "no newline at the end": "node_modules/\n*.log",
    empty: "",
    "only a blank line": "\n",
  };
  for (const [style, text] of Object.entries(styles)) {
    const root = makeRepo("node-agent", t);
    writeFiles(root, { [IGNORE]: text });
    const before = snapshot(root);
    run(root, "init", "--yes");
    assert.ok(read(root, IGNORE).includes(".doggo-stack/local/"));
    run(root, "uninstall", "--yes");
    assert.equal(read(root, IGNORE), text, style);
    assert.equal(firstDifference(before, snapshot(root)), null, style);
  }
});

test("an empty folder of the user's at one of our paths is still there afterwards", (t) => {
  const root = makeRepo("node-agent", t);
  mkdirSync(join(root, ".claude/rules"));
  const before = snapshot(root);
  run(root, "init", "--yes");
  run(root, "uninstall", "--yes");
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// The same work done in a project with DOGGO Stack and in one without must end in the same tree.
function sameWork(name: FixtureName, t: T, withDoggoStack: Change[], without: Change[]): void {
  const root = makeRepo(name, t);
  run(root, "init", "--yes");
  applyChanges(root, withDoggoStack);
  run(root, "uninstall", "--yes");

  const expected = makeRepo(name, t);
  applyChanges(expected, without);
  assert.equal(firstDifference(snapshot(expected), snapshot(root)), null);
}

test("init, then changes to the project, then uninstall: every user change is intact", (t) => {
  const work: Change[] = [
    { edit: "src/greet.js", content: "export const greet = (name) => name;\n" },
    { add: "docs/notes.md", content: "# Notes\n" },
    { remove: "test/greet.test.js" },
    // A file of the user's inside a folder DOGGO Stack made: the folder has to stay for it.
    { add: ".claude/skills/doghouse/mine.md", content: "my own notes on this skill\n" },
    { add: ".claude/rules/team.md", content: "# Team rules\n" },
  ];
  sameWork("node-agent", t, work, work);
});

test("lines the user added to an ignore file that DOGGO Stack made are kept, and the file stays", (t) => {
  sameWork("node-agent", t, [{ append: IGNORE, text: "dist/\n" }], [{ add: IGNORE, content: "dist/\n" }]);
});

test("lines the user added after our block are kept, each on a line of its own", (t) => {
  // The fixture's ignore file has no newline at the end, so our block brought the one that now separates their lines.
  const original = "# dependencies\nnode_modules/\n\n# local\n.env\n*.log";
  sameWork("gitignore", t, [{ append: IGNORE, text: "dist/\n" }], [{ edit: IGNORE, content: `${original}\ndist/\n` }]);
});

test("changes the user made to their own settings while DOGGO Stack was installed are kept", (t) => {
  const root = makeRepo("node-agent", t);
  const original = read(root, SETTINGS);
  run(root, "init", "--yes");
  // They change their own hook, and add a key after the hooks that now hold ours.
  const edited = read(root, SETTINGS)
    .replace("echo user-hook", "echo changed-by-user")
    .replace(/\n\}\n$/, ',\n    "model": "x"\n}\n');
  writeFiles(root, { [SETTINGS]: edited });
  run(root, "uninstall", "--yes");
  const expected = original
    .replace("echo user-hook", "echo changed-by-user")
    .replace(/\n\}\n$/, ',\n    "model": "x"\n}\n');
  assert.equal(read(root, SETTINGS), expected);
});

test("a settings file the user reformatted still loses our entry and nothing else", (t) => {
  const root = makeRepo("node-agent", t);
  const original = JSON.parse(read(root, SETTINGS));
  run(root, "init", "--yes");
  writeFiles(root, { [SETTINGS]: `${JSON.stringify(JSON.parse(read(root, SETTINGS)), null, "\t")}\n` });
  run(root, "uninstall", "--yes");
  assert.deepEqual(JSON.parse(read(root, SETTINGS)), original);
});

// S-012: what DOGGO Stack records while it works lives in its local folder, and goes with the rest.
test("evidence, checkpoints and the fingerprint cache are taken out, and the project is as it was", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  run(root, "init", "--yes");
  const hash = (char: string) => `sha256:${char.repeat(64)}`;
  const bindings = { fingerprint: hash("a"), gates: hash("b"), spec: hash("c") };
  const at = "2026-12-10T15:00:00.000Z";
  withProject(root, "test", () =>
    applyTransaction(root, "test", {
      writes: [
        evidenceChange({ kind: "gate", story: "S-001", bindings, outcome: "pass", at, detail: {} }),
        evidenceChange({
          kind: "baseline",
          story: null,
          bindings: { ...bindings, spec: null },
          outcome: "fail",
          at,
          detail: {},
        }),
        checkpointChange({ story: "S-001", phase: null, start: null, blocked: null }),
        takeFingerprint(root).cache,
      ],
    }),
  );
  const shown = runCli(root, ["uninstall", "--yes"]);
  assert.equal(shown.status, 0, shown.stdout + shown.stderr);
  assert.match(shown.stdout, /\.doggo-stack\/local\/ +state +DOGGO Stack's local records: 4 files/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("a file of someone else's in the local folder is kept, and only DOGGO Stack's records go", (t) => {
  const root = makeRepo("node-agent", t);
  run(root, "init", "--yes");
  writeFiles(root, { ".doggo-stack/local/mine.txt": "mine\n" });
  withProject(root, "test", () =>
    applyTransaction(root, "test", {
      writes: [checkpointChange({ story: "S-001", phase: null, start: null, blocked: null })],
    }),
  );
  run(root, "uninstall", "--yes");
  assert.equal(read(root, ".doggo-stack/local/mine.txt"), "mine\n");
  assert.equal(existsSync(join(root, ".doggo-stack/local/checkpoints")), false);
});

// S-013: a gate run leaves evidence and logs, and they go with the rest.
test("after the gate has run, uninstall still gives the project back as it was", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  run(root, "init", "--yes");
  const gate = runCli(root, ["gate"]);
  assert.equal(gate.status, 0, gate.stdout + gate.stderr);
  assert.match(gate.stdout, /^Gate passed for the project\./);
  run(root, "uninstall", "--yes");
  assert.equal(firstDifference(before, snapshot(root)), null);
});
