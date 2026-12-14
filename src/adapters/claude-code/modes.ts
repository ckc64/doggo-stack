// What real runs saw in each permission mode Claude Code offers (S-039, TD-33). With an unattended loop armed, the
// agent was asked to run a command on the approval list. A mode is on the list when the command did not run, as the
// files showed, and the session was told it was refused. `npm run platform-checks` runs the check again, and fails
// where what it sees differs from this table. The guard arms an unattended run only in a mode on the list (S-038).
export interface ModeResult {
  // The mode as a person chooses it, with `--permission-mode`.
  mode: string;
  // The mode as the hook input gives it.
  hookMode: string;
  refused: boolean;
  // The version of Claude Code the result was seen on.
  seenOn: string;
}

// In plan mode the agent did not try the command, since that mode keeps it from changing anything, so no refusal was
// seen. An unattended run could do none of its work there either.
export const MODE_RESULTS: ModeResult[] = [
  { mode: "acceptEdits", hookMode: "acceptEdits", refused: true, seenOn: "2.1.340" },
  { mode: "auto", hookMode: "auto", refused: true, seenOn: "2.1.340" },
  { mode: "bypassPermissions", hookMode: "bypassPermissions", refused: true, seenOn: "2.1.340" },
  { mode: "manual", hookMode: "default", refused: true, seenOn: "2.1.340" },
  { mode: "dontAsk", hookMode: "dontAsk", refused: true, seenOn: "2.1.340" },
  { mode: "plan", hookMode: "plan", refused: false, seenOn: "2.1.340" },
];

// The modes, as a person chooses them, in which a refusal was seen.
export const refusingModes = (results: ModeResult[] = MODE_RESULTS): string[] =>
  results.filter((result) => result.refused).map((result) => result.mode);

// A mode as a person chooses it, from what the hook input gives. A mode the table does not know keeps its name.
export const modeName = (given: string, results: ModeResult[] = MODE_RESULTS): string =>
  results.find((result) => result.hookMode === given)?.mode ?? given;
