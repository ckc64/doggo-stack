// The helper behind the hooks' 200 ms tests: it passes a call that is inside the budget, and fails one that never is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { assertWithinHookBudget, HOOK_BUDGET_MS, TIMED_RUNS } from "../helpers/timing.ts";

const busyFor = (ms: number) => {
  const until = performance.now() + ms;
  while (performance.now() < until) {}
};

test("the hook budget is 200 ms, and a call is timed five times", () => {
  assert.equal(HOOK_BUDGET_MS, 200);
  assert.equal(TIMED_RUNS, 5);
  let calls = 0;
  assertWithinHookBudget(() => {
    calls += 1;
  });
  assert.equal(calls, 5);
});

test("a call that is never inside the budget fails, and the message gives each time", () => {
  assert.throws(() => assertWithinHookBudget(() => busyFor(HOOK_BUDGET_MS + 10), 2), /^AssertionError.*\d+, \d+ ms/s);
});

test("one run inside the budget is enough", () => {
  let run = 0;
  assertWithinHookBudget(() => {
    run += 1;
    if (run < 3) busyFor(HOOK_BUDGET_MS + 10);
  }, 3);
});
