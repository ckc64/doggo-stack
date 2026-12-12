---
id: S-052
title: "From one pre-release to the next"
type: chore
feature: update
after: [S-048, S-050, S-051]
priority: 2
tests: [test/e2e/update-round-trip.test.ts, test/e2e/update-interrupt.test.ts, test/e2e/package.test.ts]
status: Approved
approval: { spec: "sha256:d3c1da21641b11b62f3abbb9ebafec03171fd040022f07894e2b004678f8251c", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As the maintainer I want an update between two real builds tested from end to end, so that the first person to update is not the one who finds the faults.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | `npm pack` gives a package that installs from its file and runs `init` on a clean fixture, with no install scripts and no dependencies | test |
| AC-2 | On every fixture, the first pre-release's `init`, then the next one's `update`, then `uninstall` leaves the project as it was | test |
| AC-3 | The same holds with the project changed in between: edited managed files, the person's own entries in the settings, stories and memory are all intact | test |
| AC-4 | `update` interrupted after any single write is put right by the next command, to the old state or the new one | test |

## Notes
- Milestone M4. Covers exit criterion 3, with the interruption test of TD-39.
- The two are `0.1.0-alpha.1` and `0.1.0-alpha.2`, each a commit with a git tag. Nothing is published to npm, and the tags are pushed only when the founder says so.
- The first one's bundle is kept as a test fixture, so that CI needs no tags and no network.
- This repository's own install (S-045) is updated from the first to the second, as the first real use.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
