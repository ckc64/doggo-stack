// `doggo-stack doctor`: is this install healthy, and what to do about each finding (S-009).
// It changes nothing, unless `--repair` is given: then it puts right an interrupted run and rebuilds a lost manifest.

import { standing } from "../../core/capabilities.ts";
import { cli, npx } from "../../core/command.ts";
import { type Detection, detect, installState, MIN_NODE_MAJOR } from "../../core/detect.ts";
import { withProject } from "../../core/fsx.ts";
import { checkInstall, type Finding, ignoredInstall, restoreCommand } from "../../core/health.ts";
import { LEGACY_FOUND, LEGACY_NEXT } from "../../core/legacy.ts";
import { linterNotes } from "../../core/linters.ts";
import { commit, type Manifest, readManifest } from "../../core/manifest.ts";
import { planInstall } from "../../core/plan.ts";
import { POLICY_DEFAULTS, permissionsOf } from "../../core/policy.ts";
import { version } from "../../core/version.ts";
import { adapters } from "../adapters.ts";
import { EXIT, type Io, parseFlags } from "../io.ts";
import { showLinters } from "../show.ts";
import { agentVersion, preconditions } from "../unattended.ts";
import { rebuildRecord, reportRecovery, shippedOps } from "./shared.ts";

function environment(found: Detection): Finding[] {
  const findings: Finding[] = [];
  if (found.git === "not-installed")
    findings.push({ text: "git was not found on this machine", next: "Install git. DOGGO Stack needs it." });
  else if (!found.root)
    findings.push({
      text: "this folder is not inside a git repository",
      next: 'Go to your project\'s repository, or run "git init" to make one here.',
    });
  if (!found.node.ok)
    findings.push({
      text: `Node ${found.node.version} is older than Node ${MIN_NODE_MAJOR}, which DOGGO Stack needs`,
      next: `Install Node ${MIN_NODE_MAJOR} or later.`,
    });
  return findings;
}

// What this version ships and the record does not hold: never added, or no longer on record after a rebuild.
// A project's own file at a seeded path is no problem: it is the project's either way. It is only noted.
// An entry merged into a file is checked on its own, since one file can hold many, and some may be on record while
// another is not (S-029).
function unrecorded(root: string, manifest: Manifest): { findings: Finding[]; notes: string[] } {
  const recorded = new Set(manifest.entries.map((entry) => `${entry.adapter}\n${entry.path}`));
  const parts = new Set(
    manifest.entries.flatMap((entry) =>
      entry.class === "merged" ? entry.parts.map((part) => `${entry.adapter}\n${entry.path}\n${part.id}`) : [],
    ),
  );
  const findings: Finding[] = [];
  const init = restoreCommand(root, "init");
  const notes: string[] = [];
  // Many entries in one file are many items, and a problem with the file is one finding.
  const said = new Set<string>();
  for (const item of planInstall(root, shippedOps(root), manifest).items) {
    if (item.theirs || said.has(`${item.path}\n${item.action}\n${item.note}`)) continue;
    said.add(`${item.path}\n${item.action}\n${item.note}`);
    const key = `${item.adapter}\n${item.path}`;
    if (item.part === undefined ? recorded.has(key) : parts.has(`${key}\n${item.part}`)) continue;
    if (item.class === "seeded" && item.action === "skip") {
      notes.push(`${item.path}: not DOGGO Stack's content, so it is treated as yours. Uninstall leaves it.`);
      continue;
    }
    if (item.action === "create" || item.action === "merge")
      findings.push({ text: `not set up: ${item.path}`, next: `Run "${init}" to add it.` });
    else if (item.action === "collision")
      findings.push({
        text: `${item.path} is not DOGGO Stack's content, so it is treated as yours and init will not overwrite it`,
        next: `If it is not yours, delete it and run "${init}".`,
      });
    else if (item.action === "skip")
      findings.push({
        text: `${item.path} was left out: ${item.note}`,
        next: `Fix what is noted, then run "${init}".`,
      });
  }
  return { findings, notes };
}

// Files at paths DOGGO Stack would write, in a project where it is not installed. Each is the project's own, or one an
// interrupted run wrote and someone changed since, which recovery leaves alone (TD-45). Either way init stops on it.
function inTheWay(root: string): string[] {
  return planInstall(root, shippedOps(root), null).collisions.map(
    (item) =>
      `${item.path} is at a path DOGGO Stack uses, and init will stop on it. ` +
      "Move it if it is yours, or delete it if an interrupted run left it and you do not want it.",
  );
}

// What DOGGO Stack uses of each agent, against the agent's installed version (S-031). A missing capability is a
// warning and never a finding, so it does not change the exit status: hooks are only fast feedback, and Done is checked
// by the CLI (TD-02, TD-30). Refusing an unattended run without one comes in M3b.
function agentTable(io: Io): void {
  for (const adapter of adapters) {
    const installed = agentVersion(adapter);
    io.out(
      installed === null
        ? `${adapter.name} was not found, or did not say its version, so it is not checked. DOGGO Stack uses:`
        : `${adapter.name} ${installed}, against what DOGGO Stack uses of it:`,
    );
    for (const capability of adapter.capabilities()) {
      const since = capability.since === null ? "first version not on record" : `from ${capability.since}`;
      const state = installed === null ? null : standing(capability, installed);
      if (state === null) io.out(`  uses     ${capability.name}, ${since}`);
      else if (state === "has") io.out(`  has      ${capability.name}, ${since}`);
      else if (state === "missing")
        io.out(
          `  warning  ${capability.name} needs ${adapter.name} ${capability.since} or later, for ${capability.use}. ` +
            `Without it: ${capability.without}.`,
        );
      else
        io.out(
          `  unknown  ${capability.name}: the first version with it is not on record. It is for ${capability.use}.`,
        );
    }
    for (const caveat of adapter.caveats) io.out(`  note     ${caveat}`);
  }
}

function print(io: Io, findings: Finding[]): void {
  for (const finding of findings) io.out(`  problem  ${finding.text}. Next: ${finding.next}`);
}

const line = (io: Io, label: string, text: string) => io.out(`  ${label.padEnd(7)}  ${text}`);

// `doctor --unattended` (S-036): each precondition of an unattended run as it stands now, what the agent would still
// stop to ask about, what cannot be seen from here, and what is recommended. True when a run can start.
function unattendedReport(io: Io, root: string | null): boolean {
  io.out("");
  if (!root) {
    io.out("An unattended run starts only inside a git repository, and this folder is not in one.");
    return false;
  }
  io.out("An unattended run, as arming one would check it now:");
  let ready = true;
  for (const condition of preconditions(root)) {
    if (condition.refusals.length === 0) line(io, "ok", condition.holds);
    for (const refusal of condition.refusals) line(io, "problem", `${refusal.reason}. Next: ${refusal.todo}`);
    if (condition.refusals.length > 0) ready = false;
  }
  for (const adapter of adapters) {
    const view = adapter.unattendedView(root, permissionsOf(POLICY_DEFAULTS));
    io.out(`What ${adapter.name} would still stop to ask about, from the project's settings:`);
    for (const ask of view.asks) line(io, ask.state, `${ask.text}.`);
    io.out("What cannot be seen from here:");
    for (const text of view.unseen) line(io, "unseen", `${text}.`);
    io.out("Recommended:");
    for (const text of view.advice) line(io, "advice", `${text}.`);
  }
  io.out(
    ready
      ? "An unattended run can start here, as far as the project shows."
      : "An unattended run cannot start here until each problem above is put right.",
  );
  return ready;
}

export function doctor(args: string[], io: Io): number {
  const flags = parseFlags("doctor", args, ["--repair", "--unattended"]);
  const { status, root } = install(flags.has("--repair"), io);
  if (!flags.has("--unattended")) return status;
  return unattendedReport(io, root) ? status : EXIT.failed;
}

// What `doctor` was before `--unattended`: the agent, the environment and the install.
function install(repair: boolean, io: Io): { status: number; root: string | null } {
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const root = found.root;
  io.out(`DOGGO Stack ${version()} doctor${root ? `, in ${root}` : ""}`);

  if (repair && root && found.install.state !== "newer") {
    withProject(root, "doctor", (recovered) => {
      reportRecovery(io, recovered);
      const state = installState(root).state;
      if (state !== "none" && state !== "unreadable") return;
      const plan = rebuildRecord(root);
      if (!plan) return;
      commit(root, "doctor", { writes: [] }, plan.manifest);
      // Files that were not taken for DOGGO Stack's are listed below as findings, with what to do about each.
      io.out(
        `The manifest was rebuilt from what DOGGO Stack ${version()} ships: ${plan.manifest.entries.length} entries.`,
      );
    });
    found = detect(io.cwd, adapters, io.nodeVersion);
  }

  agentTable(io);
  const findings = environment(found);
  if (found.legacy) findings.push({ text: LEGACY_FOUND, next: LEGACY_NEXT });
  const base = root ?? io.cwd;
  const install = found.install;
  const repairs = `Run "${restoreCommand(base, "doctor --repair")}".`;
  if (found.interrupted)
    findings.push({
      text: `an earlier "${found.interrupted.command}" was interrupted, and the project may be half changed`,
      next: `${repairs} It puts the project back as it was.`,
    });

  if (install.state === "newer")
    findings.push({ text: install.why.replace(/\.$/, ""), next: "Use that newer DOGGO Stack here." });
  else if (install.state === "unreadable")
    findings.push({
      text: `the manifest at .doggo-stack/manifest.json cannot be read`,
      next: `${repairs} It rebuilds the manifest.`,
    });
  else if (install.state === "none") {
    if (root && rebuildRecord(root))
      findings.push({
        text: "DOGGO Stack's files are here, but its manifest is missing",
        next: `${repairs} It rebuilds the manifest.`,
      });
    else if (findings.length === 0) {
      io.out(`DOGGO Stack is not installed in this project. Run "${cli("init")}" to set it up.`);
      if (root) for (const note of inTheWay(root)) io.out(`  note     ${note}`);
      return { status: EXIT.ok, root };
    }
  } else {
    const manifest = readManifest(base);
    if (manifest) findings.push(...checkInstall(base, manifest), ...ignoredInstall(base, manifest));
    if (manifest && install.state === "current") {
      const extra = unrecorded(base, manifest);
      findings.push(...extra.findings);
      for (const note of extra.notes) io.out(`  note     ${note}`);
    }
    // A linter's config is the project's to set, so this is a note and never a problem (S-046).
    if (manifest) showLinters(io, linterNotes(base, manifest.entries), "  note     ");
    if (install.state === "older")
      io.out(
        `  note     installed by DOGGO Stack ${install.version}; this is ${version()}. "${npx("update", "latest")}" will move it across.`,
      );
  }

  if (findings.length === 0) {
    io.out("The install is healthy.");
    return { status: EXIT.ok, root };
  }
  print(io, findings);
  return { status: EXIT.failed, root };
}
