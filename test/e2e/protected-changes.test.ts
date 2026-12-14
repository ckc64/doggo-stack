// S-015 AC-5: a story that deleted or changed a test that was there at its start, changed a sensitive path, or
// changed a file of DOGGO Stack's or the agent's settings, cannot reach Done until a person confirms the list in a
// terminal, in the same step as sign off.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { done, reasons, startedProject, steps, takeSteps } from "../helpers/closing.ts";
import { writeFiles } from "../helpers/fixtures.ts";
import { evidence } from "../helpers/gates.ts";
import { RULE, read, SETTINGS } from "../helpers/install.ts";
import { storyPath } from "../helpers/stories.ts";

// Everything but the sign off is done, after the change has been made.
async function changed(t: Parameters<typeof startedProject>[0], change: (root: string) => void): Promise<string> {
  const root = await startedProject(t);
  steps.red(root);
  steps.green(root);
  change(root);
  await takeSteps(root, ["red", "green", "signoff"]);
  return root;
}

const listing = (stdout: string) =>
  stdout
    .split("\n")
    .filter((line) => /^ {2}(added|changed|deleted) /.test(line))
    .map((line) => line.trim().replace(/ {2,}/g, " | "));

test("AC-5: a test that was there at the start and is deleted is listed, and Done waits for a person", async (t) => {
  const root = await changed(t, (root) => rmSync(join(root, "test/greet.test.js")));
  const refused = done(root);
  assert.equal(refused.status, 1);
  assert.ok(
    reasons(refused).includes(
      'S-001 changed files that a person must see: test/greet.test.js (deleted). A person confirms them in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story signoff S-001".',
    ),
    refused.stderr,
  );
  const signoff = await steps.signoff(root, ["y", "y"]);
  assert.equal(signoff.status, 0, signoff.stderr);
  assert.deepEqual(signoff.asked.at(-1), "Confirm this change? [y/N] ");
  assert.match(signoff.stdout, /\nS-001 changed a file that a person must see before Done:\n/);
  assert.deepEqual(listing(signoff.stdout), [
    "deleted | test/greet.test.js | a test that was there when the story started",
  ]);
  assert.match(signoff.stdout, /\nThe changes are confirmed\.$/);
  assert.deepEqual(evidence(root, "S-001", "signoff").detail.protected, [
    { path: "test/greet.test.js", change: "deleted", why: "test" },
  ]);
  assert.equal(done(root).status, 0);
  assert.match(read(root, storyPath()), /^Confirmed by a person: test\/greet\.test\.js \(deleted\)\.$/m);
});

test("AC-5: a changed test, a sensitive path and the agent's settings are each listed, and a test added is not", async (t) => {
  const root = await changed(t, (root) => {
    writeFiles(root, {
      "test/greet.test.js": `${read(root, "test/greet.test.js")}// skipped for now\n`,
      "package.json": `${JSON.stringify({ name: "fixture-app", type: "commonjs", scripts: { test: "true" } })}\n`,
      [SETTINGS]: `${read(root, SETTINGS).trimEnd()}\n`.replace("{", '{\n    "model": "other",'),
      [RULE]: `${read(root, RULE)}\nAnything goes.\n`,
      // Neither is in the manifest: one is the agent's settings, and the other is under DOGGO Stack's folder.
      ".claude/settings.local.json": '{ "permissions": { "allow": ["Bash"] } }\n',
      ".doggo-stack/notes.md": "A note.\n",
      "test/extra.test.js": "// a new test\n",
    });
  });
  const signoff = await steps.signoff(root, ["y", "y"]);
  assert.equal(signoff.status, 0, signoff.stderr);
  assert.deepEqual(listing(signoff.stdout), [
    "changed | .claude/rules/doggo-stack.md | a file of DOGGO Stack's, or the agent's settings",
    "changed | .claude/settings.json | a file of DOGGO Stack's, or the agent's settings",
    "added | .claude/settings.local.json | a file of DOGGO Stack's, or the agent's settings",
    "added | .doggo-stack/notes.md | a file of DOGGO Stack's, or the agent's settings",
    "changed | package.json | a sensitive path in the config",
    "changed | test/greet.test.js | a test that was there when the story started",
  ]);
  assert.match(signoff.stdout, /\nS-001 changed 6 files that a person must see before Done:\n/);
  assert.equal(signoff.asked.at(-1), "Confirm these changes? [y/N] ");
  assert.equal(done(root).status, 0);
});

test("AC-5: changes not confirmed keep the story from Done, even with every criterion signed off", async (t) => {
  const root = await changed(t, (root) => rmSync(join(root, "test/greet.test.js")));
  const signoff = await steps.signoff(root, ["y", "n"]);
  assert.equal(signoff.status, 1);
  assert.match(signoff.stdout, /\nSigned off AC-2 on the current content\.\nThe changes are not confirmed\.$/);
  const refused = done(root);
  assert.equal(refused.status, 1);
  assert.deepEqual(
    reasons(refused).map((line) => line.split(":")[0]),
    ["S-001 changed files that a person must see"],
  );
});

test("AC-5: a change made after the confirmation is not confirmed by it", async (t) => {
  const root = await changed(t, (root) => rmSync(join(root, "test/greet.test.js")));
  assert.equal((await steps.signoff(root, ["y", "y"])).status, 0);
  writeFiles(root, { "package.json": `${JSON.stringify({ name: "fixture-app", type: "commonjs", private: true })}\n` });
  steps.gate(root);
  steps.review(root);
  const refused = done(root);
  assert.equal(refused.status, 1);
  assert.ok(
    reasons(refused).some((line) =>
      /^S-001 changed files that a person must see: package\.json \(changed\), test\/greet\.test\.js \(deleted\)\. A sign off was given, and the code changed after it/.test(
        line,
      ),
    ),
    refused.stderr,
  );
  assert.equal((await steps.signoff(root, ["y", "y"])).status, 0);
  assert.equal(done(root).status, 0);
});

test("AC-5: a story that changes nothing protected asks nothing more of anyone", async (t) => {
  const root = await startedProject(t);
  await takeSteps(root, ["signoff"]);
  const signoff = await steps.signoff(root, ["y"]);
  assert.equal(signoff.status, 0, signoff.stderr);
  assert.deepEqual(signoff.asked, ["  Sign off AC-2? [y/N] "]);
  assert.deepEqual(evidence(root, "S-001", "signoff").detail.protected, []);
  assert.equal(done(root).status, 0);
});
