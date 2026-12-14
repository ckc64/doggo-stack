// What an update carries over: DOGGO Stack's own committed files, the manifest and the approved gates, when an older
// version wrote them in a shape of its own (S-051). Each is copied as it was, into the local folder, before it is
// changed. The config is the project's, so it is read in its older shape and never rewritten.
import { APPROVALS_PATH, APPROVALS_SCHEMA, ApprovalsError, approvalsText, parseApprovals } from "./approvals.ts";
import { backupPath } from "./evidence.ts";
import { type FileChange, readProjectFile, UnsafePathError } from "./fsx.ts";
import { MANIFEST_PATH, MANIFEST_SCHEMA } from "./manifest.ts";
import type { Plan, PlanItem } from "./plan.ts";
import { isOlder } from "./schema.ts";

// The schema a file says it has, or null when it does not read as a record.
function schemaIn(text: string): unknown {
  try {
    return (JSON.parse(text) as { schema?: unknown } | null)?.schema;
  } catch {
    return null;
  }
}

// The plan with what is to be carried over added to it. Planning only reads. Throws ApprovalsError when the approved
// gates cannot be read, where this version has a newer schema for them: a manifest that cannot be read has no plan.
export function withMigrations(root: string, plan: Plan): Plan {
  const items: PlanItem[] = [];
  const writes: FileChange[] = [];
  const add = (path: string, from: number, to: number, before: Buffer) => {
    const backup = backupPath(path, from);
    const note = `from schema ${from} to ${to}; a copy of it as it is goes to ${backup} first`;
    items.push({ action: "migrate", path, class: "state", adapter: "", note });
    writes.push({ path: backup, content: before });
  };

  // The update writes the manifest itself, after every other file.
  const manifest = readProjectFile(root, MANIFEST_PATH)?.content;
  const was = manifest && schemaIn(manifest.toString("utf8"));
  if (manifest && isOlder("manifest", was)) add(MANIFEST_PATH, was, MANIFEST_SCHEMA, manifest);

  // With no step to take, approved gates that cannot be read are no business of an update's.
  const approved = APPROVALS_SCHEMA > 1 ? readApproved(root) : undefined;
  if (approved) {
    const text = approved.toString("utf8");
    const from = schemaIn(text);
    if (from !== APPROVALS_SCHEMA) {
      // Of any schema but an older one, this says what is wrong with it.
      const gates = parseApprovals(text);
      add(APPROVALS_PATH, from as number, APPROVALS_SCHEMA, approved);
      writes.push({ path: APPROVALS_PATH, content: approvalsText(gates), expect: approved });
    }
  }
  if (items.length === 0) return plan;
  return {
    ...plan,
    items: [...plan.items, ...items],
    tx: { ...plan.tx, writes: [...writes, ...(plan.tx.writes ?? [])] },
    changes: true,
  };
}

function readApproved(root: string): Buffer | undefined {
  try {
    return readProjectFile(root, APPROVALS_PATH)?.content;
  } catch (error) {
    if (error instanceof UnsafePathError) throw new ApprovalsError(error.why);
    throw error;
  }
}
