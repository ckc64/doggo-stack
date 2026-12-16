// Runs the CLI in this process as if a person sat at a terminal, which a child process with piped input never is.
// Each question takes the next answer in turn. An answer can be a function, to change the project while the
// question is on screen, as a person or a teammate's pull could.
import type { Io } from "../../src/cli/io.ts";
import { main } from "../../src/cli/main.ts";

export type Answer = string | null | ((question: string) => string | null);

export interface TerminalRun {
  status: number;
  stdout: string;
  stderr: string;
  // Every question that was asked, in order.
  asked: string[];
}

// With `agentShell`, the terminal is one in a shell that Claude Code started.
export async function atTerminal(
  cwd: string,
  args: string[],
  answers: Answer[] = [],
  { agentShell = false } = {},
): Promise<TerminalRun> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const asked: string[] = [];
  const io: Io = {
    out: (text) => stdout.push(text),
    err: (text) => stderr.push(text),
    ask: (question) => {
      asked.push(question);
      const answer = answers[asked.length - 1];
      return typeof answer === "function" ? answer(question) : (answer ?? null);
    },
    cwd,
    nodeVersion: process.versions.node,
    terminal: true,
    agentShell,
  };
  const status = await main(args, io);
  return { status, stdout: stdout.join("\n"), stderr: stderr.join("\n"), asked };
}
