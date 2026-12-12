---
id: S-045
title: "DOGGO Stack set up in its own repository"
type: chore
feature: dogfood
after: []
priority: 1
tests: [test/e2e/own-install.test.ts]
status: Done
---

## Story
As the maintainer I want DOGGO Stack installed in its own repository, so that every story from here on is built through its own loop and I meet its faults before anyone else does.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | The repository holds a DOGGO Stack install: `doctor` finds no problem in it, and `status` reads every story in `docs/stories` | test |
| AC-2 | The repository's own type check, linter and tests pass with the install in place, and are its three gates | test |
| AC-3 | The installed copy is not in the published package, which holds only the bundle, the content, the licence and the README | test |
| AC-4 | `docs/FRICTION.md` is opened: a list of every time the loop was wrong or annoying, each with what happened and an outcome. It starts with what drafting M4 found | test |
| AC-5 | The founder has approved the gates in a terminal, and a new Claude Code session in the repository starts with DOGGO Stack's digest | manual |

## Notes
- Milestone M4. Opens exit criteria 1 and 4.
- Tried on a clone on 2026-12-12: `init` proposes the `lint` and `test` gates, `doctor` is clean and all 44 stories read as Done. The linter then failed on the installed files, so this repository's Biome settings leave them out (S-046).
- This story is the last one built without the loop. From S-046 on, each story is approved by the founder in a terminal with `story approve`, and closed by the CLI, which writes the record block below.
- The pinned runtime here is the last build that was installed, not the code being worked on. Until `update` exists, `init` of the same version replaces it.
- Built on 2026-12-12. TD-54 items 1 to 5. AC-5 signed off by the founder on 2026-12-12: the gates and the eleven other M4 stories approved in a terminal, and a new session started in the repository.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
