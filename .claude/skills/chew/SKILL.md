---
name: chew
description: Turns an idea or a PRD into small stories, each with acceptance criteria that a test or a person can check, created in Draft for a person to approve. Use it to plan work before building.
metadata:
  modes: hitl, unattended
---

# /chew

Break an idea, a request or a PRD into small stories that can be built one at a time. The mode is the argument, as in `/chew unattended`, or else `loop.mode` in `.doggo-stack/config.json`, which is `hitl` when it is not set.

## Read first

1. Read what is written down: the idea as given, any PRD or requirements, `PROJECT.md` and `DECISIONS.md` in the workspace's `memory/` folder, and the stories already in its `stories/` folder, so that nothing is planned twice.
2. Read the code only as far as cutting the stories well needs.

## Cut the stories

- A story is one result that someone would notice, small enough to build and review in one sitting: a few criteria, a few files. A bug fix or a small change is one story, with no PRD.
- Each acceptance criterion is one result that can be checked, and says how it is checked: `test` when a test can show it, `manual` only when it takes a person's judgement, such as how something reads or looks.
- Give each story its `type`: feature, fix, refactor, chore or docs. Where stories hang together, propose a `feature` name for the group, and `after` for the stories that must be Done first. `priority` 1 goes first.
- Name in `tests` the test files that will show the test criteria, where they can be known now.

A choice that the idea leaves open and that changes what gets built, such as who may do something, what happens when it fails, or what is out of scope, is decided as the Modes table says.

## Modes

| Point | hitl | unattended |
|---|---|---|
| An open choice with an answer to recommend | Ask, giving the recommended answer | Take the recommended answer, and list it under "Assumptions" in the notes of each story it touches |
| An open choice with no answer to recommend | Ask | Draft no story that depends on it, and report the question at the end |
| The stories, before any file is made | Show each title with its criteria, and change them as the person asks | Go on |

## Create them

For each story, in order:

1. Run `doggo-stack story new "<title>"`. It makes the file in Draft and prints its path and id.
2. Fill in that file: the story, the criteria table, `type`, `feature`, `after`, `priority`, `tests` and the notes.

## End

List the stories made, each with its id and title. Then give the person the command to approve each one in their own terminal, one line each, such as `doggo-stack story approve S-004`. Approving is how they lock the criteria. Never run `doggo-stack story approve` yourself: every story stays in Draft until a person approves it, in either mode.

In unattended mode, list next each open question that no story was drafted for, with what it holds back, for the person to answer before the next `/chew`.
