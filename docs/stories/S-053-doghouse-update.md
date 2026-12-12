---
id: S-053
title: "`/doghouse` helps with an update"
type: feature
feature: skills
after: [S-049, S-047]
priority: 3
tests: [test/unit/content.test.ts]
status: Approved
approval: { spec: "sha256:de1be291bc11eafcad883f0cfe04729838caa7767141a671ffff3abdccfa033c", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer who works through the skills I want `/doghouse` to take me through an update, so that I know what changed and what to do about my own edits.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | Asked to update, `/doghouse` says which version is installed, and gives the person `npx doggo-stack@latest update` to run in their own terminal, where they see the plan and answer it | test |
| AC-2 | Once they say it is done, it runs `doctor`, and for each file they had changed it compares their copy with the new one and proposes a merged text, written only once they agree | test |
| AC-3 | It never runs the update itself, and never uses `npx` | test |
| AC-4 | The skill stays inside its size budget, and what is always loaded inside its own | test |

## Notes
- Milestone M4. Replaces the section that says there is no update command yet.
- The agent cannot run it: the pinned runtime holds only its own version, `npx` is ruled out by the constitution (TD-06), and the guard keeps changes to the agent's settings for a person, as the M3a sign off saw with `uninstall`.

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
