// S-065: a person's command refuses in a shell that an agent started, by the agent's mark in the environment or by the
// agent among the processes the command was started from, which stays when the environment is emptied.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { inAgentShell, type ProcessTable, underAgent } from "../../src/cli/agent-shell.ts";

const table = (rows: [number, number, string][]): ProcessTable =>
  new Map(rows.map(([pid, parent, program]) => [pid, { parent, program }]));
// A command run by Claude Code's shell, in an editor, and one run in a person's own terminal in the same editor.
const PROCESSES = table([
  [1, 0, "launchd"],
  [10, 1, "Cursor"],
  [20, 10, "Cursor Helper (Plugin)"],
  [30, 20, "claude"],
  [40, 30, "zsh"],
  [50, 40, "script"],
  [60, 50, "node"],
  [70, 10, "Cursor Helper"],
  [80, 70, "zsh"],
  [90, 80, "node"],
]);
const none = () => null;

test("S-065: the agent among a command's ancestors marks its shell, with or without the mark in the environment", () => {
  assert.equal(underAgent(60, PROCESSES, [claudeCode], none), true);
  assert.equal(underAgent(90, PROCESSES, [claudeCode], none), false, "a person's own terminal");
  assert.equal(
    inAgentShell({}, 60, [claudeCode], () => PROCESSES),
    true,
    "the environment emptied, as env -i does",
  );
  assert.equal(
    inAgentShell({}, 90, [claudeCode], () => PROCESSES),
    false,
  );
  assert.equal(
    inAgentShell({ CLAUDECODE: "1" }, 90, [claudeCode], () => PROCESSES),
    true,
    "the mark alone",
  );
  // Where ps cannot say, the mark is all there is to go by.
  assert.equal(
    inAgentShell({}, 60, [claudeCode], () => null),
    false,
  );
  // A table that loops ends the walk.
  assert.equal(
    underAgent(
      2,
      table([
        [2, 3, "zsh"],
        [3, 2, "zsh"],
      ]),
      [claudeCode],
      none,
    ),
    false,
  );
});

test("S-065: Claude Code run by node, or through a link, is known by its command line", () => {
  const npm = table([
    [1, 0, "init"],
    [30, 1, "node"],
    [40, 30, "bash"],
    [60, 40, "node"],
  ]);
  const found = (line: string, program = "node") =>
    underAgent(60, new Map([...npm, [30, { parent: 1, program }]]), [claudeCode], (pid) => (pid === 30 ? line : null));
  assert.equal(found("node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js"), true);
  assert.equal(found("node /opt/homebrew/bin/claude --resume"), true, "the link npm makes, as node runs it");
  assert.equal(found("/usr/local/bin/node --no-warnings /usr/local/bin/claude"), true);
  // Claude Code's own installer runs it through a link named claude, which ps can give as a path cut short.
  assert.equal(found("claude", "2.1.346"), true);
  assert.equal(found("/Users/me/.local/bin/claude -c", "/Users/me/.loca"), true);
  assert.equal(found("node /Users/Jo Doe/.npm-global/bin/claude --resume"), true, "a path with a space in it");
  assert.equal(found("node /app/node_modules/@anthropic-ai/claude-agent-sdk/cli.js"), true, "the Agent SDK's copy");
  assert.equal(found("node x.js"), false);
  assert.equal(found("node build.js --out claude"), false, "claude as a word after the script");
  assert.equal(found("node claude-helper.js"), false);
  assert.equal(found("python3 /opt/claude", "python3"), false, "only node or bun runs it as a script");
  assert.equal(found("/usr/bin/vim notes/claude", "vim"), false);
  // A process that is gone by the time ps lists the command lines says nothing.
  assert.equal(found(""), false);
});

// A real process started as Claude Code is, and one started otherwise. The walk stops at the process the test started,
// so that it says the same when the tests themselves run in Claude Code.
test("S-065: Claude Code is found among real processes, installed by npm or by its own installer", (t) => {
  if (process.platform === "win32") return t.skip("ps is not there on Windows");
  const dir = mkdtempSync(join(tmpdir(), "agent-shell-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const shell = pathToFileURL(resolve("src/cli/agent-shell.ts")).href;
  const adapter = pathToFileURL(resolve("src/adapters/claude-code/index.ts")).href;
  const check = join(dir, "check.mjs");
  writeFileSync(
    check,
    `import { processTable, underAgent } from ${JSON.stringify(shell)};
import { claudeCode } from ${JSON.stringify(adapter)};
const table = processTable();
const parent = table.get(process.ppid);
table.set(process.ppid, { ...parent, parent: 0 });
process.stdout.write(String(underAgent(process.pid, table, [claudeCode])));
`,
  );
  // The parent runs the check and passes on what it says.
  const parent = `const { execFileSync } = require("node:child_process");
process.stdout.write(execFileSync(process.execPath, ${JSON.stringify([...process.execArgv, check])}, { encoding: "utf8" }));
`;
  const env = { ...process.env, CLAUDECODE: undefined };
  const run = (program: string, args: string[]) => execFileSync(program, args, { encoding: "utf8", env });
  // npm installs a script named claude, which node runs.
  writeFileSync(join(dir, "claude"), parent);
  assert.equal(run(process.execPath, [join(dir, "claude")]), "true", "a script named claude");
  // Claude Code's own installer links a program named for its version to a name of claude.
  mkdirSync(join(dir, "bin"));
  symlinkSync(process.execPath, join(dir, "bin", "claude"));
  writeFileSync(join(dir, "start.cjs"), parent);
  assert.equal(run(join(dir, "bin", "claude"), [join(dir, "start.cjs")]), "true", "a program run through a link");
  assert.equal(run(process.execPath, [join(dir, "start.cjs")]), "false", "node running another script");
});

// The getter that the CLI asks, run in a process of its own: with the mark in its environment, it says so.
test("S-065: the CLI's own input and output say that a shell with the agent's mark is the agent's", () => {
  const io = pathToFileURL(resolve("src/cli/io.ts")).href;
  const said = execFileSync(
    process.execPath,
    [
      ...process.execArgv,
      "--input-type=module",
      "-e",
      `import { stdio } from ${JSON.stringify(io)}; process.stdout.write(String(stdio.agentShell));`,
    ],
    { encoding: "utf8", env: { ...process.env, CLAUDECODE: "1" } },
  );
  assert.equal(said, "true");
});

// The same getter with no mark, in a process whose parent has ended, so that it is no longer under the processes the
// tests run in, which can be Claude Code's: it says false, so a getter that always said true fails here.
test("S-065: the CLI's own input and output say that a shell with no mark, outside the agent's processes, is not the agent's", async (t) => {
  if (process.platform === "win32") return t.skip("ps is not there on Windows");
  const dir = mkdtempSync(join(tmpdir(), "agent-shell-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const io = pathToFileURL(resolve("src/cli/io.ts")).href;
  const said = join(dir, "said.txt");
  const check = join(dir, "check.mjs");
  writeFileSync(
    check,
    `import { writeFileSync } from "node:fs";
import { stdio } from ${JSON.stringify(io)};
const parent = Number(process.argv[2]);
const until = Date.now() + 10000;
while (process.ppid === parent && Date.now() < until) await new Promise((done) => setTimeout(done, 50));
writeFileSync(${JSON.stringify(said)}, process.ppid === parent ? "still under its parent" : String(stdio.agentShell));
`,
  );
  // The parent starts the check on its own and ends at once.
  const start = join(dir, "start.cjs");
  writeFileSync(
    start,
    `const { spawn } = require("node:child_process");
const args = [...${JSON.stringify(process.execArgv)}, ${JSON.stringify(check)}, String(process.pid)];
spawn(process.execPath, args, { detached: true, stdio: "ignore" }).unref();
`,
  );
  const env = { ...process.env };
  delete env.CLAUDECODE;
  execFileSync(process.execPath, [start], { env });
  const until = Date.now() + 30000;
  while (!existsSync(said) && Date.now() < until) await new Promise((done) => setTimeout(done, 100));
  assert.equal(readFileSync(said, "utf8"), "false");
});
