// S-013 AC-3: what gate prints is a summary inside 300 tokens. The full log is on disk, and the summary names it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  type CheckRun,
  type CheckSummary,
  estimateTokens,
  failingLines,
  filesCommand,
  GATE_SUMMARY_TOKENS,
  howItEnded,
  outputLines,
  renderSummary,
} from "../../src/core/gates.ts";

const run = (output: string, overrides: Partial<CheckRun> = {}): CheckRun => ({
  exit: 1,
  signal: null,
  timedOut: false,
  interrupted: false,
  error: null,
  ms: 4200,
  output: Buffer.from(output),
  ...overrides,
});

const check = (name: string, result: CheckSummary["result"], ran: CheckRun | null): CheckSummary => ({
  name,
  result,
  run: ran,
  timeoutMinutes: 10,
  log: ran ? `.doggo-stack/local/evidence/S-013/gate.${name}.log` : null,
});

// A test runner that fails 500 times, with a stack under each failure, as a real one does.
const fiveHundred = Array.from(
  { length: 500 },
  (_, index) =>
    `not ok ${index + 1} - the widget number ${index + 1} renders its label in the right place on the page\n  at Object.<anonymous> (test/widget.test.js:${index + 10}:5)`,
).join("\n");

test("AC-3: 500 failing lines come down to a summary inside 300 tokens, which names the full log", () => {
  const lines = renderSummary({
    headline: "Gate failed for S-013. 3 checks: 1 passed, 1 failed, 1 not run.",
    checks: [
      check("lint", "pass", run("", { exit: 0, ms: 800 })),
      check("test", "fail", run(fiveHundred)),
      check("build", "not-run", null),
    ],
    notes: [],
  });
  const text = lines.join("\n");
  assert.ok(estimateTokens(text) <= GATE_SUMMARY_TOKENS, `${estimateTokens(text)} tokens:\n${text}`);
  assert.equal(lines.at(-1), "Full log: .doggo-stack/local/evidence/S-013/gate.test.log");
  assert.ok(lines.includes("test: 1000 lines of output, 500 that look like failures. The first:"));
  assert.ok(lines.includes("    not ok 1 - the widget number 1 renders its label in the right place on the page"));
  assert.match(text, /\n {4}\(\d+ more in the log\)\n/);
  // The table is always there, whatever the output.
  assert.deepEqual(lines.slice(1, 4), [
    "  pass  lint   0.8s",
    "  fail  test   exit 1 after 4.2s",
    "  --    build  not run",
  ]);
});

test("AC-3: the budget holds with many checks and notes, and with lines far wider than a terminal", () => {
  const checks = Array.from({ length: 12 }, (_, index) => check(`check-${index + 1}`, "pass", run("", { exit: 0 })));
  checks.push(check("last", "fail", run(`${"error: ".padEnd(5000, "x")}\n`.repeat(50))));
  const notes = [
    'These gates are not approved, so this result cannot close a story. Approve them in a terminal with "node .doggo-stack/bin/doggo-stack.mjs gate approve".',
    "The checks changed src/a.js, src/b.js, src/c.js and 4 more, so this result is out of date already. Make the checks leave files alone, then run the gate again.",
  ];
  const text = renderSummary({ headline: "Gate failed for S-013.", checks, notes }).join("\n");
  assert.ok(estimateTokens(text) <= GATE_SUMMARY_TOKENS, `${estimateTokens(text)} tokens:\n${text}`);
  assert.ok(text.split("\n").every((line) => line.length <= 200));
  assert.match(text, /Full log: /);
});

test("AC-3: a failing line wider than a terminal is cut at 100 characters, so that several still fit", () => {
  const wide = `${"error: ".padEnd(5000, "x")}\n`.repeat(50);
  const lines = renderSummary({
    headline: "Gate failed for S-013.",
    checks: [check("test", "fail", run(wide))],
    notes: [],
  });
  const shown = lines.filter((line) => line.startsWith("    error: "));
  assert.ok(shown.length >= 3, lines.join("\n"));
  assert.ok(shown.every((line) => line.length === 4 + 100 && line.endsWith("...")));
});

test("a passing gate is its table and nothing more", () => {
  const lines = renderSummary({
    headline: "Gate passed for the project. 2 checks: 2 passed.",
    checks: [check("lint", "pass", run("all good", { exit: 0, ms: 100 })), check("test", "pass", run("", { exit: 0 }))],
    notes: [],
  });
  assert.deepEqual(lines, [
    "Gate passed for the project. 2 checks: 2 passed.",
    "  pass  lint  0.1s",
    "  pass  test  4.2s",
  ]);
});

test("the failing lines are the ones that look like failures, or else the last lines", () => {
  assert.deepEqual(failingLines(["ok 1", "not ok 2 - adds", "ok 3", "Error: boom", "done"]), {
    matched: 2,
    shown: ["not ok 2 - adds", "Error: boom"],
  });
  // A crash with no failure words: the end of the output says why.
  const crash = ["starting", "step 1", "step 2", "step 3", "step 4", "Segmentation fault", "core dumped"];
  assert.deepEqual(failingLines(crash), { matched: 0, shown: crash.slice(-5) });
  // The marks test runners use, written as escapes since the source is ASCII.
  for (const mark of ["✖", "✗", "×", "❌"]) assert.equal(failingLines([`${mark} adds`, "fine"]).matched, 1, mark);
  // Words inside other words do not count.
  assert.equal(failingLines(["terrorism", "failsafe mode", "unexpectedly fine"]).matched, 0);
});

test("colour codes and carriage returns are taken out of the output before it is read", () => {
  const output = Buffer.from("\u001b[31mnot ok 1\u001b[39m - adds\r\n50%\r100%\r\n\n  \n\u001b]0;title\u0007done\n");
  assert.deepEqual(outputLines(output), ["not ok 1 - adds", "50%", "100%", "done"]);
});

test("how a check ended is said in a few words", () => {
  const ended = (overrides: Partial<CheckRun>, minutes = 10) =>
    howItEnded({ ...check("test", "fail", run("", overrides)), timeoutMinutes: minutes });
  assert.equal(ended({ exit: 0, ms: 1234 }), "1.2s");
  assert.equal(ended({ exit: 2 }), "exit 2 after 4.2s");
  assert.equal(ended({ exit: 127 }), "exit 127 after 4.2s: the command was not found");
  assert.equal(ended({ exit: 126 }), "exit 126 after 4.2s: the command cannot be run");
  assert.equal(ended({ exit: null, signal: "SIGTERM", timedOut: true }, 1), "stopped at its time limit of 1 minute");
  assert.equal(ended({ exit: null, signal: "SIGTERM", timedOut: true }), "stopped at its time limit of 10 minutes");
  assert.equal(ended({ exit: null, signal: "SIGKILL" }), "stopped by SIGKILL after 4.2s");
  assert.equal(ended({ exit: null, error: "spawn sh ENOENT" }), "could not be started: spawn sh ENOENT");
  assert.equal(howItEnded(check("test", "not-run", null)), "not run");
});

test("a story's test files reach the command as one word each, whatever is in their names", {
  skip: process.platform === "win32" && "v0.1 quotes for the POSIX shell; Windows comes in v0.3 (TD-23)",
}, () => {
  const files = [
    "test/a.test.js",
    "test/it's here.test.js",
    "test/$HOME.test.js",
    "test/[id]/*.test.js",
    "test/a;b|c.js",
  ];
  const command = filesCommand("printf '%s\\n' {files}", files);
  const printed = execFileSync("/bin/sh", ["-c", command], { encoding: "utf8" });
  assert.deepEqual(printed.trimEnd().split("\n"), files);
  // A "$" in a path is not read as a replacement pattern either.
  assert.equal(filesCommand("x {files}", ["$&.js"]), "x '$&.js'");
});
