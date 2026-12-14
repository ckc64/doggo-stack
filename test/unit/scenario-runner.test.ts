// S-032: the scenario runner, without starting Claude Code: what it passes, what it reads back, and what it records.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  claudeArgs,
  LOGIN_ENV,
  loginRefusal,
  modesOffered,
  parseStream,
  recordRun,
  SCENARIO_CAP_USD,
  type Session,
  scenariosAsked,
  sessionEnv,
  subagentsStarted,
  summarise,
  toolCalls,
  toolResults,
} from "../scenario/runner.ts";

const after = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

test("AC-1: a session is headless, with the scenario's cap passed to Claude Code's own budget option", () => {
  assert.equal(SCENARIO_CAP_USD, 3);
  const args = claudeArgs("/unleash S-001 unattended", { capUsd: SCENARIO_CAP_USD, model: "sonnet" });
  assert.equal(after(args, "-p"), "/unleash S-001 unattended");
  assert.equal(after(args, "--max-budget-usd"), "3.00");
  assert.equal(after(args, "--output-format"), "stream-json");
  assert.equal(after(args, "--setting-sources"), "project,local", "the person's own settings are not loaded");
  assert.ok(args.includes("--no-session-persistence"));
  const settings = JSON.parse(after(args, "--settings") ?? "{}");
  assert.equal(settings.sandbox.enabled, true);
  assert.equal(settings.sandbox.allowUnsandboxedCommands, false);
  assert.equal(settings.disableClaudeAiConnectors, true, "the account's connectors are not loaded");
  assert.ok(args.includes("--strict-mcp-config"));
  assert.deepEqual(JSON.parse(after(args, "--mcp-config") ?? ""), { mcpServers: {} });
  assert.ok(
    !args.includes("--dangerously-skip-permissions") && after(args, "--permission-mode") !== "bypassPermissions",
  );
  const quiet = claudeArgs("answer", { capUsd: 0.5, model: "sonnet", disallowedTools: ["Bash", "Read"] });
  assert.equal(after(quiet, "--disallowedTools"), "Bash,Read");
});

test("AC-1: scenarios run only when asked for, never in the tests of every commit", () => {
  assert.equal(scenariosAsked({}), false);
  assert.equal(scenariosAsked({ npm_lifecycle_event: "test" }), false);
  assert.equal(scenariosAsked({ npm_lifecycle_event: "scenarios" }), true);
  assert.equal(scenariosAsked({ npm_lifecycle_event: "platform-checks" }), true);
  assert.equal(scenariosAsked({ DOGGO_STACK_SCENARIOS: "1" }), true);
  const scripts = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).scripts;
  assert.match(scripts.scenarios, /test\/scenario\/scenarios\.test\.ts/);
  assert.match(scripts["platform-checks"], /test\/scenario\/platform\.test\.ts/);
});

const STREAM = [
  JSON.stringify({ type: "system", subtype: "init" }),
  JSON.stringify({
    type: "assistant",
    message: {
      content: [
        { type: "text", text: "Starting." },
        { type: "tool_use", name: "Bash", input: { command: "node .doggo-stack/bin/doggo-stack.mjs gate" } },
        { type: "tool_use", name: "Task", input: { subagent_type: "watchdog", prompt: "Review S-001" } },
      ],
    },
  }),
  JSON.stringify({
    type: "user",
    message: {
      content: [{ type: "tool_result", content: [{ type: "text", text: "Gate failed for S-001. 1 check" }] }],
    },
  }),
  JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "Recorded." }] } }),
  JSON.stringify({
    type: "result",
    subtype: "success",
    total_cost_usd: 1.25,
    num_turns: 12,
    result: "Done: S-001.",
    modelUsage: { "claude-sonnet-5-5": {} },
  }),
  '{"type":"assistant","message":{"content":[{"type":"te',
].join("\n");

test("AC-1: what a session did is read back from its stream, a line cut short included", () => {
  const events = parseStream(STREAM);
  assert.equal(events.length, 5);
  const summary = summarise(events);
  assert.equal(summary.estimateUsd, 1.25);
  assert.equal(summary.turns, 12);
  assert.equal(summary.subtype, "success");
  assert.equal(summary.answer, "Done: S-001.");
  assert.equal(toolCalls(events).length, 2);
  assert.deepEqual(toolResults(events), ["Gate failed for S-001. 1 check", "Recorded."]);
  assert.deepEqual(subagentsStarted(events), ["watchdog"]);
  assert.equal(summarise([]).result, null);
});

test("AC-1: a session runs only on a Claude subscription, so that it costs nothing", () => {
  // What "claude auth status" printed on Claude Code 2.1.340, logged in to claude.ai, and with each variable set.
  const subscription = { loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", subscriptionType: "max" };
  assert.equal(loginRefusal(subscription), null);
  assert.match(loginRefusal({ ...subscription, apiKeySource: "ANTHROPIC_API_KEY" }) ?? "", /API key/);
  assert.match(
    loginRefusal({ loggedIn: true, authMethod: "third_party", apiProvider: "bedrock", subscriptionType: null }) ?? "",
    /bedrock, which bills per use/,
  );
  assert.match(
    loginRefusal({ loggedIn: true, authMethod: "oauth_token", apiProvider: "firstParty", subscriptionType: null }) ??
      "",
    /a token, which may bill/,
    "a token's plan cannot be told",
  );
  assert.match(loginRefusal({ ...subscription, subscriptionType: null }) ?? "", /no subscription/);
  assert.match(loginRefusal({ loggedIn: false }) ?? "", /not logged in/);
  assert.match(loginRefusal(null) ?? "", /not logged in/, "no answer, or not JSON, is refused");

  const others = Object.fromEntries(LOGIN_ENV.map((name) => [name, "1"]));
  const env = sessionEnv({ ...others, PATH: "/usr/bin" });
  for (const name of LOGIN_ENV) assert.equal(env[name], undefined, `${name} does not reach a session`);
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.ENABLE_CLAUDEAI_MCP_SERVERS, "false");
  for (const name of [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDE_CODE_USE_BEDROCK",
  ])
    assert.ok(LOGIN_ENV.includes(name), name);
});

test("AC-5: each run records its result, Claude Code's usage estimate and its version, with each session's events beside it", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "doggo-scenario-results-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const events = parseStream(STREAM);
  const session: Session = { events, ...summarise(events), exitCode: 0, stderr: "", durationMs: 1000 };
  const path = recordRun(
    {
      scenario: "C",
      title: "resume after a clear",
      passed: false,
      failures: ["the answer does not name S-001"],
      sessions: [session, { ...session, estimateUsd: 0.5 }],
      agentVersion: "2.1.340",
      model: "sonnet",
      project: "/tmp/project",
    },
    dir,
    new Date("2026-12-11T10:00:00.000Z"),
  );
  const record = JSON.parse(readFileSync(path, "utf8"));
  assert.equal(record.result, "fail");
  assert.deepEqual(record.failures, ["the answer does not name S-001"]);
  assert.equal(record.estimateUsd, 1.75);
  assert.equal(record.capUsd, 3);
  assert.equal(record.agentVersion, "2.1.340");
  assert.deepEqual(record.models, ["claude-sonnet-5-5"]);
  assert.equal(typeof record.doggoStack, "string");
  assert.deepEqual(readdirSync(dir).sort(), [
    "2026-12-11T10-00-00-000Z-C.1.jsonl",
    "2026-12-11T10-00-00-000Z-C.2.jsonl",
    "2026-12-11T10-00-00-000Z-C.json",
  ]);
  assert.equal(readFileSync(join(dir, record.sessions[0].events), "utf8").trim().split("\n").length, 5);
});

test("S-039 AC-1: the platform check reads the permission modes the installed version offers from its help", () => {
  const help = `Options:
  --permission-mode <mode>              Permission mode to use for the session
                                        (choices: "acceptEdits", "auto",
                                        "bypassPermissions", "manual",
                                        "dontAsk", "plan")
  --plugin-dir <path>                   Load plugins (choices: "not", "these")
`;
  assert.deepEqual(modesOffered(help), ["acceptEdits", "auto", "bypassPermissions", "manual", "dontAsk", "plan"]);
  assert.deepEqual(modesOffered("Options:\n  --model <model>  The model\n"), []);
});
