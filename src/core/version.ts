import { readFileSync } from "node:fs";

// Set by the build. Absent when the source is run directly, as the tests do.
declare const __DOGGO_STACK_VERSION__: string | undefined;

export function version(): string {
  if (typeof __DOGGO_STACK_VERSION__ === "string") return __DOGGO_STACK_VERSION__;
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

// Compares two version numbers. Negative when a is older than b, positive when newer, zero when the same.
// A pre-release ("1.0.0-alpha.1") comes before its release, and its parts are compared in order.
export function compareVersions(a: string, b: string): number {
  const split = (text: string) => {
    const [core = "", pre] = text.split("+")[0]?.split(/-(.*)/) ?? [];
    return { core: core.split(".").map((part) => Number(part) || 0), pre: pre === undefined ? null : pre.split(".") };
  };
  const left = split(a);
  const right = split(b);
  for (let i = 0; i < 3; i += 1) {
    const difference = (left.core[i] ?? 0) - (right.core[i] ?? 0);
    if (difference !== 0) return difference;
  }
  if (left.pre === null || right.pre === null) return left.pre === right.pre ? 0 : left.pre === null ? 1 : -1;
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i += 1) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined || y === undefined) return x === y ? 0 : x === undefined ? -1 : 1;
    const numeric = /^\d+$/.test(x) && /^\d+$/.test(y);
    const difference = numeric ? Number(x) - Number(y) : x < y ? -1 : x > y ? 1 : 0;
    if (difference !== 0) return difference;
  }
  return 0;
}
