// A stand-in for the agent's command, for the tests that ask its version (S-031, S-034).
import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

// A version of Claude Code with every capability DOGGO Stack uses.
export const CURRENT_CLAUDE = "2.1.340";

// Writes a claude command into dir that prints the given line and exits with the given status. With mark, each run
// also adds a line to that file, so a test can tell whether it was asked at all.
function writeClaude(dir: string, line: string, status: number, mark?: string): Record<string, string> {
  if (process.platform === "win32") {
    const note = mark ? `echo asked>>"${mark}"\r\n` : "";
    writeFileSync(join(dir, "claude.cmd"), `@echo off\r\n${note}echo ${line}\r\nexit /b ${status}\r\n`);
  } else {
    const note = mark ? `echo asked >> '${mark}'\n` : "";
    writeFileSync(join(dir, "claude"), `#!/bin/sh\n${note}echo '${line}'\nexit ${status}\n`);
    chmodSync(join(dir, "claude"), 0o755);
  }
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  return { [key]: `${dir}${delimiter}${process.env[key] ?? ""}` };
}

// A stand-in for claude, first on the PATH, that prints the given line and exits with the given status. Returns the
// environment to run the CLI with.
export function fakeClaude(
  t: { after(fn: () => void): void },
  line: string,
  status = 0,
  mark?: string,
): Record<string, string> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-claude-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return writeClaude(dir, line, status, mark);
}

let current: Record<string, string> | null = null;

// One stand-in for a Claude Code with every capability, shared by the tests of this process and removed when it
// ends. Arming an unattended run asks the agent's version (S-034).
export function currentClaude(): Record<string, string> {
  if (current) return current;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "doggo-claude-")));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  current = writeClaude(dir, `${CURRENT_CLAUDE} (Claude Code)`, 0);
  return current;
}
