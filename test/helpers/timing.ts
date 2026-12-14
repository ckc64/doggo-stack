// The hooks' budget: each returns in 200 ms or less on the fixtures (NFR-03, M3a's exit criterion 6). A call is timed
// five times and the fastest counts, so that a busy machine, such as a shared CI runner, does not fail the test on a
// few slow starts (TD-52 item 56). One run inside the budget shows the hook itself can meet it.
import assert from "node:assert/strict";

export const HOOK_BUDGET_MS = 200;
export const TIMED_RUNS = 5;

// Runs the call TIMED_RUNS times and asserts that the fastest was inside the budget. The message gives every time.
export function assertWithinHookBudget(call: () => void, runs = TIMED_RUNS): void {
  const times: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const began = performance.now();
    call();
    times.push(performance.now() - began);
  }
  assert.ok(Math.min(...times) <= HOOK_BUDGET_MS, `${times.map((ms) => Math.round(ms)).join(", ")} ms`);
}
