// The bytes of the runtime: the one bundled file that `init` copies into a project (TD-06).
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUNTIME_PATH } from "./command.ts";

declare const __DOGGO_STACK_VERSION__: string | undefined;

// Whether this is the bundled file, and not the source run directly, as the tests do.
export const bundled = (): boolean => typeof __DOGGO_STACK_VERSION__ === "string";

// Whether the copy that is running is some project's pinned runtime, wherever it is started: by where the file is, or
// by the path it was started by when that is a link.
export const isPinned = (): boolean =>
  bundled() &&
  [fileURLToPath(import.meta.url), process.argv[1] ?? ""].some((path) =>
    path.replaceAll("\\", "/").endsWith(`/${RUNTIME_PATH}`),
  );

// Whether the copy that is running is the project's own pinned runtime, which holds no version but its own.
export function runsPinned(root: string): boolean {
  if (!bundled()) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(join(root, RUNTIME_PATH));
  } catch {
    return false;
  }
}

export function runtimeBytes(): Uint8Array {
  // Bundled, this module is part of the runtime file, so the file that is running is the one to copy.
  if (bundled()) return readFileSync(fileURLToPath(import.meta.url));
  // Run from source, as the tests do, the built bundle stands in.
  return readFileSync(fileURLToPath(new URL("../../dist/doggo-stack.mjs", import.meta.url)));
}
