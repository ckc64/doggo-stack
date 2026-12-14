// Bundles the CLI into one readable file, dist/doggo-stack.mjs.
// The same file is what `init` copies into a project as the pinned runtime (TD-06),
// so it carries its version and its content inside it and needs nothing beside it.
import { appendFileSync, chmodSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outfile = join(root, "dist", "doggo-stack.mjs");

// Every file under content/, keyed by its path with forward slashes, in a stable order.
function readContent(dir) {
  const files = {};
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (path === join(dir, "README.md"))
        continue; // about the folder, not installed
      else files[relative(dir, path).split(sep).join("/")] = readFileSync(path, "utf8");
    }
  };
  walk(dir);
  return files;
}

rmSync(join(root, "dist"), { recursive: true, force: true });

const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/cli/bin.ts"],
  outfile,
  bundle: true,
  platform: "node",
  // Bundled libraries are taken in their ES module form, so the output has no `require`.
  mainFields: ["module", "main"],
  format: "esm",
  target: "node22",
  minify: false,
  banner: { js: "#!/usr/bin/env node" },
  define: {
    __DOGGO_STACK_VERSION__: JSON.stringify(pkg.version),
    __DOGGO_STACK_CONTENT__: JSON.stringify(readContent(join(root, "content"))),
  },
  logLevel: "warning",
  metafile: true,
});

// Every library bundled into the file carries its licence with it, as those licences ask.
// The list comes from what esbuild actually read, so a library added later cannot be missed.
const libraries = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const found = /(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (found) libraries.add(found[1]);
}
const notices = [...libraries].sort().map((name) => {
  const dir = join(root, "node_modules", name);
  const meta = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const file = readdirSync(dir).find((entry) => /^licen[cs]e(\.md|\.txt)?$/i.test(entry));
  if (!file) throw new Error(`${name} is bundled, and has no licence file to carry with it.`);
  const text = readFileSync(join(dir, file), "utf8").replaceAll("*/", "* /").trim();
  return `${meta.name} ${meta.version} (${meta.license})\n\n${text}`;
});
if (notices.length > 0) {
  appendFileSync(
    outfile,
    `\n/*\nLibraries bundled into this file, and their licences.\n\n${notices.join("\n\n---\n\n")}\n*/\n`,
  );
}

chmodSync(outfile, 0o755);
