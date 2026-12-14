// `doggo-stack handoff`: keeps a note for the next session, before the context is cleared (S-025, TD-49 item 3).
// The note is in the local state, which the guard keeps from the agent's own file tools, so it is written here, where
// its size has a limit. A new note replaces the last. In an armed unattended run it also ends the run at the context
// budget (S-042, TD-51 item 9), so that `next` says stop and the stop gate lets the session end, as `/stay` does.
import { cli, named } from "../../core/command.ts";
import { applyTransaction, readProjectFile, withProject } from "../../core/fsx.ts";
import { HANDOFF_LIMIT, HANDOFF_PATH, handoffText } from "../../core/handoff.ts";
import { pauseCommand, readLoop } from "../../core/loop.ts";
import { EXIT, type Io, readOptions, UsageError } from "../io.ts";
import { endChanges } from "./loop.ts";
import { projectRoot, reportRecovery } from "./shared.ts";

const CONTEXT_END =
  "The context budget was reached: the agent saved a handoff note, and the next session carries on from it.";

const LABEL = named("handoff");
const EXAMPLE = 'handoff --step "<what is in progress>" --first "<the first thing to do>"';

// One part of the note, or null when it was not given. A part given empty is a usage error.
function part(values: Map<string, string[]>, option: string): string | null {
  const value = values.get(option)?.[0];
  if (value === undefined) return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (text === "") throw new UsageError(`${LABEL}: ${option} is empty. Leave it out, or say what it is.`);
  return text;
}

export function handoff(args: string[], io: Io): number {
  const { values, words } = readOptions(LABEL, args, { options: ["--step", "--learned", "--first"] });
  if (words.length > 0)
    throw new UsageError(
      `${LABEL}: it takes only options, and was given ${words.join(", ")}. For example: ${cli(EXAMPLE)}`,
    );
  const step = part(values, "--step");
  const first = part(values, "--first");
  if (step === null || first === null)
    throw new UsageError(`${LABEL}: say what is in progress and the first thing to do, for example: ${cli(EXAMPLE)}`);
  const text = handoffText({ step, learned: part(values, "--learned"), first }, new Date().toISOString());
  if (text.length > HANDOFF_LIMIT)
    throw new UsageError(
      `${LABEL}: the note is ${text.length} characters, over its limit of ${HANDOFF_LIMIT}. ` +
        "Point to files rather than copy them, and keep only what the files do not say.",
    );

  const root = projectRoot(io, "handoff");
  if (!root) return EXIT.failed;
  return withProject(root, "handoff", (recovered) => {
    reportRecovery(io, recovered);
    const earlier = readProjectFile(root, HANDOFF_PATH) !== null;
    const read = readLoop(root);
    const ending =
      read.state === "armed" && read.loop.mode === "unattended" && !read.loop.ended
        ? endChanges(root, read.loop, "context", CONTEXT_END).writes
        : [];
    applyTransaction(root, "handoff", { writes: [{ path: HANDOFF_PATH, content: text }, ...ending] });
    io.out(
      `Saved the handoff note in ${HANDOFF_PATH}. The next session's digest shows it once.` +
        (earlier ? " It replaces the earlier note." : ""),
    );
    if (ending.length > 0)
      io.out(
        `${CONTEXT_END} The unattended run has ended there, as Budget: "${cli("next")}" says what is left, then disarm the loop with "${pauseCommand()}".`,
      );
    return EXIT.ok;
  });
}
