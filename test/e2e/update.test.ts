// S-049: `npx doggo-stack@latest update` brings an install to the version of the copy that is run, and loses nothing
// that the person changed.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { type GuardContext, judge } from "../../src/core/guard.ts";
import { POLICY_DEFAULTS } from "../../src/core/policy.ts";
import { bundle, type RunResult, runCli, runNode } from "../helpers/cli.ts";
import { git, makeRepo, writeFiles } from "../helpers/fixtures.ts";
import {
  AGENTS,
  CONFIG,
  installedRepo,
  MANIFEST,
  MEMORY,
  RULE,
  RUNTIME,
  read,
  readManifestFile,
  SETTINGS,
  SKILL,
} from "../helpers/install.ts";
import { arm, loopProject, ok } from "../helpers/loop.ts";
import { makeOlder, OLDER, olderRepo, writeManifest } from "../helpers/older.ts";
import { NPX, PINNED } from "../helpers/printed.ts";
import { firstDifference, snapshot } from "../helpers/snapshot.ts";
import { atTerminal } from "../helpers/terminal.ts";

const VERSION = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version as string;
const COPIES = ".doggo-stack/local/update";
const copyOf = (path: string) => `${COPIES}/${path}`;
const AGENT = AGENTS[0] as string;
const update = (root: string, ...args: string[]): RunResult => runCli(root, ["update", ...args]);
// The line the plan has for a path, without its columns.
const lineOf = (text: string, path: string) =>
  text
    .split("\n")
    .find((line) => line.startsWith("  ") && line.split(/ +/)[2] === path)
    ?.trim()
    .replace(/ {2,}/g, " ");

function refuses(root: string, says: RegExp, ...args: string[]): RunResult {
  const before = snapshot(root);
  const result = update(root, ...args);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, says);
  assert.equal(firstDifference(before, snapshot(root)), null);
  return result;
}

// ---------------------------------------------------------------- AC-1: shown, and then asked

test("S-049 AC-1: the plan has every file, what would happen to it, and both versions, and a dry run writes nothing", (t) => {
  const root = olderRepo("node-agent", t, {
    shipped: { [RUNTIME]: `${readFileSync(bundle, "utf8")}// older\n`, [SKILL]: "older\n", [RULE]: "older\n" },
    unknown: [AGENT],
  });
  writeFiles(root, { [RULE]: "mine\n" });
  const before = snapshot(root);
  const result = ok(update(root, "--dry-run"));
  assert.equal(firstDifference(before, snapshot(root)), null);
  assert.match(result.stdout, new RegExp(`DOGGO Stack ${OLDER} is set up in .*\\. This is ${VERSION}\\.`));
  assert.match(lineOf(result.stdout, RUNTIME) ?? "", /^replace .* managed /);
  assert.match(lineOf(result.stdout, SKILL) ?? "", /^replace .* managed /);
  assert.match(lineOf(result.stdout, AGENT) ?? "", /^create .* managed /);
  assert.match(lineOf(result.stdout, RULE) ?? "", /^skip .* managed you changed this file; it is kept as yours/);
  assert.match(lineOf(result.stdout, CONFIG) ?? "", /^ok .* seeded /);
  for (const entry of readManifestFile(root).entries)
    assert.ok(lineOf(result.stdout, entry.path), `${entry.path} is not shown:\n${result.stdout}`);
  assert.match(
    result.stdout,
    /Dry run: nothing was written\. Run "npx doggo-stack@latest update" to apply this plan\./,
  );
});

test("S-049 AC-1: it asks before it writes, only a yes goes on, and --yes does not ask", async (t) => {
  const root = olderRepo("node-agent", t);
  const before = snapshot(root);
  const no = await atTerminal(root, ["update"], ["n"]);
  assert.equal(no.status, 1);
  assert.equal(no.asked.length, 1);
  assert.match(no.stdout, /Nothing was written\./);
  assert.equal(firstDifference(before, snapshot(root)), null);
  // With nobody to answer, nothing is written either.
  assert.equal(update(root).status, 1);
  assert.equal(firstDifference(before, snapshot(root)), null);

  const yes = await atTerminal(root, ["update"], ["y"]);
  assert.equal(yes.status, 0, yes.stdout + yes.stderr);
  assert.equal(readManifestFile(root).runtime, VERSION);

  const other = olderRepo("node-agent", t);
  const silent = await atTerminal(other, ["update", "--yes"], []);
  assert.equal(silent.status, 0, silent.stdout + silent.stderr);
  assert.deepEqual(silent.asked, []);
});

test("S-049 AC-1: a project that changed while the plan was on screen is left as it is", async (t) => {
  const root = olderRepo("node-agent", t);
  const result = await atTerminal(
    root,
    ["update"],
    [
      () => {
        writeFiles(root, { [SKILL]: "mine, just now\n" });
        return "y";
      },
    ],
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /the project changed while the plan was on screen\. Nothing was written\./);
  assert.equal(read(root, SKILL), "mine, just now\n");
  assert.equal(readManifestFile(root).runtime, OLDER);
});

// ---------------------------------------------------------------- AC-2: replaced

test("S-049 AC-2: unchanged managed files are replaced, the runtime too, and the project is as a new install leaves it", (t) => {
  const root = olderRepo("node-agent", t, { unknown: [AGENT] });
  makeOlder(root);
  const result = ok(update(root, "--yes"));
  assert.ok(readFileSync(join(root, RUNTIME)).equals(readFileSync(bundle)));
  if (process.platform !== "win32") assert.ok(statSync(join(root, RUNTIME)).mode & 0o100, "the runtime can be run");
  assert.equal(readManifestFile(root).runtime, VERSION);
  assert.match(result.stdout, new RegExp(`Done\\. DOGGO Stack was updated from ${OLDER} to ${VERSION}`));
  const fresh = installedRepo("node-agent", t);
  assert.equal(firstDifference(snapshot(fresh), snapshot(root)), null);
  assert.match(runCli(root, ["doctor"]).stdout, /The install is healthy\./);
  assert.ok(!existsSync(join(root, COPIES)), "with nothing kept, there is nothing to compare");
});

test("S-049 AC-2: a managed file that was deleted is put back", (t) => {
  const root = olderRepo("node-agent", t);
  rmSync(join(root, SKILL));
  ok(update(root, "--yes"));
  assert.equal(firstDifference(snapshot(installedRepo("node-agent", t)), snapshot(root)), null);
});

// ---------------------------------------------------------------- AC-3: kept, with the new copy to compare

test("S-049 AC-3: a changed managed file is kept and reported, with the new version's copy in the local folder", (t) => {
  const root = olderRepo("node-agent", t);
  const shipped = read(installedRepo("node-agent", t), SKILL);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "Set up");
  writeFiles(root, { [SKILL]: "mine\n" });
  const result = ok(update(root, "--yes"));
  assert.equal(read(root, SKILL), "mine\n");
  assert.equal(read(root, copyOf(SKILL)), shipped);
  const said = result.stdout.split("\n").find((line) => line.startsWith("Kept: "));
  assert.ok(said?.startsWith(`Kept: ${SKILL} (`) && said.includes(copyOf(SKILL)), result.stdout);
  assert.ok(readFileSync(join(root, RUNTIME)).equals(readFileSync(bundle)), "the others are replaced");
  assert.doesNotMatch(git(root, "status", "--porcelain", "-uall"), /local\/update/, "git ignores the copy");
  // Doctor still says whose it is.
  assert.match(runCli(root, ["doctor"]).stdout, new RegExp(`modified: ${SKILL.replaceAll(".", "\\.")}`));

  // Taking the copy makes the file DOGGO Stack's again.
  writeFiles(root, { [SKILL]: shipped });
  assert.match(runCli(root, ["doctor"]).stdout, /The install is healthy\./);
  // With that the install is as it should be, and an update changes nothing, the copy included.
  const taken = snapshot(root);
  assert.match(ok(update(root)).stdout, /is already in place here\. Nothing to do\./);
  assert.equal(firstDifference(taken, snapshot(root)), null);
  // The next one that has something to do clears it, and says so first, since the person may have written in it.
  makeOlder(root);
  const next = ok(update(root, "--dry-run"));
  assert.match(next.stdout, /\.doggo-stack\/local\/update\/ holds copies from an earlier update\. They go,/);
  ok(update(root, "--yes"));
  assert.ok(!existsSync(join(root, COPIES)));
});

test("S-049 AC-3: a file changed to what the new version ships is the new version's", (t) => {
  const root = olderRepo("node-agent", t);
  const fresh = installedRepo("node-agent", t);
  writeFiles(root, { [SKILL]: read(fresh, SKILL) });
  ok(update(root, "--yes"));
  assert.equal(firstDifference(snapshot(fresh), snapshot(root)), null);
});

test("S-049 AC-3: a changed runtime is kept too, and the report says that hooks run it and what puts the new one in", (t) => {
  const root = olderRepo("node-agent", t);
  const mine = `${read(root, RUNTIME)}// formatted\n`;
  writeFiles(root, { [RUNTIME]: mine });
  const own = (...args: string[]) => runNode(join(root, RUNTIME), args, root);
  assert.equal(own("--version").stdout.trim(), OLDER);
  ok(own("next"));
  // What it would mean is said before the question: the kept runtime is older than the install it would be in.
  const warning = /The runtime is one you changed, so it would be kept, and its commands would refuse to run/;
  assert.match(ok(update(root, "--dry-run")).stdout, warning);
  const result = ok(update(root, "--yes"));
  assert.ok(result.stdout.search(warning) < result.stdout.indexOf("Done."), result.stdout);
  assert.match(own("next").stderr, new RegExp(`set up by DOGGO Stack ${VERSION}, which is newer than this one`));
  assert.match(result.stdout, /its commands, such as "next", refuse to run until the new one is in/);
  assert.equal(read(root, RUNTIME), mine);
  assert.ok(readFileSync(join(root, copyOf(RUNTIME))).equals(readFileSync(bundle)));
  assert.match(
    result.stdout,
    new RegExp(
      `hooks still run it, .* until the new one is in\\. Delete it and run "${NPX}@${VERSION} update" to put the new one in\\.`,
    ),
  );
  // What it says to do puts the runtime in, and does not bring back a file of the project's that was deleted.
  const [deleted] = MEMORY as [string];
  rmSync(join(root, deleted));
  rmSync(join(root, RUNTIME));
  ok(update(root, "--yes"));
  assert.ok(readFileSync(join(root, RUNTIME)).equals(readFileSync(bundle)));
  assert.ok(!existsSync(join(root, deleted)));
  ok(own("next"));
});

test("S-049 AC-3: with only the copies to write, as in a fresh clone, it does not ask for a commit", (t) => {
  const root = olderRepo("node-agent", t);
  writeFiles(root, { [SKILL]: "mine\n" });
  assert.match(ok(update(root, "--yes")).stdout, /Commit these files/);
  rmSync(join(root, COPIES), { recursive: true });
  const result = ok(update(root, "--yes"));
  assert.ok(existsSync(join(root, copyOf(SKILL))));
  assert.match(
    result.stdout,
    /Done\. The copies to compare are in \.doggo-stack\/local\/update\/, which git ignores\./,
  );
  assert.doesNotMatch(result.stdout, /Commit these files|put right/);
});

test("S-049 AC-3: a copy the person writes in while the question is on screen is not written over", async (t) => {
  const root = olderRepo("node-agent", t);
  writeFiles(root, { [SKILL]: "mine\n" });
  ok(update(root, "--yes"));
  makeOlder(root, { shipped: { [RULE]: "older\n" } });
  const result = await atTerminal(
    root,
    ["update"],
    [
      () => {
        writeFiles(root, { [copyOf(SKILL)]: "half merged\n" });
        return "y";
      },
    ],
  );
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.equal(read(root, copyOf(SKILL)), "half merged\n");
});

test("S-049 AC-3: a managed file that became a link is left, and has its copy to compare too", (t) => {
  if (process.platform === "win32") return;
  const root = olderRepo("node-agent", t);
  const shipped = read(installedRepo("node-agent", t), SKILL);
  rmSync(join(root, SKILL));
  writeFiles(root, { "mine.md": "mine\n" });
  symlinkSync(join(root, "mine.md"), join(root, SKILL));
  const result = ok(update(root, "--yes"));
  assert.equal(read(root, "mine.md"), "mine\n");
  assert.equal(read(root, copyOf(SKILL)), shipped);
  const said = result.stdout.split("\n").find((line) => line.startsWith("Kept: "));
  assert.ok(said?.startsWith(`Kept: ${SKILL} (`) && said.includes(copyOf(SKILL)), result.stdout);
});

test("S-049 AC-3: the copies of an update go when DOGGO Stack is taken out", (t) => {
  const root = makeRepo("node-agent", t);
  const before = snapshot(root);
  ok(runCli(root, ["init", "--yes"]));
  const shipped = read(root, SKILL);
  makeOlder(root);
  writeFiles(root, { [SKILL]: "mine\n", [RULE]: "mine too\n" });
  ok(update(root, "--yes"));
  assert.ok(existsSync(join(root, copyOf(SKILL))) && existsSync(join(root, copyOf(RULE))));
  writeFiles(root, { [SKILL]: shipped });
  rmSync(join(root, RULE));
  ok(runCli(root, ["uninstall", "--yes"]));
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// ---------------------------------------------------------------- AC-4: the project's own

test("S-049 AC-4: a seeded file is never touched: edited it stays, and deleted it is not made again", (t) => {
  const root = olderRepo("node-agent", t);
  const [edited, deleted, untouched] = MEMORY as [string, string, string];
  const config = `${JSON.stringify({ schema: 1, gates: [] }, null, 2)}\n`;
  writeFiles(root, { [edited]: "My project.\n", [CONFIG]: config });
  rmSync(join(root, deleted));
  const as = read(root, untouched);
  const result = ok(update(root, "--yes"));
  assert.equal(read(root, edited), "My project.\n");
  assert.equal(read(root, CONFIG), config);
  assert.equal(read(root, untouched), as);
  assert.ok(!existsSync(join(root, deleted)));
  assert.match(lineOf(result.stdout, deleted) ?? "", /^ok .* seeded you deleted it; it is not made again/);
  // It is still on record, so the next update knows it too.
  assert.ok(readManifestFile(root).entries.some((entry) => entry.path === deleted));
  assert.match(ok(update(root, "--yes")).stdout, /Nothing to do\./);
  assert.ok(!existsSync(join(root, deleted)));
});

test("S-049 AC-4: with the config deleted no memory file is made anywhere, and one that is new to the project is made", (t) => {
  const root = olderRepo("node-agent", t);
  rmSync(join(root, CONFIG));
  for (const path of MEMORY) rmSync(join(root, path));
  writeFiles(root, { "docs/notes.md": "Mine.\n" });
  ok(update(root, "--yes"));
  assert.ok(!existsSync(join(root, CONFIG)));
  assert.deepEqual(
    readdirSync(join(root, "docs"), { recursive: true }).filter((name) => String(name).endsWith("LEARNINGS.md")),
    [],
  );

  const [first] = MEMORY as [string];
  const other = olderRepo("node-agent", t, { unknown: [first] });
  ok(update(other, "--yes"));
  assert.equal(firstDifference(snapshot(installedRepo("node-agent", t)), snapshot(other)), null);
});

test("S-049 AC-4: in a workspace the person moved, a memory file they deleted is not made again", (t) => {
  const root = olderRepo("node-agent", t);
  const [kept, , deleted] = MEMORY as [string, string, string];
  for (const path of MEMORY) {
    if (path !== deleted) writeFiles(root, { [path.replace("docs/", "notes/")]: read(root, path) });
    rmSync(join(root, path));
  }
  writeFiles(root, { [CONFIG]: JSON.stringify({ schema: 1, paths: { workspace: "notes" } }) });
  const before = read(root, kept.replace("docs/", "notes/"));
  ok(update(root, "--yes"));
  assert.ok(!existsSync(join(root, deleted.replace("docs/", "notes/"))));
  for (const path of MEMORY) assert.ok(!existsSync(join(root, path)));
  assert.equal(read(root, kept.replace("docs/", "notes/")), before);
});

// ---------------------------------------------------------------- what stays on record

test("S-049: an entry this run does not plan stays on record, so that it can still be taken out, after init too", (t) => {
  const rules = (root: string) => {
    const entry = readManifestFile(root).entries.find((item) => item.path === SETTINGS);
    return entry?.class === "merged" ? entry.parts.map((part) => part.id) : [];
  };
  const fewer = JSON.stringify({ schema: 1, policy: { never: [], approval: [] } });
  // With a policy that can be read, what an update does about a rule it dropped is S-050's.
  for (const [what, config, commands] of [
    ["a policy with fewer rules", fewer, ["init"]],
    ["a config that cannot be read", "{ not json", ["init", "update"]],
  ] as const)
    for (const command of commands) {
      const root = makeRepo("node-agent", t);
      const bare = snapshot(root);
      ok(runCli(root, ["init", "--yes"]));
      if (command === "update") makeOlder(root);
      const recorded = rules(root);
      assert.ok(recorded.length > 50);
      const seed = read(root, CONFIG);
      writeFiles(root, { [CONFIG]: config });
      ok(runCli(root, [command, "--yes"]));
      assert.deepEqual(rules(root), recorded, `${command}, with ${what}`);
      writeFiles(root, { [CONFIG]: seed });
      ok(runCli(root, ["uninstall", "--yes"]));
      assert.equal(firstDifference(bare, snapshot(root)), null, `${command}, with ${what}`);
    }
});

test("S-049 AC-1: a config that cannot be read is said before the question, with what is left out for it", (t) => {
  const root = olderRepo("node-agent", t);
  writeFiles(root, { [CONFIG]: "{ not json" });
  for (const args of [["--dry-run"], ["--yes"]]) {
    const { stdout } = ok(update(root, ...args));
    assert.match(stdout, /\.doggo-stack\/config\.json cannot be understood|config\.json .*not valid JSON/);
    assert.match(
      stdout,
      /So the permission rules and the memory files are left as they are\. Fix it, then run "npx doggo-stack@latest update" again\./,
    );
  }
  assert.doesNotMatch(ok(update(olderRepo("node-agent", t), "--dry-run")).stdout, /left as they are\. Fix it/);

  // Nor is the install as it should be at the same version, where there is nothing that can be planned.
  const before = snapshot(root);
  const again = update(root);
  assert.equal(again.status, 1, again.stdout);
  assert.doesNotMatch(again.stdout, /Nothing to do/);
  assert.match(again.stdout, /So the permission rules and the memory files are left as they are\. Fix it/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

test("S-049: an entry that is neither planned nor in the file any more goes off the record, so doctor is healthy again", (t) => {
  for (const command of ["init", "update"]) {
    const root = installedRepo("node-agent", t);
    if (command === "update") makeOlder(root);
    // The person drops publishing from the policy, and takes its rules out of the settings by hand.
    const approval = POLICY_DEFAULTS.approval.filter((id) => id !== "publish");
    writeFiles(root, { [CONFIG]: JSON.stringify({ schema: 1, policy: { approval } }) });
    const settings = JSON.parse(read(root, SETTINGS));
    const asked = settings.permissions.ask.length;
    settings.permissions.ask = settings.permissions.ask.filter((rule: string) => !rule.includes("publish"));
    assert.ok(settings.permissions.ask.length < asked);
    writeFiles(root, { [SETTINGS]: `${JSON.stringify(settings, null, 2)}\n` });
    ok(runCli(root, [command, "--yes"]));
    assert.match(runCli(root, ["doctor"]).stdout, /The install is healthy\./, command);
  }
});

// ---------------------------------------------------------------- AC-5: refused

test("S-049 AC-5: it refuses while a loop is armed, also one armed while the plan was on screen", async (t) => {
  const root = await loopProject(t);
  makeOlder(root);
  const before = read(root, RUNTIME);
  const late = await atTerminal(
    root,
    ["update"],
    [
      () => {
        ok(arm(root));
        return "y";
      },
    ],
  );
  assert.equal(late.status, 1, late.stdout + late.stderr);
  assert.equal(read(root, RUNTIME), before);
  assert.equal(readManifestFile(root).runtime, OLDER);
  for (const args of [["--yes"], ["--dry-run"]])
    refuses(
      root,
      new RegExp(
        `^doggo-stack update: a loop is armed in this project, .*\\. Nothing was changed\\. Disarm it with "${PINNED.replaceAll(".", "\\.")} loop pause", then run "${NPX}@latest update" again\\.`,
      ),
      ...args,
    );
});

test("S-049 AC-5: it refuses where DOGGO Stack is not set up, and where its manifest is missing or cannot be read", (t) => {
  const bare = makeRepo("node-agent", t);
  refuses(bare, /^doggo-stack update: DOGGO Stack is not set up in this project\. Run "npx doggo-stack init" first\./);
  const root = olderRepo("node-agent", t, { shipped: {} });
  const manifest = read(root, MANIFEST);
  rmSync(join(root, MANIFEST));
  refuses(root, /its manifest is missing\. Nothing was changed\. Run "node \S+ doctor --repair" first\./, "--yes");
  writeFiles(root, { [MANIFEST]: manifest.slice(0, 40) });
  refuses(root, /cannot be understood .* Nothing was changed\./, "--yes");
});

test("S-049 AC-5: it refuses when the project's version is newer than its own", (t) => {
  const root = installedRepo("node-agent", t);
  writeManifest(root, { ...readManifestFile(root), runtime: "9.9.9" });
  refuses(root, /set up by DOGGO Stack 9\.9\.9, which is newer than this one/, "--yes");
  writeManifest(root, { ...readManifestFile(root), schema: 99 });
  refuses(root, /newer DOGGO Stack \(version 9\.9\.9/, "--yes");
});

test("S-049 AC-5: it refuses when a file of the project's is in the way of a new one, and names it", (t) => {
  const root = olderRepo("node-agent", t, { unknown: [AGENT] });
  writeFiles(root, { [AGENT]: "mine\n" });
  const result = refuses(root, new RegExp(`${AGENT.replaceAll(".", "\\.")} is in the way`), "--yes");
  assert.match(lineOf(result.stdout, AGENT) ?? "", /^STOP /);
  if (process.platform === "win32") return;
  rmSync(join(root, AGENT));
  symlinkSync("nowhere.md", join(root, AGENT));
  refuses(root, /is in the way/, "--yes");
});

test("S-049 AC-5: a file in the way is named at the same version too, where nothing else is to be done", (t) => {
  const root = installedRepo("node-agent", t);
  // A lost manifest is rebuilt without the file the person had changed, so that file is theirs from then on.
  writeFiles(root, { [SKILL]: "mine\n" });
  rmSync(join(root, MANIFEST));
  runCli(root, ["doctor", "--repair"]);
  assert.ok(!readManifestFile(root).entries.some((entry) => entry.path === SKILL));
  refuses(root, /SKILL\.md is in the way/, "--yes");
});

// ---------------------------------------------------------------- AC-6: nothing to do

test("S-049 AC-6: an install at its version and as it should be is left alone, and it says so", async (t) => {
  const root = installedRepo("node-agent", t);
  const before = snapshot(root);
  for (const args of [[], ["--yes"], ["--dry-run"]]) {
    const result = ok(update(root, ...args));
    assert.match(result.stdout, new RegExp(`DOGGO Stack ${VERSION} is already in place here\\. Nothing to do\\.`));
  }
  const asked = await atTerminal(root, ["update"], []);
  assert.deepEqual(asked.asked, []);
  assert.equal(firstDifference(before, snapshot(root)), null);

  // A file of the person's does not make it out of date, and neither does a second update.
  makeOlder(root);
  writeFiles(root, { [SKILL]: "mine\n" });
  ok(update(root, "--yes"));
  const updated = snapshot(root);
  assert.match(ok(update(root, "--yes")).stdout, /is already in place here\. Nothing to do\./);
  assert.equal(firstDifference(updated, snapshot(root)), null);
});

test("S-049 AC-6: the pinned runtime holds only its own version, so it changes nothing and says what to run", (t) => {
  const root = installedRepo("node-agent", t);
  rmSync(join(root, SKILL));
  const before = snapshot(root);
  const result = ok(runNode(join(root, RUNTIME), ["update", "--yes"], root));
  assert.match(
    result.stdout,
    new RegExp(`This is the project's own copy of DOGGO Stack, ${VERSION}, and it holds no other`),
  );
  assert.match(result.stdout, /"npx doggo-stack@latest update" in a terminal/);
  assert.equal(firstDifference(before, snapshot(root)), null);
});

// ---------------------------------------------------------------- the agent

test("S-049: an update changes the agent's settings, so the guard leaves it to a person, and lets a dry run through", (t) => {
  const context = (mode: GuardContext["mode"]): GuardContext => ({
    root: makeRepo("node-agent", t),
    policy: POLICY_DEFAULTS,
    mode,
    story: null,
    workspace: "docs",
    settings: claudeCode.settings,
  });
  const decide = (command: string, mode: GuardContext["mode"]) =>
    judge({ kind: "shell", command, cwd: null }, context(mode))?.decision ?? null;
  for (const command of ["npx doggo-stack@latest update", "npx doggo-stack update --yes"]) {
    assert.equal(decide(command, "hitl"), "ask", command);
    assert.equal(decide(command, "unattended"), "deny", command);
    assert.equal(decide(`${command} --dry-run`, "unattended"), null, command);
  }
});
