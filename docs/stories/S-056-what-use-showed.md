---
id: S-056
title: "What use showed"
type: chore
feature: dogfood
after: [S-054, S-055]
priority: 3
tests: [test/unit/friction.test.ts]
status: Approved
approval: { spec: "sha256:ebbbd266c9a761414164a45ee2b4f895803c94fc907060c281b671c9a5781f34", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As the maintainer I want everything that went wrong in real use settled before the release, so that v0.1 ships with its known faults fixed or said out loud.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | Every entry in `docs/FRICTION.md` has an outcome: fixed, with the story or pull request; deferred, with a reason and a release; or an open question, with its id | test |
| AC-2 | At least three of M4's stories carry a record block that the CLI wrote at Done | test |
| AC-3 | `docs/FRICTION.md` lists the real unattended runs of M4 with the minutes, gate runs, fix attempts and changed files each one used | test |
| AC-4 | The default limits of a run are kept or changed on those numbers, and the decision is recorded with them | manual |

## Notes
- Milestone M4. Covers exit criteria 1, 4 and 5 (TD-35).
- A run's record is kept only until the next run is armed (S-037), so each run's numbers are copied into the list as it ends.
- It is the last story of M4.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
