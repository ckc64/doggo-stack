// `doggo-stack uninstall`: remove what DOGGO Stack put in, and only that (S-008).

import { RUNTIME_PATH } from "../../core/bundle.ts";
import { cli, named } from "../../core/command.ts";
import { detect } from "../../core/detect.ts";
import { withProject } from "../../core/fsx.ts";
import { LEGACY_FOUND, LEGACY_NEXT } from "../../core/legacy.ts";
import { pauseCommand } from "../../core/loop.ts";
import { commit, type Manifest, readManifest } from "../../core/manifest.ts";
import { planUninstall, type Removal } from "../../core/remove.ts";
import { adapters } from "../adapters.ts";
import { EXIT, type Io, parseFlags, saidYes } from "../io.ts";
import { armedLoop, cannotRun, notOurs, rebuildRecord, recoverFirst } from "./shared.ts";

function show(io: Io, removal: Removal): void {
  const width = Math.max(...removal.items.map((item) => item.path.length));
  io.out("");
  for (const item of removal.items) {
    io.out(`  ${item.action.padEnd(8)} ${item.path.padEnd(width)}  ${item.class.padEnd(7)}  ${item.note}`.trimEnd());
  }
  io.out("");
  io.out("  The manifest goes too, and so do the folders DOGGO Stack made, where they are left empty.");
  io.out("");
}

export function uninstall(args: string[], io: Io): number {
  const flags = parseFlags("uninstall", args, ["--dry-run", "--purge", "--yes"]);
  // A dry run shows the list and asks nothing, so an agent can show it to a person before anything goes (S-022).
  const dryRun = flags.has("--dry-run");
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const blocked = cannotRun("uninstall", found);
  if (blocked || !found.root) {
    io.err(blocked ?? "");
    return EXIT.failed;
  }
  const root = found.root;

  found = recoverFirst(io, "uninstall", found, dryRun);
  if (found.install.state === "newer" || found.install.state === "unreadable") {
    io.err(`${named("uninstall")}: ${found.install.why}`);
    return EXIT.failed;
  }

  const armed = armedLoop(root);
  if (armed) {
    io.err(
      `${named("uninstall")}: ${armed}. Nothing was removed. Disarm it with "${pauseCommand()}", then run "${cli("uninstall")}" again.`,
    );
    return EXIT.failed;
  }

  // With no manifest, what is DOGGO Stack's is worked out from what this version ships, as doctor --repair does (TD-39).
  const record = (): Manifest | null => readManifest(root) ?? rebuildRecord(root)?.manifest ?? null;
  const manifest = record();
  if (!manifest) {
    io.out("DOGGO Stack is not installed in this project. Nothing to do.");
    // Someone taking the tool out may mean the install made under its earlier name (TD-48).
    if (found.legacy) io.out(`Note: ${LEGACY_FOUND}. ${LEGACY_NEXT}`);
    return EXIT.ok;
  }
  const rebuilt = found.install.state === "none" ? rebuildRecord(root) : null;
  if (rebuilt) {
    io.out(
      "The manifest is missing, so DOGGO Stack worked out what is its own from what this version ships. " +
        "Files at its paths that do not match are treated as yours and kept.",
    );
  }

  io.out(`DOGGO Stack ${manifest.runtime} will be taken out of ${root}`);
  show(io, planUninstall(root, manifest, { purge: false }));
  if (dryRun) {
    if (flags.has("--purge")) {
      const theirs = planUninstall(root, manifest, { purge: true }).items.filter((item) => item.purged);
      if (theirs.length > 0)
        io.out(`--purge would also delete what you made yourself: ${theirs.map((item) => item.path).join(", ")}`);
    }
    io.out(`Dry run: nothing was removed. Run "${cli("uninstall")}" to remove it.`);
    return EXIT.ok;
  }
  if (!flags.has("--yes") && !saidYes(io.ask("Remove DOGGO Stack from this project? [y/N] "))) {
    io.out("Nothing was removed.");
    return EXIT.failed;
  }

  // A purge deletes files that hold the person's own work. It is asked for by name, every time.
  let purge = false;
  if (flags.has("--purge")) {
    const theirs = planUninstall(root, manifest, { purge: true }).items.filter((item) => item.purged);
    if (theirs.length > 0) {
      io.out(`--purge also deletes what you made yourself: ${theirs.map((item) => item.path).join(", ")}`);
      if (!saidYes(io.ask("Delete these too? They cannot be brought back by DOGGO Stack. [y/N] "))) {
        io.out("Nothing was removed.");
        return EXIT.failed;
      }
      purge = true;
    }
  }

  // Under the lock the plan is made again from what is on disk now. If that is not what was shown, nothing is removed.
  const shown = JSON.stringify(planUninstall(root, manifest, { purge }).items);
  const done = withProject(root, "uninstall", () => {
    if (armedLoop(root)) return null;
    const current = record();
    if (!current) return null;
    const fresh = planUninstall(root, current, { purge });
    if (JSON.stringify(fresh.items) !== shown) return null;
    commit(root, "uninstall", fresh.tx, null);
    return fresh;
  });
  if (!done) {
    io.err(
      `${named("uninstall")}: the project changed while the list was on screen. Nothing was removed. Run "${cli("uninstall")}" again.`,
    );
    return EXIT.failed;
  }

  io.out("DOGGO Stack was taken out of this project.");
  for (const item of rebuilt ? notOurs(rebuilt) : []) io.out(`Kept: ${item.path} (${item.note}).`);
  for (const item of done.items.filter((entry) => entry.action === "keep")) {
    const calls = item.class === "merged" && item.note.includes("was changed");
    const next = calls
      ? `It still calls ${RUNTIME_PATH}, which is gone now: remove the entry by hand.`
      : "It is yours now: delete it yourself if you do not need it.";
    io.out(`Kept: ${item.path} (${item.note}). ${next}`);
  }
  return EXIT.ok;
}
