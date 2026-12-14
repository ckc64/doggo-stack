// Test only. Makes five file system changes in the current folder, one file each. Used to test the crash helper.
import "./not-here.mjs";
import { writeFileSync } from "node:fs";

for (let i = 1; i <= 5; i += 1) writeFileSync(`file-${i}.txt`, `${i}\n`);
