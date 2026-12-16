import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { cli, giveCommandsIn, named } from "../core/command.ts";
import { toldToStop } from "../core/gates.ts";
import { version } from "../core/version.ts";
import { doctor } from "./commands/doctor.ts";
import { gate } from "./commands/gate.ts";
import { handoff } from "./commands/handoff.ts";
import { hook } from "./commands/hook.ts";
import { init } from "./commands/init.ts";
import { loop } from "./commands/loop.ts";
import { next } from "./commands/next.ts";
import { isExpected } from "./commands/shared.ts";
import { status } from "./commands/status.ts";
import { story } from "./commands/story.ts";
import { uninstall } from "./commands/uninstall.ts";
import { update } from "./commands/update.ts";
import { handOver } from "./handover.ts";
import { EXIT, type Io, stdio, UsageError } from "./io.ts";

export type Command = (args: string[], io: Io) => number | Promise<number>;

// One entry per command. Each lives in its own file under ./commands.
// `hook` is not in the help: agents call it, people do not.
const commands: Record<string, Command> = {
  init,
  update,
  uninstall,
  doctor,
  story,
  gate,
  next,
  status,
  loop,
  handoff,
  hook,
};

// The help. Content tests read the commands and options from it, so it stays the one list of them (S-021 AC-6).
const help = () => `${named(version())}

Usage: ${cli("<command> [options]")}

Commands:
  init        Set DOGGO Stack up in this project
                --dry-run   show what would be written, and write nothing
                --yes       do not ask before writing
  update      Bring DOGGO Stack in this project to the version of the copy that is run, and keep what you changed
                --dry-run   show what would be replaced, added, taken out and kept, and write nothing
                --yes       do not ask before writing
  uninstall   Take DOGGO Stack out of this project again, once no loop is armed
                --dry-run   show what would be removed and kept, and remove nothing
                --yes       do not ask before removing
                --purge     also delete DOGGO Stack files that you edited to hold your own settings
  doctor      Check that the install is healthy, and say what to do about each problem
                --repair    put right an interrupted run, and rebuild a lost manifest
                --unattended   say whether an unattended run could start here, and what it would still ask
  story       Work with the project's stories
                new "<title>"   start a story, in Draft, at the next free number
                approve <id>    show a story's criteria by kind, and approve them, in a terminal
                start <id>      start an approved story, recording the content it starts from
                start <id> --loop [--mode <mode>] [--feature <name>]
                                also arm a loop, which works towards the story or the feature inside limits.
                                The mode is hitl, with a person in the loop, by default, or unattended, with
                                nobody at it: see docs/UNATTENDED.md before a first unattended run
                block <id> --reason "<why>" --do "<what a person should do>"
                                record why a story cannot go on
                unblock <id>    clear a story's blocker, in a terminal
                verify <id> AC-1:<test file> ...
                                name the test that shows each test criterion
                review <id> --finding "<severity>: <what>" ... | --clean
                                record a review of the current code
                set-aside <id>  set aside a review's finding at critical or high that is wrong, in a terminal
                signoff <id> [--evidence AC-3=<path>] [--note "AC-3=<what was checked>"]
                                sign off the manual criteria and confirm protected changes, in a terminal
                done <id>       close the story, when the evidence on the current code says so
  gate        Run the checks every story must pass, set in .doggo-stack/config.json, and record what they did
                --red       run the started story's tests, which must fail before its code is written
                baseline    record the checks that fail before any story starts, in a terminal
                approve     show how the gates differ from the approved ones, and approve them, in a terminal
  next        Say the one next action, who takes it and why, worked out from the files alone
                --json      as JSON, with a schema number
                --mode <mode>   the run mode: hitl, by default, or unattended
                --feature <name> | --story <id>   work towards one feature, or one story
                While a loop is armed, its mode and its goal are the default.
  status      Show every story, its phase, what blocks it and what needs you, and progress per feature
                --brief     the session digest: the active story, the last gate and the next action
                --json      as JSON, with a schema number
  loop        Work with the armed loop
                pause       disarm it, and say how its run went
  handoff     Keep a note for the next session, before the context is cleared. A new note replaces the last
                --step "<what is in progress>" --first "<the first thing to do>"
                --learned "<what was learned>"   also what the session found out, when it found something

Options:
  --version   Print the version
  --help      Print this help`;
export const USAGE = help();

// The top folder of the project a command is run in, which the commands it gives are to be run from: the nearest one
// up from here that git keeps, or this one when there is none. It asks git nothing, so it costs a command nothing.
function projectFolder(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return dir;
    if (dirname(dir) === dir) return from;
  }
}

// Sets the exit status that the process ends with. One that was told to stop is ended once what it said is written,
// and not left to end on its own: as it does that, Node puts back the default handling of each signal, and a stop
// signal in that moment would end it by the signal and without its status (F-71). Any other ends on its own, since
// process.exit() can cut off output that is still on its way into a pipe. Either way, what follows a call still runs.
export function end(status: number): void {
  process.exitCode = status;
  if (!toldToStop()) return;
  const written = (stream: NodeJS.WriteStream) => new Promise<void>((done) => stream.write("", () => done()));
  void Promise.all([written(process.stdout), written(process.stderr)]).then(() => process.exit(status));
}

export async function main(argv: string[], io: Io = stdio): Promise<number> {
  const project = projectFolder(io.cwd);
  giveCommandsIn(argv[0] === "hook" ? null : project);
  try {
    return await handOver(argv, io, () => run(argv, io));
  } finally {
    giveCommandsIn(null);
  }
}

async function run(argv: string[], io: Io): Promise<number> {
  const [first, ...rest] = argv;
  if (first === "--version" || first === "-v") {
    io.out(version());
    return EXIT.ok;
  }
  if (first === undefined || first === "--help" || first === "-h" || first === "help") {
    io.out(help());
    return EXIT.ok;
  }
  // Only the table's own names: every object also answers to names such as "constructor".
  const command = Object.hasOwn(commands, first) ? commands[first] : undefined;
  if (!command) {
    io.err(`doggo-stack: unknown command "${first}". Run "${cli("--help")}" for the list.`);
    return EXIT.usage;
  }
  try {
    return await command(rest, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(error.message);
      return EXIT.usage;
    }
    if (isExpected(error)) {
      io.err(`${named(first)}: ${error.message}`);
      return EXIT.failed;
    }
    throw error;
  }
}
