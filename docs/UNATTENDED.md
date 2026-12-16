# Unattended runs

In an unattended run, `/unleash` works on a story while nobody is at the keyboard. It takes the same steps it takes with you, inside limits, and it stops at every step that needs a person. This guide says what such a run does, what it never does, and how to start one safely.

A few words first, if DOGGO Stack is new to you:

- A **story** is a file in `docs/stories` with acceptance criteria. Each criterion is checked by a test, or by a person (a **manual** criterion).
- The **gates** are your project's checks, such as its tests and its linter, set in `.doggo-stack/config.json`. You approve them once, and again whenever they change.
- The **guard** is a hook that Claude Code runs before each command and each edit. It checks them against the **policy**, the list in `.doggo-stack/config.json` of what the agent may never do and what needs your approval.
- A **loop** is armed when a run starts, and stays armed until it is disarmed, by the run as it ends or by you with `doggo-stack loop pause`. While it is armed, no other run can start in the same working tree.
- DOGGO Stack prints each command in the form that runs from the project's root: `node .doggo-stack/bin/doggo-stack.mjs`, and then the command. Read `doggo-stack` in this guide as short for that. The short name itself is not on a project's PATH.

## What a run does

- It works towards one goal: a story, as in `/unleash S-004 unattended`, or a feature, which is the stories that share a `feature` name, as in `/unleash --feature login unattended`. With no goal, as in `/unleash unattended`, it works on the story `doggo-stack next` names.
- It takes the same steps as a run with you. It writes the story's tests and sees them fail, writes the code, runs the gates, names the test that checks each criterion, has DOGGO Stack's reviewer, a Claude Code subagent, read the code, and closes the story when the evidence says so.
- Where it would ask you a question that has a recommended answer, it takes that answer, and notes it under "Loop assumptions" in the story's notes, for you to read afterwards.
- It commits a story's work once the story is Done, only if you turned on the commit authorisation (below).
- When it ends, it says which end it is, and records it in `.doggo-stack/local/run.json`:

| End | When |
|---|---|
| Done | The goal is met. |
| Waiting | The next step is yours: approving stories or gates, signing off a manual criterion, or committing the work. |
| Blocked | The run cannot go on, and says why: a command was refused, a failure was not fixed, or a limit that stops the story was reached. |
| Budget | A limit of the run was reached: its minutes, its stories, or the agent's context, its working memory. At the context limit the agent first saves a note in `.doggo-stack/local/HANDOFF.md`, from which the next session carries on. |

## What a run never does

- It never approves a story, its criteria or the gates, never signs off a manual criterion, never sets a serious review finding aside, and never unblocks a story. Those commands work only in a terminal, for a person: they refuse to run in a shell that Claude Code started, even one with a terminal, and the guard refuses a command line that clears Claude Code's mark on that shell. It does not hand a command to a program that runs it outside its own processes either: the guard refuses running tmux, screen, zellij, byobu, dtach, abduco, wezterm, kitty, osascript, at, batch, ssh, crontab, launchctl, systemd-run and `open -a` in an unattended run. These refusals stop mistakes and the plain forms. The agent runs as your own user, so one that sets out to get past them can build a command that no check reads (TD-09). Read what a run did before you push it.
- It never pushes, and never merges, pulls, rebases or cherry-picks.
- It never commits without the commit authorisation, and never amends a commit, skips the git hooks, commits on a default branch such as `main` unless you allow that too, or commits a file that looks like a secret, such as `.env` or a private key.
- It never does what the policy keeps for your approval. By default, that means it does not install or change dependencies, delete folders, run `git reset --hard` or `git clean`, delete a branch, publish, deploy, change infrastructure or reset a database. It does not edit DOGGO Stack's config, your CI configuration or the agent's settings either. With you in the loop, DOGGO Stack's guard asks you first. In an unattended run it refuses, and the run records each command it refused, the reviewer's included.
- The rule on dependencies knows `npm`, `pnpm`, `yarn`, `bun`, `pip`, `pip3`, `uv`, `poetry`, `cargo`, `go`, `bundle`, `composer`, `dart` and `flutter`. It has limits:
  - It judges an edit to the dependencies in `package.json`, `composer.json` or `pubspec.yaml`, and any change to a lock file.
  - It does not judge an edit to `Cargo.toml` or `pyproject.toml`, nor what a command such as `sed` writes into any of these five files. By default, a story that changed one of the five waits for you before it is Done.
  - In a project with another package manager, it does not stop a run from changing a dependency. To be shown such a change before Done, name that project's list of dependencies and its lock file under `paths.sensitive` in `.doggo-stack/config.json`. A list there takes the place of DOGGO Stack's own, so name each other file you want to be shown as well, such as your CI configuration and the settings of your tests and linter.

The guard reads each command before it runs. It cannot see everything a command does, such as what a script started by your tests does. That is why the sandbox matters (below).

## Before you start

1. **Approve the story, and the gates** if you have not yet, in your terminal: `doggo-stack story approve S-004` and `doggo-stack gate approve`.
2. **Decide who commits.** The commit authorisation, `policy.standing.commit` in `.doggo-stack/config.json`, is off unless you turn it on. Off, the run ends Waiting after each story is Done, and you commit the work. On, the run commits each story when it is Done, with the story's id and title as the message:

   ```json
   {
     "policy": {
       "standing": { "commit": true }
     }
   }
   ```

   It still never commits on a default branch, unless `policy.standing.commitOnDefaultBranch` is on as well. After the commit, DOGGO Stack checks it. If it holds anything but the work that was verified, or a file that looks like a secret, the story is blocked, and the message gives the `git reset --soft` command that undoes the commit and keeps the work.
3. **Turn Claude Code's sandbox on, and let commands run inside it without asking,** in `.claude/settings.json`. The sandbox, `"sandbox": { "enabled": true }`, limits what a command can reach, which DOGGO Stack's guard cannot promise. With that alone, Claude Code still asks before a shell command that no rule allows, and nobody is there to answer, so turn `autoAllowBashIfSandboxed` on as well:

   ```json
   {
     "sandbox": {
       "enabled": true,
       "autoAllowBashIfSandboxed": true,
       "allowUnsandboxedCommands": false,
       "filesystem": { "allowWrite": ["~/.cache/your-tool"] },
       "network": { "allowLocalBinding": true }
     }
   }
   ```

   With `allowUnsandboxedCommands` off, a command that the sandbox stops is not tried again outside it. Your project may not need the last two lines, which the next step is about. These settings were tried on macOS with Claude Code 2.1.340.

   On Linux, the sandbox needs `bubblewrap` and `socat`: on Debian or Ubuntu, run `sudo apt-get install bubblewrap socat`, then restart Claude Code. When the sandbox cannot start, Claude Code runs commands without it, and only `/status` says so. To have it refuse to start in that case, set `sandbox.failIfUnavailable` to `true` in your own `~/.claude/settings.json`. This is what Claude Code's documentation says, and it was not tried here.
4. **Try your gates inside the sandbox,** before a run depends on them: in an open session, have Claude Code run `doggo-stack gate`. Many tools write to a cache outside the project each time they start, and some test runners listen on a port of your machine. The sandbox stops both. When a gate fails there and passes in your terminal, allow what it needs and nothing more: the cache folder under `filesystem.allowWrite`, which on Linux has to exist first, and the port with `network.allowLocalBinding`, which only macOS needs.
5. **Commit everything, and switch to a branch for the story.** A run will not start with changes that are not committed, new files included, so that you can see afterwards exactly what it changed. Files that git ignores do not count.
6. **Run `doggo-stack doctor --unattended`.** It lists each condition a run needs and whether it holds now, what Claude Code would still ask about, and what it cannot see from the project, such as your own user settings. Put right each problem it names, then run it again.

## Start the run

Start Claude Code in one of these permission modes: `acceptEdits`, `auto`, `manual` (the mode Claude Code starts in, unless told otherwise) or `dontAsk`. Each was tried on Claude Code 2.1.340, and in each the guard refused a command that deletes a folder, and the folder stayed. A run will not start in `plan` mode, where no refusal was seen. It does start in the bypass mode, but that mode is not for a run:

Never use the bypass permission mode, `bypassPermissions` or `--dangerously-skip-permissions`, even though the guard refused there too: it lets through what Claude Code's own ask rules keep for a person, and leaves the guard as the only layer.

Then type:

```text
/unleash S-004 unattended
```

For a headless run, with nobody watching the terminal at all, give Claude Code a cap of its own too, and a time limit on the command that starts it:

```sh
claude -p "/unleash S-004 unattended" --permission-mode acceptEdits --max-budget-usd 5
```

`--max-budget-usd` stops the session at that amount in Claude Code's own estimate of its cost. Start the command with a time limit too, such as `timeout 90m` on Linux, or `gtimeout 90m` on macOS from Homebrew's `coreutils`. DOGGO Stack counts its own limits at its next command or hook, not in the middle of a long one.

A headless session cannot show a permission prompt: Claude Code refuses what it would have asked about, and the run is told to go on without it or to block the story, and never to get it another way. That is an instruction, and the sandbox is what limits a command. What Claude Code itself refused is not in the run's record: it is in the session's own output. In an open session, a prompt waits for you. `doggo-stack doctor --unattended` lists what Claude Code would still ask about.

To stop a run part way, interrupt Claude Code as you would any session, then run `doggo-stack loop pause`.

## Limits

A run stops at its limits, set under `loop` in `.doggo-stack/config.json`, such as `"loop": { "maxMinutes": 30 }`. A limit you leave out keeps its default:

| Setting | Default | What it limits |
|---|---|---|
| `maxMinutes` | 60 | Minutes since the run started. |
| `maxStoriesPerRun` | 1 | Stories Done in one run. |
| `maxGateRuns` | 10 | Runs of the gates on one story. |
| `maxFixAttempts` | 1 | Fixes tried for a check that keeps failing. |
| `maxChangedFiles` | 40 | Files changed for one story. |

A run also stops when a check fails twice in a row with the same failure, since the fix in between made no progress.

## After the run

1. Run `doggo-stack status`. It shows each story, what blocks it, and what needs you.
2. If `status` says the loop is still armed, run `doggo-stack loop pause`. It disarms the loop, so that another run can start, and says how the run went: how it ended, why, and each command that DOGGO Stack refused.
3. Do what it names: approve, sign off, unblock or commit. Nothing was pushed or merged, so the branch is yours to check before anything leaves your machine.
