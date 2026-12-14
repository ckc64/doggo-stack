---
name: doghouse
description: Checks and looks after DOGGO Stack in this project. Finishes setting up after init, checks the install, drafts PROJECT.md, proposes gates, helps with an update, or takes DOGGO Stack out.
---

# /doghouse

Look after DOGGO Stack in this project. Do what the person asks. Right after `init`, or asked to finish setting up, go through the first four sections in order, then point them to `/unleash`.

Show each change before you make it: the file, and what it would hold. Make it only once the person agrees.

## Check the install

Run `doggo-stack doctor`. Say what is installed and, for each problem, what it means and its next step. Offer to run a step whose command starts with `node .doggo-stack/`. Any other is the person's to run.

## Keep a linter off DOGGO Stack's files

When `doggo-stack doctor` has a note that Biome, ESLint or Prettier covers DOGGO Stack's files, the project's checks can fail on them, or its formatter rewrite them. The note gives the exact lines to add, and where.

1. Say what the note means, and offer to add the lines.
2. Show the change to the config.
3. Add them only once the person agrees. Change nothing else in it.
4. Run `doggo-stack doctor` again: the note is gone.

When `doctor` finds that a formatter has already changed the files, add the lines first. Then give the person its steps, in its order, to do in their own terminal. Do none of them yourself: they replace the runtime you work with. The commit comes first, so that no edit is lost. Afterwards go through the diff, and show them any change of their own.

## Draft PROJECT.md

`PROJECT.md` is in the workspace's `memory/` folder: `docs/memory/`, unless `paths.workspace` in `.doggo-stack/config.json` names another. When it still holds only its template:

1. Have Claude Code's Explore subagent find what the project is, its stack, its build, test and run commands, its conventions, and the work in hand.
2. Draft each section from what was found, never from a guess, and leave it empty when nothing was. Keep the file within its 100 lines.
3. Show the draft, and write it once they agree.

Once filled in, it is theirs: suggest changes, and never overwrite it.

## Propose gates

The gates are the checks every story must pass, under `gates` in `.doggo-stack/config.json`. Go through these steps after `init`, and when a check is missing:

1. Find the project's checks: its test, lint and type check scripts, or Makefile targets.
2. Propose each missing one, such as `{ "name": "test", "command": "npm test", "timeoutMinutes": 10, "files": "npm test {files}" }`. One gate, and only one, needs `files`, to run a story's own tests alone: `{files}` stands for them.
3. A person is shown each story that changes a file listed in `paths.sensitive`, which replaces `DEFAULT_SENSITIVE_PATHS` in the runtime. When the list in force leaves out a file that a check depends on, such as its settings, propose that list with the file added.
4. Show the change to the config, and write it once they agree.
5. Run each check once. When one changes files, have that committed now.
6. Tell them to run `doggo-stack gate approve` in their own terminal, where they see the gates and approve them. Never run `doggo-stack gate approve` yourself.

If a gate fails on the code as it is, `doggo-stack gate baseline`, run in their terminal, records what fails before any story starts.

## Take DOGGO Stack out

1. Run `doggo-stack uninstall --dry-run`. It removes nothing, and lists what would go and stay.
2. Show that list, and ask whether to go ahead.
3. Only once they agree, run `doggo-stack uninstall --yes`. If it refuses, tell them why, and what it says to do.

Never run `doggo-stack uninstall --purge`: it also deletes files that hold the person's own work. If they want that, they run it, in a terminal.

## Update

1. Run `doggo-stack doctor`, and say which version is installed.
2. Give the person `npx doggo-stack@latest update` to run in their own terminal, where they see the plan and answer it. Never run it yourself.
3. Once they say it is done, run `doggo-stack doctor` again, and say which version is in. Each file in `.doggo-stack/local/update/` is the new copy of the one at that path, which they had changed. If the runtime is there, never merge it: they first do the step the update printed for it, then run `doctor` once more.
4. Compare each with theirs. Git history often has the version they started from, which tells their lines from ones DOGGO Stack has since changed. Say what is theirs and what is new.
5. Propose a merged text for each, and write it only once they agree.

The update also takes a rule they removed from the policy out of the agent's settings.
