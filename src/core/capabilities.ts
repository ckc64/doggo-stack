// An agent's capability table against its installed version (S-031, TD-40 item 6). Doctor prints it, and an
// unattended run will check it before it starts (M3b).
import type { Capability } from "./adapter.ts";
import { compareVersions } from "./version.ts";

export type Standing = "has" | "missing" | "not-on-record";

export function standing(capability: Capability, installed: string): Standing {
  if (capability.since === null) return "not-on-record";
  return compareVersions(installed, capability.since) >= 0 ? "has" : "missing";
}
