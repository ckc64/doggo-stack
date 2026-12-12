---
id: S-048
title: "`npx doggo-stack` hands over to the project's runtime"
type: feature
feature: cli
after: [S-047]
priority: 2
tests: [test/e2e/handover.test.ts]
status: Approved
approval: { spec: "sha256:a26489bc1d16b61bd517607977ce1d97cbb797b3647e0bb14f8260af587d9f43", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer I want `npx doggo-stack <command>` to run the version my project installed, so that everyone on the project gets the same behaviour whatever npx has cached.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | In a project with DOGGO Stack set up, a command run from another copy runs the project's pinned runtime with the same arguments, input, output and exit status | test |
| AC-2 | `init`, `update`, `--help` and `--version` are not handed over, since each is about the copy that was started | test |
| AC-3 | The pinned runtime never hands over, so a command runs once | test |
| AC-4 | When the pinned runtime is missing, or does not match its record in the manifest, nothing is handed over: the command says so and points to `doctor` | test |

## Notes
- Milestone M4.
- TD-06 decided this on 2026-12-10, and drafting M4 found that it was never built. Today the copy that npx fetched runs against the project's files whatever its version.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
