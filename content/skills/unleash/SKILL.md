---
name: unleash
description: Takes a story or a feature through the whole workflow, from its approval to Done, one step at a time, asking you before each, or unattended, stopping at each step that is a person's. Use it to build with DOGGO Stack, or to ask where things stand.
argument-hint: "[<story id> | --feature <name>] [hitl | unattended]"
metadata:
  modes: hitl, unattended
---

# /unleash

Work through the project one action at a time. `doggo-stack next` works out each action from the files. You carry it out, the CLI records what came of it, and you ask again.

Asked only where things stand, run `doggo-stack next` and `doggo-stack status`, explain what they say, and change nothing.

## Start

1. The goal is the argument: a story, as in `/unleash S-004`, or `--feature <name>`. With none, it is what `doggo-stack next` names. A mode may follow the goal, or stand alone, as in `/unleash unattended`: a word that is a mode, `hitl` or `unattended`, is never taken for a goal, and with none, it is `hitl`.
2. Run `doggo-stack next --json`, with `--story <id>` or `--feature <name>` for the goal and `--mode <mode>` for a mode other than `hitl`, and take its actions as below until it says `start`.
3. At that first `start`, or at once for a story that was started before when no loop is armed, arm the loop: `doggo-stack story start <id> --loop`, adding `--feature <name>` for a feature and `--mode <mode>` for a mode other than `hitl`. While the loop is armed, its goal and mode are what `next` uses.

## The loop

1. Run `doggo-stack next --json`, and read its `action`, `who`, `reason`, `do` and `command`.
2. Show the next step and why, and go on as the Modes table says.
3. Take the one action it names, as the table below says. The CLI records each result: run the commands it gives.
4. Ask again.

| Action | What to do |
|---|---|
| `plan` | Hand over to `/chew`. |
| `add-gates` | Hand over to `/doghouse` to propose them. |
| `start` | Run its `command`. The armed loop moves on to that story. |
| `red` | Write the story's tests for its test criteria, then run `doggo-stack gate --red`: they must fail, before any code is written. |
| `build` | Write the code the story needs, then run `doggo-stack gate`. |
| `gate` | Run `doggo-stack gate`. |
| `fix` | After a failed gate, hand over to `/dig`. For a finding of the review, fix it, then run `doggo-stack gate`, or if it is wrong, block the story. |
| `verify` | Run its `command`, with the test file that shows each test criterion in place of each `<test file>`. |
| `review` | Start the `watchdog` subagent on the story as `/watchdog` does, with a brief of the story's id and file and nothing more, and record what it finds. |
| `done` | Run its `command`. Then, before anything else, hand over to `/stay`, even when the run ends here. |
| `commit` | Run its `command`, as it is, and nothing else. It commits the story's work, which the run may do only with the commit authorisation on. |
| `recover`, `fix-story` | Do what it says. |
| `approve-gates`, `approve`, `unblock`, `signoff`, `repair` | Give the person its `command`, to run in their own terminal, and wait until they say it is done. Never run it yourself. |
| `finished`, `stop` | Run its `command` if it has one, and end. |
| `wait` | End, and give the person its `command` with what they must do. It is the person's: never run it yourself. |

## The context budget

After each story is Done, the last one of a run included, after a compaction, or once the context passes about 100,000 tokens, hand over to `/stay` before the next action, even when the person has just said to go on.

## End

When the run ends, say which end it is, and what is left:

- **Done:** the goal is met.
- **Blocked:** a story is blocked, with its reason and what a person should do.
- **Waiting:** a person must act, with the command they run.
- **Budget:** the context budget was reached, and `/stay` saved the note.

## Modes

| Point | hitl | unattended |
|---|---|---|
| Between phases | Ask before going on, and end your message with the question | Go on |
| A choice with a recommended answer | Ask | Take it, and note it under "Loop assumptions" in the story's notes |
| A person's action | Give the command and wait | `next` says `wait`: end the run, Waiting |
| A command or an edit was refused | Say what it was for, and ask the person | Go on without it, and note it under "Loop assumptions". When the story needs it, run `doggo-stack story block <id> --reason "<what was refused>" --do "<what a person should allow>"`. Write a command more plainly only when the refusal was about how it was written |
| A story is Done | Ask whether to go on | Go on, within the loop's limits |
| Committing the work | Ask first | Only when `next` says `commit`, with its command. Otherwise do not commit, and say that a commit is needed |
