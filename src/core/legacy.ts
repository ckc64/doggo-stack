// An install made before this tool was renamed (TD-48). It was called CKForge and kept its files in `.ckforge`.
// No version of it was ever published, so nothing is migrated. Such an install carries its own pinned runtime, and
// that runtime takes it out again (TD-06).
import { existsSync } from "node:fs";
import { join } from "node:path";

const FOLDER = ".ckforge";

// What a person runs, from the project's top folder, to take the earlier install out.
export const LEGACY_UNINSTALL = "node .ckforge/bin/ckforge.mjs uninstall";

// Worded as a finding: no full stop at the end, because the reader adds what to do next.
export const LEGACY_FOUND = `an install of CKForge, this tool's name before DOGGO Stack, is in ${FOLDER}`;
export const LEGACY_NEXT = `Take it out with its own runtime: "${LEGACY_UNINSTALL}".`;

// Every install under the earlier name kept its runtime, config and manifest in that folder, so the folder tells.
export function legacyInstall(root: string): boolean {
  return existsSync(join(root, FOLDER));
}
