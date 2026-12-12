---
id: S-049
title: "`update` brings an install to a newer version"
type: feature
feature: update
after: [S-046, S-047]
priority: 1
tests: [test/e2e/update.test.ts]
status: Approved
approval: { spec: "sha256:0a1035a29976062d554db684dc31689de89a4801ad014cddb58d378152c34602", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer I want to move my project to a newer DOGGO Stack without losing anything I changed, so that keeping up costs one command and one commit.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | `npx doggo-stack@latest update` shows every file it would replace, add or keep, with both versions, and asks before it writes. `--dry-run` writes nothing, and `--yes` does not ask | test |
| AC-2 | A managed file the person has not changed, the runtime included, is replaced, and the manifest records the new version | test |
| AC-3 | A managed file the person has changed is kept and reported. The new version's copy is put under `.doggo-stack/local/update/`, so that the two can be compared, and the report names both | test |
| AC-4 | A seeded file is never touched: one that was edited stays as it is, and one that was deleted is not made again | test |
| AC-5 | It refuses, and changes nothing, while a loop is armed, when DOGGO Stack is not set up, when the project's version is newer, and when a file of the project's is in the way of a new one | test |
| AC-6 | On an install that is already at its version and as it should be, it says so and changes nothing | test |

## Notes
- Milestone M4. Covers exit criterion 3 in part, and FR-106.
- Run from the pinned runtime, `update` can only ever find its own version, so it then says to run `npx doggo-stack@latest update`.
- ARCHITECTURE section 11 says the new version is offered beside the edited file. A second file inside `.claude/skills` would be loaded or linted as the project's, so it goes into the local folder, which git ignores (TD-53).
- What a new version no longer ships is S-050, and state of an older shape is S-051.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
