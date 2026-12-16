// The guard (S-029, TD-13, TD-15): what the hook before a tool call decides, in terms no agent owns. It denies the
// agent DOGGO Stack's own records, and asks a person before anything on the policy's approval list. It reads the
// command instead of matching its start, which is what the agent's own permission rules do.
//
// It is feedback, not enforcement (TD-02): the CLI checks every record itself. So the guard leans towards saying
// nothing. A call it cannot read, a file it cannot work out and an error of its own all give no objection.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { CORE_SCHEMA, load } from "js-yaml";
import { cli } from "./command.ts";
import { secretsAmong } from "./commit.ts";
import { DEFAULT_SECRET_PATHS, type RunMode } from "./config.ts";
import { uncommitted } from "./detect.ts";
import { matchesGlob } from "./glob.ts";
import { type Policy, RECORDS, RULES, type RuleId } from "./policy.ts";
import { flagsOf, gitCommand, programName, type SimpleCommand, simpleCommands, unwrap } from "./shell.ts";
import { parseStory, type Story, specHash } from "./story.ts";

// A tool call, as an adapter reads it from its agent. Paths are absolute, or relative to the project.
export type ToolCall =
  | { kind: "shell"; command: string; cwd: string | null }
  // Replacements in a file, in order. A replacement whose text is not found fails the whole call in the agent.
  | { kind: "edit"; path: string; edits: { old: string; new: string; all: boolean }[] }
  | { kind: "write"; path: string; content: string }
  // A change to a file whose result is not known here, such as a notebook cell's.
  | { kind: "change"; path: string };

export interface Verdict {
  decision: "deny" | "ask";
  reason: string;
}

export interface GuardContext {
  root: string;
  policy: Policy;
  // The armed loop's run mode: hitl when no loop is armed, and unknown when its record cannot be read.
  mode: RunMode | "unknown";
  // True when an older DOGGO Stack wrote the armed loop's record, which is out of date and not damaged (S-051).
  olderLoop?: boolean;
  // The story the armed loop is on, for the command a refusal names.
  story: string | null;
  workspace: string;
  // The agent's own settings files, project relative.
  settings: string[];
  // The variable the agent marks each of its shells with. Left out, no command line is judged by it.
  shellMark?: string;
  // The current branch and the default branches of a remote. Git is asked only when a push needs it.
  branches?: (remote: string) => { current: string | null; defaults: string[] };
  // What an unattended run is held to (S-038). Each is left out where it is not known, as in a test of other rules.
  run?: RunContext;
  // The patterns of files that look like secrets, which an unattended run never commits (S-041). The defaults when
  // left out.
  secrets?: readonly string[];
}

export interface RunContext {
  // The session's permission mode, as the agent gives it, and the modes in which DOGGO Stack's refusals were seen
  // to hold. Null when the agent does not say.
  permissionMode: string | null;
  refusingModes: string[];
  // The mode an arming that names none takes, from the config.
  loopMode: RunMode;
  // The action `next` gives now, or null when it cannot be worked out. Asked only for the agent's `loop pause` in an
  // unattended run.
  next: () => string | null;
  // When this session armed an unattended run already, the time it was armed. Asked only for an arming and a push.
  armedFromSession: () => string | null;
}

type Hit = { kind: "deny"; reason: string } | { kind: "rule"; id: RuleId; subject?: string };

const NEVER_SAID = "is never the agent's to do in this project, by the policy in .doggo-stack/config.json";
const PERSON_COMMANDS = [
  ["story", "approve"],
  ["story", "signoff"],
  ["story", "unblock"],
  ["story", "set-aside"],
  ["gate", "approve"],
  ["gate", "baseline"],
];

// What the guard says about one tool call: a denial, a question for the person, or null for no objection.
export function judge(call: ToolCall, context: GuardContext): Verdict | null {
  const hits = call.kind === "shell" ? shellHits(call, context) : fileHits(call, context);
  const verdicts = hits.map((hit) => verdictOf(hit, context)).filter((verdict) => verdict !== null);
  return verdicts.find((verdict) => verdict.decision === "deny") ?? verdicts[0] ?? null;
}

function verdictOf(hit: Hit, context: GuardContext): Verdict | null {
  if (hit.kind === "deny") return { decision: "deny", reason: hit.reason };
  const subject = hit.subject ?? RULES[hit.id].what;
  if (context.policy.never.includes(hit.id)) return { decision: "deny", reason: `${subject} ${NEVER_SAID}.` };
  if (!context.policy.approval.includes(hit.id)) return null;
  if (context.mode === "hitl") return { decision: "ask", reason: `${subject} needs a person's approval first.` };
  if (context.mode === "unknown" && context.olderLoop)
    return {
      decision: "deny",
      reason:
        `${subject} needs a person's approval, and the armed loop's record is out of date: an older DOGGO Stack wrote ` +
        `it. Disarm the loop with \`${cli("loop pause")}\` first.`,
    };
  const who =
    context.mode === "unattended"
      ? "this run is unattended, so nobody can approve it"
      : "the armed loop's record cannot be read, so it is not known that a person is there";
  const block = cli(`story block ${context.story ?? "<id>"} --reason "<why>" --do "<what a person should do>"`);
  return {
    decision: "deny",
    reason: `${subject} needs a person's approval, and ${who}. Block the story with \`${block}\`.`,
  };
}

// ---------------------------------------------------------------- files

// A path inside the project, relative, with forward slashes. Null for a path outside it.
function projectPath(root: string, path: string, cwd: string | null = null): string | null {
  const absolute = isAbsolute(path) ? resolve(path) : resolve(cwd ?? root, path);
  const rel = relative(resolve(root), absolute);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

// Paths are compared without case: on the file systems most people use, `.Doggo-Stack` is `.doggo-stack`.
const same = (path: string, pattern: string) => matchesGlob(path.toLowerCase(), pattern.toLowerCase());
// True when a change to `path` reaches `pattern`. A removal also reaches everything in the folder it removes.
const reaches = (path: string, pattern: string, removes: boolean) => {
  if (same(path, pattern)) return true;
  const base = pattern.replace(/\/\*\*$/, "").toLowerCase();
  return removes && (path === "" || base.startsWith(`${path.toLowerCase().replace(/\/$/, "")}/`));
};

function recordHit(path: string, removes: boolean): Hit | null {
  const record = RECORDS.find((entry) => reaches(path, entry.path, removes));
  if (!record) return null;
  return {
    kind: "deny",
    reason: `${path || "This folder"} holds DOGGO Stack's own records, which the agent does not change. ${record.instead}`,
  };
}

// The rules a change to a path falls under, whatever the change is.
function pathHits(path: string, context: GuardContext, removes = false): Hit[] {
  const record = recordHit(path, removes);
  if (record) return [record];
  // In an unattended run git's hooks and config are not the agent's to change: either could let the story's commit
  // skip the project's own checks with nothing on the command line to say so (S-065).
  if (context.mode === "unattended" && [".git/hooks/**", ".git/config"].some((at) => reaches(path, at, removes)))
    return [
      {
        kind: "deny",
        reason:
          "In an unattended run the agent does not change git's hooks or its config, since either could let the " +
          "story's commit skip the project's own commit checks. Leave them as they are, and report what needs them.",
      },
    ];
  const hits: Hit[] = [];
  for (const id of Object.keys(RULES) as RuleId[]) {
    const rule = RULES[id];
    if (rule.paths.some((pattern) => reaches(path, pattern, removes))) hits.push({ kind: "rule", id });
    if (rule.settings && context.settings.some((settings) => reaches(path, settings, removes)))
      hits.push({ kind: "rule", id });
  }
  const name = path.split("/").at(-1) ?? "";
  if (LOCK_FILES.has(name) || LIST_FILES.test(name))
    hits.push({ kind: "rule", id: "dependencies", subject: `A change to ${name}, which lists dependencies,` });
  return hits;
}

const LOCK_FILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "go.sum",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "Gemfile.lock",
  "composer.lock",
  "pubspec.lock",
]);
// Files that are lists of dependencies and little else.
const LIST_FILES = /^(requirements.*\.txt|Pipfile|Gemfile|go\.mod|pubspec_overrides\.yaml)$/;
// Manifests that hold other things too: only a change to these fields is a change of dependencies.
const MANIFEST_FIELDS: Record<string, string[]> = {
  "package.json": [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
    "bundleDependencies",
    "bundledDependencies",
    "overrides",
    "resolutions",
  ],
  "composer.json": ["require", "require-dev"],
  "pubspec.yaml": ["dependencies", "dev_dependencies", "dependency_overrides"],
};
// docs/UNATTENDED.md names the same ones, and says what is not judged: the others, and what a command writes to any.
export const MANIFESTS = Object.keys(MANIFEST_FIELDS);

function readText(root: string, path: string): string | null {
  try {
    return readFileSync(resolve(root, path), "utf8");
  } catch {
    return null;
  }
}

// The file as the call would leave it. Null when that cannot be known, as when a replacement's text is not there.
function after(call: ToolCall, before: string | null): string | null {
  if (call.kind === "write") return call.content;
  if (call.kind !== "edit" || before === null) return null;
  let text = before;
  for (const edit of call.edits) {
    if (edit.old === "" || !text.includes(edit.old)) return null;
    text = edit.all ? text.replaceAll(edit.old, edit.new) : text.replace(edit.old, () => edit.new);
  }
  return text;
}

function fileHits(call: Exclude<ToolCall, { kind: "shell" }>, context: GuardContext): Hit[] {
  const path = projectPath(context.root, call.path);
  if (path === null) return [];
  const hits = pathHits(path, context);
  if (hits.some((hit) => hit.kind === "deny")) return hits;
  const name = path.split("/").at(-1) ?? "";
  const fields = MANIFEST_FIELDS[name];
  const isStory = path.toLowerCase().startsWith(`${context.workspace.toLowerCase()}/stories/`) && name.endsWith(".md");
  if (!fields && !isStory) return hits;
  const before = readText(context.root, path);
  const changed = after(call, before);
  if (changed === null) return hits;
  if (fields && dependenciesChanged(before, changed, fields, name.endsWith(".yaml")))
    hits.push({ kind: "rule", id: "dependencies", subject: `A change to the dependencies in ${name}` });
  if (isStory) hits.push(...storyHits(path, before, changed));
  return hits;
}

function dependenciesChanged(before: string | null, changed: string, fields: string[], yaml: boolean): boolean {
  // A new file starts from no dependencies at all.
  const pick = (text: string | null): string | null => {
    try {
      const data = (yaml ? load(text ?? "{}", { schema: CORE_SCHEMA }) : JSON.parse(text ?? "{}")) as Record<
        string,
        unknown
      >;
      return JSON.stringify(fields.map((field) => data?.[field] ?? null));
    } catch {
      return null;
    }
  };
  const was = pick(before);
  const now = pick(changed);
  // A file that does not parse, before or after, is the package manager's to complain about.
  return was !== null && now !== null && was !== now;
}

// A story file's status, approval and record block are the CLI's, and its criteria are locked once it is approved.
function storyHits(path: string, before: string | null, changed: string): Hit[] {
  const read = (text: string): Story | null => {
    try {
      return parseStory(text, path);
    } catch {
      return null;
    }
  };
  const now = read(changed);
  const was = before === null ? null : read(before);
  // A story that no longer reads is refused by every command that needs it, with the reason (TD-02). But an edit does
  // not make one that reads unreadable, since nothing compares the edit after it, which could then write any status
  // or take the approval out (S-065).
  if (!now) {
    if (!was) return [];
    let why = "";
    try {
      parseStory(changed, path);
    } catch (error) {
      why = ` ${error instanceof Error ? error.message : String(error)}`;
    }
    return [
      {
        kind: "deny",
        reason: `This edit leaves ${path} unreadable as a story, so it is not made.${why} Make the edit so that the story still reads.`,
      },
    ];
  }
  const id = now.id;
  const theirs =
    `A story's status, approval and record are written by the CLI: a person approves it with ` +
    `\`${cli(`story approve ${id}`)}\` in their own terminal, and \`${cli(`story done ${id}`)}\` writes Done. ` +
    "Leave those lines as they are.";
  if (!was) {
    if (before !== null) return [];
    const fresh = now.status === "Draft" && now.approval === null && (now.record ?? "").trim() === "";
    return fresh
      ? []
      : [{ kind: "deny", reason: `A new story starts in Draft, with no approval or record. ${theirs}` }];
  }
  if (was.status !== now.status || JSON.stringify(was.approval) !== JSON.stringify(now.approval))
    return [{ kind: "deny", reason: theirs }];
  if ((was.record ?? "") !== (now.record ?? "")) return [{ kind: "deny", reason: theirs }];
  if (was.approval && specHash(was) !== specHash(now))
    return [
      {
        kind: "deny",
        reason:
          `${id}'s type and criteria are locked by its approval of ${was.approval.date}. Changing them is the ` +
          `person's call: ask them. They edit the story, then approve it again with \`${cli(`story approve ${id}`)}\` ` +
          "in their own terminal.",
      },
    ];
  return [];
}

// ---------------------------------------------------------------- commands

// Programs that remove the files and folders named in their arguments, and programs that change the files named.
const REMOVES = new Set(["rm", "rmdir", "unlink", "shred"]);
const CHANGES = new Set(["touch", "truncate", "chmod", "chown", "chgrp", "tee"]);
// Programs whose last argument is where they write.
const WRITES_LAST = new Set(["cp", "install", "rsync", "ln"]);

// A path a command writes or removes. `whole` marks one whose folder is taken back with all that is in it, as by
// `git restore .`, which a story in it does not escape.
type Written = { path: string; removes: boolean; whole?: boolean };

// The files a simple command writes or removes, as far as can be seen.
function writtenPaths(name: string, args: string[], command: SimpleCommand): Written[] {
  const paths: Written[] = command.writes.map((path) => ({ path, removes: false }));
  const { short, long, plain } = flagsOf(args);
  const add = (list: string[], removes: boolean) => paths.push(...list.map((path) => ({ path, removes })));
  if (REMOVES.has(name)) add(plain, true);
  else if (CHANGES.has(name)) add(plain, false);
  // A move takes its sources away, folders and all, and writes its destination.
  else if (name === "mv" && plain.length > 1) {
    add(plain.slice(0, -1), true);
    add(plain.slice(-1), false);
  } else if (WRITES_LAST.has(name) && plain.length > 1) add(plain.slice(-1), false);
  else if (name === "git") paths.push(...gitWrites(args));
  else if (name === "dd")
    add(
      args.filter((arg) => arg.startsWith("of=")).map((arg) => arg.slice(3)),
      false,
    );
  else if ((name === "sed" || name === "perl") && (short.has("i") || long.has("--in-place"))) add(plain, false);
  return paths;
}

// The files a git command removes or writes over from what git holds: `git rm`, `git mv`, and `git checkout` or
// `git restore` of named files (S-065). Other files a git command changes, as a merge does, are the commit's.
function gitWrites(args: string[]): Written[] {
  const git = gitCommand(args);
  if (!git) return [];
  const { short, long, plain } = flagsOf(git.args);
  const ended = git.args.indexOf("--");
  const named = (list: string[], removes: boolean, whole = false) => list.map((path) => ({ path, removes, whole }));
  if (git.sub === "rm") return named(plain, true);
  if (git.sub === "mv" && plain.length > 1)
    return [...named(plain.slice(0, -1), true), ...named(plain.slice(-1), false)];
  // `git restore --staged` alone takes a file out of the index and leaves the file as it is.
  const staged = short.has("S") || long.has("--staged");
  if (git.sub === "restore" && !(staged && !short.has("W") && !long.has("--worktree")))
    return named(plain, false, true);
  // `git checkout <branch>` names no file a story could be, so each plain word is taken for a file: after `--`, a
  // commit, or none.
  if (git.sub === "checkout") return named(ended >= 0 ? git.args.slice(ended + 1) : plain, false, true);
  return [];
}

function shellHits(call: Extract<ToolCall, { kind: "shell" }>, context: GuardContext): Hit[] {
  const hits: Hit[] = [];
  let cwd = call.cwd;
  for (const command of simpleCommands(call.command)) {
    // A `cd` moves where the commands after it read their paths from.
    const { name, args } = unwrap(command.words);
    const [target] = args;
    if (name === "cd" && target !== undefined && target !== "-" && !target.startsWith("~"))
      cwd = resolve(cwd ?? context.root, target);
    hits.push(...simpleHits(command, cwd, context));
  }
  if (context.shellMark && clearsMark(call.command, context.shellMark))
    hits.push({ kind: "deny", reason: markKept(context.shellMark) });
  // A person's command handed as text to a program that runs it elsewhere, such as tmux, screen, osascript, at or ssh,
  // would run outside the agent's processes and without its mark, so the line is refused (S-065). Quotes that split a
  // word are joined first, as the shell that runs it would. A command built at run time, from a variable or a script
  // the agent wrote, is beyond a reading of the text (TD-09). In an unattended run those programs are refused outright.
  const unquoted = call.command.replace(/['"\\]/g, "");
  if ((PERSON_NAMED.test(call.command) || PERSON_NAMED.test(unquoted)) && !textOnly(call.command))
    hits.push({
      kind: "deny",
      reason:
        "Approving, signing off, setting a finding aside, unblocking, and approving the gates or taking their " +
        "baseline are a person's, in their own terminal, and a command line does not hand one to another program to " +
        "run, as tmux, screen, osascript, at or ssh would. Give them the command, and wait for them.",
    });
  if (context.mode === "unattended") {
    const why = commitLineProblem(call.command);
    if (why)
      hits.push({
        kind: "deny",
        reason:
          "In an unattended run the agent commits only a story's work, with the command " +
          `\`${cli("next")}\` gives once the story is Done, on the branch the run is on. ${why}`,
      });
  }
  return hits;
}

// Programs that only read, print or record text: not sed, whose e command runs one. A command line of these alone,
// or of DOGGO Stack's own command, whose arguments its own rules judge, may name the mark or a person's command
// without running it, as a search, an echo, a commit message or a story's block reason does.
const TEXT_ONLY = new Set([
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "ag",
  "cat",
  "head",
  "tail",
  "less",
  "more",
  "wc",
  "ls",
  "sort",
  "uniq",
  "cut",
  "tr",
  "diff",
  "jq",
  "tee",
  "echo",
  "printf",
  "cd",
  "git",
  "gh",
]);
const textOnly = (line: string) =>
  simpleCommands(line).every((command) => {
    // A variable set in front of a program can make it run another, as GIT_EXTERNAL_DIFF does git.
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(command.words[0] ?? "")) return false;
    const { name, args } = unwrap(command.words);
    if (name === "git") return gitText(args);
    if (name === "gh") return ghText(args);
    return TEXT_ONLY.has(name) || runsRuntime(name, args);
  });
// The git commands that record or show text and run nothing they are given: not with `-c`, which can name an editor
// or a program to run, nor an alias, nor `difftool`, `submodule foreach` or `rebase --exec`, which run one, nor
// `fetch`, `push` or `grep`, whose options `--upload-pack`, `--receive-pack` and `-O` name a program.
const GIT_TEXT = new Set([
  "commit",
  "tag",
  "notes",
  "log",
  "show",
  "status",
  "add",
  "rm",
  "mv",
  "branch",
  "switch",
  "checkout",
  "restore",
  "stash",
  "blame",
]);
function gitText(args: string[]): boolean {
  const git = gitCommand(args);
  if (git === null || !GIT_TEXT.has(git.sub)) return false;
  return !args.some((arg) => arg === "-c" || arg.startsWith("--config-env") || /^alias\./i.test(arg));
}
// The gh commands that record text on a pull request or an issue. Not an alias or an extension, which run a shell
// command, nor one that opens a browser, which runs the program gh's config names.
function ghText(args: string[]): boolean {
  const [group = "", action = ""] = ghWords(args);
  if (!["pr", "issue"].includes(group) || !["create", "comment", "edit", "view", "list"].includes(action)) return false;
  return !args.some((arg) => arg === "--web" || arg === "-w");
}

// DOGGO Stack's own command as the program a simple command runs: the runtime by its path, as node runs it with no
// options of its own, which could load other code, or by its name, as npx does. Not its path as any word of another
// program's.
function runsRuntime(name: string, args: string[]): boolean {
  if (/^doggo-stack(@\S*)?$/.test(name)) return true;
  return (name === "node" || name === "bun") && /(^|[/\\])doggo-stack\.mjs$/.test(args[0] ?? "");
}
// A person's command, by the runtime's name, its path or its package, as it would be handed to another program.
const PERSON_NAMED =
  /doggo-stack(?:@\S*)?(?:\.mjs)?['"]?\s+(?:-\S+\s+)*(?:story\s+(?:-\S+\s+)*(?:approve|signoff|unblock|set-aside)|gate\s+(?:-\S+\s+)*(?:approve|baseline))(?![\w-])/;

// The switches of the hook managers that turn the project's commit hooks off: husky, lefthook, simple-git-hooks,
// overcommit, and pre-commit's list of hooks to skip.
const HOOKS_OFF =
  /\b(?:HUSKY=0|HUSKY_SKIP_HOOKS=\S+|LEFTHOOK=(?:0|false)|SKIP_SIMPLE_GIT_HOOKS=\S+|OVERCOMMIT_DISABLE=\S+|SKIP=\S+)/;

// What, on a command line of an unattended run, would let its commit skip the project's git hooks or land on another
// branch than the one the guard sees (S-065). A hooks folder set for later commits counts too, since it stays in the
// repository's config. Null when nothing does.
function commitLineProblem(line: string): string | null {
  const commands = simpleCommands(line);
  const git = commands.flatMap(({ words }) => {
    const { name, args } = unwrap(words);
    return name === "git" ? [gitCommand(args)] : [];
  });
  const commits = git.some((each) => each?.sub === "commit");
  if (commands.some(({ words }) => setsHooksPath(words)))
    return "`core.hooksPath` skips the project's own commit checks, as `--no-verify` does, so it is not set.";
  const skip = HOOKS_OFF.exec(line)?.[0];
  if (commits && skip)
    return `\`${skip}\` skips the project's own commit checks, as \`--no-verify\` does, so it is not run.`;
  const switches = (each: { sub: string; args: string[] } | null) =>
    each?.sub === "switch" || (each?.sub === "checkout" && !each.args.includes("--"));
  if (commits && git.some(switches))
    return "A change of branch on the same line would put the commit on another branch, so it is not run.";
  return null;
}

// True when one simple command sets `core.hooksPath`: with a value after `git -c` or in the environment, by
// `git config` with a value, or in another program's code. A search for it, and a `git config` that only reads it or
// takes it away, do not.
function setsHooksPath(words: string[]): boolean {
  if (!words.some((word) => /core\.hookspath/i.test(word))) return false;
  if (words.some((word) => /core\.hookspath['"]?\s*=/i.test(word))) return true;
  const { name, args } = unwrap(words);
  if (name !== "git") return !(TEXT_ONLY.has(name) || name === "sed");
  const git = gitCommand(args);
  if (git === null) return true;
  if (["grep", "log", "show", "diff", "help"].includes(git.sub)) return false;
  if (git.sub !== "config") return true;
  const key = git.args.findIndex((word) => /^core\.hookspath$/i.test(word));
  return key >= 0 && git.args.slice(key + 1).some((word) => !word.startsWith("-"));
}

// The agent marks each shell it starts with a variable, and a person's command refuses to run where it is set, even at
// a terminal (S-065). A command line that clears it, by name or by emptying the environment, is refused, with a person
// there too, since the mark is what keeps those commands theirs. One that only names it, such as a search or a commit
// message, is not. A script that the agent wrote is beyond the guard, as TD-09 says: it stops carelessness, not forgery.
const markKept = (mark: string) =>
  `${mark} marks a shell that the agent started, where a person's command refuses to run, and a command does not ` +
  "clear it or the environment it is in. Approving, signing off, setting a finding aside, unblocking, and approving " +
  "the gates or taking their baseline are a person's, in their own terminal. Give them the command, and wait for them.";
function clearsMark(line: string, mark: string): boolean {
  const name = mark.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Unset or deleted by name, in a shell or in another language's code, or given a value of its own.
  const byName =
    new RegExp(`(?:^|[^\\w-])(?:unset|unsetenv|delete|del|pop|-u|--unset)(?![\\w-])[^\\n;|&]*\\b${name}\\b`).test(
      line,
    ) || new RegExp(`\\b${name}\\b['"\\]\\s]*=(?!=)`).test(line);
  if (byName && !textOnly(line)) return true;
  // Or the whole environment emptied, `env -i`, `env -` or `exec -c`, or by code such as perl's `%ENV = ()`, by a
  // command that is not an echo of the words. `exec` counts as the program a command runs, not as a word of another's,
  // as in `kubectl exec -c`.
  if (/%ENV\s*=\s*\(|\benviron\.clear\(\)|\bprocess\.env\s*=\s*\{/.test(line) && !textOnly(line)) return true;
  return simpleCommands(line).some(({ words }) => {
    if (TEXT_ONLY.has(unwrap(words).name)) return false;
    const first = words.findIndex((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word));
    return words.some((word, at) => {
      const options = leadingOptions(words.slice(at + 1), programName(word) === "env" ? ENV_VALUES : []);
      if (programName(word) === "env")
        return options.some((option) => option === "-" || /^--ignore-e/.test(option) || /^-[a-z]*i/.test(option));
      if (word === "exec" && at === first) return options.some((option) => /^-[a-z]*c/.test(option));
      return false;
    });
  });
}
// The options of env that take the next word as their value, as `env -u NAME -i` does.
const ENV_VALUES = ["-u", "-C", "-S", "-P", "--unset", "--chdir", "--split-string"];
// The words that start with a dash, up to the first that does not, past the value of each option that takes one.
function leadingOptions(words: string[], takesValue: readonly string[] = []): string[] {
  const options: string[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at] as string;
    if (!word.startsWith("-")) break;
    options.push(word);
    if (takesValue.includes(word)) at += 1;
  }
  return options;
}

function simpleHits(command: SimpleCommand, cwd: string | null, context: GuardContext): Hit[] {
  const hits: Hit[] = [];
  const { name, args } = unwrap(command.words);
  for (const written of writtenPaths(name, args, command)) {
    const path = projectPath(context.root, written.path, cwd);
    if (path === null) continue;
    hits.push(...pathHits(path, context, written.removes));
    // What a command writes into a story cannot be seen, so its status, approval and record could change unseen.
    if (reaches(path, `${context.workspace}/stories/S-*.md`, written.removes || written.whole === true))
      hits.push({
        kind: "deny",
        reason:
          "A command does not write or remove a story file, since what it changes there cannot be seen: a story's " +
          `status, approval and record are the CLI's. Edit the story with the agent's own edit tool, draft one with \`${cli('story new "<title>"')}\`, ` +
          "and leave taking one out to a person.",
      });
  }
  hits.push(...commandHits(name, args, context));
  if (context.mode === "unattended" && handsOff(name, args))
    hits.push({
      kind: "deny",
      reason:
        "In an unattended run the agent does not hand a command to a program that runs it outside its own processes, " +
        "such as tmux, screen, osascript, at or ssh: nothing there is held to the run's limits, and a person's " +
        "command would run there as if a person ran it. Do the work in the agent's own shell, or block the story " +
        `with \`${cli(`story block ${context.story ?? "<id>"} --reason "<why>" --do "<what a person should do>"`)}\`.`,
    });
  // `find -exec <command> ;` runs a command of its own on what it finds.
  if (name === "find")
    for (let at = 0; at < args.length; at += 1) {
      if (!["-exec", "-execdir", "-ok", "-okdir"].includes(args[at] as string)) continue;
      const end = args.findIndex((arg, index) => index > at && (arg === ";" || arg === "+"));
      const words = args.slice(at + 1, end < 0 ? args.length : end);
      hits.push(...simpleHits({ words, writes: [] }, cwd, context));
      at = end < 0 ? args.length : end;
    }
  return hits;
}

function commandHits(name: string, args: string[], context: GuardContext): Hit[] {
  // DOGGO Stack's own rules come on top of the others, which its name in another program's arguments turns none of off.
  return [
    ...runtimeArgs([name, ...args]).flatMap((own) => runtimeHits(own, context)),
    ...programHits(name, args, context),
  ];
}

function programHits(name: string, args: string[], context: GuardContext): Hit[] {
  const rule = (id: RuleId, subject?: string): Hit[] => [{ kind: "rule", id, ...(subject ? { subject } : {}) }];
  const { short, long, plain } = flagsOf(args);
  const sub = plain[0] ?? "";
  switch (name) {
    case "git":
      return gitHits(args, context);
    case "gh": {
      // The repository option, anywhere before the subcommand's own words, is not one of them (S-065).
      const words = ghWords(args);
      if (words[0] === "pr" && words[1] === "merge") return rule("merge-pull-request");
      if (words[0] === "api" && args.some((arg) => /\/pulls\/[^/\s]+\/merge\b|mergePullRequest/.test(arg)))
        return rule("merge-pull-request");
      if (words[0] === "release" && words[1] === "create") return rule("publish", "Publishing a release");
      // A workflow that is started by hand is often one that publishes or deploys, as DOGGO Stack's own does (S-064).
      if (
        (words[0] === "workflow" && words[1] === "run") ||
        (words[0] === "api" && args.some((arg) => /\/dispatches\b/.test(arg)))
      )
        return rule("publish", "Starting a workflow by hand");
      return [];
    }
    case "rm":
      return short.has("r") || short.has("R") || long.has("--recursive") ? rule("recursive-delete") : [];
    case "rimraf":
      return rule("recursive-delete");
    case "find":
      return args.includes("-delete") ? rule("recursive-delete", "Deleting what find matches") : [];
    default:
      return [
        ...toolHits(name, sub, plain, long),
        ...dependencyHits(name, { sub, plain, short, long }),
        ...sqlHits(name, args),
      ];
  }
}

// The arguments of DOGGO Stack's own command: what follows `doggo-stack`, with or without a version as npx takes one,
// or the runtime's path, wherever it stands in the command, so a program run in front of it, such as `script`, hides
// nothing. It can stand there more than once, as in `npx -p doggo-stack@1.2.3 doggo-stack next`, so each is read.
function runtimeArgs(words: string[]): string[][] {
  return words.flatMap((word, at) =>
    /^doggo-stack(@\S*)?$/.test(programName(word)) || /(^|[/\\])doggo-stack\.mjs$/.test(word)
      ? [words.slice(at + 1)]
      : [],
  );
}

function runtimeHits(args: string[], context: GuardContext): Hit[] {
  const plain = args.filter((arg) => !arg.startsWith("-"));
  const run = runHits(plain, args, context);
  if (run.length > 0) return run;
  const person = PERSON_COMMANDS.find(([group, sub]) => plain[0] === group && plain[1] === sub);
  if (person) {
    // The command whole, so that it can be given to them as it is: a story's takes the story's id.
    const id = person[0] === "story" ? [/^S-\d+$/.test(plain[2] ?? "") ? plain[2] : "<id>"] : [];
    return [
      {
        kind: "deny",
        reason:
          `\`${cli([...person, ...id].join(" "))}\` is a person's to run, in their own terminal. ` +
          "Give them the command, and wait for them.",
      },
    ];
  }
  if (["init", "update", "uninstall"].includes(plain[0] ?? "") && !args.includes("--dry-run"))
    return [
      {
        kind: "rule",
        id: "agent-settings",
        subject: `\`${cli(plain[0] as string)}\` changes the agent's settings, so it`,
      },
    ];
  return [];
}

// Programs that run a command outside the agent's processes, in a terminal server, another terminal, a later job or
// another machine (S-065). tmux counts whole, since it takes any part of a subcommand's name that is enough, and runs
// commands through hooks and key bindings too; open counts when it opens a program, or a script that a terminal runs.
const HANDS_OFF = new Set([
  "tmux",
  "screen",
  "zellij",
  "byobu",
  "dtach",
  "abduco",
  "wezterm",
  "kitty",
  "osascript",
  "at",
  "batch",
  "ssh",
  "crontab",
  "launchctl",
  "systemd-run",
]);
function handsOff(name: string, args: string[]): boolean {
  if (HANDS_OFF.has(name)) return true;
  if (name === "open") return args.some((arg) => arg === "-a" || arg === "-b" || /\.(command|tool|sh)$/.test(arg));
  return false;
}

// ---------------------------------------------------------------- an unattended run

// Whether a call runs DOGGO Stack's arming of a loop, `story start <id> --loop`, so that the guard can note the session
// that armed it.
export function armsLoop(call: ToolCall): boolean {
  if (call.kind !== "shell") return false;
  return simpleCommands(call.command).some((command) => {
    const { name, args } = unwrap(command.words);
    return runtimeArgs([name, ...args]).some((own) => {
      const plain = own.filter((arg) => !arg.startsWith("-"));
      return plain[0] === "story" && plain[1] === "start" && own.includes("--loop");
    });
  });
}

// What a denied call asked for, as the run's record gives it.
export const callText = (call: ToolCall) =>
  (call.kind === "shell" ? call.command.trim() : `${call.kind} ${call.path}`).slice(0, 500);

// What holds an unattended run to the run it was armed as (S-038, TD-51 item 6): the agent disarms it only when
// `next` says to, arms no second run from the same session, and arms an unattended run only in a permission mode in
// which the refusals were seen to hold.
function runHits(plain: string[], args: string[], context: GuardContext): Hit[] {
  const run = context.run;
  if (!run) return [];
  if (plain[0] === "loop" && plain[1] === "pause" && context.mode === "unattended") {
    // What `next` says cannot always be worked out. The guard then leans towards saying nothing, as it does
    // elsewhere: a second arming from this session is refused all the same.
    const next = run.next();
    if (next === null || next === "stop" || next === "finished") return [];
    return [
      {
        kind: "deny",
        reason:
          `In an unattended run the agent disarms the loop only when \`${cli("next")}\` says stop or finished, so ` +
          `that the limits the CLI counts are not reset. It says ${next} now: do that.`,
      },
    ];
  }
  if (plain[0] !== "story" || plain[1] !== "start" || !args.includes("--loop")) return [];
  const hits: Hit[] = [];
  const armedAt = run.armedFromSession();
  if (armedAt)
    hits.push({
      kind: "deny",
      reason:
        `This session armed an unattended run at ${armedAt}, and a session arms one, so that a run's limits cannot be ` +
        "reset from inside it. End the session and report what the run did: a person arms the next run.",
    });
  if (armingMode(args, run.loopMode) === "unattended" && !run.refusingModes.includes(run.permissionMode ?? "")) {
    const now =
      run.permissionMode === null
        ? "The agent did not say which mode this session is in."
        : `This session is in ${run.permissionMode}.`;
    hits.push({
      kind: "deny",
      reason:
        "An unattended run is armed only in a permission mode in which DOGGO Stack's refusals were seen to hold: " +
        `${run.refusingModes.join(", ")}. ${now} A person starts the session in one of those modes.`,
    });
  }
  return hits;
}

// The run mode an arming asks for: its --mode, or the config's.
function armingMode(args: string[], fallback: RunMode): string {
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at] as string;
    if (arg === "--mode") return args[at + 1] ?? fallback;
    if (arg.startsWith("--mode=")) return arg.slice("--mode=".length);
  }
  return fallback;
}

// Nothing is pushed in an unattended run (TD-34 item 5), by the session that armed one either.
function pushHits(context: GuardContext): Hit[] {
  const unattended = context.mode === "unattended" || (context.run?.armedFromSession() ?? null) !== null;
  if (!unattended) return [];
  return [
    {
      kind: "deny",
      reason:
        "Nothing is pushed in an unattended run, to any branch: a person reads the run's record and pushes. " +
        "Leave the work committed or in the tree, and report it.",
    },
  ];
}

// The words of a gh command that are not options, leaving out the value of the repository option, so that
// `gh -R o/r pr merge 1` and `gh pr --repo o/r merge 1` read as `pr merge`.
function ghWords(args: string[]): string[] {
  const words: string[] = [];
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at] as string;
    if (arg === "-R" || arg === "--repo") at += 1;
    else if (!arg.startsWith("-")) words.push(arg);
  }
  return words;
}

// Whether a long option is given, in full or by a start of it that git takes for it, such as `--amen` (S-065).
const given = (long: Set<string>, option: string, shortest: number) =>
  [...long].some((flag) => flag.length >= shortest && option.startsWith(flag));

// Options of `git push` that take a value, so the value is not taken for the remote or a branch.
const PUSH_VALUE_OPTIONS = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

function gitHits(args: string[], context: GuardContext): Hit[] {
  const git = gitCommand(args);
  if (!git) return [];
  const { short, long } = flagsOf(git.args);
  const hits: Hit[] = [];
  const rule = (id: RuleId) => hits.push({ kind: "rule", id });
  if (git.sub === "push") {
    const run = pushHits(context);
    if (run.length > 0) return run;
    const plain: string[] = [];
    for (let at = 0; at < git.args.length; at += 1) {
      const arg = git.args[at] as string;
      if (PUSH_VALUE_OPTIONS.has(arg)) at += 1;
      else if (!arg.startsWith("-")) plain.push(arg);
    }
    const [remote, ...refspecs] = plain;
    const forced =
      short.has("f") ||
      ["--force", "--force-with-lease", "--force-if-includes", "--mirror"].some((flag) => long.has(flag)) ||
      refspecs.some((spec) => spec.startsWith("+"));
    if (forced) rule("force-push");
    const deleting = short.has("d") || long.has("--delete") || refspecs.some((spec) => spec.startsWith(":"));
    if (deleting) rule("delete-branch");
    if (pushesDefault(remote ?? "origin", refspecs, long, context)) rule("push-default-branch");
  } else if (COMMITTING.has(git.sub)) return commitHits(git.sub, short, long, context);
  else if (git.sub === "reset" && long.has("--hard")) rule("hard-reset");
  else if (git.sub === "clean" && !short.has("n") && !long.has("--dry-run")) rule("git-clean");
  else if (git.sub === "stash" && (short.has("a") || given(long, "--all", 3)) && context.mode === "unattended")
    // It takes the files git ignores out of the tree, the run's own record among them, and the run's limits with it.
    hits.push({
      kind: "deny",
      reason:
        "`git stash --all` takes the files git ignores out of the tree, and with them the unattended run's own " +
        "record, so it is not run in one. Leave the work in the tree, and report it.",
    });
  else if (git.sub === "branch" && (short.has("d") || short.has("D") || long.has("--delete"))) rule("delete-branch");
  return hits;
}

// The git subcommands that make a commit on the current branch.
const COMMITTING = new Set(["commit", "merge", "pull", "rebase", "cherry-pick", "revert", "am", "commit-tree"]);

// In an unattended run, the one commit is the story's own (S-040): the command `next` gives once the story is Done,
// with the commit authorisation on, on a branch it allows. Every other commit is denied. In human in the loop mode a
// person is there, and the agent asks before it commits.
function commitHits(sub: string, short: Set<string>, long: Set<string>, context: GuardContext): Hit[] {
  if (context.mode !== "unattended") {
    // The session that armed an unattended run is still one with nobody there once the run has ended, as for a push.
    if ((context.run?.armedFromSession() ?? null) === null) return [];
    return [
      {
        kind: "deny",
        reason:
          "This session ran an unattended run, so a person commits what is in the tree: nothing is committed, " +
          "merged or rebased after the run ends. Leave the work as it is, and report it.",
      },
    ];
  }
  const deny = (why: string): Hit[] => [
    {
      kind: "deny",
      reason:
        `In an unattended run the agent commits only a story's work, with the command \`${cli("next")}\` gives once ` +
        `the story is Done. ${why}`,
    },
  ];
  if (sub !== "commit") return deny(`\`git ${sub}\` makes commits of its own, so it is not run.`);
  if (given(long, "--amend", 4)) return deny("`--amend` rewrites a commit that is there already, so it is not run.");
  if (short.has("n") || given(long, "--no-verify", 6))
    return deny("`--no-verify` skips the project's own commit checks, so it is not run.");
  const { standing } = context.policy;
  if (!standing.commit)
    return deny(
      "The commit authorisation, policy.standing.commit, is off, so a person commits: leave the work in the tree, " +
        "and report that a commit is needed.",
    );
  const why = commitBranchProblem(standing, (context.branches ?? gitBranches(context.root))("origin"));
  if (why) return deny(`${sentence(why)}. Leave the work in the tree, and report that a commit is needed.`);
  // What `git add -A` would put in the commit: every change in the tree (S-041).
  const secret = secretsAmong(uncommitted(context.root) ?? [], context.secrets ?? DEFAULT_SECRET_PATHS);
  if (secret.length > 0)
    return deny(
      `The work holds ${secret.slice(0, 10).join(", ")}, which ${secret.length === 1 ? "matches" : "match"} paths.secrets, so it is not committed. \`${cli("next")}\` says stop: disarm the loop, which blocks the story for a person, and report it.`,
    );
  const next = context.run?.next() ?? null;
  if (next !== "commit")
    return deny(
      next === null
        ? `What \`${cli("next")}\` says cannot be worked out now, so the commit waits.`
        : `\`${cli("next")}\` says ${next} now, not commit: do that.`,
    );
  return [];
}

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// Why the commit authorisation does not cover a commit on this branch, or null when it does: never on a detached
// HEAD, and on a default branch only with `commitOnDefaultBranch` on (S-040). Arming, `doctor` and the guard share it.
export function commitBranchProblem(
  standing: Policy["standing"],
  branches: { current: string | null; defaults: string[] },
): string | null {
  const { current, defaults } = branches;
  if (current === null) return "HEAD is on no branch, so a commit would be on none";
  if (defaults.includes(current) && !standing.commitOnDefaultBranch)
    return `the branch ${current} is a default branch, and policy.standing.commitOnDefaultBranch is off`;
  return null;
}

// Whether a push reaches a default branch: one named as the destination, all branches, or the current branch when
// it is the default and no branch is named.
function pushesDefault(remote: string, refspecs: string[], long: Set<string>, context: GuardContext): boolean {
  const { current, defaults } = (context.branches ?? gitBranches(context.root))(remote);
  const branch = (name: string) => name.replace(/^refs\/heads\//, "");
  if (long.has("--all") || long.has("--branches") || long.has("--mirror")) return true;
  const targets =
    refspecs.length === 0
      ? [current]
      : refspecs.map((spec) => {
          const bare = spec.replace(/^\+/, "");
          const destination = bare.includes(":") ? bare.slice(bare.indexOf(":") + 1) : bare;
          return destination === "HEAD" ? current : branch(destination);
        });
  return targets.some((target) => target !== null && defaults.includes(target));
}

// The current branch, and the default branches of a remote: main, master and the remote's own HEAD.
export const gitBranches =
  (root: string) =>
  (remote: string): { current: string | null; defaults: string[] } => {
    const ask = (...args: string[]) => {
      const result = spawnSync("git", args, { cwd: root, encoding: "utf8", timeout: 2000 });
      return result.status === 0 ? result.stdout.trim() : "";
    };
    const current = ask("symbolic-ref", "--short", "-q", "HEAD") || null;
    const head = ask("symbolic-ref", "--short", "-q", `refs/remotes/${remote}/HEAD`).replace(`${remote}/`, "");
    return { current, defaults: [...new Set(["main", "master", ...(head ? [head] : [])])] };
  };

// How a package manager was called: its first plain word, all of them, and its options.
interface Use {
  sub: string;
  plain: string[];
  short: Set<string>;
  long: Set<string>;
}
const isGlobal = ({ short, long }: Use) => short.has("g") || long.has("--global");
const oneOf =
  (...subs: string[]) =>
  ({ sub }: Use) =>
    subs.includes(sub);
const likeYarn = (use: Use) =>
  !isGlobal(use) &&
  ((["install", "i"].includes(use.sub) && use.plain.length > 1) ||
    ["add", "a", "remove", "rm", "uninstall", "un", "up", "update", "upgrade"].includes(use.sub));
// `npm audit fix` and `pnpm audit --fix` move dependencies to other versions.
const auditFix = ({ sub, plain, long }: Use) => sub === "audit" && (plain[1] === "fix" || long.has("--fix"));
const pip = ({ sub, plain, short, long }: Use) =>
  sub === "uninstall" ||
  (sub === "install" && plain.length > 1 && !short.has("r") && !long.has("--requirement") && !short.has("e"));
const npm = (use: Use) =>
  auditFix(use) ||
  (!isGlobal(use) &&
    ((["install", "i", "in", "ins", "inst", "isnt", "add"].includes(use.sub) && use.plain.length > 1) ||
      ["uninstall", "un", "remove", "rm", "r", "update", "up", "upgrade"].includes(use.sub)));
// What `dart pub` or `flutter pub`, also called `flutter packages`, is asked to do: the first of its own commands, past
// the value of an option such as `-C <folder>`. A tool run through it keeps its own words.
const PUB_COMMANDS =
  /^(add|cache|deps|downgrade|get|global|login|logout|outdated|publish|remove|run|token|unpack|upgrade)$/;
const pubCommand = ({ sub, plain }: Pick<Use, "sub" | "plain">) =>
  sub === "pub" || sub === "packages" ? plain.slice(1).find((word) => PUB_COMMANDS.test(word)) : undefined;
const pub = (use: Use) => ["add", "remove", "upgrade", "downgrade"].includes(pubCommand(use) ?? "");

// Each package manager that the rule on dependencies knows, and when it changes them. docs/UNATTENDED.md names the
// same ones, since a run in a project with another one is not stopped by the rule (S-061).
const CHANGES_DEPENDENCIES: Record<string, (use: Use) => boolean> = {
  npm,
  pnpm: (use) => auditFix(use) || likeYarn(use),
  yarn: likeYarn,
  bun: likeYarn,
  pip,
  pip3: pip,
  uv: ({ sub, plain, short, long }) =>
    ["add", "remove"].includes(sub) ||
    (sub === "pip" && ((plain[1] === "install" && plain.length > 2) || plain[1] === "uninstall")) ||
    (["lock", "sync"].includes(sub) &&
      (short.has("U") || short.has("P") || long.has("--upgrade") || long.has("--upgrade-package"))),
  poetry: oneOf("add", "remove", "update"),
  cargo: oneOf("add", "remove", "update"),
  go: ({ sub, plain }) => sub === "get" || (sub === "mod" && ["edit", "tidy"].includes(plain[1] ?? "")),
  bundle: oneOf("add", "remove", "update"),
  composer: oneOf("require", "remove", "update"),
  dart: pub,
  flutter: pub,
};
export const PACKAGE_MANAGERS = Object.keys(CHANGES_DEPENDENCIES);

function dependencyHits(name: string, use: Use): Hit[] {
  const changes = Object.hasOwn(CHANGES_DEPENDENCIES, name) ? CHANGES_DEPENDENCIES[name] : undefined;
  return changes?.(use) ? [{ kind: "rule", id: "dependencies" }] : [];
}

// The tools that publish, deploy, change infrastructure or reset a database.
function toolHits(name: string, sub: string, plain: string[], long: Set<string>): Hit[] {
  const rule = (id: RuleId, subject?: string): Hit[] => [{ kind: "rule", id, ...(subject ? { subject } : {}) }];
  switch (name) {
    case "npm":
    case "pnpm":
    case "yarn":
    case "bun":
    case "uv":
    case "poetry":
    case "cargo":
      return sub === "publish" || (name === "yarn" && sub === "npm" && plain[1] === "publish") ? rule("publish") : [];
    case "dart":
    case "flutter":
      return pubCommand({ sub, plain }) === "publish" ? rule("publish") : [];
    case "twine":
      return sub === "upload" ? rule("publish") : [];
    case "gem":
      return sub === "push" ? rule("publish") : [];
    case "lerna":
    case "changeset":
    case "vsce":
      return sub === "publish" ? rule("publish") : [];
    case "docker":
      if (sub === "push") return rule("publish", "Pushing an image");
      return sub === "stack" && plain[1] === "deploy" ? rule("deploy") : [];
    case "firebase":
    case "netlify":
    case "fly":
    case "flyctl":
    case "serverless":
    case "sls":
    case "eb":
    case "sam":
      if (name === "sam" && sub === "delete") return rule("infrastructure");
      return sub === "deploy" ? rule("deploy") : [];
    case "vercel":
      return sub === "" || ["deploy", "promote", "redeploy", "rollback"].includes(sub) || long.has("--prod")
        ? rule("deploy")
        : [];
    case "wrangler":
      return ["deploy", "publish"].includes(sub) || (sub === "versions" && plain[1] === "deploy") ? rule("deploy") : [];
    case "railway":
      return sub === "up" ? rule("deploy") : [];
    case "kubectl":
      return ["apply", "create", "delete", "replace", "patch", "rollout", "scale", "set"].includes(sub)
        ? rule("deploy")
        : [];
    case "helm":
      return ["install", "upgrade", "uninstall", "delete", "rollback"].includes(sub) ? rule("deploy") : [];
    case "gcloud":
    case "aws":
      if (name === "aws" && sub === "cloudformation") return rule("infrastructure");
      return plain.includes("deploy") ? rule("deploy") : [];
    case "terraform":
    case "tofu":
    case "terragrunt":
      return plain.some((word) => word === "apply" || word === "destroy") ? rule("infrastructure") : [];
    case "pulumi":
      return ["up", "update", "destroy"].includes(sub) ? rule("infrastructure") : [];
    case "cdk":
      return ["deploy", "destroy"].includes(sub) ? rule("infrastructure") : [];
    case "prisma":
      if (sub === "migrate" && plain[1] === "reset") return rule("database-reset");
      return sub === "db" && plain[1] === "push" && (long.has("--force-reset") || long.has("--accept-data-loss"))
        ? rule("database-reset")
        : [];
    case "dropdb":
      return rule("database-reset");
    case "supabase":
      if (sub === "db" && plain[1] === "reset") return rule("database-reset");
      return sub === "functions" && plain[1] === "deploy" ? rule("deploy") : [];
    case "rails":
    case "rake":
      return /^db:(drop|reset|purge|schema:load)/.test(sub) ? rule("database-reset") : [];
    case "redis-cli":
      return plain.some((word) => /^flush(all|db)$/i.test(word)) ? rule("database-reset") : [];
    default:
      if (
        /^python(\d(\.\d+)?)?$/.test(name) &&
        /(^|\/)manage\.py$/.test(sub) &&
        ["flush", "reset_db"].includes(plain[1] ?? "")
      )
        return rule("database-reset");
      return programName(name) === "drizzle-kit" && sub === "drop" ? rule("database-reset") : [];
  }
}

// Programs that take SQL or database commands in their arguments, or print them into a pipe to one.
const SQL_PROGRAMS = new Set([
  "psql",
  "mysql",
  "mariadb",
  "sqlite3",
  "sqlcmd",
  "duckdb",
  "cockroach",
  "clickhouse-client",
  "mongo",
  "mongosh",
  "echo",
  "printf",
]);

// SQL that drops or empties a database, a schema or a table: `psql -c`, `mysql -e`, or printed into a pipe.
function sqlHits(name: string, args: string[]): Hit[] {
  if (!SQL_PROGRAMS.has(name)) return [];
  const sql = /\b(drop\s+(database|schema|table)|truncate\s+(table\s+)?["`\w]|dropDatabase\s*\()/i;
  return args.some((arg) => sql.test(arg)) ? [{ kind: "rule", id: "database-reset" }] : [];
}
