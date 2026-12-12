# What went wrong in use

Every time DOGGO Stack was wrong or annoying while it was used for real, from M4 on (S-045, S-056). Add an entry when it happens, however small.

Each outcome starts with one of these words:

- **Fixed:** with the story or the pull request.
- **Story:** the story that will settle it.
- **Deferred:** with the release and the reason.
- **Open:** nobody has settled it yet. None may be left when M4 ends.

| ID | Date | Where | What happened | Outcome |
|---|---|---|---|---|
| F-01 | 2026-12-12 | A trial install on a clone of this repository | The project's linter checked DOGGO Stack's files too, and failed with 176 errors, nearly all in the pinned runtime. | Story: S-046. This repository's own Biome settings leave the files out since S-045. |
| F-02 | 2026-12-12 | The same trial | One run of the formatter changed every managed file. `doctor` then called each one edited by the user, so an update would skip them and an uninstall would leave them. | Story: S-046. |
| F-03 | 2026-12-12 | Reading the code for `update` | `npx doggo-stack <command>` never hands over to the project's pinned runtime, though TD-06 says it does. | Story: S-048. |
| F-04 | 2026-12-12 | Reading the code for `update` | Nothing takes out a file, a hook or a permission rule that a later version no longer ships. | Story: S-050. |
| F-05 | 2026-12-11 | The M3a sign off | Commands are printed as `doggo-stack ...`, which is not on a project's PATH. | Story: S-047. |
| F-06 | 2026-12-12 | Setting the gates of this repository | `init` proposed `npm test {files}` for a story's own tests. The `test` script here already names every test file, so it ran all 790 tests and not the ones given. | Open: this repository has a `test:files` script for now. `init` should notice such a script, or say what to check. |
| F-07 | 2026-12-12 | Setting the policy of this repository | The default policy never lets the agent merge a pull request. Here the founder has the agent merge each story once the required checks pass. | Fixed: the rule stays, and the founder merges each pull request here (TD-54 item 5). |
| F-08 | 2026-12-12 | Approving the stories of M4 | Each story is approved by a command of its own, so a milestone of twelve stories takes twelve. | Open: the founder approved eleven in a row on 2026-12-12 with a loop in the shell. Whether `story approve` should take several ids is still to be judged. |
