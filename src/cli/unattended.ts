// The preconditions of an unattended run (S-034, TD-35 item 1). `story start --loop --mode unattended` arms nothing
// while one of them fails, and `doctor --unattended` reports the same list (S-036). A loop armed in human in the loop
// mode does not ask them: a person is there.
//
// The hooks an unattended run relies on are checked again at `next` and at `story done` while it is armed (S-035).

import type { Adapter } from "../core/adapter.ts";
import { gatesHash, readApprovals } from "../core/approvals.ts";
import { CONFIG_PATH, RUNTIME_PATH } from "../core/bundle.ts";
import { standing } from "../core/capabilities.ts";
import { cli } from "../core/command.ts";
import { ConfigError, readConfig } from "../core/config.ts";
import { installState, uncommitted } from "../core/detect.ts";
import { unusable } from "../core/evidence.ts";
import { commitBranchProblem, gitBranches } from "../core/guard.ts";
import { checkInstall } from "../core/health.ts";
import { readLedger } from "../core/ledger.ts";
import { describeLoop, LOOP_PATH, pauseCommand, readLoop } from "../core/loop.ts";
import { MANIFEST_PATH, readManifest } from "../core/manifest.ts";
import { type RouterState, readRouterState } from "../core/router.ts";
import { adapters, agentSettings } from "./adapters.ts";
import { approvalProblem } from "./commands/story-shared.ts";

// Why an unattended run cannot start, and what a person does about it.
export interface Refusal {
  reason: string;
  todo: string;
}

// How many changed files a refusal names before it counts the rest.
const NAMED = 10;

// The working tree is clean, so that everything the run changes is its own work (TD-35 item 6).
export function cleanTree(root: string): Refusal | null {
  const changed = uncommitted(root);
  if (changed === null)
    return {
      reason: "git could not say whether the working tree has changes that are not committed",
      todo: 'Check that "git status" works here.',
    };
  if (changed.length === 0) return null;
  const named = changed.slice(0, NAMED).join(", ");
  const rest = changed.length > NAMED ? `, and ${changed.length - NAMED} more` : "";
  return {
    reason: `the working tree has changes that are not committed: ${named}${rest}`,
    todo: "A person commits them or stashes them, so that everything the run changes is its own work.",
  };
}

const versions = new Map<string, string | null>();

// The agent's installed version, asked once in a run of the CLI, since asking starts the agent.
export function agentVersion(adapter: Adapter): string | null {
  if (!versions.has(adapter.id)) versions.set(adapter.id, adapter.version());
  return versions.get(adapter.id) ?? null;
}

// The agent has every capability in its table, which unattended mode needs (TD-51 item 3). Its version is asked
// here and in doctor only, so other commands pay nothing for it.
export function agentReady(): Refusal[] {
  const refusals: Refusal[] = [];
  for (const adapter of adapters) {
    const installed = agentVersion(adapter);
    if (installed === null) {
      refusals.push({
        reason: `${adapter.name} was not found, or did not say its version, so what it can do cannot be checked`,
        todo: `Check that ${adapter.name} runs here and says its version.`,
      });
      continue;
    }
    const lacking = adapter.capabilities().filter((capability) => standing(capability, installed) !== "has");
    if (lacking.length === 0) continue;
    const needed = lacking
      .map((capability) => capability.since)
      .filter((since): since is string => since !== null)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .at(-1);
    refusals.push({
      reason:
        `${adapter.name} ${installed} lacks what unattended mode needs: ` +
        lacking
          .map((capability) =>
            capability.since === null
              ? `${capability.name}, whose first version is not on record`
              : `${capability.name}, from ${capability.since}`,
          )
          .join("; "),
      todo: needed ? `Update ${adapter.name} to ${needed} or later.` : `Check ${adapter.name} with "${cli("doctor")}".`,
    });
  }
  return refusals;
}

// DOGGO Stack's hook entries, its permission rules and its runtime, as `doctor` checks them (TD-50 item 43), so the two
// never disagree, and any of the agent's settings files in the project that turns every hook off (S-035). The other
// files of the install are doctor's to report: a run does not rely on them to be guarded.
export function hookProblems(root: string): Refusal[] {
  const install = installState(root);
  if (install.state === "none")
    return [{ reason: "DOGGO Stack is not installed here, so none of its hooks are", todo: `Run "${cli("init")}".` }];
  if (install.state === "newer")
    return [{ reason: install.why.replace(/\.$/, ""), todo: "Use that newer DOGGO Stack here." }];
  const manifest = install.state === "unreadable" ? null : readManifest(root);
  if (!manifest)
    return [
      {
        reason: `the manifest at ${MANIFEST_PATH} cannot be read, so DOGGO Stack's hooks cannot be checked`,
        todo: `Run "${cli("doctor --repair")}". It rebuilds the manifest.`,
      },
    ];
  const settings = new Set(agentSettings);
  const relied = manifest.entries.filter(
    (entry) => entry.path === RUNTIME_PATH || (entry.class === "merged" && settings.has(entry.path)),
  );
  const findings = [
    ...checkInstall(root, { ...manifest, entries: relied }),
    ...adapters.flatMap((adapter) => adapter.hooksOff(root)),
  ];
  return findings.map((finding) => ({ reason: finding.text, todo: finding.next }));
}

// What the commit authorisation lets a run do here (S-040): whether it is on, the branch, and why a commit on it is
// not covered, when it is not. Null when the config cannot be read, which the approvals' check reports.
export function commitAuthorisation(
  root: string,
): { on: boolean; branch: string | null; problem: string | null } | null {
  let standing: ReturnType<typeof readConfig>["policy"]["standing"];
  try {
    standing = readConfig(root).policy.standing;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return null;
  }
  const branches = gitBranches(root)("origin");
  return { on: standing.commit, branch: branches.current, problem: commitBranchProblem(standing, branches) };
}

// With the commit authorisation on, an unattended run is armed only on a branch it covers, so that the run never
// commits where it may not. With it off, the run commits nothing, on any branch.
export function commitBranch(root: string): Refusal | null {
  const authorisation = commitAuthorisation(root);
  if (!authorisation?.on || !authorisation.problem) return null;
  return {
    reason: `the commit authorisation, policy.standing.commit, is on, and ${authorisation.problem}`,
    todo:
      authorisation.branch === null
        ? "Switch to a branch for the run's work."
        : `Switch to a branch for the run's work, such as one made with "git switch -c <name>", or turn policy.standing.commitOnDefaultBranch on in ${CONFIG_PATH}.`,
  };
}

// No loop is armed in this working tree, since one runs at a time (TD-35 item 1). Arming checks it for every loop,
// in the same words.
export function loopFree(root: string): Refusal | null {
  const read = readLoop(root);
  if (read.state === "armed")
    return {
      reason: `a loop is armed already in this working tree, ${describeLoop(read.loop)}`,
      todo: `One loop runs at a time. Disarm it with "${pauseCommand()}" first.`,
    };
  if (read.state === "unreadable")
    return {
      reason: `the loop's record, ${LOOP_PATH}, is here and ${unusable(read)}`,
      todo: `Remove it with "${pauseCommand()}" first.`,
    };
  return null;
}

// The gates are approved, and so is every story that says Approved, as they read now. A run stops at the first story
// whose approval is out of date, so each is named before it starts.
export function approvalsCurrent(root: string): Refusal[] {
  let gates: ReturnType<typeof readConfig>["gates"];
  try {
    gates = readConfig(root).gates;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return [{ reason: error.message.replace(/\.$/, ""), todo: `Fix ${CONFIG_PATH}.` }];
  }
  const hash = gatesHash(gates);
  const refusals: Refusal[] = [];
  if (gates.length === 0)
    refusals.push({
      reason: `there are no gates in ${CONFIG_PATH}, so nothing can check a story's code`,
      todo: `Add the project's checks to "gates" in it, and approve them in a terminal with "${cli("gate approve")}".`,
    });
  else if (readApprovals(root).gates?.hash !== hash)
    refusals.push({
      reason: `the gates in ${CONFIG_PATH} are not the ones a person approved`,
      todo: `Approve them in a terminal with "${cli("gate approve")}".`,
    });
  for (const file of readLedger(root).stories) {
    if (file.story.status !== "Approved") continue;
    const problem = approvalProblem(file.story, hash);
    if (problem) refusals.push(problem);
  }
  return refusals;
}

// One precondition as it stands now, for `doctor --unattended` (S-036): what holds when it does, or what fails.
export interface Precondition {
  holds: string;
  refusals: Refusal[];
}

// Every precondition of S-034 and S-035, the ones every loop checks included, in the order a person would see to them.
export function preconditions(root: string): Precondition[] {
  const tree = cleanTree(root);
  const loop = loopFree(root);
  const branch = commitBranch(root);
  const authorisation = commitAuthorisation(root);
  const agents = adapters.map((adapter) => `${adapter.name} ${agentVersion(adapter) ?? ""}`.trim()).join(", ");
  return [
    { holds: "the working tree is clean", refusals: tree ? [tree] : [] },
    {
      holds: authorisation?.on
        ? `the commit authorisation, policy.standing.commit, is on, and covers a commit on ${authorisation.branch}, once each story is Done`
        : "the commit authorisation, policy.standing.commit, is off, so the run commits nothing: it ends after each story is Done, for a person to commit",
      refusals: branch ? [branch] : [],
    },
    { holds: "no loop is armed in this working tree", refusals: loop ? [loop] : [] },
    {
      holds: "the gates are approved, and so is every story that says Approved, as they read now",
      refusals: approvalsCurrent(root),
    },
    { holds: `${agents} has every capability unattended mode needs`, refusals: agentReady() },
    {
      holds:
        "DOGGO Stack's hook entries, permission rules and runtime are in place, and no settings file in the project turns every hook off",
      refusals: hookProblems(root),
    },
  ];
}

// Every precondition this module checks that fails, in the order a person would see to them.
export function unattendedRefusals(root: string): Refusal[] {
  const tree = cleanTree(root);
  const branch = commitBranch(root);
  return [...(tree ? [tree] : []), ...(branch ? [branch] : []), ...agentReady(), ...hookProblems(root)];
}

// The router's state, with the hook check while an unattended run is armed and still going (S-035): `next`, the
// stop gate and `status` all answer from it, so they agree. Core reads no agent's settings, so the check is made here.
export function routerState(root: string): RouterState {
  const state = readRouterState(root, agentSettings);
  // A commit the run still has to make is checked too, since the guard is what holds the commit to the story's.
  if (state.loop.state !== "armed" || state.loop.mode !== "unattended") return state;
  if (state.loop.stopped && !state.commit) return state;
  const problems = hookProblems(root);
  return problems.length > 0 ? { ...state, unguarded: refusalText(problems) } : state;
}

// What `story start --loop` and `story done` print in human in the loop mode, where a person is watching and the
// CLI checks Done whatever the hooks do, so the hooks' problems are a warning (TD-51 item 4).
export function hookWarning(problems: Refusal[]): string[] {
  if (problems.length === 0) return [];
  return [
    "Warning: DOGGO Stack's hooks are not all in place, so this run is not guarded as it should be:",
    ...problems.map((problem) => `  - ${refusalText([problem])}`),
    `Run "${cli("doctor")}" to see the install as a whole. An unattended run would refuse to start or go on.`,
  ];
}

export const refusalText = (refusals: Refusal[]) =>
  refusals.map((refusal) => `${refusal.reason[0]?.toUpperCase()}${refusal.reason.slice(1)}. ${refusal.todo}`).join(" ");
