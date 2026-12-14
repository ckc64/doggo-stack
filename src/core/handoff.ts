// The handoff note (S-025): what a session leaves the next one before its context is cleared, holding only what the
// files do not say. It lives in the local state, which only the CLI writes, and the digest shows it once (S-028).

export const HANDOFF_PATH = ".doggo-stack/local/HANDOFF.md";

// The most characters a note may hold, its first line included. It is read beside the digest, so it points to files
// rather than copying them (TD-50).
export const HANDOFF_LIMIT = 1200;

export interface HandoffParts {
  // The step under way, and where.
  step: string;
  // What the session found out that is written nowhere, when it found something.
  learned: string | null;
  // The first thing the next session should do.
  first: string;
}

export function handoffText(parts: HandoffParts, at: string): string {
  return [
    `Handoff note from the last session, written ${at}.`,
    `In progress: ${parts.step}`,
    ...(parts.learned === null ? [] : [`Learned: ${parts.learned}`]),
    `First: ${parts.first}`,
    "",
  ].join("\n");
}
