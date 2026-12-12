# Project

<!-- DOGGO Stack seeded this file once. It is yours now, and DOGGO Stack never changes it again.
Keep it to 100 lines or fewer. /doghouse drafts it from the code for you to review. -->

## What this is

DOGGO Stack: an open source kit that puts a story loop into a git repository for a coding agent. A person approves stories, the agent builds them, and a CLI checks the evidence before a story is Done. It is one person's own kit, not a company's product. This repository is public and is built with DOGGO Stack itself.

## Stack

- TypeScript, strict, ES modules, Node 22 or later. Node runs the sources directly with type stripping.
- `esbuild` bundles the CLI and `content/` into one file, `dist/doggo-stack.mjs`, with no runtime dependencies.
- Tests use Node's own test runner. Biome lints and formats.

## Commands

- `npm run check`: type check, lint and every test. About two minutes.
- `npm run test:files -- <test file> ...`: only the tests named, on a fresh build.
- `npm run lint`, `npm run typecheck`, `npm run format`.
- `npm run scenarios` and `npm run platform-checks`: real Claude Code sessions, on a subscription only. Never in CI.
- To bring the install in this repository up to the code: `npm run build`, then `node dist/doggo-stack.mjs init`.

## Where things are

- `src/core`: the rules, which name no agent. `src/adapters`: what is particular to an agent, and never writes. `src/cli`: the commands, which join the two.
- `content/`: the constitution, the skills, the reviewer and the templates that an install copies.
- `docs/`: stories, decisions (`TECHNICAL_DECISIONS.md`), the roadmap, and `FRICTION.md`, what went wrong in use.
- `.claude/` and `.doggo-stack/`: the installed copy. Change `content/` and `src/`, never these.

## Conventions

- Each technical decision goes into `docs/TECHNICAL_DECISIONS.md`, with its reason.
- A story's tests name their criterion, such as `S-046 AC-1: ...`.
- Source, content and docs are plain ASCII, in plain words.
- One branch and one pull request for each story. The four required CI jobs are macOS and Linux, each on Node 22 and 24. Windows only reports.
- Nothing is published without the founder.

## Current focus

M4, stories S-045 to S-056: use DOGGO Stack for real, and build `update`.
