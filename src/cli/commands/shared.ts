// What the commands have in common.
import { ApprovalsError } from "../../core/approvals.ts";
import { desiredOps } from "../../core/bundle.ts";
import { cli, named } from "../../core/command.ts";
import { ConfigError, configSeed, type Proposal, policyInForce, propose, workspaceInForce } from "../../core/config.ts";
import { loadContent } from "../../core/content.ts";
import { type Detection, detect, MIN_NODE_MAJOR } from "../../core/detect.ts";
import { unusable } from "../../core/evidence.ts";
import { FingerprintError } from "../../core/fingerprint.ts";
import {
  ChangedOnDiskError,
  JournalError,
  LockHeldError,
  type Recovery,
  UnsafePathError,
  withProject,
} from "../../core/fsx.ts";
import { LedgerError } from "../../core/ledger.ts";
import { describeLoop, LOOP_PATH, readLoop } from "../../core/loop.ts";
import { ManifestError, SchemaTooNewError, serializeManifest } from "../../core/manifest.ts";
import { type Plan, planInstall } from "../../core/plan.ts";
import { runtimeBytes } from "../../core/runtime.ts";
import { StoryError } from "../../core/story.ts";
import { adapters } from "../adapters.ts";
import type { Io } from "../io.ts";

// Errors that say plainly what is wrong, thrown before anything is changed. Anything else is a bug and keeps its trace.
const EXPECTED = [
  LockHeldError,
  UnsafePathError,
  JournalError,
  ChangedOnDiskError,
  ManifestError,
  SchemaTooNewError,
  ConfigError,
  ApprovalsError,
  StoryError,
  LedgerError,
  FingerprintError,
];
export const isExpected = (error: unknown): error is Error => EXPECTED.some((kind) => error instanceof kind);

// Everything this version installs in this project. The config it would write is made for the project (S-011), the
// memory files go in the workspace in force (S-022), and the permission rules come from the policy in force (S-029).
export const shippedOps = (root: string, proposal: Proposal = propose(root)) =>
  desiredOps(
    adapters,
    loadContent(),
    runtimeBytes(),
    configSeed(proposal.gates, proposal.workspace),
    workspaceInForce(root, proposal),
    policyInForce(root),
  );

// Why a command cannot run here at all, or null when it can.
export function cannotRun(command: string, found: Detection): string | null {
  if (found.git === "not-installed")
    return `${named(command)}: git was not found on this machine. DOGGO Stack needs git. Install it, then try again.`;
  if (!found.root)
    return (
      `${named(command)}: this folder is not inside a git repository.\n` +
      `DOGGO Stack relies on git to show you what it changed and to undo it. Run "git init" first, then "${cli(command)}" again.`
    );
  if (!found.node.ok)
    return `${named(command)}: DOGGO Stack needs Node ${MIN_NODE_MAJOR} or later, and this is Node ${found.node.version}. Nothing was changed.`;
  return null;
}

// The project, once it is known that DOGGO Stack is set up here, read only: an interrupted run is not put right.
// Null, with the reason already said, when the command cannot run here.
export function findProject(io: Io, label: string): { root: string; interrupted: boolean } | null {
  const found = detect(io.cwd, adapters, io.nodeVersion);
  const problem = cannotRun(label, found);
  if (problem) {
    io.err(problem);
    return null;
  }
  const install = found.install;
  if (install.state === "none") {
    io.err(`${named(label)}: DOGGO Stack is not set up in this project. Run "${cli("init")}" first.`);
    return null;
  }
  if (install.state === "newer" || install.state === "unreadable") {
    io.err(`${named(label)}: ${install.why}`);
    return null;
  }
  return { root: found.root as string, interrupted: found.interrupted !== null };
}

// The project root, once it is known that DOGGO Stack is set up here and an interrupted run has been put right.
// Null, with the reason already said, when the command cannot run here.
export function projectRoot(io: Io, label: string): string | null {
  const found = findProject(io, label);
  if (!found) return null;
  const root = found.root;
  if (found.interrupted)
    reportRecovery(
      io,
      withProject(root, label, (recovered) => recovered),
    );
  return root;
}

// Says why, and returns true, when no person can answer at this terminal. Approvals, the baseline, sign off and
// unblocking each need a person, and an agent's yes is never taken for one (T9, TD-47 item 20). Nor is a terminal in a
// shell that Claude Code started, which the agent can have made (S-065).
export function needsPerson(
  io: Io,
  label: string,
  doing: string,
  command: string,
  nothing = "Nothing was changed.",
): boolean {
  if (io.terminal && !io.agentShell) return false;
  const why = io.terminal ? "and Claude Code started this shell" : "and this is not one";
  io.err(
    `${named(label)}: ${doing} needs a person at a terminal, ${why}. ${nothing} ` +
      `Run "${cli(command)}" yourself, in a terminal.`,
  );
  return true;
}

// Puts an interrupted run right before anything is planned on top of it, and looks at the project again. A dry run
// writes nothing, so it only says that there is one.
export function recoverFirst(io: Io, label: string, found: Detection, dryRun: boolean): Detection {
  if (!found.interrupted || !found.root) return found;
  if (dryRun) {
    io.out(
      `Note: an earlier "${found.interrupted.command}" was interrupted here. The next doggo-stack command that writes ` +
        "will first put the project back as it was. This preview shows the project as it is now.",
    );
    return found;
  }
  reportRecovery(
    io,
    withProject(found.root, label, (recovered) => recovered),
  );
  return detect(io.cwd, adapters, io.nodeVersion);
}

// What is armed, in words, or null when no loop is. An armed loop is a run in progress, and its record is what keeps
// it inside its limits, so nothing changes the install under it (S-017, AC-6).
export function armedLoop(root: string): string | null {
  const read = readLoop(root);
  if (read.state === "none") return null;
  if (read.state === "armed") return `a loop is armed in this project, ${describeLoop(read.loop)}`;
  // To a newer version that is about to take over, the record of a run in progress is an older one (S-051).
  return read.older
    ? `a loop is armed in this project, and its record, ${LOOP_PATH}, ${unusable(read)}`
    : `the loop's record, ${LOOP_PATH}, is here and ${unusable(read)}`;
}

// Two plans are the same when they would do the same and record the same.
export const signature = (plan: Plan) => JSON.stringify([plan.items, plan.stale]) + serializeManifest(plan.manifest);

// Tells the person that an interrupted run was found and undone (TD-39, item 1).
export function reportRecovery(io: Io, recovered: Recovery | null): void {
  if (!recovered) return;
  io.out(
    `Note: an earlier "${recovered.command}" was interrupted here. The project was put back as it was before that run.`,
  );
  if (recovered.conflicts.length > 0) {
    // Nothing else keeps this list (TD-45): the files themselves are the record, and doctor notes any in DOGGO Stack's way.
    io.out(
      `These files were changed after it, so they were left as they are, and may still hold some of what it wrote: ${recovered.conflicts.join(", ")}. Check each one and keep only what you want.`,
    );
  }
}

// The record of an install whose manifest is lost, worked out from what this version ships (TD-39, item 5).
// Null when nothing of DOGGO Stack's is found.
export function rebuildRecord(root: string): Plan | null {
  const plan = planInstall(root, shippedOps(root), null, "rebuild");
  return plan.manifest.entries.length > 0 ? plan : null;
}

// Files at DOGGO Stack's paths that a rebuild did not take for DOGGO Stack's.
export const notOurs = (plan: Plan) =>
  plan.items.filter((item) => item.action === "collision" || item.action === "skip");
