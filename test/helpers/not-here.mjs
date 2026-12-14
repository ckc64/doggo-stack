// For the programs that tests start to write files, or to be cut short while they do. `node --test` with no file named
// runs each of them in this repository's own folder, where one deleted the install's manifest (F-39).
import { readFileSync } from "node:fs";

const nameIn = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8")).name;
  } catch {
    return null;
  }
};

if (nameIn("package.json") === nameIn(new URL("../../package.json", import.meta.url))) {
  process.stderr.write("This program is started by a test, in a folder made for it. Run the tests with npm test.\n");
  process.exit(1);
}
