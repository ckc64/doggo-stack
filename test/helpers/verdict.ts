// What Done judges, built in memory, for the tests of judgeDone (S-015) and of the router (S-016). `readyInput` is a
// feature with one test criterion and one manual one, with every piece of evidence current: Done can be written.
import type { DoneInput } from "../../src/core/closing.ts";
import type { Binding, EvidenceRead, Outcome } from "../../src/core/evidence.ts";
import type { Story } from "../../src/core/story.ts";

export const BINDINGS = { fingerprint: "sha256:content", gates: "sha256:gates", spec: "sha256:spec" };
export const TEST = "test/sign-in.test.js";

export const files = (entries: Record<string, string>) => new Map(Object.entries(entries));

export const current = (
  kind: string,
  detail: Record<string, unknown>,
  outcome: Outcome = "pass",
  story = "S-001",
): EvidenceRead => ({
  state: "current",
  evidence: { kind, story, bindings: BINDINGS, outcome, at: "2026-12-11T09:00:00.000Z", detail },
});

export const stale = (read: EvidenceRead, ...changed: Binding[]): EvidenceRead =>
  read.state === "current" ? { state: "stale", evidence: read.evidence, changed } : read;

export function storyOf(id: string, fields: Partial<Story> = {}): Story {
  return {
    id,
    title: `Story ${id}`,
    type: "feature",
    after: [],
    priority: null,
    tests: [TEST],
    status: "Approved",
    approval: null,
    feature: null,
    points: null,
    criteria: [
      { id: "AC-1", text: "Signing in works", kind: "test", line: 1 },
      { id: "AC-2", text: "The page reads well", kind: "manual", line: 2 },
    ],
    record: null,
    ...fields,
  };
}

export function readyInput(change: (input: DoneInput) => void = () => {}, story = storyOf("S-001")): DoneInput {
  const id = story.id;
  const input: DoneInput = {
    story,
    files: files({ [TEST]: "1", "test/other.test.js": "1" }),
    approvedGates: BINDINGS.gates,
    gate: current(
      "gate",
      { checks: [{ name: "test", result: "pass", exit: 0, ms: 1200 }], storyTests: [TEST] },
      "pass",
      id,
    ),
    red: current("red", { files: [TEST] }, "pass", id),
    verify: current("verify", { map: { "AC-1": TEST } }, "pass", id),
    signoff: current(
      "signoff",
      { criteria: { "AC-2": { note: "Read it on a phone", evidence: [] } }, protected: [] },
      "pass",
      id,
    ),
    review: current("review", { findings: [] }, "pass", id),
    changes: [],
  };
  change(input);
  return input;
}
