// Test only. Plants the lock file of another process, to build the states "a command is running" and
// "a command died and left its lock".
import { spawnSync } from "node:child_process";
import { hostname } from "node:os";
import { writeFiles } from "./fixtures.ts";

export interface PlantedHolder {
  pid: number;
  command?: string;
  host?: string;
  startedAt?: string;
}

// Returns the project relative path of the lock file it wrote.
export function plantLock(root: string, holder: PlantedHolder): string {
  const path = `.doggo-stack/local/lock-${holder.pid}-planted`;
  const content = {
    pid: holder.pid,
    host: holder.host ?? hostname(),
    command: holder.command ?? "init",
    startedAt: holder.startedAt ?? new Date().toISOString(),
  };
  writeFiles(root, { [path]: JSON.stringify(content) });
  return path;
}

// The id of a process that has already ended.
export const deadPid = (): number => spawnSync(process.execPath, ["-e", ""]).pid ?? 2 ** 30;
