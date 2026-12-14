// S-015: which changes a person must see before Done, how a confirmation is compared with them, and how Done judges
// each piece of evidence by the bindings that matter to it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type DoneInput,
  judgeDone,
  type ProtectedPaths,
  protectedChanges,
  recordText,
  sameChanges,
} from "../../src/core/closing.ts";
import { DEFAULT_SENSITIVE_PATHS, DEFAULT_TEST_PATHS } from "../../src/core/config.ts";
import { BINDINGS, current, files, readyInput, stale, TEST } from "../helpers/verdict.ts";

const PATHS: ProtectedPaths = {
  tests: DEFAULT_TEST_PATHS,
  sensitive: DEFAULT_SENSITIVE_PATHS,
  own: [".doggo-stack/**", ".claude/settings.json"],
  ownFiles: new Set([".claude/rules/doggo-stack.md", ".gitignore"]),
};

test("AC-5: a test there at the start is listed when changed or deleted, and a test added is not", () => {
  const start = files({ "test/a.test.js": "1", "src/b.spec.ts": "1", "src/app.js": "1" });
  const now = files({ "test/a.test.js": "2", "src/app.js": "2", "test/new.test.js": "1" });
  assert.deepEqual(protectedChanges(start, now, PATHS), [
    { path: "src/b.spec.ts", change: "deleted", why: "test" },
    { path: "test/a.test.js", change: "changed", why: "test" },
  ]);
});

test("AC-5: DOGGO Stack's files and the agent's settings are listed whatever the config says, added ones too", () => {
  const start = files({ ".gitignore": "1", ".claude/settings.json": "1" });
  const now = files({
    ".gitignore": "2",
    ".claude/settings.json": "2",
    ".doggo-stack/config.json": "1",
    ".claude/rules/doggo-stack.md": "1",
  });
  const none: ProtectedPaths = { ...PATHS, tests: [], sensitive: [] };
  assert.deepEqual(
    protectedChanges(start, now, none).map((change) => `${change.change} ${change.path} ${change.why}`),
    [
      "added .claude/rules/doggo-stack.md own",
      "changed .claude/settings.json own",
      "added .doggo-stack/config.json own",
      "changed .gitignore own",
    ],
  );
});

test("AC-5: a sensitive path is listed for any change, and an unchanged file never is", () => {
  const start = files({ "package.json": "1", ".github/workflows/ci.yml": "1", Makefile: "1" });
  const now = files({ "package.json": "2", Makefile: "1", "jest.config.js": "1" });
  assert.deepEqual(protectedChanges(start, now, PATHS), [
    { path: ".github/workflows/ci.yml", change: "deleted", why: "sensitive" },
    { path: "jest.config.js", change: "added", why: "sensitive" },
    { path: "package.json", change: "changed", why: "sensitive" },
  ]);
});

test("AC-5: a confirmation holds only for the same changes, in any order", () => {
  const a = { path: "a", change: "changed", why: "test" } as const;
  const b = { path: "b", change: "deleted", why: "sensitive" } as const;
  assert.equal(sameChanges([a, b], [b, a]), true);
  assert.equal(sameChanges([a], [a, b]), false);
  assert.equal(sameChanges([a], [{ ...a, change: "deleted" }]), false);
  assert.equal(sameChanges([], []), true);
});

// ---------------------------------------------------------------- what Done needs, one piece of evidence at a time

const CHANGE = { path: "test/greet.test.js", change: "deleted", why: "test" } as const;
const ready = readyInput;
const problems = (change: (input: DoneInput) => void) =>
  judgeDone(ready(change)).problems.map((problem) => problem.text);

test("AC-1: with every piece current, nothing stands between the story and Done", () => {
  assert.deepEqual(judgeDone(ready()).problems, []);
  assert.deepEqual(
    judgeDone(
      ready((input) => {
        input.gate = { state: "missing" };
        input.review = { state: "missing" };
      }),
    ).problems.map((problem) => problem.step),
    ["gate-missing", "review"],
  );
});

test("AC-1: a gate that ran no checks, or did not run a test file the story lists now, is refused", () => {
  assert.deepEqual(
    problems((input) => {
      input.gate = current("gate", { checks: [], storyTests: [TEST] }, "not-run");
    }),
    ["The gate ran no checks, since none are set in the config. Nothing that ran no check can close a story."],
  );
  assert.deepEqual(
    problems((input) => {
      input.story.tests = [TEST, "test/other.test.js"];
    }),
    [
      'The gate did not run test/other.test.js, which S-001 lists now. Run "node .doggo-stack/bin/doggo-stack.mjs gate".',
    ],
  );
});

test("AC-3: red must have been seen, with these criteria and gates, on any content", () => {
  const why = "A feature must show its tests failing before its code is written (TD-27).";
  assert.deepEqual(
    problems((input) => {
      input.red = { state: "missing" };
    }),
    [`Red was never seen for S-001. ${why}`],
  );
  assert.deepEqual(
    problems((input) => {
      input.red = stale(input.red, "fingerprint", "spec");
    }),
    [`Red is out of date: the criteria changed after it was seen. ${why}`],
  );
  assert.deepEqual(
    problems((input) => {
      input.red = current("red", { files: [TEST] }, "fail");
    }),
    [`Red was not seen for S-001: its tests did not fail. ${why}`],
  );
  assert.deepEqual(
    problems((input) => {
      input.red = stale(input.red, "fingerprint");
    }),
    [],
  );
  assert.deepEqual(
    problems((input) => {
      input.story.type = "refactor";
      input.red = { state: "missing" };
    }),
    [],
  );
});

test("AC-3: the test named for a criterion must be there, listed by the story, and among those seen failing", () => {
  assert.deepEqual(
    problems((input) => {
      input.files = files({});
    }),
    [`AC-1 is shown by ${TEST}, which is not there any more.`],
  );
  assert.deepEqual(
    problems((input) => {
      input.story.tests = [];
    }),
    [`AC-1 is shown by ${TEST}, which S-001 no longer lists in "tests".`],
  );
  assert.deepEqual(
    problems((input) => {
      input.red = current("red", { files: ["test/other.test.js"] });
    }),
    [`AC-1 is shown by ${TEST}, which was not among the tests seen failing.`],
  );
});

test("AC-3: the mapping holds for its criteria, whatever the code and gates did since", () => {
  assert.deepEqual(
    problems((input) => {
      input.verify = stale(input.verify, "fingerprint", "gates");
    }),
    [],
  );
  assert.deepEqual(
    problems((input) => {
      input.verify = stale(input.verify, "spec");
    }),
    [
      'AC-1 has no test named for it. Map each to one of S-001\'s tests with "node .doggo-stack/bin/doggo-stack.mjs story verify S-001 AC-1:<test file>".',
    ],
  );
});

test("AC-4 and AC-5: a sign off and a confirmation hold only for the content they were given on", () => {
  const confirmed = (input: DoneInput) => {
    input.changes = [CHANGE];
    input.signoff = current("signoff", { criteria: {}, protected: [CHANGE] });
    input.story.criteria = input.story.criteria.filter((criterion) => criterion.kind === "test");
  };
  assert.deepEqual(problems(confirmed), []);
  assert.deepEqual(
    problems((input) => {
      confirmed(input);
      input.signoff = stale(input.signoff, "gates");
    }),
    [],
  );
  assert.deepEqual(
    problems((input) => {
      confirmed(input);
      input.signoff = stale(input.signoff, "fingerprint");
    }),
    [
      "S-001 changed files that a person must see: test/greet.test.js (deleted). A sign off was given, and the code changed after it, so it no longer counts. " +
        'A person confirms them in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story signoff S-001".',
    ],
  );
  assert.deepEqual(
    problems((input) => {
      input.signoff = stale(input.signoff, "fingerprint");
    }),
    [
      "AC-2 is not signed off. A sign off was given, and the code changed after it, so it no longer counts. " +
        'A person signs off in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story signoff S-001".',
    ],
  );
});

test("AC-5: a confirmation of other changes than those found now does not count", () => {
  const other = { path: "package.json", change: "changed", why: "sensitive" } as const;
  assert.deepEqual(
    problems((input) => {
      input.changes = [CHANGE, other];
      input.signoff = current("signoff", {
        criteria: { "AC-2": { note: "Read it on a phone", evidence: [] } },
        protected: [CHANGE],
      });
    }),
    [
      "S-001 changed files that a person must see: test/greet.test.js (deleted), package.json (changed). " +
        'A person confirms them in a terminal with "node .doggo-stack/bin/doggo-stack.mjs story signoff S-001".',
    ],
  );
});

test("AC-6: only a finding at critical or high stops Done, and the record counts the lower ones", () => {
  const findings =
    (...severities: string[]) =>
    (input: DoneInput) => {
      input.review = current("review", {
        findings: severities.map((severity) => ({ severity, text: `A ${severity} one.` })),
      });
    };
  assert.deepEqual(problems(findings("medium", "low")), []);
  assert.deepEqual(problems(findings("high", "low")), [
    "The review has 1 open finding at critical or high: A high one. Fix it, run the gate, and record a new review.",
  ]);
  const verdict = judgeDone(ready(findings("medium", "low")));
  assert.match(
    recordText({ verdict, fingerprint: BINDINGS.fingerprint, date: "2026-12-11", changes: [] }),
    /^Review: no open finding at critical or high, and 2 lower\.$/m,
  );
});

test("AC-7: a pipe in any text of the record is escaped, so its tables read as tables", () => {
  const verdict = judgeDone(
    ready((input) => {
      input.signoff = current("signoff", {
        criteria: { "AC-2": { note: "Phone | tablet", evidence: ["shots/a|b.png"] } },
        protected: [],
      });
    }),
  );
  const text = recordText({ verdict, fingerprint: BINDINGS.fingerprint, date: "2026-12-11", changes: [] });
  assert.match(text, /^\| AC-2 \| manual \| signed off: Phone \\\| tablet \(evidence: shots\/a\\\|b\.png\) \|$/m);
});
