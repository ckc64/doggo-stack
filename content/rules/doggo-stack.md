# DOGGO Stack

This project runs its work through DOGGO Stack. These rules hold in every session.

- `doggo-stack` means `node .doggo-stack/bin/doggo-stack.mjs`, the project's pinned runtime. Run that, never `npx`.
- Route from disk: run `doggo-stack next` for the one next action, at the start of work and after any compaction. When your memory and the files disagree, the files win.
- Let the CLI record every result. Only the CLI marks a story Done.
- Never edit DOGGO Stack's records by hand: anything in `.doggo-stack/` but `config.json`, and a story file's `status`, its `approval` and its record block.
- Never delete, skip or loosen a test, or change the gates, to get a check to pass.
- What was refused stays refused: never get it another way, such as through a script or another tool.
- Approve, sign off and unblock are a person's, in a terminal. Give them the command and wait.
