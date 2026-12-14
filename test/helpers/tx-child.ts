// Test only. Applies the sample transaction in the current folder. The tests kill it part way through.
import "./not-here.mjs";
import { applyTransaction, withProject } from "../../src/core/fsx.ts";
import { sampleTx } from "./tx-sample.ts";

const root = process.cwd();
withProject(root, "sample", () => applyTransaction(root, "sample", sampleTx));
