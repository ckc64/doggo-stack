// Everything the CLI says, asks or reads about its surroundings goes through this, so tests can stand in for it.

import { readSync } from "node:fs";
import { named } from "../core/command.ts";
import { adapters } from "./adapters.ts";
import { inAgentShell } from "./agent-shell.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  // Asks a question and returns the line that was typed. Null when no answer can be had.
  ask(question: string): string | null;
  cwd: string;
  nodeVersion: string;
  // True when a person can be at this terminal: both input and output are one. An approval needs it (T9), so an
  // agent running a command, whose input and output are pipes, can never give one.
  terminal: boolean;
  // True when an agent started the shell this runs in: its mark is in the environment, such as Claude Code's
  // CLAUDECODE, or the agent is among the processes this one was started from. A person's command refuses there even
  // at a terminal, since the agent can have one made (S-065). Left out, it is false. Asked only at a terminal.
  agentShell?: boolean;
}

// Reads one line from standard input, a byte at a time so that nothing meant for a later question is taken.
function readLine(): string | null {
  const byte = Buffer.alloc(1);
  const bytes: number[] = [];
  const text = () => Buffer.from(bytes).toString("utf8").replace(/\r$/, "");
  for (;;) {
    let count = 0;
    try {
      count = readSync(0, byte, 0, 1, null);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EAGAIN") {
        // Input is open and has nothing yet. Wait a moment and look again.
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        continue;
      }
      if (code !== "EOF") throw error;
    }
    if (count === 0) return bytes.length > 0 ? text() : null;
    if (byte[0] === 10) return text();
    bytes.push(byte[0] ?? 0);
  }
}

export const stdio: Io = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
  ask: (question) => {
    process.stdout.write(question);
    return readLine();
  },
  get cwd() {
    return process.cwd();
  },
  nodeVersion: process.versions.node,
  get terminal() {
    return process.stdin.isTTY === true && process.stdout.isTTY === true;
  },
  get agentShell() {
    return inAgentShell(process.env, process.pid, adapters);
  },
};

// Only a clear yes counts. No answer, or anything else, is a no.
export const saidYes = (answer: string | null) => /^(y|yes)$/i.test((answer ?? "").trim());

// Exit codes. A usage error is distinct, so scripts can tell "you called it wrong" from "it failed".
export const EXIT = { ok: 0, failed: 1, usage: 2 } as const;

export class UsageError extends Error {}

export interface ArgSpec {
  // Options that take a value, given at most once.
  options?: string[];
  // Options that take a value and may be given more than once, such as --finding.
  repeated?: string[];
  // Options that take no value, such as --clean.
  flags?: string[];
  // Whether words after the id are taken, such as AC-1:test/sign-in.test.ts. Otherwise they are an error.
  extras?: boolean;
}

export interface Options {
  values: Map<string, string[]>;
  flags: Set<string>;
  // The words that are not options or their values, in order.
  words: string[];
}

// Reads options given as `--name value` or `--name=value`, and the words between them. An option it does not know is
// a usage error: a typo must not be ignored. `label` is the command, as its errors name it.
export function readOptions(label: string, args: string[], spec: ArgSpec = {}): Options {
  const once = spec.options ?? [];
  const repeated = spec.repeated ?? [];
  const flagNames = spec.flags ?? [];
  const known = [...once, ...repeated, ...flagNames];
  const values = new Map<string, string[]>();
  const flags = new Set<string>();
  const words: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] as string;
    if (!arg.startsWith("-")) {
      words.push(arg);
      continue;
    }
    const equals = arg.indexOf("=");
    const name = equals < 0 ? arg : arg.slice(0, equals);
    if (!known.includes(name))
      throw new UsageError(
        `${label}: unknown option "${arg}".${known.length > 0 ? ` It takes: ${known.join(", ")}.` : ""}`,
      );
    if (flagNames.includes(name)) {
      if (equals >= 0) throw new UsageError(`${label}: ${name} takes no value.`);
      flags.add(name);
      continue;
    }
    if (values.has(name) && !repeated.includes(name)) throw new UsageError(`${label}: ${name} is given twice.`);
    const value = equals < 0 ? args[++index] : arg.slice(equals + 1);
    if (value === undefined) throw new UsageError(`${label}: ${name} needs a value after it.`);
    values.set(name, [...(values.get(name) ?? []), value]);
  }
  return { values, flags, words };
}

// Reads the options of a command. Anything it does not know is a usage error: a typo must not be ignored.
export function parseFlags(command: string, args: string[], allowed: string[]): Set<string> {
  for (const arg of args) {
    if (!allowed.includes(arg)) {
      const kind = arg.startsWith("-") ? "option" : "argument";
      const known = allowed.length > 0 ? ` It takes: ${allowed.join(", ")}.` : "";
      throw new UsageError(`${named(command)}: unknown ${kind} "${arg}".${known}`);
    }
  }
  return new Set(args);
}
