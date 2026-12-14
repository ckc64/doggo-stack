// What an install consists of: the content bundle handed to adapters, and the files core itself owns.
import type { Adapter, Bundle, FileOp, TaggedOp } from "./adapter.ts";
import { RUNTIME_PATH } from "./command.ts";
import { type Policy, permissionsOf } from "./policy.ts";

// The adapter id recorded for what core installs itself.
export const CORE = "core";
export { RUNTIME_PATH };
export const CONFIG_PATH = ".doggo-stack/config.json";
// State that belongs to one machine: the lock, the journal and, later, checkpoints. Never committed.
export const LOCAL_STATE = ".doggo-stack/local/";

// The smallest config: every setting has its default, and there are no gates. `init` writes one made for the
// project instead, with the gates it proposes and the workspace it chose (S-011).
export const CONFIG_SEED = `${JSON.stringify({ schema: 1 }, null, 2)}\n`;

// The memory files `init` seeds in `<workspace>/memory/`, from the templates in content (ARCHITECTURE section 8, S-022).
// They are seeded: written once, then the project's.
export const MEMORY_FILES = ["PROJECT.md", "DECISIONS.md", "LEARNINGS.md"];
const MEMORY_NOTES: Record<string, string> = {
  "PROJECT.md": "the project's memory: what it is, its stack, commands and conventions",
  "DECISIONS.md": "the project's decisions, each with its date and reason",
  "LEARNINGS.md": "lessons learned on this project, kept short",
};

// Sorts shipped content into rules, skills and subagents. Keys look like "rules/<name>.md", "skills/<name>/<file>"
// and "agents/<name>.md". The memory templates are core's, and seeded by `memoryOps`.
export function buildBundle(content: Record<string, string>): Bundle {
  const bundle: Bundle = {
    runtime: RUNTIME_PATH,
    rules: [],
    skills: [],
    agents: [],
    hooks: ["session.start", "tool.before", "turn.stop"],
    permissions: null,
  };
  for (const key of Object.keys(content).sort()) {
    const text = content[key] ?? "";
    const [kind, name = "", ...rest] = key.split("/");
    if (kind === "rules" && rest.length === 0) bundle.rules.push({ name: name.replace(/\.md$/, ""), content: text });
    else if (kind === "agents" && rest.length === 0)
      bundle.agents.push({ name: name.replace(/\.md$/, ""), content: text });
    else if (kind === "skills" && rest.length > 0) {
      let skill = bundle.skills.find((item) => item.name === name);
      if (!skill) {
        skill = { name, files: [] };
        bundle.skills.push(skill);
      }
      skill.files.push({ path: rest.join("/"), content: text });
    }
  }
  return bundle;
}

export function coreOps(runtime: Uint8Array, config: string = CONFIG_SEED): FileOp[] {
  return [
    {
      kind: "file",
      path: RUNTIME_PATH,
      class: "managed",
      content: runtime,
      mode: 0o755,
      note: "the DOGGO Stack runtime that hooks call, pinned to this version",
    },
    { kind: "file", path: CONFIG_PATH, class: "seeded", content: config, note: "project settings for DOGGO Stack" },
    {
      kind: "merge",
      path: ".gitignore",
      id: "block:local-state",
      note: `one marked block that ignores ${LOCAL_STATE}`,
      op: { format: "block", id: "local-state", comment: "#", lines: [LOCAL_STATE] },
    },
  ];
}

// The memory files, seeded in the workspace. A template that content does not hold is a broken build.
export function memoryOps(content: Record<string, string>, workspace: string): FileOp[] {
  return MEMORY_FILES.map((name) => {
    const template = content[`templates/memory/${name}`];
    if (template === undefined) throw new Error(`the content holds no template for ${name}`);
    return {
      kind: "file",
      path: `${workspace}/memory/${name}`,
      class: "seeded",
      content: template,
      note: MEMORY_NOTES[name] ?? "",
    };
  });
}

// Everything this version installs, in the order it is shown: core's own files first, then each adapter's. The memory
// files go in `workspace`, and the policy's permission rules come from `policy`. Neither is planned when it is null,
// as when a config is there that cannot be read.
export function desiredOps(
  adapters: Adapter[],
  content: Record<string, string>,
  runtime: Uint8Array,
  config: string = CONFIG_SEED,
  workspace: string | null = null,
  policy: Policy | null = null,
): TaggedOp[] {
  const bundle = { ...buildBundle(content), permissions: policy ? permissionsOf(policy) : null };
  return [
    ...coreOps(runtime, config).map((op) => ({ ...op, adapter: CORE })),
    ...(workspace === null ? [] : memoryOps(content, workspace)).map((op) => ({ ...op, adapter: CORE })),
    ...adapters.flatMap((adapter) => adapter.render(bundle).map((op) => ({ ...op, adapter: adapter.id }))),
  ];
}
