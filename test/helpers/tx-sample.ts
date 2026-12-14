// A fixed transaction used by the fsx tests and by the child process they crash on purpose.
import type { Transaction } from "../../src/core/fsx.ts";

export const seedFiles: Record<string, string> = {
  "keep.txt": "keep\n",
  "replace.txt": "old\n",
  "gone/remove.txt": "bye\n",
  "gone/sub/also.txt": "bye too\n",
};

// Replaces a file, creates files in new folders, sets a mode, removes files and prunes their folders.
export const sampleTx: Transaction = {
  writes: [
    { path: "replace.txt", content: "new\n" },
    { path: "fresh/deep/new.txt", content: "hello\n" },
    { path: "tool.sh", content: "#!/bin/sh\n", mode: 0o755 },
  ],
  removes: ["gone/remove.txt", "gone/sub/also.txt"],
  pruneDirs: ["gone", "gone/sub"],
};
