// Test only. Contends for the project lock with other copies of itself, all starting at the same moment.
// Exit 0: it held the lock and was alone. Exit 4: it was refused. Exit 3: it held the lock and was NOT alone.
import "./not-here.mjs";
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LockHeldError, withProject } from "../../src/core/fsx.ts";

const root = process.cwd();
const startAt = Number(process.argv[2]);
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
while (Date.now() < startAt) pause(1);

const inside = join(root, "inside");
try {
  const alone = withProject(root, "contend", () => {
    mkdirSync(inside, { recursive: true });
    const mine = join(inside, String(process.pid));
    writeFileSync(mine, "");
    const others = () => readdirSync(inside).filter((name) => name !== String(process.pid));
    const before = others().length;
    pause(40);
    const after = others().length;
    unlinkSync(mine);
    return before === 0 && after === 0;
  });
  process.exit(alone ? 0 : 3);
} catch (error) {
  if (error instanceof LockHeldError) process.exit(4);
  throw error;
}
