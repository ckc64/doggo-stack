// The handover (TD-06, S-048). A copy of DOGGO Stack that is not the project's own, as `npx` starts one, hands a
// command over to the runtime the project has pinned, so that everyone on the project gets the same behaviour whatever
// npx has fetched. A runtime that is not the one on record is not run.
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cli, named, npx, RUNTIME_PATH } from "../core/command.ts";
import { repositoryOf } from "../core/detect.ts";
import { pendingRecovery, readProjectFile, UnsafePathError, withProject } from "../core/fsx.ts";
import { stayCalmUntilTheEnd } from "../core/gates.ts";
import { hashContent } from "../core/hash.ts";
import { MANIFEST_PATH } from "../core/manifest.ts";
import { bundled, isPinned, runtimeBytes } from "../core/runtime.ts";
import { compareVersions, version } from "../core/version.ts";
import { isExpected, reportRecovery } from "./commands/shared.ts";
import { EXIT, type Io } from "./io.ts";

// Each is about the copy that was started, and not about the project's. A hook is the answer of the copy that the
// agent's settings name, so no other is asked for it.
const OWN = new Set(["init", "update", "help", "--help", "-h", "--version", "-v", "hook"]);

// These only read, so they say that a command was interrupted, and what puts it right, and leave it as it is.
const READS = new Set(["next", "status"]);

const CHANGED = "does not match its record in the manifest";

// What the manifest says of the runtime. It is read here as plain data, since the project's may be of a newer shape
// than this copy knows: what is asked of it is only which version and which content. Null when there is no record to
// go by, and then the command says what is wrong in its own words.
function runtimeOnRecord(root: string): { version: string; hash: string | null } | null {
  try {
    const raw = JSON.parse(readFileSync(join(root, MANIFEST_PATH), "utf8"));
    if (typeof raw?.runtime !== "string" || !Array.isArray(raw.entries)) return null;
    const entry = raw.entries.find((item: { path?: unknown } | null) => item?.path === RUNTIME_PATH);
    return { version: raw.runtime, hash: typeof entry?.hash === "string" ? entry.hash : null };
  } catch {
    return null;
  }
}

// Its bytes, or what is wrong with it.
function runtimeOnDisk(root: string): Buffer | string {
  try {
    return readProjectFile(root, RUNTIME_PATH)?.content ?? "is missing";
  } catch (error) {
    return error instanceof UnsafePathError ? CHANGED : "cannot be read";
  }
}

// Runs the command in the project's runtime when it is that runtime's to run, and with `here`, in this copy, when it
// is this one's. Gives the command's exit status. A pinned runtime never hands over, also not when it is started in a
// folder of another project: its hooks run wherever the agent is, and that project's code is not to run for them.
// `recovered` is true once an interrupted command has been put back, which is tried once.
export async function handOver(
  argv: string[],
  io: Io,
  here: () => Promise<number>,
  recovered = false,
): Promise<number> {
  const [command] = argv;
  if (command === undefined || OWN.has(command) || !bundled() || isPinned()) return here();
  const root = repositoryOf(io.cwd);
  const record = root === null ? null : runtimeOnRecord(root);
  if (root === null || !record) return here();

  const disk = runtimeOnDisk(root);
  if (typeof disk !== "string" && hashContent(disk) === record.hash) {
    // The same content is the same runtime, wherever it is started from.
    if (disk.equals(runtimeBytes())) return here();
    return run(join(root, RUNTIME_PATH), argv, io.cwd);
  }

  const what = `the project's runtime, ${RUNTIME_PATH}, ${typeof disk === "string" ? disk : CHANGED}`;
  const next = `Run "${npx("doctor", record.version)}" for what puts it right.`;
  // Doctor is who to ask about it. In an install that is newer than this copy it looks no further than that.
  if (command === "doctor") {
    const status = await here();
    if (compareVersions(record.version, version()) > 0) io.err(`Note: ${what}. ${next}`);
    return status;
  }
  // An update that was cut short can leave a runtime that is not the one on record. It is undone first, as the next
  // command does anywhere else, and then the project has its runtime back (S-052).
  const interrupted = recovered ? null : pendingRecovery(root);
  if (interrupted) {
    if (READS.has(command) || argv.includes("--dry-run")) {
      // An older copy does not read a newer install, so it could not say any of this itself.
      if (compareVersions(record.version, version()) <= 0) return here();
      const repair = typeof disk === "string" ? npx("doctor --repair", record.version) : cli("doctor --repair");
      io.err(
        `${named(command)}: an earlier "${interrupted.command}" was interrupted here, so what is on disk may be half ` +
          `written. Nothing was changed. Run "${repair}" to put it right.`,
      );
      return EXIT.failed;
    }
    try {
      reportRecovery(
        io,
        withProject(root, command, (found) => found),
      );
    } catch (error) {
      if (!isExpected(error)) throw error;
      io.err(`${named(command)}: ${error.message}`);
      return EXIT.failed;
    }
    return handOver(argv, io, here, true);
  }
  // A copy of the version the project has does what that runtime would have done. What it says itself comes first,
  // and after an uninstall there is no runtime left to speak of.
  if (record.version === version()) {
    const status = await here();
    if (runtimeOnRecord(root))
      io.err(`Note: ${what}, so this copy of the same version, ${version()}, ran the command. ${next}`);
    return status;
  }
  io.err(
    `${named(command)}: ${what}, so the command could not be handed over to it. The project has DOGGO Stack ` +
      `${record.version}, and this is ${version()}. Nothing was done. ${next}`,
  );
  return EXIT.failed;
}

// With this process's own input and output, so a person at a terminal is at that runtime's. Signals are that
// process's to act on: this one waits for it to end, and ends as it did.
function run(runtime: string, argv: string[], cwd: string): Promise<number> {
  return new Promise((done, fail) => {
    let child: ChildProcess;
    // At a terminal Ctrl-C reaches both, and passed on it would reach the runtime twice. This listens before the
    // runtime starts: a stop signal in the moment after it had started would end this copy and leave the runtime
    // running (S-062). A signal is acted on in a later turn, so the runtime has started by then.
    const pass = (signal: NodeJS.Signals) => {
      if (signal !== "SIGINT" || !process.stdin.isTTY) child.kill(signal);
    };
    process.on("SIGINT", pass);
    process.on("SIGTERM", pass);
    const end = () => {
      process.off("SIGINT", pass);
      process.off("SIGTERM", pass);
    };
    try {
      child = spawn(process.execPath, [runtime, ...argv], { cwd, stdio: "inherit" });
    } catch (error) {
      end();
      fail(error);
      return;
    }
    child.on("error", (error) => {
      end();
      fail(error);
    });
    child.on("close", (code, signal) => {
      // A runtime that ended on its own has said what happened, also when it was told to stop. All that is left is to
      // pass on how it ended, which a stop signal must not cut short. That holds whether or not this copy has seen the
      // signal yet: one sent to both can reach the runtime first (S-062).
      if (!signal) stayCalmUntilTheEnd();
      end();
      if (signal) process.kill(process.pid, signal);
      done(code ?? EXIT.failed);
    });
  });
}
