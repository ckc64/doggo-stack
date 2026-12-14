// The shapes of DOGGO Stack's own files over time, and the steps from each to the next (S-051, TD-54 item 33).
//
// Every file is at schema 1 today, so there are no steps yet. A change of shape that an older runtime could not read,
// or of what a setting means, adds one step to the table, and that raises the schema. A step gets the file as the
// schema before it had it, and gives it as the next one has it. What comes out is checked as a file of this version
// is, so a step may throw, and need not check everything. Every approval of a story holds the hash of the gates, so a
// step for the config or the approved gates keeps that hash, or every story has to be approved again.
//
// The local records, such as evidence, have no steps: an older one is out of date, and is made again.

export type Plain = Record<string, unknown>;

interface Step {
  carry: (data: Plain) => Plain;
}

// A setting that means something else from this schema on. The config is the project's and is not rewritten, so `carry`
// reads the value in its older meaning, and `says` tells the person what has changed.
export interface Changed {
  // Its dotted name in the older schema, such as "loop.maxMinutes".
  setting: string;
  says: string;
}

type Kind = "manifest" | "approvals" | "config";

const MIGRATIONS: Record<Kind, (Step & { changed?: Changed[] })[]> = {
  manifest: [],
  approvals: [],
  config: [],
};

// The schema this version writes.
export const schemaOf = (kind: Kind): number => MIGRATIONS[kind].length + 1;

export const isOlder = (kind: Kind, schema: unknown): schema is number =>
  Number.isInteger(schema) && (schema as number) >= 1 && (schema as number) < schemaOf(kind);

// A step that could not be taken. `message` goes in the brackets of the file's own error.
export class CarryError extends Error {}

const step = (kind: Kind, schema: number) => MIGRATIONS[kind][schema - 1] as Step & { changed?: Changed[] };

function carryOne(kind: Kind, data: Plain, schema: number): Plain {
  try {
    return { ...step(kind, schema).carry(data), schema: schema + 1 };
  } catch (error) {
    throw new CarryError(
      `it could not be brought from schema ${schema} to ${schema + 1}: ${error instanceof Error ? error.message : error}`,
    );
  }
}

// The file's data as this version has it. Data of no older schema is given back as it is.
export function carried(kind: Kind, data: Plain): Plain {
  let now = data;
  while (isOlder(kind, now.schema)) now = carryOne(kind, now, now.schema);
  return now;
}

const holds = (data: unknown, setting: string): boolean => {
  let at = data;
  for (const name of setting.split(".")) {
    if (typeof at !== "object" || at === null || !Object.hasOwn(at, name)) return false;
    at = (at as Plain)[name];
  }
  return true;
};

// The settings a config of an older schema holds that mean something else now.
export function changedSettings(data: Plain): Changed[] {
  const found: Changed[] = [];
  let now = data;
  while (isOlder("config", now.schema)) {
    const { schema } = now;
    found.push(...(step("config", schema).changed ?? []).filter(({ setting }) => holds(now, setting)));
    now = carryOne("config", now, schema);
  }
  return found;
}
