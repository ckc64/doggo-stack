// `doggo-stack init`: detect, plan, show, confirm, apply (S-005, S-006). It also proposes the gates and the workspace,
// and confirming the plan in a terminal approves the gates it showed (S-011, TD-46 item 2).

import { APPROVALS_PATH, approvalsText, gatesHash } from "../../core/approvals.ts";
import { today } from "../../core/clock.ts";
import { cli, named, npx } from "../../core/command.ts";
import { propose } from "../../core/config.ts";
import { detect } from "../../core/detect.ts";
import { type FileChange, withProject } from "../../core/fsx.ts";
import { ignoredInstall } from "../../core/health.ts";
import { LEGACY_FOUND, LEGACY_NEXT } from "../../core/legacy.ts";
import { linterNotes } from "../../core/linters.ts";
import { commit, readManifest } from "../../core/manifest.ts";
import { planInstall } from "../../core/plan.ts";
import { version } from "../../core/version.ts";
import { adapters } from "../adapters.ts";
import { EXIT, type Io, parseFlags, saidYes } from "../io.ts";
import {
  type ApprovalRoute,
  counted,
  type GateView,
  gateView,
  grouped,
  showGates,
  showLinters,
  showPlan,
} from "../show.ts";
import { cannotRun, recoverFirst, shippedOps, signature } from "./shared.ts";

// The gates can be approved here when there are some, they can be read, and nothing approves them yet.
const approvable = (view: GateView) => view.gates !== null && view.gates.length > 0 && view.approval.state === "none";

export function init(args: string[], io: Io): number {
  const flags = parseFlags("init", args, ["--dry-run", "--yes"]);
  const dryRun = flags.has("--dry-run");
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const blocked = cannotRun("init", found);
  if (blocked || !found.root) {
    io.err(blocked ?? "");
    return EXIT.failed;
  }
  const root = found.root;

  found = recoverFirst(io, "init", found, dryRun);

  // Installed beside an install made under the earlier name, every hook would run twice (TD-48).
  if (found.legacy) {
    io.err(
      `${named("init")}: ${LEGACY_FOUND}. Nothing was changed, because two installs would run every hook twice.\n` +
        `${LEGACY_NEXT} Then run "${cli("init")}" again.`,
    );
    return EXIT.failed;
  }
  if (found.install.state === "newer" || found.install.state === "unreadable") {
    io.err(`${named("init")}: ${found.install.why}`);
    return EXIT.failed;
  }
  if (found.install.state === "older") {
    io.err(
      `${named("init")}: this project has DOGGO Stack ${found.install.version}, and this is ${version()}. Nothing was changed.\n` +
        `Moving an install to a newer version is the job of "${npx("update", "latest")}".`,
    );
    return EXIT.failed;
  }

  const proposal = propose(root);
  const plan = planInstall(root, shippedOps(root, proposal), readManifest(root));
  const gates = gateView(root, proposal);
  const agents = found.agents.filter((agent) => agent.found);
  io.out(`DOGGO Stack ${version()}, in ${root}`);
  io.out(
    agents.length > 0
      ? `Agent setup found: ${agents.map((agent) => `${agent.name} (${agent.paths.join(", ")})`).join("; ")}`
      : `No agent setup found yet. DOGGO Stack adds its files for: ${found.agents.map((agent) => agent.name).join(", ")}.`,
  );

  if (!plan.changes) {
    io.out(`DOGGO Stack ${version()} is already set up here. Nothing to do.`);
    if (approvable(gates) || gates.approval.state === "differs")
      io.out(`The gates are not approved as they stand. Run "${cli("gate approve")}" in a terminal to review them.`);
    return EXIT.ok;
  }
  showPlan(io, plan);
  const linters = linterNotes(root, plan.items);
  showLinters(io, linters);
  if (linters.length > 0) io.out("");
  // How the gates would be approved: by confirming here, or not at all, and why. A terminal in a shell that the agent
  // started is not a person's (S-065).
  const how: ApprovalRoute =
    dryRun || (io.terminal && !io.agentShell && !flags.has("--yes"))
      ? "confirm"
      : flags.has("--yes")
        ? "yes"
        : io.terminal
          ? "agent-shell"
          : "no-terminal";
  showGates(io, gates, how);

  if (plan.collisions.length > 0) {
    for (const item of plan.collisions) io.err(`${named("init")}: ${item.path} is in the way (${item.note}).`);
    io.err(
      `DOGGO Stack never overwrites your files. Nothing was written. Move or rename what is in the way, then run "${cli("init")}" again.`,
    );
    return EXIT.failed;
  }
  if (dryRun) {
    io.out(`Dry run: nothing was written. Run "${cli("init")}" to apply this plan.`);
    return EXIT.ok;
  }

  if (found.dirty) {
    io.out(
      "Note: this project has uncommitted changes. DOGGO Stack writes only the paths listed above. " +
        "Committing or stashing first keeps the install in a commit of its own.\n",
    );
  }
  if (!flags.has("--yes") && !saidYes(io.ask("Write these changes? [y/N] "))) {
    io.out("Nothing was written.");
    return EXIT.failed;
  }
  // Only a person who confirmed at a terminal approves anything (T9).
  const approve = approvable(gates) && how === "confirm";

  // Under the lock the plan is made again from what is on disk now. If that is not what was shown, nothing is written.
  const written = withProject(root, "init", () => {
    const fresh = planInstall(root, shippedOps(root), readManifest(root));
    if (signature(fresh) !== signature(plan)) return null;
    const writes: FileChange[] = [...(fresh.tx.writes ?? [])];
    if (approve && gates.gates) {
      const now = gateView(root, propose(root));
      if (!now.gates || gatesHash(now.gates) !== gatesHash(gates.gates)) return null;
      const approval = { hash: gatesHash(gates.gates), date: today(), gates: gates.gates };
      writes.push({ path: APPROVALS_PATH, content: approvalsText(approval), expect: null });
    }
    return commit(root, "init", { ...fresh.tx, writes }, fresh.manifest);
  });
  if (written === null) {
    io.err(
      `${named("init")}: the project changed while the plan was on screen. Nothing was written. Run "${cli("init")}" again.`,
    );
    return EXIT.failed;
  }

  io.out(`Done. DOGGO Stack ${version()} is set up: ${written.length} files written.`);
  for (const { item, count } of grouped(plan.items.filter((entry) => entry.action === "skip"))) {
    io.out(`Skipped ${item.path}: ${counted(item.note, count)}.`);
  }
  if (approve) io.out("The gates are approved, so stories can be approved against them.");
  else if (approvable(gates))
    io.out(`The gates are not approved yet. Run "${cli("gate approve")}" in a terminal before you approve a story.`);
  io.out(
    `Commit these files so that everyone on the project gets the same setup. To take DOGGO Stack out again: "${cli("uninstall")}".`,
  );
  const manifest = readManifest(root);
  for (const finding of manifest ? ignoredInstall(root, manifest) : [])
    io.out(`Warning: ${finding.text}. ${finding.next}`);
  // From here a person works in the agent, through the skills (TD-48 item 3).
  io.out("Next, in Claude Code: type /doghouse to finish setting up, then /unleash to start work.");
  return EXIT.ok;
}
