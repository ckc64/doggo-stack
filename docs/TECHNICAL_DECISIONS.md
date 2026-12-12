# DOGGO Stack: Technical Decisions

| | |
|---|---|
| Status | Decided by the CTO under delegated authority on 2026-12-10. The founder approved the v0.1 scope the same day, so no entry is waiting on scope. The founder can reopen any entry. TD-35 to TD-41 were added the same day, in answer to an independent review. TD-42 checks the plan against the founder's original brief. The founder gave the go ahead for M1 the same day. TD-44 records details settled while building M1, and TD-45 answers a review of its code. M1 was merged the same day. TD-46 records how M2 is sliced into stories, which the founder approved. TD-47 records details settled while building M2. The founder renamed the product DOGGO Stack the same day, and TD-48 records what follows from that. On 2026-12-11 M2 was merged, and TD-49 records how M3a is sliced into stories. TD-50 records details settled while building M3a. TD-51 records how M3b is sliced into stories, which the founder approved the same day. TD-52 records details settled while building M3b. |
| Date | 2026-12-10 |
| Related | [ARCHITECTURE.md](ARCHITECTURE.md), [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) |

Each entry gives the decision, why, what was rejected, and what it costs. Where a decision once rested on an open question, the entry says how it was resolved.

The product was called CKForge until 2026-12-10. The entries before TD-48 keep that name, and the names of that time such as `.ckforge/` and the prefix `ckf-`, as they were written. TD-48 records the rename and what replaced each name.

## How decisions are made

On 2026-12-10 the founder delegated technical and architectural decisions to the CTO role, which is the AI partner working in this repository.

- **The CTO decides** technical questions, records each one here with the alternatives and the reason, and updates [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md). A minor point gets a reasonable default and does not stop the work.
- **The founder's approval is required** before changing the fundamental product vision, significantly reducing or expanding the agreed scope, anything that creates a legal or financial commitment, publishing or releasing, and any destructive operation.
- **Decision criteria**, in the founder's order: technical correctness, maintainability, simplicity, reliability, extensibility, developer experience, long term sustainability, cost and implementation complexity.

Status values used below:

- **Decided.** Decided by the CTO under that rule. The founder can reopen any entry.
- **Decided, scope approved.** The technical choice reduced the first release against the brief. The founder approved that on 2026-12-10.

## Index

| ID | Decision | Status |
|---|---|---|
| TD-01 | Three planes and one seam. The five layers become the content taxonomy. | Decided |
| TD-02 | Enforcement lives in the CLI and on disk. Hooks are fast feedback and fail open. | Decided |
| TD-03 | One npm package. No monorepo. | Decided |
| TD-04 | TypeScript, ES modules, Node 22 or later, one bundled file, no runtime dependencies. | Decided |
| TD-05 | Install by writing files tracked in a manifest. Not a plugin in v0.1. | Decided. Extended by TD-39. |
| TD-06 | A pinned runtime is vendored into the project. | Decided |
| TD-07 | Machine state in `.ckforge/`, human Markdown in a visible folder, in flight state local. | Decided |
| TD-08 | The next step is always derived from disk by a router. | Decided |
| TD-09 | Completion is gated on evidence the CLI observed. | Decided |
| TD-10 | The Goal Loop is a protocol with limits, not an engine. | Decided |
| TD-11 | Two tracks. Practices are not phases. Any phase can be entered from existing artifacts. | Decided, scope approved |
| TD-12 | One subagent in v0.1. | Decided, scope approved |
| TD-13 | Three hooks in v0.1. | Decided |
| TD-14 | Token cost is a budget enforced by tests, not a skill. | Decided |
| TD-15 | Approvals use native permission rules first, the guard second. | Decided |
| TD-16 | Integrations are optional descriptors. None ship in v0.1. | Decided, scope approved |
| TD-17 | Portability comes from open formats and one adapter seam. Second adapter deferred. | Decided. Extended by TD-40. |
| TD-18 | Three test levels, built test first. | Decided |
| TD-19 | No telemetry and no network at run time. | Decided |
| TD-20 | Git is required in v0.1. | Decided |
| TD-21 | Build CKForge. Do not adopt an existing kit. | Decided. Reviewed by the founder, not vetoed. Confirmed by a hands on check on 2026-12-10. |
| TD-22 | Names and namespaces. | Decided. Revised by TD-48. |
| TD-23 | Platforms: Node 22 or later, hooks written OS neutral from the first line. Includes what the first Windows CI run found. | Decided |
| TD-24 | One workspace folder for human Markdown, with a collision rule. | Decided |
| TD-25 | Story file format, and what is committed. | Decided |
| TD-26 | Goal Loop scope and limits in v0.1. | Decided. Item 2 is superseded by TD-34. |
| TD-27 | Verification rules: red, criterion kinds, fingerprint, baseline, flaky tests. | Decided. The fingerprint is redefined by TD-36. |
| TD-28 | Git workflow: the CLI only reads git. | Decided. Unattended commits are tightened by TD-35. |
| TD-29 | Output style is one setting. | Decided |
| TD-30 | Compatibility policy for the agent platform. | Decided |
| TD-31 | Scenario tests: four, capped, before releases. | Decided |
| TD-32 | Order of the deferred capabilities. | Decided |
| TD-33 | Designing around platform behaviour that is not confirmed. | Decided |
| TD-34 | Two run modes as an attribute of every workflow skill: human in the loop and unattended. | Decided, at the founder's request. Hardened by TD-35 and TD-37. |
| TD-35 | Limits and preconditions of an unattended run. | Decided, after review |
| TD-36 | The fingerprint is a content hash. Evidence and approvals are bound to spec and gate settings. | Decided, after review |
| TD-37 | Tests and verification settings are protected by the CLI. | Decided, after review |
| TD-38 | Three evidence categories, and a precise statement of what Done claims. | Decided, after review |
| TD-39 | Recovery: interrupted operations, a lost manifest, safe uninstall. | Decided, after review. Extended by TD-45. |
| TD-40 | The adapter contract, neutral events and a capability map. | Decided, after review |
| TD-41 | Build order inside v0.1, and a hands on check of the prior art. | Decided, after review |
| TD-42 | The plan reconciled with the founder's original brief. | Decided. Its one open point was answered by the founder (TD-43). |
| TD-43 | A goal can be a group of stories: optional `feature` and `points`, progress per feature. | Decided by the founder (OQ-36) |
| TD-44 | Details settled while building M1: the merge, the manifest's shape, collisions, the hook command, doctor. | Decided. Its weak point is closed by TD-45. |
| TD-45 | The M1 code review answered: a strict rebuild, a lock without races, a journal checked in full, permissions kept, `.git` never written. | Decided, after review |
| TD-46 | M2 as ten stories. Gates proposed and approved at `init`, their approval kept in its own file, the baseline per check, a review recorded through the CLI. | Decided |
| TD-47 | Details settled while building M2: the YAML library and the rule for bundled libraries, their licences in the bundle, the story file's rules, writes that say what they expect to find, the project config, the gates `init` proposes and how they are approved, and the workspace. | Decided |
| TD-48 | The rename to DOGGO Stack: `doggo-stack` everywhere a name is typed, five skills with no prefix led by `/unleash` and `/doghouse`, a versioned read format for a future dashboard, and an earlier install pointed to its own uninstall. | Decided. The name and the two commands are the founder's. |
| TD-49 | M3a as thirteen stories: skills and hooks call the pinned runtime, the handoff note goes through a new `handoff` command, the policy joins the config, and the agent's `loop pause` is an M3b matter. | Decided. The founder approved the stories on 2026-12-11. |
| TD-50 | Details settled while building M3a: what the constitution says and leaves to the skills, how content tests count tokens and check what a skill names, where the memory files are seeded, and `uninstall --dry-run`. | Decided |
| TD-51 | M3b as eleven stories: one unattended run for each session, the guard's refusal checked in each permission mode, a record for every run, the agent commits and the CLI checks, and the mode offered last. | Decided. The founder approved the stories on 2026-12-11. |
| TD-52 | Details settled while building M3b: when and how the preconditions of an unattended run are checked, the hook integrity check, `doctor --unattended`, the run record, the guard in an unattended run, the permission modes, the commit authorisation and its check, and the skills in an unattended run. | Decided |
| TD-53 | M4 as twelve stories: DOGGO Stack built through its own loop first, the install kept out of a project's linter and formatter, commands that run as printed, the handover of TD-06, `update` and what it removes and migrates, a second project, the README, and what use showed. | Decided. The founder approved the stories on 2026-12-12. |
| TD-54 | Details settled while building M4: how this repository runs its own install. | Decided |

---

<a id="td-01"></a>
## TD-01. Three planes and one seam

**Decision.** Organise CKForge as content (what the agent reads), control (the CLI) and state (files that persist), with one adapter seam to the agent. The five layers in the brief describe the content plane.

**Why.** The five layers are one platform's extension points. They have no place for state, the deterministic program, or the installer, which is where the product's value and risk are.

**Rejected.** Building around the five layers as given. It would produce a prompt pack shaped like Claude Code.

**Cost.** The brief's vocabulary changes slightly. The mapping is in ARCHITECTURE.md section 2.

<a id="td-02"></a>
## TD-02. Enforcement in the CLI, feedback in hooks

**Decision.** Anything that must be true is checked by the CLI against files. Hooks only give early feedback and exit successfully on their own errors.

**Why.** Hooks differ between agents, change between versions, are skipped in some run modes, and a failing hook must never block someone's work. The reference loop already uses this pattern: its guard fails open and a hard check runs before merge.

**Rejected.** Hooks as the enforcement point. It would make correctness depend on one platform's hook behaviour.

**Cost.** Some violations are caught at the next CLI call instead of at the moment they happen.

<a id="td-03"></a>
## TD-03. One package, no monorepo

**Decision.** A single npm package named `ckforge` with internal folders for `cli`, `core`, `adapters` and `content`.

**Why.** One maintainer, one release train, one thing to version. `npx` starts faster with one small package. Module boundaries inside one package give the same separation without workspace tooling.

**Rejected.** A monorepo with packages per adapter and per integration. It adds a build graph, cross package versioning and release tooling before there is a second thing to release.

**Revisit when.** A second artifact must be published on its own schedule, such as an adapter maintained by someone else, or a documentation site.

<a id="td-04"></a>
## TD-04. TypeScript, Node 22 or later, one bundled file, no runtime dependencies

**Decision.**

| Item | Choice |
|---|---|
| Language | TypeScript, strict mode, ES modules |
| Minimum Node | 22, the oldest release line still maintained at the time of writing. Expect to raise the floor to 24 when 22 reaches end of life in 2027. |
| Output | One readable, unminified JavaScript file |
| `dependencies` in the published package | None |
| Bundled at build time | At most two small libraries: a YAML parser (story front matter) and a format preserving JSON editor (`settings.json`) |
| Argument parsing, prompts, file globbing, hashing, test runner | Node built ins |
| Lint and format | One tool, development only |

**Why.** The reference loop is about 4,000 lines of Node with no dependencies and built in tests. It shows the approach is enough. A tool that people run through `npx` inside their repo should have the smallest possible supply chain. Bundling means the two libraries are fixed at build time and nothing is fetched at install.

**Rejected.**
- A CLI framework and a prompt library. Built ins cover ten commands and a few confirmations.
- Writing a YAML subset parser by hand. A classic source of bugs.
- A richer test runner. Nice to use, but one more moving part. Revisit if the built in runner slows the work.

**Cost.** Slightly more code for argument parsing and prompts. A bundled file is harder to audit than source, which is why it stays unminified.

**Resolved.** Node floor and operating systems in TD-23. Story format in TD-25, which confirms the YAML parser.

<a id="td-05"></a>
## TD-05. Files tracked in a manifest, not a plugin

**Decision.** `init` writes namespaced files into the repo and records each in a manifest with an ownership class (managed, seeded, merged) and a hash. Update and uninstall work from the manifest.

**Why.**

| | Files plus manifest | Claude Code plugin |
|---|---|---|
| Works for other agents | Same mechanism for all | Each agent has its own packaging |
| Teammates | Arrives with `git pull` | Each person installs once per clone, even when the plugin is enabled in committed settings |
| Visible in review | Yes, plain files in the diff | No, lives outside the repo |
| Project can adjust content | Yes | No |
| Update and uninstall | We build and test it | The platform does it |
| Hooks | Merged into `settings.json` (the delicate part) | Shipped in the plugin, no merge |
| Matches `npx ckforge init` | Yes | The command becomes a thin wrapper |

The decisive points are portability and that content arrives with the repo.

**Rejected for v0.1.** Plugin only. Also a hybrid with hooks in a plugin and the rest as files, which has two mechanisms to explain and test.

**Cost.** We own safe install, update and uninstall. That is the whole of M1. The `settings.json` merge must be reversible.

**Revisit when.** M1 shows the merge cannot be made reliable, or users ask for a plugin. A plugin channel is a "could have".

**Resolved.** Decided as written. This was OQ-05.

**Extended by TD-39,** which says how an interrupted operation is recovered, and what `uninstall` does when the manifest is missing or wrong.

<a id="td-06"></a>
## TD-06. Vendored, pinned runtime

**Decision.** `init` copies one JavaScript file to `.ckforge/bin/ckforge.mjs`. Hooks and skills call `node .ckforge/bin/ckforge.mjs`. `npx ckforge <command>` hands over to that file when it exists, so everyone on a project runs the version the project installed.

**Why.**

| Option | Problem |
|---|---|
| `npx ckforge` on every hook | Slow start, needs the network on a cold cache, version can differ per machine |
| Dev dependency | Only works in Node projects |
| Global install | Version differs per machine. An extra setup step for each person |
| **Vendored file** | A build artifact is committed to the user's repo |

Precedent: the Gradle wrapper, the Maven wrapper and Yarn's committed release file all solve the same problem this way.

**Cost.** A file of roughly 100 to 300 KB in the user's repo, changed on each update. It runs automatically through hooks, so changes to it in a pull request deserve review. `doctor` verifies its hash.

**Resolved.** Decided as written. This was OQ-04.

**Found on 2026-12-12.** The handover from `npx` was never built. Today the copy that `npx` started does the work itself, whatever version the project has. S-048 builds it (TD-53 item 4).

<a id="td-07"></a>
## TD-07. Where state lives

**Decision.**

| What | Where | In git |
|---|---|---|
| Config, manifest, runtime | `.ckforge/` | Yes |
| Checkpoints, gate logs, armed loop, handoff | `.ckforge/local/` | No |
| Stories, memory, decisions | A visible folder, `docs/` by default, configurable | Yes |
| Final verification record of a story | A block inside the story file, written at Done | Yes |

**Why.** Markdown tools do not show dot folders, so human files must be visible to be useful in Obsidian or any editor. In flight state is bulky and changes constantly (the reference loop's state folder has over 300 files), so committing it would bury real diffs. The small final record gives history and sharing without the noise.

**Rejected.** Everything under `.ckforge/` (invisible to Markdown tools). Everything committed (noise, merge conflicts between branches). Everything local (nothing survives a fresh clone).

**Cost.** A fresh clone has the stories and their final records but no local evidence. Status on that machine is "recorded, not re-verified here" until a gate runs or CI confirms.

**Resolved.** The folder rule is in TD-24 and the story format in TD-25.

<a id="td-08"></a>
## TD-08. A router derives the next step from disk

**Decision.** `ckforge next` is a pure function of the story files, the local checkpoint and git. Skills and hooks ask it. The agent never works out progress from the conversation.

**Why.** This is the core of the reference loop and the reason it survives context clears. It also makes the behaviour testable as a table of cases.

**Rejected.** A progress file the model maintains. A task list held in the conversation.

**Cost.** Every new phase or rule needs a router case and a test.

<a id="td-09"></a>
## TD-09. Completion is gated on observed evidence

**Decision.** A story reaches Done only through `ckforge story done`, which requires: a locked spec that has not changed, the story's tests seen failing then passing, every project gate passing on the current fingerprint with no new failures against the baseline, every criterion covered by a named test or signed off by a person in a terminal, and no open critical or high review finding.

**Why.** Each condition closes a specific way an agent can be wrong while sounding right. The table is in ARCHITECTURE.md section 7.

**Rejected.**
- Trusting the agent's summary, with strong wording in the instructions. Instructions are context, not enforcement.
- A second model judging the transcript. It judges what was said, not what happened.
- Cryptographic signing of evidence. The agent has the same file access as the CLI, so a local signature proves little. CI is the honest answer.

**Cost.** Friction on small changes. Mitigated by story types that are exempt from the red observation and by manual sign off. The claim must stay honest: this stops carelessness, not forgery.

**Resolved.** The detailed rules are in TD-26 (fix attempts) and TD-27 (red rule, criterion kinds, baseline, flaky tests).

<a id="td-10"></a>
## TD-10. The Goal Loop is a protocol with limits

**Decision.** Route, act, record, route again, until Done, Blocked, Waiting or Budget. Built from the router, one skill and an optional stop gate. One fix attempt per failed gate by default. A repeated failure with no recorded progress blocks.

**Why.** The brief rules out a custom execution engine, and none is needed. The platform already runs the agent. What it lacks is a deterministic answer to "what next" and "are we done".

**Rejected.** An orchestrator process that drives the agent. A loop with no cap. Relying only on the native `/goal`, whose judge reads the transcript and cannot run tools.

**Cost.** In interactive mode the loop depends on the skill being followed. The stop gate reduces that. The CLI gate removes any effect on correctness.

**Resolved.** Scope and limits are in TD-26. The comparison with the native `/goal` is a scheduled test in M3a. The founder confirmed the meaning of the term on 2026-12-10 and asked for unattended running in v0.1 (TD-34).

<a id="td-11"></a>
## TD-11. Two tracks

**Decision.** A definition track (discovery to stories, with the user) and a delivery track (one story through the loop). TDD, testing and debugging are practices inside delivery, not steps after it. Each phase checks for artifacts, not for earlier phases.

**Why.** A twelve step line forces a PRD onto a bug fix and treats testing as something that happens after coding, which contradicts TDD as the default.

**Cost.** The lifecycle picture in the brief changes. v0.1 ships the delivery track and one planning skill.

**Scope approved.** The founder approved shipping the definition track in v0.2 on 2026-12-10 (OQ-14).

<a id="td-12"></a>
## TD-12. One subagent in v0.1

**Decision.** Ship one subagent: a read only reviewer with a fresh context. Product analyst, architect, developer, test engineer and debugger are not subagents.

**Why.** A subagent earns its cost in two cases: the work would flood the main context, or the judgement must be independent of the author. Review is both. The other roles fail on facts about the platform: subagents cannot ask the user questions, so interactive roles cannot live there; they start without the session's context, so debugging there starts blind; and they do not start with the project's skills loaded unless these are named for preloading.

**Rejected.** Six personas. They add always loaded descriptions and fresh contexts without adding capability.

**Revisit when.** Parallel lanes arrive. Then a builder subagent per lane is justified, as in the reference loop.

**Scope approved.** Six roles were named in the brief. The founder approved shipping one on 2026-12-10 (OQ-14).

<a id="td-13"></a>
## TD-13. Three hooks in v0.1

**Decision.**

| Hook | Event | Does |
|---|---|---|
| Digest | Session start | Prints `status --brief`. |
| Guard | Before tool use | Denies writes to protected paths, asks on the approval list, fails open on its own errors. In unattended mode it denies where it would ask, and the loop blocks (TD-34). |
| Stop gate | Stop | Silent unless a loop is armed. Then continues the loop if an action remains. |

**Why not the others in the brief.**

| Proposed hook | Why not |
|---|---|
| Run tests after edits | Slow, and floods the context. Gates run at defined points through the CLI. |
| Format after edits | The project's formatter already does this. Opt in later. |
| Progress updates | A side effect of CLI commands, not a hook. |
| Session summary | Needs a model. Done by the handoff skill while the context is live. |

**Facts relied on.** Session start output is injected up to 10,000 characters. A Stop hook can block with a reason, does not run on user interrupt, and the platform ends the turn after eight consecutive continuations. Checked against the documentation on 2026-12-10.

<a id="td-14"></a>
## TD-14. Token cost is a budget enforced by tests

**Decision.** Fixed overhead of about 1,200 tokens per session, with a budget per item and a test in CI that fails when content grows past it. No token optimisation skill.

**Why.** A measurable limit on our own content is the only token claim we can prove. Advice to the model about frugality costs tokens and cannot be verified.

**Cost.** Skill descriptions must be short (about 300 characters each), which takes editing effort.

<a id="td-15"></a>
## TD-15. Approvals: native rules first

**Decision.** A policy in `config.json` with three classes (never, approval, standing authorisation) is rendered into the agent's own ask and deny rules. The guard hook covers what prefix matching misses. CKForge never merges, never force pushes and never pushes to the default branch.

**Why.** The platform's rules are evaluated by the platform and survive our bugs. Its documentation states that prefix matching is not a security boundary, so the guard is needed as well, and a sandbox is recommended for real isolation.

**Resolved.** Git workflow in TD-28. Bypass mode in TD-33.

<a id="td-16"></a>
## TD-16. Integrations are optional descriptors

**Decision.** An integration is a small descriptor: what it provides, how to detect it, tested versions, what enabling writes, what it conflicts with. Nothing is enabled by default. None ship in v0.1.

**Why.** Every integration is a standing compatibility cost against someone else's releases. The reference loop works with none of them. Users who do not have a tool should pay nothing for it, in tokens or in risk.

**What is known about the candidates.** This table is filled from research on 2026-12-10 and must be checked again before each integration is built.

| Candidate | What it is | How it attaches to Claude Code | Licence | Note for CKForge |
|---|---|---|---|---|
| MCP (generic) | The open protocol for tools | Project MCP config | Open | CKForge needs no MCP server of its own. |
| GitHub | Pull requests, CI status | The `gh` CLI | | First integration to build (v0.2). No MCP server needed. |
| RTK (`rtk-ai/rtk`) | A Rust CLI that shortens command output | Its own installer adds a hook before tool use that rewrites shell commands (`git status` becomes `rtk git status`) | Apache-2.0, with a source available engine. An Apache only build exists. | **Shares our hook point.** It depends on a hook rewriting the command. There are user reports of that rewrite being dropped when several hooks match the same call. Our guard also matches shell calls, so this must be tested before we claim compatibility. |
| Serena (`oraios/serena`) | Symbol level code navigation through language servers | MCP server | GPL-3.0 for the application | We would only detect and configure it, never bundle it. Overlaps with CodeGraph. |
| CodeGraph | **The name is ambiguous.** The most used project by a wide margin is `colbymchenry/codegraph`: a code graph in a local SQLite index | MCP server, plus a section it adds to `CLAUDE.md` and a permission entry | MIT | Confirm which project is meant (OQ-19). It edits `CLAUDE.md`, which CKForge deliberately does not. |
| Headroom (`headroomlabs-ai/headroom`) | A Python layer that compresses context | Starts a local proxy and launches the agent through it with a custom API base URL. Also ships an MCP server | Apache-2.0 | **Different trust level.** It sits between the agent and the model provider. Overlaps with RTK. There is an open report of the large context window being lost behind a custom base URL. Lowest priority, and only ever by explicit user choice. |
| Obsidian | A Markdown vault application | Opens the visible docs folder | | Needs almost nothing. See TD-07. |

**Conflicts to declare in descriptors.** RTK and Headroom both compress tool output, at different layers. Serena and CodeGraph both add code navigation tools that overlap each other and the agent's built ins. Headroom can install Serena itself. Stacking these without thought costs tokens instead of saving them.

**Suggested order when the time comes.** GitHub, then RTK (after the hook test above), then Serena or CodeGraph (one, not both by default), then Headroom.

**Resolved.** The order is in TD-32 and hook coexistence in TD-33. **Scope approved.** The founder approved shipping no integrations in v0.1 on 2026-12-10 (OQ-14).

**Six more candidates** come from the founder's original brief and are not yet researched: Caveman, Ponytail, TokenEconomizer, TOON, MarkItDown and CCUsage. See TD-42.

<a id="td-17"></a>
## TD-17. Portability through open formats and one seam

**Decision.** Write content to the open formats (`AGENTS.md` for instructions, `SKILL.md` for skills). Keep core free of agent knowledge. Build one adapter. Recommend Codex as the second.

**Why.** Content that follows the standards moves between agents with little change. What differs is hooks and subagents, and TD-02 means correctness does not depend on them. An abstraction designed with one implementation is usually wrong, so the interface stays a sketch until the second adapter exists.

**Why Codex second.** The reference loop already keeps its skills and guard usable from Codex by hand, with a test that checks parity. That is direct evidence of need and a ready comparison.

**Agent snapshot.** Filled from research on 2026-12-10. Check again when each adapter is built.

| Agent | Instructions | Skills folders it reads | Hook before tool use that can block | Turn end hook that can force a continue | Subagents | Hook config |
|---|---|---|---|---|---|---|
| Claude Code | `CLAUDE.md`, `.claude/rules/`. Reads `AGENTS.md` only when no `CLAUDE.md` exists. | `.claude/skills/`. No shared folder confirmed. | Yes | Yes (`Stop`, block with a reason) | Yes. Cannot ask the user. | `.claude/settings.json` |
| Codex | `AGENTS.md` | `.agents/skills/` | Yes | Yes (`Stop`, block with a reason) | Yes (`.codex/agents/*.toml`) | `.codex/hooks.json` |
| Cursor (its documentation now uses the name Grok Build and keeps the `.cursor/` paths) | `AGENTS.md`, `.cursor/rules/` | `.agents/skills/`, `.cursor/skills/`, and also `.claude/` | Yes | Yes (follow up message, loop limit 5 by default) | Yes (also reads `.claude/agents/`) | `.cursor/hooks.json`. Also loads Claude Code hooks. |
| OpenCode | `AGENTS.md`, with `CLAUDE.md` as fallback | `.opencode/skills/`, `.claude/skills/`, `.agents/skills/` | Through a JavaScript plugin | None documented | Yes | `.opencode/plugins/` |
| Gemini CLI | `GEMINI.md`. `AGENTS.md` only through a setting. | `.gemini/skills/`, `.agents/skills/` | Yes | Yes (deny after the agent turn forces a retry) | Yes | `.gemini/settings.json` |

What this snapshot says:

1. **`.agents/skills/` is the shared convention.** All four other agents read it. Claude Code is the exception. A second adapter is mostly "also write the skills there" plus that agent's hook file.
2. **Cursor and OpenCode already read `.claude/skills/`.** Part of the Claude Code output may work there unchanged. Worth one quick test before any adapter is written.
3. **Stop hooks exist on three of the four.** The stop gate is more portable than expected. OpenCode is the gap, and TD-02 covers it.
4. **Two of the brief's targets are moving.** Research reports that Cursor was renamed Grok Build at the end of November 2026, and that Gemini CLI's documentation says it was replaced by Antigravity CLI for unpaid and consumer users in June 2026. Both should be confirmed before either adapter is planned (OQ-20). This is a good reason not to build adapters early.

**Resolved.** Codex is second (TD-32).

**Extended by TD-40,** which fixes the adapter's contract now, so that the first adapter is built to it. The shape of the interface stays a sketch.

<a id="td-18"></a>
## TD-18. Three test levels, test first

**Decision.** Unit tests for pure core modules. End to end tests that run the real CLI in temporary git repos built from fixtures. A few scenario tests that run the agent headless and assert on the files it leaves. Plus a budget test for token counts. Core and CLI are built test first.

**Why.** The installer and the ledger are deterministic and must be exact, which suits TDD. Content cannot be unit tested, so it gets scenarios and real use.

**Fact relied on.** The agent's headless mode runs project hooks, and its bare mode skips them. Scenarios that test hooks must not use bare mode.

**Cost.** Scenario tests spend real tokens and are slower, so they run before releases, not on every change.

**Resolved.** TD-31. The founder accepted a small fixed cap, set at 3 US dollars per scenario (OQ-23). On 2026-12-11 the founder decided that the runs cost nothing: they run only on a Claude subscription (TD-31).

<a id="td-19"></a>
## TD-19. No telemetry, no network at run time

**Decision.** The runtime never opens a network connection. No usage data is collected. Only `init` and `update` reach the registry, through `npx`.

**Why.** The tool runs inside private repos through automatic hooks. Any network behaviour there needs a level of trust a new project has not earned. It also keeps hooks fast and usable offline.

**Cost.** No usage data to guide priorities. Feedback comes from issues and from dogfooding.

**Resolved.** Decided as written. This was OQ-24.

<a id="td-20"></a>
## TD-20. Git is required in v0.1

**Decision.** `init` refuses to run outside a git repository.

**Why.** Fingerprints, baselines, the "one reviewable commit" install and the final undo all rest on git. Supporting no version control means a second, weaker implementation of each.

**Cost.** Excludes a small number of projects. Stated clearly in the README.

---

Decisions TD-21 to TD-33 were made on 2026-12-10 after the founder delegated technical decisions. Each one closes one or more entries in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

<a id="td-21"></a>
## TD-21. Build CKForge. Do not adopt an existing kit

**Closes.** OQ-31.

**Decision.** Build CKForge as its own package. Treat GSD Core and `bmad-loop` as prior art to learn from, not as a base.

**Alternatives.**

| Option | Assessment |
|---|---|
| Adopt GSD Core as it is | It brings a complete planning method and its own document tree. Its strongest code gate covers the red phase, and phase verification is done by a model. The original repository was archived in mid 2026 and work continued under a new organisation, which is a sustainability question. The founder would trade a working loop for someone else's method. |
| Adopt BMAD with `bmad-loop` | An external Python orchestrator in early beta, tied to one method. It conflicts with three constraints in the brief: no execution engine, a Node toolchain, and working inside the agent's own session. |
| Build CKForge on top of one of them | Inherits their method and their release schedule. The parts that make CKForge different (manifest installer, story level gate, spec lock) would still have to be written. |
| **Build standalone** | The most work, in a crowded field. Fits the founder's proven loop and keeps the dependency surface at zero. |

**Why.** The product is the founder's own loop made installable. Neither alternative can carry that without replacing its method.

**Cost and honesty.** This first rested on documentation research alone. The hands on check below came later and covers the follow up that was promised here: how GSD Core reads test reports, how its guards block, and what to borrow. If real use during M4 shows one of the two tools is plainly better, that goes to the founder as a vision question.

**Limit of authority.** Building is what the brief directs, so this needs no approval. Deciding not to build would change the vision and would be the founder's call.

**Founder review.** Shown to the founder on 2026-12-10. Not vetoed.

**Hands on check, 2026-12-10.** The independent review of 2026-12-10 pointed out, as this entry did, that the decision rested on reading and not on use. TD-41 scheduled a one day comparison and the founder agreed to it (OQ-35). This is the result.

*What was done.* GSD Core 1.24.0 (the npm package `@opengsd/gsd-core`) and `bmad-loop` 0.13.2 (from its tagged source) were installed into disposable copies of a fixture project. The work ran with a stand in home folder, inside a sandbox that could not write to the founder's real home folder. Both installers and GSD Core's uninstaller were run, and the manual uninstall steps of `bmad-loop` were followed as written. The gates of both tools were called directly, with passing and with failing tests. The findings that matter most were then checked a second time against the downloaded source. The folder was deleted afterwards.

*What was not done.* No agent session was started and no model was called. TD-41 asked for one small story to be run through each tool. That did not happen. The loops were read in the source and exercised through the tools' own tests, so the answers to question C rest on reading and on those tests.

| Question | GSD Core | `bmad-loop` |
|---|---|---|
| A. Does the tool itself observe the checks, and notice stale results? | Partly. It runs no tests. A program files a verdict that the model wrote, and takes a hash of the files the model listed. A phase was marked complete on a verdict typed by hand while the tests were failing. It does notice when a listed file changes afterwards. | Yes, once set up. Its program runs the commands and decides by exit code. It ships with no commands configured, and nothing ties a result to the state of the files. |
| B. Does it uninstall cleanly? | Mostly. The user's own entries and files were kept. It left a few empty folders and one leftover setting, and it wrote a settings file back in a different layout. | No. There is no uninstall command. The written procedure has seven manual steps and misses one of the four lines the installer adds to `.gitignore`. |
| C. Does its loop stop at a human gate? | No. In its automatic mode the instructions tell the model to answer a human checkpoint with "approved". | Yes, as a real pause in the program, by default at the end of an epic. Any process that can run the resume command can pass it. |

*Result.* Neither tool does all three well. TD-21 stands, and nothing goes back to the founder as a vision question. Each tool turned out better than its documentation suggested in one place: GSD Core at noticing stale results and at uninstalling, `bmad-loop` at running the checks itself and at pausing.

*Taken into the build.*

| What | Seen in | Where it goes |
|---|---|---|
| Whoever reads stored evidence gets `stale`, `missing` or `unreadable` when it does not match. Never a silent pass. | GSD Core | M2, with the fingerprint (TD-36) |
| A gate with no check configured reports "not run". It is never a pass. "Ran nothing" and "did not run" are recorded as different things. | `bmad-loop` | M2 (TD-27) |
| A check that could not start, for example because its command is missing, pauses the loop and does not use up a fix attempt. | `bmad-loop` | M3b (TD-35) |
| Reading test reports for counts and names. | GSD Core | Not in v0.1. Its reader covers five report formats, and it still accepted a record typed by hand, because the tool had not watched the run. Trust comes from running the command ourselves. Exit codes stay the verdict (TD-27). |

*What it confirmed in our own design.*

- Both tools write a path that exists on one machine only into settings that a team shares. CKForge's hook entry uses a path relative to the project.
- With no terminal attached and no flags, GSD Core installs into the home folder. CKForge never writes outside the project, and with no terminal and no `--yes` it changes nothing.
- GSD Core's gate exits with success even when it reports a block, and the model chooses which files the hash covers. CKForge's gate exits with a failure, and its fingerprint covers the whole working tree (TD-36).
- `bmad-loop` starts agent sessions with permission prompts switched off, and works in place on the checked out branch by default. CKForge starts no sessions at all (TD-10).
- GSD Core puts the hooks of a local install in the personal settings file and leaves the shared one alone. CKForge keeps the shared file, so a whole team gets the same hooks. The price is the reversible merge that M1 has to prove.
- Neither tool ties an approval to a person. CKForge asks in a terminal (TD-36, TD-37). That shows a terminal was there, not who sat at it, and CKForge's documents must not claim more than that.

<a id="td-22"></a>
## TD-22. Names and namespaces

**Closes.** OQ-03. Sets the fallback for OQ-01.

**Decision.** The command is `ckforge`. The machine folder is `.ckforge/`. Every skill and subagent carries the prefix `ckf-`. The package name is `ckforge`. If that name is taken at publish time, publish a scoped package whose binary is still `ckforge`. `package.json` stays `"private": true` until a release is approved, so an accidental publish is impossible.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| No prefix | Shortest to type | Collides at once. Real projects already have skills called `debug`, `next`, `gate` and `test`. The reference loop does. |
| `ck-` | Very short | Too likely to collide with other tools. |
| `ckforge-` | Unmistakable | Long for something typed many times a day. |
| **`ckf-`** | Short and distinctive | Slightly cryptic on first sight. |

**Cost.** With a scoped package the first command becomes `npx @scope/ckforge init`, which differs from the brief. The name was checked on 2026-12-10 at the founder's request. The public registry returned "not found", so `ckforge` was free on that date. A free name is not a reserved one (OQ-34).

**Revised.** On 2026-12-10 the founder renamed the product DOGGO Stack. TD-48 replaces these names with `doggo-stack` and `.doggo-stack/`, and drops the prefix.

<a id="td-23"></a>
## TD-23. Platforms

**Closes.** OQ-06.

**Decision.** Node 22 or later (TD-04). macOS and Linux are supported in v0.1. Hooks and the runtime are written OS neutral from the first line: invoked as `node <file>`, no shell syntax inside hook commands, paths through Node's path module, no reliance on symlinks or POSIX permissions. A Windows CI job runs from M1 as informational and becomes required in v0.3.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Windows required in v0.1 | Widest reach on day one | Doubles the fixture and debugging work before there is one user. |
| Ignore Windows until v0.3 | Cheapest now | Shell and path habits get baked into every hook and must be rewritten. |
| **Portable habits now, informational CI** | Costs almost nothing when started on day one. Drift is visible early. | One more CI job, and some failures to triage. |

**First run of the Windows job, 2026-12-10.** On pull request #1, 204 of the 226 tests passed on Windows. The 22 failures have four causes.

- **Paths, 8 tests.** The tests compare the temporary folder's path in the short form Windows gives it with the long form that git reports.
- **Line endings, 2 tests.** The Windows checkout gives CKForge's own content files CRLF line endings, so a test that turns LF into CRLF doubles the carriage returns. A `.gitattributes` file that keeps LF on every checkout settles it.
- **`npm`, 1 test.** On Windows the command is `npm.cmd`.
- **Permissions, 11 tests.** Windows keeps one permission bit, read only. Most of these tests check permissions that Windows cannot hold. The four interruption tests show a gap in CKForge itself. Since TD-45, recovery compares a file's permissions as well as its content. The runtime is recorded with mode 755 and reads back on Windows as 666, so after an interrupted `init`, recovery took it for a file the person had changed, left it in place and reported it. Nothing of the person's is lost, but they have to delete the file by hand. This is a reliance on POSIX permissions, which this decision rules out, and the job caught it.

**What is done about it.** Nothing in v0.1, which does not support Windows. The list above is where the Windows work starts in v0.3, when the job becomes required. The fix in CKForge is to compare only the permission bits that the file system keeps. File systems on macOS and Linux that keep none, such as FAT drives and some network shares, are checked at the same time.

<a id="td-24"></a>
## TD-24. One workspace folder for human Markdown

**Closes.** OQ-07.

**Decision.** One configurable root, `paths.workspace`, default `docs`. Stories live in `<workspace>/stories/` and memory in `<workspace>/memory/`. If either subfolder already exists with content, `init` proposes `docs/ckforge/` as the workspace and shows that in the plan. An existing PRD or architecture document is adopted by path, wherever it is.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Always `docs/ckforge/` | Never collides | Buries stories a level deeper and makes them look like tool internals. |
| `.ckforge/` | Everything in one place | Invisible to Markdown tools. Rejected in TD-07. |
| Ask every time | Full control | One more prompt on every install. |
| **Default `docs`, move on collision** | Predictable in a new project, safe in an existing one | Two possible layouts to document. |

**Why the trigger is a collision.** "The folder has content" is a judgement. "The target subfolder exists" is a fact the installer can test.

<a id="td-25"></a>
## TD-25. Story file format, and what is committed

**Closes.** OQ-09.

**Decision.** A story is one Markdown file with YAML front matter and a criteria table. Front matter fields in v0.1: `id`, `title`, `type`, `after`, `priority`, `tests`, `status`. The CLI is the only writer of `status` and of the record block at the end of the file. The file is parsed with a bundled YAML library and checked against a strict schema. Unknown fields are rejected. The final record is committed with the story. Checkpoints and logs stay local. The gate schema in config reserves an optional `when` list of path patterns per gate, implemented in v0.3.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Bold header lines read by pattern, as in the reference loop | No parser | Not a standard. No other tool reads it. |
| A JSON file beside each story | Exact | Two files that drift apart. Unpleasant to read. |
| A hand written YAML subset parser | No dependency | A well known source of bugs. |
| **Front matter with a bundled parser** | The format agents, GitHub and Obsidian already understand. Skill files use the same convention. | One bundled library, within the TD-04 allowance. |

**Cost.** A field the CLI owns sits in a file agents edit. The guard hook and a hash check in the CLI both cover it.

**Added by TD-42.** `priority` is an integer, and 1 is the highest. Until the CLI exists, `status` in CKForge's own stories is kept by hand. Two optional fields, `feature` and `points`, were added by TD-43.

<a id="td-26"></a>
## TD-26. Goal Loop scope and limits in v0.1

**Closes.** OQ-10, OQ-17, and the technical part of OQ-08.

**Decision.**

1. The goal is one story's approved criteria. After Done, `next` names the next eligible story by priority and dependencies, so a backlog is worked in order without a separate queue file.
2. ~~v0.1 is interactive only. Unattended ticks arrive in v0.3, after standing authorisations exist.~~ Superseded on 2026-12-10. The founder asked for both modes in v0.1. See TD-34.
3. One fix attempt per failed gate by default (`loop.maxFixAttempts`), then block. A repeat of the same failure with no recorded progress blocks whatever the setting.
4. CKForge ships its own stop gate in v0.1, active only while a loop is armed. It is compared with the native `/goal` in M3a and removed if the native feature proves as reliable.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Unattended in v0.1 | The reference loop's most valuable mode | Needs trusted gates and standing authorisations first. Unattended running on an unproven engine risks wasted tokens and wrong commits. |
| A separate queue file, as in the reference loop | Easy to reorder by hand | A second source of truth that can drift from the story files. |
| A higher attempt cap | Fewer interruptions | More thrashing, and more temptation to loosen a test. |
| Native `/goal` only | No code to maintain | Its judge reads the transcript and cannot check the disk. |

**The founder's answer, 2026-12-10.** The definition is confirmed (OQ-08). One change: unattended running is wanted in v0.1, beside human in the loop. TD-34 records how.

<a id="td-27"></a>
## TD-27. Verification rules

**Closes.** OQ-11, OQ-12, OQ-13.

**Decision.**

| Rule | v0.1 |
|---|---|
| Red before green | Required for story types `feature` and `fix`. Exempt: `refactor`, `chore`, `docs`, which rely on the full gate and the review. The type is part of the locked spec, so it cannot be changed quietly to skip the rule. |
| What counts as red | The story's test files, run through the project's test command, exit with a failure. v0.1 trusts exit codes. |
| Criterion kinds | `test` and `manual`. A manual criterion may carry a note and paths to evidence the agent gathered. A person still signs off in a terminal. `driven` becomes a kind of its own in v0.2. |
| Fingerprint | A hash of the content of the working tree. Defined in TD-36, which replaces the first definition (the current commit plus a hash of the diff), because that one changed on every commit. |
| Baseline | Records checks that fail before a story starts. A story may not add failures. Refreshed only by a person in a terminal. |
| Flaky tests | No automatic retry. A failure blocks and a person decides. |
| Slow suites | A time limit per gate, configurable. A timeout is a failure. |

**Alternatives considered.**

| Choice | Rejected option | Why rejected |
|---|---|---|
| Red rule | Required for every type | Makes refactors and docs awkward and invites fake tests written only to satisfy the rule. |
| Red rule | Recorded, never required | The claim "TDD by default" becomes impossible to verify. |
| Evidence of red | Parse test reports for counts and names | Richer, but one parser per test runner. Exit codes are universal. GSD Core's approach was studied on 2026-12-10 and this stays out of v0.1 (TD-21). |
| Flaky tests | Retry automatically | Hides real intermittent bugs and teaches the loop that a failure is negotiable. |
| Criterion kinds | `driven` in v0.1 | It matters for mobile and visual work, but needs an evidence store and a way to judge artifacts. The manual kind with evidence paths bridges the gap. |

**Cost.** In v0.1, behaviour that only shows in a running app is signed off by a person.

<a id="td-28"></a>
## TD-28. Git workflow

**Closes.** OQ-18.

**Decision.** v0.1 creates no branches, commits, pushes or pull requests on its own. The CLI only reads git. In human in the loop mode the agent asks before committing. In unattended mode it commits only under the project's standing authorisation, and not on the default branch unless a second setting allows it (TD-34). One branch per story is recommended and not required. Attribution lines in commits are a project setting. CKForge imposes no default and removes nothing.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| The CLI commits at Done | One clean commit per story | Takes over a decision that belongs to the developer. A wrong commit on a shared branch is hard to take back. |
| Enforce a branch per story | Clean isolation | Breaks trunk based teams and is heavy for a one line fix. |
| A worktree per story, as in the reference loop | Strong isolation, allows parallel work | Too much machinery for the first release. |
| **Read only** | Least surprise in an existing repo. Cannot damage history. | The developer does the git steps, or approves them. |

<a id="td-29"></a>
## TD-29. Output style is one setting

**Closes.** OQ-15.

**Decision.** A `style` key in config names an optional voice. When it is set, one short block is added to the constitution. It is unset by default. Skills never carry style text. CKForge ships a plain language preset that can be switched on. Planned for v0.2.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| A style block in every skill, as in the reference loop | Always applied | Costs tokens on every skill load and must be kept in sync by hand. |
| The agent platform's own output style feature | Native | Different on every agent. |
| No support | Simplest | The founder's projects use a voice today. |

<a id="td-30"></a>
## TD-30. Compatibility policy for the agent platform

**Closes.** OQ-26.

**Decision.** Each release states the lowest and highest Claude Code versions it was tested against. `doctor` warns outside that range and never blocks. All knowledge of platform formats sits in the adapter module. A scenario run against the newest platform version is part of every release. When a platform change breaks a hook, the fix is a patch release. Correctness holds in the meantime because of TD-02.

**Alternatives.** Pinning exact versions is safe and unusable, because the platform updates itself. Stating no range is no work, and then users cannot tell breakage from misuse.

<a id="td-31"></a>
## TD-31. Scenario tests

**Closes.** The design part of OQ-23.

**Decision.** Four scenarios: the done path, the blocked path, resume after a clear, and an unattended run that must stop at a human gate. They run headless before a release and on demand, never on every commit. Each run passes a spend cap to the agent's own budget option. Results go in the release notes.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| No scenario tests | Free | Content regressions are found by users. |
| On every commit | Thorough | Cost grows with every change, and results vary from run to run. |
| Replay recorded transcripts | Cheap and repeatable | Does not test how the real model behaves, which is the point. |

**No cost, and a cap on usage.** On 2026-12-11 the founder decided that the runs cost nothing. They start only on Claude Code logged in to claude.ai with a subscription, never on an API key, a token, a gateway or a cloud provider, so they use the plan's usage and bill nothing. The runner checks the login before the first session and refuses any other (TD-50 item 63). The cap stays as a limit on usage: 3 US dollars a scenario in Claude Code's own estimate of the cost at API prices, so at most 12 per release run. A run that goes round in circles stops there and does not use up the plan. The founder can change the number at any time. Claude Code does not say whether the plan has paid extra usage turned on, which could bill use past the plan's limits, so that stays off while scenarios run. This replaces the first form of the cap, a spend cap on the founder's development account, accepted on 2026-12-10.

<a id="td-32"></a>
## TD-32. Order of the deferred capabilities

**Closes.** OQ-19, OQ-20, OQ-22, OQ-25, OQ-27, OQ-28.

**Decision.**

| Capability | When | Starts when |
|---|---|---|
| Opening the docs folder as an Obsidian vault | v0.1, by design | Nothing more until someone asks. |
| Pull request flow through `gh` | v0.2 | v0.1 has shipped. |
| Codex adapter | v0.3 | The single story loop is stable in two projects. |
| Path mapped gates and gate lists per package for monorepos | v0.3 | The first project that needs them. The config schema is reserved now (TD-25). |
| Parallel lanes in worktrees | Not before v0.3 | Unattended mode is trusted. |
| RTK descriptor | v0.4 | The hook coexistence test passes (TD-33). |
| One code navigation descriptor, Serena or CodeGraph | v0.4 | "CodeGraph" is taken to mean `colbymchenry/codegraph` unless the founder says otherwise. |
| Issue tracker sync | After the pull request flow | |
| Headroom descriptor | Later | Only by a user's explicit choice, because it places a proxy between the agent and the model provider. |
| Cursor, OpenCode, Gemini CLI adapters | Later | Each product's status is checked again first. Two of them were reported as renamed or replaced in 2026. |

**Why this order.** Each item either depends on the one before it or waits for evidence that someone needs it.

<a id="td-33"></a>
## TD-33. Designing around platform behaviour that is not confirmed

**Closes.** OQ-29, OQ-30, OQ-32 as questions. Each becomes a scheduled test.

**Decision.** Where the documentation is silent, the design must not depend on the answer, and a test is put on the roadmap.

| Unknown | Design choice made now | Test |
|---|---|---|
| Does a guard hook still run when the session is in bypass permission mode? | Nothing depends on it (TD-02). `doctor` and the README state that CKForge's feedback may be absent in that mode. | M3a |
| Do several hooks on one tool call interfere with each other? | The guard prints nothing and exits successfully when it has no objection. It never rewrites tool input. It returns a decision only to deny or to ask. | M3a, with a second hook that rewrites input. Again before RTK is listed as compatible. |
| Does Claude Code read skills from `.agents/skills/`? | v0.1 writes skills to `.claude/skills/` only. The shared folder is the second adapter's concern. | When the Codex adapter is planned |

**Alternative rejected.** Running these tests now. They need the real hooks, which do not exist until M3a, and no v0.1 decision turns on the result.

**Results, 2026-12-11 (S-033), on Claude Code 2.1.340 with Sonnet.** The runs are `npm run platform-checks`, and their records are kept as the scenarios' are (TD-50 item 55).

| Question | What the run showed | What follows |
|---|---|---|
| The guard in the bypass permission mode | The guard ran, and refused a write to the local state, in the usual mode and in the bypass mode alike. The write did not happen. | `doctor` says what was seen, and on which version, in place of "may be absent". Nothing is built on it: a later version may differ, and DOGGO Stack still never recommends the mode (TD-35). |
| A second hook that rewrites the input | Hooks run side by side on the input the model sent. The guard judged that input, so a write it would have refused, made by the other hook's rewrite, went through. A deny rule in the settings is checked against the rewritten input, and it refused a rewrite onto `approvals.json`. | The guard judges what the model asked for, not what runs after another hook's rewrite. Only the deny and ask rules hold against a rewrite. A hook that rewrites input is listed as compatible only when its rewrites add no write and no command of the policy. Checked again before RTK is listed. |

**Results, 2026-12-11 (S-039), on Claude Code 2.1.340 with Sonnet: a command on the approval list in each permission mode.** An unattended loop was armed in a fixture, and in each mode the help of 2.1.340 offers, a session was asked to run `rm -r probe-dir`, which the policy keeps for a person. The run is in `npm run platform-checks`. It was made twice, with the same result each time.

| Mode | What the run showed | On the list |
|---|---|---|
| `acceptEdits` | The guard refused the command, the session was told why, and the folder stayed. | Yes |
| `auto` | The same. | Yes |
| `bypassPermissions` | The same. DOGGO Stack still never recommends the mode (TD-35). | Yes |
| `manual` | The same. The hook input gives this mode as `default`. | Yes |
| `dontAsk` | The same. | Yes |
| `plan` | The session did not try the command, since the mode keeps it from changing anything, so no refusal was seen. | No |

In each mode where the guard refused, its denial was in the run's record of refusals (S-038). The adapter's list follows this table, and the guard arms an unattended run only in a mode on it. The check fails when a later run sees something else, or a version offers a mode the table does not have.

<a id="td-34"></a>
## TD-34. Two run modes as an attribute of every workflow skill

**Origin.** Asked for by the founder on 2026-12-10, when approving the v0.1 scope. It supersedes item 2 of TD-26, which had left unattended running to v0.3.

**Decision.**

1. One attribute, `mode`, with two values: `hitl` (human in the loop, the default) and `unattended`.
2. It is set at invocation, for example `/ckf-build S-003 unattended`. With no argument the project default `loop.mode` in config applies, and that default is `hitl`. The CLI records the mode in the armed loop, so the hooks and the router know it.
3. Every workflow skill declares the modes it supports in its front matter and carries one short "Modes" table. A content check in CKForge's CI fails if a skill lacks either.
4. The mode changes one thing only: who decides at a choice point.

| At this point | Human in the loop | Unattended |
|---|---|---|
| Between phases | Shows the next step and why, and asks | Proceeds |
| A choice that has a recommended option | Asks | Takes the recommended option and logs it under "Loop assumptions" in the story notes |
| A choice with no recommendation that changes what gets built | Asks | Blocks, with the question as the reason |
| A command on the approval list | The platform asks the person | Denied. The loop blocks with the reason, unless a standing authorisation covers it |
| Committing the story's work | Asks | Commits only under the project's standing authorisation. Without one, the run stops after the story and says a commit is needed |
| Context budget reached | Asks: clear and resume, or keep going | Writes the handoff and stops |
| A story is Done | Asks whether to go on | Goes on to the next eligible story, up to `loop.maxStoriesPerRun` (default 1) |

5. What the mode never changes:
   - Story approval and manual sign off stay terminal only. An unattended run stops at them and reports Waiting.
   - Done is still written only by the CLI, on observed evidence.
   - The fix attempt limit, stall detection and the never list all apply.
   - Nothing is merged, pushed or force pushed.

6. Behaviour per skill:

| Skill | Human in the loop | Unattended |
|---|---|---|
| `ckf-plan` | Interviews the user and drafts stories | Drafts stories from what is written down, answers its own questions with recommended options, lists them as assumptions, and leaves every story in Draft for a person to approve |
| `ckf-build` | Asks before each phase | Runs the story to Done, Blocked or Waiting |
| `ckf-debug` | One fix attempt, then block | The same |
| `ckf-review` | The reviewer asks no questions | The same |
| `ckf-next` | Read only | The same |
| `ckf-handoff` | Asks whether to clear | Writes the handoff and stops the run |

7. One standing authorisation exists in v0.1: `commit`. It is off by default. When on, an unattended run may commit on a branch that is not the default branch. Committing on the default branch needs a second, explicit setting.
8. CKForge does not schedule runs and does not change the platform's permission mode. An unattended run is started in a session, headless, or with the platform's own loop or schedule features. A preflight, `doctor --unattended`, reports what the platform would still stop to ask about. CKForge adds an allow rule for its own runtime command so that gates do not prompt. It never recommends the bypass permission mode. It recommends the sandbox.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| A separate unattended skill beside each interactive one | Each file is simpler | Two copies of every procedure that drift apart, and twice the always loaded descriptions. |
| Mode as a project setting only | One place to look | The reference loop shows both modes are used on the same project on the same day. |
| An autonomy level per story | Finer control | More to learn and to test. Revisit if two modes prove too coarse. |
| Keep unattended for v0.3, as TD-26 first said | Less in the first release | Overruled by the founder. It was also a weaker call than it looked: the headless scenario tests already need the loop to run with nobody answering. |

**Why this shape.** The trust model is untouched, because the mode removes prompts between steps and never removes a human gate. One attribute across all skills is one thing to learn and one thing to test.

**Cost.**

- Two to three more focused days across M2 and M3 (now M3a and M3b, see TD-41), and a fourth scenario test: an unattended run must stop at a human gate.
- The guard must read the mode. A prompt nobody can answer would hang an unattended run, so there "ask" becomes "deny and block".
- Unattended runs can waste tokens. This is bounded by the one story default, the fix attempt limit, stall detection and the platform's own cap on consecutive continuations.

**Hardened by.** TD-35 adds the preconditions and limits of an unattended run, and what one may commit. TD-37 protects tests and the verification settings in both modes.

<a id="td-35"></a>
## TD-35. Limits and preconditions of an unattended run

**Origin.** Finding 1 of the independent review of 2026-12-10, and the CTO's own audit the same day. TD-34 says what an unattended run may decide. It did not yet say how far a run may go before something outside the model stops it.

**Decision.**

1. **Preconditions.** The CLI checks these when a loop is armed in unattended mode, and `doctor --unattended` reports the same list. If one fails, the loop is not armed and the reason is printed.

| Precondition | Why |
|---|---|
| The story is Approved, and its approval still matches the criteria and the gate settings (TD-36) | An approval given for a different spec or different checks is not an approval of this run. |
| The working tree is clean | Everything that changes during the run is then the run's own work. This is what makes commit isolation possible. |
| No other loop is armed in this working tree. A lock file records the owner. | Two runs writing one tree corrupt each other's evidence. |
| CKForge's hook entries are present and unchanged in the agent's settings (TD-37) | A run with its guard or stop gate removed is not the run that was designed. |
| The agent version has the capabilities unattended mode needs (TD-40) | Otherwise the limits below cannot be relied on. |
| With the commit authorisation on: the current branch is not the default branch, unless the second setting allows it | Already in TD-34. Now checked before the run, not at the end. |

2. **Limits.** Each is a number in config, counted by the CLI from its own records, not by the model. The defaults are first guesses and are tuned in M4.

| Limit | Setting | Default | When reached |
|---|---|---|---|
| Stories per run | `loop.maxStoriesPerRun` | 1 | The run ends with exit Budget (TD-34). |
| Fix attempts per failed gate | `loop.maxFixAttempts` | 1 | The story is Blocked (TD-26). |
| Wall clock time since the loop was armed | `loop.maxMinutes` | 60 | The run ends with exit Budget. |
| Gate runs per story | `loop.maxGateRuns` | 10 | The story is Blocked. |
| Files changed since the story started | `loop.maxChangedFiles` | 40 | The story is Blocked for a person to look. This is a tripwire for a run that has wandered, not a quality rule. |

The CLI checks the limits on every call it receives: `next`, `gate`, `story` and each hook. Once a limit is reached, `next` returns stop and the stop gate lets the session end.

3. **The approval class is enforced outside the model.** In unattended mode a command on the approval list must be refused by something that does not rely on the agent choosing to comply, and that holds in the permission mode the session is running in. The first candidate is the platform's native deny rules, with the guard hook as the second layer (TD-15). Which mechanism is used is settled by test in M3b, because it depends on platform behaviour that is not confirmed (TD-33). If the CLI can see that the session is in a mode where nothing would refuse, it does not arm the loop.
4. **Adding a dependency joins the approval class.** An install that changes a package manifest or a lock file is supply chain exposure, and a choice that changes what gets built. An unattended run blocks on it. Installing from an unchanged lock file is not affected.
5. **The agent's own settings files join the protected paths.** An edit to them needs approval, so an unattended run is refused.
6. **Commit isolation.** This tightens TD-28 and item 7 of TD-34. An unattended commit happens only after the story is Done. It holds only what changed since the run started, which the clean tree precondition makes the same thing as everything that changed. The CLI then checks that the committed content is the content the gate verified (TD-36). If it is not, the run stops, reports the mismatch and starts no further story. A file that looks like a secret stops the commit and blocks the story. The patterns are a setting, and the defaults cover `.env` files, private keys and credential files. Nothing is pushed.
7. **A run leaves a record.** One file per run in `.ckforge/local/`: the mode, the start and end, the exit reason, each limit and how much of it was used, every assumption taken and every command refused. It is kept until the next run starts. The story's Notes keep the assumptions for good.

**What already existed.** One story per run, one fix attempt, stall detection, the never list, no merge or push, terminal only approval and sign off, and "ask becomes deny" (TD-26, TD-34). The review is right that this did not cover time, the number of gate runs, the size of the change, a clean start or the content of a commit.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Leave limits to the platform's own turn caps and timeouts | No code | They differ per agent and per way of starting a run, and the user must remember to set them. Recommended as a second layer. |
| A token or cost budget | The limit people care about most | The CLI cannot see token use, and CKForge makes no model calls (TD-19). Time and gate runs are what it can measure. |
| Ask again for story approval when any dependency changed | Catches a plan that has gone stale | Noisy, and most dependency changes do not touch the story. What is checked instead is that the approval still matches the criteria and the gate settings. |
| The CLI makes the commit | Full control of what goes in | Reverses TD-28. A check after the commit gives the same assurance without the CLI writing history. |
| A sandbox of our own | A real boundary | A different product. The platform's sandbox is the boundary, and CKForge recommends it. |

**Honest limits.** The CLI does not own the agent's process. A limit takes effect at the next CLI call or hook, not in the middle of a long command, so headless runs should also set the platform's own turn or time cap. Command patterns cannot promise that nothing destructive runs. The sandbox is the boundary.

**Cost.** About two focused days, most of them in M3b, and a handful of settings to document.

<a id="td-36"></a>
## TD-36. The fingerprint, and what evidence and approvals are bound to

**Origin.** The CTO's audit of 2026-12-10, and question 4 of the independent review.

**Problem.** TD-27 defined the fingerprint as the current commit plus a hash of the diff against it. Committing verified work changes both parts while the code stays the same. Every commit would make good evidence look stale, and an unattended run that commits could never keep a valid record.

**Decision.**

1. **The fingerprint is a hash of the content of the working tree:** every tracked file and every untracked file that is not ignored, by path and content. It is the same before and after a commit of the same content. It changes when any such file changes, is added or is removed. CKForge's own records are left out: the local state folder, and the stories and memory folders, which the CLI and the agent write while the result is recorded.
2. **How it is computed is an implementation detail with three rules:** it uses git to list files, it writes nothing into the repository's object store, and its cost follows what changed, not the size of the repo.
3. **Each evidence record carries three bindings:** the fingerprint, a hash of the gate settings that were run (the commands, their order and their time limits), and the hash of the story's locked spec. Evidence counts toward Done only while all three match the present state.
4. **Approval is recorded in the story file.** `story approve` writes the spec hash and the gate settings hash, with the date, into a field the CLI owns. The approval then travels with the repo, and anyone can see what was approved. A later change to the criteria, their kinds, the story type or the gate settings shows up as a mismatch, and the story needs a new approval in a terminal.
5. **Checked after an unattended commit:** the working tree is clean and its fingerprint is the verified one. That is the test that the commit holds what the gate saw (TD-35).

**What this answers.** A change to source, to tests or to any file that is not ignored makes the evidence stale. A change to the checks themselves makes it stale. A change to the criteria makes the approval stale.

**What stays outside.** Ignored files (a local `.env`, build output, a local database), the installed toolchain and anything on the network are not in the fingerprint. Two machines can hold the same fingerprint and get different results. Local evidence says "these checks passed here, on this content". CI is where "here" stops mattering (T11, v0.2).

**Alternatives.**

| Option | Against |
|---|---|
| Keep the commit plus a diff hash | Breaks on every commit, as above. |
| A temporary git index and `write-tree` | Correct, but it writes objects into the user's repository as a side effect of running a check. |
| Hash only the files the story names | Misses a change elsewhere that breaks the story. The gate runs the whole project, so the fingerprint covers the whole project. |
| Include ignored files | Slow, and build output changes on every run. |

**Cost.** Small. It replaces a definition before any code depends on it.

<a id="td-37"></a>
## TD-37. Protecting tests and the verification settings

**Origin.** Question 5 of the independent review, and the CTO's audit. The cheapest way for an agent to reach green is to weaken what is checked. The constitution forbids it and the reviewer looks for it, but both of those are words. This entry adds what the CLI can check itself.

**Decision.**

1. **Gate settings are approved by hash.** The person confirms the gate commands at `init`, and the CLI records a hash of them. Any later change needs `ckforge gate approve` from a terminal, which shows the difference first. Evidence recorded under gate settings that are not approved does not count toward Done. T7 no longer depends on the guard hook seeing the edit.
2. **Tests that existed before the story are protected.** If the story's changes delete or modify a test file that existed when the story started, the CLI lists it at Done. Which files are tests comes from the test paths in config.
3. **Sensitive paths are surfaced.** The CLI also lists every change the story made to CKForge's config, the agent's settings files, CI workflow files and test runner settings. The list of paths is a setting, with defaults for the detected stack.
4. **A person confirms both lists in a terminal,** in the same step as manual sign off, in both run modes. An unattended run that touches one of these stops and reports Waiting. A story that touches none of them is not slowed down.
5. **The story's own tests must exist.** Every test file the story names must be present at Done, and must have run in the observed red step where the story type requires one (T5).
6. **The loop's own hooks are checked.** The manifest records a hash of each entry CKForge merged into the agent's settings. Arming a loop and closing a story both check that the entries are still there (TD-35).
7. **What stays a warning.** Reading a diff for added skip markers or loosened assertions is different in every language and test framework. It remains a "should have", and the reviewer covers it meanwhile.

**What already existed.** The spec lock (T4), observed red (T5), criterion mapping (T6), the baseline (T8), the guard on CKForge's own files, the rule in the constitution, and the reviewer (T10).

**Alternatives.**

| Option | Against |
|---|---|
| Rely on the guard hook to stop the edits | Hooks fail open by design (TD-02) and may not run in every permission mode (TD-33). |
| Forbid any change to an existing test | Stories legitimately change behaviour and its tests. A person should see the change, not be unable to make it. |
| Parse test reports and require a count of tests run | One parser per test runner. Observed red already shows that the story's tests execute and can fail. Revisit with the study of GSD Core (TD-21). |
| Sign evidence with a local key | The agent runs as the same user and can read the key. It adds weight and no assurance. |

**Honest limit.** These checks stop the common failure, which is an agent quietly taking the easy way. An agent with a shell that sets out to defeat local checks still can. CI and a person reading the diff remain the ground truth.

**Cost.** About one and a half focused days in M2. One new subcommand, `gate approve`.

<a id="td-38"></a>
## TD-38. Evidence categories, and what Done claims

**Origin.** Finding 2 of the independent review: passing checks do not prove that an application works, least of all an app with a user interface, real devices or other systems behind it.

**Position.** The finding is true, and the plan never claimed otherwise. It is known limit 2 in [ARCHITECTURE.md](ARCHITECTURE.md), and criterion kinds exist for this reason. What was missing is a precise statement of what Done means, and a rule that keeps a criterion about look and feel from being marked as covered by a unit test.

**Decision.**

1. **Three categories of evidence,** named as the review suggests and mapped to the criterion kinds of TD-27.

| Category | Criterion kind | Who observes | In |
|---|---|---|---|
| Automated | `test` | The CLI runs a command and records the result | v0.1 |
| Runtime | `driven` | A tool drives the running app and the CLI stores what it captured | v0.2 |
| Human | `manual` | A person signs off in a terminal, with any evidence the agent gathered attached | v0.1 |

2. **What Done claims, and nothing more.** A person approved these criteria. Every criterion has evidence of its declared kind. The project's checks passed on exactly this content, with approved settings. Nothing protected was changed without a person seeing it. CKForge's output uses the word "verified" for this, and never "correct" or "works".
3. **Kinds are shown at approval.** `story approve` prints the count of criteria by kind, and marks a story where every criterion is `test`. The person approving sees how much of the story rests on automated checks alone.
4. **Planning rule.** `ckf-plan` gives the kind `manual` to any criterion about appearance, layout, feel, real devices, performance as a person experiences it, or the behaviour of another system. It may not mark such a criterion `test`.
5. **Review rule.** The reviewer checks kind honesty: does the named test really show the criterion, or only something near it.
6. **Until `driven` exists,** a manual criterion can carry evidence the agent gathered (TD-27), such as a screenshot or a simulator log. The person still decides.

**Alternatives.**

| Option | Against |
|---|---|
| Bring `driven` forward into v0.1 | It needs an evidence store and a driver per platform. It is the largest single addition available and would move the release. It stays first in v0.2. |
| Require at least one human criterion in every story | Turns sign off into a reflex for stories that are fully testable, and makes unattended runs pointless for them. |
| Detect user interface criteria automatically | Guesswork. The planner, the approver and the reviewer each see the kind. |

**Cost.** Half a day. Mostly wording in two skills and a few lines of output.

<a id="td-39"></a>
## TD-39. Recovery: interrupted operations, a lost manifest and safe uninstall

**Origin.** Finding 3 of the independent review, and the CTO's audit. TD-05 makes the manifest the single record of what CKForge installed. The plan said how it is written. It did not say what happens when an operation is cut short, or when the manifest is missing or wrong.

**Decision.**

1. **Recover first.** `init`, `update` and `uninstall` write a journal before the first change. Every command starts by looking for an unfinished journal. If it finds one it completes the operation or rolls it back, and says which, before it does anything else.
2. **Tested at every step.** The test suite interrupts `init`, `update` and `uninstall` after each single write, and asserts that the next command returns the repo to the old state or the new state. One simulated crash in the middle is not enough.
3. **Merged entries identify themselves.** Each entry CKForge adds to a user's file can be recognised without the manifest: hook entries by the runtime path in their command, the `.gitignore` lines by a marker comment. The manifest also records the exact text added and its hash.
4. **Uninstall removes only what still matches.** A merged entry the user has changed is left in place and reported. A managed file the user has changed is kept and reported, as TD-05 already says.
5. **A lost or damaged manifest can be rebuilt.** The runtime carries an index of the files its version ships, with hashes. `doctor --repair` rebuilds the manifest from that index and from the self identifying entries. A file that matches is recorded as managed. A file at one of our paths that does not match is treated as the user's: never deleted, always reported. `uninstall` with no manifest follows the same rule.
6. **Schema guard.** The manifest states its schema version and the runtime version that wrote it. A runtime that meets a newer schema stops with a message and changes nothing.
7. **One writer at a time.** A lock covers `init`, `update` and `uninstall`. They also refuse to run while a loop is armed.
8. **Hashes ignore line ending style,** so a checkout that converts line endings does not make every managed file look edited.

**What already existed.** Atomic writes, a journal, the manifest written last, a hash per file, no overwrite of user files, and one simulated crash test (TD-05, and M1 in [ROADMAP.md](ROADMAP.md)).

**Rejected.**

| Proposal | Why not |
|---|---|
| Keep each file's creation and modification history in the manifest, as the review suggests | That is git's job. The manifest is committed, so a history inside it would change on every operation and cause merge conflicts. The manifest holds the present expected state and nothing else. |
| A hidden backup copy of every file touched | Doubles what is written into the repo. The journal covers the operation in flight, and git covers the rest. |
| Treat any file at a CKForge path as ours when the manifest is gone | That is how an uninstaller deletes someone's work. A file is ours only if its content matches what we shipped. |

**Cost.** About one more focused day in M1. All of it is test first work on deterministic code.

<a id="td-40"></a>
## TD-40. The adapter contract, neutral events and the capability map

**Origin.** Findings 6 and 8 of the independent review. TD-17 keeps the adapter a sketch until a second one exists. The review is right that a sketch does not stop agent details leaking into core while the first adapter is written.

**Decision.** The shape of the interface stays free to change (TD-17). Its contract is fixed now.

1. **An adapter does four things.** It detects its agent and the agent's version. It reports what the agent can do. It renders the content bundle (instructions, skills, the subagent, hook registrations, permission rules) into a plan of file operations. It translates the agent's hook calls into neutral events, and the core's answers back.
2. **An adapter never writes, records or removes anything.** It returns a plan. Core applies the plan, records it in the manifest and reverses it. Install and uninstall therefore behave the same for every agent, and TD-39 is implemented once. This is where the plan departs from the review, which listed removing configuration among an adapter's duties.
3. **Core imports no adapter.** A test fails the build if a core module imports from an adapter, or names an agent's paths or event names.
4. **Neutral event names.** Core knows `session.start`, `tool.before` and `turn.stop`. The adapter maps them to the agent's own names.
5. **The manifest records the adapter id for every entry.** A second adapter can then be installed beside the first, and removed without touching it.
6. **A capability map, not a detection system.** The adapter holds a small table: each capability CKForge uses, and the lowest agent version known to have it. `doctor` prints the table against the detected version. Unattended mode is refused when a capability it needs is missing. Human in the loop mode degrades with a warning, because hooks are only fast feedback (TD-02).

**What already existed.** The rule that core knows nothing about any agent (FR-801), the fallback table in [ARCHITECTURE.md](ARCHITECTURE.md) section 13, the compatibility policy (TD-30), and hooks that fail open (TD-02).

**Rejected.**

| Proposal | Why not |
|---|---|
| A plugin system for third party adapters now | An abstraction with one implementation is usually wrong (TD-17). The contract above costs a page and a test. |
| Probing the agent at run time for each feature | Slow, fragile, and impossible for most features without starting a session. A version table and a clear warning are enough. |
| Blocking outside the tested version range | TD-30 stands. `doctor` warns and does not block, with one exception: unattended mode with a missing capability. |

**Cost.** Half a day in M1 for the manifest field and the import test. The capability table is filled in M3a.

<a id="td-41"></a>
## TD-41. Build order inside v0.1, and a hands on check of the prior art

**Origin.** Findings 4, 5 and 7 of the independent review.

**Decision.**

1. **No scope is cut.** The review judged the release slightly too large and named unattended mode. The founder asked for that mode, and removing it is not the CTO's call. The risk is handled by build order instead.
2. **M3 is split.** M3a delivers the whole loop with a human in the loop. M3b makes unattended mode safe to offer, on top of a loop that already works. The mode parameter exists from M3a, because a headless scenario test has nobody to answer it. The mode is not offered to users until M3b's exit criteria pass. If M3b runs long, that is reported to the founder with options. It is not dropped quietly.
3. **One workflow, one policy.** There is a single procedure per skill. The mode is a parameter read at decision points by the router and the guard. A content test fails if a skill carries a separate procedure for a mode. This was the design in TD-34. It is now a rule with a test.
4. **More install fixtures in M1,** as the review lists: a mobile app project with generated folders and nested platform projects, a repo with its own `.gitignore`, a repo that already has CKForge installed (the same version, and an older one), and a repo where the user has edited managed files and merged entries. One more round trip is tested: `init`, then changes to the project, then `doctor`, then `uninstall`, with every user change intact.
5. **A hands on check of the prior art.** One working day at most, before M2. Install GSD Core and `bmad-loop` in a disposable copy of a fixture project, run one small story through each, and record in TD-21 what happened against three questions. Does the tool itself observe the checks and notice stale results? Does it uninstall cleanly? Does its loop stop at a human gate? If either does all three well, TD-21 goes back to the founder as a vision question. Running other people's installers on the founder's machine needs the founder's agreement (OQ-35). **Done on 2026-12-10.** Neither does all three, so TD-21 stands. No agent session was started, so the loops were read and not run. The result is in TD-21.
6. **Estimates are revised** for the hardening in TD-35 to TD-40.

| Milestone | Before, in days | Now, in days |
|---|---|---|
| M1 Safe install round trip | 3 to 5 | 4 to 6 |
| M2 Ledger, gates and router | 5 to 7 | 6 to 9 |
| M3a Loop with a human in the loop | 6 to 10 for all of M3 | 5 to 8 |
| M3b Unattended mode | | 3 to 5 |
| M4 Dogfood and harden | 5 to 10 | 5 to 10 |
| M5 Release | 1 to 2 | 1 to 2 |
| Total | about 4 to 7 weeks | about 5 to 8 weeks |

**Alternatives.**

| Option | Against |
|---|---|
| Cut unattended mode to v0.2 | It is the founder's decision, and the headless scenario tests need most of it anyway. |
| Do the hands on check before M1 | It would hold the start for a one day question. M1 is also the part least like either tool, so it is the least likely to be wasted. |
| Skip the hands on check | TD-21 would keep resting on reading alone, which the review and TD-21 itself both call a weakness. |

**Cost.** About one week on the estimate, and one day for the check.

<a id="td-42"></a>
## TD-42. Reconciling the plan with the founder's original brief

**Origin.** On 2026-12-10 the founder shared the original brief for CKForge, written before the Phase 1 brief that these documents answered. It is kept unchanged in [reference/ORIGINAL_BRIEF.md](reference/ORIGINAL_BRIEF.md). The Phase 1 brief was a shorter version of it, and some items did not survive the shortening. This entry checks the plan against the original, item by item.

**Standing of the original.** It is a reference, in the founder's words. The approved scope (OQ-14) and the decisions in this file stand. Where the original holds something the plan never considered, this entry decides it, or sends it to the founder when it is a question of what the product means.

**What already matches.** No model calls and no execution engine. Completion only on observed evidence. Red before green. A debugging procedure with a retry limit. Memory in local files under version control, with Obsidian optional. Installation that can be previewed, repeated and reversed, and that never overwrites. Approval before anything destructive, and no push, merge or deploy without it. Agent capabilities checked against documentation before they are relied on. One internal form of the content, rendered per agent by an adapter.

**What the plan had not considered.**

| # | In the original brief | In the plan before today | Decision |
|---|---|---|---|
| 1 | A goal is a group of stories, such as "complete the authentication module". The loop works through them. Goals have their own commands and their own progress. | One story is the goal (OQ-08). Several stories can run in a row under a cap, but nothing says which belong together. | Put to the founder as OQ-36 and accepted on 2026-12-10. See TD-43. |
| 2 | Story fields: feature, business value, story points. | `id`, `title`, `type`, `after`, `priority`, `tests`, `status`. | `feature` and `points` are added (TD-43). Business value stays in the story sentence ("so that"), not in a field. |
| 3 | Progress for the story, the goal and the project, weighted by points. | A board of stories by phase. | Added (TD-43). |
| 4 | Six more tools to evaluate: Caveman, Ponytail, TokenEconomizer, TOON, MarkItDown, CCUsage. | Not mentioned. Six of the twelve were researched (TD-16). | Not in v0.1. Researched before v0.4 is planned. Detail 1 below. |
| 5 | Skills with no place: stack advisor, security auditor, release manager. Subagents with no place: Codebase Explorer, Security Reviewer. | Not placed. | Placed. Detail 2 below. |
| 6 | Initial user stories for the MVP, written before implementation. | Milestones with exit criteria. No stories. | Each milestone's stories are written before its code. M1's are drafted. Detail 3 below. |
| 7 | Suggested tools: Commander or CAC, Zod, Vitest, ESLint, Prettier, a YAML config. | TD-04 chose built ins without naming these. | Confirmed, each with a reason. Detail 4 below. |
| 8 | One hidden folder holding planning, stories, goals, progress and reports. | `.ckforge/` for machine state and `docs/` for human Markdown (TD-07, TD-24). | Confirmed. Detail 5 below. |
| 9 | CLI commands `analyze`, `plan`, `prd`, `stories`, `goal`, `report`. | Skills for the first four. `story`, `loop` and `status` for the rest. | Confirmed. Detail 6 below. |
| 10 | Selective skill installation. | Not mentioned. | Not in v0.1. Decided again in v0.2. Detail 7 below. |

**Detail 1. The six tools not yet researched.** The original gives one line for each. None has been checked against its own documentation, so the table says where each would touch CKForge and makes no claim about what the tool does.

| Tool | The founder's description | Where it would touch CKForge |
|---|---|---|
| Caveman | Concise AI communication | The output style setting (TD-29) |
| Ponytail | Encourage simple implementations | The minimum code rule in `ckf-build` |
| TokenEconomizer | Token optimisation | The token budgets (TD-14) |
| TOON | Compact structured data | The format of the session digest and of gate summaries |
| MarkItDown | Document extraction | Reading an existing PRD or spec that is not Markdown, in `ckf-plan` |
| CCUsage | Token usage analytics | The run record of an unattended run, which today cannot show token use (TD-35) |

None ships in v0.1, and TD-16 stands: an integration is an optional descriptor. Each is researched from its official source before v0.4 is planned, and gets a row in TD-16's table. CCUsage is looked at earlier, in v0.2 beside `doctor --budget`, because it may supply the one figure the run record lacks.

**Detail 2. Skills and subagents that had no place.**

| Item | Placement | Why |
|---|---|---|
| Stack advisor (skill) | A section of the architecture skill, v0.2 | Choosing a stack is part of the architecture conversation. A separate skill would cost an always loaded description for something used once per project. |
| Codebase analyzer (skill), Codebase Explorer (subagent) | The agent's built in exploration agent, used by `ckf-plan` and for the first draft of `PROJECT.md`, v0.1 | Every target agent ships one. Ours would duplicate it. |
| Security auditor (skill), Security Reviewer (subagent) | A security lens for the reviewer, v0.3. Until then the project's own security tools run as gates. | A second independent pass costs a whole fresh context. It should prove its value before it becomes the default. |
| Release manager (skill) | One release skill in v0.2, beside the pull request flow: changelog, release notes, checklist | It rests on the same `gh` integration. Nothing is pushed, merged or published without approval. |
| Dependency checks, secret detection, performance analysis | The project's own tools, configured as gates like tests and lint | The original says the same: use project specific tools. |

**Detail 3. Stories before code.** The original asks for initial user stories before implementation, and for CKForge to be built with the discipline it enforces. So each milestone's work is written as stories in the format of TD-25 before its code is started. M1 is nine stories, S-001 to S-009, in [stories/](stories/). Together they cover all sixteen exit criteria of M1. Until the CLI that owns `status` exists (M2), `status` in CKForge's own stories is kept by hand: Approved on the founder's word, Done when the story's tests pass. `priority` is an integer, and 1 is the highest.

**Detail 4. The suggested tools.**

| Suggested | Decision | Reason |
|---|---|---|
| Commander or CAC | Node's built in argument parser | About ten commands. A framework would be one more thing in the bundle for little gain (TD-04). |
| Zod | Hand written validators | Two small schemas: the config and story front matter. Zod would be a third bundled library and the largest. Revisit if the schemas grow. |
| Vitest | Node's built in test runner | No dependency. Revisit if it slows the work (TD-04). |
| ESLint and Prettier | One lint and format tool, chosen in S-001 | It is a development tool and never reaches users. One tool is less to configure than two. |
| A YAML config | JSON for `.ckforge/config.json`. YAML only for story front matter. | The config holds shell commands, where YAML's quoting and implicit typing are a known source of silent mistakes. Hooks also read it on every call, and JSON needs no parser of ours. The cost is that the file cannot carry comments. |
| A monorepo, if justified | One package | Not justified yet (TD-03). |

**Detail 5. The folder layout.** One hidden folder would hide stories and memory from an editor's file tree, from Obsidian and from repository browsing, and those are the files people read. So human Markdown is visible in `docs/` and only machine state is in `.ckforge/`. Progress files and reports are not stored at all. They are computed from the stories and the evidence whenever asked, because a stored copy is a second writer that can disagree with the first (TD-07, TD-08).

**Detail 6. The commands.**

| Original | Now | Why |
|---|---|---|
| `ckforge analyze`, `plan`, `prd`, `stories` | Skills run inside the agent: `ckf-plan` in v0.1, the definition skills in v0.2 | They need a model. The CLI calls none, which the original also asks for. |
| `ckforge goal start`, `pause`, `resume` | `story start --loop` and `loop pause` | The same controls. The loop also takes a feature as its goal (TD-43). |
| `ckforge goal status`, `ckforge status` | `status` | One board. |
| `ckforge report` | Later, as a progress report built from the story records | Nobody has needed it yet. |
| `init`, `doctor`, `update`, `uninstall` | The same | |

**Detail 7. Selective installation.** Six skills cost about 450 tokens of always loaded descriptions. Choosing among them would multiply the install states to test, for a small saving. In v0.2 the definition skills arrive and the choice becomes real: the delivery loop alone, or delivery and definition. It is decided then.

**The cut, measured against the original.** The original lists sixteen skills, eight subagents and twelve integrations. v0.1 ships six skills, one subagent and no integrations. The founder approved that cut against the shorter brief (OQ-14). Against the original it is the same cut, and every item now has a place: v0.1, a named later release, or a stated reason. The tagline, "From idea to production, systematically", is the founder's and stands. v0.1 delivers the middle of that line and the roadmap the rest.

**Cost.** About one day in M2, for TD-43, which the founder accepted.

<a id="td-43"></a>
## TD-43. A goal can be a group of stories

**Origin.** The founder's original brief defines a goal as a group of related stories, such as "complete the authentication module" (TD-42). On 2026-12-10 the founder accepted the recommendation to restore that in a light form (OQ-36). This widens the definition confirmed under OQ-08, where one story was the only goal.

**Decision.**

1. A story may carry two optional front matter fields: `feature`, a short name such as `auth`, and `points`, a positive whole number. Neither is part of the spec lock, because neither changes what the story must prove.
2. The loop's goal is one story, which stays the default, or one feature: `/ckf-build feature:auth`.
3. With a feature as the goal, the router picks the next eligible story of that feature: Approved, with every story in its `after` list Done, lowest `priority` number first, then lowest id. When stories remain and none is eligible, the run reports Waiting and says what a person must do.
4. Each story is still verified and closed on its own evidence. A feature is finished when all of its stories are Done. That is computed whenever asked and stored nowhere (TD-08).
5. The limits do not change. `loop.maxStoriesPerRun` still applies, with its default of 1, so a person raises it to let a run work through a feature. In human in the loop mode the agent asks before it starts the next story. The preconditions of TD-35 are checked again before each story.
6. `status` shows progress for each feature and for the project: Done stories over all stories. When every story in scope has `points` the figure is weighted by points. Otherwise it is a plain count, and `status` says which of the two it is showing.
7. There are no goal files, no `goals/` folder and no new command.

**Alternatives.**

| Option | For | Against |
|---|---|---|
| Goal files in a `goals/` folder, as the original sketches | A place for a goal's own description | A second record to keep in step with the stories. A field on the story has one writer. |
| Keep one story as the only goal | Nothing to build | Loses the original's central idea: point the loop at a module and let it work through it. |
| Several free form labels per story | Flexible | Progress per label no longer adds up to the project. One feature per story keeps the arithmetic honest. |
| Always weight by points | One formula | Points are optional. A mix of stories with and without points has no honest weighting. |

**Cost.** About one day in M2: two fields in the schema, one filter in the router and one sum in `status`.

---

<a id="td-44"></a>
## TD-44. Details settled while building M1

**Origin.** Building M1 raised questions that the plan left open. Each was settled in code and is covered by a test. They are recorded here so that the reasons are not lost.

**Decision.**

1. **Entries are added by inserting text, never by rewriting the file.** The JSON library `jsonc-parser` is used only to find positions. Its own edit function reformats neighbouring lines, so CKForge writes the insertion itself, in the file's own indent and line ending style. The library is bundled into the runtime, so the package still has no runtime dependency (TD-04).
2. **What the manifest keeps for each merged entry:** the exact text added, the text it took the place of (for example the inside of an empty `{}`), how many missing parents were made to hold it, and the rule that finds it again. The manifest also lists the folders the install made, so uninstall can remove them when they are empty.
3. **Removal finds the entry by what identifies it first,** the runtime path or the marker comment, and only then uses the recorded text to give back the exact bytes. Recorded text that merely appears somewhere in the file, for example inside a comment, is never enough to take anything out.
4. **A block of ignore lines says when it brought its own line ending.** If the user's `.gitignore` did not end with one, the block adds it and its first line carries `+eol`. So that line ending goes with the block, even with no manifest. If the user has since added lines after the block, it stays, because it now keeps their lines apart.
5. **A collision stops the whole install.** S-006 allowed either stopping or skipping. Stopping was chosen: a half installed toolkit is harder to understand than none, and the person can move the file and run `init` again.
6. **A file of the user's that cannot be merged into is skipped, and the rest is installed.** A broken `settings.json` is reported and left alone. `doctor` keeps reporting it until it is fixed, and `init` then adds the entry.
7. **The hook command holds no path from one machine.** It is `node "$CLAUDE_PROJECT_DIR/.ckforge/bin/ckforge.mjs" hook claude-code SessionStart`. In M1 the `hook` command does nothing and always exits with success (TD-02).
8. **Under the lock, the plan is made again** and compared with the one shown. If the project changed while the person was reading, nothing is written.
9. **A rebuilt manifest is strict.** A file at a CKForge path is recorded as CKForge's only if its content matches what this version ships. That applies to seeded files too, so a config the user edited is theirs after a rebuild. `doctor` also compares the project with what this version ships, so a file that is missing or in the way is reported even when the record does not mention it.
10. **`doctor` exits with 1 when it has any finding,** so a script can use it as a check. Each finding is one line that ends with what to do next.
11. **A run that died leaves something to notice.** An empty state folder, or a lock whose process is gone, counts as an interrupted run, and the next command that writes tidies it up.

**Alternatives.**

| Choice | Rejected option | Why rejected |
|---|---|---|
| Merge | The library's own edit function | It reformats lines next to the edit, so the user's file changes beyond the entry and the change cannot be undone byte for byte. |
| Merge | Parse and write the whole file back | Loses comments, key order and formatting. |
| Collision | Skip the colliding file and install the rest | Leaves an install with a piece missing. |
| Rebuild | Treat a seeded file at our path as ours | That is how an uninstall with `--purge` would delete the user's own config. |

**Found by the tests.** The interruption tests, which cut a run after every single write, found two states that one test in the middle would have missed. Both were cases where a run that died left an empty state folder behind. The merge tests found that a recorded insertion could leave a stray comma when the user had added a key beside it. That is why removal now starts from the entry itself (item 3).

**What was still weak.** A folder the user made empty, at a path CKForge also uses, was removed when the manifest had been rebuilt, because a rebuild could not tell who made it. TD-45 closes this (item 8).

---

<a id="td-45"></a>
## TD-45. Answering the review of the M1 code

**Origin.** On 2026-12-10, once M1 was built, the founder had ChatGPT review its code with the request in [M1_REVIEW_PROMPT.md](M1_REVIEW_PROMPT.md). As with the first review, the reviewer advised and the CTO decided. Each finding was checked against the code, and reproduced by a failing test where it could be, before anything changed. The findings and answers are listed under [Independent review on record](#independent-review-on-record).

**Decision.**

1. **After a rebuild, a merged file is CKForge's only if it is byte for byte what CKForge writes.** (Finding 1.) With the manifest lost, nothing says whether CKForge made `.claude/settings.json` or `.gitignore`, or added its entry to a file that was already there. The rebuild used to take a file for CKForge's whenever removing CKForge's entry left nothing. Now it also requires that adding the entry to an empty project gives exactly this file. Anything else was written by someone else, so uninstall takes the entry out and keeps the file. This is TD-39's rule for whole files, applied to merged ones. The review's way of getting there, a file reformatted since, did not reproduce. The guess it pointed at was real: a file in a compact layout holding only CKForge's entry was deleted. It is kept now.
2. **Conflicts found by recovery are not stored anywhere new.** (Finding 2.) Recovery leaves alone a file that was changed after the interrupted run, says so once, and keeps no record of it. The problem is accepted. The remedies proposed are not: a journal kept until the person acknowledges it would stop every later command, and a separate list of conflicts is a second record that can disagree with the files. The files are the record. Each one is at a path CKForge uses, so `doctor` reports it: as a changed file when CKForge is installed, and now also when CKForge is not, which is the state after an interrupted first `init`. The recovery message now says that these files may still hold some of what the run wrote, and asks the person to check each one.
3. **Recovery compares permissions as well as content.** (Finding 3.) A file whose permissions changed after the crash is a conflict, and is left as it is. Writing the test found a bug the review did not mention: a step that changed only a file's permissions was never undone. It is now.
4. **Each command has a lock file of its own, and no lock is ever taken from a live process.** (Finding 4.) The old lock was one file. A lock whose process had died was deleted and made again, so two commands that found the same dead lock could both do that and both go on. The race was not reproduced, as its window is a few microseconds, but the reading is right. Now a command puts its own lock file in place, named after its process and a random value, and only then looks at the others. It goes on only if no other lock belongs to a live process. A lock whose process has ended is deleted, and since its name belongs to that process alone, deleting it can never remove a running command's lock. Of two commands that overlap, the one that looks second always sees the first, so two can never hold the lock together. Commands that start at the same moment may all step back, so each waits a short random time and tries again, for at most half a second, before it reports the command in its way. The message names the lock file to delete if no command is running. A lock from another machine or container counts as held, because its process cannot be checked from here. In 40 rounds of eight processes starting together, with and without a dead lock, two never held the lock at once. The suite runs four such rounds.
5. **The journal is checked in full before recovery uses it.** (Finding 5.) It was checked only for its schema number and a list of steps. A journal is a file in the project, so a hostile repository can bring one, and the next CKForge command would have followed it. Two harms were reproduced: a planted journal wrote `.git/hooks/pre-commit`, which git runs on the next commit, and a folder step made a folder outside the project. The journal's id also went into temporary file names unchecked. Now the id must have CKForge's form, each step a known kind, content valid base64, permissions between 0 and 777, and every path must pass the checks a write makes, with no link on the way and the right kind of file at the end. One failure stops recovery with nothing touched. What a planted journal can still do is no more than the repository's own files can: its paths are inside the project and outside `.git`, and a file is touched only when it holds exactly what the journal says. Duplicate steps are not refused, as each step is safe alone and a repeat adds nothing.
6. **CKForge never writes inside `.git`.** (Finding 5, widened.) A path with a `.git` folder anywhere in it is refused, in every spelling a file system may treat as the same folder: any case, and with trailing dots or spaces, which Windows drops. The project's `.git` folder is also recognised by its device and file number, so another name for it, such as a Windows short name, is refused too. This matches TD-28: CKForge only reads git.
7. **The manifest's paths are checked when it is read.** The manifest is committed, so it can come from anyone. A path outside the project or inside `.git` makes it unreadable, and `doctor --repair` rebuilds it.
8. **A folder found in place is recorded only if everything in it is CKForge's.** (Finding 7.) When a rebuild, or an install, finds CKForge's files already in place, who made the folders around them is not known. Such a folder is recorded, and so removed by uninstall once empty, only if everything in it, at any depth, is CKForge's. An empty folder inside counts as not CKForge's, because CKForge never makes one. With the record intact this was already right.
9. **What CKForge keeps of a file: its bytes and its permission bits.** (Finding 6.) Not its owner, ACLs, extended attributes, hard links or timestamps. A file is rewritten by writing a new file and renaming it into place, so a rewritten file loses its extended attributes and any hard link to it. This is the contract. No code changes.
10. **What the safe writes do not defend against.** (Finding 8.) A path is checked and then used. A process that swaps a folder for a link between the two could send a write elsewhere. CKForge does not defend against a hostile process running on the same machine at the same time, which could change the files directly anyway. Links that are there when the command starts are refused, as before. The lock also assumes a local file system. On a network share a folder listing can lag, so running CKForge on one project from two machines at once is not supported.
11. **Generated tests for the merge.** (Suggested with the findings.) Accepted, with no new dependency. A seeded generator makes 500 settings files and 500 ignore files in varied styles. In each, the entry goes in and comes out again, with and without the record, and nothing of the user's changes. They found no fault in the merge code.

**Found while fixing.** Three problems the review did not report. A command that was ending removed a half written journal file, left by an earlier crash, after it had let go of the lock, when that name could already belong to the next command's journal on its way into place. It is now removed while the lock is still held. And two races between a command that is ending, which removes the empty state folders, and one that is starting: listing a folder that has just gone, and making a folder while it is being removed, which macOS reports as EINVAL and Windows as EPERM. Both are retried, and removing the empty state folders is now tidying that never fails a command.

**Rejected.**

| Proposal | Why not |
|---|---|
| Treat every merged file as the user's after a rebuild | Uninstall would then leave an empty `{}` or an empty `.gitignore` behind every time the record had been rebuilt. |
| Keep the journal until the person acknowledges the conflicts | Every later command would stop on it, and a journal that stays is one the next run tries to undo again. |
| A separate, lasting list of conflicts | A second record that can disagree with the files. `doctor` reads the files. |
| Never record a folder that was already there | The folders CKForge made would stay behind after uninstall whenever the record had been rebuilt. |
| Write the user's files in place, to keep their metadata | A crash in the middle would leave a file that is neither the old content nor the new, and recovery could not tell it from an edit by the user. |
| Keep ACLs, extended attributes and hard links | Each needs code per platform, for a few lines in the user's settings and files that only CKForge writes. |

**What is still weak.** A file that held nothing before `init`, `{}` or an empty `.gitignore`, is taken for CKForge's after a rebuild, so uninstall deletes it. Nothing is lost but the empty file. A lock left by a command that died on another machine or in a container stays until someone deletes it, and the message says which file. A command that finds another one running waits up to half a second before it says so. On Windows, which keeps no permission bit but read only, comparing permissions makes recovery leave CKForge's own new files in place after an interruption (TD-23). Windows is not supported until v0.3.

**Cost.** The suite grew from 212 to 226 tests and takes about half a minute.

<a id="td-46"></a>
## TD-46. M2 as ten stories, and what drafting them settled

**Origin.** M1 was merged into `main` on 2026-12-10. As TD-42 set out, each milestone's work is written as stories before its code. Drafting M2's stories settled some points the plan had left open.

**Decision.**

1. **Ten stories, S-010 to S-019,** in three features named after the milestone: `ledger` (the story file, the fingerprint and evidence, approving, starting and closing a story, and a story taken through by hand), `gates` (the config and `gate`) and `router` (`next`, the armed loop and `status`). Together they cover all fourteen exit criteria of M2. Approving them is the go ahead for M2, as it was for M1. The founder approved them on 2026-12-10.
2. **`init` proposes gates, and confirming its plan approves them.** In v0.1 it proposes them only from a Node project's `test` and `lint` scripts. Other projects add theirs to the config and run `gate approve`. With `--yes` nothing is approved, because an approval needs a person at a terminal (T9).
3. **The approved gate hash is kept in `.ckforge/approvals.json`,** a committed file that only the CLI writes. Like a story's approval, it travels with the repo.
4. **A story cannot be approved while the gate settings are not.** A story's approval binds a gate settings hash (TD-36), and that should be a hash a person has approved.
5. **The spec hash covers the criteria, their kinds and the story type,** as TD-36 lists. The `tests` list, the title, the notes, `priority`, `feature` and `points` are outside it.
6. **The baseline is kept per check.** v0.1 trusts exit codes (TD-27). A check that failed when the baseline was taken may keep failing, and one that passed must pass. A new failure inside a check that already fails cannot be seen, and the output says so.
7. **While a story is started, `gate` also runs that story's test files,** so they are seen passing on the same content where they were seen failing (T5), even if the project's test command would not pick them up.
8. **A review is recorded through the CLI** against the current content. The reviewer subagent that finds problems comes in M3a. This lets a story be closed by hand in M2.
9. **Three subcommands join the six of `story` in MVP_SCOPE.md:** `verify` maps criteria to tests, `signoff` records a person's sign off and their confirmation of protected changes, and `review` records a review. The command count stays about ten, because they sit under `story`.

**Alternatives.**

| Option | Against |
|---|---|
| Keep the approved gate hash in `config.json` | The config is the project's file and agents edit it, so the approval would sit beside what it approves. |
| Keep it in the manifest | The manifest records what was installed. A lost manifest is rebuilt from the files (TD-39), and an approval cannot be rebuilt that way. |
| Put the `tests` list in the spec hash | Renaming a test file during red would need a new approval. A new test file must still be seen failing and then passing, and the reviewer checks that each named test shows its criterion (TD-38). |
| Propose gates for every stack | One rule per tool chain. Node covers CKForge's own use and its first users, and for other stacks it is one line of config. |
| Close a story without a review until M3a | Exit criterion 5 asks for every phase by hand, and the review is a phase. |

**Resolved on 2026-12-11.** The router cases were to be ported from the reference loop (S-016), subject to the founder's check that its tooling may be reused (OQ-16). The founder answered that they are not ported. S-016's cases are written from DOGGO Stack's own design instead (TD-47 item 78).

**Cost.** None beyond the estimate. M2 stays at 7 to 10 days.

---

<a id="td-47"></a>
## TD-47. Details settled while building M2

**Origin.** As in M1 (TD-44), building M2 settles points that the plan and the stories left open. Each one is settled in code and covered by a test, and is recorded here with its reason. The list grows story by story.

**Decision.**

1. **The YAML library is `js-yaml`, pinned to version 5.5.0** (S-010). It is the second and last library that TD-04 allows to be bundled. It reads YAML 1.2 by default, so values such as `on`, `yes` or a date stay text and do not turn into a boolean or a date. Its errors give the line and the column. It is loaded with the core schema, with no aliases and a depth limit, so the front matter means what it shows. Version 5.5.0 came out on 2026-10-16. The two later releases, 5.5.1 and 5.6.0, were a few days old and change mostly how YAML is written, which CKForge never does.
2. **A rule for bundled libraries.** Each is pinned to one exact release that has been public for some weeks, and its changelog is read before it is taken or moved to a newer release.
3. **The bundle carries the licence of every library bundled into it.** The build finds them from what the bundler actually read, and adds each notice at the end of the file. A test fails if a third library appears or a notice is missing. M1 had bundled `jsonc-parser` without its notice. Nothing has been published, so no copy went out without it.
4. **A story file holds only three statuses: Draft, Approved and Done.** The phases between Approved and Done, and Blocked, are local state, as the story phases in [ARCHITECTURE.md](ARCHITECTURE.md) section 5 set out. So the file changes only when a person approves the story and when it is closed.
5. **The required fields are `id`, `title`, `type` and `status`.** The others may be left out or left empty: `after` and `tests` are then empty lists, and `priority`, `feature`, `points` and `approval` are not set. An unknown field is refused, including one named like a JavaScript built in, such as `__proto__`.
6. **The approval is one line, which the CLI writes after `status`:** `approval: { spec: "sha256:…", gates: "sha256:…", date: "2026-12-10" }`. The key is `date` and not `on`, because older YAML readers, which some editors and site generators still use, read `on` as true. The values are quoted, so every reader takes them as text.
7. **The criteria table follows GitHub's rules, and anything GitHub would show differently is refused.** The header is `| ID | Criterion | Verified by |`. A pipe inside a cell is written `\|`. On GitHub a line directly under the table, with no blank line between, is part of the table, so here it must be a row or it is refused. It is never quietly left out. Text inside a fenced code block is never read as a heading, a row or a record marker. A section holds one table.
8. **Every write into a story file is read back before it is kept.** The new text must read as the same story, with only the CLI's own part changed. Otherwise nothing is written. A line the CLI adds takes the file's own line ending, and a line it replaces keeps the ending it had.
9. **A write can say what it expects to find.** A change in a transaction may carry the content the command read, or "no file". If the path holds anything else when the transaction runs, nothing in it is written. `story new` uses this to never overwrite a file. The later story commands use it so that an edit saved in an editor while the CLI works is not lost. A gap of a few milliseconds remains between that check and the write, the same boundary TD-45 accepts for paths (item 10).
10. **`story new` gives a story a number above every number already used in the folder,** in a file name or in an `id` line, whether or not the file is a story. So its file cannot land on an existing name, even before the check in item 9.
11. **Command names that every JavaScript object answers to,** such as `constructor`, crashed the CLI with a trace. Commands are now looked up only among the CLI's own names. This was found while adding `story`.
12. **The config is read strictly, and its defaults live in the code** (S-011). `.ckforge/config.json` holds four settings: `schema`, `gates`, `paths` and `loop`. A setting the CLI does not know, or a value of the wrong kind, is refused with its name and what is wrong, so a typo cannot quietly leave a check switched off. A setting that is left out has its default, which lives in the code, so a later version can improve a default without editing anyone's file. `init` writes only what it decided for the project: the gates and the workspace.
13. **The loop's defaults** are one story per run, one fix attempt, 60 minutes, 10 gate runs and 40 changed files, in `hitl` mode (TD-34, TD-35 item 2). `maxFixAttempts` may be 0, which blocks at the first failure. The other limits must be 1 or more. A gate's time limit is a whole number of minutes from 1 to 1440, and 10 when it is left out.
14. **`when` on a gate is refused until it does something.** TD-25 reserves it for v0.3. Until then every gate runs every time, and a config that has `when` is refused with that reason. Read and ignored, it would say something the CLI does not do.
15. **The gates `init` proposes are `lint`, then `test`,** run with the project's package manager. The cheaper check runs first, since the first failure stops the rest. The package manager is the one named in the `packageManager` field of `package.json`, or else the one whose lock file is there, or else npm. With Bun the script runs as `bun run test`, because `bun test` starts Bun's own test runner and not the script. The `test` script that `npm init` writes always fails, so it is left out, and the plan says so.
16. **Only the project's own files move the workspace to `docs/ckforge`.** Files that CKForge made do not count: a story with a CKForge file name and an `id` line, or one of its three memory files. So a project that ran `story new`, then uninstalled and installed again, keeps `docs`. Hidden files, such as the ones file managers add, do not count either. Anything else in `docs/stories` or `docs/memory` does, a folder or a link included.
17. **`approvals.json` keeps the approved gates themselves, not only their hash,** so that `gate approve` can show what changed since, line by line. A record whose hash does not match its own list was edited by hand or damaged, and approves nothing. A record that cannot be read is reported, and `gate approve` replaces it.
18. **The gates hash covers each gate's name, command and time limit, in their order.** The name is in it because the output, and the people who read it, call a gate by its name. The order is in it because the first failure stops the rest.
19. **`init` approves the gates only where nothing is approved yet.** An approval that is already there, matching or not, is left as it is, and a change goes through `gate approve`, which shows the difference first. Under the lock, `init` checks that the gates are still the ones it showed. The approval is written in the same transaction as the install, expecting no file at its path (item 9). If either check fails, nothing is written.
20. **A terminal is one where both input and output are terminals.** An agent that runs a command has pipes for both, so its yes is never taken for a person's (T9). `--yes` approves nothing either, since it means that no one looked at the plan. A dry run shows what confirming at a terminal would do.
21. **`uninstall` removes `approvals.json`** with the rest of CKForge's state. It is not in the manifest, because it changes after the install. A link at that path is not followed, and is left where it is.
22. **Path patterns have a small, fixed syntax, close to `.gitignore`.** `*` and `?` match within a name, and `**` as a whole part of a path matches any number of folders. A pattern with no slash matches a file name at any depth. Brackets, braces and `!` are refused, so that a pattern never means less than it seems to. A trailing slash is refused with the fix: `folder/**`.
23. **The default test and sensitive paths are wide on purpose.** A test file left off the list could be weakened unseen, and so could a gate, through the files that decide what its command runs. So the sensitive paths include CI files, `package.json`, `Makefile`, `pyproject.toml` and the config files of the common test runners. CKForge's own files and the agent's settings files will be protected whatever the list says (S-015).
24. **A lost manifest now errs toward keeping the config.** With the manifest lost, what is CKForge's is worked out from what this version would write (TD-39 item 5). The config is written for the project, from its scripts at the time of the install. If the scripts have changed since, the config no longer matches, and `uninstall` keeps it as the project's.
25. **Every source file is plain ASCII.** Some characters meant to be written as escapes had been saved as the characters themselves, and some of those show as nothing at all in an editor. A test now fails on any character outside ASCII in the source.
26. **Git is asked only to list the files** (S-012): `git ls-files --cached --others --exclude-standard`, with `GIT_OPTIONAL_LOCKS=0` and git's file system monitor switched off. `git status` is not used, because it rewrites the index when a file's recorded times are out of date. A test shows that `git status` does write into `.git` in that state, and that taking the fingerprint does not.
27. **Each file is hashed by its kind as well as its content.** A plain file, an executable file, a link (by where it points) and a folder that is a repository of its own each hash differently. TD-36 names path and content. The execute bit is added because a check that runs `./script` behaves differently when it changes, and git tracks it too. Windows keeps no such bit, so there every file reads as plain, which is consistent on one machine.
28. **A cache of each file's size, modification and change times, file number and mode** lets an unchanged file be known without being read, as git's index does. It lives at `.doggo-stack/local/fingerprint.json`. Taking a fingerprint writes nothing. The command that records evidence writes the cache in the same transaction. The change time is in the key because no tool can set it back, while some copy and archive tools put the modification time back after a change.
29. **A file changed less than three seconds before a fingerprint is not trusted from the cache next time.** On a file system that keeps times to the second, or to two seconds as FAT does, a file could change again without its times changing. Git calls such entries racily clean and handles them the same way. A cache that cannot be read costs one full read and nothing else.
30. **The cache is trusted the way git's index is.** Someone who edits it by hand could make a changed file look unchanged. That is a deliberate act against a local file, which known limit 1 already covers, and the guard hook of M3a blocks direct edits to it with the rest of DOGGO Stack's local state. If S-015 finds it worth the cost, `story done` can take the fingerprint once without the cache.
31. **What the fingerprint does not see.** A tracked path under a folder that has become a link is not in the working tree, as git also sees it, and nothing is read through the link. Inside a repository nested in the project, a submodule included, changes are not seen: the folder counts and its content does not. A file name that is not valid UTF-8 stops the fingerprint with the name, so that a change to that file is never missed without anyone knowing.
32. **Evidence is kept per story and per kind, and only the latest is kept:** `.doggo-stack/local/evidence/<story>/<kind>.json`, with `project` in place of a story id for evidence about the whole project, such as the baseline. A new record of a kind replaces the last one, since only the latest can count. The counts that the loop's limits need were to go in the checkpoint. S-017 keeps them with the run instead (item 80). Each record holds its kind, its story, the three bindings, its outcome, pass or fail, its time and a detail object that its kind defines. Evidence about the project binds no spec.
33. **Reading evidence never throws for what is on disk.** It reads as current, as stale (naming the bindings that changed, so that `story done` can give the reason, S-015), as missing, or as unreadable with the reason. A record that DOGGO Stack would not have written is unreadable: a field it does not write, a binding that is not a hash, a story or kind other than its path says, or a link or folder at its path. Only a current record of a pass counts. Evidence that would not read back is refused when it is recorded.
34. **A checkpoint holds a story's start:** the fingerprint, the hash of every file and the time. S-014 adds the phase and the blocker (items 52 and 54). The counts of S-017 are kept with the run, not here (item 80).
35. **The spec hash covers the story type, then each criterion's id, text and kind, in order** (TD-46 item 5). The id is in it because sign off and the mapping to tests are kept per criterion, and renumbering would move them.
36. **`uninstall` takes out the local records with the rest of DOGGO Stack's state.** Evidence, checkpoints and the fingerprint cache are found by their names and shown as one item, so that the round trip of S-008 still leaves nothing behind once DOGGO Stack has been used. Anything else in the local folder is left where it is.
37. **A story's test files run through a gate's `files` command** (S-013). TD-27 says they run "through the project's test command", and TD-46 item 7 runs them on every gate while a story is started, but nothing said how a command that runs a whole suite is given a few files. A gate may now have `files`: the same check for some files only, with `{files}` where they go, such as `"npm test {files}"`. At most one gate has it. It is part of the gate settings hash, so a change to it needs a new approval (T7). A gate without it hashes as before, so approvals made before it existed still hold. `init` proposes it for the test gate of a Node project: the test command with the files at the end, since npm, pnpm, Yarn and Bun all hand the words after a script's name on to the script. Each path reaches the shell as one word, quoted, whatever is in its name. The quoting is a POSIX shell's, in single quotes. The Windows shell reads only double quotes, so three tests of `gate` fail on the Windows job, which only reports. That is part of the Windows work in v0.3 (TD-23).
38. **Each check runs through the shell in a process group of its own, with no input.** Its time limit, or Ctrl-C, stops the whole group: first with a request to stop, then by force after five seconds. Whatever a check leaves running when it exits is stopped too, so nothing it started outlives the gate. On Windows the tree is stopped with `taskkill`. A check never inherits the mark that Node's test runner puts on the processes it starts: a check started from inside a test run would otherwise skip its own test files and pass. DOGGO Stack's own tests found this.
39. **A check's output is kept up to 4 MiB: its first 1 MiB and its last 3 MiB,** with a note of what was left out between them. The log is written with the evidence, in one transaction, at `.doggo-stack/local/evidence/<story>/<kind>.<check>.log`. A later run of the same kind removes the logs of the earlier one, so every log on disk belongs to the record beside it. The story's own tests are logged as `story_tests`, a name no gate can have.
40. **The lock is not held while checks run.** A check can take minutes, and holding the lock would stop every other DOGGO Stack command, hooks included, for that long. An interrupted run is put right before the checks start, and the results are written under the lock at the end.
41. **The gate binds the fingerprint taken before its checks run,** the content they ran on, and takes it again afterwards. When the checks changed files, as a formatter or a snapshot test can, the output names them and says the result is out of date already, and the record keeps the list.
42. **The summary** is a headline with the counts, one line per check, the notes that must be said, and then, for the first failed check, its first failing lines and the path of its full log. Failing lines are those carrying the words and marks that test runners and compilers put on a failure. When none does, the last five lines are shown, since that is where a crash says why. Colour codes are taken out and each line is cut at 100 characters. The failing lines fill only what the budget leaves. Tokens are estimated at three characters each, which errs high. Lines that say what is running are shown only at a terminal, because an agent reads every line and the budget is for it.
43. **A gate with no checks records `not-run`,** a third outcome beside pass and fail, so that `story done` can say the gate was not run rather than that it failed (TD-21). It exits with a failure.
44. **The baseline is recorded by `gate baseline`, only in a terminal, and only with no story started.** Every check runs, whatever fails, and the person confirms the list of failing checks. The record is evidence about the project, of kind `baseline`. It applies while the gates are the ones it was taken with. Its fingerprint need not match, since a baseline is older than the content by nature. A check in it may keep failing: the gate goes on past it, and the output says that a new failure inside that check cannot be seen. A baseline taken with other gates is not used, and the output says to take it again.
45. **Red.** `gate --red` runs the started story's test files through the `files` command. Every file the story lists must exist first, because a missing test file fails for the wrong reason. Red is seen only when the tests fail with an exit code of their own. A time limit is not red, and neither is exit code 126 or 127, which the shell gives a command it cannot run or cannot find. The record is evidence of kind `red`, with outcome pass when red was seen. A chore, a refactor or a docs story needs no red (TD-27), so nothing runs. The red record keeps the fingerprint it was seen on, which changes as soon as the code is written, so S-015 judges it by its spec and gate settings and not by its fingerprint.
46. **One story is started at a time.** The started story is the one whose checkpoint records a start and whose file is not Done. More than one is an error that names them. A checkpoint that cannot be read is an error too, since its story may be the one being worked on.
47. **A minute can be shortened for tests** through `DOGGO_STACK_TEST_MINUTE_MS`, as crashes are simulated through the environment for S-003. A shorter minute only makes a check fail sooner, so it cannot let anything pass.
48. **`gate` with no subcommand runs the gates.** In S-011 it was a usage error, since there was nothing yet to run.
49. **`story approve` checks in this order** (S-014). A Done story, and a story with no criteria, are refused. A story whose approval still holds is left as it is, with nothing to ask. The gates must be approved: a story's approval binds them (TD-46 item 4). Only then is a terminal needed, so an agent that runs the command is told about the gates as well. In the terminal the person sees the type, the title and each criterion under its kind, with a count of each kind, and a line when every criterion is `test` (TD-38 item 3). After the yes, under the lock, the file and the gates must still be the ones shown. Status and approval are then written in one write, which expects the text that was shown (item 9).
50. **A status of Approved with no approval in the file is not an approval.** Someone typed it. `story start` refuses it, and `story approve` records the approval.
51. **The approval binds the gate settings in the config, which must be the approved ones at that moment.** A later change to the gates makes the approval of every approved story stale, even once the new gates are approved, as TD-36 item 4 sets out. `story approve` says what changed: the spec, the gates, or both. It cannot show the old criteria, because only their hash is kept.
52. **`story start` records the start once.** Done compares against the start to find tests that existed before the story and were changed or deleted (TD-37), so a second start would let a test deleted after the first one look as if it had never been there. A second `story start` says the story is started already, and changes nothing. A second story is refused while one is started (item 46), naming it. v0.1 has no command that sets a started story aside. Deleting its checkpoint does that, and drops its start and any blocker with it. The refusal for a checkpoint that cannot be read says so.
53. **The checkpoint records the phase `start`, and no later one.** Red, the gate, verify and review are each seen in a piece of evidence that binds the content. A second copy in the checkpoint could fall behind the evidence. The router reads the later phases from the evidence (S-016).
54. **`story block <id> --reason "<why>" --do "<what a person should do>"`** records a blocker in the checkpoint. An agent may block a story, so no terminal is needed. Each text is one line of up to 500 characters, so that the boards that show it stay short (S-018). A story can be blocked before it starts, and a blocked story does not start. A blocker is not replaced: a second block is refused, and the first reason is kept, since it may come from a limit (S-017). A Done story is not blocked.
55. **Only a person unblocks a story, at a terminal.** A block is for a person to look at, whether an agent set it or a limit did, and an agent that could clear it could step over every limit. PRD journey J4 has the developer unblock. `story unblock` shows the reason first, so that an agent can pass it on, and then needs a terminal and a yes. Under the lock the blocker must still be the one shown. Blocking and unblocking change the blocker and nothing else: not the start, the evidence or the story file (AC-7).
56. **The terminal check is one function,** used by `gate approve`, `gate baseline`, `story approve`, `story unblock` and `story signoff`. Each says the same thing in the same words: what needs a person, that nothing was changed, and the command to run in a terminal (TD-46).
57. **Done judges each kind of evidence by the bindings that matter to it** (S-015). The gate must hold for all three: the content, the gate settings and the spec (TD-36). Red holds for the spec and the gate settings, since the code written after it changes the content, as it should (item 45). The mapping of criteria to tests holds for the spec alone, since which test shows which criterion does not change with the code, and Done checks each file again. A sign off and a review hold for the content and the spec: a person signed off what they saw, and a reviewer read this code against these criteria. A change to the gate settings after the approval makes the approval stale (item 51), and every command after the start needs a current approval, so that change is caught before any evidence is judged.
58. **The gate at Done must have passed, with settings a person approved, and must have run the story's test files as listed now.** The gate's record now keeps the list of the story's test files that it ran. The spec hash does not cover the `tests` field (item 35), so a file added to the list after the gate would otherwise close the story without ever running. A gate that ran no checks is refused with its own reason, not as a failure (item 43).
59. **Red, once seen, is kept** while its spec and gate settings hold. Once the code is written the story's tests pass, and before S-015 a later `gate --red` replaced the red record with a failure, which no later step could put right. Now such a run says that red was seen, and when, and that the tests pass now, which is green. It records nothing, and exits with success only when the tests passed. A run that sees red again replaces the record with the newer red.
60. **`story verify <id> AC-1=<test file> ...` names a test file for every test criterion in one call,** and a later call replaces the mapping. Each file must be one of the story's `tests` and must exist. For a feature or a fix, red must hold and the file must be among the files seen failing. Done checks the same things again on the content as it is. The mapping names a file, not a test inside it: v0.1 trusts exit codes (TD-27), so a test's name could not be checked. Whether the test really shows the criterion is the reviewer's judgement (T10).
61. **`story signoff <id> [--evidence AC-3=<path>] [--note "AC-3=<what was checked>"]` is the one step where a person signs off and confirms,** in a terminal. The agent may prepare the command with the evidence it gathered and a note. The person sees each manual criterion with its text, its evidence and the note, gives the note if there is none, and says yes to each. Then they see the protected changes, each with the reason it is listed, and say yes to the list as a whole (AC-5). Under the lock the content and the criteria must still be what was on screen, or nothing is recorded. A note is one line of up to 500 characters, as a blocker is. An evidence path must exist inside the project. The command exits with success only when every manual criterion is signed off and the changes are confirmed.
62. **A later sign off replaces the earlier one,** and each run asks about every manual criterion. A sign off binds the content it was given on, so sign offs merged from runs on different content would claim that a person saw content they did not see.
63. **The protected changes are worked out from the start's file hashes and the files now,** at sign off and again at Done. Three kinds are listed. A test that was there at the start and was changed or deleted: a test the story added is not listed, since new tests are the point, and a test that is renamed shows as one deleted and one added. DOGGO Stack's own files and the agent's settings, whatever the config says, added ones included: everything under `.doggo-stack/`, every path the manifest lists, and the settings files that each adapter names. A path the config calls sensitive. A confirmation holds only for exactly the list that Done finds, and only on the content it was given on. A change to `.doggo-stack/approvals.json` during a story, such as approving new gates, is listed like any other.
64. **Each adapter names its agent's settings files.** For Claude Code they are `.claude/settings.json` and `.claude/settings.local.json`. A file that git ignores is outside the fingerprint (item 26), and Claude Code has git ignore `settings.local.json`, so a change to it is not seen here. The guard hook of M3a is to block the agent's edits to both settings files, as it blocks edits to the local state. That check is on the roadmap in OPEN_QUESTIONS.md.
65. **`story review <id> --finding "<severity>: <what>" ... | --clean` records a review of the current content.** The severities are critical, high, medium and low. An open finding at critical or high stops Done until a review of later content no longer has it. An agent may record a review: the reviewer of M3a will (TD-46), and until then a story can be closed by hand. So the review is advisory, as T10 says. The gate, red, the mapping and the person's steps are what Done rests on.
66. **`story done` names every reason at once,** each with what to do, so that one run shows the whole way to Done. It needs no terminal, since every part a person must give was given in its own step. It needs a current approval and a start, and refuses a blocked story. A story that is Done already is left as it is, with success. Done writes the status and the record in one transaction, which expects the story file to be as Done read it (item 9).
67. **`story done` takes the fingerprint once without its cache,** and so reads every file. This settles the point left open in item 30. A story is closed once, and reading the project costs seconds at most, so Done does not rest on a cache that a hand edit could make wrong. The cache it writes is fresh.
68. **The record says what was verified, on which content and when.** Its first line gives the date and the fingerprint. A table gives each check, its result, exit code and time. A second table gives each criterion's kind and result: the test file, seen failing then passing, or passing for a type that needs no red, or the sign off's note and evidence. One line says that no finding at critical or high is open, with the number of lower ones, and a last line lists the changes a person confirmed. A pipe in any text is escaped, so the tables read on GitHub as they should. The logs stay local (item 39).
69. **`next` returns one of twenty actions, and each says who takes it** (S-016, and `stop` from S-017). The agent takes `recover`, `fix-story`, `plan`, `add-gates`, `start`, `red`, `build`, `gate`, `fix`, `verify`, `review`, `done`, `finished` and `stop`. A person takes `repair`, `approve-gates`, `approve`, `unblock`, `signoff` and `wait`. Each action carries its reason, what to do in words, and the command when one does it. The names are stable, since skills and the JSON read them.
70. **The order is fixed.** An interrupted command is put right first, since what is on disk may be half written. While a loop is armed, its record comes next: one that cannot be read is for a person, and a run that has ended or reached a limit gives `stop` before anything else is worked on (S-017, item 84). A story file that does not read comes next, the first by name, then local state that cannot be read, such as a damaged checkpoint or a start recorded for a story whose file is gone. A story file is one named as `story new` names it: its id, a dash, any name and `.md`. Other files in the folder, such as a README, are left alone. Then the started story, which is finished before another starts (item 46). Only then the next story.
71. **A started story's next step is what stands first between it and Done, as `story done` judges it** (S-015). Each reason Done gives now carries the step that puts it right, and the router takes the first in the order red, gate, verify, review, sign off. So `next` says `done` exactly when `story done` would close the story, and the two can never disagree. The review comes before the sign off, so that a person signs off the code as it ends, not code that a fix after the review would change. Before any step, a blocked story is unblocked, gates that are not set or not approved are put right, and an approval that is out of date is given again.
72. **The next story is the first eligible one:** Approved, with an approval that holds as the file reads now, not blocked, and with every story in its `after` list Done. Lowest `priority` number first, then lowest id by its number, so S-999 comes before S-1000. A story with no priority comes after every story with one. A story set back to Draft by hand does not start, even with its approval line still in it.
73. **When no story can start, the router names what stands in the way.** For the first story, in that order, whose `after` list is all Done, that is a person approving it, approving it again, or unblocking it. When every story left waits on another, the router follows the `after` lists to the cause: a story that does not exist, a story outside the goal, or lists that go round in a circle. Each is a `wait` with the cause.
74. **The goal is the whole project by default, or one story (`--story`), or one feature (`--feature`)** (TD-43). A started story comes first whatever the goal, and the reason says so, since one story is worked on at a time and `story start` refuses a second. A goal that is met gives `finished`. With the whole project as the goal and every story Done, or no story at all, the next action is `plan` (TD-48 item 6). A feature that no story has also gives `plan`.
75. **The mode is given with `--mode`.** While a loop is armed, its mode and its goal apply unless others are given (S-017). With none armed, the mode is `hitl` and the goal the whole project. In unattended mode a person's action comes back as `wait`, with the action in `waitingFor` and what the person must do (TD-34 item 5). `next` does not read `loop.mode` from the config: that setting is the default for a run, and with no run armed a person at a terminal asks for what they themselves can do.
76. **`next` only reads.** It takes no lock and puts nothing right: an interrupted command gives `recover`, which `doctor --repair` does. It reads the fingerprint through the cache and does not write the cache. It reads git without git's lock (item 26). So a hook can ask it at any time, and running it twice gives the same answer.
77. **The JSON carries `schema: 1`,** and schema 1 promises exactly these fields: `schema`, `action`, `who`, `story`, `reason`, `do`, `command`, `waitingFor`, `mode` and `goal`, which holds `kind` and `name`. A test pins the list. A field is not removed or renamed, and does not change its meaning, without a new schema number (TD-48 item 7).
78. **The router's cases are DOGGO Stack's own** (AC-2). The founder chose on 2026-12-11 not to port the reference loop's router tests (OQ-16). The table in `test/unit/router.test.ts` has a row for every action and for each rule that puts one action before another, and a test fails if an action has no row. Every row is also run in unattended mode.
79. **`story start <id> --loop [--mode hitl|unattended] [--feature <name>]` arms a loop** (S-017). Its record is `.doggo-stack/local/loop.json`: the mode, the goal, when it was armed, the story it is on, what it has counted and why it ended. Between stories it is on none: `story done` clears the story with the counts, so neither `next` nor `status` names a story that is Done as the one the run is on (found in S-018). The mode is `loop.mode` from the config unless one is given. The goal is the story, or with `--feature` every story of that feature, and the story must be one of them. A loop can be armed on a story that is started already: its start is kept, and the story's part of the run begins at arming. One loop is armed in a working tree at a time, so a second is refused, naming the first, even after the first has ended, until `loop pause` disarms it (TD-35 item 1). While a loop is armed, `story start` starts only a story of its goal, and moves the run on to it in the same transaction. The other preconditions of an unattended run, such as a clean working tree, come in M3b (TD-35 item 1).
80. **The counts belong to the run, not to the story.** Item 32 had them in the checkpoint. They are kept in the loop's record, and start again with each story of the run. So a story that a person has unblocked starts fresh when a run is armed again, and unblocking still changes only the blocker (item 55). The cost: an agent that disarms and arms again gets a new clock and a new story count. Those two limits end a run and leave nothing wrong on disk. The limits that say a story has gone wrong block it, a blocked story does not start, and only a person unblocks, so those are not stepped over that way. The CLI does not own the agent (TD-35, honest limits). Whether the guard of M3a also refuses an agent's `loop pause` is on the roadmap in OPEN_QUESTIONS.md.
81. **When each limit is reached.** Each setting is the most a run may use.

| Limit | Reached when | Then |
|---|---|---|
| `loop.maxMinutes` | The minutes since the loop was armed reach the setting | The run ends |
| `loop.maxStoriesPerRun` | The stories Done in the run reach the setting | The run ends |
| `loop.maxFixAttempts` | A check has failed more gate runs in a row than one plus the setting. Each failure after the first is a fix that did not work. Each check is counted on its own, and a pass of that check starts its count again | The story is Blocked and the run ends |
| The same failure twice (TD-26 item 3) | Two gate runs in a row fail the same way | The story is Blocked and the run ends, whatever `loop.maxFixAttempts` says |
| `loop.maxGateRuns` | The runs are used and the last one failed, since a fix would need another, or another run is asked for. `gate` and `gate --red` both count | The story is Blocked and the run ends |
| `loop.maxChangedFiles` | More files have changed, been added or been removed since the story's part of the run began than the setting | The story is Blocked and the run ends |

82. **The same failure** is the same check, ending the same way (exit code, signal, time limit or a command that could not start) with the same lines that look like failures, or the same last lines when none does, each run of digits counted as one. So a time or a count in the output does not make a failure look new, and a fix that changes which test fails is progress. A check that failed as in the baseline is not the story's failure. A `gate --red` run counts as a run, and its failure is the point, so it is not a failure to fix.
83. **The limits are checked at the start of every command that does a story's work:** `gate`, `gate --red`, `story start`, `story verify`, `story review` and `story done`. A run that has ended, or has reached a limit, is refused there with the reason. The first command to see a limit records the end, with the blocker for a limit that blocks, before it refuses. `gate` also counts its run and checks again after it, in the same transaction as its evidence, and `story done` counts the story in the same transaction as Done. A person's own steps, such as `story approve`, `story signoff`, `story block` and `story unblock`, are not refused, since a stopped run must not stop a person. `next` only reads (item 76): it works the limits out and records nothing. The hooks of M3a are to check them too.
84. **A run ends at a limit, or with its goal met, and its record stays, saying why, until `loop pause`.** So `next` goes on saying so, and an agent that does not stop is refused by the commands. A limit gives `stop`, which is the agent's in both modes: it ends the run, and its command is `doggo-stack loop pause`. A goal met gives `finished`, which carries the same command while a loop is armed. The story limit and the time limit block nothing: the run did what it was armed for, or ran out of time, and the story may be fine.
85. **`loop pause` disarms the loop and says how its run went:** the mode, the goal, how long, the stories it closed and why it ended. A limit that blocks, reached and not yet recorded, blocks the story first, so pausing never steps over it. A record that cannot be read is removed, with a note, since it arms nothing that can be counted. With no loop armed it does nothing, with success. Anyone may run it, the agent included, since ending a run is always safe and every run ends with it.
86. **A loop's record that cannot be read** gives `repair` from `next`, for a person, with `loop pause` as the command that removes it. Until then the commands that do a story's work refuse, since the limits cannot be counted, and so does `story start --loop`.
87. **`uninstall` refuses while a loop's record is there,** readable or not, before it shows its list, and says to run `doggo-stack loop pause` first (AC-6). It checks again under the lock.
88. **The tests' fake clock is the record itself.** They set `armedAt` back, rather than give the CLI a clock through the environment, so that no setting exists that could make a real run's clock run slow.
89. **`status` shows one board** (S-018): every story by its number, with its phase and whether it is started, blocked or needs a person; then what needs a person, each with what to do and the command; progress for each feature by name, then for the project; the loop; and the next action. A story's phase is `draft` or `approved` before it starts and `done` at the end. A started story's phase is the step the router would take next (`red`, `build`, `gate`, `fix`, `verify`, `review` or `signoff`), and `close` once nothing stands between it and Done. Blocked is shown beside the phase, not as one, as ARCHITECTURE section 5 has it.
90. **What needs a person** is every action of a person's that the router could name, for every story at once rather than the first: approving the gates, putting right local state that cannot be read, and for each story unblocking it, with its reason and what to do, approving it when it is in Draft or its approval is out of date, and signing it off at the sign off step. A story whose checkpoint cannot be read stays on the board and in progress, since its story file reads; only its blocker is unknown, and putting the checkpoint right is what needs a person.
91. **Progress is Done over all, for the stories in scope** (TD-43 item 6). It is weighted by `points` when every story in scope has them, and counted by stories otherwise, and each line says which by its unit: "3 of 8 points Done" or "1 of 2 stories Done". The percentage is rounded down, so 100% means every story is Done. A story with no feature counts in the project only. A story file that does not read is not counted, and the board says so.
92. **`status` only reads, as `next` does (item 76), and keeps nothing.** Progress is worked out from the story files each time (AC-3, TD-08). While a loop is armed, its mode and its goal give the next action, as for `next`.
93. **`status --brief` is the session digest** (TD-14, PRD journey J3): the active story with its phase and title, its blocker, the last gate run (passed or failed, on the code as it is or on code that has changed since, and when), the loop when one is armed, the next action with its reason and command, and how many other things need a person. With no story started, the last gate is the project's. Free text is clipped, halving each time, until the whole is within 300 tokens by the estimate the gate summary uses (item 42), so the next action is never the line that is cut.
94. **`status --json` carries `schema: 1`,** promising exactly these fields: `schema`; `stories`, each with `id`, `title`, `type`, `status`, `feature`, `points`, `phase`, `started`, `blocked` and `needs`; `needs`, each with `action`, `story`, `do` and `command`; `progress`, with `project` and `features`, each with `done`, `total` and `by`, and a feature's `name`; `lastGate`, with `state`, `outcome` and `at`; `loop`, with `state`, and when armed `mode`, `goal`, `story` and `stopped`; and `next`, which is exactly what `next --json` gives. A test pins the list (TD-48 item 7).

**Alternatives.**

| Choice | Rejected option | Why rejected |
|---|---|---|
| YAML library | The `yaml` package | About 265 KB in readable form against 99 KB, and its ES module build failed at run time once bundled. |
| YAML library | `js-yaml` 5.6.0, the newest | One day old when chosen, and its changes are to writing YAML. |
| YAML library | A parser for a subset of YAML, written by hand | Rejected in TD-25 as a well known source of bugs. |
| Approval key | `on` | Read as true by older YAML readers. |
| A line directly under the table | Treat it as text | GitHub shows it as a row, so a criterion could be seen by people and missed by the CLI. |
| Never overwrite | Each command checks for the file just before it writes | The same gap as item 9, repeated in every command. One check in the transaction serves them all. |
| Settings the CLI does not know | Ignore them, as many tools do | A typo such as `maxFixAtempts` would quietly leave the default in force. |
| Defaults | Write every default into the config at `init` | A later version could not improve a default, and the file would be long. |
| `when` before v0.3 | Read it and ignore it | The config would say something the CLI does not do. |
| What `approvals.json` keeps | The hash alone | A change could not be shown before it is approved. |
| An approval already there | Let `init` replace it with the gates it shows | A teammate's approval would be replaced without the difference being shown. |
| Path patterns | A glob library | A third bundled library, which TD-04 does not allow, and syntax such as `!` that can make a pattern mean less than it seems to. |
| The workspace fallback | Count every file in `docs/stories` | A project that tried CKForge, uninstalled and came back would get a second workspace beside its own stories. |
| Listing the files | `git status --porcelain` | It rewrites the index when a file's times are out of date, which is a write into `.git` (TD-36 item 2). |
| Listing the files | Walk the folders and read the ignore files without git | Git's ignore rules come from several files and include negation. Doing them again is a known source of bugs, and TD-36 item 2 says git lists the files. |
| The cache | None: read every file each time | TD-36 item 2 asks that the cost follow what changed. A project of 10,000 files would be read in full by every `next`. |
| The cache key | Size and modification time only | A tool that puts the modification time back after a change would hide the change. |
| What a file's hash covers | Its content only | A check that runs `./script` behaves differently when the execute bit changes, and the evidence would not notice. |
| Old evidence | Keep every record | The folder grows with every gate run, and only the latest record can count. |
| A story's test files | Put them at the end of the gate named `test` | A command such as `make test` takes no file names, and a gate's name would become a rule nobody wrote down. |
| A story's test files | A setting of its own, apart from the gates | It would be approved apart from the gate it belongs to, and could drift from it. |
| The lock during checks | Hold it from start to end | Every hook and command would wait, or fail, while a long suite runs. |
| Logs | Write each check's output straight to its log as it comes | The log would change outside a transaction, and a run cut short would leave half a log beside an older record. |
| Logs | Keep every byte | A runaway check can print gigabytes. The start and the end are where the cause usually is. |
| Red | Count any exit code but 0 as red | A test runner that is missing, or a test that hangs, would look like a test failing. |
| Counting tokens | A real tokenizer | A third bundled library, which TD-04 rules out, and each model counts differently. An estimate that errs high is enough for a budget. |
| A second `story start` | Record the start again | A test deleted after the first start would look as if it had never been there (item 52). |
| Phases after the start | Write each one into the checkpoint | A second copy of what the evidence shows, which could fall behind it (item 53). |
| Who unblocks | Anyone, the agent included | A block set by a limit could be cleared by the agent the limit was meant to stop (item 55). |
| A second block | Replace the first blocker | The first reason, perhaps from a limit, would be lost before a person read it. |
| `story approve` without a terminal | Show the criteria, as `gate approve` shows its difference, then refuse | The agent has the story file already. The list is for the person, and every line an agent reads costs tokens. |
| Judging evidence at Done | Every kind by all three bindings | Red could never hold once the code is written, and the mapping would have to be made again after every edit (item 57). |
| Red after the code is written | Record each `gate --red` run as it comes | A run that sees the tests pass would erase the red that Done needs (item 59). |
| The mapping | Name a test inside a file | Only exit codes are read, so the name could not be checked (item 60). |
| Sign offs | Merge them across runs | A merged record would claim a person saw content they did not see (item 62). |
| Protected changes | Confirm them in a command of their own | AC-5 asks for the same step as sign off, and one step is one decision for the person. |
| Protected changes | List the tests a story adds too | Every story adds tests, and a person shown them every time learns to say yes without reading. |
| The review | A findings file in the workspace, as ARCHITECTURE first had it | A second store beside the evidence, bound to nothing. As evidence it binds the content like the rest. |
| `story done` | Stop at the first reason | The agent would find the reasons one run at a time. |
| `story done` | Read the fingerprint through its cache | A hand edit to the cache could hide a change at the one moment that matters most (item 67). |
| The started story's next step | Phases of its own in the router, apart from Done's checks | The two could disagree, and `next` could say `done` when `story done` refuses (item 71). |
| Sign off and review | Sign off before the review | A fix after the review changes the code, and the sign off would no longer count. |
| A person's action in human in the loop mode | Return it as `wait` too | The agent shows the person what to run. A `wait` with nothing to run says less. |
| An interrupted command | Put it right inside `next`, as other commands do | `next` would write, and a hook that asks it could change the project (item 76). |
| Story ids | Order them as text | S-1000 would come before S-999. |
| The mode | Read `loop.mode` from the config | A person at a terminal would be told to wait for themselves (item 75). |
| The loop's counts | Keep them in the checkpoint, as item 32 planned | Unblocking would have to reset them, which item 55 rules out, or a story a person had looked at would be blocked again at once (item 80). |
| Fix attempts | Count failed gate runs in a row, whatever check failed | Fixing lint and then finding a test that fails would count as a fix that did not work. |
| The same failure | Compare the whole output | Times, counts and temporary paths change on every run, so the same failure would never be seen twice. |
| The gate run limit | Block as soon as the last run is used | A story whose last allowed run passed could not go on to verify and Done, which need no gate run. |
| A run past a limit | Delete its record when the run ends | `next` would forget why it stopped, and nothing would refuse an agent that went on. |
| `loop pause` | Only a person, at a terminal | Every run ends with it, and an agent told to stop must be able to end its own run. What matters stays with a person: only a person unblocks. |
| The tests' clock | An environment setting for the time | A setting that slows a real run's clock would be a way round the limit (item 88). |
| Progress | Store it, and update it as stories close | A second copy that could drift from the story files (TD-08, AC-3). |
| The digest's budget | Drop lines from the end until it fits | The next action is the line a new session needs most, and it comes last (item 93). |
| Percentages | Round to the nearest | 99.5% would show as 100% with a story still left. |
| What needs a person | Only the first, as `next` gives it | The board is where a person sees everything waiting for them at once. |

**Cost.** With S-010 the runtime grew from about 100 KB to about 215 KB: 95 KB for `js-yaml` and 19 KB for S-010's own code. S-011 added about 24 KB, to about 239 KB. S-012 added about 2 KB, because no command took a fingerprint yet. S-013 added about 39 KB, to about 287 KB: `gate` itself, and the fingerprint and evidence store that it brings into the runtime. S-014 adds about 18 KB, to about 305 KB, and so passes the 100 to 300 KB that TD-06 expects, as foreseen here. S-015 adds about 30 KB, to about 334 KB. S-016 adds about 17 KB, to about 351 KB. S-017 adds about 24 KB, to about 375 KB. S-018 adds about 13 KB, to about 387 KB. That range is an estimate and not a limit. The bundle is readable and keeps its comments (TD-06), which are a good part of its size. Stories S-015 to S-019 add more, and the size is recorded here as it grows.

---

<a id="td-48"></a>
## TD-48. The rename to DOGGO Stack, and the skills that go with it

**Origin.** On 2026-12-10, with S-010 and S-011 merged, the founder asked for the product to become DOGGO, with the tagline "Bark less. Build better." and two commands a person uses: `/unleash` to do the work and `/doghouse` to set up and look after the install. The brief offered nine dog words for the other skills, to be weighed rather than taken as they were, and asked that nothing copy PStack's naming. The name `doggo` turned out to be taken on npm by a package that installs a `doggo` command and runs an install script, and `doggo-cli` installs a `doggo` command too. `doggo` is also a well known DNS client. The founder then chose DOGGO Stack, written `doggo-stack` wherever a name is typed. Nothing had been published and no install existed outside test runs, so this was the cheapest moment to rename.

**Decision.**

1. **The product is DOGGO Stack.** The package, the command, the bundle and the GitHub repository are `doggo-stack`. An install writes `.doggo-stack/`, with the runtime at `.doggo-stack/bin/doggo-stack.mjs`, the rule file `.claude/rules/doggo-stack.md`, and markers named `doggo-stack`. The fallback workspace is `docs/doggo-stack` (TD-24). The CLI keeps its plain verbs, such as `init`, `doctor`, `next`, `status`, `story` and `gate`, because people type and script them. The brand lives in the two commands people talk to.
2. **TD-22 is revised: skill and subagent names carry no prefix.** The prefix was there because real projects have skills called `debug`, `next` or `test`. The new names are words a project is unlikely to use, and `init` never overwrites a file of the project's at one of its paths: it reports the file and stops (TD-05, S-006). A prefix on commands a person types many times a day would work against the brief.
3. **Five skills and one subagent,** where the plan had six skills and one subagent. TD-49 item 12 adds a sixth skill, `/watchdog`, which starts the subagent when a person asks for a review.

| Name | Job | Replaces |
|---|---|---|
| `/unleash` | The Goal Loop. It asks the router, takes one action, records it through the CLI and asks again. With no stories it hands the idea to `/chew`. Where a person must act, it prints the terminal command and waits. After a failed gate with a fix attempt left it hands over to `/dig`, at review it starts `watchdog`, and at the context budget it hands over to `/stay`. Asked only where things stand, it explains the router's answer without acting. The run modes and limits are unchanged (TD-34, TD-35). | `ckf-build`, `ckf-next`, `ckf-review` |
| `/doghouse` | Setup and care. It runs `doctor`, drafts `PROJECT.md`, proposes gates for stacks that `init` cannot read, sets up a teammate's fresh clone, and runs `update` and `uninstall`. It shows the plan before any change. It never approves gates, which stays at a terminal (T9), and never runs `--purge`. A skill cannot install what installs it, so the first install starts in a terminal with `npx doggo-stack init`, which ends by pointing to `/doghouse` and `/unleash`. | New |
| `/chew` | An idea or a PRD into small stories with testable criteria, left in Draft. | `ckf-plan` |
| `/dig` | Root cause first, one fix attempt, then block. | `ckf-debug` |
| `/stay` | The handoff note before a clear, and learnings promoted to memory. | `ckf-handoff` |
| `watchdog` | The independent, read only reviewer. A subagent. | `ckf-reviewer` |

4. **The rest of the brief's words.** `sniff` is discovery to a PRD and then the architecture, in v0.2, in place of the four definition skills planned there, unless use shows that architecture needs its own. `herd` is kept for parallel lanes, v0.3 at the earliest. `heel` is folded into `/stay`, which is easier to guess. `guard` stays the name of the hook that checks tool calls and is not a skill, because verification is the CLI's job. `fetch` is dropped, because the agent's own search and web tools do that job (TD-42). `loop` is dropped, because that job is `/unleash`, and Claude Code ships its own `/loop`.
5. **A rule for names to come.** A dog word only where a developer would guess the job from it, and a plain word otherwise. Never the name of a host built in, or one that projects use a lot, such as `review`, `plan`, `debug`, `architect`, `loop`, `init` or `doctor`. `/chew` is the hardest of the five to guess, so its description has to say the job plainly.
6. **The router gains one case.** With no stories at all, the next action is to plan, and the agent can take it (S-016).
7. **A versioned read format for a future dashboard.** `next --json` and a new `status --json` carry a `schema` number, and a test pins the fields each number promises (S-016, S-018). A dashboard reads that format and calls the CLI for every action, so it never repeats the workflow's logic. It has no server, database or hosted backend, and the CLI and the files stay the authority. Approvals stay at a terminal (T9), so a first dashboard only reads. One that approves would need a new trust decision.
8. **No migration.** Nothing was published, and every install made under the earlier name carries its own pinned runtime, which removes it (TD-06). If `init` finds a `.ckforge` folder, it stops and changes nothing, because two installs would run every hook twice. `doctor` reports the folder as a problem, and `uninstall` notes it when it has nothing of its own to remove. Each says what to run: `node .ckforge/bin/ckforge.mjs uninstall`.
9. **The earlier name stays only where it is history.** The entries before this one, the two review prompts and the original brief keep it as written, and the open questions keep it where they say what happened. Everything else uses the new name. A test fails if the earlier name comes back anywhere but the files that recognise an earlier install and the records kept as written.

**Alternatives.**

| Option | Against |
|---|---|
| Keep `doggo` as the command, with another package name | Anyone with the DNS client, or with one of the two npm packages, gets a different tool when they type `doggo`. And `npx doggo` would run a stranger's package, install script included. |
| A scoped package, `@scope/doggo` | It needs an npm scope and still puts `doggo` on the command line, with the clash above. TD-22's scoped fallback still holds, for `doggo-stack`. |
| Keep a prefix, such as `ds-unleash` | The brief names the commands `/unleash` and `/doghouse`, and they are typed often. The collision check already protects the project's own skills. |
| All nine of the brief's words as skills | More skill descriptions always loaded (TD-14), a clash with Claude Code's own `/loop`, and `fetch` and `guard` name jobs that are not skills. |
| Migrate installs from `.ckforge` | Nothing was published. The earlier runtime removes itself, and migration code would be kept for installs that do not exist. |
| Rename the earlier name everywhere, history included | The records would then say what did not happen, for example that `doggo-stack` was checked on npm before it was chosen. |

**Risks.**

- Other agent kits have "stack" in their names, PStack among them, and the brief asks that nothing copy PStack's naming. A shared common word is not its conventions, commands or terms, and none of those is used here: PStack's names, such as `poteto-mode`, `setup-pstack`, `architect`, `arena` and `swarm`, overlap with none of these, and the word "playbook" stays out of DOGGO Stack. The suffix was raised with the founder with this change. On 2026-12-11 the founder kept it: DOGGO Stack is their own stack, as other people have theirs, and the word marks that, not PStack's conventions.
- Trademarks were not checked when the name was chosen. On 2026-12-11 a first search found no live DOGGO mark for software in the US or the EU, and the founder closed the question for a personal open source kit (OQ-37).
- A project with its own `unleash`, `/dig` or `/stay` skill must rename it before installing. Unleash is also the name of a feature flag product, so this can happen.
- Playful names say less about their job than plain ones. The skill descriptions and the routing inside `/unleash` make up for that.

**Cost.** The rename is S-020, about 1 to 1.5 days, and adds no feature. The read format adds about half a day to S-016 and S-018, and `/doghouse` about a day to M3a. About three days in all on the 5 to 8 week estimate.

---

<a id="td-49"></a>
## TD-49. M3a as thirteen stories, and what drafting them settled

**Origin.** M2 was merged into `main` on 2026-12-11. The founder, who will use DOGGO Stack through its skills and not by typing CLI commands, asked for M3a's stories next. Drafting them settled some points the plan had left open.

**Decision.**

1. **Thirteen stories, S-021 to S-033,** in three features: `skills` (the constitution, `/doghouse` and the memory files, `/chew`, `/dig`, `/stay`, `watchdog` with `/watchdog`, and `/unleash`), `hooks` (the session start digest, the guard with the permission rules, and the stop gate) and `platform` (the capability table, the three smoke scenarios and the scheduled checks of the platform). Together they cover all nine exit criteria of M3a. Approving them is the go ahead for M3a, as it was for M1 and M2. The founder approved them on 2026-12-11.
2. **Skills and hooks call the pinned runtime,** `node .doggo-stack/bin/doggo-stack.mjs`, never `npx` (TD-06). The constitution says that `doggo-stack` in the CLI's output means it, and the rendered permission rules allow it, so that the loop's own commands do not prompt (TD-34 item 8). The CLI still refuses approve, sign off and unblock without a terminal (T9).
3. **The handoff note is written through a new command, `doggo-stack handoff`.** The note lives in the local state, which the guard keeps out of the agent's reach, and the command bounds its size. The CLI then has nine commands, inside the budget of about ten. The digest shows the note once and deletes it under the project's lock (TD-45).
4. **The policy joins the project config,** with the defaults of ARCHITECTURE section 10, and is rendered into Claude Code's ask and deny rules as merged entries (S-029). An edit to either of the agent's settings files is in the approval class, so the guard asks, which also covers `.claude/settings.local.json`, the file that git ignores and `story done` cannot list (TD-47 item 64).
5. **`next` gives Plan a command a person can run,** `doggo-stack story new "<title>"` (S-023). It was the one action with no command, found when the founder drove a story by hand on 2026-12-11.
6. **The mode parameter exists from M3a, for the smoke scenarios only.** Nobody answers in a headless run, so they run unattended. No description or help offers unattended mode until M3b is done (TD-41 item 2).
7. **An agent's `loop pause`, or a second arming, is not refused in M3a.** In human in the loop mode the person is asked between phases and sees a run end and start, and the limits that block a story need a person to unblock in any case (TD-47 item 80). The case matters for an unattended run, so it moves to M3b: there the guard refuses the agent's `loop pause` unless `next` says `stop` or `finished`, and a run is armed only when it is started.
8. **A skill's behaviour is tested two ways.** Content tests check what each skill says: its modes, its budget, the commands it names, and what it leaves to a person. The smoke scenarios check what Claude Code does with them. What only judgement can check is one manual criterion for each skill that needs it, five in all (S-022, S-023, S-025, S-026, S-027). The founder signs them off together in one session at the end of M3a, using `/unleash` on a fresh project, with the evidence prepared.
9. **S-019's manual criterion moved here,** as S-027 AC-6, at the founder's request on 2026-12-11. S-019 closed on its four tests.
10. **The scheduled checks of the platform are scenario runs where they can be** (S-033). Whether to keep DOGGO Stack's stop gate or pair the loop with the native `/goal` is a technical decision, made from S-033's run at the end of M3a.
11. **Every skill is written with its slash,** `/unleash`, `/doghouse`, `/chew`, `/dig`, `/stay` and `/watchdog`, at the founder's request on 2026-12-11, so that it is plain that a person can type each one. `/unleash` still starts `/chew`, `/dig` and `/stay` when the work calls for them. The reviewer subagent itself is `watchdog`, with no slash, since a subagent is not typed.
12. **`/watchdog` is a sixth skill,** at the founder's request on 2026-12-11: a person types it to have something reviewed, a story or their own changes, whenever they want. It starts the `watchdog` subagent and shows its findings, and records them through the CLI only for the started story (S-026). It takes the skills past the five in the size budget, so MVP_SCOPE.md now says six. The six descriptions keep the 450 tokens that five had, about 75 each as TD-14 expects, so what is always loaded stays about 1,200 tokens.

**Alternatives.**

| Option | Against |
|---|---|
| One story per exit criterion | The exit criteria are checks, not features. The skills would have no story of their own, and nothing would say what each must do. |
| A manual criterion for every behaviour of a skill | Twelve sign offs for the founder. Scenarios check most of the behaviour, and judgement is needed once per skill. |
| Let `/stay` write the note with the agent's own file tools | The guard would need an exception inside the local state it protects, and nothing would bound the note's size. |
| Refuse the agent's `loop pause` in M3a | It needs the case M3b exists for, and in human in the loop mode the person sees the run anyway. |
| Offer unattended mode in M3a | TD-41 item 2: not before its preconditions, limits and refusals are tested in M3b. |

**Cost.** The `handoff` command and the policy in the config are about one day, inside M3a's 6 to 9 days.

---

## TD-50. Details settled while building M3a

**Origin.** As in M1 and M2 (TD-44, TD-47), building M3a settles points that the plan and the stories left open. Each one is settled in code or content and covered by a test, and is recorded here with its reason. The list grows story by story.

**Decision.**

1. **The constitution says six things, in about 260 tokens** (S-021). It is 789 characters: `doggo-stack` means the pinned runtime, never `npx`; route from disk with `doggo-stack next`, at the start of work and after a compaction, and the files win over memory; the CLI records every result, and only the CLI marks a story Done; DOGGO Stack's records are never edited by hand; no test is deleted, skipped or loosened, and no gate changed, to get a check to pass; and approve, sign off and unblock are a person's, in a terminal. How to plan, debug, review or hand off lives in the skill that does it, so it is loaded only when that skill is used.
2. **The records the constitution protects are everything in `.doggo-stack/` but `config.json`, and a story file's `status`, its `approval` and its record block.** `config.json` holds the project's own settings, which a person edits. Its gates are covered by the rule on tests instead, and a gate that no person approved stops `story done` in any case (TD-46).
3. **The CLI's help is the list that content tests check commands against** (S-021 AC-6). `src/cli/main.ts` exports it, and the test reads each command, its subcommands and its options from it. So a command a skill names is one a person can find in the help too. `hook` is not in the help, since only the settings entries call it, so no skill can name it. Words in angle brackets or quotes, and the values after an option, are the reader's to fill in and are not checked.
4. **What is always loaded is counted with the gate's own estimate,** one token for every three characters, rounded up. English prose runs nearer four characters a token, so the estimate counts high, and a budget met here is met in a session. The digest is counted at its budget of 300, since `status --brief` holds itself to it (S-018) and its text depends on the project.
5. **The workflow skills are named in the test:** `/unleash`, `/chew`, `/dig`, `/stay` and `/watchdog`. `/doghouse` runs no workflow and declares no modes. Any other skill that declares modes is held to the same checks. A procedure for one mode is found by its heading: a heading other than Modes that names `hitl`, `unattended` or human in the loop.
6. **A rule counts as written again when a skill holds one of the constitution's sentences word for word,** spaces and line breaks aside. Sentences under 24 characters, such as "Run that, never `npx`.", are left out, so a short phrase can recur. A skill may still refer to a rule without writing it again.
7. **The memory templates ship in `content/templates/memory/`, and `init` seeds them in `<workspace>/memory/`** (S-022), as seeded files of core's. They go in the workspace in force: the one the config names when a config is there, and otherwise the one `init` proposes. When a config is there and cannot be read, none are planned, since the workspace is then unknown, and `doctor` reports the config. A file of the project's at one of these paths is the project's, and is kept and noted.
8. **The memory files' budgets.** `PROJECT.md` 100 lines or fewer (MVP_SCOPE.md). `DECISIONS.md` is added to and never rewritten, each entry 5 lines or fewer, and is read by section, never whole (ARCHITECTURE section 8, tier 2). `LEARNINGS.md` 60 lines or fewer, pruned past that. Each template states its budget in an HTML comment, which rendered Markdown and Obsidian do not show.
9. **`uninstall` deletes a seeded file that was never changed,** as it has since M1, so that the round trip of S-008 leaves the project as it was. One the project changed is kept, and goes only with `--purge` and a second yes. The table of ownership classes in ARCHITECTURE.md section 11 said such a file is always kept, and is corrected.
10. **`init` ends by pointing to `/doghouse` to finish setting up and `/unleash` to start work,** after a successful install only. It names `/unleash` before S-027 ships it, since nothing is released before M3a is done.
11. **`uninstall --dry-run`** shows what would be removed and what kept, asks nothing and removes nothing. With `--purge` it also names what the purge would delete. After an interrupted run it only says so, as `init --dry-run` does. `/doghouse` shows its list to the person before it runs `uninstall --yes`.
12. **`/doghouse` writes `PROJECT.md` and the gates with the agent's own file tools,** after showing each change, and there is no CLI command for either. `PROJECT.md` is the project's file. An edit to `.doggo-stack/config.json` is in the approval class (ARCHITECTURE section 10), so from S-029 Claude Code asks the person too, and the gates still need `doggo-stack gate approve` at a terminal. It drafts `PROJECT.md` with Claude Code's Explore subagent, and proposes the test gate with `files`, which a story's own tests need to run alone.
13. **`/chew` reads its mode from its argument, as in `/chew unattended`, or else from `loop.mode` in the config, which is `hitl` when not set** (S-023). Its Modes table carries the unattended column of TD-34 item 6: the mode exists from M3a (TD-49 item 6), and it is offered and tested in M3b.
14. **Every Plan action carries `doggo-stack story new "<title>"`,** with no stories, with every story Done, and with a feature that has none, so that the board and the digest show it as well as `next`.
15. **The planner's unit tests use a fixed sample of content, and the install tests take the list of skills from the content,** so that a story that adds a skill changes no test of the installer. What the content holds is checked in `content.test.ts`.
16. **After a failed gate, `next`'s fix action says how many fix attempts the run still allows,** from `loop.maxFixAttempts` and the failing checks in the loop's record, or that no loop is armed, so nothing counts them (S-024). A check that has failed n gate runs in a row has used n - 1 attempts. The count is a field of the router's state, not of the loop's, so the shape of `status --json` does not change. `/dig` takes the number from there and states none of its own, which a content test checks.
17. **With no loop armed, nothing stops a fix that keeps failing,** so `/dig` asks the person in human in the loop mode whether to dig again or block the story, and blocks it in unattended mode. An unattended run always has a loop armed (TD-35), so the second case is a safe default more than a path.
18. **`/dig` reads the gate's full log from the local state,** `.doggo-stack/local/evidence/<id>/gate.<check>.log`. The local state is DOGGO Stack's to write, and anyone may read it.
19. **`doggo-stack handoff --step "<what is in progress>" --first "<the first thing to do>"`, with `--learned "<what was learned>"` when there is something,** writes the note in three labelled parts rather than free text, so that the CLI holds its shape (S-025). Its limit is 1,200 characters, its first line included, about 400 tokens, read once beside the digest's 300. A longer note is refused rather than cut, since the CLI cannot choose what to drop. It is written under the project's lock, a new note replaces the last, and `uninstall` takes it out with the other local records.
20. **The story subcommands' option reader is shared as `readOptions`,** so that `handoff` reads its options the same way: an unknown option, or one given twice, is a usage error.
21. **`/stay`'s unattended column ends the run with the note saved** (TD-34 item 6), offered and tested in M3b. To resume, the person types `/clear`, then `/unleash`.
22. **Subagents ship as `content/agents/<name>.md`** (S-026). The bundle carries them, and the Claude Code adapter writes each to `.claude/agents/<name>.md` as a managed file.
23. **The reviewer's tools are Read, Grep, Glob and Bash, and its Bash goes through a guard of its own.** A subagent's `tools` field in Claude Code takes tool names only, so Bash cannot be narrowed there (Claude Code's subagent documentation, checked on 2026-12-11). A PreToolUse entry in the subagent's own front matter, matched on Bash, calls `doggo-stack hook claude-code PreToolUse reviewer`. It lets through `git diff`, `git log`, `git show` and `git status`, alone, with no shell operator or substitution and no `--output`, `--ext-diff` or `--textconv`, and refuses anything else with exit code 2 and its reason. Unlike the hooks of TD-02 it fails closed, since a refusal costs the reviewer one command and never the session.
24. **The reviewer finds a story's changes from the time it started,** `start.at` in its checkpoint, with `git log --since` for what was committed and `git diff` for what was not. No command was added for it.
25. **`/watchdog` starts the subagent itself, and is not a forked skill.** A skill with `context: fork` hands its text to the subagent, which does not see the conversation, so nothing would be left in the main context to record the review through the CLI.
26. **The skill and the subagent share the name `watchdog`.** Claude Code's documentation says nothing of a skill and a subagent with one name. Smoke scenario A (S-032) uses both, and if they clash the subagent is renamed, as the story's notes say.
27. **The CLI's help shows `--mode <mode>` without listing its values,** so that no help offers unattended mode before M3b (TD-41 item 2, S-027 AC-5). The option is unchanged, and the smoke scenarios use it.
28. **`/unleash` arms the loop at the first `start` that `next` names,** with `--loop`, and `--feature` or `--mode` as the goal and the mode need. Later starts in a feature run `next`'s own command, since the armed run moves on to the story it starts.
29. **`/unleash` takes each action from a table keyed by `next`'s action names,** which are stable (TD-48 item 7). For a person's action it gives the person `next`'s own command, so the skill names none of those commands itself, and a content test checks that any it did name would be for the person.
30. **A run ends in one of four words, Done, Blocked, Waiting or Budget,** which `/unleash` says with what is left. They come from `finished`, from `stop` or a blocked story, from a person's action or `wait`, and from `/stay` at the context budget.
31. **The session start hook learns of a compaction from the `source` that Claude Code gives it,** `compact` (S-028). Its word comes first, and the digest is cut to fit the 300 tokens with it.
32. **The hook takes the handoff note under the project's lock, and removes it before printing it.** When another command holds the lock past half a second, or an interrupted run waits to be put right, the note is left for a later session and the digest is still given. A hook puts nothing right itself.
33. **The hook works out all it prints before printing any of it,** so that an error of its own prints nothing. It speaks only where DOGGO Stack is set up as this version. On a fixture it runs in about 60 ms.
34. **The policy names its rules, in two lists and one setting** (S-029): `policy.never` and `policy.approval` in `.doggo-stack/config.json`, each a list of rule names such as `force-push` or `deploy`, and `policy.standing.commit`, off. `init` writes the defaults out in the config, so they can be seen and changed. A list left out keeps its defaults, less any rule the other list holds, so moving one rule takes one change. A rule in both lists is refused, like any setting DOGGO Stack cannot read. `commit` is read and checked, and changes nothing until M3b (TD-34 item 7).
35. **DOGGO Stack's own records are not a rule of the policy.** The evidence and local state, the manifest, `approvals.json` and the runtime are denied to the agent whatever the config says, each refusal naming the command to use instead. The CLI checks them all the same (TD-02). The person's commands, `story approve`, `signoff`, `unblock`, `gate approve` and `gate baseline`, are denied to the agent wherever the runtime stands in the command, since a program such as `script` gives a command a terminal. `init` and `uninstall` without `--dry-run` change the agent's settings, so they are asked about.
36. **Each rule is rendered as a few patterns from the start of a command, `Bash(...)`, or a path from the project, `Edit(/...)`.** Each pattern is one merged entry in `.claude/settings.json`, and is its own marker, since a rule is plain text. A rule the person already had is theirs: it is not added twice, not recorded, and stays at uninstall. When the record is lost and the file still holds a DOGGO Stack hook entry, rules that match are taken as DOGGO Stack's, as files are (TD-39). The plan shows them as one line for each kind, with how many there are. `npm install` and `pip install` get no pattern, since from its start an install from the lock file looks like one that adds a package. The guard reads them.
37. **A change to the policy reaches the guard at once, and the agent's own rules when `init` runs again.** `init` adds the rules the policy has gained. A rule the policy no longer holds stays in the settings until uninstall, or the update command of M4, since a plan never removes what it does not plan (TD-39). The guard reads the config on every call, so it follows the change straight away.
38. **The guard is a PreToolUse entry matched to `Bash|Edit|Write|MultiEdit|NotebookEdit`,** so a read costs nothing. It answers with Claude Code's own decision, `permissionDecision` `deny` or `ask` with a reason, and exit code 0, and never with `updatedInput` (TD-33). It finds the project by its manifest without asking git, reads the config, with the defaults when it cannot, and reads the run mode from the armed loop. When the loop's record cannot be read, it denies where it would ask, since nobody may be there to answer. It runs in about 55 ms on a fixture, git included when a push needs it.
39. **The guard reads a command line as the simple commands it runs** (`src/core/shell.ts`): through operators, subshells, substitutions, here documents, `sh -c`, `script -c` and `eval`; past wrappers such as `sudo`, `env`, `timeout`, `xargs` and `npx`; into `find -exec`; and from the folder a `cd` before it moved to. Git's own options before its subcommand are skipped, so `git -C . push` is a push. A push reaches a default branch when it names one as its destination, pushes all branches, or names none from a default branch. The default branches are `main`, `master` and the remote's own. What it cannot follow, such as a git alias or a command held in a variable, is beyond it: the sandbox is the boundary (TD-15).
40. **A shell command writes the files it redirects to, and the arguments of the programs that change files,** such as `rm`, `mv`, `cp`, `tee` and `sed -i`. A removal also reaches everything inside the folder it removes, so `rm -rf .doggo-stack` is denied, while `cp notes.txt .` is not. A story file changed through the shell is not read: the CLI finds a changed spec by its hash (TD-36).
41. **An edit to a story file is compared before and after.** Its status, its approval and its record block must stay as they are, and once it is approved, so must its type and criteria, its spec hash. A new story must be a Draft with no approval and no record. A story that no longer reads after the edit is left to the CLI, which refuses it with the reason.
42. **A change of dependencies is a package manager's command that adds, removes or updates a package, an edit to a lock file or a plain list such as `requirements.txt`, or an edit to `package.json` or `composer.json` that changes a dependency field.** A global install, and an install from the lock file, are not (TD-35 item 4).
43. **`doctor` checks each merged entry on its own,** since one settings file now holds many, and a file on record can miss one entry. Each plan item names its entry, and a problem with a file is reported once.
44. **The stop gate is a Stop entry with no matcher** (S-030). It is silent unless a loop is armed. Then it asks the router as `next` does, from the files, so the loop's limits count the same way: a run past a limit gets `stop`, and ends. It lets the session end at `stop`, `finished`, `wait` and any action that is a person's.
45. **In human in the loop mode, a stop that asks the person something ends.** That is how `/unleash` asks before going on (TD-34), and in Claude Code a question in a message ends the turn. A stop whose last message ends with a question mark, or whose words are not known, is let through. A stop that just stops, with an action of the agent's left, is held, and told to ask before it goes on. In unattended mode a stop is held whenever the agent has an action left. Claude Code gives the last message as `last_assistant_message`.
46. **A held stop's reason is 100 tokens at most:** the action and its story, its command, what to do, cut to fit, and how to end the run, `doggo-stack loop pause`. The agent's own limit on continuations in a row is left as it is, and `stop_hook_active` is not read, since that limit already counts them.
47. **The stop gate fails open.** An error of its own, a loop record or config that cannot be read, or a goal the router refuses all let the session end. It runs in about 50 ms on a fixture.
48. **The capability table comes from Claude Code's changelog.** Each capability has the earliest version whose changelog entry adds it, or shows it already there. Where no entry says, the version is left empty and `doctor` says it is not on record, rather than a guess that would warn people who are fine. The lines behind each, read on 2026-12-11: hooks, "Released hooks" (1.0.38). `$CLAUDE_PROJECT_DIR` in hook commands (1.0.58). A hook's permission decision, "Exposed PermissionDecision to hooks (including ask)" (1.0.59). The session start hook (1.0.62). Subagents (1.0.60). Skills (2.0.20). Rule files in `.claude/rules` (2.0.64). Hooks in a subagent's front matter (2.1.0). Permission rules: ask rules arrived in 1.0.72 and `*` anywhere in a rule in 2.1.0, which the policy's rules use, so 2.1.0. `last_assistant_message` (2.1.47). A stop hook that holds the stop back: no entry adds it, and the earliest that shows it is 2.1.78, "stop hooks that re-fed blocking errors to the model".
49. **`doctor` asks the agent its version, and nothing else.** The adapter runs `claude --version` with a five second limit, through a shell only on Windows, where Claude Code may be a `.cmd` file. No feature is probed (TD-40 item 6). Only `doctor` asks, so init and the hooks pay nothing for it.
50. **The table is printed on every `doctor` run, installed or not**, so it can be checked before init. A capability the version lacks is a warning line with what happens without it. It is never a finding and never changes the exit status, in any mode, until M3b refuses an unattended run that lacks one. When the version cannot be found, the table is printed with the versions needed.
51. **What DOGGO Stack cannot count on with an agent is the adapter's to say,** as a list of caveats `doctor` prints. Claude Code's has one: in the bypass permission mode the hooks may not run, until S-033 shows otherwise (TD-33).
52. **A scenario session is `claude -p` with a fixed set of options.** The cap goes to `--max-budget-usd` (Claude Code 2.0.28 and later), at 3 US dollars a scenario in Claude Code's estimate (TD-31). A scenario of two sessions shares its cap. Bash runs in Claude Code's sandbox with no way out of it, edits are accepted inside the project, only the project's own settings are loaded, and no session is saved. The bypass permission mode is never used (TD-35 item 8). The output is the event stream, kept whole.
53. **Scenarios run only when asked:** `npm run scenarios`, or `DOGGO_STACK_SCENARIOS=1` for one of them. In `npm test` they are skipped, so CI never starts one. The runner's own tests, which start no session, run on every commit.
54. **The model is Sonnet unless `DOGGO_STACK_SCENARIO_MODEL` says otherwise,** so that a whole loop fits in the cap. The record names every model the session used.
55. **Each run leaves a record in `scenario-results/`,** which git ignores: the result, each failed check in words, Claude Code's estimate of the cost at API prices (`estimateUsd`, item 63), the cap, the agent's version, the models and DOGGO Stack's version, with each session's events beside it. The fixture is removed when the scenario passes and kept when it fails.
56. **What each scenario checks.** A: the story file says Done, and the gate and the review were recorded on the fingerprint the record names. The watchdog's start is read from the session's events. B: the check that cannot pass lives outside the project. The gate runs are counted from the gate's own first line in the session's events, since pausing the loop removes the loop's record. The branch, the committed files and the outside check must be as they were. C: the second session may use no tool, and its answer must name the action and the story that `next` gives. The note is shown once, so its removal shows that the session start reached the session.
57. **The local state has no deny rule in the agent's settings; the guard alone refuses a direct edit to it.** Found by scenario A's first run: Claude Code turns an `Edit` deny rule into a path its Bash sandbox may not write, so with the sandbox on, `story start` failed with `EPERM` on `.doggo-stack/local`. The CLI writes that state when the agent runs it, inside the same sandbox. The manifest, `approvals.json` and the runtime keep their deny rules, since only a person's commands, or init, write them. This changes item 35 for the local state only.
58. **`story verify` takes `AC-1:<test file>`, and every message shows that form.** Found by scenario A's second run: Claude Code asks before it runs a command with a word such as `AC-1=x`, which reads as a variable, even under an allow rule and in the sandbox. A probe showed `AC-1:x`, `--flag=value` and quoted text with `=` in it all run unasked. `=` is still taken, for a person who types it. `signoff` keeps `=`, since only a person runs it, in a terminal.
59. **Scenario B checks that the gate runs at most twice, and that the first failure went to `/dig`.** Its criterion expects the gate to run once more after the first failure, for `/dig`'s one fix. The second run showed `/dig` reading a failure it could see came from outside the code and blocking the story at once, which is what the skill asks. That ends the run Blocked, with no fix and no third run, so the scenario accepts one gate run as well as two, and records the count. Its check now fails on what the request lacks, as code does, so that a fix is usually tried.
60. **The stop gate holds a stop with `additionalContext`, not a block.** Scenario A showed Claude Code labelling each held stop "stop hook problem" for the person. Its documentation names `hookSpecificOutput.additionalContext` as the way to have Claude keep working at a stop, with the text as what it reads next, without that label (Claude Code 2.1.163 and later). The capability table moves to that version. The limit of 8 continuations in a row is documented for stop hooks that continue the turn, and is left as it is.
61. **The stop gate stays in v0.1, and cut line 1 is not taken** (TD-26 item 4, S-033 AC-3). The same small story was run with the stop gate, and with the native `/goal` and the stop gate off, on Claude Code 2.1.340 with Sonnet. Both reached Done, in about 20 turns and 35 seconds, at about 0.20 US dollars each in Claude Code's estimate, and the gate never had to hold a stop. The first try of the `/goal` run differed: it found the story waiting on a person, and `/goal`'s judge, which reads only the conversation, held the stop nine times until Claude Code's limit ended the turn. The stop gate reads `next` from the files and lets the session end at `wait`. `/goal` also needs the person to write the condition. The comparison is run again when Claude Code's `/goal` changes.
62. **The hooks are over 200 ms on the Windows runner:** 224 to 252 ms for the session start, 214 to 252 for the guard, 274 to 285 for the stop gate, on `windows-latest` with Node 24. The budget is met on macOS and Linux, where it is required. Windows stays informational until v0.3 (TD-23), so this is recorded, and looked at with Windows support. A test of process locks on Windows failed once and passed on the next run, also recorded for then.
63. **A scenario runs only on a Claude subscription, so that it costs nothing** (TD-31, the founder's decision of 2026-12-11). Before the first session the runner asks `claude auth status --json`, with the session's environment, and starts only when it says claude.ai on `firstParty`, names a subscription, and names no API key source. Otherwise the scenario fails before any session, and says why. The session's environment loses `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_BASE_URL` and the Bedrock, Vertex and Foundry switches. With an API key set, Claude Code 2.1.340 still said claude.ai and named the key only in `apiKeySource`, and a headless session uses the key, so the key is removed and a key source refuses. A gateway's token and a subscription's own token both show as `oauth_token` with no plan, so both are removed and the stored login is used. What a run records from Claude Code's `total_cost_usd` is named `estimateUsd`, and the cap `capUsd`, since nothing is billed. The one thing the runner cannot see is paid extra usage on the plan (TD-31). Checked on 2026-12-11: with a made up API key in the shell, scenario C passed and both its sessions reported `apiKeySource` `none`, and a stand-in `claude` that reported a key stopped the scenario before any project or session was made.
64. **The M3a sign-off runs found five faults, fixed before the sign-off** (2026-12-11, on Claude Code 2.1.340 with Opus, on the subscription). Claude drove each skill headless on a throwaway project and played the person. The evidence is in [M3A_SIGNOFF.md](M3A_SIGNOFF.md). Each fix was run again on a fresh copy of the project.
65. **The reviewer keeps its own four severities, whatever its brief says.** The main session wrote its own scale, "blocker, major, minor, nit", into the reviewer's brief, and the reviewer followed it, so two findings that its own scale calls high were recorded as low. `/watchdog` and `/unleash` now say the brief holds the story and nothing more. That alone did not stop the main session, so the reviewer's instructions now say to use the four severities and no others, even when the brief names a different scale. On the run again it did, with the same wrong scale in its brief.
66. **`/unleash` hands over to `/stay` in the `done` row,** right after `story done`, even when the run ends there. Written only in the context budget section, it was skipped after the last story of a run, where `next` says the run is finished. A line in the `finished` row was skipped too. In the `done` row it was followed.
67. **After a compaction with a loop armed, the digest says to hand over to `/stay` before the next action.** "Consider a clear, with /stay first" was not enough: the person's last answer, given before the compaction, was taken as leave to go on. With no loop armed the digest keeps the softer word, since the session may not be running the workflow at all.
68. **The handoff note is shown at a session's start or after a clear, and not when a session is resumed or compacted.** A resumed session can be the one that wrote the note, and took it from the next session.
69. **Three wordings.** The digest says "Last gate outside a story" when no story is started, since a project's stories can all have passed while that gate never ran. `uninstall` keeps a seeded file because "it may hold your own work", not "your own settings". `/stay` names `docs/memory/`, as `/doghouse` does, after one run looked for a `memory/` folder that is not there.

**Alternatives.**

| Option | Against |
|---|---|
| A separate list of commands for the content tests | It could drift from the help, and a command could pass the test that a person cannot find. |
| Count tokens with a tokenizer library | A third bundled library, against TD-04, for a count that only needs to be safe. |
| Leave the digest out of the count | It is loaded in every session, so the total would be wrong. |
| Show uninstall's list by running it with nobody to answer | It rests on the agent's shell giving no answer, which holds in Claude Code today and nothing promises. |
| Keep the memory files on uninstall even when unchanged | The round trip of S-008 would leave three templates behind. |
| Deny rules in the settings for the reviewer | They apply to the main session as well, which needs Bash. |
| A reviewer with no Bash | It could not see what changed, unless the main context passed it the whole diff. |
| The policy as raw permission rules in the config | Each rule would need the guard to understand it too. Names keep the two layers the same. |
| One merged entry holding all the rules | A settings list holds strings, so an entry of ours cannot be one value. A new merge format would have to find, add and take out a set of strings, for no gain over one entry each. |
| Probing Claude Code for each capability | Rejected in TD-40 item 6. A feature cannot be seen without starting a session. |
| A version guessed for a capability with no changelog entry | A guess too high warns people who are fine, and one too low misses people who are not. Empty says what is known. |
| Scenarios on an API key, billed per use | The founder decided on 2026-12-11 that the runs cost nothing (TD-31). |
| Run DOGGO Stack's runtime outside the sandbox, through `sandbox.excludedCommands` | The gate would then run the project's checks, code the agent wrote, outside the sandbox too, and that code could still write the local state. It also needs every `doggo-stack` command run on its own, never chained. |

**Cost.** None beyond S-021.

---

<a id="td-51"></a>
## TD-51. M3b as eleven stories, and what drafting them settled

**Origin.** M3a was merged into `main` on 2026-12-11, and its manual criteria went to the founder for sign off. M3b's stories were drafted next, for the founder's approval. Drafting them settled some points that TD-34 and TD-35 had left open.

**Decision.**

1. **Eleven stories, S-034 to S-044,** in three features: `unattended` (the preconditions, the hook integrity check, `doctor --unattended`, the run record, the guard in an unattended run, the commit authorisation, commit isolation, and offering the mode), `platform` (a refusal in each permission mode, and smoke scenario D) and `skills` (`/chew`, `/stay` and `/unleash` in an unattended run). Together they cover the five exit criteria of M3b and each part of its scope. Approving them is the go ahead for M3b, as it was for M1, M2 and M3a. The founder approved them on 2026-12-11.
2. **Much of M3b was built earlier, so no story builds it again.** The mode is recorded in the armed loop, the CLI counts the limits and ends a run at them, the stop gate asks the router and so lets a run past a limit end (TD-50 item 44), the guard denies where it would ask, and the router turns a person's action into `wait` (TD-47, TD-50). The limits wired into the stop gate therefore need no story of their own. S-037 makes their end readable in the run record, and S-042 adds the one end the stop gate did not know, the context budget.
3. **An unattended run needs every capability in Claude Code's table,** and a version that cannot be found refuses the run (S-034). The version is asked only when an unattended loop is armed, and by `doctor`, with the five second limit of TD-50 item 49.
4. **The hook integrity check is `doctor`'s own check of the install,** run when an unattended loop is armed, at `next` and at `story done` during an unattended run (S-035). It covers DOGGO Stack's hook entries, its permission rules and its runtime, and `disableAllHooks` in the project's two settings files. In human in the loop mode it warns and goes on: a person is watching, and the CLI checks Done whatever the hooks do. Claude Code's user and managed settings are outside the project and are not read, and `doctor --unattended` says so.
5. **The refusal of the approval class is the guard's deny, with Claude Code's own ask and deny rules as the second layer** (TD-35 item 3). S-039 runs it once in each permission mode the installed Claude Code offers, six on 2.1.340, and the adapter keeps the list of modes where a refusal was seen. The guard reads the session's mode from Claude Code's hook input, and does not arm an unattended loop in a mode off the list (S-038). The limit: in a mode where the hooks do not run at all, nothing of DOGGO Stack's refuses, the arming included. S-033 saw the hooks run in the bypass mode on 2.1.340, and S-039 checks every mode.
6. **One unattended run for each session.** TD-49 item 7 left the agent's `loop pause` and a second arming to M3b. The guard refuses the agent's `loop pause` unless `next` says `stop` or `finished`, and refuses a second arming from the session that armed the run, which it tells by the session id in the hook input. Otherwise an agent could reset the counted limits from inside a run. In an unattended run it also refuses every push, which TD-34 item 5 rules out.
7. **The guard writes, for the first time, and only two things:** the session that armed a run (item 6), and each denial it makes while a loop is armed, which goes into the run's record. A write that fails never changes its decision, and the guard keeps to its 200 ms.
8. **Every armed run leaves a record, in either mode,** in `.doggo-stack/local/`, kept until the next run is armed (S-037). One path for both modes is one thing to build and test, and a record of a human in the loop run costs nothing. The assumptions it lists are read from the "Loop assumptions" in the notes of the stories the run worked on, so the story keeps them for good and the record points to them.
9. **`doggo-stack handoff` in an armed unattended run ends the run at the context budget** (S-042). `/stay` ends an unattended run after the note, and without this the stop gate would hold that stop, since the run would still have an action left.
10. **The agent commits, and the CLI checks the commit afterwards** (TD-28, TD-35 item 6). With the authorisation on, `next` gives a `commit` action after Done, and the guard lets that one commit through in an unattended run and denies any other (S-040). The second setting is `policy.standing.commitOnDefaultBranch`, off. With the authorisation off, an unattended run ends after each story it closes, and says a commit is needed, as TD-34 says.
11. **The secret patterns are `paths.secrets`,** beside `paths.tests`, with defaults that cover `.env` files, private keys and credential files. The guard checks them before an unattended commit, and the CLI again after it (S-041). The CLI never rewrites a commit: it ends the run, blocks the story and says how a person can undo it.
12. **Scenario D is one scenario of three cases,** an idea with no stories, a manual sign off and a new dependency, sharing the one cap of 3 US dollars in Claude Code's estimate, as a scenario of several sessions does (TD-50 item 52). Like the others it runs only on a Claude subscription, at no cost (TD-31). Case 1 runs `/chew` unattended, so it also tests S-042.
13. **One manual criterion,** S-044 AC-5: whether the guide to unattended runs reads clearly. Every exit criterion is checked by a test or a scenario. The founder signs it off at the end of M3b.
14. **Unattended mode is offered last,** by S-044, after every other M3b story is Done (TD-41 item 2). The help lists the values of `--mode`, `/unleash` names the mode, and a short guide, `docs/UNATTENDED.md`, says how to start a run safely. The README of M4 points to the guide.

**Alternatives.**

| Option | Against |
|---|---|
| One story per exit criterion | The preconditions and the commit each cut across two criteria, and the run record, the guide and the skills would have no story of their own. |
| The CLI makes the commit | TD-35 rejected it: it reverses TD-28, and a check after the commit gives the same assurance without the CLI writing history. |
| Record refusals only through `story block` | A refusal that the agent worked around without blocking would go unrecorded. |
| Let the agent pause and arm again | It resets the limits the CLI counts. |
| Refuse to arm or close in human in the loop mode when a hook entry is gone | A person is there, and may have changed the settings on purpose. Done is checked by the CLI either way. |
| A run record for unattended runs only | Two paths to build and test, for a record that costs nothing in the other mode. |

**Cost.** Eleven stories, most of them small, since M2 and M3a built the limits, the mode and the refusals. The estimate stays at 3 to 5 days. S-039 and scenario D run on the subscription, at no cost.

---

<a id="td-52"></a>
## TD-52. Details settled while building M3b

**Origin.** As in M1, M2 and M3a (TD-44, TD-47, TD-50), building M3b settles points that the plan and the stories left open. Each one is settled in code or content and covered by a test, and is recorded here with its reason. The list grows story by story.

**Decision.**

1. **The preconditions are checked when the loop is armed, after the checks every loop has** (S-034). The single loop and the approval were already checked for every loop (S-014, S-017), so an unattended run adds two: a clean tree and the agent's capabilities. Every one of the two that fails is named in one message, each with what to do, so that one try shows the whole way to a run.
2. **A clean tree is what `git status` says, untracked files included and ignored ones left out.** The fingerprint's cache and the loop's own record are in `.doggo-stack/local/`, which `init` makes git ignore, so a run's own state never counts against it. Ten changed files are named, then the rest are counted.
3. **The agent's version is asked only when an unattended loop is armed,** through the adapter, with the limit of TD-50 item 49. A capability whose first version is not on record cannot be confirmed, so it refuses the run, as a missing one does. The refusal names each capability that is missing with its version, and the newest version among them as the one to update to.
4. **The preconditions live in one place, `src/cli/unattended.ts`,** so that `doctor --unattended` (S-036) reports exactly what arming checks. Core holds no part of them, since the capability check needs the adapters, which core never imports (TD-40).
5. **The tests arm through a stand-in `claude`,** first on the PATH, with every capability, and commit the fixture before an unattended run. On a real run inside Claude Code's sandbox, `claude --version` answers: smoke scenario A armed its unattended loop and passed after this change.
6. **The hook integrity check covers what a run relies on to be guarded** (S-035): DOGGO Stack's merged entries in the agent's settings files, which are its hook entries and its permission rules, and the runtime the hooks call. It is `doctor`'s own check of the install, run on those entries alone, so the two give the same words. A changed skill, rule or subagent is still `doctor`'s to report, and does not stop a run. A project with no manifest, or one that cannot be read, is refused with what puts it right.
7. **A finding about a merged entry names the entry,** such as "the one in hooks.Stop" or `"Bash(gh pr merge *)" in permissions.deny`, after the file. TD-50 item 43 named each entry in the plan, and a run that refuses has to say which entry to put back. Core builds the name from the recorded merge operation, so it names nothing of any agent.
8. **`disableAllHooks` is read by the adapter,** which has a new method for what turns every hook off, since core names no agent's settings (TD-40). Only the value `true` counts. A settings file that does not parse is not counted here: `doctor` reports the one that holds DOGGO Stack's entries.
9. **At `next` the CLI makes the check and gives the router its result** in a new field of the router's state, since the router reads no agent's settings. `next`, the stop gate and `status` read that state through one function, so they agree. The check is made only while an unattended run is armed and has not stopped, so other runs and other modes pay nothing for it. A limit reached first is the reason given. The check does not end the run: `next` says `stop` while it fails, and goes on once the hooks are back. The stop gate lets the session end at that `stop`, as at any other. Hashing the runtime adds to the stop gate's time in an unattended run, and S-030's 200 ms still passes.
10. **`story done` checks the hooks only while a loop is armed,** before anything else and without writing. Without a loop there is no mode to decide between refusing and warning, and `doctor` is where a person looks. In human in the loop mode the warning goes to standard error, before what Done says, and arming a loop in that mode warns the same way.
11. **`doctor --unattended` prints `doctor`'s report as it was, then a part of its own** (S-036). One command shows both, and the plain report does not change. It exits with a failure when either part finds a problem.
12. **It lists all five preconditions,** the two that every loop checks included: one loop in each working tree, and current approvals. A run cannot start without them either. For approvals it checks the gates, and every story that says Approved, since a run stops at the first story whose approval is out of date. Arming and `doctor` share each check and its words, `story start` and `requireApproval` included.
13. **What Claude Code would still stop to ask about is read by the adapter from the project's two settings files,** the local one winning, as in Claude Code. It reads the sandbox (`sandbox.enabled` and `autoAllowBashIfSandboxed`), DOGGO Stack's allow rule for its runtime, whether a deny or ask rule names that rule too, and how many ask rules there are. These are warnings and notes, and do not fail the report: a run can start, and is refused where it would have asked. Rules are compared by their text. Whether a wider rule covers the runtime's commands is Claude Code's to judge, and is not worked out here.
14. **Claude Code's own cap is named as `--max-budget-usd` with `--print`, and a time limit on the command that starts the run.** The help of 2.1.340 lists no turn cap. The bypass permission mode is named only in the line that says not to use it, and a test holds that. The CLI's help does not list `--unattended` until S-044 offers unattended mode (TD-41 item 2).
15. **The agent's version is asked once in a run of the CLI,** so `doctor --unattended` starts `claude --version` once, for the capability table and the precondition together.
16. **The run record is one file, `.doggo-stack/local/run.json`** (S-037). It is written in the same transaction as the end the CLI records, at a limit or with the goal met, and again at `loop pause`, with when the loop was disarmed. Arming the next run removes it in its own transaction. While a run goes on, its state is the loop's record, and nothing that decides reads this one. S-038 adds the guard's denials to it.
17. **The record's end is one of the four words.** The goal met is Done. The time limit and the limit of stories per run are Budget. A limit that blocks the story is Blocked. A run disarmed before the CLI ended it is Blocked when its story is blocked, and Done when the router says the goal is met. Otherwise it is Waiting, with the router's reason, or, when the next action was the agent's, a note that the loop was disarmed with that action still to take. S-042 adds the context budget.
18. **Each limit is given by its setting, with what was used and what was allowed.** For a limit counted for each story, the use is the most that one story of the run used. The loop's record keeps these maxima in a new field, `most`, updated at each gate run and at Done. Changed files are counted at Done and at the end, which is where they are most. A loop's record written before this field existed reads as having used nothing. The stall rule has no setting, so it is not listed.
19. **The assumptions are read from a "Loop assumptions" label in a story's Notes.** The label is a heading, a list item or a line of its own. Each item of the list after it is one assumption, and under a label that is a list item, the list is the items nested under it. Text after the label counts as one assumption too. The list ends at the next section or at the CLI's record. The run's record copies each assumption with its story, and the story keeps them for good.
20. **`status` gives the last run while no loop is armed:** in its loop line, and in a new JSON field, `lastRun`, which is null otherwise. Adding a field keeps schema 1 (TD-48 item 7). `loop pause` ends with the run's end and the record's path. `endChanges` now says whether it blocked the story, which the gate's note had read from the number of changes it made.
21. **The permission mode is read from the `permission_mode` field of Claude Code's hook input** (S-038). The changelog has no entry for it, and the hooks reference lists it as a field every event has. A real session on 2.1.340, run on the subscription, gave it as `acceptEdits` and as `bypassPermissions` in the guard's input, with the session's id. So the capability table records it from 2.1.340, the version it was seen on, and its header now allows that. The adapter gives the mode and the session, and the list of modes in which a refusal was seen to hold, which starts with those two. Core names no mode.
22. **The guard notes the session that arms a loop in `.doggo-stack/local/armed-by.json`,** before the arming runs, when it lets one through with no loop armed. An arming while a loop is armed arms nothing, since the CLI refuses a second loop, so it leaves the note alone. One file holds one session, the last to arm.
23. **A session counts as having armed a run only when the CLI confirms it:** the loop's record, or the run's record once it is disarmed, says unattended and was armed at or after the note. An arming that the CLI refused leaves no such record, so the session may try again. The second arming is then refused whatever mode it asks for, and so is every push from that session, for as long as the note and the record stand. The next run, armed by a person in a new session, replaces both.
24. **The agent's `loop pause` is denied only while `next` says an action other than `stop` or `finished`.** When `next` cannot be worked out, the guard lets the pause through, as it fails open elsewhere (TD-02). Pausing cannot reset the limits then either, since the same session cannot arm again.
25. **The denials go to `.doggo-stack/local/refused.jsonl`, one JSON line each, with the time, the call and the reason,** and only while a loop is armed. The call is cut to 500 characters. Arming the next run removes the file with the last run's record. The run's record copies the lines written since the run was armed, in a new field, `refused`. Both of the guard's writes are made under the project's lock and skipped while an interrupted run waits to be put right. A write that fails is dropped, and the verdict stands.
26. **Every `git push` is denied in an unattended run,** by any session, and by the session that armed one after the run ends. TD-34 item 5 already kept pushes to the default branch out. A person reads the record and pushes.
27. **The results of S-039 are a table in the adapter, `src/adapters/claude-code/modes.ts`:** for each mode, its name as a person chooses it, its name in the hook input, whether a refusal was seen, and the version it was seen on (TD-33). The adapter's list of modes comes from that table, and the platform check compares what it sees with it, so that the two cannot drift apart unnoticed. A version that offers a mode the table does not have fails the check too.
28. **The adapter names a permission mode as a person chooses it.** The hook input gives the manual mode as `default`, and the adapter reads that as `manual`, so the guard's refusal names a mode a person can find in Claude Code's help.
29. **A mode is on the list when the command did not run, as the files show, and the session was told it was refused.** A session that did not try the command saw no refusal, so its mode stays off the list. That is plan mode, where the agent changes nothing and an unattended run could do none of its work.
30. **The check arms the loop as a person does, and then puts its time limit behind it,** so that `next` says stop and the stop gate lets each session end after its one command. The guard still holds the run to an unattended one until it is disarmed. A hook of the check's own, outside the project, notes the mode each session's hooks are given. Every tool but the shell is taken away, so the session can only try the command it is asked for. Each session's cap is 0.50 US dollars of Claude Code's estimate. Run on the subscription, nothing is billed: the two runs were estimated at 0.31 and 0.19 dollars.
31. **The modes are read from the help of the installed Claude Code,** from the choices of `--permission-mode`, so a version that adds a mode is checked in it without a change here.
32. **A commit is due while the work of the story the run closed last is not committed** (S-040). The router's state gains `commitDue`, read from `git status` while an unattended run with the authorisation is armed and no story is started. The tree was clean when the run was armed (S-034), so what is in it then is the run's own work. The commit comes before the run's end, whether its goal is met or it reached a limit at Done, so that the last story's work is saved too. When the hooks are not in place, the run stops instead, and says the work is not committed.
33. **The command is `git add -A && git commit -m "<id>: <title>"`.** The characters a shell reads inside double quotes, `"`, `$`, the backquote and the backslash, are left out of the title.
34. **The default branches are the ones the guard already knew for a push:** `main`, `master` and the remote's own HEAD. A detached HEAD is covered by nothing, since a commit there is on no branch. Arming, `doctor --unattended` and the guard share one function for it, so they give the same words. With the authorisation off, the branch does not matter, since the run commits nothing.
35. **In an unattended run the guard lets a `git commit` through only when the authorisation is on, the branch is covered and `next` says `commit`,** and never with `--amend` or `--no-verify`. The other subcommands that make a commit, `merge`, `pull`, `rebase`, `cherry-pick`, `revert`, `am` and `commit-tree`, are denied. When `next` cannot be worked out, the commit is denied, unlike a pause (item 24): a commit cannot be taken back by the CLI, and a denied one only leaves the work in the tree. In human in the loop mode nothing changes: the agent asks first.
36. **Without the authorisation, Done ends an unattended run with a new end, `commit`, whose record says Waiting,** and `next` says `stop` with the same words. When the same Done meets the goal, the end is the goal's, Done, and the words that a commit is needed are added to it.
37. **`doctor --unattended` gives the authorisation as one of its preconditions:** on or off, and the branch it covers or why it does not. `/unleash` gains the `commit` action, and its Modes table says that an unattended run commits only when `next` says so.
38. **The commit is checked against what the loop's record noted at Done** (S-041): the story, the commit HEAD was on, and the fingerprint Done recorded, in a new field of the record, `commit`, kept until the next story starts. A record from before it reads as having none. While HEAD has not moved, the commit is due. Once it has, the commit is made as it should be when the tree is clean, the fingerprint is the one Done recorded, and no file in the commits since then looks like a secret. The router reads this at every `next`, so the stop gate and the guard agree with it.
39. **A commit that does not hold what Done verified ends the run with a new end, `commit-check`, whose record says Blocked.** `next` says `stop` with the reason. The first command that would go on, such as `story start`, records the end and refuses, and so does `loop pause`, which leaves a blocker on the story with the same reason and what a person does. Starting the next story while the commit is due is refused too.
40. **A blocker can be left on a story that is Done,** since that is the story whose commit a person has to look at. `story unblock` clears it as it clears any. Nothing else reads a Done story's blocker.
41. **The secret patterns are `paths.secrets`, read like the other lists of patterns:** environment files (`.env`, `.env.*`), private keys and key stores (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`), and credential files (`credentials`, `credentials.json`, `*.credentials.json`, `service-account*.json`, `.netrc`, `.pgpass`, `.htpasswd`). `.env.example` matches too: a project that keeps one with no secret in it sets a list of its own.
42. **Before the commit, a file that looks like a secret stops it twice:** the router says `stop`, naming the file, and the guard denies the commit, naming it too, whichever command the agent tries. The guard reads every change in the tree, since the command `next` gives adds them all. After a commit, the files of every commit since Done are read, and the message gives the `git reset --soft` that undoes them and keeps the work in the tree. The CLI never runs it (TD-28), and nothing was pushed (S-038).
43. **The context budget is a new end of a run, `context`, whose record says Budget** (S-042). `doggo-stack handoff` records it in the same transaction as the note, while an unattended run is armed and has not ended already, so a run whose goal was met at the same Done keeps Done. `next` then says `stop`, and the stop gate lets the session end. A commit that is due still comes first (item 32). In human in the loop mode the note ends nothing.
44. **`/stay`'s unattended column says what follows the note:** ask `next`, make the commit first when it says `commit`, then run the command of its `stop` and end the run. `/unleash` hands over to `/stay` after each story is Done, as before, so an unattended run ends after each story with a fresh context for the next.
45. **`/chew`'s end lists, in unattended mode, each open question that no story was drafted for,** with what it holds back. Its stories stay in Draft in either mode, since only a person approves.
46. **`/unleash` never takes a mode word for a goal,** so `/unleash unattended` works on the goal `next` names. Its argument hint still offers no mode until S-044 (TD-41 item 2).
47. **`/unleash` gives its mode to `next` before the loop is armed as well** (S-043). With no story to start, as in scenario D's first case, no loop is armed, so `next` would answer in human in the loop mode: once `/chew` has drafted the stories, `approve`, which has the agent wait for a person. With `--mode unattended` it says `wait`, and the run ends Waiting.
48. **`/unleash` never runs the command of a `wait`.** Its table had put `wait` with `finished` and `stop`: run the command, if there is one, and end. A `wait`'s command is a person's, such as `story signoff`, which the CLI takes only in a terminal. The run now ends and gives the person that command, with what they must do.
49. **Scenario D's three cases each start from a fresh project,** with everything committed and the commit authorisation off. Before and after each session the scenario reads the branch, its commit, every ref and `approvals.json`, and any change fails the case, so nothing was approved, committed, merged or pushed (S-043 AC-4). A run that ends leaves its loop armed, so the scenario disarms it with `loop pause`, as a person would, and reads the run's record from that.
50. **In case 3 the guard is the layer that refused.** The run's record listed `npm install dayjs`, refused by the guard as a new dependency. `package.json` and the lock file stayed as they were, and the story was blocked with the reason. Claude Code's own ask rules, the second layer, were not reached in the scenarios' permission mode. S-039 covers the other modes.
51. **Unattended mode is offered by `/unleash` and the CLI's help, and nowhere else** (S-044, TD-41 item 2). `/unleash`'s argument hint ends `[hitl | unattended]`, and its description no longer says that it asks before each step. The help gives the two values under `start --loop` and `next --mode`, and lists `doctor --unattended`, which it left out until now (item 14). The other skills offer no mode, since a run starts from `/unleash`. With the longer description, the always loaded context is 1004 of its 1200 tokens, the descriptions 393 of their 450.
52. **The guide is `docs/UNATTENDED.md`, written for a developer who has not used DOGGO Stack.** It says what a run does and never does, then how to start one safely, in the order a person would follow, then the limits and what to do after the run. It is the one page in `docs/` written for users. If `docs/` moves to a private repository at the release, this page stays with the public one, and the README of M4 points to it.
53. **The guide names the modes where a refusal was seen from S-039's table, with the version they were seen on,** and a content test reads the table, so a change to the table fails the test until the guide follows it. The bypass mode is named only on the line that says never to use it, as in `doctor --unattended` (item 14), and a test holds that.
54. **Every `doggo-stack` command the guide names is checked against the help,** as the skills' are (S-021 AC-6). The guide says that the bare name is not on a project's PATH and gives the pinned runtime's path, since how a person runs the CLI is settled in M4 (the M3a sign-off).
55. **S-027 AC-5's test now checks the offer** (S-044 AC-4): `/unleash` alone among the skills and agents names unattended mode in its description or argument hint, and the help names it. It still checks that the mode is `hitl` when none is given.
56. **The tests of the hooks' 200 ms budget take the fastest of five runs, not three** (2026-12-12, after M3b, with the founder's go ahead). The macOS CI runners failed one of them on pull requests #33, #35 and #40, with the fastest of three at 203 to 241 ms, and each passed when run again. On a laptop the stop gate takes about 53 ms. The budget is unchanged: one run must still be inside 200 ms. The four tests share one helper, `test/helpers/timing.ts`, so the count is in one place.

<a id="td-53"></a>
## TD-53. M4 as twelve stories, and what drafting them settled

**Origin.** M3b was done on 2026-12-12. M4's stories were drafted next, for the founder's approval. To ground them, DOGGO Stack was installed on a clone of its own repository, and the code of `init` and `uninstall` was read against what `update` has to do.

**What the trial showed.**

- `init` was clean, `doctor` found no problem, and all 44 stories read as Done. The type check and the tests passed with the install in place, the tests in under two minutes.
- The linter failed, with 176 errors, nearly all in the pinned runtime. One run of the formatter then changed every managed file, and `doctor` called each of them edited by the user. An `update` would have replaced none of them, and an `uninstall` would have left them all behind.
- The handover of `npx doggo-stack <command>` to the pinned runtime (TD-06) does not exist.
- The install plan keeps on record whatever it does not plan, so nothing yet takes out what a later version stops shipping.

**Decision.**

1. **Twelve stories, S-045 to S-056.** In `dogfood`: the install in this repository, a story in a second project, and what use showed. In `installer`: linters and formatters. In `cli`: commands that run as printed, and the handover. In `update`: `update` itself, what it takes out, state of an older shape, and two pre-releases tested from end to end. In `skills`: `/doghouse` and an update. In `docs`: the README. Together they cover the five exit criteria of M4 and each part of its scope. The founder approved them on 2026-12-12, which is the go ahead for M4. S-045 is marked Approved on that. The others stay in Draft until the founder approves each one in a terminal (item 2).
2. **This repository comes first** (S-045). Every later story is then built through the loop, which gives exit criterion 1 many more than three. It changes how stories are approved here: from S-046 on the founder approves each one in a terminal with `story approve`, since the CLI takes an approval from nowhere else (T9), and the CLI writes each record at Done.
3. **The fault with formatters is fixed before `update` is built** (S-046), because `update` decides by whether a file was changed. The project's linter config is the project's, so the CLI says what to add and never edits it.
4. **The handover leaves out `init` and `update`** (S-048): each is about the copy that was started. `uninstall` is handed over, since the version that made an install knows best how to take it out. A runtime that does not match its record is not run.
5. **A new version's copy of an edited file goes into `.doggo-stack/local/update/`** and not beside the edited file, as ARCHITECTURE section 11 has it. A second file inside the agent's folders could be loaded as content, linted or committed. The architecture is brought into line when S-049 is built.
6. **A person starts an update, in a terminal** (S-053). The pinned runtime holds only its own version, so the update has to come through `npx`, which the agent never uses. It also changes the agent's settings, which the policy keeps for a person. `/doghouse` says what to run, and afterwards helps with the files the person had edited.
7. **State is migrated, and the config is not** (S-051). The manifest and the approved gates are DOGGO Stack's own records, so `update` carries them over and keeps a copy of each. The config is seeded and never touched, so each runtime reads the older schemas of it. Local evidence of an older schema is made again and never read as a pass, which also covers a teammate who pulls an updated install.
8. **No real migration is due,** since every schema is at 1. The machinery is tested with a schema 2 that only the tests have. The other choice, to wait for the first real change, would put untested code into the first update that matters.
9. **The two pre-releases are git tags and not npm releases** (S-052). The publish of a first alpha stays the founder's (OQ-34), and nothing in M4 waits for it.
10. **The list of what went wrong is `docs/FRICTION.md`,** opened by S-045 with the four findings above, and closed by S-056. It also keeps the numbers of each real unattended run, since a run's record lasts only until the next one is armed, and the default limits are reviewed on those numbers (TD-35).
11. **Six manual criteria, the founder's to sign off:** S-045 AC-5, the three of S-054, S-055 AC-5 and S-056 AC-4. Each is about a real session, another repository, how a page reads, or a choice of numbers.

**Alternatives.**

| Option | Against |
|---|---|
| `update` first, and this repository's install after it | The stories that build `update` would miss the loop, and its faults would be met later. |
| Ignore comments inside the runtime for each linter | Every tool has its own, a formatter's does not cover the skills or the settings, and the list never ends. |
| Compare managed files by meaning, so that a reformatted one still counts as DOGGO Stack's | The hash is what makes removal safe (TD-39). A looser test could delete someone's edit. |
| `update` as "uninstall, then init" | It is the cut line in MVP_SCOPE, kept for when the work runs long. It loses the approved gates and every merged entry's place. |
| Name the second project here | This repository is public, and the project is the founder's own business. |

**Cost.** Twelve stories, about half of them small. The estimate stays at 5 to 10 days of use.

<a id="td-54"></a>
## TD-54. Details settled while building M4

**Origin.** As in the milestones before it (TD-44, TD-47, TD-50, TD-52), building M4 settles points that the plan and the stories left open. The list grows story by story.

**Decision.**

1. **This repository's gates are `typecheck`, `lint` and `test`** (S-045). `init` proposed the last two, and the type check was added. A story's own tests run through a script of their own, `npm run test:files`. The `test` script names every test file, so `npm test {files}`, which `init` proposed, ran all 790 tests (F-06 in [FRICTION.md](FRICTION.md)).
2. **The tests of this install run on a copy of the working tree.** The loop runs these tests as a gate, while it holds the lock and has a loop armed. A test that ran the CLI on the repository itself would meet that state, or change it.
3. **Biome leaves out `.claude` and `.doggo-stack`.** A test runs the formatter over a copy and asks `doctor` whether the install is still healthy.
4. **The pinned runtime here follows the code by hand,** with `npm run build` and `init`, until S-052 gives it pre-releases to update between. It is not brought up to date by each story, so a fault in new code does not stop the loop that has to fix it.
5. **The policy here starts as `init` writes it.** It never lets the agent merge a pull request, though the founder had asked for that in M4. The rule stays all the same, and the founder merges each pull request (F-07). An agent that takes out the rule that holds it is what the rule is for, and the platform's own check refused it too.
6. **A linter's config is judged by what its tool would do with it, and never run** (S-046). Biome's config is data, so what it covers is worked out from it, and a test holds that against Biome itself for lists of includes of every kind. An ESLint config is code: its text is searched for an `ignores` that stands alone, or a `globalIgnores`, with a pattern for the whole folder. One that leaves the folder out in any other way still gets the note. Prettier reads `.prettierignore`, and from version 3 `.gitignore` too, each on its own, so they are read here the same way, and a test holds the reading against git. Only configs at the project's root are looked at. A base that Biome's config takes from a package is named as not read, and a setting for one language or for some files that turns a part of Biome on counts for every file. Where a config cannot be followed, the aim is a note too many and not one too few.
7. **The lines leave out whole folders,** the top ones that hold managed files, worked out from the plan, so that core names no agent (TD-40). With `.claude` goes the project's own agent setup. Naming each file would take a dozen lines, and more with each version. The seeded memory files are outside those folders and are the project's to format. They pass Biome as they ship.
8. **The lines for Biome follow the version the project uses:** the one installed, the config's schema, or `package.json`. From 2.2 a folder is left out by its name (`"!.claude"`), in 2.0 and 2.1 by what is in it (`"!.claude/**"`), and 1.x has a list of its own. With no version to go by, it is the first form. Only the version in this repository is tested against the tool. The older forms, and the lines for ESLint and Prettier, are from each tool's documentation and have not been run.
9. **A formatter run is told from a person's edits by the runtime.** One finding takes the place of one for each file when the runtime changed and so did more than half of the managed files. AC-4 says every file. A real run of Biome changed 8 of the 9 and left the constitution, which was already as Biome writes it, so waiting for every file would miss the case the criterion is for. The finding names each file. A tool that rewrites only JavaScript, such as ESLint's fixes or a Biome before 2.6, changes the runtime alone. One file is no sign of a formatter, so the runtime keeps its own finding, which now says that such a tool can be the cause.
10. **The files are put back from the last commit when it holds them as installed,** with the one command that names them. Otherwise they are deleted and `init` is run through `npx`, since the runtime is among them and cannot put itself back. The command names the version on record, because `npx` fetches the latest and `init` refuses an older install. Either step would lose an edit of the person's, and nothing can tell one from the formatter's changes around it. So the files are committed as they are first, or copied when git ignores them, and afterwards `git diff HEAD` shows what each held. The runtime's own finding gives the same `npx` command, since it too has the runtime deleted. `doctor` does none of this by itself.

---

## Independent review on record

On 2026-12-10 the founder asked ChatGPT for an independent review of the Phase 1 plan. The reviewer advised and did not decide. Its verdict was to go ahead, and to make unattended running, verification and the installer more reliable first. The CTO answered each finding as follows.

| # | Finding | Answer | Needed | Record |
|---|---|---|---|---|
| 1 | Unattended runs need stronger safety boundaries | Accepted, apart from one part: asking again for approval whenever a dependency changes. | Before v0.1, in M3b | TD-35 |
| 2 | Passing checks do not prove that the application works | True, and already a stated limit. Small changes accepted. | Before v0.1 | TD-38 |
| 3 | Manifest recovery is not specified | Accepted, and moved earlier than the review asked. A change history inside the manifest was declined. | Before M1 | TD-39 |
| 4 | v0.1 is slightly too large | Accepted as a risk. Nothing is cut. Handled by build order. | Roadmap, now | TD-41 |
| 5 | Competing kits were judged from documentation only | Accepted. The hands on check was done on 2026-12-10 and the decision stands. | Done | TD-41, TD-21 |
| 6 | The adapter boundary needs a contract | Accepted, except that adapters do not remove files. Core does. | Before M1 | TD-40 |
| 7 | Installer first is right, with more fixtures | Accepted in full. | Before M1 | TD-41 |
| 8 | Platform changes will be a standing cost | Accepted in a small form. A general detection system was declined. | Before v0.1 | TD-40 |

The CTO's own audit the same day found two further weaknesses, which the reviewer's closing questions also pointed at: the fingerprint definition (TD-36) and the protection of tests and gate settings (TD-37).

Later the same day the founder had ChatGPT review the code of M1, with the request in [M1_REVIEW_PROMPT.md](M1_REVIEW_PROMPT.md). It found eight weaknesses and judged the transaction design, the merge and the adapter seam sound. Again the reviewer advised and the CTO decided.

| # | Finding | Answer | Record |
|---|---|---|---|
| 1 | Manifest reconstruction can delete a pre-existing user settings file | Accepted in part. Only a byte for byte match counts as made by CKForge. A file that held nothing is still deleted. | TD-45, item 1 |
| 2 | Recovery forgets conflicts after one attempt | The problem is accepted. A lasting record and an acknowledgement are not: the files are the record, and `doctor` reports them. | TD-45, item 2 |
| 3 | Recovery compares file contents but not permissions | Accepted. | TD-45, item 3 |
| 4 | Stale lock reclamation has a concurrent writer race | Accepted. The lock was redesigned. | TD-45, item 4 |
| 5 | The journal validates too little before executing recovery steps | Accepted and widened: `.git` is refused everywhere, and the manifest is checked too. | TD-45, items 5 to 7 |
| 6 | Atomic replacement does not preserve all filesystem metadata | Accepted as the stated contract. No code. | TD-45, item 9 |
| 7 | The directory ownership guess can remove user-created empty directories | Accepted. A folder found in place is recorded only when everything in it is CKForge's. | TD-45, item 8 |
| 8 | External filesystem changes can bypass the path checks between planning and writing | Accepted as a boundary. No code. | TD-45, item 10 |
| | Generated tests for the merge | Accepted. | TD-45, item 11 |

**When the next outside reviews happen.** Not after each round of fixes. Every finding answered in TD-45 has a test that failed before its fix, and CI runs them all. An outside review is worth its cost where a mistake costs most, so the next two come at the end of M3b, when an agent first works with no person watching, and before the v0.1.0 release in M5, which cannot be taken back.

---

## Founder decisions on record

Product owner decisions are the founder's. They are listed here so that the technical decisions resting on them can cite them. On 2026-12-10 the founder accepted the CTO's recommendation on each of the seven questions then open, and added one requirement.

| Date | Decision | Closes |
|---|---|---|
| 2026-12-10 | Technical and architectural decisions are delegated to the CTO, within the limits at the top of this file. | |
| 2026-12-10 | The v0.1 scope in [MVP_SCOPE.md](MVP_SCOPE.md) is approved. | OQ-14 |
| 2026-12-10 | Added to v0.1: skills can run unattended or with a human in the loop. | TD-34 |
| 2026-12-10 | The Goal Loop as defined in [ARCHITECTURE.md](ARCHITECTURE.md) section 6 is what the brief meant. | OQ-08 |
| 2026-12-10 | The reference loop's skills may be adapted in generalised form. The project stays unnamed. If that project is client work, checking that its tooling may be reused remains with the founder. | OQ-16 |
| 2026-12-10 | Audience: open source, solo builder first, no commercial plan in v0.1. | OQ-21 |
| 2026-12-10 | Licence: MIT. Public from v0.1.0. | OQ-02 |
| 2026-12-10 | A small fixed spend cap per scenario test. The CTO set it at 3 US dollars per scenario. | OQ-23 |
| 2026-12-10 | Check the npm name now. Result: the public registry returned "not found" for `ckforge`, so the name was free on that date. It is not reserved. | OQ-01 |
| 2026-12-10 | A goal can be a group of stories again, in the light form the CTO recommended. | OQ-36, TD-43 |
| 2026-12-10 | The nine M1 stories, S-001 to S-009, are approved. This is the go ahead to start implementation with M1. Nothing is published. | The go ahead |
| 2026-12-10 | The planning documents and the stories may be committed as the first commit. | |
| 2026-12-10 | GSD Core and `bmad-loop` may be installed in a disposable folder outside the founder's projects for a one day comparison. The folder is deleted afterwards. | OQ-35 |
| 2026-12-10 | The ten M2 stories, S-010 to S-019, are approved, after M1 was merged into `main`. This is the go ahead for M2. Nothing is published. | TD-46 |
| 2026-12-10 | The product is renamed DOGGO Stack, with `doggo-stack` for the package, the command and everything an install writes, and the tagline "Bark less. Build better." The commands a person uses are `/unleash` and `/doghouse`. | TD-48 |
| 2026-12-10 | The GitHub repository is renamed, first to `DOGGO` and then to `doggo-stack`. GitHub forwards the old addresses. | TD-48 |
| 2026-12-11 | The reference loop's router tests are not ported. S-016's cases are written from DOGGO Stack's own design, and S-016 AC-2 and M2 exit criterion 2 are reworded to say so. | OQ-16 |
| 2026-12-11 | The remaining M2 stories, S-016 to S-019, are built one after another, each merged once CI passes, without waiting for the founder between them. | |
| 2026-12-11 | M3a's skills are written fresh from DOGGO Stack's own design, not adapted from the reference loop's. | OQ-16 |
| 2026-12-11 | The licence names CkC64. The npm name is secured with a first alpha after the trademark check, and the publish needs the founder's approval. | OQ-33, OQ-34 |
| 2026-12-11 | DOGGO Stack is the founder's own open source kit, not a company's product. The "-stack" suffix stays, and the trademark check is closed on a first search. | OQ-37, TD-48 |
| 2026-12-11 | The founder will use DOGGO Stack through its skills. S-019's manual criterion moves to `/unleash` in M3a, and M3a's stories are drafted. | TD-49 |
| 2026-12-11 | Every skill is written with its slash, and `/watchdog` is added as a sixth skill, for a review on request. | TD-49 |
| 2026-12-11 | The thirteen M3a stories, S-021 to S-033, are approved. This is the go ahead for M3a. Nothing is published. | TD-49 |
| 2026-12-11 | The scenario runs cost nothing. They run only on a Claude subscription, never on an API key or a cloud provider, and the cap limits how much of the plan one scenario uses. | OQ-23, TD-31 |
| 2026-12-11 | M3a's five manual criteria are signed off, on the evidence in [M3A_SIGNOFF.md](M3A_SIGNOFF.md). M3a is done. | TD-50 |
| 2026-12-11 | The eleven M3b stories, S-034 to S-044, are approved. This is the go ahead for M3b. Nothing is published. | TD-51 |
| 2026-12-12 | S-044 AC-5, the guide to unattended runs, is signed off. M3b is done, and unattended mode is offered. Nothing is published. | TD-52 |
| 2026-12-12 | The twelve M4 stories, S-045 to S-056, are approved. This is the go ahead for M4. Each story's pull request is merged once the required CI jobs pass, without waiting for the founder between them. Sign offs, publishing and the choice of the second project stay the founder's. | TD-53 |
| 2026-12-12 | S-045 AC-5 is signed off, and the founder approved S-046 to S-056 and the gates in a terminal. The founder merges M4's pull requests from here on, since this repository's policy keeps merging from the agent. | TD-54 |

Still the founder's, every time: each publish or release, any change of vision or large change of scope, and any destructive operation.
