// The commit an unattended run makes once a story is Done (S-040), checked after the fact (S-041, TD-35 item 6). The
// CLI only reads git (TD-28): it never makes, undoes or rewrites a commit itself. It reads what the commit holds,
// whether the tree is clean after it, and whether the content is what Done verified, and says what a person does when
// it is not.
import { cli } from "./command.ts";
import { gitRead, uncommitted } from "./detect.ts";
import { takeFingerprint } from "./fingerprint.ts";
import { matchesAny } from "./glob.ts";
import type { AwaitedCommit } from "./loop.ts";

// How the story's commit stands: not made yet, made as it should be, or something a person has to put right.
export type CommitCheck = { state: "due" } | { state: "made" } | { state: "failed"; reason: string; todo: string };

// How many files a message names before it counts the rest.
const NAMED = 10;

const listing = (paths: string[]) =>
  paths.slice(0, NAMED).join(", ") + (paths.length > NAMED ? `, and ${paths.length - NAMED} more` : "");

const unblock = (story: string) => `Then unblock ${story} in a terminal with "${cli(`story unblock ${story}`)}".`;

// The files that look like secrets among the paths given, by the patterns of `paths.secrets`.
export const secretsAmong = (paths: string[], secrets: readonly string[]) =>
  paths.filter((path) => matchesAny(path, secrets));

// The secrets message: which files, and that they match the setting.
const holding = (paths: string[]) =>
  `${listing(paths)}, which ${paths.length === 1 ? "matches" : "match"} paths.secrets`;

// Checks the commit the run awaits, from git and the fingerprint. It writes nothing.
export function checkCommit(root: string, awaited: AwaitedCommit, secrets: readonly string[]): CommitCheck {
  const { story } = awaited;
  const head = gitRead(root, ["rev-parse", "HEAD"]);
  const changed = uncommitted(root);
  if (head === null || changed === null)
    return {
      state: "failed",
      reason: `git could not say what was committed after ${story} was Done`,
      todo: `A person checks that "git status" and "git log" work here, and looks at the work. ${unblock(story)}`,
    };
  if (head === awaited.head) {
    // Not committed yet. A file that looks like a secret stops the commit before it is made.
    const secret = secretsAmong(changed, secrets);
    if (secret.length > 0)
      return {
        state: "failed",
        reason: `${story}'s work holds ${holding(secret)}, so the run does not commit it`,
        todo: `A person takes ${secret.length === 1 ? "it" : "them"} out of the work, or out of paths.secrets in .doggo-stack/config.json when ${secret.length === 1 ? "it holds" : "they hold"} no secret, and commits the work. ${unblock(story)}`,
      };
    if (changed.length > 0) return { state: "due" };
  } else {
    const range = gitRead(root, ["-c", "core.quotepath=false", "diff", "--name-only", "-z", awaited.head, "HEAD"]);
    const committed = range === null ? [] : range.split("\0").filter((path) => path !== "");
    const undo = `Nothing was pushed. A person can undo the commit with "git reset --soft ${awaited.head.slice(0, 12)}", which keeps the work in the tree`;
    const secret = secretsAmong(committed, secrets);
    if (secret.length > 0)
      return {
        state: "failed",
        reason: `the commit of ${story} holds ${holding(secret)}`,
        todo: `${undo}, then take ${secret.length === 1 ? "it" : "them"} out, and commit again. ${unblock(story)}`,
      };
    // One commit on top of the one the run was on at Done: not an amended commit, nor two, however the command that
    // made it was written (S-065). A commit on another branch that points at the same commit is the guard's to refuse,
    // which it does for a change of branch on the commit's line.
    const parent = gitRead(root, ["rev-parse", "--verify", "-q", "HEAD^"]);
    if (parent !== awaited.head)
      return {
        state: "failed",
        reason: `the commit of ${story} is not one new commit on top of ${awaited.head.slice(0, 12)}, the commit the run was on when ${story} was Done: it was amended, or is more than one`,
        todo: `Nothing was pushed. A person compares "git log" with ${awaited.head.slice(0, 12)}, and puts ${story}'s work in one commit on top of it. ${unblock(story)}`,
      };
    if (changed.length > 0)
      return {
        state: "failed",
        reason: `after the commit of ${story} the working tree still has changes, so the commit does not hold all that Done verified: ${listing(changed)}`,
        todo: `${undo}. A person looks at what changed after Done, and commits what was verified. ${unblock(story)}`,
      };
  }
  const now = takeFingerprint(root).fingerprint;
  if (now !== awaited.fingerprint)
    return {
      state: "failed",
      reason: `the content after the commit of ${story} is not the content its Done record verified: the fingerprint is ${now}, and Done recorded ${awaited.fingerprint}`,
      todo: `${head === awaited.head ? "Nothing was committed." : `Nothing was pushed. A person can undo the commit with "git reset --soft ${awaited.head.slice(0, 12)}", which keeps the work in the tree.`} A person looks at what changed after Done. ${unblock(story)}`,
    };
  return { state: "made" };
}

// The commit HEAD is on now, for the run to check the commit made after Done against. Null when git cannot say.
export const headCommit = (root: string) => gitRead(root, ["rev-parse", "HEAD"]);
