// Reads from disk what Done judges (S-015): the content now, each piece of evidence, and the changes a person must
// see. `story done` judges it to close a story, and the router to say what the story needs next (S-016).
import { readApprovals } from "./approvals.ts";
import type { DoneInput, ProtectedPaths } from "./closing.ts";
import { protectedChanges } from "./closing.ts";
import { readConfig } from "./config.ts";
import { type Bindings, type Checkpoint, readEvidence } from "./evidence.ts";
import { type Fingerprint, takeFingerprint } from "./fingerprint.ts";
import { readManifest } from "./manifest.ts";
import { type Story, specHash } from "./story.ts";

// DOGGO Stack's own files and the agent's settings are protected whatever the config says (TD-35 item 5,
// TD-47 item 63). Its own files are those under .doggo-stack/ and every file the install wrote or added to.
// `agentSettings` are the settings files the adapters name.
export function readProtectedPaths(root: string, agentSettings: readonly string[]): ProtectedPaths {
  const { paths } = readConfig(root);
  const manifest = readManifest(root);
  return {
    tests: paths.tests,
    sensitive: paths.sensitive,
    own: [".doggo-stack/**", ...agentSettings],
    ownFiles: new Set(manifest?.entries.map((entry) => entry.path) ?? []),
  };
}

export interface ReadDone {
  input: DoneInput;
  now: Fingerprint;
  bindings: Bindings;
}

// What Done judges for a started story. `gates` is the hash of the gate settings in the config. With `useCache`
// false every file is read, as `story done` does (TD-47 item 67).
export function readDoneInput(
  root: string,
  story: Story,
  start: NonNullable<Checkpoint["start"]>,
  gates: string,
  agentSettings: readonly string[],
  options: { useCache?: boolean } = {},
): ReadDone {
  const now = takeFingerprint(root, { useCache: options.useCache });
  const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story) };
  const read = (kind: string) => readEvidence(root, story.id, kind, bindings);
  const input: DoneInput = {
    story,
    files: now.files,
    approvedGates: readApprovals(root).gates?.hash ?? null,
    gate: read("gate"),
    red: read("red"),
    verify: read("verify"),
    signoff: read("signoff"),
    review: read("review"),
    changes: protectedChanges(start.files, now.files, readProtectedPaths(root, agentSettings)),
    startedAgain: start.again === true,
  };
  return { input, now, bindings };
}
