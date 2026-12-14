// The project's own settings, in .doggo-stack/config.json (TD-24, TD-27, TD-35, TD-37, TD-46).
// `init` writes the file once, and from then on it is the project's: DOGGO Stack reads it and never writes it again.
// It is read strictly. A setting DOGGO Stack does not know, or a value of the wrong kind, is refused with the setting
// and what is wrong, so a typo can never quietly switch a check off. One of an older schema is read as it was written,
// for as long as the project keeps it (S-051).
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_PATH, MEMORY_FILES } from "./bundle.ts";
import { pathProblem, readProjectFile, UnsafePathError } from "./fsx.ts";
import { globProblem } from "./glob.ts";
import { POLICY_DEFAULTS, type Policy, RULE_IDS, type RuleId } from "./policy.ts";
import { CarryError, type Changed, carried, changedSettings, isOlder, schemaOf } from "./schema.ts";

export const CONFIG_SCHEMA = schemaOf("config");
export const DEFAULT_WORKSPACE = "docs";
// The workspace when docs/stories or docs/memory already holds the project's own files (TD-24).
export const FALLBACK_WORKSPACE = "docs/doggo-stack";
export const DEFAULT_TIMEOUT_MINUTES = 10;
const MAX_TIMEOUT_MINUTES = 24 * 60;

export interface Gate {
  name: string;
  command: string;
  // A gate that runs longer has failed (TD-27).
  timeoutMinutes: number;
  // The same check for some test files only, with {files} where they go, such as "npm test {files}". A story's own
  // tests run through it (S-013, TD-47). At most one gate has it.
  files?: string;
}

// Where the test files go in a gate's `files` command.
export const FILES_PLACEHOLDER = "{files}";

export type RunMode = "hitl" | "unattended";

export interface LoopSettings {
  // The run mode when a skill is started without one (TD-34).
  mode: RunMode;
  // The limits of a run, counted by the CLI (TD-35, item 2).
  maxStoriesPerRun: number;
  maxFixAttempts: number;
  maxMinutes: number;
  maxGateRuns: number;
  maxChangedFiles: number;
}

export interface Config {
  // Run in this order, and the first failure stops the rest.
  gates: Gate[];
  paths: {
    workspace: string;
    // Which files are tests (TD-37, item 2).
    tests: string[];
    // Changes a person must see before a story is Done (TD-37, item 3).
    sensitive: string[];
    // Files that look like secrets, which an unattended run never commits (S-041).
    secrets: string[];
  };
  loop: LoopSettings;
  // What the agent may never do, what needs a person's approval, and what is authorised standing (S-029).
  policy: Policy;
}

// Which files are tests, when the config does not say. Wide on purpose: a test left out could be weakened unseen.
export const DEFAULT_TEST_PATHS = [
  "**/test/**",
  "**/tests/**",
  "**/spec/**",
  "**/__tests__/**",
  "*.test.*",
  "*.spec.*",
  "*_test.*",
  "test_*.py",
];

// Files that look like secrets, when the config does not say (S-041): environment files, private keys and credential
// files. A project whose .env.example holds no secret says so with a list of its own.
export const DEFAULT_SECRET_PATHS = [
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "*.jks",
  "*.keystore",
  "id_rsa",
  "id_dsa",
  "id_ecdsa",
  "id_ed25519",
  "credentials",
  "credentials.json",
  "*.credentials.json",
  "service-account*.json",
  ".netrc",
  ".pgpass",
  ".htpasswd",
];

// Changes a person must see, when the config does not say: CI, and the files that decide what a gate command
// really runs, since `npm test` can be weakened without touching the gate. Wide on purpose, for every stack.
// DOGGO Stack's own files and the agent's settings are protected whatever this list says (TD-35, item 5).
export const DEFAULT_SENSITIVE_PATHS = [
  ".github/workflows/**",
  ".gitlab-ci.yml",
  ".circleci/**",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  "Jenkinsfile",
  ".buildkite/**",
  "package.json",
  "composer.json",
  "Cargo.toml",
  "Makefile",
  "pyproject.toml",
  "setup.cfg",
  "tox.ini",
  "pytest.ini",
  "noxfile.py",
  "conftest.py",
  "jest.config.*",
  "vitest.config.*",
  "vitest.workspace.*",
  "playwright.config.*",
  "cypress.config.*",
  ".mocharc*",
  "karma.conf.*",
  "pubspec.yaml",
  "analysis_options.yaml",
  "dart_test.yaml",
];

export const LOOP_DEFAULTS: LoopSettings = {
  mode: "hitl",
  maxStoriesPerRun: 1,
  maxFixAttempts: 1,
  maxMinutes: 60,
  maxGateRuns: 10,
  maxChangedFiles: 40,
};

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}
// A config of an older schema that a step could not carry over.
class ConfigStepError extends ConfigError {}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A value as a message shows it.
function describe(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return Array.isArray(value) ? "a list" : "a set of fields";
}

type Bad = (field: string, problem: string) => never;

// Refuses any key the schema does not have. `group` is the dotted prefix, such as "paths".
function onlyKnown(object: Record<string, unknown>, allowed: string[], group: string, bad: Bad): void {
  for (const key of Object.keys(object)) {
    if (allowed.includes(key)) continue;
    const where = group === "" ? "The settings are" : `The settings in "${group}" are`;
    bad(group === "" ? key : `${group}.${key}`, `is not a setting. ${where}: ${allowed.join(", ")}.`);
  }
}

const GATE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readGates(value: unknown, bad: Bad): Gate[] {
  if (value === undefined) return [];
  if (!Array.isArray(value))
    bad("gates", `must be a list of gates, each with a name, a command and a time limit. It is ${describe(value)}.`);
  const gates: Gate[] = [];
  for (const [index, item] of (value as unknown[]).entries()) {
    let label = `gate ${index + 1}`;
    const badGate = (problem: string): never => {
      throw new ConfigError(`${label} in ${CONFIG_PATH} ${problem}`);
    };
    if (!isObject(item)) badGate(`must be a set of fields: name, command and timeoutMinutes. It is ${describe(item)}.`);
    const gate = item as Record<string, unknown>;
    const { name, command, timeoutMinutes } = gate;
    if (typeof name !== "string" || !GATE_NAME.test(name) || name.length > 40)
      badGate(`needs a "name" in lower case letters, digits and hyphens, such as test. It is ${describe(name)}.`);
    // From here on the gate is named by its name.
    label = `the "${name}" gate`;
    if (gates.some((other) => other.name === name))
      throw new ConfigError(`two gates in ${CONFIG_PATH} are named "${name}". Each gate needs a name of its own.`);
    for (const key of Object.keys(gate)) {
      if (key === "when")
        badGate('has "when", which is not supported yet: in this version every gate runs every time.');
      if (!["name", "command", "timeoutMinutes", "files"].includes(key))
        badGate(`has "${key}", which is not a gate setting. A gate has: name, command, timeoutMinutes and files.`);
    }
    if (typeof command !== "string" || command.trim() === "" || /[\r\n]/.test(command))
      badGate(`needs a "command" of one line. It is ${describe(command)}.`);
    let minutes = DEFAULT_TIMEOUT_MINUTES;
    if (timeoutMinutes !== undefined) {
      if (
        typeof timeoutMinutes !== "number" ||
        !Number.isInteger(timeoutMinutes) ||
        timeoutMinutes < 1 ||
        timeoutMinutes > MAX_TIMEOUT_MINUTES
      )
        badGate(
          `needs a "timeoutMinutes" that is a whole number from 1 to ${MAX_TIMEOUT_MINUTES}. It is ${describe(timeoutMinutes)}.`,
        );
      minutes = timeoutMinutes as number;
    }
    const files = gate.files;
    if (files !== undefined) {
      if (typeof files !== "string" || /[\r\n]/.test(files) || files.split(FILES_PLACEHOLDER).length !== 2)
        badGate(
          `needs a "files" of one line with ${FILES_PLACEHOLDER} in it once, where the test files go, such as "npm test ${FILES_PLACEHOLDER}". It is ${describe(files)}.`,
        );
      const other = gates.find((earlier) => earlier.files !== undefined);
      if (other)
        badGate(
          `has "files", and so has the "${other.name}" gate. One gate runs a story's test files, so only one may have it.`,
        );
    }
    gates.push({
      name: name as string,
      command: (command as string).trim(),
      timeoutMinutes: minutes,
      ...(files === undefined ? {} : { files: (files as string).trim() }),
    });
  }
  return gates;
}

function readPatterns(value: unknown, field: string, fallback: string[], bad: Bad): string[] {
  if (value === undefined) return [...fallback];
  if (!Array.isArray(value))
    bad(field, `must be a list of path patterns, such as ["test/**"]. It is ${describe(value)}.`);
  for (const pattern of value as unknown[]) {
    const problem = globProblem(pattern);
    if (problem) bad(field, `holds ${describe(pattern)}, which cannot be used: ${problem}.`);
  }
  return [...new Set(value as string[])];
}

function readPaths(value: unknown, bad: Bad): Config["paths"] {
  if (value !== undefined && !isObject(value))
    bad("paths", `must be a set of settings: workspace, tests, sensitive and secrets. It is ${describe(value)}.`);
  const paths = (value ?? {}) as Record<string, unknown>;
  onlyKnown(paths, ["workspace", "tests", "sensitive", "secrets"], "paths", bad);
  let workspace = DEFAULT_WORKSPACE;
  if (paths.workspace !== undefined) {
    const problem = pathProblem(paths.workspace);
    if (problem) bad("paths.workspace", `cannot be used: ${problem}. Fix it, then try again.`);
    workspace = paths.workspace as string;
    if (workspace === ".doggo-stack" || workspace.startsWith(".doggo-stack/"))
      bad("paths.workspace", "cannot be used: it is inside .doggo-stack, which holds DOGGO Stack's own files.");
  }
  return {
    workspace,
    tests: readPatterns(paths.tests, "paths.tests", DEFAULT_TEST_PATHS, bad),
    sensitive: readPatterns(paths.sensitive, "paths.sensitive", DEFAULT_SENSITIVE_PATHS, bad),
    secrets: readPatterns(paths.secrets, "paths.secrets", DEFAULT_SECRET_PATHS, bad),
  };
}

function readLoop(value: unknown, bad: Bad): LoopSettings {
  if (value !== undefined && !isObject(value))
    bad("loop", `must be a set of settings: ${Object.keys(LOOP_DEFAULTS).join(", ")}. It is ${describe(value)}.`);
  const loop = (value ?? {}) as Record<string, unknown>;
  onlyKnown(loop, Object.keys(LOOP_DEFAULTS), "loop", bad);
  const result: LoopSettings = { ...LOOP_DEFAULTS };
  if (loop.mode !== undefined) {
    if (loop.mode !== "hitl" && loop.mode !== "unattended")
      bad("loop.mode", `must be hitl or unattended. It is ${describe(loop.mode)}.`);
    result.mode = loop.mode as RunMode;
  }
  for (const key of ["maxStoriesPerRun", "maxFixAttempts", "maxMinutes", "maxGateRuns", "maxChangedFiles"] as const) {
    const number = loop[key];
    if (number === undefined) continue;
    // No fix attempt at all is a choice: block at the first failure.
    const least = key === "maxFixAttempts" ? 0 : 1;
    if (typeof number !== "number" || !Number.isSafeInteger(number) || number < least)
      bad(`loop.${key}`, `must be a whole number, ${least} or more. It is ${describe(number)}.`);
    result[key] = number as number;
  }
  return result;
}

// The policy. A class that is left out keeps its defaults, less any rule the other class holds, so moving one rule
// takes one change. A rule in both classes is refused.
function readPolicy(value: unknown, bad: Bad): Policy {
  if (value !== undefined && !isObject(value))
    bad("policy", `must be a set of settings: never, approval and standing. It is ${describe(value)}.`);
  const policy = (value ?? {}) as Record<string, unknown>;
  onlyKnown(policy, ["never", "approval", "standing"], "policy", bad);
  const list = (field: "never" | "approval"): RuleId[] | null => {
    const items = policy[field];
    if (items === undefined) return null;
    if (!Array.isArray(items))
      bad(`policy.${field}`, `must be a list of rules, such as ["force-push"]. It is ${describe(items)}.`);
    for (const item of items as unknown[])
      if (typeof item !== "string" || !(RULE_IDS as readonly string[]).includes(item))
        bad(`policy.${field}`, `holds ${describe(item)}, which is not a rule. The rules are: ${RULE_IDS.join(", ")}.`);
    return [...new Set(items as RuleId[])];
  };
  const listedNever = list("never");
  const listedApproval = list("approval");
  const never = listedNever ?? POLICY_DEFAULTS.never.filter((id) => !(listedApproval ?? []).includes(id));
  const approval = listedApproval ?? POLICY_DEFAULTS.approval.filter((id) => !never.includes(id));
  const both = never.find((id) => approval.includes(id));
  if (both) bad("policy", `has "${both}" in both never and approval. Put each rule in one of them.`);
  const standing = policy.standing;
  if (standing !== undefined && !isObject(standing))
    bad("policy.standing", `must be a set of settings: commit and commitOnDefaultBranch. It is ${describe(standing)}.`);
  const granted = (standing ?? {}) as Record<string, unknown>;
  onlyKnown(granted, ["commit", "commitOnDefaultBranch"], "policy.standing", bad);
  for (const key of ["commit", "commitOnDefaultBranch"])
    if (granted[key] !== undefined && typeof granted[key] !== "boolean")
      bad(`policy.standing.${key}`, `must be true or false. It is ${describe(granted[key])}.`);
  return {
    never,
    approval,
    standing: { commit: granted.commit === true, commitOnDefaultBranch: granted.commitOnDefaultBranch === true },
  };
}

// Reads the text of a config file. Throws ConfigError, naming the setting and what is wrong.
export function parseConfig(text: string): Config {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new ConfigError(`${CONFIG_PATH} is not valid JSON: ${(error as Error).message}. Fix it, then try again.`);
  }
  if (!isObject(data))
    throw new ConfigError(`${CONFIG_PATH} must hold one JSON object, such as { "schema": ${CONFIG_SCHEMA} }.`);
  const bad: Bad = (field, problem) => {
    throw new ConfigError(`"${field}" in ${CONFIG_PATH} ${problem}`);
  };
  const schema = data.schema;
  if (typeof schema === "number" && Number.isInteger(schema) && schema > CONFIG_SCHEMA)
    throw new ConfigError(
      `${CONFIG_PATH} was written for a newer DOGGO Stack: its schema is ${schema}, and this one reads ${CONFIG_SCHEMA}. Use the newer version here.`,
    );
  if (schema !== CONFIG_SCHEMA && !isOlder("config", schema))
    bad("schema", `must be ${CONFIG_SCHEMA}. It is ${describe(schema)}.`);
  let now = data;
  try {
    now = carried("config", data);
  } catch (error) {
    if (!(error instanceof CarryError)) throw error;
    throw new ConfigStepError(`${CONFIG_PATH} cannot be read: ${error.message}. Fix it, then try again.`);
  }
  onlyKnown(now, ["schema", "gates", "paths", "loop", "policy"], "", bad);
  return {
    gates: readGates(now.gates, bad),
    paths: readPaths(now.paths, bad),
    loop: readLoop(now.loop, bad),
    policy: readPolicy(now.policy, bad),
  };
}

// The project's settings. A project with no config file has the defaults and no gates.
export function readConfig(root: string): Config {
  const file = readProjectFile(root, CONFIG_PATH);
  return parseConfig(file ? file.content.toString("utf8") : `{ "schema": ${CONFIG_SCHEMA} }`);
}

// Why this version cannot read a config that an older one may read well, or null when that is not so (S-051).
export function uncarriedConfig(root: string): string | null {
  try {
    readConfig(root);
    return null;
  } catch (error) {
    if (error instanceof ConfigStepError) return error.message;
    if (error instanceof ConfigError || error instanceof UnsafePathError) return null;
    throw error;
  }
}

// The schema of a config that is older than this version's, and the settings it holds that mean something else now.
// Null for any other config, one that cannot be read included.
export function olderConfig(root: string): { schema: number; changed: Changed[] } | null {
  try {
    const text = readProjectFile(root, CONFIG_PATH)?.content.toString("utf8") ?? "";
    parseConfig(text);
    const data = JSON.parse(text.replace(/^\uFEFF/, ""));
    return isOlder("config", data.schema) ? { schema: data.schema, changed: changedSettings(data) } : null;
  } catch (error) {
    if (error instanceof ConfigError || error instanceof UnsafePathError) return null;
    throw error;
  }
}

// ---------------------------------------------------------------- what `init` proposes

export interface Proposal {
  gates: Gate[];
  // What was found when no gate, or not every script, was proposed. Null when there is nothing to say.
  gatesNote: string | null;
  workspace: string;
  // Why the workspace is not the default. Null when it is.
  workspaceNote: string | null;
}

// The text of a new config: what was decided for this project, and the policy written out, so that it can be seen
// and changed. Every other setting has its default.
export function configSeed(gates: Gate[], workspace: string): string {
  return `${JSON.stringify({ schema: CONFIG_SCHEMA, gates, paths: { workspace }, policy: POLICY_DEFAULTS }, null, 2)}\n`;
}

const isObjectJson = (text: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
};

const exists = (root: string, path: string) => lstatSync(join(root, path), { throwIfNoEntry: false }) !== undefined;

// The package manager of a Node project: the one package.json names, or the one whose lock file is there.
function packageManager(root: string, pkg: Record<string, unknown>): "npm" | "pnpm" | "yarn" | "bun" {
  const named = typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0] : "";
  if (named === "npm" || named === "pnpm" || named === "yarn" || named === "bun") return named;
  if (exists(root, "pnpm-lock.yaml")) return "pnpm";
  if (exists(root, "yarn.lock")) return "yarn";
  if (exists(root, "bun.lock") || exists(root, "bun.lockb")) return "bun";
  return "npm";
}

// The command that runs a script. `bun test` would run Bun's own test runner, not the script, so Bun gets `run`.
function scriptCommand(manager: string, script: "lint" | "test"): string {
  if (manager === "bun") return `bun run ${script}`;
  return script === "test" ? `${manager} test` : `${manager} run ${script}`;
}

// Gates from the `lint` and `test` scripts of a Node project, cheapest first, since the first failure stops the rest.
export function proposeGates(root: string): { gates: Gate[]; note: string | null } {
  let file: { content: Buffer } | null;
  try {
    file = readProjectFile(root, "package.json");
  } catch (error) {
    if (!(error instanceof UnsafePathError)) throw error;
    file = null;
  }
  if (!file) return { gates: [], note: "This is not a Node project, so DOGGO Stack proposes no gates." };
  const pkg = isObjectJson(file.content.toString("utf8"));
  if (!pkg) return { gates: [], note: "package.json cannot be read, so DOGGO Stack proposes no gates." };
  const scripts = isObject(pkg.scripts) ? pkg.scripts : {};
  const manager = packageManager(root, pkg);
  const usable = (script: unknown) => typeof script === "string" && script.trim() !== "";
  const gates: Gate[] = [];
  const notes: string[] = [];
  if (usable(scripts.lint))
    gates.push({ name: "lint", command: scriptCommand(manager, "lint"), timeoutMinutes: DEFAULT_TIMEOUT_MINUTES });
  // The script `npm init` writes fails on purpose, so as a gate it would fail every story.
  if (usable(scripts.test) && /no test specified/i.test(scripts.test as string))
    notes.push(
      'The "test" script in package.json is the placeholder that npm writes, which always fails, so it is left out.',
    );
  else if (usable(scripts.test))
    gates.push({
      name: "test",
      command: scriptCommand(manager, "test"),
      timeoutMinutes: DEFAULT_TIMEOUT_MINUTES,
      // The same script for some files only. Each of the four package managers hands the words after the script's
      // name on to the script, so the files go at the end.
      files: `${scriptCommand(manager, "test")} ${FILES_PLACEHOLDER}`,
    });
  if (gates.length === 0 && notes.length === 0)
    notes.push('package.json has no "lint" or "test" script, so DOGGO Stack proposes no gates.');
  return { gates, note: notes.length > 0 ? notes.join(" ") : null };
}

// A file that `story new` would have made: a story's name, with an id line in its front matter.
function looksLikeStory(root: string, path: string): boolean {
  if (!/^S-\d{3,}-.*\.md$/.test(path.split("/").at(-1) ?? "")) return false;
  try {
    const lines = readFileSync(join(root, path), "utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/);
    const close = lines.findIndex((line, index) => index > 0 && /^---[ \t]*$/.test(line));
    if (!/^---[ \t]*$/.test(lines[0] ?? "") || close < 0) return false;
    return lines.slice(1, close).some((line) => /^id[ \t]*:[ \t]*["']?S-\d/.test(line));
  } catch {
    return false;
  }
}

// The first thing in a folder that is not DOGGO Stack's, or null. A missing folder holds nothing. Hidden files,
// such as the ones some file managers add, do not count. A folder that is a file is in the way itself.
function firstForeign(root: string, folder: string, ours: (path: string) => boolean): string | null {
  const stat = lstatSync(join(root, folder), { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory()) return folder;
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    if (entry.name.startsWith(".")) continue;
    const path = `${folder}/${entry.name}`;
    if (!entry.isFile() || !ours(path)) return path;
  }
  return null;
}

// TD-24: the workspace is docs, unless docs/stories or docs/memory already holds files that are not DOGGO Stack's.
// Stories and memory that DOGGO Stack made, for example before an uninstall, do not count.
export function proposeWorkspace(root: string): { workspace: string; note: string | null } {
  const checks: [string, (path: string) => boolean][] = [
    [`${DEFAULT_WORKSPACE}/stories`, (path) => looksLikeStory(root, path)],
    [`${DEFAULT_WORKSPACE}/memory`, (path) => MEMORY_FILES.includes(path.split("/").at(-1) ?? "")],
  ];
  for (const [folder, ours] of checks) {
    const foreign = firstForeign(root, folder, ours);
    if (foreign)
      return {
        workspace: FALLBACK_WORKSPACE,
        note: `${folder} already holds files of yours, such as ${foreign}, so DOGGO Stack keeps its own in ${FALLBACK_WORKSPACE}.`,
      };
  }
  return { workspace: DEFAULT_WORKSPACE, note: null };
}

// The workspace in force once `init` is done: the one a config already there names, or else the one proposed. Null when
// a config is there and cannot be read, since where the workspace is cannot then be known.
export function workspaceInForce(root: string, proposal: Proposal): string | null {
  return inForce(root, (config) => config.paths.workspace, proposal.workspace);
}

// The policy in force: the config's own, or the defaults when there is no config yet. Null when a config is there and
// cannot be read, so no rules are rendered from a policy that cannot be known.
export function policyInForce(root: string): Policy | null {
  return inForce(root, (config) => config.policy, POLICY_DEFAULTS);
}

function inForce<T>(root: string, pick: (config: Config) => T, fallback: T): T | null {
  try {
    const file = readProjectFile(root, CONFIG_PATH);
    return file ? pick(parseConfig(file.content.toString("utf8"))) : fallback;
  } catch (error) {
    if (error instanceof ConfigError || error instanceof UnsafePathError) return null;
    throw error;
  }
}

export function propose(root: string): Proposal {
  const gates = proposeGates(root);
  const workspace = proposeWorkspace(root);
  return { gates: gates.gates, gatesNote: gates.note, workspace: workspace.workspace, workspaceNote: workspace.note };
}
