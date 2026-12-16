// Running the project's checks, and saying what they did in a few lines (S-013, TD-14, TD-27, TD-46).
//
// DOGGO Stack runs each check itself and trusts only its exit code (TD-27): it parses no test report. Each check runs
// through the shell in a process group of its own, so that a time limit or Ctrl-C stops everything the check started.
// Its output is kept for the log on disk, and the agent sees only a summary inside a budget of 300 tokens.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { commandsIn, cutText } from "./command.ts";
import { FILES_PLACEHOLDER } from "./config.ts";

// ---------------------------------------------------------------- running one check

// How much of a check's output is kept: its start and its end, with a note of what was left out between them.
const HEAD_BYTES = 1024 * 1024;
const TAIL_BYTES = 3 * 1024 * 1024;
// How long a check that was asked to stop has before it is killed.
const GRACE_MS = 5000;
const POSIX = process.platform !== "win32";

export interface CheckRun {
  // The exit code. Null when the check was stopped by a signal or could not be started.
  exit: number | null;
  signal: string | null;
  // Stopped at its time limit.
  timedOut: boolean;
  // Stopped because DOGGO Stack itself was interrupted, as by Ctrl-C. Nothing of such a run is recorded.
  interrupted: boolean;
  // Why the command could not be started at all. Null when it started.
  error: string | null;
  ms: number;
  // Standard output and standard error together, in the order they came.
  output: Buffer;
}

export const passed = (run: CheckRun) =>
  run.exit === 0 && !run.timedOut && !run.interrupted && run.error === null && run.signal === null;

// The output of a check, kept to its first and last part.
class Kept {
  private head: Buffer[] = [];
  private headLength = 0;
  private tail: Buffer[] = [];
  private tailLength = 0;
  private cut = 0;

  add(chunk: Buffer): void {
    let rest = chunk;
    if (this.headLength < HEAD_BYTES) {
      const take = Math.min(HEAD_BYTES - this.headLength, rest.length);
      this.head.push(rest.subarray(0, take));
      this.headLength += take;
      rest = rest.subarray(take);
    }
    if (rest.length === 0) return;
    this.tail.push(rest);
    this.tailLength += rest.length;
    while (this.tailLength > TAIL_BYTES) {
      const first = this.tail[0] as Buffer;
      const over = this.tailLength - TAIL_BYTES;
      if (first.length <= over) this.tail.shift();
      else this.tail[0] = first.subarray(over);
      const dropped = Math.min(first.length, over);
      this.tailLength -= dropped;
      this.cut += dropped;
    }
  }

  bytes(): Buffer {
    const note = this.cut > 0 ? [Buffer.from(`\n[DOGGO Stack left out ${this.cut} bytes of output here]\n`)] : [];
    return Buffer.concat([...this.head, ...note, ...this.tail]);
  }
}

// Once DOGGO Stack has been told to stop, a later stop signal must not end it before it has stopped its checks and
// said so (F-71): Ctrl-C pressed twice, or passed on by a copy that handed the command over while the terminal sent
// it too. From then on each one is taken calmly. A listener does not keep the process alive, so it still ends.
const calm = () => {};
export function stayCalmUntilTheEnd(): void {
  if (toldToStop()) return;
  process.on("SIGINT", calm);
  process.on("SIGTERM", calm);
}
export const toldToStop = () => process.listeners("SIGINT").includes(calm);

// Stops a check and everything it started. Its group, on macOS and Linux. Its tree, on Windows.
function stopAll(pid: number, signal: NodeJS.Signals): void {
  if (!POSIX) {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    // Nothing of the group is left.
  }
}

// Runs one command in the project's root and resolves when it has finished, or has been stopped.
export function runCheck(root: string, command: string, timeoutMs: number, graceMs = GRACE_MS): Promise<CheckRun> {
  return new Promise((resolve) => {
    const started = performance.now();
    const kept = new Kept();
    const run: Omit<CheckRun, "output" | "ms"> = {
      exit: null,
      signal: null,
      timedOut: false,
      interrupted: false,
      error: null,
    };
    let ms: number | null = null;
    let child: ChildProcess;
    const timers: NodeJS.Timeout[] = [];
    let stopping = false;
    const stop = () => {
      if (stopping || child.pid === undefined) return;
      stopping = true;
      const pid = child.pid;
      stopAll(pid, "SIGTERM");
      timers.push(setTimeout(() => stopAll(pid, "SIGKILL"), graceMs));
    };
    // The check is in a group of its own, so the terminal's Ctrl-C does not reach it. It is passed on. This listens
    // before the check starts: a stop signal in the moment after it had started would end DOGGO Stack without a word,
    // and leave the check running (S-062). A signal is acted on in a later turn, so the check has started by then.
    const interrupt = () => {
      run.interrupted = true;
      stayCalmUntilTheEnd();
      stop();
    };
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", interrupt);
    const unlisten = () => {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
    };

    // A check is a run of its own. Node's test runner marks the processes it starts, and a check that inherited
    // the mark, from a test run that started DOGGO Stack, would skip its own test files and pass.
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    try {
      // A check gets no input: one that waits for it would wait for ever.
      child = spawn(command, {
        cwd: root,
        env,
        shell: true,
        stdio: ["ignore", "pipe", "pipe"],
        detached: POSIX,
        windowsHide: true,
      });
    } catch (error) {
      // Such as a command too long for the system. What is not running is not listened for.
      unlisten();
      throw error;
    }
    child.stdout?.on("data", (chunk: Buffer) => kept.add(chunk));
    child.stderr?.on("data", (chunk: Buffer) => kept.add(chunk));
    timers.push(
      setTimeout(() => {
        run.timedOut = true;
        stop();
      }, timeoutMs),
    );

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      for (const timer of timers) clearTimeout(timer);
      unlisten();
      child.stdout?.destroy();
      child.stderr?.destroy();
      resolve({ ...run, ms: ms ?? performance.now() - started, output: kept.bytes() });
    };
    child.on("error", (error) => {
      run.error = error.message;
      finish();
    });
    child.on("exit", (code, signal) => {
      ms = performance.now() - started;
      run.exit = code;
      run.signal = signal;
      // Anything the check left running is stopped too, so it cannot outlive the gate or hold its output open.
      if (child.pid !== undefined) stopAll(child.pid, "SIGTERM");
      timers.push(setTimeout(finish, graceMs));
    });
    child.on("close", finish);
  });
}

// ---------------------------------------------------------------- a story's test files

// A path as one word for the shell. Single quotes on macOS and Linux. Double quotes on Windows, where a path with
// a character that cmd reads inside them is refused.
export function shellWord(path: string): string {
  if (POSIX) return `'${path.replaceAll("'", "'\\''")}'`;
  if (/["%!^]/.test(path)) throw new Error(`DOGGO Stack cannot pass ${path} to the shell on Windows. Rename it.`);
  return `"${path}"`;
}

// The command that runs some test files, from a gate's `files` command.
// A function as the replacement, so that a "$" in a path is never read as a pattern.
export const filesCommand = (template: string, files: string[]) =>
  template.replace(FILES_PLACEHOLDER, () => files.map(shellWord).join(" "));

// ---------------------------------------------------------------- reading the output

// Colour and cursor codes, and the escapes that set a terminal's title.
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the escape sequences that are being removed
const ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;
// Words and marks that test runners and compilers put on a failure. The marks are built from their code points,
// since source is plain ASCII: a heavy and a light cross, a multiplication sign and a red cross.
const MARKS = [0x2716, 0x2717, 0x00d7, 0x274c].map((code) => String.fromCharCode(code)).join("");
const FAILURE = new RegExp(
  `\\b(?:fail(?:s|ed|ing|ure|ures)?|errors?|not ok|assert(?:ion)?|expected|exceptions?|panic(?:ked)?|traceback)\\b|[${MARKS}]`,
  "i",
);

export function outputLines(output: Buffer): string[] {
  return output
    .toString("utf8")
    .replace(ESCAPES, "")
    .split(/\r\n|\n|\r/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "");
}

// The lines that look like failures, or the last lines when none does: that is where a crash usually says why.
export function failingLines(lines: string[]): { matched: number; shown: string[] } {
  const matching = lines.filter((line) => FAILURE.test(line));
  return matching.length > 0 ? { matched: matching.length, shown: matching } : { matched: 0, shown: lines.slice(-5) };
}

// ---------------------------------------------------------------- the summary

export const GATE_SUMMARY_TOKENS = 300;
// A count that errs high: about three characters to a token, where English prose runs nearer to four.
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

export type CheckResult = "pass" | "fail" | "baseline" | "not-run";

export interface CheckSummary {
  // A gate's name, or "story tests".
  name: string;
  result: CheckResult;
  run: CheckRun | null;
  timeoutMinutes: number;
  // Where its full output is. Null for a check that did not run.
  log: string | null;
}

const LINE_WIDTH = 100;
const clip = (line: string) => (line.length > LINE_WIDTH ? `${line.slice(0, LINE_WIDTH - 3)}...` : line);
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// What happened to one check, in a few words.
export function howItEnded(check: CheckSummary): string {
  const run = check.run;
  if (!run) return "not run";
  if (run.error) return `could not be started: ${run.error}`;
  if (run.interrupted) return "interrupted";
  if (run.timedOut)
    return `stopped at its time limit of ${check.timeoutMinutes} minute${check.timeoutMinutes === 1 ? "" : "s"}`;
  if (run.signal) return `stopped by ${run.signal} after ${seconds(run.ms)}`;
  if (run.exit === 0) return seconds(run.ms);
  // The shell's own codes for a command it could not find or could not run.
  const why = run.exit === 127 ? ": the command was not found" : run.exit === 126 ? ": the command cannot be run" : "";
  return `exit ${run.exit} after ${seconds(run.ms)}${why}`;
}

const MARK: Record<CheckResult, string> = { pass: "pass", fail: "fail", baseline: "fail", "not-run": "--" };

export interface GateSummary {
  // The first line: what the gate came to.
  headline: string;
  checks: CheckSummary[];
  // Lines that must be said, such as a check that failed as in the baseline.
  notes: string[];
}

// The table, one line a check. Short, the checks that passed share a line, and so do the ones that did not run.
function tableLines(checks: CheckSummary[], short: boolean): string[] {
  const width = Math.max(...checks.map((check) => check.name.length), 0);
  const line = (check: CheckSummary) => {
    const after = check.result === "baseline" ? ", as in the baseline" : "";
    return `  ${MARK[check.result].padEnd(4)}  ${check.name.padEnd(width)}  ${howItEnded(check)}${after}`;
  };
  if (!short) return checks.map(line);
  const together = (result: CheckResult, after = "") => {
    const names = checks.filter((check) => check.result === result).map((check) => check.name);
    return names.length > 0 ? [`  ${MARK[result].padEnd(4)}  ${clip(names.join(", "))}${after}`] : [];
  };
  const alone = checks.filter((check) => check.result === "fail" || check.result === "baseline");
  return [...together("pass"), ...alone.map(line), ...together("not-run", "  not run")];
}

// A note with its words no longer than `most`. A command is never cut, and never lost: one that the cut left out comes
// after it, since `next` does not give each of them.
function noteLine(note: string, most: number): string {
  const cut = cutText(note, most);
  const lost = commandsIn(note).slice(commandsIn(cut).length);
  return lost.length > 0 ? `${cut} Its command: ${lost.join(", ")}.` : cut;
}

// The summary, inside its token budget. The table, the notes and the log's path are always there, shorter when they
// would not fit. The failing lines of the first failed check fill what is left.
export function renderSummary(summary: GateSummary, budget = GATE_SUMMARY_TOKENS): string[] {
  const failed = summary.checks.find((check) => check.result === "fail" && check.run);
  const stopped = summary.checks.some((check) => check.result === "not-run") && failed;
  const fits = (candidate: string[]) => estimateTokens(candidate.join("\n")) <= budget;
  const output = failed?.run ? outputLines(failed.run.output) : [];
  const { matched, shown } = failingLines(output);
  const count = output.length === 1 ? "1 line" : `${output.length} lines`;
  const heading = !failed
    ? []
    : output.length === 0
      ? [`${failed.name} printed nothing.`]
      : matched > 0
        ? [
            `${failed.name}: ${count} of output, ${matched === 1 ? "1 that looks like a failure" : `${matched} that look like failures`}. The first:`,
          ]
        : [`${failed.name}: ${count} of output, none that looks like a failure. The last:`];
  const footer = failed?.log ? [`Full log: ${failed.log}`] : [];
  const said = (short: boolean, most: number) => [
    summary.headline,
    ...tableLines(summary.checks, short),
    ...(stopped && !short ? ["The gate stops at the first failure, so the checks after it did not run."] : []),
    ...summary.notes.map((note) => noteLine(note, most)),
  ];
  let lines = said(false, Number.POSITIVE_INFINITY);
  for (const most of [Number.POSITIVE_INFINITY, 240, 120, 60, 30]) {
    if (fits([...lines, ...heading, ...footer])) break;
    lines = said(true, most);
  }
  if (!failed) return lines;

  const detail: string[] = [];
  for (const line of shown) {
    const next = `    ${clip(line.trim())}`;
    if (!fits([...lines, ...heading, ...detail, next, ...footer])) break;
    detail.push(next);
  }
  const left = shown.length - detail.length;
  const more = left > 0 ? [`    (${left} more in the log)`] : [];
  const withMore = fits([...lines, ...heading, ...detail, ...more, ...footer]) ? more : [];
  return [...lines, ...heading, ...detail, ...withMore, ...footer];
}
