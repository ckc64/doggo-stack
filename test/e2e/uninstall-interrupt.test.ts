// S-008, TD-39: an `uninstall` cut short after any single write leaves a repo that the next command
// returns to the old state (installed) or the new state (as it was before DOGGO Stack), never a mix.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CRASHED, runCli } from "../helpers/cli.ts";
import { makeRepo } from "../helpers/fixtures.ts";
import { installedRepo } from "../helpers/install.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";

for (const name of ["empty", "node-agent", "gitignore"] as const) {
  test(`uninstall interrupted after each write on the ${name} fixture is put right by the next command`, (t) => {
    const pristine = snapshot(makeRepo(name, t));
    const installed = snapshot(installedRepo(name, t));

    const outcomes = { old: 0, new: 0 };
    let completed = false;
    for (let writes = 1; writes < 200 && !completed; writes += 1) {
      const root = installedRepo(name, t);
      const cut = runCli(root, ["uninstall", "--yes"], { crashAfterWrites: writes });
      completed = cut.status === 0;
      if (completed) break;
      assert.equal(cut.status, CRASHED, cut.stderr);
      const visible = firstDifference(installed, snapshot(root, [".git", ".doggo-stack/local"])) !== null;

      // The next command is an `uninstall` that the person then declines: it recovers, and removes nothing itself.
      const next = runCli(root, ["uninstall"], { input: "n\n" });
      const after = snapshot(root);
      const isOld = firstDifference(installed, after) === null;
      const isNew = firstDifference(pristine, after) === null;
      assert.ok(
        isOld || isNew,
        `cut after ${writes} writes: neither old nor new. Against old: ${firstDifference(installed, after)}. ` +
          `Against new: ${firstDifference(pristine, after)}.\n${next.stdout}${next.stderr}`,
      );
      outcomes[isOld ? "old" : "new"] += 1;
      if (isOld && visible) assert.match(next.stdout, /interrupted/, `cut after ${writes} writes: the person is told`);

      // And a full `uninstall` from there finishes the job.
      const again = runCli(root, ["uninstall", "--yes"]);
      assert.equal(again.status, 0, again.stderr);
      assert.equal(firstDifference(pristine, snapshot(root)), null, `cut after ${writes} writes, then uninstall again`);
    }
    assert.ok(completed, "the run completes once it is given enough writes");
    assert.ok(outcomes.old >= 8, `many cut points roll back (${outcomes.old})`);
    assert.ok(outcomes.new >= 1, `a cut after the commit point keeps the new state (${outcomes.new})`);
  });
}
