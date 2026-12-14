// Test only. Loaded with `node --import` to simulate a crash in the middle of a run.
// It counts every call that changes the file system and kills the process right after the Nth one,
// the way a power cut would: no cleanup code runs. Production code contains no hook for this.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const limit = Number(process.env.DOGGO_STACK_TEST_CRASH_AFTER_WRITES);
const mutators = [
  "writeFileSync",
  "appendFileSync",
  "renameSync",
  "rmSync",
  "unlinkSync",
  "mkdirSync",
  "rmdirSync",
  "copyFileSync",
  "chmodSync",
  "symlinkSync",
  "truncateSync",
];

if (Number.isInteger(limit) && limit >= 0) {
  let count = 0;
  if (limit === 0) process.exit(137);
  for (const name of mutators) {
    const original = fs[name];
    fs[name] = (...args) => {
      const result = original.apply(fs, args);
      count += 1;
      if (count >= limit) process.exit(137);
      return result;
    };
  }
  syncBuiltinESMExports();
}
