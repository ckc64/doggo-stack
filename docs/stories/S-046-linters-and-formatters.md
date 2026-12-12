---
id: S-046
title: "A project's linter and formatter leave the install alone"
type: fix
feature: installer
after: [S-045]
priority: 1
tests: [test/e2e/linters.test.ts, test/unit/content.test.ts]
status: Approved
approval: { spec: "sha256:dcb770468a859ebd5f799d0b8ca2220969b1841f05c84bd6e537828cf55ec4ac", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer whose project has a linter or a formatter I want DOGGO Stack's files left out of them, so that installing it does not fail my checks and formatting my code does not turn its files into mine.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | On a project with a Biome, ESLint or Prettier config that covers DOGGO Stack's files, the plan `init` shows names the tool and gives the exact lines that leave those files out. `init` does not edit the config | test |
| AC-2 | `doctor` reports the same as a note for as long as the config covers them. It is not a problem, and the exit status does not change | test |
| AC-3 | With those lines in place, on a Biome fixture, the linter gives the same result after `init` as before it, and a formatter run leaves every installed file as DOGGO Stack wrote it | test |
| AC-4 | When every managed file differs from its record, as after a formatter run, `doctor` says that a formatter is the likely cause and how to put the files right, in one finding and not one for each file | test |
| AC-5 | `/doghouse` offers to make the change to the config, shows it first, and makes it only once the person agrees | test |

## Notes
- Milestone M4.
- Found on 2026-12-12, on a clone of this repository: after `init`, `biome check .` gave 176 errors, nearly all in the runtime. One `biome check --write` then changed every managed file, so `doctor` called each one edited by the user. `update` would have replaced none of them, and `uninstall` would have left them all.
- The config is the project's own file, so the CLI only says what to add (TD-05). ESLint and Prettier are read by the names of their config files, and neither is added as a dependency here.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
