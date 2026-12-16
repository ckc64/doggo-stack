// Whether this command runs in a shell that an agent started (S-065). A person's command refuses to run there, even at
// a terminal, since the agent can have one made. Two things tell: the mark the agent sets in its shells' environment,
// and the agent among the processes this one was started from, which stays when the environment is emptied. An agent
// that clears the mark and also has a process of its own started outside its tree, by a server such as tmux, gets past
// both. The guard refuses a command line that hands a person's command to one as text. A script that the agent wrote
// and hands over is the forgery TD-09 does not claim to stop.
import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import type { Adapter } from "../core/adapter.ts";

// Each process by its id: its parent's id and the name of its program.
export type ProcessTable = Map<number, { parent: number; program: string }>;

// The processes as ps lists them. Null where ps is not there or does not answer, as on Windows.
export function processTable(): ProcessTable | null {
  if (process.platform === "win32") return null;
  try {
    const out = execFileSync("ps", ["-A", "-o", "pid=,ppid=,comm="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    });
    const table: ProcessTable = new Map();
    for (const line of out.split("\n")) {
      const found = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
      if (found) table.set(Number(found[1]), { parent: Number(found[2]), program: basename(found[3] as string) });
    }
    return table.size > 0 ? table : null;
  } catch {
    return null;
  }
}

// The command lines of the processes, read once for all of them when first asked. ps gives a program run through a
// link by the link's path, cut short, so the command line is what names Claude Code installed by npm or by its own
// installer. Null for a process where ps cannot say.
export function commandLines(): (pid: number) => string | null {
  let lines: Map<number, string> | null | undefined;
  return (pid) => {
    if (lines === undefined) {
      try {
        const out = execFileSync("ps", ["-A", "-o", "pid=,args="], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          timeout: 5000,
        });
        lines = new Map();
        for (const line of out.split("\n")) {
          const found = /^\s*(\d+)\s+(.*?)\s*$/.exec(line);
          if (found) lines.set(Number(found[1]), found[2] as string);
        }
      } catch {
        lines = null;
      }
    }
    return lines?.get(pid) ?? null;
  };
}

// Whether one of the processes this one was started from is an agent, walking up from its parent to the first
// process, which in a container can be the agent.
export function underAgent(
  pid: number,
  table: ProcessTable,
  agents: readonly Pick<Adapter, "agentProcess">[],
  commandLine: (pid: number) => string | null = commandLines(),
): boolean {
  const seen = new Set<number>();
  let at = table.get(pid)?.parent;
  while (at !== undefined && at > 0 && !seen.has(at)) {
    seen.add(at);
    const entry = table.get(at);
    if (!entry) return false;
    const id = at;
    if (agents.some((agent) => agent.agentProcess(entry.program, () => commandLine(id)))) return true;
    at = entry.parent;
  }
  return false;
}

// The mark in the environment, or the agent among this process's ancestors.
export function inAgentShell(
  env: NodeJS.ProcessEnv,
  pid: number,
  agents: readonly Pick<Adapter, "shellMark" | "agentProcess">[],
  table: () => ProcessTable | null = processTable,
): boolean {
  if (agents.some((agent) => Boolean(env[agent.shellMark]))) return true;
  const processes = table();
  return processes !== null && underAgent(pid, processes, agents);
}
