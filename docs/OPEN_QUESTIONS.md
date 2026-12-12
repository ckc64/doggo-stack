# DOGGO Stack: Open Questions

| | |
|---|---|
| Status | Updated 2026-12-12. M1 and M2 are merged into `main`. On 2026-12-10 the founder renamed the product DOGGO Stack (TD-48). On 2026-12-11 the founder answered the check left from OQ-16: the reference loop's router cases are not ported, and M3a's skills are written fresh. On 2026-12-11 the founder also chose the licence's copyright holder (OQ-33) and when to secure the npm name (OQ-34). The founder then closed the trademark check (OQ-37) and kept the name's "-stack" suffix: DOGGO Stack is the founder's own open source kit, not a company's product. On 2026-12-12 M3b was done, and the founder approved M4's stories. The founder also chose the second project of S-054, which is not named here because this repository is public. Nothing is waiting for the founder. |
| Related | [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md), [ROADMAP.md](ROADMAP.md) |

The rule for who decides what is at the top of [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md). In short: the CTO decides technical questions and records them. The founder decides vision, scope, legal and financial matters, releases and destructive operations.

Where the 37 questions stand:

| | Count | Where |
|---|---|---|
| Waiting for the founder | 0 | Section 1 |
| Decided by the founder | 12, the go ahead for M1 and M2, and the name. OQ-16's last checks were answered on 2026-12-11 | Section 2 |
| Decided by the CTO | 22 | Section 3 |
| Turned into scheduled tests | 3 | Section 4 |

Question ids are stable and are never reused.

---

## 1. Waiting for the founder

| Item | Why it is yours | Needed by | Blocks |
|---|---|---|---|
| Nothing at the moment | | | |

### Standing approvals

These are not questions. They are always yours.

- Every publish or release.
- Any change to the product vision, and any large change of scope.
- Any destructive operation.

---

## 2. Decided by the founder

On 2026-12-10 the founder accepted the CTO's recommendation on each of these and added one requirement.

| ID | Question | Decision |
|---|---|---|
| OQ-14 | Approve the v0.1 scope | Approved, with one addition: skills can run unattended or with a human in the loop. The design is in TD-34. |
| OQ-08 | The meaning of "Goal Loop" | Confirmed as defined in ARCHITECTURE.md section 6: one story is the goal, and the loop routes from disk, acts, records and routes again. Unattended running is wanted in v0.1. |
| OQ-16 | Reuse of the reference loop's content | Yes, in generalised form. The project stays unnamed. If that project is client work, checking that its tooling may be reused remains with the founder. On 2026-12-11 the founder answered that check: its router tests are not ported. S-016's cases are written from DOGGO Stack's own design, and S-016 AC-2 and M2 exit criterion 2 say so. Asked the same day about M3a, the founder chose that its skills are also written fresh from DOGGO Stack's own design, and are not adapted from that project's. Nothing more is taken from it. |
| OQ-21 | Audience and business intent | Open source, solo builder first, no commercial plan in v0.1. |
| OQ-02 | Licence and visibility | MIT. Public from v0.1.0. |
| OQ-23 | Spend cap for scenario tests | A small fixed cap per run. The CTO set it at 3 US dollars per scenario, so at most 12 per release run. The founder can change the number at any time. On 2026-12-11 the founder decided that the runs cost nothing. They run only on a Claude subscription, and the cap is kept as a limit on how much of the plan one scenario uses, in Claude Code's estimate (TD-31). |
| OQ-01 | Is the npm name `ckforge` free | Checked on 2026-12-10. The public registry returned "not found", so the name was free on that date. The product was renamed DOGGO Stack later that day, so the name that matters now is `doggo-stack` (OQ-34, TD-48). |
| OQ-35 | A one day hands on comparison with GSD Core and `bmad-loop` | Approved on 2026-12-10. It ran the same day in a disposable folder outside the founder's projects, which was deleted afterwards. Neither tool changes the decision to build (TD-21, TD-41). |
| OQ-36 | Should a goal be a group of stories again, as in the original brief? | Yes, in the light form recommended: optional `feature` and `points` on a story, a feature as the loop's goal, progress per feature (TD-43). |
| The go ahead | Start of implementation | Given on 2026-12-10 by approving the nine M1 stories. The planning documents were committed first. Nothing is published. |
| The go ahead for M2 | Start of M2 | Given on 2026-12-10 by approving the ten M2 stories, S-010 to S-019, after M1 was merged (TD-46). |
| OQ-33 | The name on the licence's copyright line | CkC64, the name on the founder's GitHub account. Chosen on 2026-12-11. LICENSE carries it. |
| OQ-34 | Whether to secure the npm name before v0.1.0 | After the trademark check (OQ-37): then the CTO prepares a first alpha, and the founder approves the publish itself. Chosen on 2026-12-11. The check was closed the same day, so the alpha is the next step. Until it is published the name is not reserved, and the package stays private. |
| OQ-37 | A trademark check on the name | Closed on 2026-12-11. DOGGO Stack is the founder's own open source kit for agent work, in the way of other people's personal skill collections and stacks, and no company stands behind it. A first search that day, of third party copies of the US and EU registers, found no live DOGGO mark for software: the one live US registration is for insurance brokerage, the two US filings for software are dead, and none was found in the EU. The founder judged that enough, and no formal search is made. |
| The name | What the product is called | DOGGO Stack, with `doggo-stack` for the package, the command and the GitHub repository. Decided on 2026-12-10, after `doggo` alone turned out to be taken. The commands `/unleash` and `/doghouse` come from the founder's brief for the rename (TD-48). |

---

## 3. Decided by the CTO

Each line is recorded with its alternatives and reasons in [TECHNICAL_DECISIONS.md](TECHNICAL_DECISIONS.md). You can reopen any of them.

| ID | Question | Decision | Record |
|---|---|---|---|
| OQ-31 | Build, or adopt an existing kit? | Build. GSD Core and `bmad-loop` are prior art to study. First based on documentation, then confirmed by a hands on check on 2026-12-10. Shown to the founder on 2026-12-10 and not vetoed. | TD-21 |
| OQ-03 | Names | `doggo-stack` for the package and the command, `.doggo-stack/` for the machine files, and no prefix on skill names: a name the project already uses stops the install. The founder chose the product name on 2026-12-10. The first answer was `ckforge`, `.ckforge/` and the prefix `ckf-`. | TD-22, TD-48 |
| OQ-04 | Vendored runtime | Yes. One readable file, pinned to the installed version. | TD-06 |
| OQ-05 | Files or a plugin | Files tracked in a manifest. A plugin channel later if asked for. | TD-05 |
| OQ-06 | Node version and operating systems | Node 22 or later. macOS and Linux in v0.1. Hooks written OS neutral from the start. Windows CI informational from M1, required in v0.3. | TD-23 |
| OQ-07 | Where stories and memory live | `docs/` by default. `docs/doggo-stack/` when the target subfolders already exist with content. | TD-24 |
| OQ-09 | Story format, and what is committed | Markdown with YAML front matter. The final record is committed. In flight state is local. | TD-25 |
| OQ-10 | Fix attempts before blocking | One by default, configurable. | TD-26 |
| OQ-11 | How strict is red before green | Required for `feature` and `fix`. Exempt for `refactor`, `chore`, `docs`. | TD-27 |
| OQ-12 | Kinds of criterion in v0.1 | `test` and `manual`. `driven` in v0.2. | TD-27 |
| OQ-13 | Flaky tests, slow suites, existing failures | Baseline refreshed only by a person. No automatic retries. A time limit per gate. | TD-27 |
| OQ-15 | Default writing voice | One optional setting, off by default, v0.2. | TD-29 |
| OQ-17 | Our stop gate or the native `/goal` | Ours in v0.1. Compared in M3a. | TD-26 |
| OQ-18 | Git workflow | The CLI only reads git. The agent asks before committing, or in unattended mode commits only under a standing authorisation. Attribution is a project setting. | TD-28, TD-34 |
| OQ-19 | Integrations and their order | GitHub, RTK, one code navigation tool, Headroom last. "CodeGraph" is taken to mean `colbymchenry/codegraph` unless you say otherwise. | TD-32 |
| OQ-20 | Second agent | Codex. The others are checked again before planning. | TD-17, TD-32 |
| OQ-22 | Parallel lanes | Not before v0.3. | TD-32 |
| OQ-24 | Telemetry | None. | TD-19 |
| OQ-25 | Monorepos | One gate list in v0.1. Path mapped gates in v0.3. The schema is reserved now. | TD-25, TD-32 |
| OQ-26 | Compatibility policy | Each release states its tested range. `doctor` warns and never blocks. | TD-30 |
| OQ-27 | Obsidian | The docs folder opens as a vault. Nothing more until asked. | TD-32 |
| OQ-28 | Issue tracker sync | After the pull request flow. | TD-32 |

Seven more decisions were recorded on 2026-12-10 in answer to an independent review. They close no question here, because the review raised points nobody had asked yet.

| Record | Decision |
|---|---|
| TD-35 | An unattended run starts only from a clean, known state, has limits the CLI counts, and commits only verified content. |
| TD-36 | The fingerprint is a hash of the working tree's content. Evidence is also bound to the gate settings and the locked spec. Approval is recorded in the story file. |
| TD-37 | Gate settings are approved by hash. A story that changes an existing test or a sensitive path needs a person to confirm. |
| TD-38 | Three evidence categories, and a precise statement of what Done claims. |
| TD-39 | Recover first, a manifest that can be rebuilt, and an uninstall that removes only what still matches. |
| TD-40 | The adapter returns a plan and never writes. Core imports no adapter. A small capability table per adapter. |
| TD-41 | M3 is split in two. More install fixtures. A hands on check of the prior art. The estimate moves to about 5 to 8 weeks. |

One more entry, TD-42, checks the plan against the founder's original brief, which is kept in [reference/ORIGINAL_BRIEF.md](reference/ORIGINAL_BRIEF.md). It places every item of the original that the shorter brief had dropped, and sends one of them to the founder as OQ-36.

TD-44 records the details settled while M1 was built: how entries are merged into the user's files and taken out again, what the manifest keeps, and what `doctor` reports.

TD-45 answers an independent review of the M1 code: a rebuilt record takes only exact matches for DOGGO Stack's, the lock can never be held twice, the recovery journal is checked in full before it is used, permissions are kept through recovery, and nothing is ever written inside `.git`. It closes no question here.

TD-48 records the founder's rename to DOGGO Stack and what follows from it: the five skills and their names, no prefix, a versioned JSON for a future dashboard, and how an install made under the earlier name is found. It answers OQ-03 again and adds OQ-37.

---

## 4. Scheduled tests

These were questions of fact. The design no longer depends on the answers (TD-33), and each has a place on the roadmap.

| ID | To find out | When | If the answer is bad |
|---|---|---|---|
| OQ-29 | Does the guard hook still run when the session is in bypass permission mode? | M3a | The guard gives no feedback in that mode. Whether a story is Done is unaffected. For unattended runs the approval class then rests on native deny rules alone, or the loop is not armed in that mode (TD-35). |
| OQ-30 | Do several hooks on one tool call interfere with each other? | M3a, and again before RTK is listed as compatible | RTK and DOGGO Stack cannot be used together until one changes. |
| OQ-32 | Does Claude Code read skills from `.agents/skills/`? | When the Codex adapter is planned | The adapter writes skills to two folders. |

Other checks on the roadmap that are not open questions:

- In M3a: compare our stop gate with the native `/goal`. In M3b: check whether it can carry unattended runs (TD-26, TD-34).
- Before any second adapter: check the current status of Cursor and Gemini CLI, which were reported as renamed or replaced in 2026 (TD-32).
- Done on 2026-12-10: the hands on check of GSD Core and `bmad-loop`. It also covered how GSD Core reads test reports and how its guards block. The result, and what is borrowed, is in TD-21.
- In M3b: confirm by recorded runs which mechanism refuses approval class commands in each permission mode, and do not arm the loop where none does (TD-35).
- In M4: review the default limits of an unattended run against real runs (TD-35).
- Done on 2026-12-11: the founder answered that M3a's skills are written fresh from DOGGO Stack's own design, not adapted from the reference loop's (OQ-16).
- In M3a: the guard hook asks before the agent edits either of its settings files. Claude Code has git ignore `.claude/settings.local.json`, which leaves it outside the fingerprint, so `story done` cannot list a change to it (TD-47 item 64). This is S-029 AC-4.
- In M3b: the guard refuses an agent's `loop pause` unless `next` says `stop` or `finished`, and a run is armed only when it is started. Without that, an unattended agent that disarms and arms again gets a new clock and a new story count. In M3a's human in the loop mode the person sees each run end and start, so nothing is refused there (TD-49 item 7).
- In M3a: the stop gate lets a session end on `stop` and `finished`, and the hooks check the loop's limits as the commands do (TD-47 items 83 and 84).
- In M3a: a hook that writes state takes the same lock as any command, and waits at most half a second for it. Check that this is short enough when Claude Code runs several hooks at once, alongside OQ-30 (TD-45).
- In v0.3, when the Windows job becomes required: start from the four causes its first run found. One is in DOGGO Stack itself: recovery must compare only the permission bits the file system keeps (TD-23).
- Before v0.4 is planned: research the six tools from the original brief that were never evaluated. CCUsage is looked at earlier, in v0.2 (TD-42).

---

## 5. Assumptions still in force

1. The unit of work is a story with acceptance criteria. A feature spec in the reference loop maps to one or more stories.
2. macOS and Linux come first. (TD-23)
3. Estimates assume one developer working with an AI pair, in focused days.
