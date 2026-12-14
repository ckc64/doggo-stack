// Checks on the content DOGGO Stack installs: the constitution, the skills and the reviewer (S-021). Each takes text
// and returns what is wrong, so a test can run it on the real content and on a made up skill alike.
import { CORE_SCHEMA, load } from "js-yaml";
import { BRIEF_TOKENS } from "../../src/cli/commands/status.ts";
import { estimateTokens } from "../../src/core/gates.ts";

// The budgets of ARCHITECTURE section 9 and TD-14, in the gate's own estimate of tokens.
export const BUDGET = {
  constitution: 400,
  descriptions: 450,
  reviewer: 50,
  digest: BRIEF_TOKENS,
  alwaysLoaded: 1200,
  skillBody: 1500,
  skills: 6,
};

// The skills that run the workflow, and so declare their run modes (TD-34 item 3). `/doghouse` sets up and looks
// after the install, and runs no workflow.
export const WORKFLOW_SKILLS = ["unleash", "chew", "dig", "stay", "watchdog"];

const MODES = ["hitl", "unattended"];

export interface FrontMatter {
  data: Record<string, unknown>;
  body: string;
}

// A Markdown file's front matter and the text after it. A file without front matter has empty data.
export function frontMatter(text: string): FrontMatter {
  const found = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!found) return { data: {}, body: text };
  const data = load(found[1] ?? "", { schema: CORE_SCHEMA });
  return {
    data: typeof data === "object" && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
    body: text.slice(found[0].length),
  };
}

export const descriptionOf = (text: string) => {
  const description = frontMatter(text).data.description;
  return typeof description === "string" ? description : "";
};

// ---------------------------------------------------------------- the CLI's commands

export interface Surface {
  // Each command, with the subcommands and options its part of the help names.
  commands: Map<string, { subcommands: Set<string>; options: Set<string> }>;
}

// Reads the commands, subcommands and options from the CLI's help, which is the one list a person reads too.
export function cliSurface(usage: string): Surface {
  const commands: Surface["commands"] = new Map();
  let current: { subcommands: Set<string>; options: Set<string> } | null = null;
  let inCommands = false;
  for (const line of usage.split("\n")) {
    if (line === "Commands:") {
      inCommands = true;
      continue;
    }
    if (inCommands && /^\S/.test(line)) break;
    if (!inCommands) continue;
    const command = /^ {2}([a-z]+) {2,}/.exec(line);
    if (command) {
      current = { subcommands: new Set(), options: new Set() };
      commands.set(command[1] as string, current);
      continue;
    }
    if (!current) continue;
    const sub = /^ {16}([a-z]+)\b/.exec(line);
    if (sub) current.subcommands.add(sub[1] as string);
    for (const option of line.matchAll(/--[a-z][a-z-]*/g)) current.options.add(option[0]);
  }
  return { commands };
}

// Every command line the text names: in a code span or on a line of a code block, starting with `doggo-stack` or
// with the pinned runtime.
export function namedCommands(text: string): string[] {
  const lines: string[] = [];
  const start = /^(?:doggo-stack|node \.doggo-stack\/bin\/doggo-stack\.mjs)(?:\s|$)/;
  for (const span of text.matchAll(/`([^`\n]+)`/g)) if (start.test(span[1] as string)) lines.push(span[1] as string);
  for (const block of text.matchAll(/```[a-z]*\n([\s\S]*?)```/g))
    for (const line of (block[1] as string).split("\n")) if (start.test(line.trim())) lines.push(line.trim());
  return lines;
}

// What is wrong with each command the text names, against the CLI's help. Words in angle brackets, quoted words and
// values after an option are the reader's to fill in, and are not checked.
export function commandProblems(text: string, surface: Surface): string[] {
  const problems: string[] = [];
  for (const line of namedCommands(text)) {
    const words = line
      .replace(/^node \.doggo-stack\/bin\/doggo-stack\.mjs/, "doggo-stack")
      .replace(/"[^"]*"/g, "<value>")
      .split(/\s+/)
      .slice(1);
    const [name, ...rest] = words;
    if (name === undefined || name.startsWith("--")) continue; // `doggo-stack --help` and the bare name
    const command = surface.commands.get(name);
    if (!command) {
      problems.push(`"${line}": there is no command ${name}`);
      continue;
    }
    const first = rest[0];
    if (
      command.subcommands.size > 0 &&
      first !== undefined &&
      /^[a-z]+$/.test(first) &&
      !command.subcommands.has(first)
    )
      problems.push(`"${line}": ${name} has no subcommand ${first}`);
    for (const word of rest) {
      const option = /^--[a-z][a-z-]*/.exec(word)?.[0];
      if (option && !command.options.has(option)) problems.push(`"${line}": ${name} takes no option ${option}`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------- skills

// What is wrong with one skill: its body's size, and for a workflow skill its modes and its one Modes table, with no
// procedure of its own for a mode (TD-34 item 3, TD-41 item 3).
export function skillProblems(name: string, text: string): string[] {
  const problems: string[] = [];
  const { data, body } = frontMatter(text);
  if (estimateTokens(body) > BUDGET.skillBody)
    problems.push(`${name}: its body is ${estimateTokens(body)} tokens, over ${BUDGET.skillBody}`);
  const metadata = typeof data.metadata === "object" && data.metadata !== null ? data.metadata : {};
  const raw = (metadata as Record<string, unknown>).modes;
  const modes = typeof raw === "string" ? raw.split(/[\s,]+/).filter(Boolean) : [];
  const workflow = WORKFLOW_SKILLS.includes(name);
  if (!workflow && raw === undefined) return problems;
  if (modes.length === 0) {
    problems.push(`${name}: its front matter declares no run modes (metadata.modes)`);
    return problems;
  }
  for (const mode of modes) if (!MODES.includes(mode)) problems.push(`${name}: "${mode}" is not a run mode`);
  const headings = [...body.matchAll(/^#{1,6}\s+(.+)$/gm)].map((found) => (found[1] as string).trim());
  const tables = headings.filter((heading) => heading === "Modes");
  if (tables.length !== 1) problems.push(`${name}: it has ${tables.length} Modes sections, where it needs one`);
  else {
    const at = /^#{1,6}\s+Modes\s*$/m.exec(body)?.index ?? 0;
    const section = body.slice(at).split(/\n#{1,6}\s/)[0] ?? "";
    const header = section.split("\n").find((line) => line.startsWith("|")) ?? "";
    for (const mode of modes)
      if (!header.includes(mode)) problems.push(`${name}: its Modes table has no column for ${mode}`);
  }
  for (const heading of headings)
    if (heading !== "Modes" && /\b(hitl|unattended|human in the loop)\b/i.test(heading))
      problems.push(`${name}: "${heading}" is a procedure for one mode. A skill has one procedure`);
  return problems;
}

// ---------------------------------------------------------------- what is always loaded

// The tokens loaded in every session: the constitution, each skill's description, the reviewer's description, and
// the digest at its budget, since `status --brief` keeps itself within it (S-018).
export function alwaysLoaded(content: Record<string, string>) {
  const constitution = estimateTokens(content["rules/doggo-stack.md"] ?? "");
  const skills = Object.keys(content).filter((key) => /^skills\/[^/]+\/SKILL\.md$/.test(key));
  const descriptions = skills.reduce((sum, key) => sum + estimateTokens(descriptionOf(content[key] ?? "")), 0);
  const agents = Object.keys(content).filter((key) => /^agents\/[^/]+\.md$/.test(key));
  const reviewers = agents.map((key) => ({ key, tokens: estimateTokens(descriptionOf(content[key] ?? "")) }));
  const reviewer = reviewers.reduce((sum, item) => sum + item.tokens, 0);
  return {
    constitution,
    skills: skills.length,
    descriptions,
    reviewers,
    total: constitution + descriptions + reviewer + BUDGET.digest,
  };
}

// ---------------------------------------------------------------- rules said once

// The constitution's sentences, from its bullets and paragraphs, without Markdown marks.
export function sentences(text: string): string[] {
  return frontMatter(text)
    .body.split("\n")
    .filter((line) => !/^#/.test(line))
    .map((line) => line.replace(/^\s*[-*]\s+/, ""))
    .join(" ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter((sentence) => sentence.length >= 24);
}

// The constitution's sentences that a skill says again.
export function repeated(constitution: string, skill: string): string[] {
  const flat = skill.replace(/\s+/g, " ");
  return sentences(constitution).filter((sentence) => flat.includes(sentence));
}
