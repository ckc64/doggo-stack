---
name: stay
description: Saves a short handoff note before the context is cleared, holding only what the files do not say, so that a fresh session carries on. Use it after a story, after a compaction, or when the context is large.
metadata:
  modes: hitl, unattended
---

# /stay

The context is about to be cleared, or should be. Leave the next session only what the files do not say.

## Write the note

The stories, the evidence and `doggo-stack next` already say where the work stands, and the next session reads them. The note adds what they cannot:

- **In progress:** the step under way, and where it is, such as a function half written in a named file.
- **Learned:** what this session found out that is written nowhere, such as why an approach failed. Leave it out when there is nothing.
- **First:** the first thing the next session should do.

Point to files, with paths and line numbers, rather than copying them. Then save it:

```sh
doggo-stack handoff --step "<what is in progress>" --learned "<what was learned>" --first "<the first thing to do>"
```

The note has a size limit, and the command refuses a longer note: cut it rather than split it. A new note replaces the last, and the next session's digest shows it once.

## Keep what lasts

A lesson that will hold after this work, such as a gotcha of the build or the stack, goes in `LEARNINGS.md` in the workspace's `memory/` folder, a line or two each. That folder is `docs/memory/`, unless `paths.workspace` in `.doggo-stack/config.json` names another workspace. Keep that file within its 60 lines: remove what no longer holds before adding more.

## Modes

| Point | hitl | unattended |
|---|---|---|
| The note is saved | Ask the person whether to clear and resume, or to keep going | The note ends the run at the context budget. Ask `doggo-stack next`: when it says `commit`, run that command first and ask again. When it says `stop`, run its `command`, end the run, and say that the note is saved |

To resume, the person clears the context with `/clear`, then types `/unleash`.
