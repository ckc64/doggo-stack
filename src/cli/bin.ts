// The process entry point. Everything testable is in main.ts.
import { end, main } from "./main.ts";

end(await main(process.argv.slice(2)));
