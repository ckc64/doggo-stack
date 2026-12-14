// `npx doggo-stack@latest update`: bring an install to the version of the copy that is run (S-049). It replaces what is
// DOGGO Stack's and unchanged, and keeps what the person changed, with the new copy beside it to compare.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { APPROVALS_PATH, ApprovalsError } from "../../core/approvals.ts";
import { CONFIG_PATH, RUNTIME_PATH } from "../../core/bundle.ts";
import { cli, named, npx } from "../../core/command.ts";
import { ConfigError, olderConfig, policyInForce, propose, uncarriedConfig } from "../../core/config.ts";
import { detect } from "../../core/detect.ts";
import { readEvidence, UPDATE_DIR } from "../../core/evidence.ts";
import { UnsafePathError, withProject } from "../../core/fsx.ts";
import { LedgerError, underWay } from "../../core/ledger.ts";
import { pauseCommand } from "../../core/loop.ts";
import { commit, type Manifest, readManifest, serializeManifest } from "../../core/manifest.ts";
import { selfMarked } from "../../core/merge.ts";
import { withMigrations } from "../../core/migrate.ts";
import { type Plan, planInstall } from "../../core/plan.ts";
import { runsPinned } from "../../core/runtime.ts";
import { StoryError } from "../../core/story.ts";
import { version } from "../../core/version.ts";
import { adapters } from "../adapters.ts";
import { EXIT, type Io, parseFlags, saidYes } from "../io.ts";
import { counted, gateView, grouped, showPlan } from "../show.ts";
import { armedLoop, cannotRun, rebuildRecord, recoverFirst, shippedOps, signature } from "./shared.ts";

const MEMORY = /^(.+)(\/memory\/[^/]+)$/;

// What this version installs here. A memory file is known by its name, whatever folder it is in: one that the project
// has had is never made again in another, when the person moved the workspace, or deleted the config that names it.
function planUpdate(root: string, manifest: Manifest): Plan {
  const proposal = propose(root);
  const had = new Map<string, string>();
  for (const entry of manifest.entries) {
    const [, workspace = "", name = ""] = (entry.class === "seeded" && MEMORY.exec(entry.path)) || [];
    if (name) had.set(name, workspace);
  }
  // With no config, the folder is the one the install used, and not one chosen anew.
  const [workspace = proposal.workspace] = had.values();
  const ops = shippedOps(root, { ...proposal, workspace }).filter((op) => {
    if (op.kind !== "file" || op.class !== "seeded") return true;
    const [, folder, name = ""] = MEMORY.exec(op.path) ?? [];
    return !had.has(name) || had.get(name) === folder || existsSync(join(root, op.path));
  });
  // From a config that cannot be read, nobody can tell which of the policy's rules are to go.
  const unknown = policyInForce(root) === null;
  return withMigrations(
    root,
    planInstall(root, ops, manifest, "update", (part) => unknown && selfMarked(part.op)),
  );
}

export function update(args: string[], io: Io): number {
  const flags = parseFlags("update", args, ["--dry-run", "--yes"]);
  const dryRun = flags.has("--dry-run");
  // However this copy was started, the next one to run is the newest there is.
  const again = npx("update", "latest");
  const refuse = (why: string) => {
    io.err(`${named("update")}: ${why}`);
    return EXIT.failed;
  };
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const blocked = cannotRun("update", found);
  if (blocked || !found.root) {
    io.err(blocked ?? "");
    return EXIT.failed;
  }
  const root = found.root;
  if (runsPinned(root)) {
    io.out(`This is the project's own copy of DOGGO Stack, ${version()}, and it holds no other version.`);
    io.out(`To bring the project to a newer one, run "${again}" in a terminal. Nothing was changed.`);
    return EXIT.ok;
  }

  found = recoverFirst(io, "update", found, dryRun);
  if (found.install.state === "newer" || found.install.state === "unreadable") return refuse(found.install.why);
  const manifest = readManifest(root);
  if (!manifest)
    return refuse(
      rebuildRecord(root)
        ? `DOGGO Stack's files are here, and its manifest is missing. Nothing was changed. Run "${cli("doctor --repair")}" first.`
        : `DOGGO Stack is not set up in this project. Run "${cli("init")}" first.`,
    );
  const armed = armedLoop(root);
  if (armed)
    return refuse(`${armed}. Nothing was changed. Disarm it with "${pauseCommand()}", then run "${again}" again.`);

  // The version that is here may read this config well, so it is not left with one that no command can work with.
  const uncarried = uncarriedConfig(root);
  if (uncarried) return refuse(`${uncarried} Nothing was changed.`);

  let plan: Plan;
  try {
    plan = planUpdate(root, manifest);
  } catch (error) {
    if (!(error instanceof ApprovalsError)) throw error;
    return refuse(
      `${APPROVALS_PATH} cannot be read (${error.why}), so what it approved cannot be carried over. Nothing was ` +
        `changed. Delete it, approve the gates again with "${cli("gate approve")}" in a terminal, then run "${again}" again.`,
    );
  }
  // Nobody can tell the rules of a policy, or the folder of the memory files, from a config that cannot be read.
  const problem = gateView(root, propose(root)).problem;
  const unread = problem
    ? `${problem} So the permission rules and the memory files are left as they are. Fix it, then run "${again}" again.`
    : null;
  if (unread && !plan.changes && plan.collisions.length === 0) {
    io.out(`DOGGO Stack ${version()} is in place here, as far as can be told. Nothing was changed.`);
    io.out(unread);
    showKept(io, plan);
    return EXIT.failed;
  }
  if (!plan.changes && plan.collisions.length === 0) {
    io.out(`DOGGO Stack ${version()} is already in place here. Nothing to do.`);
    showChangedSettings(io, root);
    showKept(io, plan);
    return EXIT.ok;
  }
  io.out(`DOGGO Stack ${manifest.runtime} is set up in ${root}. This is ${version()}.`);
  showPlan(io, plan);
  if (plan.collisions.length > 0) {
    for (const item of plan.collisions) io.err(`${named("update")}: ${item.path} is in the way (${item.note}).`);
    io.err(
      `DOGGO Stack never overwrites your files. Nothing was written. Move or rename what is in the way, then run "${again}" again.`,
    );
    return EXIT.failed;
  }
  // The manifest will name this version, and a runtime refuses an install that is newer than itself.
  const older = manifest.runtime !== version();
  const keptRuntime = plan.items.some((item) => item.path === RUNTIME_PATH && item.copy !== undefined);
  if (older && keptRuntime)
    io.out(
      "The runtime is one you changed, so it would be kept, and its commands would refuse to run in an install that is " +
        `newer than it is. To have it replaced, delete ${RUNTIME_PATH} first, then run "${again}" again.`,
    );
  if (unread) io.out(unread);
  showChangedSettings(io, root);
  // With this version's runtime in place already, the records are out of date already, and `next` says what to do.
  if (older) for (const line of outdated(root)) io.out(line);
  if (plan.stale.length > 0)
    io.out(`${UPDATE_DIR}/ holds copies from an earlier update. They go, with anything you wrote in them.`);
  if (dryRun) {
    io.out(`Dry run: nothing was written. Run "${again}" to apply this plan.`);
    return EXIT.ok;
  }
  if (found.dirty)
    io.out(
      "Note: this project has uncommitted changes. DOGGO Stack writes only the paths listed above. " +
        "Committing or stashing first keeps the update in a commit of its own.\n",
    );
  if (!flags.has("--yes") && !saidYes(io.ask("Write these changes? [y/N] "))) {
    io.out("Nothing was written.");
    return EXIT.failed;
  }

  // Under the lock the plan is made again from what is on disk now. If that is not what was shown, nothing is written.
  const written = withProject(root, "update", () => {
    const current = readManifest(root);
    if (!current || armedLoop(root)) return null;
    const fresh = planUpdate(root, current);
    if (signature(fresh) !== signature(plan)) return null;
    return commit(root, "update", fresh.tx, fresh.manifest);
  });
  if (written === null)
    return refuse(`the project changed while the plan was on screen. Nothing was written. Run "${again}" again.`);

  const versions = older ? `was updated from ${manifest.runtime} to ${version()}` : `${version()} was put right`;
  // In a fresh clone of an updated project, only the copies are missing, and git ignores those.
  const onlyCopies = (plan.tx.writes ?? []).every((write) => write.path.startsWith(`${UPDATE_DIR}/`));
  if (onlyCopies && serializeManifest(manifest) === serializeManifest(plan.manifest)) {
    io.out(`Done. The copies to compare are in ${UPDATE_DIR}/, which git ignores.`);
    showKept(io, plan);
    return EXIT.ok;
  }
  io.out(`Done. DOGGO Stack ${versions}.`);
  showKept(io, plan);
  io.out("Commit these files so that everyone on the project gets the same version.");
  return EXIT.ok;
}

// The settings of an older config that mean something else in this version (S-051).
function showChangedSettings(io: Io, root: string): void {
  const config = olderConfig(root);
  if (!config || config.changed.length === 0) return;
  for (const { setting, says } of config.changed)
    io.out(`"${setting}" in ${CONFIG_PATH} has another meaning in this version: ${says}.`);
  io.out(`The config is of schema ${config.schema}, and is yours, so it is left as it is and read as it was written.`);
}

// What this version reads as out of date of the work under way (S-051). What cannot be read is for the commands that
// need it to report.
function outdated(root: string): string[] {
  let stories: string[] = [];
  try {
    stories = underWay(root).restart.map((file) => file.story.id);
  } catch (error) {
    const known = [LedgerError, StoryError, ConfigError, UnsafePathError];
    if (!known.some((kind) => error instanceof kind)) throw error;
  }
  const lines = stories.map(
    (id) =>
      `${id} is started, and this version records such work in another shape. So after the update ${id} is started ` +
      "again, its checks, its review and any sign off are made again, and a person confirms what it changed before. " +
      "To avoid that, take it to Done first.",
  );
  const baseline = readEvidence(root, null, "baseline", { fingerprint: "", gates: "", spec: null });
  if (baseline.state === "unreadable" && baseline.older)
    lines.push(
      "The baseline is recorded in another shape too. If a check still fails as it did then, take the baseline again " +
        `after the update, in a terminal, with "${cli("gate baseline")}".`,
    );
  return lines;
}

// Each file the person changed, and what is there to compare it with.
function showKept(io: Io, plan: Plan): void {
  for (const { item, count } of grouped(plan.items.filter((entry) => entry.action === "skip" && !entry.theirs))) {
    const kept = `Kept: ${item.path} (${counted(item.note, count)}).`;
    if (item.copy === undefined) {
      io.out(kept);
      continue;
    }
    const next =
      item.path === RUNTIME_PATH
        ? "It is the runtime, so hooks still run it, and where it is an older version its commands, such as " +
          `"next", refuse to run until the new one is in. ` +
          `Delete it and run "${npx("update", version())}" to put the new one in.`
        : "Compare the two, and take what you want of it.";
    io.out(`${kept} This version's copy is ${item.copy}. ${next}`);
  }
}
