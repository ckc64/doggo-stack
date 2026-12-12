---
id: S-055
title: "README and quick start"
type: docs
feature: docs
after: [S-052, S-053, S-054]
priority: 3
tests: [test/unit/readme.test.ts]
status: Approved
approval: { spec: "sha256:ec0f7feb41a58446f13f5580ad23e52d43f1b0a5d99f8dab1c880bb3b3f70cb2", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer who has just found DOGGO Stack I want one page that takes me from install to a first verified story, so that I can judge it in half an hour.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | `README.md` says what DOGGO Stack is, what it puts in a project, how to install it, how to take a first story to Done, how to update and how to take it out again | test |
| AC-2 | It states what is needed: Node 22 or later, git, macOS or Linux, and the Claude Code versions it was checked on | test |
| AC-3 | Every command and every skill it names exists, and every link in it resolves | test |
| AC-4 | It covers each place where the second project or this one tripped a newcomer, and points to `docs/UNATTENDED.md` for running without a person | test |
| AC-5 | It reads clearly to a developer who has not seen DOGGO Stack, and claims no more than the tests show | manual |

## Notes
- Milestone M4. J1, J2 and G5 in the PRD.
- It is written late on purpose, from what people really trip on.
- A person from outside the project follows it cold in M5 (MVP_SCOPE release criterion 8). The package is not on npm before then, so the README gives the command that will work at the release.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
