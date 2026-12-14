// The content DOGGO Stack installs: rules and skills, as plain text keyed by path.
// The build embeds it in the bundle. Run from source, as the tests do, it is read from the content folder.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

declare const __DOGGO_STACK_CONTENT__: Record<string, string> | undefined;

export function loadContent(): Record<string, string> {
  if (typeof __DOGGO_STACK_CONTENT__ === "object") return __DOGGO_STACK_CONTENT__;
  const dir = fileURLToPath(new URL("../../content/", import.meta.url));
  const files: Record<string, string> = {};
  const entries = readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  for (const path of entries) {
    const key = relative(dir, path).split(sep).join("/");
    // The README at the top is about the folder. It is not installed.
    if (key !== "README.md") files[key] = readFileSync(path, "utf8");
  }
  return files;
}
