# DOGGO Stack

**Bark less. Build better.**

DOGGO Stack gives Claude Code a workflow that ends in proof. You agree on what a piece of work must do. Claude Code writes the tests, sees them fail, writes the code and has it reviewed. A small program in your project runs your checks, and that program, not the agent, marks the work Done.

It works in a git project of any language whose checks run from the command line. It calls no AI model itself, needs no account and sends nothing anywhere.

> **Status:** an early release. What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## What you need

- Node 22 or later, to run DOGGO Stack itself. It is checked on Node 22, 24 and 26. Your project can be in any language.
- git, with your project in a git repository.
- macOS or Linux. Windows is not supported yet.
- Claude Code 2.1.340 or later. On an older one some parts do not work, and `doctor` (below) says which, and what you lose by it.

## Install

In a terminal, in your project's folder:

```sh
npx doggo-stack init
```

It lists every file it would add and the checks it found in your project, and asks before it writes any. To see the list and write nothing, add `--dry-run`.

Commit what it added, so that everyone on the project gets the same setup. Then start Claude Code there and type:

```text
/doghouse
```

It checks the install, drafts a short description of your project for you to correct, and goes through the checks that every story will have to pass.

### What it puts in your project

| Where           | What                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `.doggo-stack/` | The program, kept at one version for everyone on the project, your settings in `config.json`, and a record of what was installed. |
| `.claude/`      | Six skills, a reviewer, one short file of rules, and entries in `settings.json` for the hooks and permissions.                    |
| `docs/memory/`  | Three short files for what the project is, what was decided and what was learned.                                                 |
| `docs/stories/` | Your stories, once you have some.                                                                                                 |
| `.gitignore`    | One entry, for the local state in `.doggo-stack/local/`.                                                                          |

If your project already keeps files of its own in `docs/memory/` or `docs/stories/`, both folders go somewhere else, which `init` names.

It never overwrites a file of yours. In `.claude/settings.json` and `.gitignore` it adds its own entries and leaves the rest alone, and it does not touch `CLAUDE.md`.

### Two words before you start

- A **story** is one small piece of work, in a file with its acceptance criteria. A test shows that a criterion is met or, where that takes judgement, you do.
- The **gates** are the checks that every story must pass, such as your tests and your linter. They are commands of your project's, listed in `.doggo-stack/config.json`.

### Commands you run yourself

After the install, the program is part of your project, and you start it from the project's folder like this:

```sh
node .doggo-stack/bin/doggo-stack.mjs status
```

`status` shows every story and what needs you. There is no `doggo-stack` command on your PATH: where Claude Code or a guide says `doggo-stack status`, it means the line above.

## Your first story

1. **Approve the gates.** Saying yes to `init` approved the ones it listed. If it found none, or `/doghouse` has changed them since, run this in your terminal:

   ```sh
   node .doggo-stack/bin/doggo-stack.mjs gate approve
   ```

   It shows the commands and asks. If one of them fails on your code as it is today, then before you start a story run `node .doggo-stack/bin/doggo-stack.mjs gate baseline`. It records what fails already, so that your first story is not held up by it. Put such a check right soon: while it fails, a new failure inside it cannot be seen. The first gate run in which it passes takes it out of the baseline, so that a failure of it from then on stops the gate.

2. **Plan something small.** In Claude Code, type `/chew` and what you want, such as:

   ```text
   /chew Add a --json option to the export command
   ```

   It asks about what you left open, then writes one or more stories with their criteria.

3. **Approve the story.** Read its criteria: they are what "done" will mean. Then approve it in a terminal of your own. `/chew` gives the command with the short name `doggo-stack`, which works only where a program of that name is installed, so run it in this form:

   ```sh
   node .doggo-stack/bin/doggo-stack.mjs story approve S-001
   ```

4. **Build it.** In Claude Code:

   ```text
   /unleash S-001
   ```

   It takes one step at a time and asks you before each: the tests, which for a feature or a fix have to be seen failing, the code, the gates, and a review by a second agent that has not seen the conversation. A serious finding sends the story back to be fixed.

5. **Done.** When everything holds, the program marks the story Done and writes into its file which checks passed and what showed each criterion. Commit the work.

Sometimes a story waits for your sign off before it is Done: when a criterion is yours to judge, when the work changed a test that was there before, or when it changed a file your checks depend on, such as `package.json`, or DOGGO Stack's settings in `.doggo-stack/config.json`. `/unleash` gives you the command. For a criterion that is yours to judge, it asks what you checked, and an empty answer does not count.

Lost the thread, or back after a break? Type `/unleash`. It reads where things stand from the files, not from the conversation.

## The skills

| Type        | To                                                             |
| ----------- | -------------------------------------------------------------- |
| `/unleash`  | Build the next story, or ask where things stand.               |
| `/chew`     | Turn an idea into stories.                                     |
| `/doghouse` | Set up, check, update or take out DOGGO Stack.                 |
| `/dig`      | Find the cause of a failed gate. `/unleash` uses it by itself. |
| `/watchdog` | Have any code reviewed with fresh eyes.                        |
| `/stay`     | Save a note for the next session before you clear this one.    |

## Where people have tripped

- **The first run of your checks changes files.** After an upgrade, some tools rewrite files the first time they run. Run each check once, and commit what it changed, before your first story.
- **Your linter or formatter covers DOGGO Stack's files.** It can fail on them, or rewrite them. `node .doggo-stack/bin/doggo-stack.mjs doctor` gives the lines that leave them out, for Biome, ESLint and Prettier.
- **A story's own tests run all your tests.** The gate that runs your tests has a second command, under `files`, for a story's tests alone. `init` proposes one when your project has an npm `test` script, and `/doghouse` otherwise: check that it runs only the files it is given, which take the place of `{files}` in it. If your `test` script names every file by itself, add a second script that does not, and put that one under `files`, as in `"files": "npm run test:files {files}"`. Do this before you start a story. A gate that you change has to be approved again, with `gate approve`, and so has each story that was approved before.
- **Your formatter checks Markdown.** The story files do not follow its style, so leave `docs/stories/` out of it too.
- **A check fails twice.** `/unleash` tries one fix. When the check fails again, the story is blocked and waits for you, with the reason. Look at it, settle what is in the way, and clear the block as below.
- **A story is stopped for its size.** One that changes more than 40 files is blocked. Cut it into smaller stories, or raise the limit: add `"loop": { "maxChangedFiles": 80 }` to `.doggo-stack/config.json`. Then clear the block in your terminal, such as with `node .doggo-stack/bin/doggo-stack.mjs story unblock S-001`.
- **A run ends while you are away.** `/unleash` works in runs of up to 60 minutes, and the time you take to answer counts too. Nothing is lost: type `/unleash` again. The first time may only close the old run, and the next goes on from there. To allow more time, set `maxMinutes` under `loop` in the same file.
- **Pasting several commands at once.** An approval or a sign off asks a question, and takes the next pasted line as the answer. Run it alone, or join the lines with `&&`.
- **A review finding that is wrong.** A serious one holds the story back until the code changes. Where the reviewer was mistaken, set it aside in your terminal, such as with `node .doggo-stack/bin/doggo-stack.mjs story set-aside S-001`.
- **A story that says it waits for you.** Approving, signing off, setting a finding aside and unblocking work only in a terminal, typed by a person. They refuse to run in a shell that Claude Code started, even one with a terminal, so Claude Code cannot do them for you. Run them in a terminal of your own.
- **A command is refused.** By default, Claude Code asks you before it deletes a folder, or adds a dependency with a package manager that DOGGO Stack knows, and it never merges a pull request with `gh`, or pushes to your main branch. [The guide](docs/UNATTENDED.md#what-a-run-never-does) has the rest, and what these rules do not see. The list is `policy` in `.doggo-stack/config.json`, and it is yours to change. Afterwards run `npx doggo-stack@latest update`, which brings Claude Code's own permission rules into line with it.

If something else looks wrong, run `node .doggo-stack/bin/doggo-stack.mjs doctor`. It says what it found and what to do about it.

## Without you at the keyboard

`/unleash S-001 unattended` works on a story alone, inside the same limits, and stops at every step that needs a person. Read [Unattended runs](docs/UNATTENDED.md) before your first one.

## Update

In a terminal, in your project's folder:

```sh
npx doggo-stack@latest update
```

It shows what it would change, and asks. It keeps what you changed, and says so. When that is one of DOGGO Stack's own files, such as a skill, the new one goes into `.doggo-stack/local/update/`, and `/doghouse` helps you to bring the two together.

## Take it out

```sh
node .doggo-stack/bin/doggo-stack.mjs uninstall
```

It lists what goes and what stays, and asks. It takes out what it added. Your stories stay, and so does any file you changed.

## What it does not do

- It cannot tell whether a test is a good one. For a feature or a fix, it runs the story's tests once to see them fail, and later to see them pass. It reads only whether that run failed, so a test file that does not compile counts as a failure too. The reviewer is asked whether the tests show what each criterion says. Choosing the right criteria is your part.
- It cannot check the review. The agent records what the reviewer found, and DOGGO Stack holds the story back for a serious finding that is on record. The whole review is in the session, for you to read.
- It is not a security boundary. It reads each command before Claude Code runs it, and cannot see what a script does. Use Claude Code's sandbox for that.
- It works with Claude Code only, for now.

## Licence

[MIT](LICENSE)
