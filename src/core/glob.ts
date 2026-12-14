// Path patterns in the config: which files are tests, and which changes a person must see (TD-37).
//
// A small, fixed syntax, close to .gitignore:
//   *    any characters within one folder or file name
//   ?    one character within a name
//   **   as a whole part of the path: any number of folders, or, at the end, everything below
// A pattern with no slash matches a file name at any depth, as in .gitignore. One with a slash is matched from the
// project root. Anything else that could mean something, such as [ab], {a,b} or !, is refused, so that a pattern
// never quietly means less than it seems to.

// Why a pattern cannot be used, or null when it can.
export function globProblem(pattern: unknown): string | null {
  if (typeof pattern !== "string" || pattern.trim() === "") return "it is not a pattern";
  if (pattern.startsWith("/") || pattern.includes("\\") || pattern.includes("\0"))
    return "it must be a path inside the project, written with forward slashes";
  if (/[[\]{}!]/.test(pattern)) return "only *, ? and ** are understood in a pattern";
  // In .gitignore a trailing slash means a folder. Here a folder's files are matched with **.
  if (pattern.endsWith("/")) return `to match everything in a folder, write ${pattern}**`;
  const parts = pattern.split("/");
  if (parts.some((part) => part === "" || part === "." || part === ".."))
    return "it must be a plain path inside the project";
  if (parts.some((part) => part.includes("**") && part !== "**")) return "** must stand alone between slashes";
  return null;
}

const cache = new Map<string, RegExp>();

function toRegExp(pattern: string): RegExp {
  let source = "^";
  const parts = pattern.split("/");
  for (const [index, part] of parts.entries()) {
    const last = index === parts.length - 1;
    if (part === "**") {
      source += last ? ".+" : "(?:[^/]+/)*";
      continue;
    }
    source += part
      .replace(/[.+^$()|\\]/g, "\\$&")
      .replaceAll("*", "[^/]*")
      .replaceAll("?", "[^/]");
    if (!last) source += "/";
  }
  return new RegExp(`${source}$`);
}

// True when a project relative path, with forward slashes, matches the pattern. The pattern must be valid.
export function matchesGlob(path: string, pattern: string): boolean {
  let regexp = cache.get(pattern);
  if (!regexp) {
    regexp = toRegExp(pattern);
    cache.set(pattern, regexp);
  }
  const subject = pattern.includes("/") ? path : (path.split("/").at(-1) ?? path);
  return regexp.test(subject);
}

export const matchesAny = (path: string, patterns: readonly string[]) =>
  patterns.some((pattern) => matchesGlob(path, pattern));
