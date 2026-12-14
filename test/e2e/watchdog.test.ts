// S-026: the watchdog reviewer reads only. Its own PreToolUse entry calls `doggo-stack hook ... reviewer`, which lets
// read-only git commands through and refuses everything else. Unlike the other hooks, it fails closed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runCli } from "../helpers/cli.ts";
import { installedRepo } from "../helpers/install.ts";

const REFUSED = 2;
const guard = (root: string, input: string) =>
  runCli(root, ["hook", "claude-code", "PreToolUse", "reviewer"], { input });
const bash = (command: string) => JSON.stringify({ tool_name: "Bash", tool_input: { command } });

test("AC-1: the reviewer may run git diff, git log, git show and git status", (t) => {
  const root = installedRepo("node-agent", t);
  for (const command of [
    "git diff",
    "git diff --stat HEAD~1",
    "git status --short",
    'git log --since="2026-12-11T09:00:00Z" --oneline',
    "git show HEAD:src/sync.ts",
  ]) {
    const result = guard(root, bash(command));
    assert.equal(result.status, 0, `${command}: ${result.stderr}`);
    assert.equal(result.stdout, "");
  }
});

test("AC-1: anything else the reviewer runs is refused, with the reason for the agent", (t) => {
  const root = installedRepo("node-agent", t);
  for (const command of [
    "rm -rf src",
    "git checkout -- .",
    "git commit -m x",
    "git diff; rm -rf src",
    "git diff | head",
    "git diff > out.txt",
    "git diff --output=out.txt",
    "git log $(rm -rf src)",
    "git -c core.pager=sh diff",
    "node .doggo-stack/bin/doggo-stack.mjs story review S-001 --clean",
    "git diff\nrm -rf src",
  ]) {
    const result = guard(root, bash(command));
    assert.equal(result.status, REFUSED, command);
    assert.match(result.stderr, /^The watchdog reviewer reads only\./, command);
  }
});

test("AC-1: the guard fails closed: a call it cannot read is refused", (t) => {
  const root = installedRepo("node-agent", t);
  for (const input of ["", "not json", "{}", JSON.stringify({ tool_name: "Bash", tool_input: {} })]) {
    const result = guard(root, input);
    assert.equal(result.status, REFUSED, JSON.stringify(input));
  }
  // The other hooks still fail open.
  assert.equal(runCli(root, ["hook", "claude-code", "PreToolUse"], { input: "not json" }).status, 0);
});
