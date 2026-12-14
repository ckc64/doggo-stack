// The process entry point. Everything testable is in main.ts.
import { main } from "./main.ts";

process.exitCode = await main(process.argv.slice(2));
