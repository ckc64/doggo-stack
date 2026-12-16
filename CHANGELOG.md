# Changelog

What changed in each release of DOGGO Stack, newest first. Each version is the one in `package.json`, and the public repository has one commit for it.

## 0.1.0 (2026-12-16)

The first release on npm, published with provenance from the public repository. Install it in a project with `npx doggo-stack init`, as the README says.

What changed since 0.1.0-alpha.2:

- A gate that is stopped with a second signal soon after the first now says that it was interrupted, and stops the check it was running. Before, it could end without a word and leave the check running.
- Starting a workflow by hand, with `gh workflow run` or through the GitHub API, is now a publish to the guard. With you in the loop it asks you first, and an unattended run refuses it, as it refuses `npm publish`.
- Approving, signing off, setting a finding aside, unblocking, and approving the gates or taking their baseline now refuse to run in a shell that Claude Code started, even one with a terminal. Run them in a terminal of your own. `init` at a terminal there writes the gates but does not approve them.
- An approved story whose status says Done without the record that `story done` writes no longer counts as Done: `next` asks for its status to be put back.
- The guard refuses a command that writes or removes a story file, and a command that clears Claude Code's mark on its shells or empties the environment. The session that ran an unattended run commits, merges and rebases nothing once the run has ended. In an unattended run the guard also refuses `git stash --all`, and a commit with the git hooks turned off by `HUSKY=0` or `core.hooksPath`. It reads `--amend` and `--no-verify` when they are shortened, and `gh` with `--repo` before its subcommand. It refuses a person's command handed as text to another program to run, such as tmux, screen, osascript, at or ssh, an edit that leaves a story unreadable, and `git rm`, `git mv`, `git checkout` or `git restore` of a story file. In an unattended run it refuses running tmux, screen, zellij, byobu, dtach, abduco, wezterm, kitty, osascript, at, batch, ssh, crontab, launchctl, systemd-run and `open -a`, whatever they are sent, and a commit with the hooks turned off by the switches of lefthook, simple-git-hooks, overcommit or pre-commit too.
- The commit that an unattended run makes must be one new commit on the one the run was on when the story was Done.
- A check in the baseline that passes is taken out of it, so that a failure of it from then on stops the gate.
- A started story that only another branch holds no longer stops `next`, `story start` and `gate` on this one, and `story new` does not take its number.
- `init` and `doctor` say when git ignores a file of the install, such as the runtime in a project that ignores every `bin/` folder, and give the line for `.gitignore` that keeps it.
- The package names its repository, its home page and where to report a problem, and it holds this changelog.
- It is checked on Node 22, 24 and 26.

A known limit: the guard and the CLI stop the agent running a person's command by mistake, or written out plainly. The agent runs as your own user, so one that sets out to have such a command run can build one that no check reads. Read what an agent did before you push it, as `docs/UNATTENDED.md` says.

## 0.1.0-alpha.2 (2026-12-15)

A pre-release, and the first commit of the public repository. It was not published on npm. An earlier build with the same version was used only while DOGGO Stack was made. From 0.1.0 on, a version names one build.

## 0.1.0-alpha.1 (2026-12-13)

The first pre-release, used only while DOGGO Stack was made. It was not published on npm.
