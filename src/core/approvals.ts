// The approved gate settings, in .doggo-stack/approvals.json (TD-36, TD-37 item 1, TD-46 item 3).
// Only the CLI writes this file, and only after a person confirms at a terminal. It is committed, so the approval
// travels with the repo. It keeps the approved gates themselves, not only their hash, so that a later change can be
// shown as a difference before anyone approves it.
import { cli } from "./command.ts";
import type { Gate } from "./config.ts";
import { readProjectFile } from "./fsx.ts";
import { hashContent } from "./hash.ts";
import { CarryError, carried, schemaOf } from "./schema.ts";

export const APPROVALS_PATH = ".doggo-stack/approvals.json";
export const APPROVALS_SCHEMA = schemaOf("approvals");

export interface GateApproval {
  hash: string;
  // The day of the approval, as YYYY-MM-DD.
  date: string;
  gates: Gate[];
}

export class ApprovalsError extends Error {
  readonly why: string;
  constructor(why: string) {
    super(
      `${APPROVALS_PATH} cannot be read (${why}). Approve the gates again with "${cli("gate approve")}" in a terminal.`,
    );
    this.name = "ApprovalsError";
    this.why = why;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// What a gate approval binds (TD-36): the gates in their order, each with its name, command and time limit, and the
// command that runs some test files where a gate has one. A gate without it hashes as it did before it existed.
export function gatesHash(gates: Gate[]): string {
  return hashContent(
    JSON.stringify(
      gates.map(({ name, command, timeoutMinutes, files }) =>
        files === undefined ? { name, command, timeoutMinutes } : { name, command, timeoutMinutes, files },
      ),
    ),
  );
}

const isGate = (value: unknown): value is Gate =>
  isObject(value) &&
  ["command,name,timeoutMinutes", "command,files,name,timeoutMinutes"].includes(Object.keys(value).sort().join(",")) &&
  typeof value.name === "string" &&
  typeof value.command === "string" &&
  Number.isInteger(value.timeoutMinutes) &&
  (value.files === undefined || typeof value.files === "string");

// Reads the text of the file, one of an older schema as this version would have written it. Null when it records no
// approval of the gates.
export function parseApprovals(text: string): GateApproval | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApprovalsError("it is not valid JSON");
  }
  try {
    if (isObject(data)) data = carried("approvals", data);
  } catch (error) {
    if (error instanceof CarryError) throw new ApprovalsError(error.message);
    throw error;
  }
  if (!isObject(data) || data.schema !== APPROVALS_SCHEMA)
    throw new ApprovalsError("it has no schema this DOGGO Stack reads");
  if (Object.keys(data).some((key) => key !== "schema" && key !== "gates"))
    throw new ApprovalsError("it holds something DOGGO Stack did not write");
  const record = data.gates;
  if (record === undefined || record === null) return null;
  if (
    !isObject(record) ||
    typeof record.hash !== "string" ||
    typeof record.date !== "string" ||
    !Array.isArray(record.gates) ||
    !record.gates.every(isGate)
  )
    throw new ApprovalsError("its record of the gates is not complete");
  // A record that does not match itself was edited by hand, or damaged. It approves nothing.
  if (gatesHash(record.gates) !== record.hash) throw new ApprovalsError("its hash does not match the gates it lists");
  return { hash: record.hash, date: record.date, gates: record.gates };
}

// The file's text, as read, and the approval it holds. Both null when there is no file.
export function readApprovals(root: string): { text: string | null; gates: GateApproval | null } {
  const file = readProjectFile(root, APPROVALS_PATH);
  if (!file) return { text: null, gates: null };
  const text = file.content.toString("utf8");
  return { text, gates: parseApprovals(text) };
}

export const approvalsText = (approval: GateApproval | null) =>
  `${JSON.stringify({ schema: APPROVALS_SCHEMA, gates: approval }, null, 2)}\n`;
