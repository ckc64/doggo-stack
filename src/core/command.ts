// How a command of DOGGO Stack's is written wherever one is given (S-047, TD-54 item 11). The bare name is on no
// project's PATH, so a command names what runs it: the project's pinned runtime, or the package where there is none.
// This is the one place that holds either form, and a test keeps it so. The skills and the constitution write the
// short name, which the constitution defines.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const RUNTIME_PATH = ".doggo-stack/bin/doggo-stack.mjs";

const NAME = "doggo-stack";

// The project's pinned runtime, from the project's root. For what is written into a project, where it outlives the
// moment: anything printed goes through `cli` below.
export const pinned = (args: string): string => `node ${RUNTIME_PATH} ${args}`;

// The package, for a project with no runtime to run: at a version when the project is to have that one and no other.
export const npx = (args: string, version?: string): string =>
  `npx ${NAME}${version !== undefined && /^(latest|\d+\.\d+\.\d+(-[\w.-]+)?)$/.test(version) ? `@${version}` : ""} ${args}`;

// The folder of the project whose commands are given. The CLI sets it for each command it runs. With none set the
// pinned runtime is named, as it is in the hooks, which that runtime runs.
let project: string | null = null;
export function giveCommandsIn(root: string | null): void {
  project = root;
}

// A command as it runs in the project now, given what comes after the name, such as "gate approve". The runtime on
// disk decides, at the moment of asking: a command run by it, or by the package when it is not there.
export function cli(args: string): string {
  if (project === null || existsSync(join(project, RUNTIME_PATH))) return pinned(args);
  return npx(args, versionOnRecord(project));
}

// The version the manifest names, so that a project whose runtime is gone gets that one back. Read here as it is: a
// manifest that cannot be understood is for other code to report.
function versionOnRecord(root: string): string | undefined {
  try {
    const { runtime } = JSON.parse(readFileSync(join(root, ".doggo-stack/manifest.json"), "utf8")) as Record<
      string,
      unknown
    >;
    return typeof runtime === "string" ? runtime : undefined;
  } catch {
    return undefined;
  }
}

// A command inside a text, in its quotes.
const GIVEN = /(["`])(?:node \.doggo-stack\/bin\/doggo-stack\.mjs|npx doggo-stack)\S* (?:(?!\1).)*\1/g;

// The commands a text gives, each in its quotes, in order.
export const commandsIn = (text: string): string[] => [...text.matchAll(GIVEN)].map(([command]) => command);
export const givesCommand = (text: string): boolean => commandsIn(text).length > 0;

// Cuts a text to a length, and never inside a command it gives: that one is left out whole, with what follows it.
export function cutText(text: string, most: number): string {
  if (text.length <= most) return text;
  let end = Math.max(0, most - 3);
  for (const match of text.matchAll(GIVEN))
    if (match.index < end && match.index + match[0].length > end) end = match.index;
  return `${text.slice(0, end).trimEnd()}...`;
}

// The name a command gives itself in front of its own errors, as other programs do. Nobody is told to run it.
export const named = (args: string): string => `${NAME} ${args}`;
