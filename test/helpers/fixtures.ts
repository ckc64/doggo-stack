// Fixture repos: every kind of project DOGGO Stack will meet, built fresh in a temporary folder.
// Every fixture is synthetic. None holds code or names from a real project.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

type Files = Record<string, string>;

const nodeProject: Files = {
  "package.json": `${JSON.stringify({ name: "fixture-app", version: "1.0.0", type: "module", scripts: { test: "node --test" } }, null, 2)}\n`,
  // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the source of a fixture file, not a template
  "src/greet.js": "export const greet = (name) => `Hello, ${name}`;\n",
  "test/greet.test.js":
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { greet } from "../src/greet.js";\n\ntest("greets", () => assert.equal(greet("Ada"), "Hello, Ada"));\n',
};

// The user's own agent setup. Four space indent on purpose: a merge must not reformat it.
const userSettings = `{
    "permissions": {
        "allow": ["Bash(npm test:*)"]
    },
    "hooks": {
        "PreToolUse": [
            {
                "matcher": "Bash",
                "hooks": [
                    { "type": "command", "command": "echo user-hook" }
                ]
            }
        ]
    }
}
`;

const fixtures = {
  // A git repo with nothing in it and no commits.
  empty: {},

  // A Node project whose owner already uses Claude Code.
  "node-agent": {
    ...nodeProject,
    "CLAUDE.md": "# Fixture app\n\nAlways run the tests before you say you are done.\n",
    ".claude/settings.json": userSettings,
    ".claude/skills/my-skill/SKILL.md":
      "---\nname: my-skill\ndescription: The user's own skill.\n---\n\nDo the thing.\n",
  },

  // Not a Node project. Node is only needed to run DOGGO Stack itself.
  "non-node": {
    "pyproject.toml": '[project]\nname = "fixture-service"\nversion = "1.0.0"\n',
    "app/main.py": "def add(a, b):\n    return a + b\n",
    "tests/test_main.py": "from app.main import add\n\n\ndef test_add():\n    assert add(2, 3) == 5\n",
    Makefile: "test:\n\tpython -m pytest\n",
  },

  // A mobile app: nested platform projects, and generated folders that exist on disk and are ignored.
  mobile: {
    "pubspec.yaml": "name: fixture_mobile\nversion: 1.0.0\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n",
    "lib/main.dart": "void main() {}\n",
    "test/widget_test.dart": "void main() {}\n",
    "android/settings.gradle": 'rootProject.name = "fixture_mobile"\n',
    "android/app/build.gradle": "android { namespace 'invalid.example.fixture' }\n",
    "ios/Runner/Info.plist": '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict/></plist>\n',
    "ios/Runner.xcodeproj/project.pbxproj": "// !$*UTF8*$!\n{}\n",
    ".gitignore": "build/\n.dart_tool/\n",
    "build/app/outputs/app.txt": "generated\n",
    ".dart_tool/package_config.json": "{}\n",
  },

  // A committed Node project with uncommitted work in it. The changes are added after the commit.
  dirty: nodeProject,

  // The user already has their own files at paths DOGGO Stack wants to use.
  collision: {
    ...nodeProject,
    ".claude/rules/doggo-stack.md": "# My own notes\n\nThis file is the user's. It happens to have this name.\n",
  },

  // A repo with its own ignore rules: comments, a blank line, and no newline at the end.
  gitignore: {
    ...nodeProject,
    ".gitignore": "# dependencies\nnode_modules/\n\n# local\n.env\n*.log",
  },
} satisfies Record<string, Files>;

export type FixtureName = keyof typeof fixtures;
export const fixtureNames = Object.keys(fixtures) as FixtureName[];

// Git commands in tests must not read or depend on the developer's own git config.
// Its housekeeping is off: it goes on in the background, where a file it makes and removes can fail a copy (F-43).
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "maintenance.auto",
  GIT_CONFIG_VALUE_0: "false",
  GIT_CONFIG_KEY_1: "gc.auto",
  GIT_CONFIG_VALUE_1: "0",
};

export function git(root: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: root, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function writeFiles(root: string, files: Files): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

// Builds a fixture into a new temporary git repo and returns its path.
// Pass the test context to have the folder removed when the test ends.
export function makeRepo(name: FixtureName, t?: { after(fn: () => void): void }): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `doggo-stack-${name}-`)));
  t?.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.name", "Fixture");
  git(root, "config", "user.email", "fixture@example.invalid");
  git(root, "config", "commit.gpgsign", "false");
  // The CLI's own git reads the developer's ignore file, as it should. Set here, the repo ignores only what its
  // .gitignore says, on every machine: Claude Code, for one, has git ignore .claude/settings.local.json everywhere.
  git(root, "config", "core.excludesFile", "/dev/null");
  const files: Files = fixtures[name];
  writeFiles(root, files);
  if (Object.keys(files).length > 0) {
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "fixture");
  }
  if (name === "dirty") {
    applyChanges(root, [
      // biome-ignore lint/suspicious/noTemplateCurlyInString: this is the source of a fixture file, not a template
      { edit: "src/greet.js", content: "export const greet = (name) => `Hi, ${name}`;\n" },
      { add: "notes.txt", content: "work in progress\n" },
    ]);
  }
  return root;
}

export type Change =
  | { add: string; content: string }
  | { edit: string; content: string }
  | { append: string; text: string }
  | { remove: string };

// Applies a list of edits to a repo, to build states such as "edited by the user".
export function applyChanges(root: string, changes: Change[]): void {
  for (const change of changes) {
    if ("add" in change) writeFiles(root, { [change.add]: change.content });
    else if ("edit" in change) {
      if (!existsSync(join(root, change.edit))) throw new Error(`cannot edit a file that is not there: ${change.edit}`);
      writeFileSync(join(root, change.edit), change.content);
    } else if ("append" in change) writeFileSync(join(root, change.append), change.text, { flag: "a" });
    else rmSync(join(root, change.remove));
  }
}
