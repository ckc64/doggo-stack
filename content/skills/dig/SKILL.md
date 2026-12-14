---
name: dig
description: Finds the cause of a failed gate before changing any code, fixes that cause and runs the gate again, and blocks the story with a clear reason when it cannot. Use it when a story's gate fails.
metadata:
  modes: hitl, unattended
---

# /dig

A gate failed on the started story. Find out why before changing anything, fix that, and check.

## Read the failure

1. Run `doggo-stack next`. When it says `fix` after a failed gate, its reason names the story and the check that failed, and it says how many fix attempts the run allows. When it says anything else, there is nothing to dig into: do what it says.
2. Read the gate's summary, the output of its last run, then the full log, `.doggo-stack/local/evidence/<id>/gate.<check>.log`. Read the whole failure, not only its first line.
3. Read the code and the tests that the failure points to.

## State the cause

Before changing any code, write down:

- **Cause:** what is wrong, in plain words.
- **Evidence:** the lines of the log, and the file and line of the code, that show it.

A guess is not a cause. When the evidence shows none, change nothing, and block the story as below.

## Fix it

1. Make the change the cause calls for, and no other.
2. Run `doggo-stack gate`.
3. Run `doggo-stack next` again, and report the cause and the fix.
   - When it no longer says `fix`, the fix held: go on with what it says.
   - When it says `fix` and allows another attempt, start again from the top, with what this attempt showed.
   - When it says `stop`, the run reached a limit and the CLI has blocked the story itself. Report the cause, the fixes tried and what the log shows now, then stop.
   - When it says that no loop counts the attempts, see the Modes table.

## Block the story

Run `doggo-stack story block <id> --reason "<why>" --do "<what a person should do>"`. The reason says what fails, the cause found or why none could be shown, and the fixes tried. What to do names the next step for a person, such as a decision to make or something the agent lacks. Then stop.

## Modes

| Point | hitl | unattended |
|---|---|---|
| No cause can be shown | Block the story | Block the story |
| The fix did not hold, and no loop counts the attempts | Ask the person whether to dig again or block the story | Block the story |
