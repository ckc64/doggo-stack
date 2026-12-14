// S-061 AC-4 and AC-5: the agent is told to leave what was refused alone, and a run's record holds what the reviewer's
// guard refused, as well as what the main guard did.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadContent } from "../../src/core/content.ts";
import { REFUSED_PATH, RUN_PATH } from "../../src/core/run.ts";
import { runCli } from "../helpers/cli.ts";
import { plantLock } from "../helpers/lock.ts";
import { arm, loopProject, ok, pause } from "../helpers/loop.ts";

const content = loadContent();
const guide = readFileSync(new URL("../../docs/UNATTENDED.md", import.meta.url), "utf8");

// ---------------------------------------------------------------- AC-4: what the agent is told

test("S-061 AC-4: the rules that are always loaded say not to get a refused thing another way", () => {
  const [rules = ""] = Object.entries(content)
    .filter(([key]) => key.startsWith("rules/"))
    .map(([, text]) => text);
  const about = rules.split("\n").filter((line) => line.startsWith("- ") && /refused/.test(line));
  assert.equal(about.length, 1, "one rule is about what was refused");
  assert.match(about[0] as string, /another way/);
  assert.match(about[0] as string, /script/, "it names the way around that was used");
});

test("S-061 AC-4: /unleash says what to do in place of it, in each mode", () => {
  const skill = content["skills/unleash/SKILL.md"] ?? "";
  const modes = skill.slice(skill.indexOf("## Modes"));
  const rows = modes.split("\n").filter((line) => line.startsWith("|") && /refused/i.test(line.split("|")[1] ?? ""));
  assert.equal(rows.length, 1, "one row of the modes is for a refusal");
  const [, , hitl = "", unattended = ""] = (rows[0] as string).split("|");
  assert.match(hitl, /person|ask/i);
  assert.match(unattended, /go on without it/i);
  assert.match(unattended, /doggo-stack story block <id> --reason/);
});

// ---------------------------------------------------------------- AC-5: the run's record

const asked = (command: string) => JSON.stringify({ tool_name: "Bash", tool_input: { command } });
const reviewer = (root: string, command: string) =>
  runCli(root, ["hook", "claude-code", "PreToolUse", "reviewer"], { input: asked(command) });
const recorded = (root: string) =>
  (JSON.parse(readFileSync(join(root, RUN_PATH), "utf8")).refused as { command: string; reason: string }[]).map(
    ({ command, reason }) => [command, reason] as const,
  );

test("S-061 AC-5: what the reviewer's guard refused during a run is in the run's record, in order", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  assert.equal(reviewer(root, "git diff --stat").status, 0);
  assert.equal(reviewer(root, "npm test").status, 2);
  const main = runCli(root, ["hook", "claude-code", "PreToolUse"], { input: asked("rm -rf src") });
  assert.equal(JSON.parse(main.stdout).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(reviewer(root, "git diff | head").status, 2);

  const said = ok(pause(root)).stdout;
  assert.deepEqual(
    recorded(root).map(([command]) => command),
    ["npm test", "rm -rf src", "git diff | head"],
  );
  assert.match(recorded(root)[0]?.[1] ?? "", /reviewer/, "the record says whose guard refused it");
  assert.match(said, /npm test/, "a person is told as the run is disarmed");
});

test("S-061 AC-5: a command of the reviewer's that both guards refuse is in the record once", async (t) => {
  const root = await loopProject(t);
  ok(arm(root, "S-001", "--mode", "unattended"));
  const main = () => runCli(root, ["hook", "claude-code", "PreToolUse"], { input: asked("rm -rf src") });
  // Claude Code asks both hooks about a subagent's command, in either order.
  main();
  reviewer(root, "rm -rf src");
  reviewer(root, "npm test");
  reviewer(root, "rm -rf test");
  runCli(root, ["hook", "claude-code", "PreToolUse"], { input: asked("rm -rf test") });
  assert.match(ok(pause(root)).stdout, /refused 3 commands/);
  assert.deepEqual(
    recorded(root).map(([command]) => command),
    ["rm -rf src", "npm test", "rm -rf test"],
  );
});

test("S-061 AC-5: with no run armed nothing is written, and a record that cannot be written changes no verdict", async (t) => {
  const root = await loopProject(t);
  assert.equal(reviewer(root, "npm test").status, 2);
  assert.equal(existsSync(join(root, REFUSED_PATH)), false);

  ok(arm(root));
  plantLock(root, { pid: process.pid });
  const refused = reviewer(root, "npm test");
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /^The watchdog reviewer reads only\./);
  assert.equal(reviewer(root, "git status").status, 0);
});

test("S-061 AC-5: the guide says whose refusals the record holds, and that Claude Code's own are not there", () => {
  const said = guide.split("\n").filter((line) => /the run records each command/.test(line));
  assert.equal(said.length, 1);
  assert.match(said[0] as string, /reviewer/);
  assert.match(guide, /Claude Code itself refused[^.]*not in the run's record/);
});
