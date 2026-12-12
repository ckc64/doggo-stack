---
id: S-050
title: "`update` takes out what a new version no longer ships"
type: feature
feature: update
after: [S-049]
priority: 2
tests: [test/e2e/update-removed.test.ts]
status: Approved
approval: { spec: "sha256:7e40b0ece8499f46e780ac6e3cde8c46a6129f3f5c00a849dd99e1ef39e8056c", gates: "sha256:be445a53f1c484d03475ecc92003f13b77f8bc5999a4dc310673a8dd572f488f", date: "2026-12-12" }
---

## Story
As a developer I want an updated project to look as if the new version had been installed there from the start, so that old rules, hooks and skills do not stay behind and keep acting.

## Acceptance criteria
| ID | Criterion | Verified by |
|---|---|---|
| AC-1 | A managed file that the new version does not ship is removed when the person has not changed it, and kept and reported when they have. A folder it leaves empty goes too, when DOGGO Stack made it | test |
| AC-2 | A merged entry that the new version ships differently is replaced where it stands, and one it does not ship is taken out, when the person has not changed it. One they changed is left and reported | test |
| AC-3 | A permission rule that the project's policy no longer holds is taken out of the agent's settings | test |
| AC-4 | Everything else in a merged file stays byte for byte as it was | test |
| AC-5 | On each fixture, an update leaves the same files and the same manifest as the new version's `init` on the untouched project | test |

## Notes
- Milestone M4. Covers exit criterion 3 in part.
- Today the install plan keeps on record whatever it does not plan, and never removes it (TD-50 item 37).
- The plan for removal already exists in `uninstall` (S-008), and takes out only what still matches the record (TD-39).

<!-- doggo-stack:record:start -->
<!-- written by the CLI at Done. Do not edit. -->
<!-- doggo-stack:record:end -->
