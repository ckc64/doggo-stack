// Test only. Installs or removes three files and their manifest in the current folder.
// The tests kill it part way through to check what a crash can leave on disk.
import "./not-here.mjs";
import { withProject } from "../../src/core/fsx.ts";
import { commit, fileEntry, newManifest } from "../../src/core/manifest.ts";

const root = process.cwd();
const files: Record<string, string> = {
  "rules/one.md": "one\n",
  "skills/two/SKILL.md": "two\n",
  "bin/three.mjs": "three\n",
};
const paths = Object.keys(files);

if (process.argv[2] === "install") {
  const manifest = newManifest(paths.map((path) => fileEntry(path, "managed", "core", files[path] ?? "")));
  const writes = paths.map((path) => ({ path, content: files[path] ?? "" }));
  withProject(root, "init", () => commit(root, "init", { writes }, manifest));
} else {
  const pruneDirs = ["rules", "skills/two", "skills", "bin"];
  withProject(root, "uninstall", () => commit(root, "uninstall", { removes: paths, pruneDirs }, null));
}
