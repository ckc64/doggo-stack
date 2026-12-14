// Runs the real, built CLI in a fixture repo, optionally killing it after a set number of writes.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const bundle = fileURLToPath(new URL("../../dist/doggo-stack.mjs", import.meta.url));
const crashPreload = new URL("./crash-preload.mjs", import.meta.url).href;

// The exit status the crash helper uses, the same as a process killed by SIGKILL.
export const CRASHED = 137;

export interface RunOptions {
  // Kill the process right after this many file system changes.
  crashAfterWrites?: number;
  // Text to feed to standard input, for example the answer to a confirmation.
  input?: string;
  env?: Record<string, string>;
}

export interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

// Runs any Node script. `runCli` is the usual entry.
export function runNode(script: string, args: string[], cwd: string, options: RunOptions = {}): RunResult {
  const env: Record<string, string | undefined> = { ...process.env, ...options.env };
  // Node 22 needs the flag to run TypeScript directly. Later versions accept it.
  const nodeArgs: string[] = script.endsWith(".ts") ? ["--experimental-strip-types", "--no-warnings"] : [];
  if (options.crashAfterWrites !== undefined) {
    env.DOGGO_STACK_TEST_CRASH_AFTER_WRITES = String(options.crashAfterWrites);
    nodeArgs.push("--import", crashPreload);
  }
  const result = spawnSync(process.execPath, [...nodeArgs, script, ...args], {
    cwd,
    env,
    input: options.input ?? "",
    encoding: "utf8",
  });
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr };
}

export function runCli(cwd: string, args: string[], options: RunOptions = {}): RunResult {
  return runNode(bundle, args, cwd, options);
}
