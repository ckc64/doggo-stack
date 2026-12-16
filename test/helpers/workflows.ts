// The workflows of GitHub Actions, read as data, for the tests of CI and of the publish (S-063, S-064).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { load } from "js-yaml";

export type Step = {
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
  name?: string;
  env?: Record<string, string>;
};
export type Job = {
  if?: string;
  needs?: string | string[];
  environment?: string;
  permissions?: Record<string, string>;
  steps: Step[];
  strategy?: { matrix: Record<string, unknown> };
};
export type Workflow = { on: Record<string, unknown>; permissions?: Record<string, string>; jobs: Record<string, Job> };

// Read as Unix text: a Windows checkout has CRLF line endings.
export const workflow = (root: string, name: string): Workflow =>
  load(readFileSync(join(root, ".github/workflows", name), "utf8").replace(/\r\n/g, "\n")) as Workflow;

// An expression of a workflow, worked out with the values given for the words it uses. It knows only those words, so
// one that uses another is not taken for granted.
export function worked(expression: string, values: Record<string, unknown>): unknown {
  const inner = /^\$\{\{(.*)\}\}$/s.exec(expression.trim())?.[1] ?? expression;
  let code = inner.replaceAll("fromJSON(", "JSON.parse(");
  // The longest first, so that a word is never taken for the start of a longer one.
  for (const word of Object.keys(values).sort((a, b) => b.length - a.length))
    code = code.replaceAll(word, JSON.stringify(values[word]));
  assert.doesNotMatch(code, /\b(github|matrix|env|vars|secrets|inputs|steps|needs|runner)\./, inner);
  return new Function(`return (${code});`)();
}
