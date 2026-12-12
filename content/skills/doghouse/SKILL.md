---
name: doghouse
description: Checks and looks after DOGGO Stack in this project. Finishes setting up after init, checks the install, drafts PROJECT.md, proposes gates, or takes DOGGO Stack out.
---

# /doghouse

Look after the DOGGO Stack install in this project. Do what the person asks. Right after `init`, or when they ask to finish setting up, go through the first four sections in order, then point them to `/unleash` to start work.

Show each change before you make it: the file, and what it would hold. Make it only once the person agrees.

## Check the install

Run `doggo-stack doctor`. Tell the person what is installed and, for each problem it finds, what it means and the next step it gives. Offer to run that step when it is a command. `doggo-stack doctor --repair` puts right an interrupted run and rebuilds a lost manifest.

## Keep a linter off DOGGO Stack's files

When `doggo-stack doctor` has a note that Biome, ESLint or Prettier covers DOGGO Stack's files, the project's checks can fail on them, and its formatter can rewrite them. The note gives the exact lines to add, and where.

1. Say what the note means, and offer to add the lines.
2. Show the change to the config file, with the lines as the note gives them.
3. Add them only once the person agrees. The config is theirs: change nothing else in it.
4. Run `doggo-stack doctor` again. The note is gone.

When `doctor` finds that a formatter has already changed the files, add the lines first. Then give the person its steps, in its order, for them to do in their own terminal. Do none of them yourself: they replace the runtime you work with. The commit comes first, so that no edit is lost. Afterwards go through the diff, and show the person any change that was their own.

## Draft PROJECT.md

`PROJECT.md` is in the workspace's `memory/` folder: `docs/memory/`, unless `paths.workspace` in `.doggo-stack/config.json` names another workspace. When it still holds only its template:

1. Explore the project with Claude Code's Explore subagent: what the project is, its stack, the commands that build, test and run it, its conventions, and what is being worked on now.
2. Draft each section from what was found, never from a guess. Leave a section empty when nothing was found. Keep the file within its 100 lines.
3. Show the draft, and write it once the person agrees.

Once they have filled it in, it is theirs: suggest changes, and never overwrite it.

## Propose gates

The gates are the checks every story must pass, listed under `gates` in `.doggo-stack/config.json`. When there are none, or the project has a check that is not a gate:

1. Find the project's own checks: its test, lint and type check scripts, or its Makefile targets.
2. Propose each one as a gate, such as `{ "name": "test", "command": "npm test", "timeoutMinutes": 10 }`. The gate that runs the tests also needs `files`, the same command with `{files}` where test files go, such as `"files": "npm test {files}"`, so that a story's own tests can be run alone. Only one gate has `files`.
3. Show the change to the config, and write it once the person agrees.
4. Tell them to run `doggo-stack gate approve` in their own terminal, where they see the gates and approve them. Never run `doggo-stack gate approve` yourself.

If a gate fails on the code as it is now, tell them that `doggo-stack gate baseline`, run in their terminal, records which checks already fail before any story starts.

## Take DOGGO Stack out

1. Run `doggo-stack uninstall --dry-run`. It lists what would be removed and what would be kept, and removes nothing.
2. Show the person that list and ask whether to go ahead.
3. Only once they agree, run `doggo-stack uninstall --yes`. If it refuses, for example because a loop is armed, tell them why and what it says to do.

Never run `doggo-stack uninstall --purge`: it also deletes files that hold the person's own work. If they want that, they run it themselves in a terminal.

## Update

There is no update command yet. Asked to update DOGGO Stack, say that the `update` command comes with milestone M4, and change nothing.
