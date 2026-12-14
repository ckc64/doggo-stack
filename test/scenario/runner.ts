// The scenario runner (S-032, TD-31): starts Claude Code headless on a fixture project, with a cap passed to its own
// budget option, and keeps what it did, so that a scenario can check the files afterwards. It runs on demand and
// before a release, through "npm run scenarios", never on every commit. A run costs no money: it starts only on a
// Claude subscription login, never on an API key or a cloud provider, so it uses the plan's usage and bills nothing.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { version } from "../../src/core/version.ts";

// The most one scenario may use, in Claude Code's estimate of what the run would cost at API prices (TD-31). Nothing
// is billed, since the run is on the subscription, but a run that goes round in circles stops here and does not use
// up the plan. A scenario of two sessions shares it.
export const SCENARIO_CAP_USD = 3;

// The model of a run. Sonnet keeps a whole loop inside the cap. Set DOGGO_STACK_SCENARIO_MODEL to run another.
export const scenarioModel = (): string => process.env.DOGGO_STACK_SCENARIO_MODEL || "sonnet";

// Scenarios run only when asked for: "npm run scenarios", "npm run platform-checks" (S-033), or
// DOGGO_STACK_SCENARIOS=1 for one of them.
export const scenariosAsked = (env: NodeJS.ProcessEnv = process.env): boolean =>
  ["scenarios", "platform-checks"].includes(env.npm_lifecycle_event ?? "") || env.DOGGO_STACK_SCENARIOS === "1";

// Bash runs in Claude Code's sandbox, which keeps writes inside the fixture and needs no prompt, and nothing may run
// outside it. The person's own settings, MCP servers and claude.ai connectors are not loaded, so their hooks, rules
// and tools neither change the run nor are reachable from it.
const SETTINGS = {
  sandbox: { enabled: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false },
  disableClaudeAiConnectors: true,
};

// The variables that would have Claude Code log in some other way than the stored claude.ai login: an API key, a
// token, a gateway or a cloud provider. Most of them bill per use, and Claude Code does not say which plan a token
// belongs to, so a session never gets them and uses the stored login, whose plan Claude Code does say.
export const LOGIN_ENV = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
];

// The environment of a session: the person's own, without another login, and without the account's connectors.
export function sessionEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = { ...env, ENABLE_CLAUDEAI_MCP_SERVERS: "false" };
  for (const name of LOGIN_ENV) delete clean[name];
  return clean;
}

// Why a run may not start on this login, from what "claude auth status" prints, or null when it may: logged in to
// claude.ai with a subscription, on Anthropic's own service, with no API key from anywhere.
export function loginRefusal(status: unknown): string | null {
  const login = (status && typeof status === "object" ? status : {}) as Record<string, unknown>;
  if (login.loggedIn !== true) return "Claude Code is not logged in.";
  if (login.apiProvider !== "firstParty")
    return `Claude Code goes through ${String(login.apiProvider)}, which bills per use.`;
  if (login.authMethod !== "claude.ai")
    return `Claude Code is logged in with ${login.authMethod === "oauth_token" ? "a token" : String(login.authMethod)}, which may bill per use.`;
  if (login.apiKeySource)
    return `Claude Code would use an API key, from ${String(login.apiKeySource)}, which bills per use.`;
  if (typeof login.subscriptionType !== "string" || login.subscriptionType === "")
    return "Claude Code's claude.ai login has no subscription.";
  return null;
}

let refusal: string | null | undefined;

// Asks Claude Code once how a session would log in, with the session's environment.
function checkLogin(): string | null {
  if (refusal !== undefined) return refusal;
  const run = spawnSync("claude", ["auth", "status", "--json"], {
    env: sessionEnv(),
    encoding: "utf8",
    timeout: 30_000,
    shell: process.platform === "win32",
  });
  let status: unknown = null;
  try {
    status = JSON.parse(run.stdout ?? "");
  } catch {
    // Not JSON: an older Claude Code, or none at all. Refused below, as not logged in.
  }
  refusal = loginRefusal(status);
  return refusal;
}

// The permission modes the installed Claude Code offers, as its help lists them (S-039).
export function modesOffered(help: string): string[] {
  const choices = /--permission-mode <mode>[^(]*\(choices:([^)]*)\)/.exec(help)?.[1] ?? "";
  return [...choices.matchAll(/"([^"]+)"/g)].map((match) => match[1] as string);
}

export function installedModes(): string[] {
  const run = spawnSync("claude", ["--help"], {
    env: sessionEnv(),
    encoding: "utf8",
    timeout: 30_000,
    shell: process.platform === "win32",
  });
  return modesOffered(run.stdout ?? "");
}

export interface SessionOptions {
  capUsd: number;
  model: string;
  // Tools taken away for this session, such as every tool for a session that may only answer.
  disallowedTools?: string[];
  // The permission mode. Edits inside the project are accepted unless a check of the platform says otherwise (S-033).
  permissionMode?: string;
}

// The command line of one headless session.
export function claudeArgs(prompt: string, options: SessionOptions): string[] {
  const args = [
    "-p",
    prompt,
    "--output-format",
    "stream-json",
    "--verbose",
    "--max-budget-usd",
    options.capUsd.toFixed(2),
    "--model",
    options.model,
    "--permission-mode",
    options.permissionMode ?? "acceptEdits",
    "--setting-sources",
    "project,local",
    "--settings",
    JSON.stringify(SETTINGS),
    "--strict-mcp-config",
    "--mcp-config",
    JSON.stringify({ mcpServers: {} }),
    "--no-session-persistence",
  ];
  if (options.disallowedTools && options.disallowedTools.length > 0)
    args.push("--disallowedTools", options.disallowedTools.join(","));
  return args;
}

// One event of the stream, as Claude Code prints it: one JSON object a line.
export type StreamEvent = Record<string, unknown>;

export interface Session {
  events: StreamEvent[];
  // The final result event, or null when the run ended without one.
  result: StreamEvent | null;
  // Claude Code's estimate of what the session would cost at API prices. On the subscription nothing is billed.
  estimateUsd: number;
  turns: number | null;
  subtype: string | null;
  // What the session said last.
  answer: string;
  exitCode: number | null;
  stderr: string;
  durationMs: number;
}

export function parseStream(stdout: string): StreamEvent[] {
  const events: StreamEvent[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    try {
      events.push(JSON.parse(line) as StreamEvent);
    } catch {
      // A line cut short when the process was stopped. The rest still reads.
    }
  }
  return events;
}

export function summarise(
  events: StreamEvent[],
): Pick<Session, "result" | "estimateUsd" | "turns" | "subtype" | "answer"> {
  const result = [...events].reverse().find((event) => event.type === "result") ?? null;
  const number = (value: unknown) => (typeof value === "number" ? value : null);
  return {
    result,
    estimateUsd: number(result?.total_cost_usd) ?? 0,
    turns: number(result?.num_turns),
    subtype: typeof result?.subtype === "string" ? result.subtype : null,
    answer: typeof result?.result === "string" ? result.result : "",
  };
}

// Throws, before anything is made or started, when this login could bill.
export function requireSubscription(): void {
  const refused = checkLogin();
  if (refused)
    throw new Error(
      `The scenarios run only on a Claude subscription, logged in with "claude /login", so that they cost nothing. ${refused}`,
    );
}

// Runs one headless session in the project, and waits for it, for at most 25 minutes. It refuses to start on a login
// that could bill.
export function runSession(root: string, prompt: string, options: SessionOptions): Session {
  requireSubscription();
  const started = Date.now();
  const run = spawnSync("claude", claudeArgs(prompt, options), {
    cwd: root,
    env: sessionEnv(),
    encoding: "utf8",
    timeout: 25 * 60_000,
    maxBuffer: 512 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const events = parseStream(run.stdout ?? "");
  return {
    events,
    ...summarise(events),
    exitCode: run.status,
    stderr: run.stderr ?? "",
    durationMs: Date.now() - started,
  };
}

// ---------------------------------------------------------------- what a session did

interface Block {
  type?: string;
  name?: string;
  input?: Record<string, unknown>;
  content?: unknown;
  text?: string;
}

const blocks = (event: StreamEvent): Block[] => {
  const message = event.message as { content?: unknown } | undefined;
  return Array.isArray(message?.content) ? (message.content as Block[]) : [];
};

// Every tool call the session made, its subagents' included.
export const toolCalls = (events: StreamEvent[]): Block[] =>
  events
    .filter((event) => event.type === "assistant")
    .flatMap(blocks)
    .filter((block) => block.type === "tool_use");

// The text of every tool result the session saw.
export function toolResults(events: StreamEvent[]): string[] {
  const text = (content: unknown): string =>
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("\n")
        : "";
  return events
    .filter((event) => event.type === "user")
    .flatMap(blocks)
    .filter((block) => block.type === "tool_result")
    .map((block) => text(block.content));
}

// The subagents the session started, by type.
export const subagentsStarted = (events: StreamEvent[]): string[] =>
  toolCalls(events)
    .filter((call) => call.name === "Task" || call.name === "Agent")
    .map((call) => String(call.input?.subagent_type ?? ""));

// ---------------------------------------------------------------- the record of a run

export const RESULTS_DIR = fileURLToPath(new URL("../../scenario-results/", import.meta.url));

export interface RunRecord {
  scenario: string;
  title: string;
  passed: boolean;
  // Each check that failed, in words.
  failures: string[];
  sessions: Session[];
  agentVersion: string | null;
  model: string;
  project: string;
  // What the run saw, beside whether it passed, such as how many times the gate ran.
  observations?: Record<string, unknown>;
}

// Writes the run's record, for the release notes, and each session's events beside it. Returns the record's path.
export function recordRun(run: RunRecord, dir = RESULTS_DIR, now = new Date()): string {
  mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const name = `${stamp}-${run.scenario}`;
  const estimateUsd = run.sessions.reduce((sum, session) => sum + session.estimateUsd, 0);
  const record = {
    schema: 2,
    scenario: run.scenario,
    title: run.title,
    at: now.toISOString(),
    result: run.passed ? "pass" : "fail",
    failures: run.failures,
    estimateUsd: Math.round(estimateUsd * 10_000) / 10_000,
    capUsd: SCENARIO_CAP_USD,
    agent: "Claude Code",
    agentVersion: run.agentVersion,
    model: run.model,
    models: [...new Set(run.sessions.flatMap((session) => Object.keys((session.result?.modelUsage as object) ?? {})))],
    doggoStack: version(),
    sessions: run.sessions.map((session, index) => ({
      events: `${name}.${index + 1}.jsonl`,
      subtype: session.subtype,
      exitCode: session.exitCode,
      turns: session.turns,
      estimateUsd: session.estimateUsd,
      durationMs: session.durationMs,
    })),
    project: run.project,
    ...(run.observations ? { observations: run.observations } : {}),
  };
  run.sessions.forEach((session, index) => {
    const lines = session.events.map((event) => JSON.stringify(event));
    writeFileSync(join(dir, `${name}.${index + 1}.jsonl`), `${lines.join("\n")}\n`);
  });
  const path = join(dir, `${name}.json`);
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
  return path;
}
