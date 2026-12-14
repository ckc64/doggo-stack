// How a command of DOGGO Stack's reads where it is printed, for the tests of S-047.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Written out here, and not taken from the code under test.
export const PINNED = "node .doggo-stack/bin/doggo-stack.mjs";
export const NPX = "npx doggo-stack";

const NAMES = "init|uninstall|doctor|story|gate|next|status|loop|handoff|hook|update";
// The tool's name with a command, an option or a placeholder after it, and whatever it is run with before it.
const MENTION = new RegExp(
  String.raw`(node (?:\./)?\.doggo-stack/bin/doggo-stack\.mjs|npx doggo-stack(?:@[^\s"'` +
    "`" +
    String.raw`]+)?|(?<![\w./@-])doggo-stack) (?=(?:${NAMES})\b|--|<|\$\{)`,
  "g",
);
// The name a command gives itself in front of its own errors. Nobody is told to run it.
const LABEL = /^doggo-stack(?: (?:--)?[a-z]+)+: /;

export interface Printed {
  form: "pinned" | "npx" | "bare";
  // The whole command, as it is printed.
  command: string;
}

// Every command the text names, in order, leaving out the name in front of an error.
export function printedCommands(text: string): Printed[] {
  const found: Printed[] = [];
  for (const line of text.split("\n")) {
    for (const match of line.matchAll(MENTION)) {
      const lead = match[1] as string;
      const at = match.index;
      if (at === 0 && LABEL.test(line)) continue;
      const before = line[at - 1] ?? "";
      const rest = line.slice(at);
      const close = before === '"' || before === "`" ? rest.indexOf(before) : -1;
      const command = close >= 0 ? rest.slice(0, close) : rest.replace(/\.$/, "");
      found.push({ form: lead === PINNED ? "pinned" : lead.startsWith("npx") ? "npx" : "bare", command });
    }
  }
  return found;
}

// ---------------------------------------------------------------- the source

const src = fileURLToPath(new URL("../../src/", import.meta.url));

export interface Source {
  path: string;
  text: string;
}

export const sources = (): Source[] =>
  readdirSync(src, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => ({ path: relative(src, path).split(sep).join("/"), text: readFileSync(path, "utf8") }));

// `named` gives the name in front of an error, so it opens a text. After anything else it would be a command.
const LABEL_AS_COMMAND = /(?:[^`(]|\\`)\$\{named\(/;

// The runtime's path put together by hand, and the name at the end of a string that goes on in the next.
const IN_PARTS = /\bnode (?:\.\/)?\$\{|doggo-stack(?:\.mjs)? ["'`]/;

// The same name kept under another first, as in `const LABEL = named("next")`. It may open a text, and be handed to
// what reads the options, which opens its errors with it.
const KEPT = /\bconst (\w+) = named\(/g;
const keptAsCommand = (name: string, code: string): boolean => {
  const rest = code
    .replaceAll(`const ${name} = named(`, "")
    .replaceAll(`readOptions(${name},`, "")
    .replace(new RegExp(String.raw`(?<!\\)\`\$\{${name}\}: `, "g"), "");
  return new RegExp(String.raw`\b${name}\b`).test(rest);
};

// The lines of a source file that write a command out by hand, comments left out.
export function handWritten(text: string): string[] {
  const result: string[] = [];
  const kept = [...text.matchAll(KEPT)].map((match) => match[1] as string);
  text.split("\n").forEach((line, index) => {
    const code = line.replace(/(^|\s)\/\/ .*$/, "");
    if (
      code.match(MENTION) ||
      LABEL_AS_COMMAND.test(code) ||
      IN_PARTS.test(code) ||
      kept.some((name) => keptAsCommand(name, code))
    )
      result.push(`${index + 1}: ${code.trim()}`);
  });
  return result;
}
