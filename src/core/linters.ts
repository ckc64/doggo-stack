// The project's linters and formatters that would treat DOGGO Stack's files as the project's own code (S-046): which
// of them cover those files, and the lines that leave the files out. It only reads. A linter's config is the
// project's, so DOGGO Stack says what to add and never adds it (TD-05, TD-53 item 3).
//
// Biome's config is data, so what it covers is worked out from it. An ESLint config is code, which is not run here:
// it is searched for the folders among what it leaves out. Prettier leaves out what its ignore files name.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { parse } from "jsonc-parser";
import { gitRead } from "./detect.ts";
import { MANIFEST_PATH } from "./manifest.ts";

export interface LinterNote {
  tool: string;
  // Which config covers which folders, and where the lines go.
  text: string;
  // Exactly what to add, one line each.
  lines: string[];
}

// What a look at one tool needs: the project, and the paths of the install in the folders that are DOGGO Stack's.
interface Look {
  root: string;
  paths: string[];
}

const folderOf = (path: string) => path.slice(0, path.indexOf("/"));
const foldersOf = (paths: string[]) => [...new Set(paths.map(folderOf))].sort();
const quoted = (texts: string[]) => texts.map((text) => JSON.stringify(text)).join(", ");

function note(tool: string, config: string, folders: string[], where: string, lines: string[]): LinterNote {
  return {
    tool,
    text:
      `${config} covers DOGGO Stack's files in ${folders.join(" and ")}, so ${tool} can fail on them or rewrite them. ` +
      `DOGGO Stack does not edit that setup. To leave them out, ${where}:`,
    lines,
  };
}

// The text of a config. A link is followed, as the tool itself follows it: this only reads. Null when there is none, or
// when it is too large to be one.
function readText(root: string, path: string): string | null {
  try {
    const abs = join(root, path);
    const stat = statSync(abs);
    return stat.isFile() && stat.size < 1024 * 1024 ? readFileSync(abs, "utf8") : null;
  } catch {
    return null;
  }
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const asStrings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === "string");

// A JSON file, comments and trailing commas allowed. One that cannot be read counts as one that sets nothing.
const readJson = (root: string, path: string): Json =>
  asObject(parse(readText(root, path) ?? "", [], { allowTrailingComma: true }));

// The path's own folders, the outermost first.
const parentsOf = (path: string) =>
  path
    .split("/")
    .slice(0, -1)
    .map((_, index, parts) => parts.slice(0, index + 1).join("/"));

// The version of a tool the project uses, as far as it says: the one installed, the one its config names, if it does,
// or package.json. A minor version behind a caret is only the lowest one allowed, so it is not known.
function toolVersion(root: string, name: string, named?: string): { major: number; minor: number | null } | null {
  const meta = readJson(root, "package.json");
  const said = [
    readJson(root, `node_modules/${name}/package.json`).version,
    named,
    { ...asObject(meta.dependencies), ...asObject(meta.devDependencies) }[name],
  ];
  for (const text of asStrings(said)) {
    const [, range, major, minor] = /^([\^~=v]*)(\d+)(?:\.(\d+))?/.exec(text) ?? [];
    if (major !== undefined)
      return { major: Number(major), minor: minor === undefined || range === "^" ? null : Number(minor) };
  }
  return null;
}

// ---------------------------------------------------------------- Biome

const BIOME_CONFIGS = ["biome.json", "biome.jsonc", ".biome.json", ".biome.jsonc"];

// A Biome pattern as a regular expression: **, * and {a,b}, and every other character as itself.
function biomePattern(pattern: string): RegExp {
  let open = 0;
  const source = pattern.replace(/\*\*\/|\*\*|[*{},]|[.+^$()|[\]\\?]/g, (token) => {
    if (token === "**/") return "(?:.*/)?";
    if (token === "**") return ".*";
    if (token === "*") return "[^/]*";
    if (token === "{") {
      open += 1;
      return "(?:";
    }
    if (token === "}" && open > 0) {
      open -= 1;
      return ")";
    }
    if (token === ",") return open > 0 ? "|" : ",";
    return `\\${token}`;
  });
  return new RegExp(`^${source}${")".repeat(open)}$`);
}

// Whether a list of includes covers a file, as Biome 2 reads it: the last pattern that matches decides, "!" leaves
// out, and "!!" leaves out whatever comes after it. In files.includes a folder that is left out takes everything in
// it along, whatever a later pattern says of a file there. With no list it
// covers everything, and with an empty one nothing.
function biomeCovers(path: string, includes: string[] | null, folders: boolean): boolean {
  if (includes === null) return true;
  const matches = (subject: string, pattern: string) =>
    biomePattern(pattern.startsWith("!") ? pattern.replace(/^!!?/, "") : pattern.replace(/^\.\//, "")).test(subject);
  const parents = folders ? parentsOf(path) : [];
  const last = (subject: string) => includes.findLast((pattern) => matches(subject, pattern));
  if (includes.some((pattern) => pattern.startsWith("!!") && [...parents, path].some((one) => matches(one, pattern))))
    return false;
  if (parents.some((parent) => last(parent)?.startsWith("!"))) return false;
  const decides = last(path);
  return decides !== undefined && !decides.startsWith("!");
}

// Whether one of Biome 1's patterns matches a file or a folder it is in. They match at any depth.
function biome1Matches(path: string, pattern: string): boolean {
  const body = pattern.replace(/^\.\//, "").replace(/(\/\*\*)?\/?$/, "");
  return [...parentsOf(path), path].some((one) => biomePattern(body).test(one) || biomePattern(`**/${body}`).test(one));
}

// The configs that make up the one at `path`, those it extends first, as Biome applies them. One that is not a file of
// the project, such as a package, is named as not read.
function withBases(root: string, path: string, seen: string[] = []): { configs: Json[]; unread: string[] } {
  const config = readJson(root, path);
  const configs: Json[] = [];
  const unread: string[] = [];
  for (const name of asStrings(config.extends)) {
    const base = posix.join(posix.dirname(path), name);
    if (base === path || seen.includes(base)) continue;
    if (readText(root, base) === null) {
      unread.push(name);
      continue;
    }
    const found = withBases(root, base, [...seen, path]);
    configs.push(...found.configs);
    unread.push(...found.unread);
  }
  return { configs: [...configs, config], unread };
}

// One setting across those configs: lists are joined in order, and otherwise the last one decides, as Biome has it.
// Null when none of them has the list.
function joined(configs: Json[], part: string, key: string): string[] | null {
  const lists = configs.map((config) => asObject(config[part])[key]).filter((list) => list !== undefined);
  return lists.length > 0 ? lists.flatMap(asStrings) : null;
}
const decided = (configs: Json[], part: string, key: string) =>
  configs.map((config) => asObject(config[part])[key]).findLast((value) => value !== undefined);

const PARTS = ["linter", "formatter", "assist"];

// Whether a setting for one language or for some files turns a part of Biome on, which goes before the part's own
// setting. Which files it is for is not worked out, so a note can be one too many here and not one too few.
const turnsOn = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  (PARTS.some((part) => asObject(asObject(value)[part]).enabled === true) || Object.values(value).some(turnsOn));

// Which of the paths git ignores in this project, which Biome leaves out when it is told to. The developer's own ignore
// file is not asked.
function gitIgnored(root: string, paths: string[]): Set<string> {
  try {
    const out = gitRead(root, ["-c", "core.excludesFile=/dev/null", "check-ignore", "--no-index", "--", ...paths]);
    return new Set(out?.split(/\r?\n/) ?? []);
  } catch {
    // Without git nothing can be asked, and doctor says that git is missing.
    return new Set();
  }
}

function biome({ root, paths }: Look): LinterNote | null {
  const name = BIOME_CONFIGS.find((path) => readText(root, path) !== null);
  if (!name) return null;
  const { configs, unread } = withBases(root, name);
  const own = asObject(configs.at(-1));
  const files = asObject(own.files);
  const schema = /\/schemas\/(\d+\.\d+)/.exec(asStrings(own.$schema)[0] ?? "")?.[1];
  const version = toolVersion(root, "@biomejs/biome", schema);
  const first = "ignore" in files || "include" in files || version?.major === 1;
  // Until 2.2 a folder was left out only by a pattern for what is in it.
  const early = !first && version?.major === 2 && version.minor !== null && version.minor < 2;
  const key = first ? "ignore" : "includes";
  const list = joined(configs, "files", key);

  const elsewhere = configs.some((config) =>
    Object.entries(config).some(([name, value]) => !PARTS.includes(name) && turnsOn(value)),
  );

  const covers = (path: string): boolean => {
    if (first) {
      const include = joined(configs, "files", "include") ?? [];
      const matches = (pattern: string) => biome1Matches(path, pattern);
      return (include.length === 0 || include.some(matches)) && !(list ?? []).some(matches);
    }
    // A file is left alone when every part of Biome is off or is told to leave it out.
    const works = (part: string) =>
      decided(configs, part, "enabled") !== false && biomeCovers(path, joined(configs, part, "includes"), false);
    return biomeCovers(path, list, !early) && (elsewhere || PARTS.some(works));
  };
  const follows = decided(configs, "vcs", "enabled") === true && decided(configs, "vcs", "useIgnoreFile") === true;
  const left = follows ? gitIgnored(root, paths) : new Set<string>();
  const folders = foldersOf(paths.filter((path) => !left.has(path) && covers(path)));
  if (folders.length === 0) return null;

  const add = quoted(folders.map((folder) => (first ? folder : early ? `!${folder}/**` : `!${folder}`)));
  if (asStrings(files[key]).length > 0)
    return note("Biome", name, folders, `add this to the end of "files.${key}" in it`, [add]);
  // Left out of nothing is nothing: a list starts with everything, unless one that it is joined to says what it is.
  const line = `"${key}": [${first || list !== null ? add : `"**", ${add}`}]`;
  const caution =
    unread.length > 0 ? ` (${unread.join(", ")} was not read: if it has includes of its own, leave out the "**")` : "";
  return "files" in own
    ? note("Biome", name, folders, `add this to "files" in it${caution}`, [line])
    : note("Biome", name, folders, `add this to it${caution}`, [`"files": { ${line} }`]);
}

// ---------------------------------------------------------------- ESLint

// The config files of ESLint 9. An older .eslintrc is not looked for: with one, ESLint skips every folder whose name
// starts with a dot by itself.
const ESLINT_CONFIGS = ["js", "mjs", "cjs", "ts", "mts", "cts"].map((kind) => `eslint.config.${kind}`);

const STRING = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/;
const NAMED = `(?:name\\s*:\\s*(?:${STRING.source})\\s*,?\\s*)?`;
// What ESLint leaves out of every config: the `ignores` of an object with nothing else in it but a name, or a list
// given to globalIgnores. Beside other settings, `ignores` is for that one config.
const GLOBAL_IGNORES = [
  new RegExp(`\\{\\s*${NAMED}["']?ignores["']?\\s*:\\s*(\\[[^\\]]*\\]|\\w+)\\s*,?\\s*${NAMED}\\}`, "g"),
  /\bglobalIgnores\(\s*(\[[^\]]*\]|\w+)/g,
];

// Whether the config's text leaves a whole folder out, as far as text shows it. A list kept under a name is looked up.
// Anything else it does not follow counts as not leaving it out: a note too many says what to add, and one too few
// leaves the files to be found out about.
function eslintLeavesOut(config: string, folder: string): boolean {
  // Comments go, and strings stay, since a pattern such as "**/*.js" looks like the start of one.
  const text = config.replace(
    new RegExp(`(${STRING.source})|//.*|/\\*[\\s\\S]*?\\*/`, "g"),
    (_, kept?: string) => kept ?? "",
  );
  const lists = GLOBAL_IGNORES.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1] ?? ""));
  return lists.some((list) => {
    const held = list.startsWith("[")
      ? list
      : (new RegExp(`\\b(?:const|let|var)\\s+${list}\\b[^=]*=\\s*(\\[[^\\]]*\\])`).exec(text)?.[1] ?? "");
    let out = false;
    for (const [string] of held.matchAll(new RegExp(STRING.source, "g"))) {
      const pattern = string.slice(1, -1);
      // The folder by its name, or every folder whose name starts with a dot.
      const whole = /^(?:\.?\/|\*\*\/)?([^/]+)(?:\/(?:\*\*(?:\/\*)?)?)?$/.exec(pattern)?.[1];
      if (whole === folder || whole === ".*") out = true;
      else if (pattern.startsWith("!") && (pattern.includes(folder) || pattern.includes(".*"))) out = false;
    }
    return out;
  });
}

function eslint({ root, paths }: Look): LinterNote | null {
  const name = ESLINT_CONFIGS.find((path) => readText(root, path) !== null);
  if (!name) return null;
  const text = readText(root, name) ?? "";
  // It checks JavaScript, and Markdown and JSON only with a plugin for them.
  const kinds = /eslint\/(json|markdown)|eslint-plugin-(json|md|markdown)/.test(text)
    ? /\.([cm]?js|json|md)$/
    : /\.[cm]?js$/;
  const folders = foldersOf(paths.filter((path) => kinds.test(path))).filter(
    (folder) => !eslintLeavesOut(text, folder),
  );
  if (folders.length === 0) return null;
  return note("ESLint", name, folders, "add this to the list of configs it exports", [
    `{ ignores: [${quoted(folders.map((folder) => `${folder}/`))}] },`,
  ]);
}

// ---------------------------------------------------------------- Prettier

const PRETTIER_CONFIGS = [
  ".prettierrc",
  ...["json", "yml", "yaml", "json5", "js", "mjs", "cjs", "ts", "mts", "cts", "toml"].map(
    (kind) => `.prettierrc.${kind}`,
  ),
  ...["js", "mjs", "cjs", "ts", "mts", "cts"].map((kind) => `prettier.config.${kind}`),
];
const PRETTIER_IGNORE = ".prettierignore";

// One line of an ignore file in the syntax of .gitignore. Null for a line that says nothing.
function ignoreRule(line: string): { out: boolean; folder: boolean; pattern: RegExp } | null {
  const text = line.replace(/(?<!\\) +$/, "");
  if (text === "" || text.startsWith("#")) return null;
  const out = !text.startsWith("!");
  const body = (out ? text : text.slice(1)).replace(/\/$/, "");
  // A pattern with a slash in it is for one place. One without is for a name at any depth.
  const placed = body.includes("/") ? body.replace(/^\//, "") : `**/${body}`;
  const source = placed.replace(
    /\\(.)|\[([!^]?)([^\]]+)\]|\*\*\/|\/\*\*$|^\*\*$|[*?]|[.+^$()|{}[\]\\]/g,
    (token, escaped?: string, not?: string, set?: string) => {
      if (escaped !== undefined) return escaped.replace(/\W/, "\\$&");
      if (set !== undefined) return `[${not ? "^/" : ""}${set.replace(/[\\[^]/g, "\\$&")}]`;
      if (token === "**/") return "(?:.*/)?";
      if (token === "/**") return "/.+";
      if (token === "**") return ".+";
      if (token === "*") return "[^/]*";
      return token === "?" ? "[^/]" : `\\${token}`;
    },
  );
  try {
    return { out, folder: text.endsWith("/"), pattern: new RegExp(`^${source}$`) };
  } catch {
    return null;
  }
}

// Whether an ignore file, read on its own, leaves a path out: the last line that matches decides, and a folder that is
// left out takes everything in it along. Prettier reads each of its ignore files this way, and git would join them.
export function leftOut(path: string, ignoreFile: string): boolean {
  const rules = ignoreFile.split(/\r?\n/).flatMap((line) => ignoreRule(line) ?? []);
  const out = (subject: string, folder: boolean) =>
    rules.findLast((rule) => (folder || !rule.folder) && rule.pattern.test(subject))?.out === true;
  return parentsOf(path).some((parent) => out(parent, true)) || out(path, false);
}

function prettier({ root, paths }: Look): LinterNote | null {
  const name =
    PRETTIER_CONFIGS.find((path) => readText(root, path) !== null) ??
    ("prettier" in readJson(root, "package.json") ? "package.json" : null);
  if (!name) return null;
  // Only from version 3 does Prettier read .gitignore by itself.
  const reads = (toolVersion(root, "prettier")?.major ?? 3) < 3 ? [PRETTIER_IGNORE] : [".gitignore", PRETTIER_IGNORE];
  const ignoreFiles = reads.map((path) => readText(root, path) ?? "");
  const folders = foldersOf(paths.filter((path) => !ignoreFiles.some((text) => leftOut(path, text))));
  if (folders.length === 0) return null;
  const where = existsSync(join(root, PRETTIER_IGNORE))
    ? `add these lines to ${PRETTIER_IGNORE}`
    : `make a file ${PRETTIER_IGNORE} with these lines`;
  return note(
    "Prettier",
    `Prettier's setup in ${name}`,
    folders,
    where,
    folders.map((folder) => `${folder}/`),
  );
}

// ---------------------------------------------------------------- all of them

// One note for each tool that covers files of the install. The folders are the top ones that hold the files DOGGO Stack
// owns. A seeded file outside them, such as the project's memory, is the project's to check and format as it likes.
export function linterNotes(root: string, files: { path: string; class: string }[]): LinterNote[] {
  const folders = new Set(
    files.filter((file) => file.class === "managed" && file.path.includes("/")).map((file) => folderOf(file.path)),
  );
  const paths = [...new Set([...files.map((file) => file.path), MANIFEST_PATH])].filter((path) =>
    folders.has(folderOf(path)),
  );
  if (paths.length === 0) return [];
  return [biome, eslint, prettier].flatMap((look) => look({ root, paths }) ?? []);
}
