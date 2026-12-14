// S-006, TD-39: an `init` cut short after any single write leaves a repo that the next command
// returns to the old state or the new state, never a mix. Every write step is tried, not one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CRASHED, runCli } from "../helpers/cli.ts";
import { makeRepo } from "../helpers/fixtures.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

for (const name of ["empty", "node-agent", "gitignore"] as const) {
  test(`init interrupted after each write on the ${name} fixture is put right by the next command`, (t) => {
    const reference = makeRepo(name, t);
    const old = snapshot(reference);
    assert.equal(runCli(reference, ["init", "--yes"]).status, 0);
    const installed = snapshot(reference);

    const outcomes = { old: 0, new: 0 };
    let completed = false;
    for (let writes = 1; writes < 200 && !completed; writes += 1) {
      const root = makeRepo(name, t);
      const cut = runCli(root, ["init", "--yes"], { crashAfterWrites: writes });
      completed = cut.status === 0;
      if (completed) break;
      assert.equal(cut.status, CRASHED, cut.stderr);

      // Did the cut leave a visible change in the project, outside DOGGO Stack's own state folder?
      const visible = firstDifference(old, snapshot(root, [".git", ".doggo-stack"])) !== null;

      // The next command is an `init` that the person then declines: it recovers, and adds nothing of its own.
      const next = runCli(root, ["init"], { input: "n\n" });
      const after = snapshot(root);
      const isOld = firstDifference(old, after) === null;
      const isNew = firstDifference(installed, after) === null;
      assert.ok(
        isOld || isNew,
        `cut after ${writes} writes: neither old nor new. Against old: ${firstDifference(old, after)}. ` +
          `Against new: ${firstDifference(installed, after)}.\n${next.stdout}${next.stderr}`,
      );
      outcomes[isOld ? "old" : "new"] += 1;
      if (isOld && visible) assert.match(next.stdout, /interrupted/, `cut after ${writes} writes: the person is told`);

      // And a full `init` from there completes the install.
      const again = runCli(root, ["init", "--yes"]);
      assert.equal(again.status, 0, again.stderr);
      assert.equal(firstDifference(installed, snapshot(root)), null, `cut after ${writes} writes, then init again`);
    }
    assert.ok(completed, "the run completes once it is given enough writes");
    assert.ok(outcomes.old >= 8, `many cut points roll back (${outcomes.old})`);
    assert.ok(outcomes.new >= 1, `a cut after the commit point keeps the new state (${outcomes.new})`);
  });
}
