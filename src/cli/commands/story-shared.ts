// What the `story` subcommands share: reading their arguments, and the checks that a story is approved and started.
import { cli, named } from "../../core/command.ts";
import type { Checkpoint } from "../../core/evidence.ts";
import { LedgerError } from "../../core/ledger.ts";
import { checkApproval, type Story, staleWhy } from "../../core/story.ts";
import { type ArgSpec, readOptions, UsageError } from "../io.ts";

export const STORY_ID = /^S-\d{3,}$/;

export interface StoryArgs {
  id: string;
  values: Map<string, string[]>;
  flags: Set<string>;
  extras: string[];
}

// What a subcommand needs after the id, for an example of it that can be followed.
const AFTER_ID: Record<string, string> = {
  verify: " AC-1:<test file>",
  review: ' --finding "<severity>: <what>"',
  block: ' --reason "<why>" --do "<what a person should do>"',
};

// The story id a subcommand takes, then its options. Anything else is a usage error: a typo must not be ignored.
export function storyArgs(command: string, args: string[], spec: ArgSpec = {}): StoryArgs {
  const label = named(`story ${command}`);
  const { values, flags, words } = readOptions(label, args, spec);
  if (words.length === 0)
    throw new UsageError(
      `${label}: say which story, for example: ${cli(`story ${command} S-001${AFTER_ID[command] ?? ""}`)}`,
    );
  if (words.length > 1 && !spec.extras)
    throw new UsageError(`${label}: it takes one story id, and was given ${words.join(", ")}.`);
  const [id, ...extras] = words as [string, ...string[]];
  if (!STORY_ID.test(id))
    throw new UsageError(`${label}: "${id}" is not a story id. A story id is S- and a number, such as S-001.`);
  return { id, values, flags, extras };
}

// Refuses a story that a person has not approved as it reads now, with what to do. `doing` names what needs it.
export function requireApproval(story: Story, gates: string, doing = "start"): void {
  const { id, status } = story;
  if (status === "Done") throw new LedgerError(`${id} is Done.`);
  const again = `Approve it in a terminal with "${cli(`story approve ${id}`)}".`;
  if (status === "Draft") throw new LedgerError(`${id} is in Draft, and only an approved story can ${doing}. ${again}`);
  const problem = approvalProblem(story, gates);
  if (problem) throw new LedgerError(`${problem.reason}. ${problem.todo}`);
}

// What is wrong with the approval of a story that says Approved, and what puts it right. Null when it is current.
export function approvalProblem(story: Story, gates: string): { reason: string; todo: string } | null {
  const { id } = story;
  const todo = `Approve it in a terminal with "${cli(`story approve ${id}`)}".`;
  const check = checkApproval(story, gates);
  if (check.state === "none") return { reason: `${id} says Approved, and no approval is recorded in it`, todo };
  if (check.state === "stale") return { reason: `${id}'s approval is out of date: ${staleWhy(check)}`, todo };
  return null;
}

export const blockedWhy = (id: string, checkpoint: Checkpoint) => {
  const blocked = checkpoint.blocked;
  if (!blocked) return "";
  return `${id} is blocked: ${blocked.reason} What to do: ${blocked.do} Once that is done, a person unblocks it with "${cli(`story unblock ${id}`)}".`;
};
