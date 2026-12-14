// An install made by a DOGGO Stack that shipped other things than this one, for the tests of what an update takes out
// (S-050). It goes in the way `init` puts one in, with that version's own list of files and entries.
import assert from "node:assert/strict";
import { shippedOps } from "../../src/cli/commands/shared.ts";
import type { TaggedOp } from "../../src/core/adapter.ts";
import { withProject } from "../../src/core/fsx.ts";
import { commit, type Manifest } from "../../src/core/manifest.ts";
import { planInstall } from "../../src/core/plan.ts";
import { writeFiles } from "./fixtures.ts";
import { AGENTS, IGNORE, RULE, RUNTIME, read, readManifestFile, SETTINGS, SKILL } from "./install.ts";
import { OLDER, olderRuntime, writeManifest } from "./older.ts";

export const OLD_SKILL = ".claude/skills/old-trick/SKILL.md";
export const OLD_REFERENCE = ".claude/skills/old-trick/references/how.md";
export const OLD_RULE = ".claude/rules/old-rule.md";
export const OLD_DENY = "Bash(old-tool *)";
export const OLD_ASK = "Bash(old-ask *)";
export const OLD_EVENT = "SubagentStop";
export const OLD_MATCHER = "Bash";

const ADAPTER = "claude-code";
const file = (path: string, content: string): TaggedOp => ({
  kind: "file",
  path,
  class: "managed",
  content,
  note: "",
  adapter: ADAPTER,
});
export const ruleOp = (list: string, text: string): TaggedOp => ({
  kind: "merge",
  path: SETTINGS,
  id: `permission:${list}:${text}`,
  note: "a rule",
  op: { format: "json-array-entry", pointer: ["permissions", list], value: text, marker: JSON.stringify(text) },
  adapter: ADAPTER,
});
export const hookOp = (id: string, event: string, value: object = {}): TaggedOp => ({
  kind: "merge",
  path: SETTINGS,
  id,
  note: "one hook entry",
  op: {
    format: "json-array-entry",
    pointer: ["hooks", event],
    value: {
      ...value,
      hooks: [{ type: "command", command: `node "$CLAUDE_PROJECT_DIR/${RUNTIME}" hook ${ADAPTER} ${event}` }],
    },
    marker: RUNTIME,
  },
  adapter: ADAPTER,
});

// What the older version shipped, from what this one does: every kind of difference there is in managed
// files and entries: some that this one does not have, some that only this one has, and some that each has in its own
// form.
export function olderOps(ops: TaggedOp[]): TaggedOp[] {
  const isRule = (op: TaggedOp, list: string) => op.kind === "merge" && op.id.startsWith(`permission:${list}:`);
  const firstDeny = ops.findIndex((op) => isRule(op, "deny"));
  const asks = ops.filter((op) => isRule(op, "ask"));
  const newer = new Set<TaggedOp | undefined>([
    ops.find((op) => op.path === AGENTS[0]),
    ops.find((op) => op.kind === "merge" && op.id === "hook:session.start"),
    asks[2],
    asks.at(-1),
  ]);
  assert.equal(newer.size, 4);
  assert.ok(!newer.has(undefined) && firstDeny > 0);
  return ops.flatMap((op, index): TaggedOp[] => {
    const before = index === firstDeny ? [hookOp("hook:old", OLD_EVENT), ruleOp("deny", OLD_DENY)] : [];
    if (newer.has(op)) return before;
    if (op === asks[0]) before.push(ruleOp("ask", OLD_ASK));
    if (op.path === RUNTIME && op.kind === "file") return [...before, { ...op, content: olderRuntime() }];
    if (op.path === SKILL && op.kind === "file")
      return [file(OLD_SKILL, "old\n"), file(OLD_REFERENCE, "how\n"), { ...op, content: "Older.\n" }];
    if (op.path === RULE) return [op, file(OLD_RULE, "An old rule.\n")];
    if (op.kind === "merge" && op.id === "hook:tool.before")
      return [...before, hookOp(op.id, "PreToolUse", { matcher: OLD_MATCHER })];
    if (op.kind === "merge" && op.op.format === "block")
      return [...before, { ...op, op: { ...op.op, lines: [".doggo-stack/old/", ...op.op.lines] } }];
    return [...before, op];
  });
}

// Installs what `change` makes of this version's list into the project, as that older version would have.
export function installOlder(root: string, change: (ops: TaggedOp[]) => TaggedOp[] = olderOps): void {
  withProject(root, "init", () => {
    const plan = planInstall(root, change(shippedOps(root)), null);
    assert.deepEqual(plan.collisions, []);
    commit(root, "init", plan.tx, plan.manifest);
  });
  writeManifest(root, { ...readManifestFile(root), runtime: OLDER });
}

// The comment line of the .gitignore block as it was before S-047, in the file and on record.
export function oldWords(root: string): void {
  const now = /removed by "[^"]+"/;
  const then = 'removed by "doggo-stack uninstall"';
  writeFiles(root, { [IGNORE]: read(root, IGNORE).replace(now, then) });
  const manifest: Manifest = readManifestFile(root);
  for (const entry of manifest.entries)
    if (entry.class === "merged" && entry.path === IGNORE)
      for (const part of entry.parts) part.text = part.text.replace(now, then);
  writeManifest(root, manifest);
}
