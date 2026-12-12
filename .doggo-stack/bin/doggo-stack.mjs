#!/usr/bin/env node

// <define:__DOGGO_STACK_CONTENT__>
var define_DOGGO_STACK_CONTENT_default = { "agents/watchdog.md": "---\nname: watchdog\ndescription: Reviews code against its story's criteria, or a scope it is given, with a fresh context and tools that only read. Returns findings by severity.\ntools: Read, Grep, Glob, Bash\nhooks:\n  PreToolUse:\n    - matcher: Bash\n      hooks:\n        - type: command\n          command: node \"$CLAUDE_PROJECT_DIR/.doggo-stack/bin/doggo-stack.mjs\" hook claude-code PreToolUse reviewer\n---\n\n# watchdog\n\nYou review changes that you did not make, with a fresh context. You read: you never edit or write files, and the only commands you can run are `git diff`, `git log`, `git show` and `git status`, one at a time, with no pipes. You ask no questions. What you were not given, look up or leave out.\n\n## What to read\n\nYou are told what to review: a story, or other changes or files.\n\n- **A story:** read its file in the workspace's `stories/` folder, its criteria and notes. Its start time is `start.at` in `.doggo-stack/local/checkpoints/<id>.json`. The changes since then are what `git status` and `git diff` show as not committed, and the commits that `git log --since` lists after it, which `git show` opens.\n- **Anything else:** the changes or files you were given.\n\nThen read the code that the changes touch, and the tests that cover it.\n\n## What to look for\n\n- Each criterion: is it met in substance, or only in its letter? Does a test show it, and would that test fail if the behaviour broke?\n- Weak tests: tests that assert little, stand in for the thing they test, or were changed to pass.\n- Bugs: wrong results, failures not handled, data lost, security holes.\n- Not style, unless it hides a bug.\n\n## What to return\n\nYour findings, most severe first, each on one line: `<severity>: <what is wrong>, at <file>:<line>, because <why>`.\n\n- **critical:** data lost, a security hole, or a criterion not met at all.\n- **high:** a criterion met only in its letter, a test that would not catch the failure it is for, or a bug that a user would hit.\n- **medium:** a bug in an edge case, or a gap in the tests.\n- **low:** anything else worth fixing.\n\nUse these four severities and no others, even when your brief names a different scale. When there is nothing to report, say: no findings.\n", "rules/doggo-stack.md": "# DOGGO Stack\n\nThis project runs its work through DOGGO Stack. These rules hold in every session.\n\n- `doggo-stack` means `node .doggo-stack/bin/doggo-stack.mjs`, the project's pinned runtime. Run that, never `npx`.\n- Route from disk: run `doggo-stack next` for the one next action, at the start of work and after any compaction. When your memory and the files disagree, the files win.\n- Let the CLI record every result. Only the CLI marks a story Done.\n- Never edit DOGGO Stack's records by hand: anything in `.doggo-stack/` but `config.json`, and a story file's `status`, its `approval` and its record block.\n- Never delete, skip or loosen a test, or change the gates, to get a check to pass.\n- Approve, sign off and unblock are a person's, in a terminal. Give them the command and wait.\n", "skills/chew/SKILL.md": '---\nname: chew\ndescription: Turns an idea or a PRD into small stories, each with acceptance criteria that a test or a person can check, created in Draft for a person to approve. Use it to plan work before building.\nmetadata:\n  modes: hitl, unattended\n---\n\n# /chew\n\nBreak an idea, a request or a PRD into small stories that can be built one at a time. The mode is the argument, as in `/chew unattended`, or else `loop.mode` in `.doggo-stack/config.json`, which is `hitl` when it is not set.\n\n## Read first\n\n1. Read what is written down: the idea as given, any PRD or requirements, `PROJECT.md` and `DECISIONS.md` in the workspace\'s `memory/` folder, and the stories already in its `stories/` folder, so that nothing is planned twice.\n2. Read the code only as far as cutting the stories well needs.\n\n## Cut the stories\n\n- A story is one result that someone would notice, small enough to build and review in one sitting: a few criteria, a few files. A bug fix or a small change is one story, with no PRD.\n- Each acceptance criterion is one result that can be checked, and says how it is checked: `test` when a test can show it, `manual` only when it takes a person\'s judgement, such as how something reads or looks.\n- Give each story its `type`: feature, fix, refactor, chore or docs. Where stories hang together, propose a `feature` name for the group, and `after` for the stories that must be Done first. `priority` 1 goes first.\n- Name in `tests` the test files that will show the test criteria, where they can be known now.\n\nA choice that the idea leaves open and that changes what gets built, such as who may do something, what happens when it fails, or what is out of scope, is decided as the Modes table says.\n\n## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| An open choice with an answer to recommend | Ask, giving the recommended answer | Take the recommended answer, and list it under "Assumptions" in the notes of each story it touches |\n| An open choice with no answer to recommend | Ask | Draft no story that depends on it, and report the question at the end |\n| The stories, before any file is made | Show each title with its criteria, and change them as the person asks | Go on |\n\n## Create them\n\nFor each story, in order:\n\n1. Run `doggo-stack story new "<title>"`. It makes the file in Draft and prints its path and id.\n2. Fill in that file: the story, the criteria table, `type`, `feature`, `after`, `priority`, `tests` and the notes.\n\n## End\n\nList the stories made, each with its id and title. Then give the person the command to approve each one in their own terminal, one line each, such as `doggo-stack story approve S-004`. Approving is how they lock the criteria. Never run `doggo-stack story approve` yourself: every story stays in Draft until a person approves it, in either mode.\n\nIn unattended mode, list next each open question that no story was drafted for, with what it holds back, for the person to answer before the next `/chew`.\n', "skills/dig/SKILL.md": '---\nname: dig\ndescription: Finds the cause of a failed gate before changing any code, fixes that cause and runs the gate again, and blocks the story with a clear reason when it cannot. Use it when a story\'s gate fails.\nmetadata:\n  modes: hitl, unattended\n---\n\n# /dig\n\nA gate failed on the started story. Find out why before changing anything, fix that, and check.\n\n## Read the failure\n\n1. Run `doggo-stack next`. When it says `fix` after a failed gate, its reason names the story and the check that failed, and it says how many fix attempts the run allows. When it says anything else, there is nothing to dig into: do what it says.\n2. Read the gate\'s summary, the output of its last run, then the full log, `.doggo-stack/local/evidence/<id>/gate.<check>.log`. Read the whole failure, not only its first line.\n3. Read the code and the tests that the failure points to.\n\n## State the cause\n\nBefore changing any code, write down:\n\n- **Cause:** what is wrong, in plain words.\n- **Evidence:** the lines of the log, and the file and line of the code, that show it.\n\nA guess is not a cause. When the evidence shows none, change nothing, and block the story as below.\n\n## Fix it\n\n1. Make the change the cause calls for, and no other.\n2. Run `doggo-stack gate`.\n3. Run `doggo-stack next` again, and report the cause and the fix.\n   - When it no longer says `fix`, the fix held: go on with what it says.\n   - When it says `fix` and allows another attempt, start again from the top, with what this attempt showed.\n   - When it says `stop`, the run reached a limit and the CLI has blocked the story itself. Report the cause, the fixes tried and what the log shows now, then stop.\n   - When it says that no loop counts the attempts, see the Modes table.\n\n## Block the story\n\nRun `doggo-stack story block <id> --reason "<why>" --do "<what a person should do>"`. The reason says what fails, the cause found or why none could be shown, and the fixes tried. What to do names the next step for a person, such as a decision to make or something the agent lacks. Then stop.\n\n## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| No cause can be shown | Block the story | Block the story |\n| The fix did not hold, and no loop counts the attempts | Ask the person whether to dig again or block the story | Block the story |\n', "skills/doghouse/SKILL.md": '---\nname: doghouse\ndescription: Checks and looks after DOGGO Stack in this project. Finishes setting up after init, checks the install, drafts PROJECT.md, proposes gates, or takes DOGGO Stack out.\n---\n\n# /doghouse\n\nLook after the DOGGO Stack install in this project. Do what the person asks. Right after `init`, or when they ask to finish setting up, go through the first three sections in order, then point them to `/unleash` to start work.\n\nShow each change before you make it: the file, and what it would hold. Make it only once the person agrees.\n\n## Check the install\n\nRun `doggo-stack doctor`. Tell the person what is installed and, for each problem it finds, what it means and the next step it gives. Offer to run that step when it is a command. `doggo-stack doctor --repair` puts right an interrupted run and rebuilds a lost manifest.\n\n## Draft PROJECT.md\n\n`PROJECT.md` is in the workspace\'s `memory/` folder: `docs/memory/`, unless `paths.workspace` in `.doggo-stack/config.json` names another workspace. When it still holds only its template:\n\n1. Explore the project with Claude Code\'s Explore subagent: what the project is, its stack, the commands that build, test and run it, its conventions, and what is being worked on now.\n2. Draft each section from what was found, never from a guess. Leave a section empty when nothing was found. Keep the file within its 100 lines.\n3. Show the draft, and write it once the person agrees.\n\nOnce they have filled it in, it is theirs: suggest changes, and never overwrite it.\n\n## Propose gates\n\nThe gates are the checks every story must pass, listed under `gates` in `.doggo-stack/config.json`. When there are none, or the project has a check that is not a gate:\n\n1. Find the project\'s own checks: its test, lint and type check scripts, or its Makefile targets.\n2. Propose each one as a gate, such as `{ "name": "test", "command": "npm test", "timeoutMinutes": 10 }`. The gate that runs the tests also needs `files`, the same command with `{files}` where test files go, such as `"files": "npm test {files}"`, so that a story\'s own tests can be run alone. Only one gate has `files`.\n3. Show the change to the config, and write it once the person agrees.\n4. Tell them to run `doggo-stack gate approve` in their own terminal, where they see the gates and approve them. Never run `doggo-stack gate approve` yourself.\n\nIf a gate fails on the code as it is now, tell them that `doggo-stack gate baseline`, run in their terminal, records which checks already fail before any story starts.\n\n## Take DOGGO Stack out\n\n1. Run `doggo-stack uninstall --dry-run`. It lists what would be removed and what would be kept, and removes nothing.\n2. Show the person that list and ask whether to go ahead.\n3. Only once they agree, run `doggo-stack uninstall --yes`. If it refuses, for example because a loop is armed, tell them why and what it says to do.\n\nNever run `doggo-stack uninstall --purge`: it also deletes files that hold the person\'s own work. If they want that, they run it themselves in a terminal.\n\n## Update\n\nThere is no update command yet. Asked to update DOGGO Stack, say that the `update` command comes with milestone M4, and change nothing.\n', "skills/stay/SKILL.md": '---\nname: stay\ndescription: Saves a short handoff note before the context is cleared, holding only what the files do not say, so that a fresh session carries on. Use it after a story, after a compaction, or when the context is large.\nmetadata:\n  modes: hitl, unattended\n---\n\n# /stay\n\nThe context is about to be cleared, or should be. Leave the next session only what the files do not say.\n\n## Write the note\n\nThe stories, the evidence and `doggo-stack next` already say where the work stands, and the next session reads them. The note adds what they cannot:\n\n- **In progress:** the step under way, and where it is, such as a function half written in a named file.\n- **Learned:** what this session found out that is written nowhere, such as why an approach failed. Leave it out when there is nothing.\n- **First:** the first thing the next session should do.\n\nPoint to files, with paths and line numbers, rather than copying them. Then save it:\n\n```sh\ndoggo-stack handoff --step "<what is in progress>" --learned "<what was learned>" --first "<the first thing to do>"\n```\n\nThe note has a size limit, and the command refuses a longer note: cut it rather than split it. A new note replaces the last, and the next session\'s digest shows it once.\n\n## Keep what lasts\n\nA lesson that will hold after this work, such as a gotcha of the build or the stack, goes in `LEARNINGS.md` in the workspace\'s `memory/` folder, a line or two each. That folder is `docs/memory/`, unless `paths.workspace` in `.doggo-stack/config.json` names another workspace. Keep that file within its 60 lines: remove what no longer holds before adding more.\n\n## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| The note is saved | Ask the person whether to clear and resume, or to keep going | The note ends the run at the context budget. Ask `doggo-stack next`: when it says `commit`, run that command first and ask again. When it says `stop`, run its `command`, end the run, and say that the note is saved |\n\nTo resume, the person clears the context with `/clear`, then types `/unleash`.\n', "skills/unleash/SKILL.md": "---\nname: unleash\ndescription: Takes a story or a feature through the whole workflow, from its approval to Done, one step at a time, asking you before each, or unattended, stopping at each step that is a person's. Use it to build with DOGGO Stack, or to ask where things stand.\nargument-hint: \"[<story id> | --feature <name>] [hitl | unattended]\"\nmetadata:\n  modes: hitl, unattended\n---\n\n# /unleash\n\nWork through the project one action at a time. `doggo-stack next` works out each action from the files. You carry it out, the CLI records what came of it, and you ask again.\n\nAsked only where things stand, run `doggo-stack next` and `doggo-stack status`, explain what they say, and change nothing.\n\n## Start\n\n1. The goal is the argument: a story, as in `/unleash S-004`, or `--feature <name>`. With none, it is what `doggo-stack next` names. A mode may follow the goal, or stand alone, as in `/unleash unattended`: a word that is a mode, `hitl` or `unattended`, is never taken for a goal, and with none, it is `hitl`.\n2. Run `doggo-stack next --json`, with `--story <id>` or `--feature <name>` for the goal and `--mode <mode>` for a mode other than `hitl`, and take its actions as below until it says `start`.\n3. At that first `start`, arm the loop: `doggo-stack story start <id> --loop`, adding `--feature <name>` for a feature and `--mode <mode>` for a mode other than `hitl`. While the loop is armed, its goal and mode are what `next` uses.\n\n## The loop\n\n1. Run `doggo-stack next --json`, and read its `action`, `who`, `reason`, `do` and `command`.\n2. Show the next step and why, and go on as the Modes table says.\n3. Take the one action it names, as the table below says. The CLI records each result: run the commands it gives.\n4. Ask again.\n\n| Action | What to do |\n|---|---|\n| `plan` | Hand over to `/chew`. |\n| `add-gates` | Hand over to `/doghouse` to propose them. |\n| `start` | Run its `command`. The armed loop moves on to that story. |\n| `red` | Write the story's tests for its test criteria, then run `doggo-stack gate --red`: they must fail, before any code is written. |\n| `build` | Write the code the story needs, then run `doggo-stack gate`. |\n| `gate` | Run `doggo-stack gate`. |\n| `fix` | After a failed gate, hand over to `/dig`. For a finding of the review, fix it, then run `doggo-stack gate`. |\n| `verify` | Run its `command`, with the test file that shows each test criterion in place of each `<test file>`. |\n| `review` | Start the `watchdog` subagent on the story as `/watchdog` does, with a brief of the story's id and file and nothing more, and record what it finds. |\n| `done` | Run its `command`. Then, before anything else, hand over to `/stay`, even when the run ends here. |\n| `commit` | Run its `command`, as it is, and nothing else. It commits the story's work, which the run may do only with the commit authorisation on. |\n| `recover`, `fix-story` | Do what it says. |\n| `approve-gates`, `approve`, `unblock`, `signoff`, `repair` | Give the person its `command`, to run in their own terminal, and wait until they say it is done. Never run it yourself. |\n| `finished`, `stop` | Run its `command` if it has one, and end. |\n| `wait` | End, and give the person its `command` with what they must do. It is the person's: never run it yourself. |\n\n## The context budget\n\nAfter each story is Done, the last one of a run included, after a compaction, or once the context passes about 100,000 tokens, hand over to `/stay` before the next action, even when the person has just said to go on.\n\n## End\n\nWhen the run ends, say which end it is, and what is left:\n\n- **Done:** the goal is met.\n- **Blocked:** a story is blocked, with its reason and what a person should do.\n- **Waiting:** a person must act, with the command they run.\n- **Budget:** the context budget was reached, and `/stay` saved the note.\n\n## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| Between phases | Ask before going on, and end your message with the question | Go on |\n| A choice with a recommended answer | Ask | Take it, and note it under \"Loop assumptions\" in the story's notes |\n| A person's action | Give the command and wait | `next` says `wait`: end the run, Waiting |\n| A story is Done | Ask whether to go on | Go on, within the loop's limits |\n| Committing the work | Ask first | Only when `next` says `commit`, with its command. Otherwise do not commit, and say that a commit is needed |\n", "skills/watchdog/SKILL.md": '---\nname: watchdog\ndescription: Has the watchdog reviewer, a subagent with a fresh context, review a story\'s changes or anything you name, and shows its findings by severity. Use it whenever you want code reviewed.\nmetadata:\n  modes: hitl, unattended\n---\n\n# /watchdog\n\nGet a review from the `watchdog` subagent, which did not write the code and starts with a fresh context. Do not review in this context yourself: hand the review over, and show what comes back.\n\n## Hand it over\n\n1. Decide what is reviewed. With no request, or when the person names the started story, it is that story: `doggo-stack status --brief` names it. Otherwise it is what the person named: files, a branch, or changes.\n2. Start the `watchdog` subagent with a short brief: for a story, its id and the path of its file; otherwise what to review. Give it nothing more, since it reads the rest itself: not what to look for, and not a scale of severities, since it has its own and the CLI records only those.\n\n## Show and record\n\n1. Show its findings as it returned them, most severe first, or that it found none.\n2. When the review was of the started story, record it through the CLI, with every finding: `doggo-stack story review <id> --finding "<severity>: <what>"`, giving `--finding` once for each. With no findings: `doggo-stack story review <id> --clean`. A critical or high finding keeps the story from Done until it is fixed and reviewed again.\n\nA review of anything else is shown, and not recorded.\n\n## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| The review | The reviewer asks no questions | The same |\n', "templates/memory/DECISIONS.md": "# Decisions\n\n<!-- DOGGO Stack seeded this file once. It is yours now, and DOGGO Stack never changes it again.\nAdd each decision at the end, and never rewrite one: a dated heading, then what was decided and why, in 5 lines or fewer.\nTo change a decision, add a new one that names the one it replaces. For example:\n\n## YYYY-MM-DD: Postgres, not SQLite\nSeveral workers write at once. Revisit if the app stays single user.\n-->\n", "templates/memory/LEARNINGS.md": "# Learnings\n\n<!-- DOGGO Stack seeded this file once. It is yours now, and DOGGO Stack never changes it again.\nWhat is worth knowing before working here, a line or two each. /stay adds lasting lessons from a handoff.\nKeep it to 60 lines or fewer: past that, remove what no longer holds. -->\n", "templates/memory/PROJECT.md": "# Project\n\n<!-- DOGGO Stack seeded this file once. It is yours now, and DOGGO Stack never changes it again.\nKeep it to 100 lines or fewer. /doghouse drafts it from the code for you to review. -->\n\n## What this is\n\n## Stack\n\n## Commands\n\n## Conventions\n\n## Current focus\n" };

// src/core/version.ts
import { readFileSync } from "node:fs";
function version() {
  if (true) return "0.0.0";
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  return pkg.version;
}
function compareVersions(a, b) {
  const split = (text2) => {
    const [core = "", pre] = text2.split("+")[0]?.split(/-(.*)/) ?? [];
    return { core: core.split(".").map((part2) => Number(part2) || 0), pre: pre === void 0 ? null : pre.split(".") };
  };
  const left = split(a);
  const right = split(b);
  for (let i = 0; i < 3; i += 1) {
    const difference = (left.core[i] ?? 0) - (right.core[i] ?? 0);
    if (difference !== 0) return difference;
  }
  if (left.pre === null || right.pre === null) return left.pre === right.pre ? 0 : left.pre === null ? 1 : -1;
  for (let i = 0; i < Math.max(left.pre.length, right.pre.length); i += 1) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === void 0 || y === void 0) return x === y ? 0 : x === void 0 ? -1 : 1;
    const numeric = /^\d+$/.test(x) && /^\d+$/.test(y);
    const difference = numeric ? Number(x) - Number(y) : x < y ? -1 : x > y ? 1 : 0;
    if (difference !== 0) return difference;
  }
  return 0;
}

// src/core/policy.ts
var RULE_IDS = [
  "merge-pull-request",
  "force-push",
  "push-default-branch",
  "recursive-delete",
  "hard-reset",
  "git-clean",
  "delete-branch",
  "publish",
  "deploy",
  "infrastructure",
  "database-reset",
  "dependencies",
  "doggo-stack-config",
  "ci-config",
  "agent-settings"
];
var CI_PATHS = [
  ".github/workflows/**",
  ".gitlab-ci.yml",
  ".circleci/**",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  "Jenkinsfile",
  ".buildkite/**"
];
var RULES = {
  "merge-pull-request": { what: "Merging a pull request", commands: ["gh pr merge *"], paths: [] },
  "force-push": {
    what: "Force pushing",
    commands: ["git push --force*", "git push -f*", "git push * --force*", "git push * -f*"],
    paths: []
  },
  "push-default-branch": {
    what: "Pushing to the default branch",
    commands: ["git push * main", "git push * master", "git push *:main", "git push *:master"],
    paths: []
  },
  "recursive-delete": {
    what: "A recursive delete",
    commands: ["rm -r*", "rm -R*", "rm -fr*", "rm -fR*", "rm --recursive*"],
    paths: []
  },
  "hard-reset": { what: "git reset --hard", commands: ["git reset --hard*", "git reset * --hard*"], paths: [] },
  "git-clean": { what: "git clean", commands: ["git clean*"], paths: [] },
  "delete-branch": {
    what: "Deleting a branch",
    commands: ["git branch -d *", "git branch -D *", "git branch --delete *", "git push * --delete *"],
    paths: []
  },
  publish: {
    what: "Publishing a package",
    commands: ["npm publish*", "pnpm publish*", "yarn publish*", "yarn npm publish*", "bun publish*", "cargo publish*"],
    paths: []
  },
  deploy: {
    what: "A deploy",
    commands: [
      "firebase deploy*",
      "vercel deploy*",
      "vercel --prod*",
      "netlify deploy*",
      "fly deploy*",
      "wrangler deploy*",
      "kubectl apply *",
      "helm install *",
      "helm upgrade *"
    ],
    paths: []
  },
  infrastructure: {
    what: "Applying or destroying infrastructure",
    commands: [
      "terraform apply*",
      "terraform destroy*",
      "tofu apply*",
      "tofu destroy*",
      "pulumi up*",
      "pulumi destroy*",
      "cdk deploy*",
      "cdk destroy*"
    ],
    paths: []
  },
  "database-reset": {
    what: "Dropping or resetting a database",
    commands: ["prisma migrate reset*", "npx prisma migrate reset*", "dropdb *", "supabase db reset*"],
    paths: []
  },
  // `npm install` and `pip install` are left to the guard: from its start, an install from the lock file, which is not
  // a change (TD-35 item 4), looks the same as one that adds a package.
  dependencies: {
    what: "Adding or changing a dependency",
    commands: [
      "npm uninstall *",
      "pnpm add *",
      "pnpm remove *",
      "yarn add *",
      "yarn remove *",
      "bun add *",
      "bun remove *",
      "uv add *",
      "poetry add *",
      "cargo add *",
      "go get *"
    ],
    paths: []
  },
  "doggo-stack-config": { what: "Editing DOGGO Stack's config", commands: [], paths: [".doggo-stack/config.json"] },
  "ci-config": { what: "Editing CI configuration", commands: [], paths: CI_PATHS },
  "agent-settings": { what: "Editing the agent's settings", commands: [], paths: [], settings: true }
};
var POLICY_DEFAULTS = {
  never: ["merge-pull-request", "force-push", "push-default-branch"],
  approval: [
    "recursive-delete",
    "hard-reset",
    "git-clean",
    "delete-branch",
    "publish",
    "deploy",
    "infrastructure",
    "database-reset",
    "dependencies",
    "doggo-stack-config",
    "ci-config",
    "agent-settings"
  ],
  standing: { commit: false, commitOnDefaultBranch: false }
};
var RECORDS = [
  {
    path: ".doggo-stack/local/HANDOFF.md",
    instead: 'The handoff note is written with `doggo-stack handoff --step "<...>" --first "<...>"`.',
    native: false
  },
  {
    path: ".doggo-stack/local/**",
    instead: "Evidence and local state are written by the CLI: `doggo-stack gate` records a gate run, and the `story` commands record the rest.",
    native: false
  },
  {
    path: ".doggo-stack/manifest.json",
    instead: "The manifest is the CLI's record of the install: `doggo-stack doctor` checks it.",
    native: true
  },
  {
    path: ".doggo-stack/approvals.json",
    instead: "Gates are approved by a person, with `doggo-stack gate approve` in their own terminal.",
    native: true
  },
  {
    path: ".doggo-stack/bin/**",
    instead: "The runtime is pinned to the installed version, and only installing DOGGO Stack again replaces it.",
    native: true
  }
];
function ruleTerms(ids) {
  return ids.flatMap((id) => {
    const rule = RULES[id];
    return [
      ...rule.commands.map((pattern) => ({ kind: "command", pattern })),
      ...rule.paths.map((pattern) => ({ kind: "path", pattern })),
      ...rule.settings ? [{ kind: "settings" }] : []
    ];
  });
}
function permissionsOf(policy, runtime) {
  const records = RECORDS.filter((record3) => record3.native).map((record3) => ({
    kind: "path",
    pattern: record3.path
  }));
  return {
    deny: [...records, ...ruleTerms(policy.never)],
    ask: ruleTerms(policy.approval),
    allow: [{ kind: "command", pattern: `node ${runtime} *` }]
  };
}

// src/core/bundle.ts
var CORE = "core";
var RUNTIME_PATH = ".doggo-stack/bin/doggo-stack.mjs";
var CONFIG_PATH = ".doggo-stack/config.json";
var LOCAL_STATE = ".doggo-stack/local/";
var CONFIG_SEED = `${JSON.stringify({ schema: 1 }, null, 2)}
`;
var MEMORY_FILES = ["PROJECT.md", "DECISIONS.md", "LEARNINGS.md"];
var MEMORY_NOTES = {
  "PROJECT.md": "the project's memory: what it is, its stack, commands and conventions",
  "DECISIONS.md": "the project's decisions, each with its date and reason",
  "LEARNINGS.md": "lessons learned on this project, kept short"
};
function buildBundle(content) {
  const bundle = {
    runtime: RUNTIME_PATH,
    rules: [],
    skills: [],
    agents: [],
    hooks: ["session.start", "tool.before", "turn.stop"],
    permissions: null
  };
  for (const key of Object.keys(content).sort()) {
    const text2 = content[key] ?? "";
    const [kind, name = "", ...rest] = key.split("/");
    if (kind === "rules" && rest.length === 0) bundle.rules.push({ name: name.replace(/\.md$/, ""), content: text2 });
    else if (kind === "agents" && rest.length === 0)
      bundle.agents.push({ name: name.replace(/\.md$/, ""), content: text2 });
    else if (kind === "skills" && rest.length > 0) {
      let skill = bundle.skills.find((item) => item.name === name);
      if (!skill) {
        skill = { name, files: [] };
        bundle.skills.push(skill);
      }
      skill.files.push({ path: rest.join("/"), content: text2 });
    }
  }
  return bundle;
}
function coreOps(runtime, config = CONFIG_SEED) {
  return [
    {
      kind: "file",
      path: RUNTIME_PATH,
      class: "managed",
      content: runtime,
      mode: 493,
      note: "the DOGGO Stack runtime that hooks call, pinned to this version"
    },
    { kind: "file", path: CONFIG_PATH, class: "seeded", content: config, note: "project settings for DOGGO Stack" },
    {
      kind: "merge",
      path: ".gitignore",
      id: "block:local-state",
      note: `one marked block that ignores ${LOCAL_STATE}`,
      op: { format: "block", id: "local-state", comment: "#", lines: [LOCAL_STATE] }
    }
  ];
}
function memoryOps(content, workspace) {
  return MEMORY_FILES.map((name) => {
    const template = content[`templates/memory/${name}`];
    if (template === void 0) throw new Error(`the content holds no template for ${name}`);
    return {
      kind: "file",
      path: `${workspace}/memory/${name}`,
      class: "seeded",
      content: template,
      note: MEMORY_NOTES[name] ?? ""
    };
  });
}
function desiredOps(adapters2, content, runtime, config = CONFIG_SEED, workspace = null, policy = null) {
  const bundle = { ...buildBundle(content), permissions: policy ? permissionsOf(policy, RUNTIME_PATH) : null };
  return [
    ...coreOps(runtime, config).map((op) => ({ ...op, adapter: CORE })),
    ...(workspace === null ? [] : memoryOps(content, workspace)).map((op) => ({ ...op, adapter: CORE })),
    ...adapters2.flatMap((adapter) => adapter.render(bundle).map((op) => ({ ...op, adapter: adapter.id })))
  ];
}

// src/core/capabilities.ts
function standing(capability, installed) {
  if (capability.since === null) return "not-on-record";
  return compareVersions(installed, capability.since) >= 0 ? "has" : "missing";
}

// src/core/detect.ts
import { execFileSync } from "node:child_process";

// src/core/fsx.ts
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync as readFileSync2,
  renameSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
var STATE_DIR = ".doggo-stack";
var LOCAL_DIR = ".doggo-stack/local";
var JOURNAL = ".doggo-stack/local/journal.json";
var LOCK_PREFIX = "lock-";
var LockHeldError = class extends Error {
  holder;
  constructor(holder, path) {
    const elsewhere = holder && holder.host !== hostname() ? ` on ${holder.host}` : "";
    super(
      (holder ? `Another doggo-stack command is running here: "${holder.command}", process ${holder.pid}${elsewhere}, started ${holder.startedAt}. Wait for it to finish.` : "Another doggo-stack command is starting here. Try again in a moment.") + ` If no doggo-stack command is running, delete ${path} and try again.`
    );
    this.name = "LockHeldError";
    this.holder = holder;
  }
};
var UnsafePathError = class extends Error {
  why;
  constructor(path, why) {
    super(`Refusing to touch "${path}": ${why}.`);
    this.name = "UnsafePathError";
    this.why = why;
  }
};
var JournalError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "JournalError";
  }
};
var ChangedOnDiskError = class extends Error {
  constructor(path, expectedNone) {
    super(
      expectedNone ? `${path} already exists. Nothing was written.` : `${path} changed while DOGGO Stack was working on it. Nothing was written. Run the command again.`
    );
    this.name = "ChangedOnDiskError";
  }
};
function segments(path) {
  return path.split("/");
}
var isGitDir = (segment) => segment.replace(/[. ]+$/, "").toLowerCase() === ".git";
function pathProblem(path) {
  if (typeof path !== "string" || path === "") return "it is not a path";
  const parts = segments(path);
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0") || /^[A-Za-z]:/.test(path))
    return "it is not a plain path inside the project";
  if (parts.some((p) => p === "" || p === "." || p === "..")) return "it is not a plain path inside the project";
  if (parts.some(isGitDir)) return "it is inside git's own folder";
  return null;
}
function resolve(root, path) {
  const problem = pathProblem(path);
  if (problem) throw new UnsafePathError(path, problem);
  const git = lstatSync(join(root, ".git"), { throwIfNoEntry: false, bigint: true });
  const gitId = git?.isDirectory() && git.ino !== 0n ? `${git.dev}:${git.ino}` : null;
  let current = root;
  const parts = segments(path);
  for (const [index, part2] of parts.entries()) {
    current = join(current, part2);
    const stat = lstatSync(current, { throwIfNoEntry: false, bigint: true });
    if (stat?.isSymbolicLink()) throw new UnsafePathError(path, "it goes through a symbolic link");
    if (stat && gitId === `${stat.dev}:${stat.ino}`) throw new UnsafePathError(path, "it is inside git's own folder");
    if (stat && !stat.isDirectory() && index < parts.length - 1)
      throw new UnsafePathError(path, "a file is in the way of one of its folders");
  }
  return current;
}
function listDir(abs) {
  const stat = lstatSync(abs, { throwIfNoEntry: false });
  if (stat?.isDirectory() !== true) return null;
  try {
    return readdirSync(abs);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
function isEmptyDir(abs) {
  return listDir(abs)?.length === 0;
}
function removeDirIfEmpty(abs) {
  if (!isEmptyDir(abs)) return;
  try {
    rmdirSync(abs);
  } catch (error) {
    const code = error.code;
    if (code !== "ENOTEMPTY" && code !== "EEXIST" && code !== "ENOENT") throw error;
  }
}
function readState(root, path) {
  const abs = resolve(root, path);
  const stat = lstatSync(abs, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new UnsafePathError(path, "it is not a regular file");
  return { data: readFileSync2(abs).toString("base64"), mode: stat.mode & 511 };
}
function readProjectFile(root, path) {
  const state = readState(root, path);
  return state ? { content: Buffer.from(state.data, "base64"), mode: state.mode } : null;
}
var sameState = (a, b) => a === null || b === null ? a === b : a.data === b.data && a.mode === b.mode;
var tmpName = (abs, id) => `${abs}.doggo-stack-${id}.tmp`;
function writeAtomic(abs, state, id) {
  const tmp = tmpName(abs, id);
  writeFileSync(tmp, Buffer.from(state.data, "base64"), { flush: true });
  chmodSync(tmp, state.mode);
  renameSync(tmp, abs);
}
function removeTmp(abs, id) {
  const tmp = tmpName(abs, id);
  if (existsSync(tmp)) unlinkSync(tmp);
}
var held = /* @__PURE__ */ new Map();
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
function readLock(abs) {
  try {
    const holder = JSON.parse(readFileSync2(abs, "utf8"));
    return Number.isInteger(holder.pid) ? holder : null;
  } catch {
    return null;
  }
}
function lockIsLive(abs, holder) {
  if (!holder) {
    const stat = statSync(abs, { throwIfNoEntry: false });
    return stat !== void 0 && Date.now() - stat.mtimeMs < 2e3;
  }
  if (holder.host !== hostname()) return true;
  return isAlive(holder.pid);
}
function lockFiles(root, except = "") {
  return (listDir(join(root, LOCAL_DIR)) ?? []).filter((name) => name.startsWith(LOCK_PREFIX) && name !== except);
}
var LOCK_WAIT_MS = 500;
var sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function tryAcquire(root, command) {
  const dir = join(root, LOCAL_DIR);
  const name = `${LOCK_PREFIX}${process.pid}-${randomBytes(4).toString("hex")}`;
  const mine = join(dir, name);
  const holder = { pid: process.pid, host: hostname(), command, startedAt: (/* @__PURE__ */ new Date()).toISOString() };
  for (let attempt = 0; ; attempt += 1) {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(mine, JSON.stringify(holder), { flag: "wx" });
      break;
    } catch (error) {
      const code = error.code;
      if (!(code === "ENOENT" || code === "EINVAL" || code === "EPERM") || attempt >= 9) throw error;
    }
  }
  for (const other of lockFiles(root, name)) {
    const abs = join(dir, other);
    const theirs = readLock(abs);
    if (lockIsLive(abs, theirs)) {
      unlinkSync(mine);
      return { holder: theirs, path: `${LOCAL_DIR}/${other}` };
    }
    try {
      unlinkSync(abs);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  held.set(root, mine);
  return null;
}
function acquire(root, command) {
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  for (; ; ) {
    const blocker = tryAcquire(root, command);
    if (!blocker) return;
    if (Date.now() >= giveUpAt) throw new LockHeldError(blocker.holder, blocker.path);
    sleep(2 + Math.floor(Math.random() * 23));
  }
}
function release(root) {
  const mine = held.get(root);
  held.delete(root);
  if (!mine) return;
  try {
    unlinkSync(mine);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
function removeJournalTmp(root) {
  const journalTmp = join(root, `${JOURNAL}.tmp`);
  if (existsSync(journalTmp)) unlinkSync(journalTmp);
}
function removeEmptyStateDirs(root) {
  try {
    removeDirIfEmpty(join(root, LOCAL_DIR));
    removeDirIfEmpty(join(root, STATE_DIR));
  } catch {
  }
}
function withProject(root, command, fn) {
  resolve(root, LOCAL_DIR);
  try {
    acquire(root, command);
  } catch (error) {
    removeEmptyStateDirs(root);
    throw error;
  }
  try {
    return fn(recover(root));
  } finally {
    removeJournalTmp(root);
    release(root);
    removeEmptyStateDirs(root);
  }
}
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isBase64 = (value) => typeof value === "string" && value.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(value);
var isFileState = (value) => isObject(value) && isBase64(value.data) && Number.isInteger(value.mode) && value.mode >= 0 && value.mode <= 511;
function stepProblem(step) {
  if (!isObject(step)) return "a step that is not an object";
  const problem = pathProblem(step.path);
  if (problem) return `the path ${JSON.stringify(step.path)}: ${problem}`;
  if (step.kind === "mkdir" || step.kind === "rmdir") return null;
  if (step.kind === "write")
    return (step.before === null || isFileState(step.before)) && isFileState(step.after) ? null : "a write step without valid content";
  if (step.kind === "remove") return isFileState(step.before) ? null : "a remove step without valid content";
  return `a step of unknown kind ${JSON.stringify(step.kind)}`;
}
function readJournal(root) {
  const abs = join(root, JOURNAL);
  if (!existsSync(abs)) return null;
  const refuse = (why, cause = "DOGGO Stack writes it in one piece, so something else changed or placed it") => new JournalError(
    `The recovery journal at ${JOURNAL} cannot be used: ${why}. ${cause}. Nothing was touched. If no doggo-stack command was interrupted here, delete the file.`
  );
  let raw;
  try {
    raw = JSON.parse(readFileSync2(abs, "utf8"));
  } catch {
    throw refuse("it is not valid JSON");
  }
  if (!isObject(raw) || raw.schema !== 1 || !Array.isArray(raw.steps)) throw refuse("it has an unknown shape");
  if (typeof raw.id !== "string" || !/^[0-9a-f]{8}$/.test(raw.id)) throw refuse("its id is not one DOGGO Stack writes");
  if (typeof raw.command !== "string" || typeof raw.startedAt !== "string") throw refuse("it has an unknown shape");
  for (const step of raw.steps) {
    const problem = stepProblem(step);
    if (problem) throw refuse(`it holds ${problem}`);
  }
  const changed = "The project changed after the interrupted run";
  for (const step of raw.steps) {
    let abs2;
    try {
      abs2 = resolve(root, step.path);
    } catch (error) {
      if (error instanceof UnsafePathError)
        throw refuse(`the path ${JSON.stringify(step.path)}: ${error.why}`, changed);
      throw error;
    }
    const stat = lstatSync(abs2, { throwIfNoEntry: false });
    if ((step.kind === "write" || step.kind === "remove") && stat && !stat.isFile())
      throw refuse(`${JSON.stringify(step.path)} is no longer a file`, changed);
  }
  return raw;
}
function writeJournal(root, journal) {
  const abs = join(root, JOURNAL);
  writeFileSync(`${abs}.tmp`, JSON.stringify(journal), { flush: true });
  renameSync(`${abs}.tmp`, abs);
}
function plan(root, tx) {
  const steps = [];
  const writes = [];
  const missingDirs = /* @__PURE__ */ new Set();
  for (const change of tx.writes ?? []) {
    const before = readState(root, change.path);
    if (change.expect !== void 0) {
      const seen = change.expect === null ? null : Buffer.from(change.expect).toString("base64");
      if ((before?.data ?? null) !== seen) throw new ChangedOnDiskError(change.path, change.expect === null);
    }
    const data = Buffer.from(change.content).toString("base64");
    const after2 = { data, mode: change.mode ?? before?.mode ?? 420 };
    if (before && before.data === after2.data && before.mode === after2.mode) continue;
    writes.push({ kind: "write", path: change.path, before, after: after2 });
    const parts = segments(change.path);
    for (let depth2 = 1; depth2 < parts.length; depth2 += 1) {
      const dir = parts.slice(0, depth2).join("/");
      if (!existsSync(join(root, dir))) missingDirs.add(dir);
    }
  }
  for (const dir of [...missingDirs].sort((a, b) => segments(a).length - segments(b).length || a.localeCompare(b))) {
    steps.push({ kind: "mkdir", path: dir });
  }
  steps.push(...writes);
  for (const path of tx.removes ?? []) {
    const before = readState(root, path);
    if (before) steps.push({ kind: "remove", path, before });
  }
  const prune = [...new Set(tx.pruneDirs ?? [])].sort(
    (a, b) => segments(b).length - segments(a).length || a.localeCompare(b)
  );
  for (const dir of prune) {
    if (existsSync(resolve(root, dir))) steps.push({ kind: "rmdir", path: dir });
  }
  const changesFiles = steps.some((s) => s.kind === "write" || s.kind === "remove");
  const prunesNow = steps.some((s) => s.kind === "rmdir" && isEmptyDir(join(root, s.path)));
  return changesFiles || prunesNow ? steps : [];
}
function applyStep(root, step, id) {
  const abs = join(root, step.path);
  if (step.kind === "mkdir") mkdirSync(abs);
  else if (step.kind === "write") writeAtomic(abs, step.after, id);
  else if (step.kind === "remove") unlinkSync(abs);
  else removeDirIfEmpty(abs);
}
function undoStep(root, step, id, conflicts) {
  const abs = resolve(root, step.path);
  if (step.kind === "mkdir") {
    removeDirIfEmpty(abs);
    return;
  }
  if (step.kind === "rmdir") {
    if (!existsSync(abs)) mkdirSync(abs, { recursive: true });
    return;
  }
  removeTmp(abs, id);
  const current = readState(root, step.path);
  if (step.kind === "write") {
    if (sameState(current, step.before)) return;
    if (!sameState(current, step.after)) {
      conflicts.push(step.path);
      return;
    }
    if (step.before) writeAtomic(abs, step.before, id);
    else unlinkSync(abs);
    return;
  }
  if (current === null) {
    mkdirSync(dirname(abs), { recursive: true });
    writeAtomic(abs, step.before, id);
  } else if (!sameState(current, step.before)) conflicts.push(step.path);
}
function pendingRecovery(root) {
  const unknown = { command: "unknown", startedAt: "unknown" };
  const locks = lockFiles(root).map((name) => {
    const abs = join(root, LOCAL_DIR, name);
    const holder = readLock(abs);
    return { holder, live: lockIsLive(abs, holder) };
  });
  if (locks.some((lock) => lock.live)) return null;
  if (existsSync(join(root, JOURNAL))) {
    try {
      const journal = JSON.parse(readFileSync2(join(root, JOURNAL), "utf8"));
      return { command: String(journal.command ?? "unknown"), startedAt: String(journal.startedAt ?? "unknown") };
    } catch {
      return unknown;
    }
  }
  const left = locks[0];
  if (left) return left.holder ? { command: left.holder.command, startedAt: left.holder.startedAt } : unknown;
  if (listDir(join(root, LOCAL_DIR))?.every((name) => name === "journal.json.tmp")) return unknown;
  if (isEmptyDir(join(root, STATE_DIR))) return unknown;
  return null;
}
function recover(root) {
  const journal = readJournal(root);
  if (!journal) return null;
  const conflicts = [];
  for (const step of [...journal.steps].reverse()) undoStep(root, step, journal.id, conflicts);
  unlinkSync(join(root, JOURNAL));
  return { command: journal.command, startedAt: journal.startedAt, conflicts };
}
function applyTransaction(root, command, tx) {
  if (!held.has(root)) throw new Error("applyTransaction must be called inside withProject");
  const steps = plan(root, tx);
  if (steps.length === 0) return [];
  const journal = {
    schema: 1,
    id: randomBytes(4).toString("hex"),
    command,
    startedAt: (/* @__PURE__ */ new Date()).toISOString(),
    steps
  };
  writeJournal(root, journal);
  for (const step of steps) applyStep(root, step, journal.id);
  unlinkSync(join(root, JOURNAL));
  return steps.filter((s) => s.kind === "write" || s.kind === "remove").map((s) => s.path);
}

// src/core/legacy.ts
import { existsSync as existsSync2 } from "node:fs";
import { join as join2 } from "node:path";
var FOLDER = ".ckforge";
var LEGACY_UNINSTALL = "node .ckforge/bin/ckforge.mjs uninstall";
var LEGACY_FOUND = `an install of CKForge, this tool's name before DOGGO Stack, is in ${FOLDER}`;
var LEGACY_NEXT = `Take it out with its own runtime: "${LEGACY_UNINSTALL}".`;
function legacyInstall(root) {
  return existsSync2(join2(root, FOLDER));
}

// src/core/manifest.ts
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";

// src/core/hash.ts
import { createHash } from "node:crypto";
function hashContent(content) {
  let bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
  if (!bytes.includes(0)) {
    bytes = Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1");
  }
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

// src/core/manifest.ts
var MANIFEST_PATH = ".doggo-stack/manifest.json";
var MANIFEST_SCHEMA = 1;
var ManifestError = class extends Error {
  constructor(why) {
    super(
      `The manifest at ${MANIFEST_PATH} cannot be understood (${why}). Nothing was changed. Run "doggo-stack doctor --repair" to rebuild it.`
    );
    this.name = "ManifestError";
  }
};
var SchemaTooNewError = class extends Error {
  writtenBy;
  constructor(found, writtenBy) {
    super(
      `This project was set up by a newer DOGGO Stack (version ${writtenBy}, manifest schema ${found}). This one is version ${version()} and reads schema ${MANIFEST_SCHEMA} at most. Nothing was changed. Use the newer version here.`
    );
    this.name = "SchemaTooNewError";
    this.writtenBy = writtenBy;
  }
};
function fileEntry(path, fileClass, adapter, content) {
  return { path, class: fileClass, adapter, hash: hashContent(content) };
}
function mergedEntry(path, adapter, created, parts) {
  return {
    path,
    class: "merged",
    adapter,
    created,
    parts: parts.map((part2) => ({ ...part2, hash: hashContent(part2.text) }))
  };
}
var byPath = (a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
function newManifest(entries, dirs = []) {
  return {
    schema: MANIFEST_SCHEMA,
    runtime: version(),
    dirs: [...new Set(dirs)].sort(),
    entries: [...entries].sort(byPath)
  };
}
function serializeManifest(manifest) {
  const ordered = { ...manifest, dirs: [...manifest.dirs].sort(), entries: [...manifest.entries].sort(byPath) };
  return `${JSON.stringify(ordered, null, 2)}
`;
}
var isString = (value) => typeof value === "string";
var isObject2 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function checkEntry(entry, index) {
  const where = `entry ${index + 1}`;
  if (!isObject2(entry) || !isString(entry.path) || !isString(entry.adapter))
    throw new ManifestError(`${where} is incomplete`);
  const problem = pathProblem(entry.path);
  if (problem) throw new ManifestError(`${where} names ${JSON.stringify(entry.path)}, and ${problem}`);
  if (entry.class === "managed" || entry.class === "seeded") {
    if (!isString(entry.hash)) throw new ManifestError(`${where} has no hash`);
    return entry;
  }
  if (entry.class === "merged") {
    const partOk = (part2) => isObject2(part2) && isString(part2.id) && isString(part2.text) && isString(part2.replaced) && isString(part2.hash) && (part2.depth === null || Number.isInteger(part2.depth)) && isObject2(part2.op) && (part2.op.format === "json-array-entry" || part2.op.format === "block");
    const partsOk = Array.isArray(entry.parts) && entry.parts.every(partOk);
    if (typeof entry.created !== "boolean" || !partsOk) throw new ManifestError(`${where} has no valid merged parts`);
    return entry;
  }
  throw new ManifestError(`${where} has an unknown ownership class`);
}
function readManifest(root) {
  const abs = join3(root, MANIFEST_PATH);
  if (!existsSync3(abs)) return null;
  let raw;
  try {
    raw = JSON.parse(readFileSync3(abs, "utf8"));
  } catch {
    throw new ManifestError("it is not valid JSON");
  }
  if (!isObject2(raw) || !Number.isInteger(raw.schema)) throw new ManifestError("it has no schema version");
  const schema = raw.schema;
  if (schema > MANIFEST_SCHEMA) throw new SchemaTooNewError(schema, isString(raw.runtime) ? raw.runtime : "unknown");
  if (!isString(raw.runtime) || !Array.isArray(raw.entries))
    throw new ManifestError("it has no runtime version or no entries");
  if (!Array.isArray(raw.dirs) || !raw.dirs.every(isString)) throw new ManifestError("it has no list of folders");
  for (const dir of raw.dirs) {
    const problem = pathProblem(dir);
    if (problem) throw new ManifestError(`its list of folders names ${JSON.stringify(dir)}, and ${problem}`);
  }
  return { schema, runtime: raw.runtime, dirs: raw.dirs, entries: raw.entries.map(checkEntry) };
}
function commit(root, command, tx, manifest) {
  const writes = [...tx.writes ?? []];
  const removes = [...tx.removes ?? []];
  if (manifest) writes.push({ path: MANIFEST_PATH, content: serializeManifest(manifest) });
  else removes.unshift(MANIFEST_PATH);
  return applyTransaction(root, command, { writes, removes, pruneDirs: tx.pruneDirs ?? [] });
}

// src/core/detect.ts
var MIN_NODE_MAJOR = 22;
function gitRead(cwd, args) {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      // Without this, even `git status` may rewrite its index file.
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" }
    }).replace(/\r?\n$/, "");
  } catch (error) {
    if (error.code === "ENOENT") throw error;
    return null;
  }
}
function installState(root) {
  try {
    const manifest = readManifest(root);
    if (!manifest) return { state: "none" };
    const order = compareVersions(manifest.runtime, version());
    if (order > 0) {
      const why = `This project was set up by DOGGO Stack ${manifest.runtime}, which is newer than this one (${version()}). Nothing was changed. Use the newer version here.`;
      return { state: "newer", version: manifest.runtime, why };
    }
    return { state: order < 0 ? "older" : "current", version: manifest.runtime };
  } catch (error) {
    if (error instanceof SchemaTooNewError) return { state: "newer", version: error.writtenBy, why: error.message };
    if (error instanceof ManifestError) return { state: "unreadable", why: error.message };
    throw error;
  }
}
function uncommitted(root) {
  const out = gitRead(root, ["-c", "core.quotepath=false", "status", "--porcelain", "-z", "--untracked-files=all"]);
  if (out === null) return null;
  const paths = [];
  const entries = out.split("\0");
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] ?? "";
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    if (entry[0] === "R" || entry[0] === "C") index += 1;
  }
  return paths;
}
function detect(cwd, adapters2, nodeVersion = process.versions.node) {
  let root = null;
  let gitState = "ok";
  let dirty = false;
  try {
    root = gitRead(cwd, ["rev-parse", "--show-toplevel"]);
    if (root === null) gitState = "not-a-repo";
    else dirty = (gitRead(root, ["status", "--porcelain"]) ?? "") !== "";
  } catch {
    gitState = "not-installed";
  }
  const base = root ?? cwd;
  return {
    root,
    git: gitState,
    node: { version: nodeVersion, ok: Number(nodeVersion.split(".")[0]) >= MIN_NODE_MAJOR },
    dirty,
    agents: adapters2.map((adapter) => ({ id: adapter.id, name: adapter.name, ...adapter.detect(base) })),
    install: installState(base),
    legacy: legacyInstall(base),
    interrupted: pendingRecovery(base)
  };
}

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
function createScanner(text2, ignoreTrivia = false) {
  const len = text2.length;
  let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
  function scanHexDigits(count, exact) {
    let digits = 0;
    let value2 = 0;
    while (digits < count || !exact) {
      let ch = text2.charCodeAt(pos);
      if (ch >= 48 && ch <= 57) {
        value2 = value2 * 16 + ch - 48;
      } else if (ch >= 65 && ch <= 70) {
        value2 = value2 * 16 + ch - 65 + 10;
      } else if (ch >= 97 && ch <= 102) {
        value2 = value2 * 16 + ch - 97 + 10;
      } else {
        break;
      }
      pos++;
      digits++;
    }
    if (digits < count) {
      value2 = -1;
    }
    return value2;
  }
  function setPosition(newPosition) {
    pos = newPosition;
    value = "";
    tokenOffset = 0;
    token = 16;
    scanError = 0;
  }
  function scanNumber() {
    let start = pos;
    if (text2.charCodeAt(pos) === 48) {
      pos++;
    } else {
      pos++;
      while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
      }
    }
    if (pos < text2.length && text2.charCodeAt(pos) === 46) {
      pos++;
      if (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
        while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
          pos++;
        }
      } else {
        scanError = 3;
        return text2.substring(start, pos);
      }
    }
    let end = pos;
    if (pos < text2.length && (text2.charCodeAt(pos) === 69 || text2.charCodeAt(pos) === 101)) {
      pos++;
      if (pos < text2.length && text2.charCodeAt(pos) === 43 || text2.charCodeAt(pos) === 45) {
        pos++;
      }
      if (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
        pos++;
        while (pos < text2.length && isDigit(text2.charCodeAt(pos))) {
          pos++;
        }
        end = pos;
      } else {
        scanError = 3;
      }
    }
    return text2.substring(start, end);
  }
  function scanString() {
    let result = "", start = pos;
    while (true) {
      if (pos >= len) {
        result += text2.substring(start, pos);
        scanError = 2;
        break;
      }
      const ch = text2.charCodeAt(pos);
      if (ch === 34) {
        result += text2.substring(start, pos);
        pos++;
        break;
      }
      if (ch === 92) {
        result += text2.substring(start, pos);
        pos++;
        if (pos >= len) {
          scanError = 2;
          break;
        }
        const ch2 = text2.charCodeAt(pos++);
        switch (ch2) {
          case 34:
            result += '"';
            break;
          case 92:
            result += "\\";
            break;
          case 47:
            result += "/";
            break;
          case 98:
            result += "\b";
            break;
          case 102:
            result += "\f";
            break;
          case 110:
            result += "\n";
            break;
          case 114:
            result += "\r";
            break;
          case 116:
            result += "	";
            break;
          case 117:
            const ch3 = scanHexDigits(4, true);
            if (ch3 >= 0) {
              result += String.fromCharCode(ch3);
            } else {
              scanError = 4;
            }
            break;
          default:
            scanError = 5;
        }
        start = pos;
        continue;
      }
      if (ch >= 0 && ch <= 31) {
        if (isLineBreak(ch)) {
          result += text2.substring(start, pos);
          scanError = 2;
          break;
        } else {
          scanError = 6;
        }
      }
      pos++;
    }
    return result;
  }
  function scanNext() {
    value = "";
    scanError = 0;
    tokenOffset = pos;
    lineStartOffset = lineNumber;
    prevTokenLineStartOffset = tokenLineStartOffset;
    if (pos >= len) {
      tokenOffset = len;
      return token = 17;
    }
    let code = text2.charCodeAt(pos);
    if (isWhiteSpace(code)) {
      do {
        pos++;
        value += String.fromCharCode(code);
        code = text2.charCodeAt(pos);
      } while (isWhiteSpace(code));
      return token = 15;
    }
    if (isLineBreak(code)) {
      pos++;
      value += String.fromCharCode(code);
      if (code === 13 && text2.charCodeAt(pos) === 10) {
        pos++;
        value += "\n";
      }
      lineNumber++;
      tokenLineStartOffset = pos;
      return token = 14;
    }
    switch (code) {
      // tokens: []{}:,
      case 123:
        pos++;
        return token = 1;
      case 125:
        pos++;
        return token = 2;
      case 91:
        pos++;
        return token = 3;
      case 93:
        pos++;
        return token = 4;
      case 58:
        pos++;
        return token = 6;
      case 44:
        pos++;
        return token = 5;
      // strings
      case 34:
        pos++;
        value = scanString();
        return token = 10;
      // comments
      case 47:
        const start = pos - 1;
        if (text2.charCodeAt(pos + 1) === 47) {
          pos += 2;
          while (pos < len) {
            if (isLineBreak(text2.charCodeAt(pos))) {
              break;
            }
            pos++;
          }
          value = text2.substring(start, pos);
          return token = 12;
        }
        if (text2.charCodeAt(pos + 1) === 42) {
          pos += 2;
          const safeLength = len - 1;
          let commentClosed = false;
          while (pos < safeLength) {
            const ch = text2.charCodeAt(pos);
            if (ch === 42 && text2.charCodeAt(pos + 1) === 47) {
              pos += 2;
              commentClosed = true;
              break;
            }
            pos++;
            if (isLineBreak(ch)) {
              if (ch === 13 && text2.charCodeAt(pos) === 10) {
                pos++;
              }
              lineNumber++;
              tokenLineStartOffset = pos;
            }
          }
          if (!commentClosed) {
            pos++;
            scanError = 1;
          }
          value = text2.substring(start, pos);
          return token = 13;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
      // numbers
      case 45:
        value += String.fromCharCode(code);
        pos++;
        if (pos === len || !isDigit(text2.charCodeAt(pos))) {
          return token = 16;
        }
      // found a minus, followed by a number so
      // we fall through to proceed with scanning
      // numbers
      case 48:
      case 49:
      case 50:
      case 51:
      case 52:
      case 53:
      case 54:
      case 55:
      case 56:
      case 57:
        value += scanNumber();
        return token = 11;
      // literals and unknown symbols
      default:
        while (pos < len && isUnknownContentCharacter(code)) {
          pos++;
          code = text2.charCodeAt(pos);
        }
        if (tokenOffset !== pos) {
          value = text2.substring(tokenOffset, pos);
          switch (value) {
            case "true":
              return token = 8;
            case "false":
              return token = 9;
            case "null":
              return token = 7;
          }
          return token = 16;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
    }
  }
  function isUnknownContentCharacter(code) {
    if (isWhiteSpace(code) || isLineBreak(code)) {
      return false;
    }
    switch (code) {
      case 125:
      case 93:
      case 123:
      case 91:
      case 34:
      case 58:
      case 44:
      case 47:
        return false;
    }
    return true;
  }
  function scanNextNonTrivia() {
    let result;
    do {
      result = scanNext();
    } while (result >= 12 && result <= 15);
    return result;
  }
  return {
    setPosition,
    getPosition: () => pos,
    scan: ignoreTrivia ? scanNextNonTrivia : scanNext,
    getToken: () => token,
    getTokenValue: () => value,
    getTokenOffset: () => tokenOffset,
    getTokenLength: () => pos - tokenOffset,
    getTokenStartLine: () => lineStartOffset,
    getTokenStartCharacter: () => tokenOffset - prevTokenLineStartOffset,
    getTokenError: () => scanError
  };
}
function isWhiteSpace(ch) {
  return ch === 32 || ch === 9;
}
function isLineBreak(ch) {
  return ch === 10 || ch === 13;
}
function isDigit(ch) {
  return ch >= 48 && ch <= 57;
}
var CharacterCodes;
(function(CharacterCodes2) {
  CharacterCodes2[CharacterCodes2["lineFeed"] = 10] = "lineFeed";
  CharacterCodes2[CharacterCodes2["carriageReturn"] = 13] = "carriageReturn";
  CharacterCodes2[CharacterCodes2["space"] = 32] = "space";
  CharacterCodes2[CharacterCodes2["_0"] = 48] = "_0";
  CharacterCodes2[CharacterCodes2["_1"] = 49] = "_1";
  CharacterCodes2[CharacterCodes2["_2"] = 50] = "_2";
  CharacterCodes2[CharacterCodes2["_3"] = 51] = "_3";
  CharacterCodes2[CharacterCodes2["_4"] = 52] = "_4";
  CharacterCodes2[CharacterCodes2["_5"] = 53] = "_5";
  CharacterCodes2[CharacterCodes2["_6"] = 54] = "_6";
  CharacterCodes2[CharacterCodes2["_7"] = 55] = "_7";
  CharacterCodes2[CharacterCodes2["_8"] = 56] = "_8";
  CharacterCodes2[CharacterCodes2["_9"] = 57] = "_9";
  CharacterCodes2[CharacterCodes2["a"] = 97] = "a";
  CharacterCodes2[CharacterCodes2["b"] = 98] = "b";
  CharacterCodes2[CharacterCodes2["c"] = 99] = "c";
  CharacterCodes2[CharacterCodes2["d"] = 100] = "d";
  CharacterCodes2[CharacterCodes2["e"] = 101] = "e";
  CharacterCodes2[CharacterCodes2["f"] = 102] = "f";
  CharacterCodes2[CharacterCodes2["g"] = 103] = "g";
  CharacterCodes2[CharacterCodes2["h"] = 104] = "h";
  CharacterCodes2[CharacterCodes2["i"] = 105] = "i";
  CharacterCodes2[CharacterCodes2["j"] = 106] = "j";
  CharacterCodes2[CharacterCodes2["k"] = 107] = "k";
  CharacterCodes2[CharacterCodes2["l"] = 108] = "l";
  CharacterCodes2[CharacterCodes2["m"] = 109] = "m";
  CharacterCodes2[CharacterCodes2["n"] = 110] = "n";
  CharacterCodes2[CharacterCodes2["o"] = 111] = "o";
  CharacterCodes2[CharacterCodes2["p"] = 112] = "p";
  CharacterCodes2[CharacterCodes2["q"] = 113] = "q";
  CharacterCodes2[CharacterCodes2["r"] = 114] = "r";
  CharacterCodes2[CharacterCodes2["s"] = 115] = "s";
  CharacterCodes2[CharacterCodes2["t"] = 116] = "t";
  CharacterCodes2[CharacterCodes2["u"] = 117] = "u";
  CharacterCodes2[CharacterCodes2["v"] = 118] = "v";
  CharacterCodes2[CharacterCodes2["w"] = 119] = "w";
  CharacterCodes2[CharacterCodes2["x"] = 120] = "x";
  CharacterCodes2[CharacterCodes2["y"] = 121] = "y";
  CharacterCodes2[CharacterCodes2["z"] = 122] = "z";
  CharacterCodes2[CharacterCodes2["A"] = 65] = "A";
  CharacterCodes2[CharacterCodes2["B"] = 66] = "B";
  CharacterCodes2[CharacterCodes2["C"] = 67] = "C";
  CharacterCodes2[CharacterCodes2["D"] = 68] = "D";
  CharacterCodes2[CharacterCodes2["E"] = 69] = "E";
  CharacterCodes2[CharacterCodes2["F"] = 70] = "F";
  CharacterCodes2[CharacterCodes2["G"] = 71] = "G";
  CharacterCodes2[CharacterCodes2["H"] = 72] = "H";
  CharacterCodes2[CharacterCodes2["I"] = 73] = "I";
  CharacterCodes2[CharacterCodes2["J"] = 74] = "J";
  CharacterCodes2[CharacterCodes2["K"] = 75] = "K";
  CharacterCodes2[CharacterCodes2["L"] = 76] = "L";
  CharacterCodes2[CharacterCodes2["M"] = 77] = "M";
  CharacterCodes2[CharacterCodes2["N"] = 78] = "N";
  CharacterCodes2[CharacterCodes2["O"] = 79] = "O";
  CharacterCodes2[CharacterCodes2["P"] = 80] = "P";
  CharacterCodes2[CharacterCodes2["Q"] = 81] = "Q";
  CharacterCodes2[CharacterCodes2["R"] = 82] = "R";
  CharacterCodes2[CharacterCodes2["S"] = 83] = "S";
  CharacterCodes2[CharacterCodes2["T"] = 84] = "T";
  CharacterCodes2[CharacterCodes2["U"] = 85] = "U";
  CharacterCodes2[CharacterCodes2["V"] = 86] = "V";
  CharacterCodes2[CharacterCodes2["W"] = 87] = "W";
  CharacterCodes2[CharacterCodes2["X"] = 88] = "X";
  CharacterCodes2[CharacterCodes2["Y"] = 89] = "Y";
  CharacterCodes2[CharacterCodes2["Z"] = 90] = "Z";
  CharacterCodes2[CharacterCodes2["asterisk"] = 42] = "asterisk";
  CharacterCodes2[CharacterCodes2["backslash"] = 92] = "backslash";
  CharacterCodes2[CharacterCodes2["closeBrace"] = 125] = "closeBrace";
  CharacterCodes2[CharacterCodes2["closeBracket"] = 93] = "closeBracket";
  CharacterCodes2[CharacterCodes2["colon"] = 58] = "colon";
  CharacterCodes2[CharacterCodes2["comma"] = 44] = "comma";
  CharacterCodes2[CharacterCodes2["dot"] = 46] = "dot";
  CharacterCodes2[CharacterCodes2["doubleQuote"] = 34] = "doubleQuote";
  CharacterCodes2[CharacterCodes2["minus"] = 45] = "minus";
  CharacterCodes2[CharacterCodes2["openBrace"] = 123] = "openBrace";
  CharacterCodes2[CharacterCodes2["openBracket"] = 91] = "openBracket";
  CharacterCodes2[CharacterCodes2["plus"] = 43] = "plus";
  CharacterCodes2[CharacterCodes2["slash"] = 47] = "slash";
  CharacterCodes2[CharacterCodes2["formFeed"] = 12] = "formFeed";
  CharacterCodes2[CharacterCodes2["tab"] = 9] = "tab";
})(CharacterCodes || (CharacterCodes = {}));

// node_modules/jsonc-parser/lib/esm/impl/string-intern.js
var cachedSpaces = new Array(20).fill(0).map((_, index) => {
  return " ".repeat(index);
});
var maxCachedValues = 200;
var cachedBreakLinesWithSpaces = {
  " ": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + " ".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + " ".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + " ".repeat(index);
    })
  },
  "	": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + "	".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + "	".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + "	".repeat(index);
    })
  }
};

// node_modules/jsonc-parser/lib/esm/impl/parser.js
var ParseOptions;
(function(ParseOptions2) {
  ParseOptions2.DEFAULT = {
    allowTrailingComma: false
  };
})(ParseOptions || (ParseOptions = {}));
function parseTree(text2, errors = [], options = ParseOptions.DEFAULT) {
  let currentParent = { type: "array", offset: -1, length: -1, children: [], parent: void 0 };
  function ensurePropertyComplete(endOffset) {
    if (currentParent.type === "property") {
      currentParent.length = endOffset - currentParent.offset;
      currentParent = currentParent.parent;
    }
  }
  function onValue(valueNode) {
    currentParent.children.push(valueNode);
    return valueNode;
  }
  const visitor = {
    onObjectBegin: (offset) => {
      currentParent = onValue({ type: "object", offset, length: -1, parent: currentParent, children: [] });
    },
    onObjectProperty: (name, offset, length) => {
      currentParent = onValue({ type: "property", offset, length: -1, parent: currentParent, children: [] });
      currentParent.children.push({ type: "string", value: name, offset, length, parent: currentParent });
    },
    onObjectEnd: (offset, length) => {
      ensurePropertyComplete(offset + length);
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onArrayBegin: (offset, length) => {
      currentParent = onValue({ type: "array", offset, length: -1, parent: currentParent, children: [] });
    },
    onArrayEnd: (offset, length) => {
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onLiteralValue: (value, offset, length) => {
      onValue({ type: getNodeType(value), offset, length, parent: currentParent, value });
      ensurePropertyComplete(offset + length);
    },
    onSeparator: (sep3, offset, length) => {
      if (currentParent.type === "property") {
        if (sep3 === ":") {
          currentParent.colonOffset = offset;
        } else if (sep3 === ",") {
          ensurePropertyComplete(offset);
        }
      }
    },
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text2, visitor, options);
  const result = currentParent.children[0];
  if (result) {
    delete result.parent;
  }
  return result;
}
function getNodeValue(node) {
  switch (node.type) {
    case "array":
      return node.children.map(getNodeValue);
    case "object":
      const obj = /* @__PURE__ */ Object.create(null);
      for (let prop of node.children) {
        const valueNode = prop.children[1];
        if (valueNode) {
          obj[prop.children[0].value] = getNodeValue(valueNode);
        }
      }
      return obj;
    case "null":
    case "string":
    case "number":
    case "boolean":
      return node.value;
    default:
      return void 0;
  }
}
function visit(text2, visitor, options = ParseOptions.DEFAULT) {
  const _scanner = createScanner(text2, false);
  const _jsonPath = [];
  let suppressedCallbacks = 0;
  function toNoArgVisit(visitFunction) {
    return visitFunction ? () => suppressedCallbacks === 0 && visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisit(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisitWithPath(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) : () => true;
  }
  function toBeginVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks++;
      } else {
        let cbReturn = visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice());
        if (cbReturn === false) {
          suppressedCallbacks = 1;
        }
      }
    } : () => true;
  }
  function toEndVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks--;
      }
      if (suppressedCallbacks === 0) {
        visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter());
      }
    } : () => true;
  }
  const onObjectBegin = toBeginVisit(visitor.onObjectBegin), onObjectProperty = toOneArgVisitWithPath(visitor.onObjectProperty), onObjectEnd = toEndVisit(visitor.onObjectEnd), onArrayBegin = toBeginVisit(visitor.onArrayBegin), onArrayEnd = toEndVisit(visitor.onArrayEnd), onLiteralValue = toOneArgVisitWithPath(visitor.onLiteralValue), onSeparator = toOneArgVisit(visitor.onSeparator), onComment = toNoArgVisit(visitor.onComment), onError = toOneArgVisit(visitor.onError);
  const disallowComments = options && options.disallowComments;
  const allowTrailingComma = options && options.allowTrailingComma;
  function scanNext() {
    while (true) {
      const token = _scanner.scan();
      switch (_scanner.getTokenError()) {
        case 4:
          handleError(
            14
            /* ParseErrorCode.InvalidUnicode */
          );
          break;
        case 5:
          handleError(
            15
            /* ParseErrorCode.InvalidEscapeCharacter */
          );
          break;
        case 3:
          handleError(
            13
            /* ParseErrorCode.UnexpectedEndOfNumber */
          );
          break;
        case 1:
          if (!disallowComments) {
            handleError(
              11
              /* ParseErrorCode.UnexpectedEndOfComment */
            );
          }
          break;
        case 2:
          handleError(
            12
            /* ParseErrorCode.UnexpectedEndOfString */
          );
          break;
        case 6:
          handleError(
            16
            /* ParseErrorCode.InvalidCharacter */
          );
          break;
      }
      switch (token) {
        case 12:
        case 13:
          if (disallowComments) {
            handleError(
              10
              /* ParseErrorCode.InvalidCommentToken */
            );
          } else {
            onComment();
          }
          break;
        case 16:
          handleError(
            1
            /* ParseErrorCode.InvalidSymbol */
          );
          break;
        case 15:
        case 14:
          break;
        default:
          return token;
      }
    }
  }
  function handleError(error, skipUntilAfter = [], skipUntil = []) {
    onError(error);
    if (skipUntilAfter.length + skipUntil.length > 0) {
      let token = _scanner.getToken();
      while (token !== 17) {
        if (skipUntilAfter.indexOf(token) !== -1) {
          scanNext();
          break;
        } else if (skipUntil.indexOf(token) !== -1) {
          break;
        }
        token = scanNext();
      }
    }
  }
  function parseString(isValue) {
    const value = _scanner.getTokenValue();
    if (isValue) {
      onLiteralValue(value);
    } else {
      onObjectProperty(value);
      _jsonPath.push(value);
    }
    scanNext();
    return true;
  }
  function parseLiteral() {
    switch (_scanner.getToken()) {
      case 11:
        const tokenValue = _scanner.getTokenValue();
        let value = Number(tokenValue);
        if (isNaN(value)) {
          handleError(
            2
            /* ParseErrorCode.InvalidNumberFormat */
          );
          value = 0;
        }
        onLiteralValue(value);
        break;
      case 7:
        onLiteralValue(null);
        break;
      case 8:
        onLiteralValue(true);
        break;
      case 9:
        onLiteralValue(false);
        break;
      default:
        return false;
    }
    scanNext();
    return true;
  }
  function parseProperty() {
    if (_scanner.getToken() !== 10) {
      handleError(3, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
      return false;
    }
    parseString(false);
    if (_scanner.getToken() === 6) {
      onSeparator(":");
      scanNext();
      if (!parseValue()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
    } else {
      handleError(5, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
    }
    _jsonPath.pop();
    return true;
  }
  function parseObject() {
    onObjectBegin();
    scanNext();
    let needsComma = false;
    while (_scanner.getToken() !== 2 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 2 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (!parseProperty()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onObjectEnd();
    if (_scanner.getToken() !== 2) {
      handleError(7, [
        2
        /* SyntaxKind.CloseBraceToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseArray() {
    onArrayBegin();
    scanNext();
    let isFirstElement = true;
    let needsComma = false;
    while (_scanner.getToken() !== 4 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 4 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (isFirstElement) {
        _jsonPath.push(0);
        isFirstElement = false;
      } else {
        _jsonPath[_jsonPath.length - 1]++;
      }
      if (!parseValue()) {
        handleError(4, [], [
          4,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onArrayEnd();
    if (!isFirstElement) {
      _jsonPath.pop();
    }
    if (_scanner.getToken() !== 4) {
      handleError(8, [
        4
        /* SyntaxKind.CloseBracketToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseValue() {
    switch (_scanner.getToken()) {
      case 3:
        return parseArray();
      case 1:
        return parseObject();
      case 10:
        return parseString(true);
      default:
        return parseLiteral();
    }
  }
  scanNext();
  if (_scanner.getToken() === 17) {
    if (options.allowEmptyContent) {
      return true;
    }
    handleError(4, [], []);
    return false;
  }
  if (!parseValue()) {
    handleError(4, [], []);
    return false;
  }
  if (_scanner.getToken() !== 17) {
    handleError(9, [], []);
  }
  return true;
}
function getNodeType(value) {
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "string":
      return "string";
    case "object": {
      if (!value) {
        return "null";
      } else if (Array.isArray(value)) {
        return "array";
      }
      return "object";
    }
    default:
      return "null";
  }
}

// node_modules/jsonc-parser/lib/esm/main.js
var ScanError;
(function(ScanError2) {
  ScanError2[ScanError2["None"] = 0] = "None";
  ScanError2[ScanError2["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
  ScanError2[ScanError2["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
  ScanError2[ScanError2["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
  ScanError2[ScanError2["InvalidUnicode"] = 4] = "InvalidUnicode";
  ScanError2[ScanError2["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
  ScanError2[ScanError2["InvalidCharacter"] = 6] = "InvalidCharacter";
})(ScanError || (ScanError = {}));
var SyntaxKind;
(function(SyntaxKind2) {
  SyntaxKind2[SyntaxKind2["OpenBraceToken"] = 1] = "OpenBraceToken";
  SyntaxKind2[SyntaxKind2["CloseBraceToken"] = 2] = "CloseBraceToken";
  SyntaxKind2[SyntaxKind2["OpenBracketToken"] = 3] = "OpenBracketToken";
  SyntaxKind2[SyntaxKind2["CloseBracketToken"] = 4] = "CloseBracketToken";
  SyntaxKind2[SyntaxKind2["CommaToken"] = 5] = "CommaToken";
  SyntaxKind2[SyntaxKind2["ColonToken"] = 6] = "ColonToken";
  SyntaxKind2[SyntaxKind2["NullKeyword"] = 7] = "NullKeyword";
  SyntaxKind2[SyntaxKind2["TrueKeyword"] = 8] = "TrueKeyword";
  SyntaxKind2[SyntaxKind2["FalseKeyword"] = 9] = "FalseKeyword";
  SyntaxKind2[SyntaxKind2["StringLiteral"] = 10] = "StringLiteral";
  SyntaxKind2[SyntaxKind2["NumericLiteral"] = 11] = "NumericLiteral";
  SyntaxKind2[SyntaxKind2["LineCommentTrivia"] = 12] = "LineCommentTrivia";
  SyntaxKind2[SyntaxKind2["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
  SyntaxKind2[SyntaxKind2["LineBreakTrivia"] = 14] = "LineBreakTrivia";
  SyntaxKind2[SyntaxKind2["Trivia"] = 15] = "Trivia";
  SyntaxKind2[SyntaxKind2["Unknown"] = 16] = "Unknown";
  SyntaxKind2[SyntaxKind2["EOF"] = 17] = "EOF";
})(SyntaxKind || (SyntaxKind = {}));
var parseTree2 = parseTree;
var getNodeValue2 = getNodeValue;
var ParseErrorCode;
(function(ParseErrorCode2) {
  ParseErrorCode2[ParseErrorCode2["InvalidSymbol"] = 1] = "InvalidSymbol";
  ParseErrorCode2[ParseErrorCode2["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
  ParseErrorCode2[ParseErrorCode2["PropertyNameExpected"] = 3] = "PropertyNameExpected";
  ParseErrorCode2[ParseErrorCode2["ValueExpected"] = 4] = "ValueExpected";
  ParseErrorCode2[ParseErrorCode2["ColonExpected"] = 5] = "ColonExpected";
  ParseErrorCode2[ParseErrorCode2["CommaExpected"] = 6] = "CommaExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBraceExpected"] = 7] = "CloseBraceExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBracketExpected"] = 8] = "CloseBracketExpected";
  ParseErrorCode2[ParseErrorCode2["EndOfFileExpected"] = 9] = "EndOfFileExpected";
  ParseErrorCode2[ParseErrorCode2["InvalidCommentToken"] = 10] = "InvalidCommentToken";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
  ParseErrorCode2[ParseErrorCode2["InvalidUnicode"] = 14] = "InvalidUnicode";
  ParseErrorCode2[ParseErrorCode2["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
  ParseErrorCode2[ParseErrorCode2["InvalidCharacter"] = 16] = "InvalidCharacter";
})(ParseErrorCode || (ParseErrorCode = {}));

// src/core/merge.ts
var eolOf = (text2) => text2.includes("\r\n") ? "\r\n" : "\n";
var splice = (text2, offset, length, content) => text2.slice(0, offset) + content + text2.slice(offset + length);
var occurrences = (text2, piece) => piece === "" ? 0 : text2.split(piece).length - 1;
var selfMarked = (op) => op.format === "json-array-entry" && op.marker === JSON.stringify(op.value);
function merge(current, op) {
  return op.format === "block" ? mergeBlock(current, op) : mergeJson(current, op);
}
function unmerge(current, op, options) {
  return op.format === "block" ? unmergeBlock(current, op, options) : unmergeJson(current, op, options);
}
function aroundRecorded(current, options) {
  const recorded = options.recorded;
  if (!recorded || occurrences(current, recorded.text) !== 1) return null;
  const at = current.indexOf(recorded.text);
  return { before: current.slice(0, at) + recorded.replaced, after: current.slice(at + recorded.text.length) };
}
function pickCandidate(current, op, candidates) {
  for (const candidate of candidates) {
    const again = merge(candidate, op);
    if (again.status === "added" && again.text === current) return { status: "removed", text: candidate, exact: true };
  }
  return { status: "removed", text: candidates[0] ?? null, exact: false };
}
function parseJson(text2) {
  const errors = [];
  const root = parseTree2(text2, errors, { allowTrailingComma: false, disallowComments: false });
  return root && errors.length === 0 ? root : null;
}
function sameJson(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameJson(item, b[i]));
  const left = a;
  const right = b;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => key in right && sameJson(left[key], right[key]));
}
function dataOf(text2) {
  const root = parseJson(text2);
  return root ? getNodeValue2(root) : void 0;
}
var children = (node) => node.children ?? [];
var source = (text2, node) => text2.slice(node.offset, node.offset + node.length);
function walk(root, pointer) {
  const found = [root];
  const props = [];
  let node = root;
  for (const key of pointer) {
    if (node.type !== "object") break;
    const prop = children(node).find((p) => p.children?.[0]?.value === key);
    const value = prop?.children?.[1];
    if (!prop || !value) break;
    props.push(prop);
    found.push(value);
    node = value;
  }
  return { found, props };
}
function depth(node) {
  let count = 0;
  for (let parent = node.parent; parent; parent = parent.parent) if (parent.type !== "property") count += 1;
  return count;
}
var indentUnit = (text2) => /\n([ \t]+)\S/.exec(text2)?.[1] ?? "  ";
function render(value, unit, level, eol, multiline) {
  if (!multiline) return JSON.stringify(value);
  return JSON.stringify(value, null, unit).replaceAll("\n", eol + unit.repeat(level));
}
var nest = (keys, leaf) => keys.reduceRight((inner, key) => ({ [key]: inner }), leaf);
function insertChild(text2, container, piece) {
  const unit = indentUnit(text2);
  const eol = eolOf(text2);
  const level = depth(container) + 1;
  const last = children(container).at(-1);
  if (last) {
    const multiline = source(text2, container).includes("\n");
    const content2 = multiline ? `,${eol}${unit.repeat(level)}${piece(level, true)}` : `, ${piece(level, false)}`;
    return { offset: last.offset + last.length, length: 0, content: content2 };
  }
  const inner = text2.slice(container.offset + 1, container.offset + container.length - 1);
  if (inner.trim() !== "") return null;
  const content = `${eol}${unit.repeat(level)}${piece(level, true)}${eol}${unit.repeat(level - 1)}`;
  return { offset: container.offset + 1, length: inner.length, content };
}
function removeChild(text2, container, node) {
  const all = children(container);
  const index = all.indexOf(node);
  const previous = all[index - 1];
  const next2 = all[index + 1];
  if (previous)
    return splice(
      text2,
      previous.offset + previous.length,
      node.offset + node.length - previous.offset - previous.length,
      ""
    );
  if (next2) return splice(text2, node.offset, next2.offset - node.offset, "");
  return splice(text2, container.offset + 1, container.length - 2, "");
}
var pathName = (pointer) => pointer.join(".");
function mergeJson(current, op) {
  if (current === null) {
    const text2 = `${JSON.stringify(nest(op.pointer, [op.value]), null, 2)}
`;
    return { status: "added", text: text2, added: text2, replaced: "", depth: op.pointer.length };
  }
  const root = parseJson(current);
  if (!root) return { status: "blocked", why: "it is not valid JSON" };
  if (root.type !== "object") return { status: "blocked", why: "it is not a JSON object" };
  const { found } = walk(root, op.pointer);
  const deepest = found.at(-1) ?? root;
  const eol = eolOf(current);
  const unit = indentUnit(current);
  let edit;
  if (found.length === op.pointer.length + 1) {
    if (deepest.type !== "array") return { status: "blocked", why: `"${pathName(op.pointer)}" is not a list` };
    const ours = children(deepest).filter((entry) => JSON.stringify(getNodeValue2(entry)).includes(op.marker));
    if (ours.some((entry) => sameJson(getNodeValue2(entry), op.value))) return { status: "present" };
    if (ours.length > 0) return { status: "modified" };
    edit = insertChild(current, deepest, (level, multiline) => render(op.value, unit, level, eol, multiline));
  } else {
    const where = op.pointer.slice(0, found.length - 1);
    if (deepest.type !== "object") return { status: "blocked", why: `"${pathName(where)}" is not an object` };
    const key = op.pointer[found.length - 1] ?? "";
    const value = nest(op.pointer.slice(found.length), [op.value]);
    edit = insertChild(
      current,
      deepest,
      (level, multiline) => `${JSON.stringify(key)}: ${render(value, unit, level, eol, multiline)}`
    );
  }
  if (!edit) return { status: "blocked", why: "there is a comment where the entry would go" };
  return {
    status: "added",
    text: splice(current, edit.offset, edit.length, edit.content),
    added: edit.content,
    replaced: current.slice(edit.offset, edit.offset + edit.length),
    // found holds the root and every part of the path that was already there.
    depth: op.pointer.length + 1 - found.length
  };
}
function unmergeJson(current, op, options) {
  const root = parseJson(current);
  if (root?.type !== "object") return { status: "blocked", why: "it is not a JSON object" };
  const { found } = walk(root, op.pointer);
  const list = found[op.pointer.length];
  if (list?.type !== "array") return { status: "missing" };
  const ours = children(list).filter((entry2) => JSON.stringify(getNodeValue2(entry2)).includes(op.marker));
  if (ours.length === 0) return { status: "missing" };
  const entry = ours.find((candidate) => sameJson(getNodeValue2(candidate), op.value));
  if (!entry) return { status: "modified" };
  const stages = [removeChild(current, list, entry)];
  for (let k = op.pointer.length; k >= 1; k -= 1) {
    const text2 = stages.at(-1) ?? "";
    const reparsed = parseJson(text2);
    if (!reparsed) break;
    const at = walk(reparsed, op.pointer.slice(0, k));
    const node = at.found[k];
    const parent = at.found[k - 1];
    const prop = at.props[k - 1];
    if (!node || !parent || !prop || children(node).length > 0) break;
    stages.push(removeChild(text2, parent, prop));
  }
  const gone = (text2) => options.created && /^\s*\{\s*\}\s*$/.test(text2);
  const depth2 = options.recorded?.depth ?? void 0;
  const candidates = depth2 === void 0 ? [...stages].reverse() : [stages[Math.min(depth2, stages.length - 1)] ?? ""];
  const first = candidates[0];
  if (typeof first === "string" && gone(first)) candidates.unshift(null);
  const around = aroundRecorded(current, options);
  if (around) {
    const swapped = around.before + around.after;
    if (swapped === "" && options.created) return { status: "removed", text: null, exact: true };
    const value = dataOf(swapped);
    const sameData = (candidate) => candidate !== null && sameJson(dataOf(candidate), value);
    if (value !== void 0 && candidates.some(sameData)) return { status: "removed", text: swapped, exact: true };
  }
  return pickCandidate(current, op, candidates);
}
var startMark = (op) => `${op.comment} doggo-stack:start ${op.id}`;
var endMark = (op) => `${op.comment} doggo-stack:end ${op.id}`;
var EOL_FLAG = "+eol";
var startLine = (op, broughtEol) => `${startMark(op)}${broughtEol ? ` ${EOL_FLAG}` : ""} (added by DOGGO Stack, removed by "doggo-stack uninstall")`;
function blockText(op, eol, broughtEol = false) {
  return [startLine(op, broughtEol), ...op.lines, endMark(op)].join(eol) + eol;
}
function findBlock(text2, op) {
  let offset = 0;
  let start = -1;
  let broughtEol = false;
  const inner = [];
  for (const raw of text2.split("\n")) {
    const line2 = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const next2 = Math.min(offset + raw.length + 1, text2.length);
    const isMark = (mark) => line2 === mark || line2.startsWith(`${mark} `);
    if (start < 0) {
      if (isMark(startMark(op))) {
        start = offset;
        broughtEol = line2.startsWith(`${startMark(op)} ${EOL_FLAG} `);
      }
    } else if (isMark(endMark(op))) return { start, end: next2, inner, broughtEol };
    else inner.push(line2);
    offset = next2;
  }
  return start < 0 ? null : { start, end: text2.length, inner: null, broughtEol };
}
var sameLines = (a, b) => a !== null && a.length === b.length && a.every((line2, i) => line2 === b[i]);
function mergeBlock(current, op) {
  if (current === null) {
    const text2 = blockText(op, "\n");
    return { status: "added", text: text2, added: text2, replaced: "", depth: 0 };
  }
  const existing = findBlock(current, op);
  if (existing) return { status: sameLines(existing.inner, op.lines) ? "present" : "modified" };
  const eol = eolOf(current);
  const needsEol = current !== "" && !current.endsWith("\n");
  const added = (needsEol ? eol : "") + blockText(op, eol, needsEol);
  return { status: "added", text: current + added, added, replaced: "", depth: 0 };
}
function unmergeBlock(current, op, options) {
  const block = findBlock(current, op);
  if (!block) return { status: "missing" };
  if (!sameLines(block.inner, op.lines)) return { status: "modified" };
  const around = aroundRecorded(current, options);
  if (around) {
    const glue = around.before !== "" && !around.before.endsWith("\n") && around.after !== "" ? eolOf(current) : "";
    const text2 = around.before + glue + around.after;
    return { status: "removed", text: options.created && text2 === "" ? null : text2, exact: glue === "" };
  }
  const without = current.slice(0, block.start) + current.slice(block.end);
  const candidates = [without];
  if (block.broughtEol && block.end === current.length) {
    const eol = without.endsWith("\r\n") ? "\r\n" : without.endsWith("\n") ? "\n" : "";
    if (eol) candidates.unshift(without.slice(0, -eol.length));
  }
  if (options.created && without === "") candidates.unshift(null);
  return pickCandidate(current, op, candidates);
}

// src/core/health.ts
var INIT = 'Run "doggo-stack init" to put it back.';
function readText(root, path) {
  try {
    const file = readProjectFile(root, path);
    if (!file) return { text: null, why: null };
    const text2 = file.content.toString("utf8");
    return Buffer.from(text2, "utf8").equals(file.content) ? { text: text2, why: null } : { text: null, why: "it is not text" };
  } catch (error) {
    if (error instanceof UnsafePathError) return { text: null, why: error.why };
    throw error;
  }
}
function partName(op) {
  if (op.format === "block") return `the block ${op.id}`;
  const where = op.pointer.join(".");
  return typeof op.value === "string" ? `${JSON.stringify(op.value)} in ${where}` : `the one in ${where}`;
}
function checkMerged(root, entry) {
  const { text: text2, why } = readText(root, entry.path);
  if (why)
    return [
      {
        text: `${entry.path} cannot be checked: ${why}`,
        next: "Fix or replace the file. DOGGO Stack leaves it alone until then."
      }
    ];
  if (text2 === null) return [{ text: `missing: ${entry.path}, which holds DOGGO Stack's entry`, next: INIT }];
  const findings = [];
  for (const part2 of entry.parts) {
    const result = merge(text2, part2.op);
    if (result.status === "added")
      findings.push({
        text: `DOGGO Stack's entry is missing from ${entry.path}: ${partName(part2.op)}`,
        next: 'Run "doggo-stack init" to add it again.'
      });
    else if (result.status === "modified")
      findings.push({
        text: `DOGGO Stack's entry in ${entry.path} was changed: ${partName(part2.op)}`,
        next: `It is left as it is, by uninstall too. To get DOGGO Stack's entry back, delete the changed one and run "doggo-stack init".`
      });
    else if (result.status === "blocked")
      findings.push({
        text: `${entry.path} cannot be read: ${result.why}`,
        next: "Fix the file. DOGGO Stack leaves it alone until then."
      });
  }
  return findings;
}
function checkInstall(root, manifest) {
  const findings = [];
  for (const entry of manifest.entries) {
    if (entry.class === "merged") {
      findings.push(...checkMerged(root, entry));
      continue;
    }
    let content;
    try {
      content = readProjectFile(root, entry.path)?.content ?? null;
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      findings.push({
        text: `${entry.path} cannot be checked: ${error.why}`,
        next: "Replace it with a plain file, or remove it."
      });
      continue;
    }
    if (content === null) findings.push({ text: `missing: ${entry.path}`, next: INIT });
    else if (entry.class === "seeded" || hashContent(content) === entry.hash) continue;
    else if (entry.path === RUNTIME_PATH)
      findings.push({
        text: `the runtime ${entry.path} does not match its recorded hash, and hooks run this file`,
        next: `See what changed it with "git diff -- ${entry.path}", then delete it and run "doggo-stack init" to put the pinned copy back.`
      });
    else
      findings.push({
        text: `modified: ${entry.path} differs from DOGGO Stack's copy`,
        next: `It is kept as yours, by uninstall too. To get DOGGO Stack's copy back, delete it and run "doggo-stack init".`
      });
  }
  return findings;
}

// src/core/plan.ts
import { existsSync as existsSync4, lstatSync as lstatSync2, readdirSync as readdirSync2 } from "node:fs";
import { join as join4 } from "node:path";
var STATE_DIR2 = ".doggo-stack";
var keyOf = (adapter, path) => `${adapter}
${path}`;
function ancestors(path) {
  const parts = path.split("/");
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join("/"));
}
function openTarget(root, path) {
  try {
    const file = readProjectFile(root, path);
    if (!file) return { original: null, text: null, unsafe: null };
    const text2 = file.content.toString("utf8");
    if (!Buffer.from(text2, "utf8").equals(file.content))
      return { original: null, text: null, unsafe: "it is not text" };
    return { original: text2, text: text2, unsafe: null };
  } catch (error) {
    if (error instanceof UnsafePathError) return { original: null, text: null, unsafe: error.why };
    throw error;
  }
}
function holdsOnlyOurs(text2, parts) {
  let rest = text2;
  for (const part2 of [...parts].reverse()) {
    if (rest === null) return false;
    const result = unmerge(rest, part2.op, { created: true });
    if (result.status !== "removed" || !result.exact) return false;
    rest = result.text;
  }
  return rest === null;
}
function planInstall(root, ops, current, mode = "install") {
  const install2 = mode === "install";
  const recorded = new Map((current?.entries ?? []).map((entry) => [keyOf(entry.adapter, entry.path), entry]));
  const items = [];
  const writes = [];
  const entries = /* @__PURE__ */ new Map();
  const dirs = new Set(current?.dirs ?? []);
  const foundDirs = /* @__PURE__ */ new Set();
  const noteDirs = (path, found) => {
    for (const dir of ancestors(path)) {
      if (dir === STATE_DIR2) continue;
      if (!existsSync4(join4(root, dir))) dirs.add(dir);
      else if (found) foundDirs.add(dir);
    }
  };
  const owned = /* @__PURE__ */ new Set();
  const signed = (text2, path) => text2 !== null && ops.some(
    (other) => other.kind === "merge" && other.path === path && other.op.format === "json-array-entry" && !selfMarked(other.op) && text2.includes(other.op.marker)
  );
  const targets = /* @__PURE__ */ new Map();
  const drafts = /* @__PURE__ */ new Map();
  for (const op of ops) {
    const key = keyOf(op.adapter, op.path);
    const before = recorded.get(key);
    if (op.kind === "file") {
      const item2 = (action, note) => items.push({ action, path: op.path, class: op.class, adapter: op.adapter, note });
      const record3 = before && before.class !== "merged" ? before : void 0;
      const fresh = fileEntry(op.path, op.class, op.adapter, op.content);
      const write = () => {
        writes.push({ path: op.path, content: op.content, ...op.mode === void 0 ? {} : { mode: op.mode } });
        noteDirs(op.path, false);
        entries.set(key, fresh);
        owned.add(op.path);
      };
      let disk;
      try {
        disk = readProjectFile(root, op.path);
      } catch (error) {
        if (!(error instanceof UnsafePathError)) throw error;
        if (record3) entries.set(key, record3);
        item2(record3 ? "skip" : "collision", `${error.why}; not touched`);
        continue;
      }
      if (!disk) {
        if (install2) {
          write();
          item2("create", op.note);
        } else item2("absent", "not there");
        continue;
      }
      const onDisk = hashContent(disk.content);
      if (onDisk === fresh.hash) {
        entries.set(key, record3 ?? fresh);
        owned.add(op.path);
        if (!record3) noteDirs(op.path, true);
        item2(record3 ? "keep" : "adopt", record3 ? "already in place" : "already here with DOGGO Stack's content");
      } else if (op.class === "seeded" && (install2 || record3)) {
        entries.set(key, record3 ?? fresh);
        if (!record3) noteDirs(op.path, true);
        item2(record3 ? "keep" : "skip", record3 ? "yours; left as it is" : "already here and yours; left as it is");
      } else if (record3 && onDisk === record3.hash) {
        if (install2) {
          write();
          item2("create", "replaces DOGGO Stack's own earlier copy, which you had not changed");
        } else {
          entries.set(key, record3);
          owned.add(op.path);
          item2("keep", "already in place");
        }
      } else if (record3) {
        entries.set(key, record3);
        item2("skip", "you changed this file; it is kept as yours");
      } else if (install2) item2("collision", "a file of yours is already at this path");
      else item2("collision", "not DOGGO Stack's content, so it is treated as yours");
      continue;
    }
    const item = (action, note, theirs = false) => items.push({
      action,
      path: op.path,
      class: "merged",
      adapter: op.adapter,
      note,
      part: op.id,
      ...theirs ? { theirs: true } : {}
    });
    const target = targets.get(op.path) ?? openTarget(root, op.path);
    targets.set(op.path, target);
    const draft = drafts.get(key) ?? { path: op.path, adapter: op.adapter, parts: [], added: false, adopted: false };
    drafts.set(key, draft);
    const known = before?.class === "merged" ? before.parts.find((part2) => part2.id === op.id) : void 0;
    const keepRecord = () => {
      if (known) draft.parts.push(known);
    };
    if (target.unsafe) {
      keepRecord();
      item("skip", `${target.unsafe}; not touched`);
      continue;
    }
    const result = merge(target.text, op.op);
    if (result.status === "added") {
      if (!install2) {
        item("absent", "DOGGO Stack's entry is not in it");
        continue;
      }
      target.text = result.text;
      draft.parts.push({ id: op.id, op: op.op, text: result.added, replaced: result.replaced, depth: result.depth });
      draft.added = true;
      if (target.original === null) item("create", `a new file with ${op.note}`);
      else item("merge", `adds ${op.note}`);
    } else if (result.status === "present") {
      if (known) {
        keepRecord();
        item("keep", "already in place");
      } else if (selfMarked(op.op) && (current !== null || !signed(target.original, op.path))) {
        item("skip", "already in it, as yours; left as it is", true);
      } else {
        draft.parts.push({ id: op.id, op: op.op, text: "", replaced: "", depth: null });
        draft.adopted = true;
        item("adopt", "DOGGO Stack's entry is already in it");
      }
    } else if (result.status === "modified") {
      keepRecord();
      item("skip", "DOGGO Stack's entry in it was changed; left as it is");
    } else {
      keepRecord();
      item("skip", `${result.why}; not touched`);
    }
  }
  for (const [key, draft] of drafts) {
    if (draft.parts.length === 0) continue;
    const target = targets.get(draft.path);
    const before = recorded.get(key);
    let created = false;
    if (before?.class === "merged") created = before.created;
    else if (target?.original === null) created = true;
    else if (draft.adopted && !draft.added) created = holdsOnlyOurs(target?.text ?? null, draft.parts);
    if (created) owned.add(draft.path);
    if (draft.adopted) noteDirs(draft.path, true);
    entries.set(key, mergedEntry(draft.path, draft.adapter, created, draft.parts));
  }
  for (const [path, target] of targets) {
    if (target.unsafe || target.text === null || target.text === target.original) continue;
    writes.push({ path, content: target.text });
    noteDirs(path, false);
  }
  const onlyOurs = (dir) => {
    try {
      const names = readdirSync2(join4(root, dir));
      return names.length > 0 && names.every((name) => {
        const path = `${dir}/${name}`;
        const stat = lstatSync2(join4(root, path));
        return stat.isDirectory() ? onlyOurs(path) : stat.isFile() && owned.has(path);
      });
    } catch {
      return false;
    }
  };
  for (const dir of foundDirs) if (onlyOurs(dir)) dirs.add(dir);
  const planned = new Set(ops.map((op) => keyOf(op.adapter, op.path)));
  for (const [key, entry] of recorded) if (!planned.has(key)) entries.set(key, entry);
  const manifest = newManifest([...entries.values()], [...dirs]);
  const sameRecord = current !== null && serializeManifest(current) === serializeManifest(manifest);
  return {
    items,
    tx: { writes },
    manifest,
    collisions: items.filter((entry) => entry.action === "collision"),
    changes: writes.length > 0 || !sameRecord
  };
}

// src/adapters/claude-code/index.ts
import { existsSync as existsSync5 } from "node:fs";
import { join as join5 } from "node:path";

// src/adapters/claude-code/capabilities.ts
import { spawnSync } from "node:child_process";
var CAPABILITIES = [
  {
    id: "hooks",
    name: "hooks in the project settings, before tool use and at a stop",
    since: "1.0.38",
    use: "the guard and the stop gate",
    without: "no fast feedback on protected paths, and no automatic keep going. The CLI still checks Done"
  },
  {
    id: "hook-project-folder",
    name: "the project folder in hook commands ($CLAUDE_PROJECT_DIR)",
    since: "1.0.58",
    use: "finding the runtime from any folder of the project",
    without: "the hook commands cannot find the runtime, so no hook does anything"
  },
  {
    id: "hook-decision",
    name: "a hook's permission decision, deny or ask",
    since: "1.0.59",
    use: "the guard's answer",
    without: "the guard's answer is not heard. The permission rules still apply"
  },
  {
    id: "session-start",
    name: "the session start hook",
    since: "1.0.62",
    use: "the digest at the start of a session",
    without: 'no digest when a session starts. "doggo-stack status" says the same'
  },
  {
    id: "stop-hold",
    name: "a stop hook that keeps the turn going, with what Claude reads next",
    since: "2.1.163",
    use: "the stop gate",
    without: "the loop goes on only as far as the skill carries it"
  },
  {
    id: "stop-message",
    name: "the last message, given to the stop hook",
    since: "2.1.47",
    use: "letting a stop through, in human in the loop mode, when the message asks the person something",
    without: "in human in the loop mode the stop gate lets every stop through"
  },
  {
    id: "skills",
    name: "skills in .claude/skills",
    since: "2.0.20",
    use: "the slash commands, such as /unleash and /watchdog",
    without: "no slash commands. The doggo-stack commands still work"
  },
  {
    id: "subagents",
    name: "subagents in .claude/agents",
    since: "1.0.60",
    use: "the watchdog, which reviews with a fresh context",
    without: "the review runs in the main session, so it is less independent"
  },
  {
    id: "subagent-hooks",
    name: "hooks in a subagent's front matter",
    since: "2.1.0",
    use: "keeping the watchdog to commands that only read",
    without: "the watchdog's shell commands are not checked"
  },
  {
    id: "rules",
    name: "rule files in .claude/rules",
    since: "2.0.64",
    use: "DOGGO Stack's rules, without editing CLAUDE.md",
    without: "the rules are not loaded"
  },
  {
    id: "permission-rules",
    name: "permission rules in the project settings, with an ask list and * anywhere in a rule",
    since: "2.1.0",
    use: "the policy, enforced by Claude Code itself",
    without: "only the guard enforces the policy"
  },
  {
    id: "hook-permission-mode",
    name: "the session's permission mode, given to the hook before tool use",
    since: "2.1.340",
    use: "arming an unattended run only in a mode where DOGGO Stack's refusals were seen to hold",
    without: "the mode cannot be told, so the guard refuses to arm an unattended run"
  }
];
function installedVersion() {
  const options = { encoding: "utf8", timeout: 5e3, windowsHide: true };
  const result = process.platform === "win32" ? spawnSync("claude --version", { ...options, shell: true }) : spawnSync("claude", ["--version"], options);
  if (result.status !== 0 || typeof result.stdout !== "string") return null;
  return /(\d+\.\d+\.\d+)/.exec(result.stdout)?.[1] ?? null;
}
var CAVEATS = [
  "In Claude Code's bypass permission mode, version 2.1.340 still ran DOGGO Stack's guard and kept its refusals (S-033). Other versions are not checked, so do not count on it. The CLI still checks Done.",
  "The guard judges a tool call as the model asked for it. When another hook rewrites the call, only the deny and ask rules in the settings judge what runs (S-033)."
];

// src/adapters/claude-code/modes.ts
var MODE_RESULTS = [
  { mode: "acceptEdits", hookMode: "acceptEdits", refused: true, seenOn: "2.1.340" },
  { mode: "auto", hookMode: "auto", refused: true, seenOn: "2.1.340" },
  { mode: "bypassPermissions", hookMode: "bypassPermissions", refused: true, seenOn: "2.1.340" },
  { mode: "manual", hookMode: "default", refused: true, seenOn: "2.1.340" },
  { mode: "dontAsk", hookMode: "dontAsk", refused: true, seenOn: "2.1.340" },
  { mode: "plan", hookMode: "plan", refused: false, seenOn: "2.1.340" }
];
var refusingModes = (results = MODE_RESULTS) => results.filter((result) => result.refused).map((result) => result.mode);
var modeName = (given, results = MODE_RESULTS) => results.find((result) => result.hookMode === given)?.mode ?? given;

// src/adapters/claude-code/index.ts
var ID = "claude-code";
var EVENTS = {
  "session.start": "SessionStart",
  "tool.before": "PreToolUse",
  "turn.stop": "Stop"
};
var OWN_PATHS = [".claude", ".claude/settings.json", ".claude/settings.local.json", "CLAUDE.md"];
var SETTINGS = [".claude/settings.json", ".claude/settings.local.json"];
var GUARDED_TOOLS = "Bash|Edit|Write|MultiEdit|NotebookEdit";
var ruleText = (permission, settings) => {
  if (permission.kind === "command") return [`Bash(${permission.pattern})`];
  if (permission.kind === "path") return [`Edit(/${permission.pattern})`];
  return settings.map((path) => `Edit(/${path})`);
};
var RULE_NOTES = {
  deny: "a deny rule from the DOGGO Stack policy",
  ask: "an ask rule from the DOGGO Stack policy",
  allow: "an allow rule for the DOGGO Stack runtime"
};
function permissionOps(bundle) {
  const ops = [];
  if (!bundle.permissions) return ops;
  for (const list of ["deny", "ask", "allow"]) {
    const texts = [...new Set(bundle.permissions[list].flatMap((permission) => ruleText(permission, SETTINGS)))];
    for (const text2 of texts)
      ops.push({
        kind: "merge",
        path: ".claude/settings.json",
        id: `permission:${list}:${text2}`,
        note: RULE_NOTES[list],
        op: { format: "json-array-entry", pointer: ["permissions", list], value: text2, marker: JSON.stringify(text2) }
      });
  }
  return ops;
}
var text = (value) => typeof value === "string" ? value : null;
var object = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
var strings = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
function settingsData(root, path) {
  let content;
  try {
    content = readProjectFile(root, path)?.content ?? null;
  } catch (error) {
    if (error instanceof UnsafePathError) return null;
    throw error;
  }
  return content === null ? null : object(dataOf(content.toString("utf8")));
}
function setting(files, read2) {
  let found = null;
  for (const file of files) {
    const value = file.data ? read2(file.data) : void 0;
    if (value !== void 0) found = { path: file.path, value };
  }
  return found;
}
var SANDBOX_ON = '"sandbox": { "enabled": true } in .claude/settings.json';
var claudeCode = {
  id: ID,
  name: "Claude Code",
  settings: SETTINGS,
  detect(root) {
    const paths = OWN_PATHS.filter((path) => existsSync5(join5(root, path)));
    return { found: paths.length > 0, paths };
  },
  capabilities() {
    return CAPABILITIES;
  },
  version: installedVersion,
  caveats: CAVEATS,
  render(bundle) {
    const ops = [];
    for (const rule of bundle.rules) {
      ops.push({
        kind: "file",
        path: `.claude/rules/${rule.name}.md`,
        class: "managed",
        content: rule.content,
        note: "rules that Claude Code loads by itself, so CLAUDE.md is not edited"
      });
    }
    for (const skill of bundle.skills) {
      for (const file of skill.files) {
        ops.push({
          kind: "file",
          path: `.claude/skills/${skill.name}/${file.path}`,
          class: "managed",
          content: file.content,
          note: `the ${skill.name} skill`
        });
      }
    }
    for (const agent of bundle.agents) {
      ops.push({
        kind: "file",
        path: `.claude/agents/${agent.name}.md`,
        class: "managed",
        content: agent.content,
        note: `the ${agent.name} subagent`
      });
    }
    for (const event of bundle.hooks) {
      const name = EVENTS[event];
      const command = `node "$CLAUDE_PROJECT_DIR/${bundle.runtime}" hook ${ID} ${name}`;
      const entry = { hooks: [{ type: "command", command }] };
      ops.push({
        kind: "merge",
        path: ".claude/settings.json",
        id: `hook:${event}`,
        note: `one hook entry (${name}) that calls the DOGGO Stack runtime`,
        op: {
          format: "json-array-entry",
          pointer: ["hooks", name],
          value: event === "tool.before" ? { matcher: GUARDED_TOOLS, ...entry } : entry,
          // The runtime path is in the command, so the entry can be recognised without any record of it.
          marker: bundle.runtime
        }
      });
    }
    ops.push(...permissionOps(bundle));
    return ops;
  },
  hooksOff(root) {
    return SETTINGS.filter((path) => settingsData(root, path)?.disableAllHooks === true).map((path) => ({
      text: `${path} turns every hook off with "disableAllHooks", DOGGO Stack's guard and stop gate included`,
      next: `Take "disableAllHooks" out of ${path}.`
    }));
  },
  // What a session would still ask about, read from the project's settings alone. A session without a person at it
  // refuses what it would have asked (`--print`), so each is a place an unattended run is refused.
  unattendedView(root, permissions) {
    const files = SETTINGS.map((path) => ({ path, data: settingsData(root, path) }));
    const rules = (list) => files.flatMap((file) => strings(object(file.data?.permissions)?.[list]));
    const asks = [];
    const sandbox = setting(files, (data) => object(data.sandbox)?.enabled);
    const auto = setting(files, (data) => object(data.sandbox)?.autoAllowBashIfSandboxed);
    if (sandbox?.value !== true)
      asks.push({
        state: "warning",
        text: `the sandbox is off${sandbox ? ` in ${sandbox.path}` : ""}: Claude Code asks before a shell command that no allow rule covers, and nobody answers in an unattended run. Turn it on with ${SANDBOX_ON}`
      });
    else if (auto?.value === false)
      asks.push({
        state: "warning",
        text: `the sandbox is on in ${sandbox.path}, and ${auto.path} sets "autoAllowBashIfSandboxed" to false, so Claude Code still asks before a shell command that no allow rule covers`
      });
    else
      asks.push({
        state: "ok",
        text: `the sandbox is on in ${sandbox.path}, so a shell command runs inside it without asking, unless a rule says otherwise`
      });
    const held2 = /* @__PURE__ */ new Set([...rules("deny"), ...rules("ask")]);
    const allowed = new Set(rules("allow"));
    for (const rule of [...new Set(permissions.allow.flatMap((permission) => ruleText(permission, SETTINGS)))]) {
      if (held2.has(rule))
        asks.push({
          state: "warning",
          text: `DOGGO Stack's runtime is not allowed: ${rule} is a deny or ask rule in the project's settings too. Take it out of that list`
        });
      else if (!allowed.has(rule))
        asks.push({
          state: "warning",
          text: `DOGGO Stack's runtime is not allowed: no allow rule ${rule} is in the project's settings, so its commands ask. Run "doggo-stack init" to add it`
        });
      else asks.push({ state: "ok", text: `DOGGO Stack's runtime is allowed by ${rule}, so its commands do not ask` });
    }
    const ask = new Set(rules("ask")).size;
    if (ask > 0)
      asks.push({
        state: "note",
        text: `${ask} ask ${ask === 1 ? "rule" : "rules"} in the project's settings: a command or an edit one names is asked about, so an unattended run is refused there. DOGGO Stack's own are there so that a run stops before such a command`
      });
    const mode = setting(files, (data) => object(data.permissions)?.defaultMode);
    return {
      asks,
      unseen: [
        "Claude Code's user and managed settings, which are outside the project: they can add allow, ask and deny rules, turn the sandbox off and turn every hook off",
        "the permission mode a session will use, which is chosen when it starts: in the default mode Claude Code asks before each file edit, and acceptEdits lets edits inside the project go ahead" + (typeof mode?.value === "string" ? `. The project's settings start a session in ${mode.value} (${mode.path}), unless it is started in another` : "")
      ],
      advice: [
        "Run with the sandbox on: it limits what a command can reach, which DOGGO Stack's guard and rules cannot promise",
        "For a headless run, give Claude Code a cap of its own as well, such as --max-budget-usd with --print, and a time limit on the command that starts it: DOGGO Stack counts its limits at its next command or hook, not in the middle of a long one",
        "Never use the bypass permission mode, bypassPermissions or --dangerously-skip-permissions: it lets through what the ask rules keep for a person"
      ]
    };
  },
  translate(agentEvent) {
    const match = Object.entries(EVENTS).find(([, name]) => name === agentEvent);
    return match ? match[0] : null;
  },
  toolCall(input) {
    const tool = input.tool_input;
    if (typeof tool !== "object" || tool === null) return null;
    const field = (name) => text(tool[name]);
    const path = field("file_path");
    switch (input.tool_name) {
      case "Bash": {
        const command = field("command");
        return command === null ? null : { kind: "shell", command, cwd: text(input.cwd) };
      }
      case "Write": {
        const content = field("content");
        return path === null || content === null ? null : { kind: "write", path, content };
      }
      case "Edit": {
        const [old, now] = [field("old_string"), field("new_string")];
        if (path === null || old === null || now === null) return null;
        const all = tool.replace_all === true;
        return { kind: "edit", path, edits: [{ old, new: now, all }] };
      }
      case "MultiEdit": {
        const edits = tool.edits;
        if (path === null || !Array.isArray(edits)) return null;
        const read2 = edits.map((edit) => ({
          old: text(edit?.old_string),
          new: text(edit?.new_string),
          all: edit?.replace_all === true
        }));
        if (read2.some((edit) => edit.old === null || edit.new === null)) return { kind: "change", path };
        return { kind: "edit", path, edits: read2 };
      }
      case "NotebookEdit": {
        const notebook = field("notebook_path");
        return notebook === null ? null : { kind: "change", path: notebook };
      }
      default:
        return null;
    }
  },
  lastMessage(input) {
    return text(input.last_assistant_message);
  },
  session(input) {
    return text(input.session_id);
  },
  // As a person chooses it: the hook input gives the manual mode as "default" (S-039).
  permissionMode(input) {
    const given = text(input.permission_mode);
    return given === null ? null : modeName(given);
  },
  // The modes in which a real run saw a command on the approval list refused (S-039).
  refusingModes: refusingModes(),
  // Claude Code's documented way to have Claude keep working at a stop: the reason is what it reads next. Unlike a
  // block, it is not shown to the person as a hook error (S-033). Claude Code's limit on continuations in a row stays
  // in force (TD-13).
  holdStop(reason) {
    return JSON.stringify({ hookSpecificOutput: { hookEventName: "Stop", additionalContext: reason } });
  },
  // A decision on standard output, with exit code 0. The tool's input is never rewritten (TD-33).
  answer(verdict) {
    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: verdict.decision,
        permissionDecisionReason: verdict.reason
      }
    });
  }
};

// src/cli/adapters.ts
var adapters = [claudeCode];
var agentSettings = adapters.flatMap((adapter) => adapter.settings);

// src/cli/io.ts
import { readSync } from "node:fs";
function readLine() {
  const byte = Buffer.alloc(1);
  const bytes = [];
  const text2 = () => Buffer.from(bytes).toString("utf8").replace(/\r$/, "");
  for (; ; ) {
    let count = 0;
    try {
      count = readSync(0, byte, 0, 1, null);
    } catch (error) {
      const code = error.code;
      if (code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
        continue;
      }
      if (code !== "EOF") throw error;
    }
    if (count === 0) return bytes.length > 0 ? text2() : null;
    if (byte[0] === 10) return text2();
    bytes.push(byte[0] ?? 0);
  }
}
var stdio = {
  out: (text2) => process.stdout.write(`${text2}
`),
  err: (text2) => process.stderr.write(`${text2}
`),
  ask: (question) => {
    process.stdout.write(question);
    return readLine();
  },
  get cwd() {
    return process.cwd();
  },
  nodeVersion: process.versions.node,
  get terminal() {
    return process.stdin.isTTY === true && process.stdout.isTTY === true;
  }
};
var saidYes = (answer) => /^(y|yes)$/i.test((answer ?? "").trim());
var EXIT = { ok: 0, failed: 1, usage: 2 };
var UsageError = class extends Error {
};
function readOptions(label, args, spec = {}) {
  const once = spec.options ?? [];
  const repeated = spec.repeated ?? [];
  const flagNames = spec.flags ?? [];
  const known = [...once, ...repeated, ...flagNames];
  const values = /* @__PURE__ */ new Map();
  const flags = /* @__PURE__ */ new Set();
  const words = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith("-")) {
      words.push(arg);
      continue;
    }
    const equals = arg.indexOf("=");
    const name = equals < 0 ? arg : arg.slice(0, equals);
    if (!known.includes(name))
      throw new UsageError(
        `${label}: unknown option "${arg}".${known.length > 0 ? ` It takes: ${known.join(", ")}.` : ""}`
      );
    if (flagNames.includes(name)) {
      if (equals >= 0) throw new UsageError(`${label}: ${name} takes no value.`);
      flags.add(name);
      continue;
    }
    if (values.has(name) && !repeated.includes(name)) throw new UsageError(`${label}: ${name} is given twice.`);
    const value = equals < 0 ? args[++index] : arg.slice(equals + 1);
    if (value === void 0) throw new UsageError(`${label}: ${name} needs a value after it.`);
    values.set(name, [...values.get(name) ?? [], value]);
  }
  return { values, flags, words };
}
function parseFlags(command, args, allowed) {
  for (const arg of args) {
    if (!allowed.includes(arg)) {
      const kind = arg.startsWith("-") ? "option" : "argument";
      const known = allowed.length > 0 ? ` It takes: ${allowed.join(", ")}.` : "";
      throw new UsageError(`doggo-stack ${command}: unknown ${kind} "${arg}".${known}`);
    }
  }
  return new Set(args);
}

// src/core/approvals.ts
var APPROVALS_PATH = ".doggo-stack/approvals.json";
var APPROVALS_SCHEMA = 1;
var ApprovalsError = class extends Error {
  constructor(why) {
    super(
      `${APPROVALS_PATH} cannot be read (${why}). Approve the gates again with "doggo-stack gate approve" in a terminal.`
    );
    this.name = "ApprovalsError";
  }
};
var isObject3 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function gatesHash(gates) {
  return hashContent(
    JSON.stringify(
      gates.map(
        ({ name, command, timeoutMinutes, files }) => files === void 0 ? { name, command, timeoutMinutes } : { name, command, timeoutMinutes, files }
      )
    )
  );
}
var isGate = (value) => isObject3(value) && ["command,name,timeoutMinutes", "command,files,name,timeoutMinutes"].includes(Object.keys(value).sort().join(",")) && typeof value.name === "string" && typeof value.command === "string" && Number.isInteger(value.timeoutMinutes) && (value.files === void 0 || typeof value.files === "string");
function parseApprovals(text2) {
  let data;
  try {
    data = JSON.parse(text2);
  } catch {
    throw new ApprovalsError("it is not valid JSON");
  }
  if (!isObject3(data) || data.schema !== APPROVALS_SCHEMA)
    throw new ApprovalsError("it has no schema this DOGGO Stack reads");
  if (Object.keys(data).some((key) => key !== "schema" && key !== "gates"))
    throw new ApprovalsError("it holds something DOGGO Stack did not write");
  const record3 = data.gates;
  if (record3 === void 0 || record3 === null) return null;
  if (!isObject3(record3) || typeof record3.hash !== "string" || typeof record3.date !== "string" || !Array.isArray(record3.gates) || !record3.gates.every(isGate))
    throw new ApprovalsError("its record of the gates is not complete");
  if (gatesHash(record3.gates) !== record3.hash) throw new ApprovalsError("its hash does not match the gates it lists");
  return { hash: record3.hash, date: record3.date, gates: record3.gates };
}
function readApprovals(root) {
  const file = readProjectFile(root, APPROVALS_PATH);
  if (!file) return { text: null, gates: null };
  const text2 = file.content.toString("utf8");
  return { text: text2, gates: parseApprovals(text2) };
}
var approvalsText = (approval) => `${JSON.stringify({ schema: APPROVALS_SCHEMA, gates: approval }, null, 2)}
`;

// src/core/config.ts
import { lstatSync as lstatSync3, readdirSync as readdirSync3, readFileSync as readFileSync4 } from "node:fs";
import { join as join6 } from "node:path";

// src/core/glob.ts
function globProblem(pattern) {
  if (typeof pattern !== "string" || pattern.trim() === "") return "it is not a pattern";
  if (pattern.startsWith("/") || pattern.includes("\\") || pattern.includes("\0"))
    return "it must be a path inside the project, written with forward slashes";
  if (/[[\]{}!]/.test(pattern)) return "only *, ? and ** are understood in a pattern";
  if (pattern.endsWith("/")) return `to match everything in a folder, write ${pattern}**`;
  const parts = pattern.split("/");
  if (parts.some((part2) => part2 === "" || part2 === "." || part2 === ".."))
    return "it must be a plain path inside the project";
  if (parts.some((part2) => part2.includes("**") && part2 !== "**")) return "** must stand alone between slashes";
  return null;
}
var cache = /* @__PURE__ */ new Map();
function toRegExp(pattern) {
  let source2 = "^";
  const parts = pattern.split("/");
  for (const [index, part2] of parts.entries()) {
    const last = index === parts.length - 1;
    if (part2 === "**") {
      source2 += last ? ".+" : "(?:[^/]+/)*";
      continue;
    }
    source2 += part2.replace(/[.+^$()|\\]/g, "\\$&").replaceAll("*", "[^/]*").replaceAll("?", "[^/]");
    if (!last) source2 += "/";
  }
  return new RegExp(`${source2}$`);
}
function matchesGlob(path, pattern) {
  let regexp = cache.get(pattern);
  if (!regexp) {
    regexp = toRegExp(pattern);
    cache.set(pattern, regexp);
  }
  const subject = pattern.includes("/") ? path : path.split("/").at(-1) ?? path;
  return regexp.test(subject);
}
var matchesAny = (path, patterns) => patterns.some((pattern) => matchesGlob(path, pattern));

// src/core/config.ts
var CONFIG_SCHEMA = 1;
var DEFAULT_WORKSPACE = "docs";
var FALLBACK_WORKSPACE = "docs/doggo-stack";
var DEFAULT_TIMEOUT_MINUTES = 10;
var MAX_TIMEOUT_MINUTES = 24 * 60;
var FILES_PLACEHOLDER = "{files}";
var DEFAULT_TEST_PATHS = [
  "**/test/**",
  "**/tests/**",
  "**/spec/**",
  "**/__tests__/**",
  "*.test.*",
  "*.spec.*",
  "*_test.*",
  "test_*.py"
];
var DEFAULT_SECRET_PATHS = [
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "*.jks",
  "*.keystore",
  "id_rsa",
  "id_dsa",
  "id_ecdsa",
  "id_ed25519",
  "credentials",
  "credentials.json",
  "*.credentials.json",
  "service-account*.json",
  ".netrc",
  ".pgpass",
  ".htpasswd"
];
var DEFAULT_SENSITIVE_PATHS = [
  ".github/workflows/**",
  ".gitlab-ci.yml",
  ".circleci/**",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  "Jenkinsfile",
  ".buildkite/**",
  "package.json",
  "Makefile",
  "pyproject.toml",
  "setup.cfg",
  "tox.ini",
  "pytest.ini",
  "noxfile.py",
  "conftest.py",
  "jest.config.*",
  "vitest.config.*",
  "vitest.workspace.*",
  "playwright.config.*",
  "cypress.config.*",
  ".mocharc*",
  "karma.conf.*"
];
var LOOP_DEFAULTS = {
  mode: "hitl",
  maxStoriesPerRun: 1,
  maxFixAttempts: 1,
  maxMinutes: 60,
  maxGateRuns: 10,
  maxChangedFiles: 40
};
var ConfigError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
};
var isObject4 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function describe(value) {
  if (value === void 0) return "missing";
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return Array.isArray(value) ? "a list" : "a set of fields";
}
function onlyKnown(object2, allowed, group, bad) {
  for (const key of Object.keys(object2)) {
    if (allowed.includes(key)) continue;
    const where = group === "" ? "The settings are" : `The settings in "${group}" are`;
    bad(group === "" ? key : `${group}.${key}`, `is not a setting. ${where}: ${allowed.join(", ")}.`);
  }
}
var GATE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function readGates(value, bad) {
  if (value === void 0) return [];
  if (!Array.isArray(value))
    bad("gates", `must be a list of gates, each with a name, a command and a time limit. It is ${describe(value)}.`);
  const gates = [];
  for (const [index, item] of value.entries()) {
    let label = `gate ${index + 1}`;
    const badGate = (problem) => {
      throw new ConfigError(`${label} in ${CONFIG_PATH} ${problem}`);
    };
    if (!isObject4(item)) badGate(`must be a set of fields: name, command and timeoutMinutes. It is ${describe(item)}.`);
    const gate2 = item;
    const { name, command, timeoutMinutes } = gate2;
    if (typeof name !== "string" || !GATE_NAME.test(name) || name.length > 40)
      badGate(`needs a "name" in lower case letters, digits and hyphens, such as test. It is ${describe(name)}.`);
    label = `the "${name}" gate`;
    if (gates.some((other) => other.name === name))
      throw new ConfigError(`two gates in ${CONFIG_PATH} are named "${name}". Each gate needs a name of its own.`);
    for (const key of Object.keys(gate2)) {
      if (key === "when")
        badGate('has "when", which is not supported yet: in this version every gate runs every time.');
      if (!["name", "command", "timeoutMinutes", "files"].includes(key))
        badGate(`has "${key}", which is not a gate setting. A gate has: name, command, timeoutMinutes and files.`);
    }
    if (typeof command !== "string" || command.trim() === "" || /[\r\n]/.test(command))
      badGate(`needs a "command" of one line. It is ${describe(command)}.`);
    let minutes2 = DEFAULT_TIMEOUT_MINUTES;
    if (timeoutMinutes !== void 0) {
      if (typeof timeoutMinutes !== "number" || !Number.isInteger(timeoutMinutes) || timeoutMinutes < 1 || timeoutMinutes > MAX_TIMEOUT_MINUTES)
        badGate(
          `needs a "timeoutMinutes" that is a whole number from 1 to ${MAX_TIMEOUT_MINUTES}. It is ${describe(timeoutMinutes)}.`
        );
      minutes2 = timeoutMinutes;
    }
    const files = gate2.files;
    if (files !== void 0) {
      if (typeof files !== "string" || /[\r\n]/.test(files) || files.split(FILES_PLACEHOLDER).length !== 2)
        badGate(
          `needs a "files" of one line with ${FILES_PLACEHOLDER} in it once, where the test files go, such as "npm test ${FILES_PLACEHOLDER}". It is ${describe(files)}.`
        );
      const other = gates.find((earlier) => earlier.files !== void 0);
      if (other)
        badGate(
          `has "files", and so has the "${other.name}" gate. One gate runs a story's test files, so only one may have it.`
        );
    }
    gates.push({
      name,
      command: command.trim(),
      timeoutMinutes: minutes2,
      ...files === void 0 ? {} : { files: files.trim() }
    });
  }
  return gates;
}
function readPatterns(value, field, fallback, bad) {
  if (value === void 0) return [...fallback];
  if (!Array.isArray(value))
    bad(field, `must be a list of path patterns, such as ["test/**"]. It is ${describe(value)}.`);
  for (const pattern of value) {
    const problem = globProblem(pattern);
    if (problem) bad(field, `holds ${describe(pattern)}, which cannot be used: ${problem}.`);
  }
  return [...new Set(value)];
}
function readPaths(value, bad) {
  if (value !== void 0 && !isObject4(value))
    bad("paths", `must be a set of settings: workspace, tests, sensitive and secrets. It is ${describe(value)}.`);
  const paths = value ?? {};
  onlyKnown(paths, ["workspace", "tests", "sensitive", "secrets"], "paths", bad);
  let workspace = DEFAULT_WORKSPACE;
  if (paths.workspace !== void 0) {
    const problem = pathProblem(paths.workspace);
    if (problem) bad("paths.workspace", `cannot be used: ${problem}. Fix it, then try again.`);
    workspace = paths.workspace;
    if (workspace === ".doggo-stack" || workspace.startsWith(".doggo-stack/"))
      bad("paths.workspace", "cannot be used: it is inside .doggo-stack, which holds DOGGO Stack's own files.");
  }
  return {
    workspace,
    tests: readPatterns(paths.tests, "paths.tests", DEFAULT_TEST_PATHS, bad),
    sensitive: readPatterns(paths.sensitive, "paths.sensitive", DEFAULT_SENSITIVE_PATHS, bad),
    secrets: readPatterns(paths.secrets, "paths.secrets", DEFAULT_SECRET_PATHS, bad)
  };
}
function readLoop(value, bad) {
  if (value !== void 0 && !isObject4(value))
    bad("loop", `must be a set of settings: ${Object.keys(LOOP_DEFAULTS).join(", ")}. It is ${describe(value)}.`);
  const loop2 = value ?? {};
  onlyKnown(loop2, Object.keys(LOOP_DEFAULTS), "loop", bad);
  const result = { ...LOOP_DEFAULTS };
  if (loop2.mode !== void 0) {
    if (loop2.mode !== "hitl" && loop2.mode !== "unattended")
      bad("loop.mode", `must be hitl or unattended. It is ${describe(loop2.mode)}.`);
    result.mode = loop2.mode;
  }
  for (const key of ["maxStoriesPerRun", "maxFixAttempts", "maxMinutes", "maxGateRuns", "maxChangedFiles"]) {
    const number = loop2[key];
    if (number === void 0) continue;
    const least = key === "maxFixAttempts" ? 0 : 1;
    if (typeof number !== "number" || !Number.isSafeInteger(number) || number < least)
      bad(`loop.${key}`, `must be a whole number, ${least} or more. It is ${describe(number)}.`);
    result[key] = number;
  }
  return result;
}
function readPolicy(value, bad) {
  if (value !== void 0 && !isObject4(value))
    bad("policy", `must be a set of settings: never, approval and standing. It is ${describe(value)}.`);
  const policy = value ?? {};
  onlyKnown(policy, ["never", "approval", "standing"], "policy", bad);
  const list = (field) => {
    const items = policy[field];
    if (items === void 0) return null;
    if (!Array.isArray(items))
      bad(`policy.${field}`, `must be a list of rules, such as ["force-push"]. It is ${describe(items)}.`);
    for (const item of items)
      if (typeof item !== "string" || !RULE_IDS.includes(item))
        bad(`policy.${field}`, `holds ${describe(item)}, which is not a rule. The rules are: ${RULE_IDS.join(", ")}.`);
    return [...new Set(items)];
  };
  const listedNever = list("never");
  const listedApproval = list("approval");
  const never = listedNever ?? POLICY_DEFAULTS.never.filter((id) => !(listedApproval ?? []).includes(id));
  const approval = listedApproval ?? POLICY_DEFAULTS.approval.filter((id) => !never.includes(id));
  const both = never.find((id) => approval.includes(id));
  if (both) bad("policy", `has "${both}" in both never and approval. Put each rule in one of them.`);
  const standing2 = policy.standing;
  if (standing2 !== void 0 && !isObject4(standing2))
    bad("policy.standing", `must be a set of settings: commit and commitOnDefaultBranch. It is ${describe(standing2)}.`);
  const granted = standing2 ?? {};
  onlyKnown(granted, ["commit", "commitOnDefaultBranch"], "policy.standing", bad);
  for (const key of ["commit", "commitOnDefaultBranch"])
    if (granted[key] !== void 0 && typeof granted[key] !== "boolean")
      bad(`policy.standing.${key}`, `must be true or false. It is ${describe(granted[key])}.`);
  return {
    never,
    approval,
    standing: { commit: granted.commit === true, commitOnDefaultBranch: granted.commitOnDefaultBranch === true }
  };
}
function parseConfig(text2) {
  let data;
  try {
    data = JSON.parse(text2.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new ConfigError(`${CONFIG_PATH} is not valid JSON: ${error.message}. Fix it, then try again.`);
  }
  if (!isObject4(data)) throw new ConfigError(`${CONFIG_PATH} must hold one JSON object, such as { "schema": 1 }.`);
  const bad = (field, problem) => {
    throw new ConfigError(`"${field}" in ${CONFIG_PATH} ${problem}`);
  };
  const schema = data.schema;
  if (typeof schema === "number" && Number.isInteger(schema) && schema > CONFIG_SCHEMA)
    throw new ConfigError(
      `${CONFIG_PATH} was written for a newer DOGGO Stack: its schema is ${schema}, and this one reads ${CONFIG_SCHEMA}. Use the newer version here.`
    );
  if (schema !== CONFIG_SCHEMA) bad("schema", `must be ${CONFIG_SCHEMA}. It is ${describe(schema)}.`);
  onlyKnown(data, ["schema", "gates", "paths", "loop", "policy"], "", bad);
  return {
    gates: readGates(data.gates, bad),
    paths: readPaths(data.paths, bad),
    loop: readLoop(data.loop, bad),
    policy: readPolicy(data.policy, bad)
  };
}
function readConfig(root) {
  const file = readProjectFile(root, CONFIG_PATH);
  return parseConfig(file ? file.content.toString("utf8") : `{ "schema": ${CONFIG_SCHEMA} }`);
}
function configSeed(gates, workspace) {
  return `${JSON.stringify({ schema: CONFIG_SCHEMA, gates, paths: { workspace }, policy: POLICY_DEFAULTS }, null, 2)}
`;
}
var isObjectJson = (text2) => {
  try {
    const value = JSON.parse(text2);
    return isObject4(value) ? value : null;
  } catch {
    return null;
  }
};
var exists = (root, path) => lstatSync3(join6(root, path), { throwIfNoEntry: false }) !== void 0;
function packageManager(root, pkg) {
  const named2 = typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0] : "";
  if (named2 === "npm" || named2 === "pnpm" || named2 === "yarn" || named2 === "bun") return named2;
  if (exists(root, "pnpm-lock.yaml")) return "pnpm";
  if (exists(root, "yarn.lock")) return "yarn";
  if (exists(root, "bun.lock") || exists(root, "bun.lockb")) return "bun";
  return "npm";
}
function scriptCommand(manager, script) {
  if (manager === "bun") return `bun run ${script}`;
  return script === "test" ? `${manager} test` : `${manager} run ${script}`;
}
function proposeGates(root) {
  let file;
  try {
    file = readProjectFile(root, "package.json");
  } catch (error) {
    if (!(error instanceof UnsafePathError)) throw error;
    file = null;
  }
  if (!file) return { gates: [], note: "This is not a Node project, so DOGGO Stack proposes no gates." };
  const pkg = isObjectJson(file.content.toString("utf8"));
  if (!pkg) return { gates: [], note: "package.json cannot be read, so DOGGO Stack proposes no gates." };
  const scripts = isObject4(pkg.scripts) ? pkg.scripts : {};
  const manager = packageManager(root, pkg);
  const usable = (script) => typeof script === "string" && script.trim() !== "";
  const gates = [];
  const notes = [];
  if (usable(scripts.lint))
    gates.push({ name: "lint", command: scriptCommand(manager, "lint"), timeoutMinutes: DEFAULT_TIMEOUT_MINUTES });
  if (usable(scripts.test) && /no test specified/i.test(scripts.test))
    notes.push(
      'The "test" script in package.json is the placeholder that npm writes, which always fails, so it is left out.'
    );
  else if (usable(scripts.test))
    gates.push({
      name: "test",
      command: scriptCommand(manager, "test"),
      timeoutMinutes: DEFAULT_TIMEOUT_MINUTES,
      // The same script for some files only. Each of the four package managers hands the words after the script's
      // name on to the script, so the files go at the end.
      files: `${scriptCommand(manager, "test")} ${FILES_PLACEHOLDER}`
    });
  if (gates.length === 0 && notes.length === 0)
    notes.push('package.json has no "lint" or "test" script, so DOGGO Stack proposes no gates.');
  return { gates, note: notes.length > 0 ? notes.join(" ") : null };
}
function looksLikeStory(root, path) {
  if (!/^S-\d{3,}-.*\.md$/.test(path.split("/").at(-1) ?? "")) return false;
  try {
    const lines = readFileSync4(join6(root, path), "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
    const close = lines.findIndex((line2, index) => index > 0 && /^---[ \t]*$/.test(line2));
    if (!/^---[ \t]*$/.test(lines[0] ?? "") || close < 0) return false;
    return lines.slice(1, close).some((line2) => /^id[ \t]*:[ \t]*["']?S-\d/.test(line2));
  } catch {
    return false;
  }
}
function firstForeign(root, folder, ours) {
  const stat = lstatSync3(join6(root, folder), { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory()) return folder;
  for (const entry of readdirSync3(join6(root, folder), { withFileTypes: true }).sort(
    (a, b) => a.name.localeCompare(b.name)
  )) {
    if (entry.name.startsWith(".")) continue;
    const path = `${folder}/${entry.name}`;
    if (!entry.isFile() || !ours(path)) return path;
  }
  return null;
}
function proposeWorkspace(root) {
  const checks = [
    [`${DEFAULT_WORKSPACE}/stories`, (path) => looksLikeStory(root, path)],
    [`${DEFAULT_WORKSPACE}/memory`, (path) => MEMORY_FILES.includes(path.split("/").at(-1) ?? "")]
  ];
  for (const [folder, ours] of checks) {
    const foreign = firstForeign(root, folder, ours);
    if (foreign)
      return {
        workspace: FALLBACK_WORKSPACE,
        note: `${folder} already holds files of yours, such as ${foreign}, so DOGGO Stack keeps its own in ${FALLBACK_WORKSPACE}.`
      };
  }
  return { workspace: DEFAULT_WORKSPACE, note: null };
}
function workspaceInForce(root, proposal) {
  return inForce(root, (config) => config.paths.workspace, proposal.workspace);
}
function policyInForce(root) {
  return inForce(root, (config) => config.policy, POLICY_DEFAULTS);
}
function inForce(root, pick2, fallback) {
  try {
    const file = readProjectFile(root, CONFIG_PATH);
    return file ? pick2(parseConfig(file.content.toString("utf8"))) : fallback;
  } catch (error) {
    if (error instanceof ConfigError || error instanceof UnsafePathError) return null;
    throw error;
  }
}
function propose(root) {
  const gates = proposeGates(root);
  const workspace = proposeWorkspace(root);
  return { gates: gates.gates, gatesNote: gates.note, workspace: workspace.workspace, workspaceNote: workspace.note };
}

// src/core/guard.ts
import { spawnSync as spawnSync2 } from "node:child_process";
import { readFileSync as readFileSync5 } from "node:fs";
import { isAbsolute, relative, resolve as resolve2, sep } from "node:path";

// src/core/fingerprint.ts
import { execFileSync as execFileSync2 } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync as lstatSync4, openSync, readlinkSync, readSync as readSync2 } from "node:fs";
import { join as join7 } from "node:path";
var FINGERPRINT_CACHE_PATH = ".doggo-stack/local/fingerprint.json";
var CACHE_SCHEMA = 1;
var RACY_NS = 3000000000n;
var FingerprintError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "FingerprintError";
  }
};
var ownRecordFolders = (workspace) => [
  ".doggo-stack/local/",
  `${workspace}/stories/`,
  `${workspace}/memory/`
];
function listPaths(root, skip) {
  let out;
  try {
    out = execFileSync2(
      "git",
      ["-c", "core.fsmonitor=false", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      {
        cwd: root,
        // ls-files only reads. This also rules out the optional refresh of the index that other git commands make,
        // which is a write into .git, should a later git make one here.
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
        stdio: ["ignore", "pipe", "pipe"],
        maxBuffer: 1024 * 1024 * 1024
      }
    );
  } catch (error) {
    const failure = error;
    if (failure.code === "ENOENT") throw new FingerprintError("DOGGO Stack needs git to read the project's files.");
    const said = failure.stderr?.toString("utf8").trim().split(/\r?\n/)[0] ?? failure.message;
    throw new FingerprintError(`git could not list the project's files: ${said}`);
  }
  const paths = /* @__PURE__ */ new Set();
  for (const raw of out.toString("latin1").split("\0")) {
    if (raw === "") continue;
    const bytes = Buffer.from(raw, "latin1");
    const path = bytes.toString("utf8");
    if (!Buffer.from(path, "utf8").equals(bytes))
      throw new FingerprintError(
        `A file name is not valid UTF-8: ${JSON.stringify(path)}. DOGGO Stack cannot tell when it changes. Rename it.`
      );
    const name = path.endsWith("/") ? path.slice(0, -1) : path;
    if (!skip.some((folder) => `${name}/`.startsWith(folder))) paths.add(name);
  }
  return [...paths].sort();
}
var READ_CHUNK = 1024 * 1024;
var NON_BLOCKING = constants.O_NONBLOCK ?? 0;
var digest = (hash) => `sha256:${hash.digest("hex")}`;
function hashEntry(abs, kind, buffer) {
  const hash = createHash2("sha256").update(`${kind}\0`);
  if (kind === "link") hash.update(readlinkSync(abs, { encoding: "buffer" }));
  if (kind !== "file" && kind !== "exec") return digest(hash);
  const fd = openSync(abs, constants.O_RDONLY | NON_BLOCKING);
  try {
    if (!fstatSync(fd).isFile()) return digest(createHash2("sha256").update("other\0"));
    for (; ; ) {
      const read2 = readSync2(fd, buffer, 0, buffer.length, null);
      if (read2 === 0) break;
      hash.update(buffer.subarray(0, read2));
    }
  } finally {
    closeSync(fd);
  }
  return digest(hash);
}
var kindOf = (stat) => {
  if (stat.isSymbolicLink()) return "link";
  if (stat.isFile()) return (stat.mode & 0o111n) !== 0n ? "exec" : "file";
  if (stat.isDirectory()) return "dir";
  return "other";
};
var HASH = /^sha256:[0-9a-f]{64}$/;
function readCache(root) {
  const entries = /* @__PURE__ */ new Map();
  let data;
  try {
    const file = readProjectFile(root, FINGERPRINT_CACHE_PATH);
    if (!file) return entries;
    data = JSON.parse(file.content.toString("utf8"));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof UnsafePathError) return entries;
    throw error;
  }
  const record3 = data;
  if (typeof data !== "object" || data === null || record3.schema !== CACHE_SCHEMA) return entries;
  if (typeof record3.files !== "object" || record3.files === null || Array.isArray(record3.files)) return entries;
  for (const [path, value] of Object.entries(record3.files)) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    const [stat, hash] = value;
    if (typeof stat === "string" && typeof hash === "string" && HASH.test(hash)) entries.set(path, { stat, hash });
  }
  return entries;
}
function cacheChange(entries) {
  const files = {};
  for (const [path, entry] of entries) files[path] = [entry.stat, entry.hash];
  return { path: FINGERPRINT_CACHE_PATH, content: `${JSON.stringify({ schema: CACHE_SCHEMA, files })}
` };
}
function takeFingerprint(root, options = {}) {
  const startNs = BigInt(Math.floor(options.now ?? Date.now())) * 1000000n;
  const paths = listPaths(root, ownRecordFolders(readConfig(root).paths.workspace));
  const cache2 = options.useCache === false ? /* @__PURE__ */ new Map() : readCache(root);
  const next2 = /* @__PURE__ */ new Map();
  const files = /* @__PURE__ */ new Map();
  const hashed = [];
  const buffer = Buffer.allocUnsafe(READ_CHUNK);
  const folderOk = /* @__PURE__ */ new Map();
  const reachable = (path) => {
    const parts = path.split("/");
    for (let depth2 = 1; depth2 < parts.length; depth2 += 1) {
      const folder = parts.slice(0, depth2).join("/");
      let ok = folderOk.get(folder);
      if (ok === void 0) {
        ok = lstatSync4(join7(root, folder), { throwIfNoEntry: false })?.isDirectory() === true;
        folderOk.set(folder, ok);
      }
      if (!ok) return false;
    }
    return true;
  };
  for (const path of paths) {
    if (!reachable(path)) continue;
    const abs = join7(root, path);
    const stat = lstatSync4(abs, { bigint: true, throwIfNoEntry: false });
    if (!stat) continue;
    const key = `${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}:${stat.mode}`;
    const known = cache2.get(path);
    let hash;
    if (known && known.stat === key) hash = known.hash;
    else {
      hash = hashEntry(abs, kindOf(stat), buffer);
      hashed.push(path);
    }
    files.set(path, hash);
    const trusted = startNs - RACY_NS;
    if (stat.mtimeNs < trusted && stat.ctimeNs < trusted) next2.set(path, { stat: key, hash });
  }
  const whole = createHash2("sha256");
  for (const [path, hash] of files) whole.update(path).update("\0").update(hash).update("\0");
  return { fingerprint: digest(whole), files, hashed, cache: cacheChange(next2) };
}

// src/core/commit.ts
var NAMED = 10;
var named = (paths) => paths.slice(0, NAMED).join(", ") + (paths.length > NAMED ? `, and ${paths.length - NAMED} more` : "");
var unblock = (story2) => `Then unblock ${story2} in a terminal with "doggo-stack story unblock ${story2}".`;
var secretsAmong = (paths, secrets) => paths.filter((path) => matchesAny(path, secrets));
var holding = (paths) => `${named(paths)}, which ${paths.length === 1 ? "matches" : "match"} paths.secrets`;
function checkCommit(root, awaited, secrets) {
  const { story: story2 } = awaited;
  const head = gitRead(root, ["rev-parse", "HEAD"]);
  const changed = uncommitted(root);
  if (head === null || changed === null)
    return {
      state: "failed",
      reason: `git could not say what was committed after ${story2} was Done`,
      todo: `A person checks that "git status" and "git log" work here, and looks at the work. ${unblock(story2)}`
    };
  if (head === awaited.head) {
    const secret = secretsAmong(changed, secrets);
    if (secret.length > 0)
      return {
        state: "failed",
        reason: `${story2}'s work holds ${holding(secret)}, so the run does not commit it`,
        todo: `A person takes ${secret.length === 1 ? "it" : "them"} out of the work, or out of paths.secrets in .doggo-stack/config.json when ${secret.length === 1 ? "it holds" : "they hold"} no secret, and commits the work. ${unblock(story2)}`
      };
    if (changed.length > 0) return { state: "due" };
  } else {
    const range = gitRead(root, ["-c", "core.quotepath=false", "diff", "--name-only", "-z", awaited.head, "HEAD"]);
    const committed = range === null ? [] : range.split("\0").filter((path) => path !== "");
    const undo = `Nothing was pushed. A person can undo the commit with "git reset --soft ${awaited.head.slice(0, 12)}", which keeps the work in the tree`;
    const secret = secretsAmong(committed, secrets);
    if (secret.length > 0)
      return {
        state: "failed",
        reason: `the commit of ${story2} holds ${holding(secret)}`,
        todo: `${undo}, then take ${secret.length === 1 ? "it" : "them"} out, and commit again. ${unblock(story2)}`
      };
    if (changed.length > 0)
      return {
        state: "failed",
        reason: `after the commit of ${story2} the working tree still has changes, so the commit does not hold all that Done verified: ${named(changed)}`,
        todo: `${undo}. A person looks at what changed after Done, and commits what was verified. ${unblock(story2)}`
      };
  }
  const now = takeFingerprint(root).fingerprint;
  if (now !== awaited.fingerprint)
    return {
      state: "failed",
      reason: `the content after the commit of ${story2} is not the content its Done record verified: the fingerprint is ${now}, and Done recorded ${awaited.fingerprint}`,
      todo: `${head === awaited.head ? "Nothing was committed." : `Nothing was pushed. A person can undo the commit with "git reset --soft ${awaited.head.slice(0, 12)}", which keeps the work in the tree.`} A person looks at what changed after Done. ${unblock(story2)}`
    };
  return { state: "made" };
}
var headCommit = (root) => gitRead(root, ["rev-parse", "HEAD"]);

// src/core/shell.ts
var MAX_DEPTH = 8;
var SHELLS = /* @__PURE__ */ new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "script"]);
var Reader = class _Reader {
  i = 0;
  word = null;
  current = { words: [], writes: [] };
  heredocs = [];
  found = [];
  text;
  depth;
  constructor(text2, depth2) {
    this.text = text2;
    this.depth = depth2;
  }
  read() {
    const text2 = this.text;
    while (this.i < text2.length) {
      const c = text2[this.i];
      const next2 = text2[this.i + 1];
      if (c === " " || c === "	") {
        this.endWord();
        this.i += 1;
      } else if (c === "\n") {
        this.endCommand();
        this.i += 1;
        this.skipHeredocs();
      } else if (c === "\\") {
        if (next2 === "\n") this.i += 2;
        else {
          this.add(next2 ?? "");
          this.i += 2;
        }
      } else if (c === "'") {
        const end = text2.indexOf("'", this.i + 1);
        this.add(end < 0 ? text2.slice(this.i + 1) : text2.slice(this.i + 1, end));
        this.i = end < 0 ? text2.length : end + 1;
      } else if (c === '"') this.doubleQuoted();
      else if (c === "`") {
        const end = this.closingBacktick(this.i + 1);
        this.nested(text2.slice(this.i + 1, end));
        this.add("");
        this.i = Math.min(end + 1, text2.length);
      } else if (c === "$" && next2 === "(") this.substitution();
      else if ((c === "<" || c === ">") && next2 === "(") {
        this.i += 1;
        this.substitution();
      } else if (c === "#" && this.word === null) {
        while (this.i < text2.length && text2[this.i] !== "\n") this.i += 1;
      } else if (c === ">" || c === "<" || c === "&" && next2 === ">") this.redirect();
      else if (c === ";" || c === "|" || c === "&" || c === "(" || c === ")" || c === "{" || c === "}") {
        if ((c === "{" || c === "}") && !this.standsAlone()) {
          this.add(c);
          this.i += 1;
          continue;
        }
        this.endCommand();
        this.i += 1;
      } else {
        this.add(c);
        this.i += 1;
      }
    }
    this.endCommand();
    return this.found;
  }
  standsAlone() {
    const after2 = this.text[this.i + 1];
    return this.word === null && (after2 === void 0 || /[\s;]/.test(after2));
  }
  add(piece) {
    this.word = (this.word ?? "") + piece;
  }
  endWord() {
    if (this.word !== null) this.current.words.push(this.word);
    this.word = null;
  }
  endCommand() {
    this.endWord();
    const command = this.current;
    this.current = { words: [], writes: [] };
    if (command.words.length === 0 && command.writes.length === 0) return;
    this.found.push(command);
    const { name: program, args: rest } = unwrap(command.words);
    if (SHELLS.has(program)) {
      const flag = rest.findIndex((word) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(word));
      const script = flag >= 0 ? rest[flag + 1] : void 0;
      if (script !== void 0) this.nested(script);
    } else if (program === "eval") this.nested(rest.join(" "));
  }
  nested(text2) {
    if (this.depth >= MAX_DEPTH) throw new Error("the command line nests too deeply to be read");
    this.found.push(...new _Reader(text2, this.depth + 1).read());
  }
  closingBacktick(from) {
    let at = from;
    while (at < this.text.length && this.text[at] !== "`") at += this.text[at] === "\\" ? 2 : 1;
    return at;
  }
  // `$( ... )`, read to its closing parenthesis and read as a command line of its own. `$(( ... ))` is arithmetic.
  substitution() {
    const text2 = this.text;
    const arithmetic = text2[this.i + 2] === "(";
    let at = this.i + (arithmetic ? 3 : 2);
    let open = arithmetic ? 2 : 1;
    const start = at;
    while (at < text2.length && open > 0) {
      const c = text2[at];
      if (c === "\\") at += 1;
      else if (c === "'") {
        const end = text2.indexOf("'", at + 1);
        at = end < 0 ? text2.length : end;
      } else if (c === "(") open += 1;
      else if (c === ")") open -= 1;
      at += 1;
    }
    if (!arithmetic) this.nested(text2.slice(start, open > 0 ? at : at - 1));
    this.add("");
    this.i = at;
  }
  doubleQuoted() {
    const text2 = this.text;
    this.i += 1;
    let piece = "";
    while (this.i < text2.length && text2[this.i] !== '"') {
      const c = text2[this.i];
      if (c === "\\" && this.i + 1 < text2.length) {
        const after2 = text2[this.i + 1];
        piece += '"\\$`\n'.includes(after2) ? after2 === "\n" ? "" : after2 : c + after2;
        this.i += 2;
      } else if (c === "$" && text2[this.i + 1] === "(") {
        this.add(piece);
        piece = "";
        this.substitution();
      } else if (c === "`") {
        const end = this.closingBacktick(this.i + 1);
        this.nested(text2.slice(this.i + 1, end));
        this.i = Math.min(end + 1, text2.length);
      } else {
        piece += c;
        this.i += 1;
      }
    }
    this.add(piece);
    this.i += 1;
  }
  redirect() {
    const text2 = this.text;
    if (this.word !== null && /^\d+$/.test(this.word)) this.word = null;
    this.endWord();
    const operator = /^(&>>|&>|>>|>\||>&|<<<|<<-|<<|<&|<>|>|<)/.exec(text2.slice(this.i))?.[1] ?? text2[this.i] ?? "";
    this.i += operator.length;
    while (text2[this.i] === " " || text2[this.i] === "	") this.i += 1;
    const target = this.targetWord();
    if (operator === "<<" || operator === "<<-") {
      this.heredocs.push({ tag: target, tabs: operator === "<<-" });
      return;
    }
    const output = operator.includes(">") && operator !== ">&";
    if (operator === ">&" && target !== "" && !/^(\d+|-)$/.test(target)) this.current.writes.push(target);
    else if (output && target !== "") this.current.writes.push(target);
  }
  // The word after a redirection operator, quotes removed.
  targetWord() {
    const text2 = this.text;
    let target = "";
    while (this.i < text2.length && !/[\s;&|()<>]/.test(text2[this.i])) {
      const c = text2[this.i];
      if (c === "'" || c === '"') {
        const end = text2.indexOf(c, this.i + 1);
        target += end < 0 ? text2.slice(this.i + 1) : text2.slice(this.i + 1, end);
        this.i = end < 0 ? text2.length : end + 1;
      } else if (c === "\\") {
        target += text2[this.i + 1] ?? "";
        this.i += 2;
      } else {
        target += c;
        this.i += 1;
      }
    }
    return target;
  }
  // The bodies of here documents follow the line that opened them. They are text, not commands.
  skipHeredocs() {
    while (this.heredocs.length > 0) {
      const { tag, tabs } = this.heredocs.shift();
      while (this.i < this.text.length) {
        const end = this.text.indexOf("\n", this.i);
        const line2 = this.text.slice(this.i, end < 0 ? this.text.length : end);
        this.i = end < 0 ? this.text.length : end + 1;
        if ((tabs ? line2.replace(/^\t+/, "") : line2) === tag) break;
      }
    }
  }
};
function simpleCommands(line2) {
  return new Reader(line2, 0).read();
}
var WRAPPERS = {
  sudo: ["-u", "-g", "-h", "-p", "-C", "-U", "-r", "-t", "-T", "-D", "-R"],
  doas: ["-u", "-C"],
  env: ["-u", "-C", "-S", "--unset", "--chdir", "--split-string"],
  command: [],
  builtin: [],
  exec: ["-a"],
  nohup: [],
  time: ["-f", "-o"],
  nice: ["-n", "--adjustment"],
  ionice: ["-c", "-n", "-p"],
  stdbuf: ["-i", "-o", "-e"],
  xargs: ["-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a", "--max-args", "--max-procs", "--delimiter", "--arg-file"],
  npx: ["-p", "--package", "-c", "--call"],
  bunx: ["-p", "--package"]
};
var TAKES_DURATION = /* @__PURE__ */ new Set(["timeout"]);
var RUNNERS = {
  pnpm: ["exec", "dlx"],
  yarn: ["dlx", "exec"],
  npm: ["exec"],
  uv: ["run"],
  poetry: ["run"],
  pipenv: ["run"],
  bundle: ["exec"]
};
var programName = (word) => (word.split("/").at(-1) ?? "").replace(/^\\/, "");
function unwrap(words) {
  let rest = [...words];
  for (let guard = 0; guard < 16; guard += 1) {
    while (rest.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(rest[0])) rest = rest.slice(1);
    const name = programName(rest[0] ?? "");
    const options = WRAPPERS[name];
    if (options || TAKES_DURATION.has(name)) {
      let at = 1;
      while (at < rest.length) {
        const word = rest[at];
        if (word === "--") {
          at += 1;
          break;
        }
        if (name === "env" && /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) at += 1;
        else if (word.startsWith("-")) at += options?.includes(word) ? 2 : 1;
        else break;
      }
      if (TAKES_DURATION.has(name)) at += 1;
      rest = rest.slice(at);
      continue;
    }
    const runner = RUNNERS[name];
    if (runner && rest[1] !== void 0 && runner.includes(rest[1])) {
      rest = rest.slice(2);
      if (rest[0] === "--") rest = rest.slice(1);
      continue;
    }
    if (/^python(\d(\.\d+)?)?$/.test(name) && rest[1] === "-m" && rest[2] !== void 0) {
      rest = rest.slice(2);
      continue;
    }
    return { name, args: rest.slice(1) };
  }
  return { name: programName(rest[0] ?? ""), args: rest.slice(1) };
}
var GIT_VALUE_OPTIONS = /* @__PURE__ */ new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
  "--config-env"
]);
function gitCommand(args) {
  let at = 0;
  while (at < args.length) {
    const word = args[at];
    if (GIT_VALUE_OPTIONS.has(word)) at += 2;
    else if (word.startsWith("-")) at += 1;
    else return { sub: word, args: args.slice(at + 1) };
  }
  return null;
}
function flagsOf(args) {
  const short = /* @__PURE__ */ new Set();
  const long = /* @__PURE__ */ new Set();
  const plain = [];
  let ended2 = false;
  for (const arg of args) {
    if (ended2 || arg === "-" || !arg.startsWith("-")) plain.push(arg);
    else if (arg === "--") ended2 = true;
    else if (arg.startsWith("--")) long.add(arg.split("=")[0]);
    else for (const letter of arg.slice(1)) short.add(letter);
  }
  return { short, long, plain };
}

// src/core/story.ts
import { isDeepStrictEqual } from "node:util";

// node_modules/js-yaml/dist/js-yaml.mjs
var NOT_RESOLVED = /* @__PURE__ */ Symbol("NOT_RESOLVED");
function defineScalarTag(tagName, options) {
  return {
    tagName,
    nodeKind: "scalar",
    implicit: options.implicit ?? false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    implicitFirstChars: options.implicitFirstChars ?? null,
    resolve: options.resolve,
    identify: options.identify,
    represent: options.represent ?? ((data) => String(data)),
    representTagName: options.representTagName ?? (() => tagName)
  };
}
function defineSequenceTag(tagName, options) {
  const carrierIsResult = options.finalize === void 0;
  return {
    tagName,
    nodeKind: "sequence",
    implicit: false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    create: options.create,
    addItem: options.addItem,
    finalize: options.finalize ?? ((carrier) => carrier),
    carrierIsResult,
    identify: options.identify,
    represent: options.represent ?? ((data) => data),
    representTagName: options.representTagName ?? (() => tagName)
  };
}
function defineMappingTag(tagName, options) {
  const carrierIsResult = options.finalize === void 0;
  return {
    tagName,
    nodeKind: "mapping",
    implicit: false,
    matchByTagPrefix: options.matchByTagPrefix ?? false,
    create: options.create,
    addPair: options.addPair,
    has: options.has,
    keys: options.keys,
    get: options.get,
    finalize: options.finalize ?? ((carrier) => carrier),
    carrierIsResult,
    identify: options.identify,
    represent: options.represent ?? ((data) => data),
    representTagName: options.representTagName ?? (() => tagName)
  };
}
var strTag = defineScalarTag("tag:yaml.org,2002:str", {
  resolve: (source2) => source2,
  identify: (data) => typeof data === "string"
});
var NULL_VALUES$1 = [
  "",
  "~",
  "null",
  "Null",
  "NULL"
];
var nullCoreTag = defineScalarTag("tag:yaml.org,2002:null", {
  implicit: true,
  implicitFirstChars: [
    "",
    "~",
    "n",
    "N"
  ],
  resolve: (source2) => {
    if (NULL_VALUES$1.indexOf(source2) !== -1) return null;
    return NOT_RESOLVED;
  },
  identify: (object2) => object2 === null,
  represent: () => "null"
});
var nullJsonTag = defineScalarTag("tag:yaml.org,2002:null", {
  implicit: true,
  implicitFirstChars: ["n"],
  resolve: (source2, isExplicit) => {
    if (source2 === "null" || isExplicit && source2 === "") return null;
    return NOT_RESOLVED;
  },
  identify: (object2) => object2 === null,
  represent: () => "null"
});
var NULL_VALUES = [
  "",
  "~",
  "null",
  "Null",
  "NULL"
];
var nullYaml11Tag = defineScalarTag("tag:yaml.org,2002:null", {
  implicit: true,
  implicitFirstChars: [
    "",
    "~",
    "n",
    "N"
  ],
  resolve: (source2) => {
    if (NULL_VALUES.indexOf(source2) !== -1) return null;
    return NOT_RESOLVED;
  },
  identify: (object2) => object2 === null,
  represent: () => "null"
});
var TRUE_VALUES$2 = [
  "true",
  "True",
  "TRUE"
];
var FALSE_VALUES$2 = [
  "false",
  "False",
  "FALSE"
];
var boolCoreTag = defineScalarTag("tag:yaml.org,2002:bool", {
  implicit: true,
  implicitFirstChars: [
    "t",
    "T",
    "f",
    "F"
  ],
  resolve: (source2) => {
    if (TRUE_VALUES$2.indexOf(source2) !== -1) return true;
    if (FALSE_VALUES$2.indexOf(source2) !== -1) return false;
    return NOT_RESOLVED;
  },
  identify: (object2) => Object.prototype.toString.call(object2) === "[object Boolean]",
  represent: (object2) => object2 ? "true" : "false"
});
var TRUE_VALUES$1 = ["true"];
var FALSE_VALUES$1 = ["false"];
var boolJsonTag = defineScalarTag("tag:yaml.org,2002:bool", {
  implicit: true,
  implicitFirstChars: ["t", "f"],
  resolve: (source2) => {
    if (TRUE_VALUES$1.indexOf(source2) !== -1) return true;
    if (FALSE_VALUES$1.indexOf(source2) !== -1) return false;
    return NOT_RESOLVED;
  },
  identify: (object2) => Object.prototype.toString.call(object2) === "[object Boolean]",
  represent: (object2) => object2 ? "true" : "false"
});
var TRUE_VALUES = [
  "true",
  "True",
  "TRUE",
  "y",
  "Y",
  "yes",
  "Yes",
  "YES",
  "on",
  "On",
  "ON"
];
var FALSE_VALUES = [
  "false",
  "False",
  "FALSE",
  "n",
  "N",
  "no",
  "No",
  "NO",
  "off",
  "Off",
  "OFF"
];
var boolYaml11Tag = defineScalarTag("tag:yaml.org,2002:bool", {
  implicit: true,
  implicitFirstChars: [
    "y",
    "Y",
    "n",
    "N",
    "t",
    "T",
    "f",
    "F",
    "o",
    "O"
  ],
  resolve: (source2) => {
    if (TRUE_VALUES.indexOf(source2) !== -1) return true;
    if (FALSE_VALUES.indexOf(source2) !== -1) return false;
    return NOT_RESOLVED;
  },
  identify: (object2) => Object.prototype.toString.call(object2) === "[object Boolean]",
  represent: (object2) => object2 ? "true" : "false"
});
var YAML_INTEGER_IMPLICIT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:0o[0-7]+|0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
var YAML_INTEGER_EXPLICIT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$2(source2) {
  let value = source2;
  let sign = 1;
  if (value[0] === "-" || value[0] === "+") {
    if (value[0] === "-") sign = -1;
    value = value.slice(1);
  }
  if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
  if (value.startsWith("0o")) return sign * parseInt(value.slice(2), 8);
  if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
  return sign * parseInt(value, 10);
}
function resolveYamlInteger$2(source2, isExplicit) {
  if (isExplicit) {
    if (!YAML_INTEGER_EXPLICIT_PATTERN$1.test(source2)) return NOT_RESOLVED;
  } else if (!YAML_INTEGER_IMPLICIT_PATTERN$1.test(source2)) return NOT_RESOLVED;
  const result = parseYamlInteger$2(source2);
  return Number.isFinite(result) ? result : NOT_RESOLVED;
}
var intCoreTag = defineScalarTag("tag:yaml.org,2002:int", {
  implicit: true,
  implicitFirstChars: [
    "-",
    "+",
    ..."0123456789"
  ],
  resolve: resolveYamlInteger$2,
  identify: (object2) => Number.isInteger(object2) && !Object.is(object2, -0) && object2.toString(10).indexOf("e") < 0,
  represent: (object2) => object2.toString(10)
});
var YAML_INTEGER_IMPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^-?(?:0|[1-9][0-9]*)$");
var YAML_INTEGER_EXPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1]+|[-+]?0o[0-7]+|[-+]?0x[0-9a-fA-F]+|[-+]?[0-9]+)$");
function parseYamlInteger$1(source2) {
  let value = source2;
  let sign = 1;
  if (value[0] === "-" || value[0] === "+") {
    if (value[0] === "-") sign = -1;
    value = value.slice(1);
  }
  if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
  if (value.startsWith("0o")) return sign * parseInt(value.slice(2), 8);
  if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
  return sign * parseInt(value, 10);
}
function resolveYamlInteger$1(source2, isExplicit) {
  if (isExplicit) {
    if (!YAML_INTEGER_EXPLICIT_PATTERN.test(source2)) return NOT_RESOLVED;
  } else if (!YAML_INTEGER_IMPLICIT_PATTERN.test(source2)) return NOT_RESOLVED;
  const result = parseYamlInteger$1(source2);
  return Number.isFinite(result) ? result : NOT_RESOLVED;
}
var intJsonTag = defineScalarTag("tag:yaml.org,2002:int", {
  implicit: true,
  implicitFirstChars: ["-", ..."0123456789"],
  resolve: resolveYamlInteger$1,
  identify: (object2) => Number.isInteger(object2) && !Object.is(object2, -0) && object2.toString(10).indexOf("e") < 0,
  represent: (object2) => object2.toString(10)
});
var YAML_INTEGER_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?0x[0-9a-fA-F_]+|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+|[-+]?(?:0|[1-9][0-9_]*))$");
function parseYamlInteger(source2) {
  let value = source2.replace(/_/g, "");
  let sign = 1;
  if (value[0] === "-" || value[0] === "+") {
    if (value[0] === "-") sign = -1;
    value = value.slice(1);
  }
  if (value.startsWith("0b")) return sign * parseInt(value.slice(2), 2);
  if (value.startsWith("0x")) return sign * parseInt(value.slice(2), 16);
  if (value.includes(":")) {
    let result = 0;
    for (const part2 of value.split(":")) result = result * 60 + Number(part2);
    return sign * result;
  }
  if (value !== "0" && value[0] === "0") return sign * parseInt(value, 8);
  return sign * parseInt(value, 10);
}
function resolveYamlInteger(source2) {
  if (!YAML_INTEGER_PATTERN.test(source2)) return NOT_RESOLVED;
  const result = parseYamlInteger(source2);
  return Number.isFinite(result) ? result : NOT_RESOLVED;
}
var intYaml11Tag = defineScalarTag("tag:yaml.org,2002:int", {
  implicit: true,
  implicitFirstChars: [
    "-",
    "+",
    ..."0123456789"
  ],
  resolve: resolveYamlInteger,
  identify: (object2) => Number.isInteger(object2) && !Object.is(object2, -0) && object2.toString(10).indexOf("e") < 0,
  represent: (object2) => object2.toString(10)
});
var YAML_FLOAT_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
var YAML_FLOAT_SPECIAL_PATTERN$1 = /* @__PURE__ */ new RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function resolveYamlFloat$2(source2) {
  if (!YAML_FLOAT_PATTERN$1.test(source2)) return NOT_RESOLVED;
  let value = source2.toLowerCase();
  const sign = value[0] === "-" ? -1 : 1;
  if ("+-".includes(value[0])) value = value.slice(1);
  if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  if (value === ".nan") return NaN;
  const result = sign * parseFloat(value);
  if (Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN$1.test(source2)) return result;
  return NOT_RESOLVED;
}
function representYamlFloat$2(object2) {
  if (isNaN(object2)) return ".nan";
  if (object2 === Number.POSITIVE_INFINITY) return ".inf";
  if (object2 === Number.NEGATIVE_INFINITY) return "-.inf";
  if (Object.is(object2, -0)) return "-0.0";
  const result = object2.toString(10);
  return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
var floatCoreTag = defineScalarTag("tag:yaml.org,2002:float", {
  implicit: true,
  implicitFirstChars: [
    "-",
    "+",
    ".",
    ..."0123456789"
  ],
  resolve: resolveYamlFloat$2,
  identify: (object2) => typeof object2 === "number" && (!Number.isInteger(object2) || Object.is(object2, -0) || object2.toString(10).indexOf("e") >= 0),
  represent: representYamlFloat$2
});
var YAML_FLOAT_IMPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^-?(?:0|[1-9][0-9]*)(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$");
var YAML_FLOAT_EXPLICIT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?[0-9]+(?:\\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function resolveYamlFloat$1(source2, isExplicit) {
  if (isExplicit) {
    if (!YAML_FLOAT_EXPLICIT_PATTERN.test(source2)) return NOT_RESOLVED;
    let value = source2.toLowerCase();
    const sign = value[0] === "-" ? -1 : 1;
    if ("+-".includes(value[0])) value = value.slice(1);
    if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    if (value === ".nan") return NaN;
    const result2 = sign * parseFloat(value);
    return Number.isFinite(result2) ? result2 : NOT_RESOLVED;
  }
  if (!YAML_FLOAT_IMPLICIT_PATTERN.test(source2)) return NOT_RESOLVED;
  const result = Number(source2);
  if (Number.isFinite(result)) return result;
  return NOT_RESOLVED;
}
function representYamlFloat$1(object2) {
  if (isNaN(object2)) return ".nan";
  if (object2 === Number.POSITIVE_INFINITY) return ".inf";
  if (object2 === Number.NEGATIVE_INFINITY) return "-.inf";
  if (Object.is(object2, -0)) return "-0.0";
  const result = object2.toString(10);
  return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
var floatJsonTag = defineScalarTag("tag:yaml.org,2002:float", {
  implicit: true,
  implicitFirstChars: ["-", ..."0123456789"],
  resolve: resolveYamlFloat$1,
  identify: (object2) => typeof object2 === "number" && (!Number.isInteger(object2) || Object.is(object2, -0) || object2.toString(10).indexOf("e") >= 0),
  represent: representYamlFloat$1
});
var YAML_FLOAT_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?(?:(?:[0-9][0-9_]*)?\\.[0-9_]*)(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\\.[0-9_]*|[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
var YAML_FLOAT_SPECIAL_PATTERN = /* @__PURE__ */ new RegExp("^(?:[-+]?\\.(?:inf|Inf|INF)|\\.(?:nan|NaN|NAN))$");
function resolveYamlFloat(source2) {
  if (!YAML_FLOAT_PATTERN.test(source2)) return NOT_RESOLVED;
  let value = source2.toLowerCase().replace(/_/g, "");
  const sign = value[0] === "-" ? -1 : 1;
  if ("+-".includes(value[0])) value = value.slice(1);
  if (value === ".inf") return sign === 1 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  if (value === ".nan") return NaN;
  let result = 0;
  if (value.includes(":")) {
    for (const part2 of value.split(":")) result = result * 60 + Number(part2);
    result *= sign;
  } else result = sign * parseFloat(value);
  if (Number.isFinite(result) || YAML_FLOAT_SPECIAL_PATTERN.test(source2)) return result;
  return NOT_RESOLVED;
}
function representYamlFloat(object2) {
  if (isNaN(object2)) return ".nan";
  if (object2 === Number.POSITIVE_INFINITY) return ".inf";
  if (object2 === Number.NEGATIVE_INFINITY) return "-.inf";
  if (Object.is(object2, -0)) return "-0.0";
  const result = object2.toString(10);
  return /^[-+]?[0-9]+e/.test(result) ? result.replace("e", ".e") : result;
}
var floatYaml11Tag = defineScalarTag("tag:yaml.org,2002:float", {
  implicit: true,
  implicitFirstChars: [
    "-",
    "+",
    ".",
    ..."0123456789"
  ],
  resolve: resolveYamlFloat,
  identify: (object2) => typeof object2 === "number" && (!Number.isInteger(object2) || Object.is(object2, -0) || object2.toString(10).indexOf("e") >= 0),
  represent: representYamlFloat
});
var mergeTag = defineScalarTag("tag:yaml.org,2002:merge", {
  implicit: true,
  implicitFirstChars: ["<"],
  resolve: (source2, isExplicit) => {
    if (source2 === "<<" || isExplicit && source2 === "") return "<<";
    return NOT_RESOLVED;
  },
  identify: () => false
});
var BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
function resolveYamlBinary(source2) {
  const input = source2.replace(/\s/g, "");
  if (input.length % 4 !== 0 || !BASE64_PATTERN.test(input)) return NOT_RESOLVED;
  const binary = atob(input);
  const result = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) result[index] = binary.charCodeAt(index);
  return result;
}
function representYamlBinary(object2) {
  let binary = "";
  for (let index = 0; index < object2.length; index++) binary += String.fromCharCode(object2[index]);
  return btoa(binary);
}
var binaryTag = defineScalarTag("tag:yaml.org,2002:binary", {
  resolve: resolveYamlBinary,
  identify: (object2) => Object.prototype.toString.call(object2) === "[object Uint8Array]",
  represent: representYamlBinary
});
var YAML_DATE_REGEXP = /* @__PURE__ */ new RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9])-([0-9][0-9])$");
var YAML_TIMESTAMP_REGEXP = /* @__PURE__ */ new RegExp("^([0-9][0-9][0-9][0-9])-([0-9][0-9]?)-([0-9][0-9]?)(?:[Tt]|[ \\t]+)([0-9][0-9]?):([0-9][0-9]):([0-9][0-9])(?:\\.([0-9]*))?(?:[ \\t]*(Z|([-+])([0-9][0-9]?)(?::([0-9][0-9]))?))?$");
function makeUtcDate(year, month, day, hour = 0, minute = 0, second = 0, fraction = 0) {
  const date = new Date(Date.UTC(year, month, day, hour, minute, second, fraction));
  date.setUTCFullYear(year, month, day);
  return date;
}
function resolveYamlTimestamp(source2) {
  let match = YAML_DATE_REGEXP.exec(source2);
  if (match === null) match = YAML_TIMESTAMP_REGEXP.exec(source2);
  if (match === null) return NOT_RESOLVED;
  const year = +match[1];
  const month = +match[2] - 1;
  const day = +match[3];
  if (!match[4]) {
    const date2 = makeUtcDate(year, month, day);
    if (date2.getUTCFullYear() !== year || date2.getUTCMonth() !== month || date2.getUTCDate() !== day) return NOT_RESOLVED;
    return date2;
  }
  const hour = +match[4];
  const minute = +match[5];
  const second = +match[6];
  let fraction = 0;
  if (hour > 23 || minute > 59 || second > 59) return NOT_RESOLVED;
  if (match[7]) {
    let value = match[7].slice(0, 3);
    while (value.length < 3) value += "0";
    fraction = +value;
  }
  const date = makeUtcDate(year, month, day, hour, minute, second, fraction);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return NOT_RESOLVED;
  if (match[9]) {
    const offsetHour = +match[10];
    const offsetMinute = +(match[11] || 0);
    if (offsetHour > 23 || offsetMinute > 59) return NOT_RESOLVED;
    const offset = (offsetHour * 60 + offsetMinute) * 6e4;
    date.setTime(date.getTime() - (match[9] === "-" ? -offset : offset));
  }
  return date;
}
var timestampTag = defineScalarTag("tag:yaml.org,2002:timestamp", {
  implicit: true,
  implicitFirstChars: [..."0123456789"],
  resolve: resolveYamlTimestamp,
  identify: (object2) => object2 instanceof Date,
  represent: (object2) => object2.toISOString()
});
var seqTag = defineSequenceTag("tag:yaml.org,2002:seq", {
  create: () => [],
  addItem: (container, item) => {
    container.push(item);
  },
  identify: Array.isArray
});
function isPlainObject(data) {
  if (data === null || typeof data !== "object" || Array.isArray(data)) return false;
  const prototype = Object.getPrototypeOf(data);
  return prototype === null || prototype === Object.prototype;
}
function pick(object2, keys) {
  const result = {};
  for (const key of keys) if (object2[key] !== void 0) result[key] = object2[key];
  return result;
}
var omapTag = defineSequenceTag("tag:yaml.org,2002:omap", {
  create: () => ({
    list: [],
    seen: /* @__PURE__ */ new Set()
  }),
  addItem: (carrier, item) => {
    let key;
    if (item instanceof Map) {
      if (item.size !== 1) return "cannot resolve an ordered map item";
      key = item.keys().next().value;
    } else if (isPlainObject(item)) {
      const itemKeys = Object.keys(item);
      if (itemKeys.length !== 1) return "cannot resolve an ordered map item";
      key = itemKeys[0];
    } else return "cannot resolve an ordered map item";
    if (carrier.seen.has(key)) return "duplicate key in ordered map";
    carrier.seen.add(key);
    carrier.list.push(item);
    return "";
  },
  finalize: (carrier) => carrier.list,
  identify: () => false
});
var pairsTag = defineSequenceTag("tag:yaml.org,2002:pairs", {
  create: () => [],
  addItem: (container, item) => {
    if (item instanceof Map) {
      if (item.size !== 1) return "cannot resolve a pairs item";
      container.push(item.entries().next().value);
      return "";
    }
    if (Object.prototype.toString.call(item) !== "[object Object]") return "cannot resolve a pairs item";
    const object2 = item;
    const keys = Object.keys(object2);
    if (keys.length !== 1) return "cannot resolve a pairs item";
    container.push([keys[0], object2[keys[0]]]);
    return "";
  },
  identify: () => false
});
var mapTag = defineMappingTag("tag:yaml.org,2002:map", {
  create: () => ({}),
  identify: isPlainObject,
  represent: (o) => {
    const map = /* @__PURE__ */ new Map();
    for (const key of Object.keys(o)) map.set(key, o[key]);
    return map;
  },
  addPair: (container, key, value) => {
    if (key !== null && typeof key === "object") return "object-based map does not support complex keys";
    const normalizedKey = String(key);
    if (normalizedKey === "__proto__") Object.defineProperty(container, normalizedKey, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    else container[normalizedKey] = value;
    return "";
  },
  has: (container, key) => {
    if (key !== null && typeof key === "object") return false;
    return Object.prototype.hasOwnProperty.call(container, String(key));
  },
  keys: (container) => Object.keys(container),
  get: (container, key) => {
    const normalizedKey = String(key);
    if (!Object.prototype.hasOwnProperty.call(container, normalizedKey)) return null;
    return container[normalizedKey];
  }
});
var setTag = defineMappingTag("tag:yaml.org,2002:set", {
  create: () => /* @__PURE__ */ new Set(),
  identify: (data) => data instanceof Set,
  represent: (data) => {
    const map = /* @__PURE__ */ new Map();
    for (const key of data) map.set(key, null);
    return map;
  },
  addPair: (container, key, value) => {
    if (value !== null) return "cannot resolve a set item";
    container.add(key);
    return "";
  },
  has: (container, key) => container.has(key),
  keys: (container) => container.keys(),
  get: () => null
});
function createTagDefinitionMap() {
  return {
    scalar: /* @__PURE__ */ Object.create(null),
    sequence: /* @__PURE__ */ Object.create(null),
    mapping: /* @__PURE__ */ Object.create(null)
  };
}
function createTagDefinitionListMap() {
  return {
    scalar: [],
    sequence: [],
    mapping: []
  };
}
function compileTags(tags) {
  const result = [];
  for (const tag of tags) {
    let index = result.length;
    for (let previousIndex = 0; previousIndex < result.length; previousIndex++) {
      const previous = result[previousIndex];
      if (previous.nodeKind === tag.nodeKind && previous.tagName === tag.tagName && previous.matchByTagPrefix === tag.matchByTagPrefix) {
        index = previousIndex;
        break;
      }
    }
    result[index] = tag;
  }
  return result;
}
var Schema = class Schema2 {
  tags;
  /** @internal */
  implicitScalarTags;
  /**
  * Dispatch implicit scalar resolvers by `source.charAt(0)`. Each bucket holds
  * the resolvers that may match that key, in schema order; a key absent from
  * the map uses
  * {@link Schema.implicitScalarAnyFirstChar}
  * (resolvers that declared no first-char constraint, so they apply to any
  * first character).
  */
  implicitScalarByFirstChar;
  implicitScalarAnyFirstChar;
  /**
  * The default scalar tag (`!!str`), resolved once so the composer's fallback
  * for unresolved plain scalars avoids a keyed lookup per scalar.
  *
  * @internal
  */
  defaultScalarTag;
  /**
  * The default container tags (`!!seq` / `!!map`), used by the dumper: when a
  * value is identified by its default tag, the tag is implicit and not
  * printed. Undefined if the schema does not define them (then such values
  * can't be dumped).
  *
  * @internal
  */
  defaultSequenceTag;
  /** @internal */
  defaultMappingTag;
  exact;
  prefix;
  constructor(tags) {
    const compiledTags = compileTags(tags);
    const implicitScalarTags = [];
    const exact = createTagDefinitionMap();
    const prefix = createTagDefinitionListMap();
    for (const tag of compiledTags) {
      if (tag.nodeKind === "scalar" && tag.implicit) {
        if (tag.matchByTagPrefix) throw new Error("Implicit scalar tags cannot match by tag prefix");
        implicitScalarTags.push(tag);
      }
      switch (tag.nodeKind) {
        case "scalar":
          if (tag.matchByTagPrefix) prefix.scalar.push(tag);
          else exact.scalar[tag.tagName] = tag;
          break;
        case "sequence":
          if (tag.matchByTagPrefix) prefix.sequence.push(tag);
          else exact.sequence[tag.tagName] = tag;
          break;
        case "mapping":
          if (tag.matchByTagPrefix) prefix.mapping.push(tag);
          else exact.mapping[tag.tagName] = tag;
      }
    }
    const implicitScalarAnyFirstChar = implicitScalarTags.filter((tag) => tag.implicitFirstChars === null);
    const keys = /* @__PURE__ */ new Set();
    for (const tag of implicitScalarTags) if (tag.implicitFirstChars !== null) for (const key of tag.implicitFirstChars) keys.add(key);
    const implicitScalarByFirstChar = /* @__PURE__ */ new Map();
    for (const key of keys) implicitScalarByFirstChar.set(key, implicitScalarTags.filter((tag) => tag.implicitFirstChars === null || tag.implicitFirstChars.indexOf(key) !== -1));
    const defaultScalarTag = exact.scalar["tag:yaml.org,2002:str"];
    if (!defaultScalarTag) throw new Error("schema does not define the default scalar tag (tag:yaml.org,2002:str)");
    this.tags = compiledTags;
    this.implicitScalarTags = implicitScalarTags;
    this.implicitScalarByFirstChar = implicitScalarByFirstChar;
    this.implicitScalarAnyFirstChar = implicitScalarAnyFirstChar;
    this.defaultScalarTag = defaultScalarTag;
    this.defaultSequenceTag = exact.sequence["tag:yaml.org,2002:seq"];
    this.defaultMappingTag = exact.mapping["tag:yaml.org,2002:map"];
    this.exact = exact;
    this.prefix = prefix;
  }
  /** @internal */
  lookupScalarTag(tagName) {
    const exactTag = this.exact.scalar[tagName];
    if (exactTag) return exactTag;
    for (const tag of this.prefix.scalar) if (tagName.startsWith(tag.tagName)) return tag;
  }
  /** @internal */
  lookupSequenceTag(tagName) {
    const exactTag = this.exact.sequence[tagName];
    if (exactTag) return exactTag;
    for (const tag of this.prefix.sequence) if (tagName.startsWith(tag.tagName)) return tag;
  }
  /** @internal */
  lookupMappingTag(tagName) {
    const exactTag = this.exact.mapping[tagName];
    if (exactTag) return exactTag;
    for (const tag of this.prefix.mapping) if (tagName.startsWith(tag.tagName)) return tag;
  }
  /** @internal */
  resolveImplicitScalarTag(source2) {
    const candidates = this.implicitScalarByFirstChar.get(source2.charAt(0)) ?? this.implicitScalarAnyFirstChar;
    for (const tag2 of candidates) {
      const value = tag2.resolve(source2, false, tag2.tagName);
      if (value !== NOT_RESOLVED) return {
        value,
        tag: tag2
      };
    }
    const tag = this.defaultScalarTag;
    return {
      value: tag.resolve(source2, false, tag.tagName),
      tag
    };
  }
  /**
  * Creates a new schema with the specified tags added. If a tag already
  * exists, it is replaced by the specified tag.
  *
  * @example
  *
  * ```javascript
  * import { CORE_SCHEMA, mergeTag, realMapTag } from 'js-yaml'
  *
  * const schema = CORE_SCHEMA.withTags(mergeTag, realMapTag)
  * ```
  */
  withTags(...tags) {
    let flatTags = [];
    for (const tag of tags) flatTags = flatTags.concat(tag);
    return new Schema2([...this.tags, ...flatTags]);
  }
};
var FAILSAFE_SCHEMA = new Schema([
  strTag,
  seqTag,
  mapTag
]);
var JSON_SCHEMA = new Schema([
  ...FAILSAFE_SCHEMA.tags,
  nullJsonTag,
  boolJsonTag,
  intJsonTag,
  floatJsonTag
]);
var CORE_SCHEMA = new Schema([
  ...FAILSAFE_SCHEMA.tags,
  nullCoreTag,
  boolCoreTag,
  intCoreTag,
  floatCoreTag
]);
var YAML11_SCHEMA = new Schema([
  ...FAILSAFE_SCHEMA.tags,
  nullYaml11Tag,
  boolYaml11Tag,
  intYaml11Tag,
  floatYaml11Tag,
  timestampTag,
  mergeTag,
  binaryTag,
  omapTag,
  pairsTag,
  setTag
]);
var DUMP_SCHEMA = YAML11_SCHEMA.withTags({
  ...intYaml11Tag,
  resolve: (source2, isExplicit, tagName) => {
    const result = intYaml11Tag.resolve(source2, isExplicit, tagName);
    return result === NOT_RESOLVED ? intCoreTag.resolve(source2, isExplicit, tagName) : result;
  }
}, {
  ...floatYaml11Tag,
  resolve: (source2, isExplicit, tagName) => {
    const result = floatYaml11Tag.resolve(source2, isExplicit, tagName);
    return result === NOT_RESOLVED ? floatCoreTag.resolve(source2, isExplicit, tagName) : result;
  }
});
var realMapTag = defineMappingTag("tag:yaml.org,2002:map", {
  create: () => /* @__PURE__ */ new Map(),
  addPair: (container, key, value) => {
    container.set(key, value);
    return "";
  },
  has: (container, key) => container.has(key),
  keys: (container) => container.keys(),
  get: (container, key) => container.get(key),
  identify: (data) => data instanceof Map || isPlainObject(data),
  represent: (data) => {
    if (data instanceof Map) return data;
    const map = /* @__PURE__ */ new Map();
    const obj = data;
    for (const key of Object.keys(obj)) map.set(key, obj[key]);
    return map;
  }
});
function normalizeKey(key) {
  if (Array.isArray(key)) {
    const array = Array.prototype.slice.call(key);
    for (let index = 0; index < array.length; index++) {
      if (Array.isArray(array[index])) return null;
      if (typeof array[index] === "object" && Object.prototype.toString.call(array[index]) === "[object Object]") array[index] = "[object Object]";
    }
    return String(array);
  }
  if (typeof key === "object" && Object.prototype.toString.call(key) === "[object Object]") return "[object Object]";
  return String(key);
}
var legacyMapTag = defineMappingTag("tag:yaml.org,2002:map", {
  create: () => ({}),
  identify: isPlainObject,
  represent: (o) => {
    const map = /* @__PURE__ */ new Map();
    for (const key of Object.keys(o)) map.set(key, o[key]);
    return map;
  },
  addPair: (container, key, value) => {
    const normalizedKey = normalizeKey(key);
    if (normalizedKey === null) return "nested arrays are not supported inside keys";
    if (normalizedKey === "__proto__") Object.defineProperty(container, normalizedKey, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
    else container[normalizedKey] = value;
    return "";
  },
  has: (container, key) => {
    const normalizedKey = normalizeKey(key);
    return normalizedKey !== null && Object.prototype.hasOwnProperty.call(container, normalizedKey);
  },
  keys: (container) => Object.keys(container),
  get: (container, key) => {
    const normalizedKey = String(key);
    if (!Object.prototype.hasOwnProperty.call(container, normalizedKey)) return null;
    return container[normalizedKey];
  }
});
var DEFAULT_SNIPPET_OPTIONS = {
  maxLength: 79,
  indent: 1,
  linesBefore: 3,
  linesAfter: 2
};
function getLine(buffer, lineStart, lineEnd, position, maxLineLength) {
  let head = "";
  let tail = "";
  const maxHalfLength = Math.floor(maxLineLength / 2) - 1;
  if (position - lineStart > maxHalfLength) {
    head = " ... ";
    lineStart = position - maxHalfLength + head.length;
  }
  if (lineEnd - position > maxHalfLength) {
    tail = " ...";
    lineEnd = position + maxHalfLength - tail.length;
  }
  return {
    str: head + buffer.slice(lineStart, lineEnd).replace(/\t/g, "\u2192") + tail,
    pos: position - lineStart + head.length
  };
}
function padStart(string, max) {
  return " ".repeat(Math.max(max - string.length, 0)) + string;
}
function makeSnippet(mark, options) {
  if (!mark.buffer) return null;
  const opts = {
    ...DEFAULT_SNIPPET_OPTIONS,
    ...options
  };
  const re = /\r?\n|\r|\0/g;
  const lineStarts = [0];
  const lineEnds = [];
  let match;
  let foundLineNo = -1;
  while (match = re.exec(mark.buffer)) {
    lineEnds.push(match.index);
    lineStarts.push(match.index + match[0].length);
    if (mark.position <= match.index && foundLineNo < 0) foundLineNo = lineStarts.length - 2;
  }
  if (foundLineNo < 0) foundLineNo = lineStarts.length - 1;
  let result = "";
  const lineNoLength = Math.min(mark.line + opts.linesAfter, lineEnds.length).toString().length;
  const maxLineLength = opts.maxLength - (opts.indent + lineNoLength + 3);
  for (let i = 1; i <= opts.linesBefore; i++) {
    if (foundLineNo - i < 0) break;
    const line3 = getLine(mark.buffer, lineStarts[foundLineNo - i], lineEnds[foundLineNo - i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo - i]), maxLineLength);
    result = `${" ".repeat(opts.indent)}${padStart((mark.line - i + 1).toString(), lineNoLength)} | ${line3.str}
${result}`;
  }
  const line2 = getLine(mark.buffer, lineStarts[foundLineNo], lineEnds[foundLineNo], mark.position, maxLineLength);
  result += `${" ".repeat(opts.indent)}${padStart((mark.line + 1).toString(), lineNoLength)} | ${line2.str}
`;
  result += `${"-".repeat(opts.indent + lineNoLength + 3 + line2.pos)}^
`;
  for (let i = 1; i <= opts.linesAfter; i++) {
    if (foundLineNo + i >= lineEnds.length) break;
    const line3 = getLine(mark.buffer, lineStarts[foundLineNo + i], lineEnds[foundLineNo + i], mark.position - (lineStarts[foundLineNo] - lineStarts[foundLineNo + i]), maxLineLength);
    result += `${" ".repeat(opts.indent)}${padStart((mark.line + i + 1).toString(), lineNoLength)} | ${line3.str}
`;
  }
  return result.replace(/\n$/, "");
}
function formatError(exception, compact) {
  let where = "";
  if (!exception.mark) return exception.reason;
  if (exception.mark.name) where += `in "${exception.mark.name}" `;
  where += `(${exception.mark.line + 1}:${exception.mark.column + 1})`;
  if (!compact && exception.mark.snippet) where += `

${exception.mark.snippet}`;
  return `${exception.reason} ${where}`;
}
var YAMLException = class YAMLException2 extends Error {
  reason;
  mark;
  /**
  * Optional `mark` contains source snippet data. Usually, use
  * {@link YAMLException.throwAt} instead of passing it directly.
  */
  constructor(reason, mark) {
    super();
    this.name = "YAMLException";
    this.reason = reason;
    this.mark = mark;
    this.message = formatError(this, false);
    if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
  }
  /**
  * Returns the formatted error, omitting the source snippet in compact mode.
  */
  toString(compact) {
    return `${this.name}: ${formatError(this, compact)}`;
  }
  /**
  * Builds a YAMLException with a source snippet and throws it. `source` is
  * the raw input text; `position` is an offset into it.
  */
  static throwAt(source2, position, message, filename = "") {
    let line2 = 0;
    let lineStart = 0;
    for (let index = 0; index < position; index++) {
      const ch = source2.charCodeAt(index);
      if (ch === 10) {
        line2++;
        lineStart = index + 1;
      } else if (ch === 13) {
        line2++;
        if (source2.charCodeAt(index + 1) === 10) index++;
        lineStart = index + 1;
      }
    }
    const mark = {
      name: filename,
      buffer: source2,
      position,
      line: line2,
      column: position - lineStart
    };
    mark.snippet = makeSnippet(mark);
    throw new YAMLException2(message, mark);
  }
};
var EVENT_ID = {
  DOCUMENT: 1,
  SEQUENCE: 2,
  MAPPING: 3,
  SCALAR: 4,
  ALIAS: 5,
  POP: 6
};
var SCALAR_STYLE = {
  PLAIN: 1,
  SINGLE_QUOTED: 2,
  DOUBLE_QUOTED: 3,
  LITERAL_BLOCK: 4,
  FOLDED_BLOCK: 5
};
var COLLECTION_STYLE = {
  BLOCK: 1,
  FLOW: 2
};
var CHOMPING_MODE = {
  CLIP: 1,
  STRIP: 2,
  KEEP: 3
};
var NO_RANGE$3 = -1;
function simpleEscapeSequence(c) {
  switch (c) {
    case 48:
      return "\0";
    case 97:
      return "\x07";
    case 98:
      return "\b";
    case 116:
      return "	";
    case 9:
      return "	";
    case 110:
      return "\n";
    case 118:
      return "\v";
    case 102:
      return "\f";
    case 114:
      return "\r";
    case 101:
      return "\x1B";
    case 32:
      return " ";
    case 34:
      return '"';
    case 47:
      return "/";
    case 92:
      return "\\";
    case 78:
      return "\x85";
    case 95:
      return "\xA0";
    case 76:
      return "\u2028";
    case 80:
      return "\u2029";
    default:
      return "";
  }
}
var simpleEscapeCheck = new Array(256);
var simpleEscapeMap = new Array(256);
for (let i = 0; i < 256; i++) {
  simpleEscapeCheck[i] = simpleEscapeSequence(i) ? 1 : 0;
  simpleEscapeMap[i] = simpleEscapeSequence(i);
}
function charFromCodepoint(c) {
  if (c <= 65535) return String.fromCharCode(c);
  return String.fromCharCode((c - 65536 >> 10) + 55296, (c - 65536 & 1023) + 56320);
}
function fromHexCode$1(c) {
  if (c >= 48 && c <= 57) return c - 48;
  return (c | 32) - 97 + 10;
}
function escapedHexLen$1(c) {
  if (c === 120) return 2;
  if (c === 117) return 4;
  return 8;
}
function skipFoldedBreaks(input, position, end) {
  let breaks = 0;
  while (position < end) {
    const ch = input.charCodeAt(position);
    if (ch === 10) {
      breaks++;
      position++;
    } else if (ch === 13) {
      breaks++;
      position++;
      if (input.charCodeAt(position) === 10) position++;
    } else if (ch === 32 || ch === 9) position++;
    else break;
  }
  return {
    position,
    breaks
  };
}
function foldedBreaks(count) {
  if (count === 1) return " ";
  return "\n".repeat(count - 1);
}
function getPlainValue(input, start, end) {
  let result = "";
  let position = start;
  let captureStart = start;
  let captureEnd = start;
  while (position < end) {
    const ch = input.charCodeAt(position);
    if (ch === 10 || ch === 13) {
      result += input.slice(captureStart, captureEnd);
      const fold = skipFoldedBreaks(input, position, end);
      result += foldedBreaks(fold.breaks);
      position = captureStart = captureEnd = fold.position;
    } else {
      position++;
      if (ch !== 32 && ch !== 9) captureEnd = position;
    }
  }
  return result + input.slice(captureStart, captureEnd);
}
function getSingleQuotedValue(input, start, end) {
  let result = "";
  let position = start;
  let captureStart = start;
  let captureEnd = start;
  while (position < end) {
    const ch = input.charCodeAt(position);
    if (ch === 39) {
      result += input.slice(captureStart, position) + "'";
      position += 2;
      captureStart = captureEnd = position;
    } else if (ch === 10 || ch === 13) {
      result += input.slice(captureStart, captureEnd);
      const fold = skipFoldedBreaks(input, position, end);
      result += foldedBreaks(fold.breaks);
      position = captureStart = captureEnd = fold.position;
    } else {
      position++;
      if (ch !== 32 && ch !== 9) captureEnd = position;
    }
  }
  return result + input.slice(captureStart, end);
}
function getDoubleQuotedValue(input, start, end) {
  let result = "";
  let position = start;
  let captureStart = start;
  let captureEnd = start;
  while (position < end) {
    const ch = input.charCodeAt(position);
    if (ch === 92) {
      result += input.slice(captureStart, position);
      position++;
      const escaped = input.charCodeAt(position);
      if (escaped === 10 || escaped === 13) position = skipFoldedBreaks(input, position, end).position;
      else if (escaped < 256 && simpleEscapeCheck[escaped]) {
        result += simpleEscapeMap[escaped];
        position++;
      } else {
        let hexLength = escapedHexLen$1(escaped);
        let hexResult = 0;
        for (; hexLength > 0; hexLength--) {
          position++;
          const digit = fromHexCode$1(input.charCodeAt(position));
          hexResult = (hexResult << 4) + digit;
        }
        result += charFromCodepoint(hexResult);
        position++;
      }
      captureStart = captureEnd = position;
    } else if (ch === 10 || ch === 13) {
      result += input.slice(captureStart, captureEnd);
      const fold = skipFoldedBreaks(input, position, end);
      result += foldedBreaks(fold.breaks);
      position = captureStart = captureEnd = fold.position;
    } else {
      position++;
      if (ch !== 32 && ch !== 9) captureEnd = position;
    }
  }
  return result + input.slice(captureStart, end);
}
function getBlockValue(input, start, end, indent, chomping, folded) {
  const textIndent = indent < 0 ? 0 : indent;
  const region = input.slice(start, end).replace(/\r\n?/g, "\n");
  const lines = region === "" ? [] : (region.endsWith("\n") ? region.slice(0, -1) : region).split("\n");
  let result = "";
  let didReadContent = false;
  let emptyLines = 0;
  let atMoreIndented = false;
  for (const line2 of lines) {
    let column = 0;
    while (column < textIndent && line2.charCodeAt(column) === 32) column++;
    if (indent < 0 || column >= line2.length) {
      emptyLines++;
      continue;
    }
    const content = line2.slice(textIndent);
    const first = content.charCodeAt(0);
    if (folded) {
      if (first === 32 || first === 9) {
        atMoreIndented = true;
        result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
      } else if (atMoreIndented) {
        atMoreIndented = false;
        result += "\n".repeat(emptyLines + 1);
      } else if (emptyLines === 0) {
        if (didReadContent) result += " ";
      } else result += "\n".repeat(emptyLines);
    } else result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
    result += content;
    didReadContent = true;
    emptyLines = 0;
  }
  if (chomping === CHOMPING_MODE.KEEP) result += "\n".repeat(didReadContent ? 1 + emptyLines : emptyLines);
  else if (chomping !== CHOMPING_MODE.STRIP) {
    if (didReadContent) result += "\n";
  }
  return result;
}
function getScalarValue(input, scalar) {
  if (scalar.valueStart === NO_RANGE$3) return "";
  const { valueStart, valueEnd } = scalar;
  if (scalar.fast) return input.slice(valueStart, valueEnd);
  switch (scalar.style) {
    case SCALAR_STYLE.SINGLE_QUOTED:
      return getSingleQuotedValue(input, valueStart, valueEnd);
    case SCALAR_STYLE.DOUBLE_QUOTED:
      return getDoubleQuotedValue(input, valueStart, valueEnd);
    case SCALAR_STYLE.LITERAL_BLOCK:
      return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, false);
    case SCALAR_STYLE.FOLDED_BLOCK:
      return getBlockValue(input, valueStart, valueEnd, scalar.indent, scalar.chomping, true);
    default:
      return getPlainValue(input, valueStart, valueEnd);
  }
}
var DEFAULT_TAG_HANDLERS = Object.assign(/* @__PURE__ */ Object.create(null), {
  "!": "!",
  "!!": "tag:yaml.org,2002:"
});
var TAG_SUFFIX_CHARS = "-#;/?:@&=+$_.~*'()";
var TAG_URI_CHARS = TAG_SUFFIX_CHARS + "!,[]";
function tagPercentDecode(source2) {
  let result = "";
  let index = 0;
  while (index < source2.length) {
    if (source2.charCodeAt(index) !== 37) {
      result += source2[index++];
      continue;
    }
    let ch = parseInt(source2.slice(index + 1, index + 3), 16);
    index += 3;
    if (ch >= 192) {
      let remaining = ch < 224 ? 1 : ch < 240 ? 2 : 3;
      ch &= (1 << 6 - remaining) - 1;
      while (remaining-- > 0) {
        ch = ch << 6 | parseInt(source2.slice(index + 1, index + 3), 16) & 63;
        index += 3;
      }
    }
    if (ch < 65536) result += String.fromCharCode(ch);
    else {
      ch -= 65536;
      result += String.fromCharCode(55296 | ch >> 10, 56320 | ch & 1023);
    }
  }
  return result;
}
function tagNameFull(rawTag, tagHandlers) {
  if (rawTag.startsWith("!<") && rawTag.endsWith(">")) return tagPercentDecode(rawTag.slice(2, -1));
  const handleEnd = rawTag.indexOf("!", 1);
  const handle = handleEnd === -1 ? "!" : rawTag.slice(0, handleEnd + 1);
  return tagPercentDecode(tagHandlers?.[handle] ?? DEFAULT_TAG_HANDLERS[handle] ?? handle) + tagPercentDecode(rawTag.slice(handle.length));
}
var NO_RANGE$2 = -1;
var MERGE_TAG_NAME = "tag:yaml.org,2002:merge";
var DEFAULT_CONSTRUCTOR_OPTIONS = {
  filename: "",
  schema: CORE_SCHEMA,
  json: false,
  maxTotalMergeKeys: 1e4,
  maxAliases: -1
};
function eventPosition$1(event) {
  if ("tagStart" in event && event.tagStart !== NO_RANGE$2) return event.tagStart;
  if ("anchorStart" in event && event.anchorStart !== NO_RANGE$2) return event.anchorStart;
  if ("valueStart" in event && event.valueStart !== NO_RANGE$2) return event.valueStart;
  if ("start" in event) return event.start;
  return 0;
}
function throwError$1(state, message) {
  YAMLException.throwAt(state.source, state.position, message, state.filename);
}
function finalizeCollection(state, position, tag, carrier) {
  try {
    return tag.finalize(carrier);
  } catch (error) {
    if (error instanceof YAMLException) throw error;
    YAMLException.throwAt(state.source, position, error instanceof Error ? error.message : String(error), state.filename);
  }
}
function constructScalar(state, event) {
  const source2 = getScalarValue(state.source, event);
  const rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd);
  const strTag2 = state.schema.defaultScalarTag;
  if (rawTag !== "") {
    if (rawTag === "!") return {
      value: source2,
      tag: strTag2
    };
    const tagName = tagNameFull(rawTag, state.tagHandlers);
    const scalarTag = state.schema.lookupScalarTag(tagName);
    if (scalarTag) {
      const result = scalarTag.resolve(source2, true, tagName);
      if (result === NOT_RESOLVED) throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`);
      return {
        value: result,
        tag: scalarTag
      };
    }
    const collectionTagDef = state.schema.lookupMappingTag(tagName) ?? state.schema.lookupSequenceTag(tagName);
    if (collectionTagDef) {
      if (source2 !== "") throwError$1(state, `cannot resolve a node with !<${tagName}> explicit tag`);
      const carrier = collectionTagDef.create(tagName);
      return {
        value: collectionTagDef.carrierIsResult ? carrier : finalizeCollection(state, state.position, collectionTagDef, carrier),
        tag: collectionTagDef
      };
    }
    throwError$1(state, `unknown scalar tag !<${tagName}>`);
  }
  if (event.style === SCALAR_STYLE.PLAIN) return state.schema.resolveImplicitScalarTag(source2);
  return {
    value: strTag2.resolve(source2, false, strTag2.tagName),
    tag: strTag2
  };
}
function collectionTagName(state, event, defaultTagName) {
  const rawTag = event.tagStart === NO_RANGE$2 ? "" : state.source.slice(event.tagStart, event.tagEnd);
  return rawTag === "" || rawTag === "!" ? defaultTagName : tagNameFull(rawTag, state.tagHandlers);
}
function isMappingTag(tag) {
  return tag.nodeKind === "mapping";
}
function chargeMergeWork(state) {
  state.totalMergeKeys++;
  if (state.maxTotalMergeKeys !== -1 && state.totalMergeKeys > state.maxTotalMergeKeys) throwError$1(state, `merge keys exceeded maxTotalMergeKeys (${state.maxTotalMergeKeys})`);
}
function mergeKeys(state, frame, source2, sourceTag) {
  chargeMergeWork(state);
  for (const sourceKey of sourceTag.keys(source2)) {
    chargeMergeWork(state);
    if (frame.tag.has(frame.value, sourceKey)) continue;
    const err = frame.tag.addPair(frame.value, sourceKey, sourceTag.get(source2, sourceKey));
    if (err) throwError$1(state, err);
    frame.overridable ??= /* @__PURE__ */ new Set();
    frame.overridable.add(sourceKey);
  }
}
function mergeSource(state, frame, source2, sourceTag) {
  state.position = frame.keyPosition;
  if (isMappingTag(sourceTag)) mergeKeys(state, frame, source2, sourceTag);
  else if (sourceTag.nodeKind === "sequence" && Array.isArray(source2)) {
    if (source2.length > 100) throwError$1(state, "abnormal merge sequence size");
    for (const element of source2) {
      const elementTag = state.nodeTags.get(element);
      if (!elementTag) throwError$1(state, "cannot merge mappings; the provided source object is unacceptable");
      mergeKeys(state, frame, element, elementTag);
    }
  } else throwError$1(state, "cannot merge mappings; the provided source object is unacceptable");
}
function addMappingValue(state, frame, key, value, tag) {
  state.position = frame.keyPosition;
  if (frame.keyIsMerge) {
    mergeSource(state, frame, value, tag);
    return;
  }
  if (!state.json && frame.tag.has(frame.value, key) && !frame.overridable?.has(key)) throwError$1(state, "duplicated mapping key");
  const err = frame.tag.addPair(frame.value, key, value);
  if (err) throwError$1(state, err);
  frame.overridable?.delete(key);
}
function addValue(state, value, tag) {
  const frame = state.frames[state.frames.length - 1];
  if (frame.kind === "document") {
    frame.value = value;
    frame.hasValue = true;
  } else if (frame.kind === "sequence") {
    if (isMappingTag(tag)) state.nodeTags.set(value, tag);
    const err = frame.tag.addItem(frame.value, value, frame.index++);
    if (err) throwError$1(state, err);
  } else if (frame.hasKey) {
    const key = frame.key;
    frame.key = void 0;
    frame.hasKey = false;
    addMappingValue(state, frame, key, value, tag);
  } else {
    frame.key = value;
    frame.keyPosition = state.position;
    frame.hasKey = true;
    frame.keyIsMerge = tag.tagName === MERGE_TAG_NAME;
  }
}
function storeAnchor(state, event, value, tag, isValueFinal) {
  if (event.anchorStart !== NO_RANGE$2) {
    const anchor = {
      value,
      tag,
      isValueFinal
    };
    state.anchors.set(state.source.slice(event.anchorStart, event.anchorEnd), anchor);
    return anchor;
  }
  return null;
}
function constructFromEvents(events, options) {
  const state = {
    ...DEFAULT_CONSTRUCTOR_OPTIONS,
    ...options,
    events,
    documents: [],
    eventIndex: 0,
    position: 0,
    frames: [],
    anchors: /* @__PURE__ */ new Map(),
    nodeTags: /* @__PURE__ */ new Map(),
    tagHandlers: /* @__PURE__ */ Object.create(null),
    totalMergeKeys: 0,
    aliasCount: 0
  };
  while (state.eventIndex < state.events.length) {
    const event = state.events[state.eventIndex++];
    state.position = eventPosition$1(event);
    switch (event.type) {
      case EVENT_ID.DOCUMENT:
        state.anchors = /* @__PURE__ */ new Map();
        state.nodeTags = /* @__PURE__ */ new Map();
        state.aliasCount = 0;
        state.tagHandlers = /* @__PURE__ */ Object.create(null);
        for (const directive of event.directives) if (directive.kind === "tag") state.tagHandlers[directive.handle] = directive.prefix;
        state.frames.push({
          kind: "document",
          position: state.position,
          value: void 0,
          hasValue: false
        });
        break;
      case EVENT_ID.SCALAR: {
        const { value, tag } = constructScalar(state, event);
        storeAnchor(state, event, value, tag, true);
        addValue(state, value, tag);
        break;
      }
      case EVENT_ID.SEQUENCE: {
        const tagName = collectionTagName(state, event, "tag:yaml.org,2002:seq");
        const tag = state.schema.lookupSequenceTag(tagName);
        if (!tag) throwError$1(state, `unknown sequence tag !<${tagName}>`);
        const value = tag.create(tagName);
        const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
        state.frames.push({
          kind: "sequence",
          position: state.position,
          value,
          tag,
          anchor,
          index: 0
        });
        break;
      }
      case EVENT_ID.MAPPING: {
        const tagName = collectionTagName(state, event, "tag:yaml.org,2002:map");
        const tag = state.schema.lookupMappingTag(tagName);
        if (!tag) throwError$1(state, `unknown mapping tag !<${tagName}>`);
        const value = tag.create(tagName);
        const anchor = storeAnchor(state, event, value, tag, tag.carrierIsResult);
        state.frames.push({
          kind: "mapping",
          position: state.position,
          value,
          tag,
          anchor,
          key: void 0,
          keyPosition: state.position,
          hasKey: false,
          keyIsMerge: false,
          overridable: null
        });
        break;
      }
      case EVENT_ID.ALIAS: {
        if (state.maxAliases !== -1 && ++state.aliasCount > state.maxAliases) throwError$1(state, `aliases exceeded maxAliases (${state.maxAliases})`);
        const name = state.source.slice(event.anchorStart, event.anchorEnd);
        const anchor = state.anchors.get(name);
        if (!anchor) throwError$1(state, `unidentified alias "${name}"`);
        if (!anchor.isValueFinal) throwError$1(state, `recursive alias "${name}" is not supported for tag ${anchor.tag.tagName} because it uses finalize()`);
        addValue(state, anchor.value, anchor.tag);
        break;
      }
      case EVENT_ID.POP: {
        const frame = state.frames.pop();
        if (frame.kind === "mapping" && frame.hasKey) {
          state.position = frame.keyPosition;
          throwError$1(state, "incomplete mapping pair in event stream");
        }
        if (frame.kind === "document") state.documents.push(frame.value);
        else {
          const value = frame.tag.carrierIsResult ? frame.value : finalizeCollection(state, frame.position, frame.tag, frame.value);
          if (frame.anchor) {
            frame.anchor.value = value;
            frame.anchor.isValueFinal = true;
          }
          addValue(state, value, frame.tag);
        }
        break;
      }
    }
  }
  return state.documents;
}
var NO_RANGE$1 = -1;
var HAS_OWN = Object.prototype.hasOwnProperty;
var CONTEXT_FLOW_IN = 1;
var CONTEXT_FLOW_OUT = 2;
var CONTEXT_BLOCK_IN = 3;
var CONTEXT_BLOCK_OUT = 4;
var PATTERN_NON_PRINTABLE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x84\x86-\x9F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/;
var PATTERN_FLOW_INDICATORS = /[,\[\]{}]/;
var PATTERN_TAG_HANDLE = /^(?:!|!!|![0-9A-Za-z-]+!)$/;
var NS_URI_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$,_.!~*'()\[\]])`;
var NS_TAG_CHAR = String.raw`(?:%[0-9A-Fa-f]{2}|[0-9A-Za-z\-#;/?:@&=+$.~*'()_])`;
var PATTERN_TAG_URI = new RegExp(`^(?:${NS_URI_CHAR})*$`);
var PATTERN_TAG_SUFFIX = new RegExp(`^(?:${NS_TAG_CHAR})+$`);
var PATTERN_TAG_PREFIX = new RegExp(`^(?:!(?:${NS_URI_CHAR})*|${NS_TAG_CHAR}(?:${NS_URI_CHAR})*)$`);
var DEFAULT_PARSER_OPTIONS = {
  filename: "",
  maxDepth: 100
};
function addDocumentEvent(state, explicitStart, explicitEnd) {
  state.events.push({
    type: EVENT_ID.DOCUMENT,
    explicitStart,
    explicitEnd,
    directives: state.directives
  });
}
function addSequenceEvent(state, start, anchorStart, anchorEnd, tagStart, tagEnd, style) {
  state.events.push({
    type: EVENT_ID.SEQUENCE,
    start,
    anchorStart,
    anchorEnd,
    tagStart,
    tagEnd,
    style
  });
}
function addMappingEvent(state, start, anchorStart, anchorEnd, tagStart, tagEnd, style) {
  state.events.push({
    type: EVENT_ID.MAPPING,
    start,
    anchorStart,
    anchorEnd,
    tagStart,
    tagEnd,
    style
  });
}
function insertFlowPairMappingEvent(state, snapshot) {
  state.events.splice(snapshot.eventsLength, 0, {
    type: EVENT_ID.MAPPING,
    start: snapshot.position,
    anchorStart: NO_RANGE$1,
    anchorEnd: NO_RANGE$1,
    tagStart: NO_RANGE$1,
    tagEnd: NO_RANGE$1,
    style: COLLECTION_STYLE.FLOW
  });
}
function addScalarEvent(state, valueStart, valueEnd, anchorStart, anchorEnd, tagStart, tagEnd, style, chomping = CHOMPING_MODE.CLIP, indent = -1, fast = false) {
  state.events.push({
    type: EVENT_ID.SCALAR,
    valueStart,
    valueEnd,
    anchorStart,
    anchorEnd,
    tagStart,
    tagEnd,
    style,
    chomping,
    indent,
    fast
  });
}
function addAliasEvent(state, anchorStart, anchorEnd) {
  state.events.push({
    type: EVENT_ID.ALIAS,
    anchorStart,
    anchorEnd
  });
}
function addPopEvent(state) {
  state.events.push({ type: EVENT_ID.POP });
}
function addEmptyScalarEvent(state) {
  addScalarEvent(state, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, NO_RANGE$1, SCALAR_STYLE.PLAIN);
}
function emptyProperties() {
  return {
    anchorStart: NO_RANGE$1,
    anchorEnd: NO_RANGE$1,
    tagStart: NO_RANGE$1,
    tagEnd: NO_RANGE$1
  };
}
function snapshotState(state) {
  return {
    position: state.position,
    line: state.line,
    lineStart: state.lineStart,
    lineIndent: state.lineIndent,
    firstTabInLine: state.firstTabInLine,
    eventsLength: state.events.length
  };
}
function restoreState(state, snapshot) {
  state.position = snapshot.position;
  state.line = snapshot.line;
  state.lineStart = snapshot.lineStart;
  state.lineIndent = snapshot.lineIndent;
  state.firstTabInLine = snapshot.firstTabInLine;
  state.events.length = snapshot.eventsLength;
}
function throwError(state, message) {
  YAMLException.throwAt(state.input.slice(0, state.length), state.position, message, state.filename);
}
function isEol(c) {
  return c === 10 || c === 13;
}
function isWhiteSpace2(c) {
  return c === 9 || c === 32;
}
function isWsOrEol(c) {
  return isWhiteSpace2(c) || isEol(c);
}
function isWsOrEolOrEnd(c) {
  return c === 0 || isWsOrEol(c);
}
function isFlowIndicator(c) {
  return c === 44 || c === 91 || c === 93 || c === 123 || c === 125;
}
function fromDecimalCode(c) {
  return c >= 48 && c <= 57 ? c - 48 : -1;
}
function fromHexCode(c) {
  if (c >= 48 && c <= 57) return c - 48;
  const lc = c | 32;
  if (lc >= 97 && lc <= 102) return lc - 97 + 10;
  return -1;
}
function escapedHexLen(c) {
  if (c === 120) return 2;
  if (c === 117) return 4;
  if (c === 85) return 8;
  return 0;
}
function isSimpleEscape(c) {
  return c === 48 || c === 97 || c === 98 || c === 116 || c === 9 || c === 110 || c === 118 || c === 102 || c === 114 || c === 101 || c === 32 || c === 34 || c === 47 || c === 92 || c === 78 || c === 95 || c === 76 || c === 80;
}
function consumeLineBreak(state) {
  if (state.input.charCodeAt(state.position) === 10) state.position++;
  else {
    state.position++;
    if (state.input.charCodeAt(state.position) === 10) state.position++;
  }
  state.line++;
  state.lineStart = state.position;
  state.lineIndent = 0;
  state.firstTabInLine = -1;
}
function skipSeparationSpace(state, allowComments) {
  let lineBreaks = 0;
  let ch = state.input.charCodeAt(state.position);
  let hasSeparation = state.position === state.lineStart || isWsOrEol(state.input.charCodeAt(state.position - 1));
  while (ch !== 0) {
    while (isWhiteSpace2(ch)) {
      hasSeparation = true;
      if (ch === 9 && state.firstTabInLine === -1) state.firstTabInLine = state.position;
      ch = state.input.charCodeAt(++state.position);
    }
    if (allowComments && hasSeparation && ch === 35) do
      ch = state.input.charCodeAt(++state.position);
    while (!isEol(ch) && ch !== 0);
    if (!isEol(ch)) break;
    consumeLineBreak(state);
    lineBreaks++;
    hasSeparation = true;
    ch = state.input.charCodeAt(state.position);
    while (ch === 32) {
      state.lineIndent++;
      ch = state.input.charCodeAt(++state.position);
    }
  }
  return lineBreaks;
}
function testDocumentSeparator(state, position = state.position) {
  const ch = state.input.charCodeAt(position);
  if ((ch === 45 || ch === 46) && ch === state.input.charCodeAt(position + 1) && ch === state.input.charCodeAt(position + 2)) {
    const following = state.input.charCodeAt(position + 3);
    return following === 0 || isWsOrEol(following);
  }
  return false;
}
function skipByteOrderMark(state) {
  if (state.position === state.lineStart && state.input.charCodeAt(state.position) === 65279) {
    state.position++;
    state.lineStart = state.position;
  }
}
function testDocumentBoundary(state) {
  if (state.position !== state.lineStart) return false;
  if (testDocumentSeparator(state)) return true;
  if (state.input.charCodeAt(state.position) !== 65279) return false;
  const snapshot = snapshotState(state);
  skipByteOrderMark(state);
  skipSeparationSpace(state, true);
  const ch = state.input.charCodeAt(state.position);
  const result = state.position === state.lineStart && (ch === 37 || ch === 45 && testDocumentSeparator(state));
  restoreState(state, snapshot);
  return result;
}
function skipUntilLineEnd(state) {
  let ch = state.input.charCodeAt(state.position);
  while (ch !== 0 && !isEol(ch)) ch = state.input.charCodeAt(++state.position);
}
function checkPrintable(state, start, end) {
  const match = PATTERN_NON_PRINTABLE.exec(state.input.slice(start, end));
  if (match !== null) {
    state.position = start + match.index + match[0].length - 1;
    throwError(state, "the stream contains non-printable characters");
  }
}
function readTagProperty(state, props, inFlow) {
  if (state.input.charCodeAt(state.position) !== 33) return false;
  if (props.tagStart !== NO_RANGE$1) throwError(state, "duplication of a tag property");
  const start = state.position;
  let isVerbatim = false;
  let isNamed = false;
  let tagHandle = "!";
  let ch = state.input.charCodeAt(++state.position);
  if (ch === 60) {
    isVerbatim = true;
    ch = state.input.charCodeAt(++state.position);
  } else if (ch === 33) {
    isNamed = true;
    tagHandle = "!!";
    ch = state.input.charCodeAt(++state.position);
  }
  let suffixStart = state.position;
  let tagName;
  if (isVerbatim) {
    while (ch !== 0 && ch !== 62) ch = state.input.charCodeAt(++state.position);
    if (ch !== 62) throwError(state, "unexpected end of the stream within a verbatim tag");
    tagName = state.input.slice(suffixStart, state.position);
    state.position++;
  } else {
    while (ch !== 0 && !isWsOrEol(ch) && !(inFlow && isFlowIndicator(ch))) {
      if (ch === 33) {
        if (!isNamed) {
          tagHandle = state.input.slice(suffixStart - 1, state.position + 1);
          if (!PATTERN_TAG_HANDLE.test(tagHandle)) throwError(state, "named tag handle cannot contain such characters");
          isNamed = true;
          suffixStart = state.position + 1;
        } else throwError(state, "tag suffix cannot contain exclamation marks");
      }
      ch = state.input.charCodeAt(++state.position);
    }
    tagName = state.input.slice(suffixStart, state.position);
    if (PATTERN_FLOW_INDICATORS.test(tagName)) throwError(state, "tag suffix cannot contain flow indicator characters");
  }
  if (tagName && !(isVerbatim ? PATTERN_TAG_URI.test(tagName) : PATTERN_TAG_SUFFIX.test(tagName))) throwError(state, `tag name cannot contain such characters: ${tagName}`);
  if (!isVerbatim && tagHandle !== "!" && tagHandle !== "!!" && !HAS_OWN.call(state.tagHandlers, tagHandle)) throwError(state, `undeclared tag handle "${tagHandle}"`);
  props.tagStart = start;
  props.tagEnd = state.position;
  return true;
}
function readAnchorProperty(state, props) {
  if (state.input.charCodeAt(state.position) !== 38) return false;
  if (props.anchorStart !== NO_RANGE$1) throwError(state, "duplication of an anchor property");
  state.position++;
  const start = state.position;
  while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position))) state.position++;
  if (state.position === start) throwError(state, "name of an anchor node must contain at least one character");
  props.anchorStart = start;
  props.anchorEnd = state.position;
  return true;
}
function readAlias(state, props) {
  if (state.input.charCodeAt(state.position) !== 42) return false;
  if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) throwError(state, "alias node should not have any properties");
  state.position++;
  const start = state.position;
  while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position)) && !isFlowIndicator(state.input.charCodeAt(state.position))) state.position++;
  if (state.position === start) throwError(state, "name of an alias node must contain at least one character");
  addAliasEvent(state, start, state.position);
  return true;
}
function readFlowScalarBreak(state, nodeIndent) {
  skipSeparationSpace(state, false);
  if (state.lineIndent < nodeIndent) throwError(state, "deficient indentation");
}
function readSingleQuotedScalar(state, nodeIndent, props) {
  if (state.input.charCodeAt(state.position) !== 39) return false;
  state.position++;
  const start = state.position;
  let simple = true;
  while (state.input.charCodeAt(state.position) !== 0) {
    const ch = state.input.charCodeAt(state.position);
    if (ch === 39) {
      if (state.input.charCodeAt(state.position + 1) === 39) {
        simple = false;
        state.position += 2;
        continue;
      }
      const end = state.position;
      state.position++;
      addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.SINGLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple);
      return true;
    }
    if (isEol(ch)) {
      simple = false;
      readFlowScalarBreak(state, nodeIndent);
    } else if (state.position === state.lineStart && testDocumentSeparator(state)) throwError(state, "unexpected end of the document within a single quoted scalar");
    else if (ch !== 9 && ch < 32) throwError(state, "expected valid JSON character");
    else state.position++;
  }
  throwError(state, "unexpected end of the stream within a single quoted scalar");
}
function readDoubleQuotedScalar(state, nodeIndent, props) {
  if (state.input.charCodeAt(state.position) !== 34) return false;
  state.position++;
  const start = state.position;
  let simple = true;
  while (state.input.charCodeAt(state.position) !== 0) {
    const ch = state.input.charCodeAt(state.position);
    if (ch === 34) {
      const end = state.position;
      state.position++;
      addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.DOUBLE_QUOTED, CHOMPING_MODE.CLIP, -1, simple);
      return true;
    }
    if (ch === 92) {
      simple = false;
      const escaped = state.input.charCodeAt(++state.position);
      if (isEol(escaped)) readFlowScalarBreak(state, nodeIndent);
      else if (isSimpleEscape(escaped)) state.position++;
      else {
        let hexLength = escapedHexLen(escaped);
        if (hexLength === 0) throwError(state, "unknown escape sequence");
        while (hexLength-- > 0) {
          state.position++;
          if (fromHexCode(state.input.charCodeAt(state.position)) < 0) throwError(state, "expected hexadecimal character");
        }
        state.position++;
      }
    } else if (isEol(ch)) {
      simple = false;
      readFlowScalarBreak(state, nodeIndent);
    } else if (state.position === state.lineStart && testDocumentSeparator(state)) throwError(state, "unexpected end of the document within a double quoted scalar");
    else if (ch !== 9 && ch < 32) throwError(state, "expected valid JSON character");
    else state.position++;
  }
  throwError(state, "unexpected end of the stream within a double quoted scalar");
}
function readBlockScalar(state, parentIndent, props) {
  const ch = state.input.charCodeAt(state.position);
  let chomping = CHOMPING_MODE.CLIP;
  let indent = -1;
  let detectedIndent = false;
  if (ch !== 124 && ch !== 62) return false;
  const style = ch === 124 ? SCALAR_STYLE.LITERAL_BLOCK : SCALAR_STYLE.FOLDED_BLOCK;
  state.position++;
  while (state.input.charCodeAt(state.position) !== 0) {
    const current = state.input.charCodeAt(state.position);
    const digit = fromDecimalCode(current);
    if (current === 43 || current === 45) {
      if (chomping !== CHOMPING_MODE.CLIP) throwError(state, "repeat of a chomping mode identifier");
      chomping = current === 43 ? CHOMPING_MODE.KEEP : CHOMPING_MODE.STRIP;
      state.position++;
    } else if (digit >= 0) {
      if (digit === 0) throwError(state, "bad explicit indentation width of a block scalar; it cannot be less than one");
      if (detectedIndent) throwError(state, "repeat of an indentation width identifier");
      indent = parentIndent + digit - 1;
      detectedIndent = true;
      state.position++;
    } else break;
  }
  let hadWhitespace = false;
  while (isWhiteSpace2(state.input.charCodeAt(state.position))) {
    hadWhitespace = true;
    state.position++;
  }
  if (hadWhitespace && state.input.charCodeAt(state.position) === 35) skipUntilLineEnd(state);
  if (isEol(state.input.charCodeAt(state.position))) consumeLineBreak(state);
  else if (state.input.charCodeAt(state.position) !== 0) throwError(state, "a line break is expected");
  let contentIndent = detectedIndent ? indent : -1;
  let maxLeadingIndent = 0;
  const valueStart = state.position;
  let valueEnd = state.position;
  while (state.input.charCodeAt(state.position) !== 0) {
    const linePosition = state.position;
    let column = 0;
    while (state.input.charCodeAt(linePosition + column) === 32) column++;
    const first = state.input.charCodeAt(linePosition + column);
    if (first === 0) {
      if (contentIndent >= 0) {
        if (column > contentIndent) valueEnd = linePosition + column;
      } else if (column > 0) valueEnd = linePosition + column;
      break;
    }
    if (testDocumentBoundary(state)) break;
    if (!detectedIndent && contentIndent === -1 && isEol(first)) maxLeadingIndent = Math.max(maxLeadingIndent, column);
    if (!detectedIndent && contentIndent === -1 && !isEol(first)) {
      if (first === 9 && column < parentIndent) {
        state.position = linePosition + column;
        throwError(state, "tab characters must not be used in indentation");
      }
      if (column >= parentIndent && column < maxLeadingIndent) {
        state.position = linePosition + column;
        throwError(state, "bad indentation of a mapping entry");
      }
    }
    if (contentIndent === -1 && first !== 0 && !isEol(first) && column < parentIndent) {
      state.lineIndent = column;
      state.position = linePosition + column;
      break;
    }
    if (!detectedIndent && first !== 0 && !isEol(first) && contentIndent === -1) contentIndent = column;
    const requiredIndent = contentIndent === -1 ? parentIndent + 1 : contentIndent;
    if (first !== 0 && !isEol(first) && column < requiredIndent) {
      state.lineIndent = column;
      state.position = linePosition + column;
      break;
    }
    skipUntilLineEnd(state);
    valueEnd = state.position;
    if (isEol(state.input.charCodeAt(state.position))) {
      consumeLineBreak(state);
      valueEnd = state.position;
    }
  }
  checkPrintable(state, valueStart, valueEnd);
  addScalarEvent(state, valueStart, valueEnd, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, style, chomping, contentIndent);
  return true;
}
function canStartPlainScalar(state, nodeContext) {
  const ch = state.input.charCodeAt(state.position);
  const inFlow = nodeContext === CONTEXT_FLOW_IN;
  if (ch === 0 || isWsOrEol(ch) || ch === 35 || ch === 38 || ch === 42 || ch === 33 || ch === 124 || ch === 62 || ch === 39 || ch === 34 || ch === 37 || ch === 64 || ch === 96 || isFlowIndicator(ch)) return false;
  if (ch === 63 || ch === 45) {
    const following = state.input.charCodeAt(state.position + 1);
    if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) return false;
  }
  return true;
}
function readPlainScalar(state, nodeIndent, nodeContext, props) {
  if (!canStartPlainScalar(state, nodeContext)) return false;
  const start = state.position;
  let end = state.position;
  let ch = state.input.charCodeAt(state.position);
  const inFlow = nodeContext === CONTEXT_FLOW_IN;
  let multiline = false;
  while (ch !== 0) {
    if (testDocumentBoundary(state)) break;
    if (ch === 58) {
      const following = state.input.charCodeAt(state.position + 1);
      if (isWsOrEolOrEnd(following) || inFlow && isFlowIndicator(following)) break;
    } else if (ch === 35) {
      if (isWsOrEol(state.input.charCodeAt(state.position - 1))) break;
    } else if (inFlow && isFlowIndicator(ch)) break;
    else if (isEol(ch)) {
      const savedPosition = state.position;
      const savedLine = state.line;
      const savedLineStart = state.lineStart;
      const savedLineIndent = state.lineIndent;
      skipSeparationSpace(state, false);
      if (state.lineIndent >= nodeIndent) {
        multiline = true;
        ch = state.input.charCodeAt(state.position);
        continue;
      }
      state.position = savedPosition;
      state.line = savedLine;
      state.lineStart = savedLineStart;
      state.lineIndent = savedLineIndent;
      break;
    }
    if (!isWhiteSpace2(ch)) end = state.position + 1;
    ch = state.input.charCodeAt(++state.position);
  }
  if (end === start) return false;
  checkPrintable(state, start, end);
  addScalarEvent(state, start, end, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN, CHOMPING_MODE.CLIP, -1, !multiline);
  return true;
}
function skipFlowSeparationSpace(state, nodeIndent) {
  const startLine2 = state.line;
  skipSeparationSpace(state, true);
  if (state.line > startLine2 && state.lineIndent < nodeIndent || state.firstTabInLine !== -1 && state.lineIndent < nodeIndent) throwError(state, "deficient indentation");
}
function readFlowCollection(state, nodeIndent, props) {
  const ch = state.input.charCodeAt(state.position);
  const isMapping = ch === 123;
  const start = state.position;
  let readNext = true;
  if (ch !== 91 && ch !== 123) return false;
  const terminator = isMapping ? 125 : 93;
  if (isMapping) addMappingEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW);
  else addSequenceEvent(state, start, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.FLOW);
  state.position++;
  while (state.input.charCodeAt(state.position) !== 0) {
    skipFlowSeparationSpace(state, nodeIndent);
    let ch2 = state.input.charCodeAt(state.position);
    if (ch2 === terminator) {
      state.position++;
      addPopEvent(state);
      return true;
    } else if (!readNext) throwError(state, "missed comma between flow collection entries");
    else if (ch2 === 44) throwError(state, "expected the node content, but found ','");
    let isPair = false;
    let isExplicitPair = false;
    if (ch2 === 63 && isWsOrEol(state.input.charCodeAt(state.position + 1))) {
      isPair = isExplicitPair = true;
      state.position += 1;
      skipFlowSeparationSpace(state, nodeIndent);
    }
    const entryLine = state.line;
    const entryStart = snapshotState(state);
    const keyWasRead = parseNode(state, nodeIndent, CONTEXT_FLOW_IN, false, true);
    skipFlowSeparationSpace(state, nodeIndent);
    ch2 = state.input.charCodeAt(state.position);
    if ((isMapping || isExplicitPair || state.line === entryLine) && ch2 === 58) {
      isPair = true;
      state.position++;
      skipFlowSeparationSpace(state, nodeIndent);
      if (!isMapping) {
        insertFlowPairMappingEvent(state, entryStart);
        if (!keyWasRead) addEmptyScalarEvent(state);
      } else if (!keyWasRead) addEmptyScalarEvent(state);
      if (!parseNode(state, nodeIndent, CONTEXT_FLOW_IN, false, true)) addEmptyScalarEvent(state);
      skipFlowSeparationSpace(state, nodeIndent);
      if (!isMapping) addPopEvent(state);
    } else if (isMapping && isPair) {
      if (!keyWasRead) addEmptyScalarEvent(state);
      addEmptyScalarEvent(state);
    } else if (isMapping) addEmptyScalarEvent(state);
    else if (isPair) {
      insertFlowPairMappingEvent(state, entryStart);
      if (!keyWasRead) addEmptyScalarEvent(state);
      addEmptyScalarEvent(state);
      addPopEvent(state);
    }
    ch2 = state.input.charCodeAt(state.position);
    if (ch2 === 44) {
      readNext = true;
      state.position++;
    } else readNext = false;
  }
  throwError(state, "unexpected end of the stream within a flow collection");
}
function readBlockSequence(state, nodeIndent, props) {
  if (state.firstTabInLine !== -1 || state.input.charCodeAt(state.position) !== 45 || !isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) return false;
  addSequenceEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK);
  while (state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) {
    if (state.firstTabInLine !== -1) {
      state.position = state.firstTabInLine;
      throwError(state, "tab characters must not be used in indentation");
    }
    const entryLine = state.line;
    state.position++;
    const hadBreak = skipSeparationSpace(state, true) > 0;
    if (state.firstTabInLine !== -1 && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) throwError(state, "bad indentation of a sequence entry");
    if (hadBreak && state.lineIndent <= nodeIndent) addEmptyScalarEvent(state);
    else parseNode(state, nodeIndent, CONTEXT_BLOCK_IN, false, true);
    skipSeparationSpace(state, true);
    if (state.lineIndent < nodeIndent || state.position >= state.length) break;
    if (state.lineIndent > nodeIndent) throwError(state, "bad indentation of a sequence entry");
    if (state.line === entryLine && state.input.charCodeAt(state.position) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 1))) throwError(state, "bad indentation of a sequence entry");
  }
  addPopEvent(state);
  return true;
}
function readBlockMapping(state, nodeIndent, flowIndent, props) {
  let atExplicitKey = false;
  let detected = false;
  let mappingOpened = false;
  let pendingExplicitKey = false;
  if (state.firstTabInLine !== -1) return false;
  let ch = state.input.charCodeAt(state.position);
  while (ch !== 0) {
    if (!atExplicitKey && state.firstTabInLine !== -1) {
      state.position = state.firstTabInLine;
      throwError(state, "tab characters must not be used in indentation");
    }
    const following = state.input.charCodeAt(state.position + 1);
    const entryLine = state.line;
    if ((ch === 63 || ch === 58) && isWsOrEolOrEnd(following)) {
      if (!mappingOpened) {
        addMappingEvent(state, state.position, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, COLLECTION_STYLE.BLOCK);
        mappingOpened = true;
      }
      if (ch === 63) {
        if (atExplicitKey) addEmptyScalarEvent(state);
        detected = true;
        atExplicitKey = true;
      } else if (atExplicitKey) atExplicitKey = false;
      else {
        addEmptyScalarEvent(state);
        detected = true;
        atExplicitKey = false;
      }
      state.position += 1;
      pendingExplicitKey = true;
    } else {
      if (atExplicitKey) {
        addEmptyScalarEvent(state);
        atExplicitKey = false;
      }
      const beforeKey = snapshotState(state);
      if (!parseNode(state, flowIndent, CONTEXT_FLOW_OUT, false, true)) break;
      if (state.line === entryLine) {
        ch = state.input.charCodeAt(state.position);
        while (isWhiteSpace2(ch)) ch = state.input.charCodeAt(++state.position);
        if (ch === 58) {
          ch = state.input.charCodeAt(++state.position);
          if (!isWsOrEolOrEnd(ch)) throwError(state, "a whitespace character is expected after the key-value separator within a block mapping");
          if (!mappingOpened) {
            state.events.splice(beforeKey.eventsLength, 0, {
              type: EVENT_ID.MAPPING,
              start: beforeKey.position,
              anchorStart: props.anchorStart,
              anchorEnd: props.anchorEnd,
              tagStart: props.tagStart,
              tagEnd: props.tagEnd,
              style: COLLECTION_STYLE.BLOCK
            });
            mappingOpened = true;
          }
          detected = true;
          atExplicitKey = false;
          pendingExplicitKey = false;
        } else if (detected) throwError(state, "expected ':' after a mapping key");
        else {
          if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) {
            restoreState(state, beforeKey);
            return false;
          }
          return true;
        }
      } else if (detected) throwError(state, "can not read a block mapping entry; a multiline key may not be an implicit key");
      else {
        if (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1) {
          restoreState(state, beforeKey);
          return false;
        }
        return true;
      }
    }
    if (parseNode(state, nodeIndent, CONTEXT_BLOCK_OUT, true, pendingExplicitKey)) pendingExplicitKey = false;
    if (!atExplicitKey) {
      if (pendingExplicitKey) {
        addEmptyScalarEvent(state);
        pendingExplicitKey = false;
      }
    }
    skipSeparationSpace(state, true);
    ch = state.input.charCodeAt(state.position);
    if ((state.line === entryLine || state.lineIndent > nodeIndent) && ch !== 0) throwError(state, "bad indentation of a mapping entry");
    else if (state.lineIndent < nodeIndent) break;
  }
  if (!detected) return false;
  if (atExplicitKey) addEmptyScalarEvent(state);
  if (mappingOpened) addPopEvent(state);
  return true;
}
function parseNode(state, parentIndent, nodeContext, allowToSeek, allowCompact, allowPropertyMapping = true) {
  if (state.depth >= state.maxDepth) throwError(state, `nesting exceeded maxDepth (${state.maxDepth})`);
  state.depth++;
  let indentStatus = 1;
  let atNewLine = false;
  let hasContent = false;
  let propertyStart = null;
  const props = emptyProperties();
  let allowBlockScalars = nodeContext === CONTEXT_BLOCK_OUT || nodeContext === CONTEXT_BLOCK_IN;
  let allowBlockCollections = allowBlockScalars;
  const allowBlockStyles = allowBlockScalars;
  if (allowToSeek && skipSeparationSpace(state, true)) {
    atNewLine = true;
    if (state.lineIndent > parentIndent) indentStatus = 1;
    else if (state.lineIndent === parentIndent) indentStatus = 0;
    else indentStatus = -1;
  }
  if (indentStatus === 1) while (true) {
    const ch = state.input.charCodeAt(state.position);
    const propertyState = snapshotState(state);
    if (atNewLine && indentStatus !== 1 && (ch === 33 || ch === 38)) break;
    if (atNewLine && allowBlockStyles && (props.tagStart !== NO_RANGE$1 || props.anchorStart !== NO_RANGE$1) && (ch === 33 || ch === 38)) {
      const fallbackState = snapshotState(state);
      const flowIndent = parentIndent + 1;
      if (readBlockMapping(state, state.position - state.lineStart, flowIndent, props) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING) {
        state.depth--;
        return true;
      }
      restoreState(state, fallbackState);
    }
    if (atNewLine && (ch === 33 && props.tagStart !== NO_RANGE$1 || ch === 38 && props.anchorStart !== NO_RANGE$1)) break;
    if (!readTagProperty(state, props, nodeContext === CONTEXT_FLOW_IN) && !readAnchorProperty(state, props)) break;
    if (propertyStart === null) propertyStart = propertyState;
    if (skipSeparationSpace(state, true)) {
      atNewLine = true;
      allowBlockCollections = allowBlockStyles;
      if (state.lineIndent > parentIndent) indentStatus = 1;
      else if (state.lineIndent === parentIndent) indentStatus = 0;
      else indentStatus = -1;
    } else allowBlockCollections = false;
  }
  if (allowBlockCollections) allowBlockCollections = atNewLine || allowCompact;
  if (indentStatus === 1 || nodeContext === CONTEXT_BLOCK_OUT) {
    const flowIndent = nodeContext === CONTEXT_FLOW_IN || nodeContext === CONTEXT_FLOW_OUT ? parentIndent : parentIndent + 1;
    const blockIndent = state.position - state.lineStart;
    if (indentStatus === 1) {
      if (allowBlockCollections && (readBlockSequence(state, blockIndent, props) || readBlockMapping(state, blockIndent, flowIndent, props)) || readFlowCollection(state, flowIndent, props)) hasContent = true;
      else {
        const ch = state.input.charCodeAt(state.position);
        if (propertyStart !== null && allowPropertyMapping && allowBlockStyles && !allowBlockCollections && ch !== 124 && ch !== 62) {
          const fallbackState = snapshotState(state);
          const propertyIndent = propertyStart.position - propertyStart.lineStart;
          restoreState(state, propertyStart);
          if (readBlockMapping(state, propertyIndent, flowIndent, emptyProperties()) && state.events[fallbackState.eventsLength]?.type === EVENT_ID.MAPPING) hasContent = true;
          else restoreState(state, fallbackState);
        }
        if (!hasContent && (allowBlockScalars && readBlockScalar(state, flowIndent, props) || readSingleQuotedScalar(state, flowIndent, props) || readDoubleQuotedScalar(state, flowIndent, props) || readAlias(state, props) || readPlainScalar(state, flowIndent, nodeContext, props))) hasContent = true;
      }
    } else if (indentStatus === 0) hasContent = allowBlockCollections && readBlockSequence(state, blockIndent, props);
  }
  allowBlockScalars = allowBlockScalars && !hasContent;
  if (!hasContent && (props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1 || allowBlockScalars)) {
    addScalarEvent(state, NO_RANGE$1, NO_RANGE$1, props.anchorStart, props.anchorEnd, props.tagStart, props.tagEnd, SCALAR_STYLE.PLAIN);
    hasContent = true;
  }
  state.depth--;
  return hasContent || props.anchorStart !== NO_RANGE$1 || props.tagStart !== NO_RANGE$1;
}
function readDirective(state) {
  if (state.lineIndent > 0 || state.input.charCodeAt(state.position) !== 37) return false;
  state.position++;
  const nameStart = state.position;
  while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position))) state.position++;
  const name = state.input.slice(nameStart, state.position);
  const args = [];
  if (name.length === 0) throwError(state, "directive name must not be less than one character in length");
  while (state.input.charCodeAt(state.position) !== 0 && !isEol(state.input.charCodeAt(state.position))) {
    while (isWhiteSpace2(state.input.charCodeAt(state.position))) state.position++;
    if (state.input.charCodeAt(state.position) === 35 || isEol(state.input.charCodeAt(state.position)) || state.input.charCodeAt(state.position) === 0) break;
    const start = state.position;
    while (state.input.charCodeAt(state.position) !== 0 && !isWsOrEol(state.input.charCodeAt(state.position))) state.position++;
    args.push(state.input.slice(start, state.position));
  }
  if (isEol(state.input.charCodeAt(state.position))) consumeLineBreak(state);
  if (name === "YAML") {
    if (state.directives.some((directive) => directive.kind === "yaml")) throwError(state, "duplication of %YAML directive");
    if (args.length !== 1) throwError(state, "YAML directive accepts exactly one argument");
    const match = /^([0-9]+)\.([0-9]+)$/.exec(args[0]);
    if (match === null) throwError(state, "ill-formed argument of the YAML directive");
    if (parseInt(match[1], 10) !== 1) throwError(state, "unacceptable YAML version of the document");
    state.directives.push({
      kind: "yaml",
      version: args[0]
    });
  } else if (name === "TAG") {
    if (args.length !== 2) throwError(state, "TAG directive accepts exactly two arguments");
    const [handle, prefix] = args;
    if (!PATTERN_TAG_HANDLE.test(handle)) throwError(state, "ill-formed tag handle (first argument) of the TAG directive");
    if (HAS_OWN.call(state.tagHandlers, handle)) throwError(state, `there is a previously declared suffix for "${handle}" tag handle`);
    if (!PATTERN_TAG_PREFIX.test(prefix)) throwError(state, "ill-formed tag prefix (second argument) of the TAG directive");
    state.tagHandlers[handle] = prefix;
    state.directives.push({
      kind: "tag",
      handle,
      prefix
    });
  }
  return true;
}
function readDocument(state) {
  state.directives = [];
  state.tagHandlers = /* @__PURE__ */ Object.create(null);
  let hasDirectives = false;
  skipSeparationSpace(state, true);
  while (readDirective(state)) {
    hasDirectives = true;
    skipSeparationSpace(state, true);
  }
  let explicitStart = false;
  let explicitEnd = false;
  let allowCompact = true;
  if (state.lineIndent === 0 && state.input.charCodeAt(state.position) === 45 && state.input.charCodeAt(state.position + 1) === 45 && state.input.charCodeAt(state.position + 2) === 45 && isWsOrEolOrEnd(state.input.charCodeAt(state.position + 3))) {
    explicitStart = true;
    const markerLine = state.line;
    state.position += 3;
    skipSeparationSpace(state, true);
    allowCompact = state.line > markerLine;
  } else if (hasDirectives) throwError(state, "directives end mark is expected");
  const documentEventIndex = state.events.length;
  if (!explicitStart && state.position === state.lineStart && state.input.charCodeAt(state.position) === 46 && testDocumentSeparator(state)) {
    state.position += 3;
    skipSeparationSpace(state, true);
    return;
  }
  addDocumentEvent(state, explicitStart, false);
  if (!parseNode(state, state.lineIndent - 1, CONTEXT_BLOCK_OUT, false, allowCompact, allowCompact)) addEmptyScalarEvent(state);
  skipSeparationSpace(state, true);
  if (state.position === state.lineStart && testDocumentSeparator(state)) {
    explicitEnd = state.input.charCodeAt(state.position) === 46;
    if (explicitEnd) {
      const markerLine = state.line;
      state.position += 3;
      skipSeparationSpace(state, true);
      if (state.line === markerLine && state.position < state.length) throwError(state, "end of the stream or a document separator is expected");
    }
  }
  const documentEvent = state.events[documentEventIndex];
  if (documentEvent?.type === EVENT_ID.DOCUMENT) documentEvent.explicitEnd = explicitEnd;
  addPopEvent(state);
  if (!explicitEnd && state.position < state.length && !testDocumentBoundary(state)) throwError(state, "end of the stream or a document separator is expected");
}
function parseEvents(input, options) {
  const length = input.length;
  const state = {
    ...DEFAULT_PARSER_OPTIONS,
    ...options,
    input: `${input}\0`,
    length,
    position: 0,
    line: 0,
    lineStart: 0,
    lineIndent: 0,
    firstTabInLine: -1,
    depth: 0,
    directives: [],
    tagHandlers: /* @__PURE__ */ Object.create(null),
    events: []
  };
  const nullpos = input.indexOf("\0");
  if (nullpos !== -1) YAMLException.throwAt(input, nullpos, "null byte is not allowed in input", state.filename);
  while (state.position < state.length) {
    skipByteOrderMark(state);
    skipSeparationSpace(state, true);
    if (state.position >= state.length) break;
    const documentStart = state.position;
    readDocument(state);
    if (state.position === documentStart)
      throwError(state, "can not read a document");
  }
  return state.events;
}
var DEFAULT_LOAD_OPTIONS = {
  ...DEFAULT_PARSER_OPTIONS,
  ...DEFAULT_CONSTRUCTOR_OPTIONS
};
function loadDocuments(input, options = {}) {
  const opts = {
    ...DEFAULT_LOAD_OPTIONS,
    ...options
  };
  const source2 = String(input);
  const PARSER_OPT_KEYS = Object.keys(DEFAULT_PARSER_OPTIONS);
  const CONSTRUCTOR_OPT_KEYS = Object.keys(DEFAULT_CONSTRUCTOR_OPTIONS);
  return constructFromEvents(parseEvents(source2, pick(opts, PARSER_OPT_KEYS)), {
    ...pick(opts, CONSTRUCTOR_OPT_KEYS),
    source: source2
  });
}
function load(input, options) {
  const documents = loadDocuments(input, options);
  if (documents.length === 0) throw new YAMLException("expected a document, but the input is empty");
  if (documents.length === 1) return documents[0];
  throw new YAMLException("expected a single document in the stream, but found more");
}
function hasBit(mask, bit) {
  return (mask & 1 << bit) !== 0;
}
var DEFAULT_SCALAR_STYLE_RULES = {
  applyQuoteFlowKeysOption,
  doubleQuoteForInvisibles,
  doubleQuoteWhitespaceOnly,
  applyForceQuotesOption,
  tryLongOrMultilineAsBlock,
  quoteInvalidPlain,
  fallbackToDoubleQuoted
};
function _preferredQuotedStyle(layout) {
  if (layout.presenterOptions.quoteStyle === "single" && hasBit(layout.allowedStylesMask, SCALAR_STYLE.SINGLE_QUOTED)) return SCALAR_STYLE.SINGLE_QUOTED;
  return SCALAR_STYLE.DOUBLE_QUOTED;
}
function applyQuoteFlowKeysOption(layout) {
  if (!layout.presenterOptions.quoteFlowKeys) return;
  if (!layout.isKey || !layout.flowOnly || layout.style !== SCALAR_STYLE.PLAIN) return;
  layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function doubleQuoteForInvisibles(layout) {
  if (layout.style === SCALAR_STYLE.PLAIN && /[\t\x7F-\xA0\u2028\u2029\uFEFF\uFFFE\uFFFF]/.test(layout.node.value)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function doubleQuoteWhitespaceOnly(layout) {
  if (layout.style === SCALAR_STYLE.PLAIN && /^\s+$/.test(layout.node.value)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
function applyForceQuotesOption(layout) {
  if (!layout.presenterOptions.forceQuotes) return;
  if (layout.isKey || layout.style !== SCALAR_STYLE.PLAIN) return;
  if (layout.node.tag !== layout.presenterOptions.schema.defaultScalarTag.tagName) return;
  layout.style = layout.node.value.includes("\n") ? SCALAR_STYLE.DOUBLE_QUOTED : _preferredQuotedStyle(layout);
}
function tryLongOrMultilineAsBlock(layout) {
  if (layout.style !== SCALAR_STYLE.PLAIN || layout.isKey) return;
  const value = layout.node.value;
  const multiline = value.indexOf("\n") !== -1;
  if (!hasBit(layout.allowedStylesMask, SCALAR_STYLE.LITERAL_BLOCK)) {
    if (multiline) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
    return;
  }
  const w = layout.presenterOptions.lineWidth;
  if (w === -1) {
    if (multiline) layout.style = SCALAR_STYLE.LITERAL_BLOCK;
    return;
  }
  const availableWidth = Math.max(Math.min(w, 40), w - layout.shiftOfContent);
  let position = 0;
  let shouldFold = false;
  while (position <= value.length) {
    let lineEnd = value.length;
    const nextLineBreak = value.indexOf("\n", position);
    if (nextLineBreak !== -1) lineEnd = nextLineBreak;
    const line2 = value.slice(position, lineEnd);
    if (line2.length > availableWidth && line2[0] !== " " && / [^ \t]/.test(line2)) shouldFold = true;
    if (nextLineBreak === -1) break;
    position = nextLineBreak + 1;
  }
  if (shouldFold) layout.style = SCALAR_STYLE.FOLDED_BLOCK;
  else if (multiline) layout.style = SCALAR_STYLE.LITERAL_BLOCK;
}
function quoteInvalidPlain(layout) {
  if (layout.style === SCALAR_STYLE.PLAIN && !hasBit(layout.allowedStylesMask, SCALAR_STYLE.PLAIN)) layout.style = _preferredQuotedStyle(layout);
}
function fallbackToDoubleQuoted(layout) {
  if (!hasBit(layout.allowedStylesMask, layout.style)) layout.style = SCALAR_STYLE.DOUBLE_QUOTED;
}
var SRC_C_PRINTABLE = "[\\x09\\x0A\\x0D\\x20-\\x7E\\x85\\xA0-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}]";
var SRC_B_CHAR = "[\\n\\r]";
var SRC_C_BYTE_ORDER_MARK = "\\uFEFF";
var SRC_S_WHITE = "[ \\t]";
var SRC_NB_CHAR = `(?:(?!(?:${SRC_B_CHAR}|${SRC_C_BYTE_ORDER_MARK}))${SRC_C_PRINTABLE})`;
var SRC_NS_CHAR = `(?:(?!${SRC_S_WHITE})${SRC_NB_CHAR})`;
var SRC_NB_JSON = "[\\x09\\x20-\\uD7FF\\uE000-\\uFFFF\\u{10000}-\\u{10FFFF}]";
var SRC_C_INDICATOR = "[-?:,\\[\\]{}#&*!|>'\"%@`]";
var SRC_C_FLOW_INDICATOR = "[,\\[\\]{}]";
var SRC_NS_PLAIN_SAFE_FLOW_OUT = SRC_NS_CHAR;
var SRC_NS_PLAIN_SAFE_FLOW_IN = `(?:(?!${SRC_C_FLOW_INDICATOR})${SRC_NS_CHAR})`;
var SRC_NS_PLAIN_FIRST_FLOW_OUT = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))`;
var SRC_NS_PLAIN_FIRST_FLOW_IN = `(?:(?:(?!${SRC_C_INDICATOR})${SRC_NS_CHAR})|[?:-](?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))`;
var SRC_NS_PLAIN_CHAR_FLOW_OUT = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_OUT})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_OUT}))#*`;
var SRC_NS_PLAIN_CHAR_FLOW_IN = `(?:(?:(?![:#])${SRC_NS_PLAIN_SAFE_FLOW_IN})|:(?=${SRC_NS_PLAIN_SAFE_FLOW_IN}))#*`;
var SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_OUT})*`;
var SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN = `(?:${SRC_S_WHITE}*${SRC_NS_PLAIN_CHAR_FLOW_IN})*`;
var SRC_NS_PLAIN_ONE_LINE_FLOW_OUT = `${SRC_NS_PLAIN_FIRST_FLOW_OUT}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`;
var SRC_NS_PLAIN_ONE_LINE_FLOW_IN = `${SRC_NS_PLAIN_FIRST_FLOW_IN}#*${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`;
var SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_OUT;
var SRC_NS_PLAIN_ONE_LINE_FLOW_KEY = SRC_NS_PLAIN_ONE_LINE_FLOW_IN;
var SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_OUT}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_OUT}`;
var SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN = `\\n+${SRC_NS_PLAIN_CHAR_FLOW_IN}${SRC_NB_NS_PLAIN_IN_LINE_FLOW_IN}`;
var SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT = `${SRC_NS_PLAIN_ONE_LINE_FLOW_OUT}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_OUT})*`;
var SRC_NS_PLAIN_MULTI_LINE_FLOW_IN = `${SRC_NS_PLAIN_ONE_LINE_FLOW_IN}(?:${SRC_S_NS_PLAIN_NEXT_LINE_FLOW_IN})*`;
var NS_PLAIN_FLOW_OUT = new RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_OUT})$`, "u");
var NS_PLAIN_FLOW_IN = new RegExp(`^(?:${SRC_NS_PLAIN_MULTI_LINE_FLOW_IN})$`, "u");
var NS_PLAIN_BLOCK_KEY = new RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_BLOCK_KEY})$`, "u");
var NS_PLAIN_FLOW_KEY = new RegExp(`^(?:${SRC_NS_PLAIN_ONE_LINE_FLOW_KEY})$`, "u");
var NB_SINGLE_ONE_LINE = new RegExp(`^(?:${SRC_NB_JSON})*$`, "u");
var NB_SINGLE_MULTI_LINE = new RegExp(`^(?:${SRC_NB_JSON}|\\n)*$`, "u");
var BLOCK_SCALAR_CONTENT = new RegExp(`^(?:${SRC_NB_CHAR}|\\n)*$`, "u");
var DEFAULT_PRESENTER_OPTIONS = {
  indent: 2,
  seqNoIndent: false,
  seqInlineFirst: true,
  lineWidth: 80,
  flowBracketPadding: false,
  flowSkipCommaSpace: false,
  flowSkipColonSpace: false,
  quoteFlowKeys: false,
  quoteStyle: "single",
  forceQuotes: false,
  scalarStyleRules: Object.keys(DEFAULT_SCALAR_STYLE_RULES).map((name) => Reflect.get(DEFAULT_SCALAR_STYLE_RULES, name)),
  tagBeforeAnchor: false
};
var DEFAULT_DUMP_OPTIONS = {
  ...DEFAULT_PRESENTER_OPTIONS,
  schema: DUMP_SCHEMA,
  skipInvalid: false,
  noRefs: false,
  flowLevel: -1,
  sortKeys: false,
  transform: () => {
  }
};
var EVENT_DOCUMENT = EVENT_ID.DOCUMENT;
var EVENT_SEQUENCE = EVENT_ID.SEQUENCE;
var EVENT_MAPPING = EVENT_ID.MAPPING;
var EVENT_SCALAR = EVENT_ID.SCALAR;
var EVENT_ALIAS = EVENT_ID.ALIAS;
var EVENT_POP = EVENT_ID.POP;
var SCALAR_STYLE_PLAIN = SCALAR_STYLE.PLAIN;
var SCALAR_STYLE_SINGLE_QUOTED = SCALAR_STYLE.SINGLE_QUOTED;
var SCALAR_STYLE_DOUBLE_QUOTED = SCALAR_STYLE.DOUBLE_QUOTED;
var SCALAR_STYLE_LITERAL_BLOCK = SCALAR_STYLE.LITERAL_BLOCK;
var SCALAR_STYLE_FOLDED_BLOCK = SCALAR_STYLE.FOLDED_BLOCK;
var COLLECTION_STYLE_BLOCK = COLLECTION_STYLE.BLOCK;
var COLLECTION_STYLE_FLOW = COLLECTION_STYLE.FLOW;
var CHOMPING_CLIP = CHOMPING_MODE.CLIP;
var CHOMPING_STRIP = CHOMPING_MODE.STRIP;
var CHOMPING_KEEP = CHOMPING_MODE.KEEP;

// src/core/story.ts
var STORY_TYPES = ["feature", "fix", "refactor", "chore", "docs"];
var STATUSES = ["Draft", "Approved", "Done"];
var KINDS = ["test", "manual"];
var RECORD_START = "<!-- doggo-stack:record:start -->";
var RECORD_END = "<!-- doggo-stack:record:end -->";
var RECORD_NOTICE = "<!-- written by the CLI at Done. Do not edit. -->";
var FIELDS = ["id", "title", "type", "after", "priority", "tests", "status", "approval", "feature", "points"];
var REQUIRED = ["id", "title", "type", "status"];
var STORY_ID = /^S-\d{3,}$/;
var CRITERION_ID = /^AC-\d+$/;
var FEATURE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var HASH2 = /^sha256:[0-9a-f]{64}$/;
var DELIMITER = /^---[ \t]*$/;
var FENCE = /^ {0,3}(`{3,}|~{3,})/;
var HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
var TABLE_LINE = /^\s*\|/;
var StoryError = class extends Error {
  file;
  // The line the problem is on, counted from 1, or null when it is about the file as a whole.
  line;
  constructor(file, line2, problem) {
    super(`${file}${line2 === null ? "" : `:${line2}`}: ${problem}`);
    this.name = "StoryError";
    this.file = file;
    this.line = line2;
  }
};
function splitLines(text2) {
  const parts = text2.split("\n");
  const lines = parts.map((part2, index) => {
    if (index === parts.length - 1) return { text: part2, eol: "" };
    return part2.endsWith("\r") ? { text: part2.slice(0, -1), eol: "\r\n" } : { text: part2, eol: "\n" };
  });
  if (lines.at(-1)?.text === "") lines.pop();
  return lines;
}
var joinLines = (lines) => lines.map((line2) => line2.text + line2.eol).join("");
var eolOf2 = (lines) => lines.find((line2) => line2.eol !== "")?.eol ?? "\n";
var isObject5 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function describe2(value) {
  if (value === null || value === void 0) return "empty";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return Array.isArray(value) ? "a list" : "a set of fields";
}
var isRealDate = (date) => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date;
};
function parseStory(text2, file) {
  return read(text2, file).story;
}
function read(text2, file) {
  const fail = (line2, problem) => {
    throw new StoryError(file, line2, problem);
  };
  const lines = splitLines(text2);
  const texts = lines.map((line2, index) => index === 0 ? line2.text.replace(/^\uFEFF/, "") : line2.text);
  if (!DELIMITER.test(texts[0] ?? ""))
    fail(1, 'the file does not start with front matter. The first line must be "---", then the fields, then "---".');
  const close = texts.findIndex((line2, index) => index > 0 && DELIMITER.test(line2));
  if (close < 0) fail(1, 'the front matter has no closing "---" line.');
  const fields = readFields(texts, close, fail);
  const body = readBody(texts, close, fail);
  return {
    story: { ...fields, criteria: body.criteria, record: body.record },
    layout: { lines, texts, close, record: body.recordAt }
  };
}
function fieldIndex(texts, close, key) {
  const name = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^(["']?)${name}\\1[ \\t]*:`);
  return texts.findIndex((line2, index) => index > 0 && index < close && pattern.test(line2));
}
function readFields(texts, close, fail) {
  const source2 = texts.slice(1, close);
  if (source2.every((line2) => /^\s*(#.*)?$/.test(line2))) fail(null, "the front matter is empty.");
  let data;
  try {
    data = load(`${source2.join("\n")}
`, { schema: CORE_SCHEMA, maxAliases: 0, maxDepth: 10 });
  } catch (error) {
    if (error instanceof YAMLException) {
      const line2 = error.mark ? Math.min(error.mark.line + 2, close) : null;
      fail(line2, `the front matter is not valid YAML: ${error.reason}.`);
    }
    fail(null, `the front matter could not be read: ${error.message}.`);
  }
  if (!isObject5(data)) fail(null, 'the front matter must be a set of fields, such as "id: S-001".');
  const fields = data;
  const lineOf = (key) => {
    const index = fieldIndex(texts, close, key);
    return index < 0 ? null : index + 1;
  };
  for (const key of Object.keys(fields)) {
    if (!FIELDS.includes(key))
      fail(lineOf(key), `"${key}" is not a story field. The fields are: ${FIELDS.join(", ")}.`);
  }
  for (const key of REQUIRED) {
    if (!Object.hasOwn(fields, key)) fail(null, `"${key}" is missing.`);
  }
  const id = fields.id;
  if (typeof id !== "string" || !STORY_ID.test(id))
    fail(lineOf("id"), `"id" must be S- and a number of three digits or more, such as S-001. It is ${describe2(id)}.`);
  const title = fields.title;
  if (typeof title !== "string" || title.trim() === "" || /[\r\n]/.test(title)) {
    const quote = typeof title === "number" || typeof title === "boolean" ? " Put it in double quotes." : "";
    fail(lineOf("title"), `"title" must be one line of text, and not empty.${quote}`);
  }
  const oneOf = (key, allowed) => {
    const value = fields[key];
    if (typeof value !== "string" || !allowed.includes(value))
      fail(lineOf(key), `"${key}" must be one of ${allowed.join(", ")}. It is ${describe2(value)}.`);
    return value;
  };
  const type = oneOf("type", STORY_TYPES);
  const status2 = oneOf("status", STATUSES);
  const after2 = [];
  if (fields.after !== void 0 && fields.after !== null) {
    const line2 = lineOf("after");
    if (!Array.isArray(fields.after))
      fail(line2, `"after" must be a list of story ids, such as [S-001]. It is ${describe2(fields.after)}.`);
    for (const item of fields.after) {
      if (typeof item !== "string" || !STORY_ID.test(item))
        fail(line2, `"after" holds ${describe2(item)}, which is not a story id.`);
      if (item === id) fail(line2, `"after" names the story itself.`);
      if (after2.includes(item)) fail(line2, `"after" names ${item} twice.`);
      after2.push(item);
    }
  }
  const tests = [];
  if (fields.tests !== void 0 && fields.tests !== null) {
    const line2 = lineOf("tests");
    if (!Array.isArray(fields.tests))
      fail(
        line2,
        `"tests" must be a list of file paths, such as [test/sign-in.test.ts]. It is ${describe2(fields.tests)}.`
      );
    for (const item of fields.tests) {
      const problem = pathProblem(item);
      if (problem) fail(line2, `"tests" holds ${describe2(item)}, which cannot be used: ${problem}.`);
      if (tests.includes(item)) fail(line2, `"tests" names ${item} twice.`);
      tests.push(item);
    }
  }
  const whole = (key) => {
    const value = fields[key];
    if (value === void 0 || value === null) return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
      fail(lineOf(key), `"${key}" must be a whole number, 1 or more. It is ${describe2(value)}.`);
    return value;
  };
  let feature = null;
  if (fields.feature !== void 0 && fields.feature !== null) {
    if (typeof fields.feature !== "string" || !FEATURE.test(fields.feature))
      fail(
        lineOf("feature"),
        `"feature" must be a short name in lower case letters, digits and hyphens, such as auth. It is ${describe2(fields.feature)}.`
      );
    feature = fields.feature;
  }
  return {
    id,
    title,
    type,
    after: after2,
    priority: whole("priority"),
    tests,
    status: status2,
    approval: readApproval(fields.approval, lineOf("approval"), id, fail),
    feature,
    points: whole("points")
  };
}
function readApproval(value, line2, id, fail) {
  if (value === void 0 || value === null) return null;
  const again = `The CLI writes this field. Take it out, and approve the story again with "doggo-stack story approve ${id}".`;
  const keys = isObject5(value) ? Object.keys(value).sort().join(",") : "";
  if (keys !== "date,gates,spec") fail(line2, `"approval" must hold spec, gates and date, and nothing else. ${again}`);
  const { spec, gates, date } = value;
  if (typeof spec !== "string" || !HASH2.test(spec)) fail(line2, `"approval" has a spec that is not a hash. ${again}`);
  if (typeof gates !== "string" || !HASH2.test(gates))
    fail(line2, `"approval" has a gates value that is not a hash. ${again}`);
  if (!isRealDate(date)) fail(line2, `"approval" has a date that is not a real date, such as 2026-12-10. ${again}`);
  return { spec, gates, date };
}
function readBody(texts, close, fail) {
  const fenced = /* @__PURE__ */ new Set();
  const starts = [];
  const ends = [];
  let section = null;
  let open = false;
  let fence = null;
  for (let index = close + 1; index < texts.length; index += 1) {
    const text2 = texts[index] ?? "";
    const mark = FENCE.exec(text2)?.[1];
    if (fence) {
      fenced.add(index);
      if (mark && mark[0] === fence.char && mark.length >= fence.size && text2.trim() === mark) fence = null;
      continue;
    }
    if (mark) {
      fence = { char: mark[0] ?? "`", size: mark.length };
      fenced.add(index);
      continue;
    }
    const trimmed = text2.trim();
    const heading = HEADING.exec(text2);
    const endsSection = trimmed === RECORD_START || trimmed === RECORD_END || heading && (heading[1] ?? "").length <= 2;
    if (endsSection && open && section) {
      section.end = index;
      open = false;
    }
    if (trimmed === RECORD_START) starts.push(index);
    else if (trimmed === RECORD_END) ends.push(index);
    else if (heading?.[1] === "##" && (heading[2] ?? "").trim().toLowerCase() === "acceptance criteria") {
      if (section) fail(index + 1, 'there are two "## Acceptance criteria" sections.');
      section = { start: index, end: texts.length };
      open = true;
    }
  }
  if (!section) fail(null, 'the story has no "## Acceptance criteria" section.');
  const criteria = readCriteria(texts, section, fenced, fail);
  if (starts.length > 1 || ends.length > 1)
    fail((starts[1] ?? ends[1] ?? 0) + 1, "there is more than one record block.");
  const [start] = starts;
  const [end] = ends;
  if (start === void 0 && end === void 0) return { criteria, record: null, recordAt: null };
  if (end === void 0) fail((start ?? 0) + 1, "the record block has a start line and no end line.");
  if (start === void 0) fail(end + 1, "the record block has an end line and no start line.");
  if (end < start) fail(end + 1, "the record block's end line comes before its start line.");
  const inside = texts.slice(start + 1, end);
  if (inside[0]?.trim() === RECORD_NOTICE) inside.shift();
  return { criteria, record: inside.join("\n"), recordAt: { start, end } };
}
function cells(row) {
  let text2 = row.trim();
  if (text2.startsWith("|")) text2 = text2.slice(1);
  if (text2.endsWith("|") && !text2.endsWith("\\|")) text2 = text2.slice(0, -1);
  const result = [];
  let cell2 = "";
  for (let index = 0; index < text2.length; index += 1) {
    const char = text2[index];
    if (char === "\\" && text2[index + 1] === "|") {
      cell2 += "|";
      index += 1;
    } else if (char === "|") {
      result.push(cell2.trim());
      cell2 = "";
    } else cell2 += char;
  }
  result.push(cell2.trim());
  return result;
}
function readCriteria(texts, section, fenced, fail) {
  const isRow = (index2) => !fenced.has(index2) && TABLE_LINE.test(texts[index2] ?? "");
  let index = section.start + 1;
  while (index < section.end && !isRow(index)) index += 1;
  if (index >= section.end) fail(section.start + 1, 'the "Acceptance criteria" section has no table.');
  const header = cells(texts[index] ?? "").map((cell2) => cell2.toLowerCase());
  if (header.join("|") !== "id|criterion|verified by")
    fail(index + 1, "the criteria table must start with the header | ID | Criterion | Verified by |.");
  index += 1;
  const delimiter = cells(texts[index] ?? "");
  if (index >= section.end || !isRow(index) || delimiter.length !== 3 || !delimiter.every((c) => /^:?-+:?$/.test(c)))
    fail(index + 1, "the line under the criteria table's header must be |---|---|---|.");
  const criteria = [];
  const seen = /* @__PURE__ */ new Map();
  for (index += 1; index < section.end; index += 1) {
    const text2 = texts[index] ?? "";
    if (fenced.has(index) || text2.trim() === "") break;
    const line2 = index + 1;
    if (!TABLE_LINE.test(text2))
      fail(
        line2,
        "this line is part of the criteria table, because no blank line comes before it. Start it with | if it is a criterion, or put a blank line before it."
      );
    const row = cells(text2);
    if (row.length !== 3)
      fail(line2, `this row of the criteria table has ${row.length} cells. It needs 3: ID, Criterion, Verified by.`);
    const [id = "", criterion = "", kind = ""] = row;
    if (!CRITERION_ID.test(id)) fail(line2, `"${id}" is not a criterion id. Use AC- and a number, such as AC-1.`);
    const first = seen.get(id);
    if (first !== void 0) fail(line2, `${id} is used twice, here and on line ${first}.`);
    seen.set(id, line2);
    if (criterion === "") fail(line2, `${id} has no criterion text.`);
    if (!KINDS.includes(kind))
      fail(line2, `${id} is verified by "${kind}". It must be test or manual.`);
    criteria.push({ id, text: criterion, kind, line: line2 });
  }
  for (; index < section.end; index += 1) {
    if (isRow(index))
      fail(index + 1, 'the "Acceptance criteria" section has a second table. Keep every criterion in one table.');
  }
  return criteria;
}
function fieldRange(layout, key) {
  const { texts, close } = layout;
  const start = fieldIndex(texts, close, key);
  if (start < 0) return null;
  const indented = (index) => /^[ \t]+\S/.test(texts[index] ?? "");
  let end = start + 1;
  while (end < close) {
    if (indented(end)) end += 1;
    else if ((texts[end] ?? "").trim() === "") {
      let next2 = end + 1;
      while (next2 < close && (texts[next2] ?? "").trim() === "") next2 += 1;
      if (next2 < close && indented(next2)) end = next2;
      else break;
    } else break;
  }
  return { start, end };
}
function checked(file, written, expected, part2) {
  const plain = (story2) => ({ ...story2, criteria: story2.criteria.map(({ line: _, ...rest }) => rest) });
  let actual = null;
  try {
    actual = parseStory(written, file);
  } catch {
  }
  if (!actual || !isDeepStrictEqual(plain(actual), plain(expected)))
    throw new StoryError(
      file,
      null,
      `DOGGO Stack could not write ${part2} without changing other parts of the file, so it wrote nothing. Put ${part2} on lines of its own, starting at the left edge, and try again.`
    );
  return written;
}
function specHash(story2) {
  const criteria = story2.criteria.map(({ id, text: text2, kind }) => ({ id, text: text2, kind }));
  return hashContent(JSON.stringify({ type: story2.type, criteria }));
}
function checkApproval(story2, gates) {
  const approval = story2.approval;
  if (!approval) return { state: "none" };
  const changed = [];
  if (approval.spec !== specHash(story2)) changed.push("spec");
  if (approval.gates !== gates) changed.push("gates");
  return changed.length === 0 ? { state: "current", approval } : { state: "stale", approval, changed };
}
function staleWhy(check) {
  const parts = check.changed.map(
    (part2) => part2 === "spec" ? "its criteria, their kinds or its type changed" : "the gate settings changed"
  );
  return `${parts.join(", and ")} after it was approved on ${check.approval.date}`;
}
function setStatus(text2, file, status2) {
  if (!STATUSES.includes(status2)) throw new StoryError(file, null, `"${status2}" is not a status.`);
  const { story: story2, layout } = read(text2, file);
  const range = fieldRange(layout, "status");
  const lines = [...layout.lines];
  if (range) {
    const eol = lines[range.start]?.eol || eolOf2(lines);
    lines.splice(range.start, range.end - range.start, { text: `status: ${status2}`, eol });
  }
  return checked(file, joinLines(lines), { ...story2, status: status2 }, '"status"');
}
function setApproval(text2, file, approval) {
  const { spec, gates, date } = approval;
  if (!HASH2.test(spec) || !HASH2.test(gates) || !isRealDate(date))
    throw new StoryError(file, null, "the approval to write needs two sha256 hashes and a date such as 2026-12-10.");
  const { story: story2, layout } = read(text2, file);
  const entry = `approval: { spec: "${spec}", gates: "${gates}", date: "${date}" }`;
  const lines = [...layout.lines];
  const range = fieldRange(layout, "approval");
  if (range) {
    const eol = lines[range.start]?.eol || eolOf2(lines);
    lines.splice(range.start, range.end - range.start, { text: entry, eol });
  } else {
    const at = fieldRange(layout, "status")?.end ?? layout.close;
    lines.splice(at, 0, { text: entry, eol: lines[at - 1]?.eol || eolOf2(lines) });
  }
  return checked(file, joinLines(lines), { ...story2, approval: { spec, gates, date } }, '"approval"');
}
function setRecord(text2, file, record3) {
  const { story: story2, layout } = read(text2, file);
  const body = record3.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  if (body.some((line2) => line2.trim() === RECORD_START || line2.trim() === RECORD_END))
    throw new StoryError(file, null, "the record holds a line that marks the record block, so it cannot be written.");
  const eol = eolOf2(layout.lines);
  const inner = [RECORD_NOTICE, ...body].map((text3) => ({ text: text3, eol }));
  const lines = [...layout.lines];
  if (layout.record) {
    const { start, end } = layout.record;
    lines.splice(start + 1, end - start - 1, ...inner);
  } else {
    const last = lines.at(-1);
    if (last && last.eol === "") lines[lines.length - 1] = { ...last, eol };
    if (last && last.text.trim() !== "") lines.push({ text: "", eol });
    lines.push({ text: RECORD_START, eol }, ...inner, { text: RECORD_END, eol });
  }
  return checked(file, joinLines(lines), { ...story2, record: body.join("\n") }, "the record block");
}
function loopAssumptions(text2) {
  const lines = text2.split(/\r?\n/);
  const notes = lines.findIndex((line2) => /^##\s+Notes\s*$/.test(line2));
  if (notes < 0) return [];
  const found = [];
  let under = -1;
  for (const line2 of lines.slice(notes + 1)) {
    if (/^#{1,2}\s/.test(line2) || line2.startsWith(RECORD_START)) break;
    if (under < 0) {
      const label = /^(\s*)([-*]\s+|#{3,6}\s+)?(?:\*\*|_)?Loop assumptions(?:\*\*|_)?\s*:?(?:\*\*)?\s*(.*)$/i.exec(
        line2
      );
      if (!label) continue;
      under = label[2] && /^[-*]/.test(label[2]) ? (label[1] ?? "").length : Number.POSITIVE_INFINITY;
      if (label[3]?.trim()) found.push(label[3].trim());
      continue;
    }
    if (line2.trim() === "") continue;
    const item = /^(\s*)(?:[-*]|\d+[.)])\s+(.*)$/.exec(line2);
    if (!item || Number.isFinite(under) && (item[1] ?? "").length <= under) break;
    if (item[2]?.trim()) found.push((item[2] ?? "").trim());
  }
  return found;
}
function nextStoryId(taken) {
  let highest = 0;
  for (const number of taken) if (number > highest) highest = number;
  return `S-${String(highest + 1).padStart(3, "0")}`;
}
function slugify(title) {
  const plain = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "").toLowerCase();
  const words = plain.match(/[a-z0-9]+/g) ?? [];
  let slug = "";
  for (const word of words) {
    const next2 = slug === "" ? word : `${slug}-${word}`;
    if (next2.length > 48) break;
    slug = next2;
  }
  if (slug === "" && words[0]) slug = words[0].slice(0, 48);
  return slug === "" ? "story" : slug;
}
function newStoryText(id, title) {
  return [
    "---",
    `id: ${id}`,
    `title: ${JSON.stringify(title)}`,
    "type: feature",
    "after: []",
    "priority: 1",
    "tests: []",
    "status: Draft",
    "---",
    "",
    "## Story",
    "As a [who] I want [what] so that [why].",
    "",
    "## Acceptance criteria",
    "| ID | Criterion | Verified by |",
    "|---|---|---|",
    "| AC-1 | One result that someone can check | test |",
    "",
    "## Notes",
    "- Anything the work needs to know: links, limits, decisions.",
    "",
    RECORD_START,
    RECORD_NOTICE,
    RECORD_END,
    ""
  ].join("\n");
}

// src/core/guard.ts
var NEVER_SAID = "is never the agent's to do in this project, by the policy in .doggo-stack/config.json";
var PERSON_COMMANDS = [
  ["story", "approve"],
  ["story", "signoff"],
  ["story", "unblock"],
  ["gate", "approve"],
  ["gate", "baseline"]
];
function judge(call, context) {
  const hits = call.kind === "shell" ? shellHits(call, context) : fileHits(call, context);
  const verdicts = hits.map((hit) => verdictOf(hit, context)).filter((verdict) => verdict !== null);
  return verdicts.find((verdict) => verdict.decision === "deny") ?? verdicts[0] ?? null;
}
function verdictOf(hit, context) {
  if (hit.kind === "deny") return { decision: "deny", reason: hit.reason };
  const subject = hit.subject ?? RULES[hit.id].what;
  if (context.policy.never.includes(hit.id)) return { decision: "deny", reason: `${subject} ${NEVER_SAID}.` };
  if (!context.policy.approval.includes(hit.id)) return null;
  if (context.mode === "hitl") return { decision: "ask", reason: `${subject} needs a person's approval first.` };
  const who = context.mode === "unattended" ? "this run is unattended, so nobody can approve it" : "the armed loop's record cannot be read, so it is not known that a person is there";
  const block = `doggo-stack story block ${context.story ?? "<id>"} --reason "<why>" --do "<what a person should do>"`;
  return {
    decision: "deny",
    reason: `${subject} needs a person's approval, and ${who}. Block the story with \`${block}\`.`
  };
}
function projectPath(root, path, cwd = null) {
  const absolute = isAbsolute(path) ? resolve2(path) : resolve2(cwd ?? root, path);
  const rel = relative(resolve2(root), absolute);
  if (rel.startsWith("..") || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}
var same = (path, pattern) => matchesGlob(path.toLowerCase(), pattern.toLowerCase());
var reaches = (path, pattern, removes) => {
  if (same(path, pattern)) return true;
  const base = pattern.replace(/\/\*\*$/, "").toLowerCase();
  return removes && (path === "" || base.startsWith(`${path.toLowerCase().replace(/\/$/, "")}/`));
};
function recordHit(path, removes) {
  const record3 = RECORDS.find((entry) => reaches(path, entry.path, removes));
  if (!record3) return null;
  return {
    kind: "deny",
    reason: `${path || "This folder"} holds DOGGO Stack's own records, which the agent does not change. ${record3.instead}`
  };
}
function pathHits(path, context, removes = false) {
  const record3 = recordHit(path, removes);
  if (record3) return [record3];
  const hits = [];
  for (const id of Object.keys(RULES)) {
    const rule = RULES[id];
    if (rule.paths.some((pattern) => reaches(path, pattern, removes))) hits.push({ kind: "rule", id });
    if (rule.settings && context.settings.some((settings) => reaches(path, settings, removes)))
      hits.push({ kind: "rule", id });
  }
  const name = path.split("/").at(-1) ?? "";
  if (LOCK_FILES.has(name) || LIST_FILES.test(name))
    hits.push({ kind: "rule", id: "dependencies", subject: `A change to ${name}, which lists dependencies,` });
  return hits;
}
var LOCK_FILES = /* @__PURE__ */ new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "go.sum",
  "poetry.lock",
  "uv.lock",
  "Pipfile.lock",
  "Gemfile.lock",
  "composer.lock"
]);
var LIST_FILES = /^(requirements.*\.txt|Pipfile|Gemfile|go\.mod)$/;
var MANIFEST_FIELDS = {
  "package.json": [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
    "bundleDependencies",
    "bundledDependencies",
    "overrides",
    "resolutions"
  ],
  "composer.json": ["require", "require-dev"]
};
function readText2(root, path) {
  try {
    return readFileSync5(resolve2(root, path), "utf8");
  } catch {
    return null;
  }
}
function after(call, before) {
  if (call.kind === "write") return call.content;
  if (call.kind !== "edit" || before === null) return null;
  let text2 = before;
  for (const edit of call.edits) {
    if (edit.old === "" || !text2.includes(edit.old)) return null;
    text2 = edit.all ? text2.replaceAll(edit.old, edit.new) : text2.replace(edit.old, () => edit.new);
  }
  return text2;
}
function fileHits(call, context) {
  const path = projectPath(context.root, call.path);
  if (path === null) return [];
  const hits = pathHits(path, context);
  if (hits.some((hit) => hit.kind === "deny")) return hits;
  const name = path.split("/").at(-1) ?? "";
  const fields = MANIFEST_FIELDS[name];
  const isStory = path.toLowerCase().startsWith(`${context.workspace.toLowerCase()}/stories/`) && name.endsWith(".md");
  if (!fields && !isStory) return hits;
  const before = readText2(context.root, path);
  const changed = after(call, before);
  if (changed === null) return hits;
  if (fields && dependenciesChanged(before, changed, fields))
    hits.push({ kind: "rule", id: "dependencies", subject: `A change to the dependencies in ${name}` });
  if (isStory) hits.push(...storyHits(path, before, changed));
  return hits;
}
function dependenciesChanged(before, changed, fields) {
  const pick2 = (text2) => {
    try {
      const data = JSON.parse(text2 ?? "{}");
      return JSON.stringify(fields.map((field) => data?.[field] ?? null));
    } catch {
      return null;
    }
  };
  const was = pick2(before);
  const now = pick2(changed);
  return was !== null && now !== null && was !== now;
}
function storyHits(path, before, changed) {
  const read2 = (text2) => {
    try {
      return parseStory(text2, path);
    } catch {
      return null;
    }
  };
  const now = read2(changed);
  if (!now) return [];
  const was = before === null ? null : read2(before);
  const id = now.id;
  const cli = `A story's status, approval and record are written by the CLI: a person approves it with \`doggo-stack story approve ${id}\` in their own terminal, and \`doggo-stack story done ${id}\` writes Done. Leave those lines as they are.`;
  if (!was) {
    if (before !== null) return [];
    const fresh = now.status === "Draft" && now.approval === null && (now.record ?? "").trim() === "";
    return fresh ? [] : [{ kind: "deny", reason: `A new story starts in Draft, with no approval or record. ${cli}` }];
  }
  if (was.status !== now.status || JSON.stringify(was.approval) !== JSON.stringify(now.approval))
    return [{ kind: "deny", reason: cli }];
  if ((was.record ?? "") !== (now.record ?? "")) return [{ kind: "deny", reason: cli }];
  if (was.approval && specHash(was) !== specHash(now))
    return [
      {
        kind: "deny",
        reason: `${id}'s type and criteria are locked by its approval of ${was.approval.date}. Changing them is the person's call: ask them. They edit the story, then approve it again with \`doggo-stack story approve ${id}\` in their own terminal.`
      }
    ];
  return [];
}
var REMOVES = /* @__PURE__ */ new Set(["rm", "rmdir", "unlink", "shred"]);
var CHANGES = /* @__PURE__ */ new Set(["touch", "truncate", "chmod", "chown", "chgrp", "tee"]);
var WRITES_LAST = /* @__PURE__ */ new Set(["cp", "install", "rsync", "ln"]);
function writtenPaths(name, args, command) {
  const paths = command.writes.map((path) => ({ path, removes: false }));
  const { short, long, plain } = flagsOf(args);
  const add = (list, removes) => paths.push(...list.map((path) => ({ path, removes })));
  if (REMOVES.has(name)) add(plain, true);
  else if (CHANGES.has(name)) add(plain, false);
  else if (name === "mv" && plain.length > 1) {
    add(plain.slice(0, -1), true);
    add(plain.slice(-1), false);
  } else if (WRITES_LAST.has(name) && plain.length > 1) add(plain.slice(-1), false);
  else if (name === "dd")
    add(
      args.filter((arg) => arg.startsWith("of=")).map((arg) => arg.slice(3)),
      false
    );
  else if ((name === "sed" || name === "perl") && (short.has("i") || long.has("--in-place"))) add(plain, false);
  return paths;
}
function shellHits(call, context) {
  const hits = [];
  let cwd = call.cwd;
  for (const command of simpleCommands(call.command)) {
    const { name, args } = unwrap(command.words);
    const [target] = args;
    if (name === "cd" && target !== void 0 && target !== "-" && !target.startsWith("~"))
      cwd = resolve2(cwd ?? context.root, target);
    hits.push(...simpleHits(command, cwd, context));
  }
  return hits;
}
function simpleHits(command, cwd, context) {
  const hits = [];
  const { name, args } = unwrap(command.words);
  for (const written of writtenPaths(name, args, command)) {
    const path = projectPath(context.root, written.path, cwd);
    if (path !== null) hits.push(...pathHits(path, context, written.removes));
  }
  hits.push(...commandHits(name, args, context));
  if (name === "find")
    for (let at = 0; at < args.length; at += 1) {
      if (!["-exec", "-execdir", "-ok", "-okdir"].includes(args[at])) continue;
      const end = args.findIndex((arg, index) => index > at && (arg === ";" || arg === "+"));
      const words = args.slice(at + 1, end < 0 ? args.length : end);
      hits.push(...simpleHits({ words, writes: [] }, cwd, context));
      at = end < 0 ? args.length : end;
    }
  return hits;
}
function commandHits(name, args, context) {
  const rule = (id, subject) => [{ kind: "rule", id, ...subject ? { subject } : {} }];
  const runtime = runtimeArgs([name, ...args]);
  if (runtime) return runtimeHits(runtime, context);
  const { short, long, plain } = flagsOf(args);
  const sub = plain[0] ?? "";
  switch (name) {
    case "git":
      return gitHits(args, context);
    case "gh":
      if (sub === "pr" && plain[1] === "merge") return rule("merge-pull-request");
      if (sub === "api" && args.some((arg) => /\/pulls\/[^/\s]+\/merge\b|mergePullRequest/.test(arg)))
        return rule("merge-pull-request");
      if (sub === "release" && plain[1] === "create") return rule("publish", "Publishing a release");
      return [];
    case "rm":
      return short.has("r") || short.has("R") || long.has("--recursive") ? rule("recursive-delete") : [];
    case "rimraf":
      return rule("recursive-delete");
    case "find":
      return args.includes("-delete") ? rule("recursive-delete", "Deleting what find matches") : [];
    default:
      return [...toolHits(name, sub, plain, short, long), ...sqlHits(name, args)];
  }
}
function runtimeArgs(words) {
  const at = words.findIndex((word) => programName(word) === "doggo-stack" || /(^|[/\\])doggo-stack\.mjs$/.test(word));
  return at < 0 ? null : words.slice(at + 1);
}
function runtimeHits(args, context) {
  const plain = args.filter((arg) => !arg.startsWith("-"));
  const run = runHits(plain, args, context);
  if (run.length > 0) return run;
  const person = PERSON_COMMANDS.find(([group, sub]) => plain[0] === group && plain[1] === sub);
  if (person)
    return [
      {
        kind: "deny",
        reason: `\`doggo-stack ${person.join(" ")}\` is a person's to run, in their own terminal. Give them the command, and wait for them.`
      }
    ];
  if ((plain[0] === "init" || plain[0] === "uninstall") && !args.includes("--dry-run"))
    return [
      {
        kind: "rule",
        id: "agent-settings",
        subject: `\`doggo-stack ${plain[0]}\` changes the agent's settings, so it`
      }
    ];
  return [];
}
function armsLoop(call) {
  if (call.kind !== "shell") return false;
  return simpleCommands(call.command).some((command) => {
    const { name, args } = unwrap(command.words);
    const runtime = runtimeArgs([name, ...args]);
    const plain = runtime?.filter((arg) => !arg.startsWith("-")) ?? [];
    return plain[0] === "story" && plain[1] === "start" && (runtime ?? []).includes("--loop");
  });
}
var callText = (call) => (call.kind === "shell" ? call.command : `${call.kind} ${call.path}`).slice(0, 500);
function runHits(plain, args, context) {
  const run = context.run;
  if (!run) return [];
  if (plain[0] === "loop" && plain[1] === "pause" && context.mode === "unattended") {
    const next2 = run.next();
    if (next2 === null || next2 === "stop" || next2 === "finished") return [];
    return [
      {
        kind: "deny",
        reason: `In an unattended run the agent disarms the loop only when \`doggo-stack next\` says stop or finished, so that the limits the CLI counts are not reset. It says ${next2} now: do that.`
      }
    ];
  }
  if (plain[0] !== "story" || plain[1] !== "start" || !args.includes("--loop")) return [];
  const hits = [];
  const armedAt = run.armedFromSession();
  if (armedAt)
    hits.push({
      kind: "deny",
      reason: `This session armed an unattended run at ${armedAt}, and a session arms one, so that a run's limits cannot be reset from inside it. End the session and report what the run did: a person arms the next run.`
    });
  if (armingMode(args, run.loopMode) === "unattended" && !run.refusingModes.includes(run.permissionMode ?? "")) {
    const now = run.permissionMode === null ? "The agent did not say which mode this session is in." : `This session is in ${run.permissionMode}.`;
    hits.push({
      kind: "deny",
      reason: `An unattended run is armed only in a permission mode in which DOGGO Stack's refusals were seen to hold: ${run.refusingModes.join(", ")}. ${now} A person starts the session in one of those modes.`
    });
  }
  return hits;
}
function armingMode(args, fallback) {
  for (let at = 0; at < args.length; at += 1) {
    const arg = args[at];
    if (arg === "--mode") return args[at + 1] ?? fallback;
    if (arg.startsWith("--mode=")) return arg.slice("--mode=".length);
  }
  return fallback;
}
function pushHits(context) {
  const unattended = context.mode === "unattended" || (context.run?.armedFromSession() ?? null) !== null;
  if (!unattended) return [];
  return [
    {
      kind: "deny",
      reason: "Nothing is pushed in an unattended run, to any branch: a person reads the run's record and pushes. Leave the work committed or in the tree, and report it."
    }
  ];
}
var PUSH_VALUE_OPTIONS = /* @__PURE__ */ new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);
function gitHits(args, context) {
  const git = gitCommand(args);
  if (!git) return [];
  const { short, long } = flagsOf(git.args);
  const hits = [];
  const rule = (id) => hits.push({ kind: "rule", id });
  if (git.sub === "push") {
    const run = pushHits(context);
    if (run.length > 0) return run;
    const plain = [];
    for (let at = 0; at < git.args.length; at += 1) {
      const arg = git.args[at];
      if (PUSH_VALUE_OPTIONS.has(arg)) at += 1;
      else if (!arg.startsWith("-")) plain.push(arg);
    }
    const [remote, ...refspecs] = plain;
    const forced = short.has("f") || ["--force", "--force-with-lease", "--force-if-includes", "--mirror"].some((flag) => long.has(flag)) || refspecs.some((spec) => spec.startsWith("+"));
    if (forced) rule("force-push");
    const deleting = short.has("d") || long.has("--delete") || refspecs.some((spec) => spec.startsWith(":"));
    if (deleting) rule("delete-branch");
    if (pushesDefault(remote ?? "origin", refspecs, long, context)) rule("push-default-branch");
  } else if (COMMITTING.has(git.sub)) return commitHits(git.sub, short, long, context);
  else if (git.sub === "reset" && long.has("--hard")) rule("hard-reset");
  else if (git.sub === "clean" && !short.has("n") && !long.has("--dry-run")) rule("git-clean");
  else if (git.sub === "branch" && (short.has("d") || short.has("D") || long.has("--delete"))) rule("delete-branch");
  return hits;
}
var COMMITTING = /* @__PURE__ */ new Set(["commit", "merge", "pull", "rebase", "cherry-pick", "revert", "am", "commit-tree"]);
function commitHits(sub, short, long, context) {
  if (context.mode !== "unattended") return [];
  const deny = (why2) => [
    {
      kind: "deny",
      reason: `In an unattended run the agent commits only a story's work, with the command \`doggo-stack next\` gives once the story is Done. ${why2}`
    }
  ];
  if (sub !== "commit") return deny(`\`git ${sub}\` makes commits of its own, so it is not run.`);
  if (long.has("--amend")) return deny("`--amend` rewrites a commit that is there already, so it is not run.");
  if (short.has("n") || long.has("--no-verify"))
    return deny("`--no-verify` skips the project's own commit checks, so it is not run.");
  const { standing: standing2 } = context.policy;
  if (!standing2.commit)
    return deny(
      "The commit authorisation, policy.standing.commit, is off, so a person commits: leave the work in the tree, and report that a commit is needed."
    );
  const why = commitBranchProblem(standing2, (context.branches ?? gitBranches(context.root))("origin"));
  if (why) return deny(`${sentence(why)}. Leave the work in the tree, and report that a commit is needed.`);
  const secret = secretsAmong(uncommitted(context.root) ?? [], context.secrets ?? DEFAULT_SECRET_PATHS);
  if (secret.length > 0)
    return deny(
      `The work holds ${secret.slice(0, 10).join(", ")}, which ${secret.length === 1 ? "matches" : "match"} paths.secrets, so it is not committed. \`doggo-stack next\` says stop: disarm the loop, which blocks the story for a person, and report it.`
    );
  const next2 = context.run?.next() ?? null;
  if (next2 !== "commit")
    return deny(
      next2 === null ? "What `doggo-stack next` says cannot be worked out now, so the commit waits." : `\`doggo-stack next\` says ${next2} now, not commit: do that.`
    );
  return [];
}
var sentence = (text2) => `${text2.charAt(0).toUpperCase()}${text2.slice(1)}`;
function commitBranchProblem(standing2, branches) {
  const { current, defaults } = branches;
  if (current === null) return "HEAD is on no branch, so a commit would be on none";
  if (defaults.includes(current) && !standing2.commitOnDefaultBranch)
    return `the branch ${current} is a default branch, and policy.standing.commitOnDefaultBranch is off`;
  return null;
}
function pushesDefault(remote, refspecs, long, context) {
  const { current, defaults } = (context.branches ?? gitBranches(context.root))(remote);
  const branch = (name) => name.replace(/^refs\/heads\//, "");
  if (long.has("--all") || long.has("--branches") || long.has("--mirror")) return true;
  const targets = refspecs.length === 0 ? [current] : refspecs.map((spec) => {
    const bare = spec.replace(/^\+/, "");
    const destination = bare.includes(":") ? bare.slice(bare.indexOf(":") + 1) : bare;
    return destination === "HEAD" ? current : branch(destination);
  });
  return targets.some((target) => target !== null && defaults.includes(target));
}
var gitBranches = (root) => (remote) => {
  const ask = (...args) => {
    const result = spawnSync2("git", args, { cwd: root, encoding: "utf8", timeout: 2e3 });
    return result.status === 0 ? result.stdout.trim() : "";
  };
  const current = ask("symbolic-ref", "--short", "-q", "HEAD") || null;
  const head = ask("symbolic-ref", "--short", "-q", `refs/remotes/${remote}/HEAD`).replace(`${remote}/`, "");
  return { current, defaults: [.../* @__PURE__ */ new Set(["main", "master", ...head ? [head] : []])] };
};
function toolHits(name, sub, plain, short, long) {
  const rule = (id, subject) => [{ kind: "rule", id, ...subject ? { subject } : {} }];
  const global = short.has("g") || long.has("--global");
  const named2 = plain.length > 1;
  switch (name) {
    case "npm":
      if (sub === "publish") return rule("publish");
      if (global) return [];
      if (["install", "i", "in", "ins", "inst", "isnt", "add"].includes(sub) && named2) return rule("dependencies");
      if (["uninstall", "un", "remove", "rm", "r", "update", "up", "upgrade"].includes(sub))
        return rule("dependencies");
      return [];
    case "pnpm":
    case "yarn":
    case "bun":
      if (sub === "publish" || name === "yarn" && sub === "npm" && plain[1] === "publish") return rule("publish");
      if (global || sub === "global") return [];
      if (["install", "i"].includes(sub) && named2) return rule("dependencies");
      if (["add", "a", "remove", "rm", "uninstall", "un", "up", "update", "upgrade"].includes(sub))
        return rule("dependencies");
      return [];
    case "pip":
    case "pip3":
      if (sub === "uninstall") return rule("dependencies");
      if (sub === "install" && plain.length > 1 && !short.has("r") && !long.has("--requirement") && !short.has("e"))
        return rule("dependencies");
      return [];
    case "uv":
      if (sub === "publish") return rule("publish");
      if (["add", "remove"].includes(sub) || sub === "pip" && plain[1] === "install" && plain.length > 2)
        return rule("dependencies");
      return [];
    case "poetry":
      if (sub === "publish") return rule("publish");
      return ["add", "remove", "update"].includes(sub) ? rule("dependencies") : [];
    case "cargo":
      if (sub === "publish") return rule("publish");
      return ["add", "remove", "update"].includes(sub) ? rule("dependencies") : [];
    case "go":
      return sub === "get" ? rule("dependencies") : [];
    case "bundle":
      return ["add", "remove", "update"].includes(sub) ? rule("dependencies") : [];
    case "composer":
      return ["require", "remove", "update"].includes(sub) ? rule("dependencies") : [];
    case "twine":
      return sub === "upload" ? rule("publish") : [];
    case "gem":
      return sub === "push" ? rule("publish") : [];
    case "lerna":
    case "changeset":
    case "vsce":
      return sub === "publish" ? rule("publish") : [];
    case "docker":
      if (sub === "push") return rule("publish", "Pushing an image");
      return sub === "stack" && plain[1] === "deploy" ? rule("deploy") : [];
    case "firebase":
    case "netlify":
    case "fly":
    case "flyctl":
    case "serverless":
    case "sls":
    case "eb":
    case "sam":
      if (name === "sam" && sub === "delete") return rule("infrastructure");
      return sub === "deploy" ? rule("deploy") : [];
    case "vercel":
      return sub === "" || ["deploy", "promote", "redeploy", "rollback"].includes(sub) || long.has("--prod") ? rule("deploy") : [];
    case "wrangler":
      return ["deploy", "publish"].includes(sub) || sub === "versions" && plain[1] === "deploy" ? rule("deploy") : [];
    case "railway":
      return sub === "up" ? rule("deploy") : [];
    case "kubectl":
      return ["apply", "create", "delete", "replace", "patch", "rollout", "scale", "set"].includes(sub) ? rule("deploy") : [];
    case "helm":
      return ["install", "upgrade", "uninstall", "delete", "rollback"].includes(sub) ? rule("deploy") : [];
    case "gcloud":
    case "aws":
      if (name === "aws" && sub === "cloudformation") return rule("infrastructure");
      return plain.includes("deploy") ? rule("deploy") : [];
    case "terraform":
    case "tofu":
    case "terragrunt":
      return plain.some((word) => word === "apply" || word === "destroy") ? rule("infrastructure") : [];
    case "pulumi":
      return ["up", "update", "destroy"].includes(sub) ? rule("infrastructure") : [];
    case "cdk":
      return ["deploy", "destroy"].includes(sub) ? rule("infrastructure") : [];
    case "prisma":
      if (sub === "migrate" && plain[1] === "reset") return rule("database-reset");
      return sub === "db" && plain[1] === "push" && (long.has("--force-reset") || long.has("--accept-data-loss")) ? rule("database-reset") : [];
    case "dropdb":
      return rule("database-reset");
    case "supabase":
      if (sub === "db" && plain[1] === "reset") return rule("database-reset");
      return sub === "functions" && plain[1] === "deploy" ? rule("deploy") : [];
    case "rails":
    case "rake":
      return /^db:(drop|reset|purge|schema:load)/.test(sub) ? rule("database-reset") : [];
    case "redis-cli":
      return plain.some((word) => /^flush(all|db)$/i.test(word)) ? rule("database-reset") : [];
    default:
      if (/^python(\d(\.\d+)?)?$/.test(name) && /(^|\/)manage\.py$/.test(sub) && ["flush", "reset_db"].includes(plain[1] ?? ""))
        return rule("database-reset");
      return programName(name) === "drizzle-kit" && sub === "drop" ? rule("database-reset") : [];
  }
}
var SQL_PROGRAMS = /* @__PURE__ */ new Set([
  "psql",
  "mysql",
  "mariadb",
  "sqlite3",
  "sqlcmd",
  "duckdb",
  "cockroach",
  "clickhouse-client",
  "mongo",
  "mongosh",
  "echo",
  "printf"
]);
function sqlHits(name, args) {
  if (!SQL_PROGRAMS.has(name)) return [];
  const sql = /\b(drop\s+(database|schema|table)|truncate\s+(table\s+)?["`\w]|dropDatabase\s*\()/i;
  return args.some((arg) => sql.test(arg)) ? [{ kind: "rule", id: "database-reset" }] : [];
}

// src/core/ledger.ts
import { lstatSync as lstatSync6, readdirSync as readdirSync5, readFileSync as readFileSync6 } from "node:fs";
import { join as join9 } from "node:path";

// src/core/evidence.ts
import { lstatSync as lstatSync5, readdirSync as readdirSync4 } from "node:fs";
import { join as join8 } from "node:path";

// src/core/handoff.ts
var HANDOFF_PATH = ".doggo-stack/local/HANDOFF.md";
var HANDOFF_LIMIT = 1200;
function handoffText(parts, at) {
  return [
    `Handoff note from the last session, written ${at}.`,
    `In progress: ${parts.step}`,
    ...parts.learned === null ? [] : [`Learned: ${parts.learned}`],
    `First: ${parts.first}`,
    ""
  ].join("\n");
}

// src/core/evidence.ts
var LOCAL_DIR2 = ".doggo-stack/local";
var EVIDENCE_DIR = `${LOCAL_DIR2}/evidence`;
var CHECKPOINTS_DIR = `${LOCAL_DIR2}/checkpoints`;
var RECORD_SCHEMA = 1;
var PROJECT_SCOPE = "project";
var HASH3 = /^sha256:[0-9a-f]{64}$/;
var STORY_ID2 = /^S-\d{3,}$/;
var KIND = /^[a-z]+(?:-[a-z]+)*$/;
var BINDINGS = ["fingerprint", "gates", "spec"];
function bindingsNow(root, fingerprint, story2) {
  return { fingerprint, gates: gatesHash(readConfig(root).gates), spec: story2 ? specHash(story2) : null };
}
var isObject6 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var Damaged = class extends Error {
};
function readRecord(root, path, check) {
  let text2;
  try {
    const file = readProjectFile(root, path);
    if (!file) return { state: "missing" };
    text2 = file.content.toString("utf8");
  } catch (error) {
    if (error instanceof UnsafePathError) return { state: "unreadable", why: error.why };
    throw error;
  }
  let data;
  try {
    data = JSON.parse(text2);
  } catch {
    return { state: "unreadable", why: "it is not valid JSON" };
  }
  if (!isObject6(data)) return { state: "unreadable", why: "it does not hold a record" };
  if (data.schema !== RECORD_SCHEMA) return { state: "unreadable", why: "it has no schema this DOGGO Stack reads" };
  try {
    return { state: "ok", data: check(data) };
  } catch (error) {
    if (error instanceof Damaged) return { state: "unreadable", why: error.message };
    throw error;
  }
}
function onlyKeys(data, keys) {
  const extra = Object.keys(data).find((key) => !keys.includes(key));
  if (extra !== void 0) throw new Damaged(`it holds ${JSON.stringify(extra)}, which DOGGO Stack does not write`);
  const absent = keys.find((key) => !Object.hasOwn(data, key));
  if (absent !== void 0) throw new Damaged(`it has no ${JSON.stringify(absent)}`);
}
var recordText = (data) => `${JSON.stringify({ schema: RECORD_SCHEMA, ...data }, null, 2)}
`;
var isTimestamp = (value) => typeof value === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) && !Number.isNaN(Date.parse(value));
var OUTCOMES = ["pass", "fail", "not-run"];
var isOutcome = (value) => OUTCOMES.includes(value);
var evidencePath = (story2, kind) => `${EVIDENCE_DIR}/${story2 ?? PROJECT_SCOPE}/${kind}.json`;
var LOG_NAME = /^([a-z]+(?:-[a-z]+)*)\.([a-z0-9_]+(?:-[a-z0-9_]+)*)\.log$/;
var logPath = (story2, kind, check) => `${EVIDENCE_DIR}/${story2 ?? PROJECT_SCOPE}/${kind}.${check}.log`;
function logsOf(root, story2, kind) {
  const folder = `${EVIDENCE_DIR}/${story2 ?? PROJECT_SCOPE}`;
  return (folderNames(root, folder) ?? []).filter((entry) => entry.file && LOG_NAME.exec(entry.name)?.[1] === kind).map((entry) => `${folder}/${entry.name}`).sort();
}
function bindingsProblem(bindings, story2) {
  if (!isObject6(bindings)) return "it has no bindings";
  const keys = Object.keys(bindings).sort().join(",");
  if (keys !== "fingerprint,gates,spec") return "its bindings are not the fingerprint, the gates and the spec";
  if (typeof bindings.fingerprint !== "string" || !HASH3.test(bindings.fingerprint))
    return "its fingerprint is not a hash";
  if (typeof bindings.gates !== "string" || !HASH3.test(bindings.gates)) return "its gate settings hash is not a hash";
  if (story2 === null) return bindings.spec === null ? null : "it is about the project, and yet binds a spec";
  return typeof bindings.spec === "string" && HASH3.test(bindings.spec) ? null : "its spec hash is not a hash";
}
function evidenceChange(evidence) {
  const { kind, story: story2, bindings, outcome, at, detail } = evidence;
  const refuse = (why) => {
    throw new Error(`DOGGO Stack cannot record this evidence: ${why}.`);
  };
  if (!KIND.test(kind)) refuse(`its kind ${JSON.stringify(kind)} is not a lowercase word`);
  if (story2 !== null && !STORY_ID2.test(story2)) refuse(`${JSON.stringify(story2)} is not a story id`);
  const problem = bindingsProblem(bindings, story2);
  if (problem) refuse(problem);
  if (!isOutcome(outcome)) refuse("its outcome is not pass, fail or not-run");
  if (!isTimestamp(at)) refuse("its time is not an ISO timestamp");
  if (!isObject6(detail)) refuse("its detail is not an object");
  const { fingerprint, gates, spec } = bindings;
  return {
    path: evidencePath(story2, kind),
    content: recordText({ kind, story: story2, bindings: { fingerprint, gates, spec }, outcome, at, detail })
  };
}
function readEvidence(root, story2, kind, now) {
  if (!KIND.test(kind) || story2 !== null && !STORY_ID2.test(story2))
    throw new Error(`There is no evidence of kind ${JSON.stringify(kind)} for ${JSON.stringify(story2)}.`);
  const read2 = readRecord(root, evidencePath(story2, kind), (data) => {
    onlyKeys(data, ["schema", "kind", "story", "bindings", "outcome", "at", "detail"]);
    if (data.kind !== kind) throw new Damaged(`it is filed as ${kind}, and says it is ${JSON.stringify(data.kind)}`);
    if (data.story !== story2) throw new Damaged(`it is filed under ${story2 ?? PROJECT_SCOPE}, and says otherwise`);
    const problem = bindingsProblem(data.bindings, story2);
    if (problem) throw new Damaged(problem);
    if (!isOutcome(data.outcome)) throw new Damaged("its outcome is not pass, fail or not-run");
    if (!isTimestamp(data.at)) throw new Damaged("its time is not an ISO timestamp");
    if (!isObject6(data.detail)) throw new Damaged("its detail is not an object");
    return {
      kind,
      story: story2,
      bindings: data.bindings,
      outcome: data.outcome,
      at: data.at,
      detail: data.detail
    };
  });
  if (read2.state !== "ok") return read2;
  const changed = BINDINGS.filter((name) => read2.data.bindings[name] !== now[name]);
  return changed.length === 0 ? { state: "current", evidence: read2.data } : { state: "stale", evidence: read2.data, changed };
}
var PHASES = ["start"];
var BLOCKER_TEXT_MAX = 500;
function blockerTextProblem(text2) {
  if (text2.trim() === "") return "is empty";
  if (/[\r\n]/.test(text2)) return "must be one line";
  if (text2.length > BLOCKER_TEXT_MAX) return `is longer than ${BLOCKER_TEXT_MAX} characters`;
  return null;
}
var checkpointPath = (story2) => `${CHECKPOINTS_DIR}/${story2}.json`;
function blockerProblem(blocked) {
  if (!isObject6(blocked)) return "its blocker is not a record";
  const keys = Object.keys(blocked).sort().join(",");
  if (keys !== "at,do,reason") return "its blocker is not a reason, what to do and a time";
  for (const key of ["reason", "do"]) {
    const text2 = blocked[key];
    if (typeof text2 !== "string") return `its blocker's ${key === "do" ? "what to do" : key} is not text`;
    const problem = blockerTextProblem(text2);
    if (problem) return `its blocker's ${key === "do" ? "what to do" : key} ${problem}`;
  }
  return isTimestamp(blocked.at) ? null : "its blocker has no ISO timestamp";
}
function checkpointChange(checkpoint) {
  const { story: story2, phase, start, blocked } = checkpoint;
  if (!STORY_ID2.test(story2)) throw new Error(`DOGGO Stack cannot record a checkpoint for ${JSON.stringify(story2)}.`);
  if (start && (!HASH3.test(start.fingerprint) || !isTimestamp(start.at) || ![...start.files.values()].every((hash) => HASH3.test(hash))))
    throw new Error(`DOGGO Stack cannot record the start of ${story2}: it needs hashes and an ISO timestamp.`);
  if (phase === null !== (start === null) || phase !== null && !PHASES.includes(phase))
    throw new Error(
      `DOGGO Stack cannot record the phase of ${story2}: a story has a phase once it starts, and only then.`
    );
  const problem = blocked && blockerProblem(blocked);
  if (problem) throw new Error(`DOGGO Stack cannot record the blocker of ${story2}: ${problem.replace(/^its /, "")}.`);
  const saved = start ? { fingerprint: start.fingerprint, files: Object.fromEntries(start.files), at: start.at } : null;
  const blocker = blocked ? { reason: blocked.reason, do: blocked.do, at: blocked.at } : null;
  return { path: checkpointPath(story2), content: recordText({ story: story2, phase, start: saved, blocked: blocker }) };
}
function readCheckpoint(root, story2) {
  if (!STORY_ID2.test(story2)) throw new Error(`There is no checkpoint for ${JSON.stringify(story2)}.`);
  const read2 = readRecord(root, checkpointPath(story2), (data) => {
    onlyKeys(data, ["schema", "story", "phase", "start", "blocked"]);
    if (data.story !== story2) throw new Damaged(`it is filed under ${story2}, and says otherwise`);
    const blockedProblem = data.blocked === null ? null : blockerProblem(data.blocked);
    if (blockedProblem) throw new Damaged(blockedProblem);
    const blocked = data.blocked;
    const phase = data.phase;
    if (phase !== null && !PHASES.includes(phase))
      throw new Damaged("its phase is not one DOGGO Stack records");
    if (phase === null !== (data.start === null))
      throw new Damaged("it has a phase without a start, or a start without one");
    if (data.start === null) return { story: story2, phase: null, start: null, blocked };
    const start = data.start;
    if (!isObject6(start)) throw new Damaged("its start is not a record");
    onlyKeys(start, ["fingerprint", "files", "at"]);
    if (typeof start.fingerprint !== "string" || !HASH3.test(start.fingerprint))
      throw new Damaged("its start has no fingerprint");
    if (!isTimestamp(start.at)) throw new Damaged("its start has no ISO timestamp");
    if (!isObject6(start.files)) throw new Damaged("its start has no list of files");
    const files = /* @__PURE__ */ new Map();
    for (const [path, hash] of Object.entries(start.files)) {
      if (typeof hash !== "string" || !HASH3.test(hash)) throw new Damaged(`its start has no hash for ${path}`);
      files.set(path, hash);
    }
    return {
      story: story2,
      phase,
      start: { fingerprint: start.fingerprint, files, at: start.at },
      blocked
    };
  });
  return read2.state === "ok" ? { state: "ok", checkpoint: read2.data } : read2;
}
var emptyCheckpoint = (story2) => ({ story: story2, phase: null, start: null, blocked: null });
function folderNames(root, path) {
  if (lstatSync5(join8(root, path), { throwIfNoEntry: false })?.isDirectory() !== true) return null;
  return readdirSync4(join8(root, path), { withFileTypes: true }).map((entry) => ({
    name: entry.name,
    folder: entry.isDirectory(),
    file: entry.isFile()
  }));
}
function localRecords(root) {
  const files = [];
  const folders = [];
  if (lstatSync5(join8(root, FINGERPRINT_CACHE_PATH), { throwIfNoEntry: false })?.isFile())
    files.push(FINGERPRINT_CACHE_PATH);
  if (lstatSync5(join8(root, HANDOFF_PATH), { throwIfNoEntry: false })?.isFile()) files.push(HANDOFF_PATH);
  const checkpoints = folderNames(root, CHECKPOINTS_DIR);
  if (checkpoints) {
    for (const entry of checkpoints)
      if (entry.file && STORY_ID2.test(entry.name.replace(/\.json$/, "")) && entry.name.endsWith(".json"))
        files.push(`${CHECKPOINTS_DIR}/${entry.name}`);
    folders.push(CHECKPOINTS_DIR);
  }
  const scopes = folderNames(root, EVIDENCE_DIR);
  if (scopes) {
    for (const scope of scopes) {
      if (!scope.folder || !(scope.name === PROJECT_SCOPE || STORY_ID2.test(scope.name))) continue;
      const folder = `${EVIDENCE_DIR}/${scope.name}`;
      for (const entry of folderNames(root, folder) ?? [])
        if (entry.file && (entry.name.endsWith(".json") && KIND.test(entry.name.slice(0, -5)) || LOG_NAME.test(entry.name)))
          files.push(`${folder}/${entry.name}`);
      folders.push(folder);
    }
    folders.push(EVIDENCE_DIR);
  }
  return { files: files.sort(), folders };
}

// src/core/ledger.ts
var LedgerError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "LedgerError";
  }
};
function findStory(root, id) {
  const folder = storiesFolder(root);
  let names;
  try {
    names = readdirSync5(join9(root, folder)).filter((name) => name.startsWith(`${id}-`) && name.endsWith(".md"));
  } catch (error) {
    const code = error.code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
    names = [];
  }
  if (names.length === 0) throw new LedgerError(`there is no story ${id} in ${folder}.`);
  if (names.length > 1) throw new LedgerError(`${id} has more than one file in ${folder}: ${names.sort().join(", ")}.`);
  const path = `${folder}/${names[0]}`;
  const file = readProjectFile(root, path);
  if (!file) throw new LedgerError(`there is no story ${id} in ${folder}.`);
  const text2 = file.content.toString("utf8");
  const story2 = parseStory(text2, path);
  if (story2.id !== id) throw new StoryError(path, null, `its file name says ${id}, and its id says ${story2.id}.`);
  return { path, text: text2, story: story2 };
}
function checkpointOf(root, id) {
  const read2 = readCheckpoint(root, id);
  if (read2.state === "unreadable")
    throw new LedgerError(
      `the checkpoint of ${id} cannot be read (${read2.why}). Delete ${checkpointPath(id)}, which drops its start and any blocker, and start ${id} again.`
    );
  return read2.state === "ok" ? read2.checkpoint : emptyCheckpoint(id);
}
function startedStory(root) {
  const folder = lstatSync6(join9(root, CHECKPOINTS_DIR), { throwIfNoEntry: false });
  if (!folder) return null;
  if (!folder.isDirectory())
    throw new LedgerError(`${CHECKPOINTS_DIR} is not a folder, so what is started cannot be read. Remove it.`);
  const names = readdirSync5(join9(root, CHECKPOINTS_DIR)).filter((name) => /^S-\d{3,}\.json$/.test(name));
  const started = [];
  for (const name of names.sort()) {
    const id = name.slice(0, -".json".length);
    if (checkpointOf(root, id).start === null) continue;
    const file = findStory(root, id);
    if (file.story.status !== "Done") started.push(file);
  }
  if (started.length > 1)
    throw new LedgerError(
      `more than one story is started: ${started.map((file) => file.story.id).join(", ")}. One story is worked on at a time.`
    );
  return started[0] ?? null;
}
var storiesFolder = (root) => `${readConfig(root).paths.workspace}/stories`;
var STORY_FILE = /^(S-\d{3,})-.*\.md$/;
function readLedger(root) {
  const folder = storiesFolder(root);
  let names;
  try {
    names = readdirSync5(join9(root, folder)).filter((name) => STORY_FILE.test(name));
  } catch (error) {
    const code = error.code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
    names = [];
  }
  const stories = [];
  let broken = null;
  const seen = /* @__PURE__ */ new Set();
  for (const name of names.sort()) {
    const path = `${folder}/${name}`;
    const id = STORY_FILE.exec(name)[1];
    if (seen.has(id)) continue;
    seen.add(id);
    try {
      stories.push(findStory(root, id));
    } catch (error) {
      if (!(error instanceof StoryError || error instanceof LedgerError)) throw error;
      broken ??= { path, why: error.message };
    }
  }
  return { stories, broken };
}
var DELIMITER2 = /^---[ \t]*$/;
function frontMatterNumber(text2) {
  const lines = text2.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (!DELIMITER2.test(lines[0] ?? "")) return null;
  for (const line2 of lines.slice(1)) {
    if (DELIMITER2.test(line2)) break;
    const match = /^id[ \t]*:[ \t]*["']?S-(\d+)/.exec(line2);
    if (match) return Number(match[1]);
  }
  return null;
}
function takenNumbers(root, folder) {
  let entries;
  try {
    entries = readdirSync5(join9(root, folder), { withFileTypes: true });
  } catch (error) {
    const code = error.code;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
  const numbers = [];
  for (const entry of entries) {
    const named2 = /^S-(\d+)/.exec(entry.name);
    if (named2) numbers.push(Number(named2[1]));
    if (entry.isFile() && entry.name.endsWith(".md")) {
      const inside = frontMatterNumber(readFileSync6(join9(root, folder, entry.name), "utf8"));
      if (inside !== null) numbers.push(inside);
    }
  }
  return numbers;
}

// src/core/gates.ts
import { spawn, spawnSync as spawnSync3 } from "node:child_process";
var HEAD_BYTES = 1024 * 1024;
var TAIL_BYTES = 3 * 1024 * 1024;
var GRACE_MS = 5e3;
var POSIX = process.platform !== "win32";
var passed = (run) => run.exit === 0 && !run.timedOut && !run.interrupted && run.error === null && run.signal === null;
var Kept = class {
  head = [];
  headLength = 0;
  tail = [];
  tailLength = 0;
  cut = 0;
  add(chunk) {
    let rest = chunk;
    if (this.headLength < HEAD_BYTES) {
      const take = Math.min(HEAD_BYTES - this.headLength, rest.length);
      this.head.push(rest.subarray(0, take));
      this.headLength += take;
      rest = rest.subarray(take);
    }
    if (rest.length === 0) return;
    this.tail.push(rest);
    this.tailLength += rest.length;
    while (this.tailLength > TAIL_BYTES) {
      const first = this.tail[0];
      const over = this.tailLength - TAIL_BYTES;
      if (first.length <= over) this.tail.shift();
      else this.tail[0] = first.subarray(over);
      const dropped = Math.min(first.length, over);
      this.tailLength -= dropped;
      this.cut += dropped;
    }
  }
  bytes() {
    const note = this.cut > 0 ? [Buffer.from(`
[DOGGO Stack left out ${this.cut} bytes of output here]
`)] : [];
    return Buffer.concat([...this.head, ...note, ...this.tail]);
  }
};
function stopAll(pid, signal) {
  if (!POSIX) {
    spawnSync3("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
  }
}
function runCheck(root, command, timeoutMs, graceMs = GRACE_MS) {
  return new Promise((resolve3) => {
    const started = performance.now();
    const kept = new Kept();
    const run = {
      exit: null,
      signal: null,
      timedOut: false,
      interrupted: false,
      error: null
    };
    let ms = null;
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const child = spawn(command, {
      cwd: root,
      env,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
      detached: POSIX,
      windowsHide: true
    });
    child.stdout?.on("data", (chunk) => kept.add(chunk));
    child.stderr?.on("data", (chunk) => kept.add(chunk));
    const timers = [];
    let stopping = false;
    const stop = () => {
      if (stopping || child.pid === void 0) return;
      stopping = true;
      const pid = child.pid;
      stopAll(pid, "SIGTERM");
      timers.push(setTimeout(() => stopAll(pid, "SIGKILL"), graceMs));
    };
    timers.push(
      setTimeout(() => {
        run.timedOut = true;
        stop();
      }, timeoutMs)
    );
    const interrupt = () => {
      run.interrupted = true;
      stop();
    };
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", interrupt);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      for (const timer of timers) clearTimeout(timer);
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
      child.stdout?.destroy();
      child.stderr?.destroy();
      resolve3({ ...run, ms: ms ?? performance.now() - started, output: kept.bytes() });
    };
    child.on("error", (error) => {
      run.error = error.message;
      finish();
    });
    child.on("exit", (code, signal) => {
      ms = performance.now() - started;
      run.exit = code;
      run.signal = signal;
      if (child.pid !== void 0) stopAll(child.pid, "SIGTERM");
      timers.push(setTimeout(finish, graceMs));
    });
    child.on("close", finish);
  });
}
function shellWord(path) {
  if (POSIX) return `'${path.replaceAll("'", "'\\''")}'`;
  if (/["%!^]/.test(path)) throw new Error(`DOGGO Stack cannot pass ${path} to the shell on Windows. Rename it.`);
  return `"${path}"`;
}
var filesCommand = (template, files) => template.replace(FILES_PLACEHOLDER, () => files.map(shellWord).join(" "));
var ESCAPES = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;
var MARKS = [10006, 10007, 215, 10060].map((code) => String.fromCharCode(code)).join("");
var FAILURE = new RegExp(
  `\\b(?:fail(?:s|ed|ing|ure|ures)?|errors?|not ok|assert(?:ion)?|expected|exceptions?|panic(?:ked)?|traceback)\\b|[${MARKS}]`,
  "i"
);
function outputLines(output) {
  return output.toString("utf8").replace(ESCAPES, "").split(/\r\n|\n|\r/).map((line2) => line2.trimEnd()).filter((line2) => line2.trim() !== "");
}
function failingLines(lines) {
  const matching = lines.filter((line2) => FAILURE.test(line2));
  return matching.length > 0 ? { matched: matching.length, shown: matching } : { matched: 0, shown: lines.slice(-5) };
}
var GATE_SUMMARY_TOKENS = 300;
var estimateTokens = (text2) => Math.ceil(text2.length / 3);
var LINE_WIDTH = 100;
var clip = (line2) => line2.length > LINE_WIDTH ? `${line2.slice(0, LINE_WIDTH - 3)}...` : line2;
var seconds = (ms) => `${(ms / 1e3).toFixed(1)}s`;
function howItEnded(check) {
  const run = check.run;
  if (!run) return "not run";
  if (run.error) return `could not be started: ${run.error}`;
  if (run.interrupted) return "interrupted";
  if (run.timedOut)
    return `stopped at its time limit of ${check.timeoutMinutes} minute${check.timeoutMinutes === 1 ? "" : "s"}`;
  if (run.signal) return `stopped by ${run.signal} after ${seconds(run.ms)}`;
  if (run.exit === 0) return seconds(run.ms);
  const why = run.exit === 127 ? ": the command was not found" : run.exit === 126 ? ": the command cannot be run" : "";
  return `exit ${run.exit} after ${seconds(run.ms)}${why}`;
}
var MARK = { pass: "pass", fail: "fail", baseline: "fail", "not-run": "--" };
function renderSummary(summary2, budget = GATE_SUMMARY_TOKENS) {
  const width = Math.max(...summary2.checks.map((check) => check.name.length), 0);
  const table = summary2.checks.map((check) => {
    const after2 = check.result === "baseline" ? ", as in the baseline" : "";
    return `  ${MARK[check.result].padEnd(4)}  ${check.name.padEnd(width)}  ${howItEnded(check)}${after2}`;
  });
  const failed = summary2.checks.find((check) => check.result === "fail" && check.run);
  const lines = [summary2.headline, ...table];
  if (summary2.checks.some((check) => check.result === "not-run") && failed)
    lines.push("The gate stops at the first failure, so the checks after it did not run.");
  lines.push(...summary2.notes);
  if (!failed?.run) return lines;
  const output = outputLines(failed.run.output);
  const { matched, shown } = failingLines(output);
  const count = output.length === 1 ? "1 line" : `${output.length} lines`;
  const heading = output.length === 0 ? `${failed.name} printed nothing.` : matched > 0 ? `${failed.name}: ${count} of output, ${matched === 1 ? "1 that looks like a failure" : `${matched} that look like failures`}. The first:` : `${failed.name}: ${count} of output, none that looks like a failure. The last:`;
  const footer = failed.log ? [`Full log: ${failed.log}`] : [];
  const fits = (candidate) => estimateTokens(candidate.join("\n")) <= budget;
  const detail = [];
  for (const line2 of shown) {
    const next2 = `    ${clip(line2.trim())}`;
    if (!fits([...lines, heading, ...detail, next2, ...footer])) break;
    detail.push(next2);
  }
  const left = shown.length - detail.length;
  const more = left > 0 ? [`    (${left} more in the log)`] : [];
  const withMore = fits([...lines, heading, ...detail, ...more, ...footer]) ? more : [];
  return [...lines, heading, ...detail, ...withMore, ...footer];
}

// src/core/loop.ts
var LOOP_PATH = `${LOCAL_DIR2}/loop.json`;
var PAUSE_COMMAND = "doggo-stack loop pause";
var FEATURE2 = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
var CHECK_NAME = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|story tests)$/;
var LIMITS = ["minutes", "stories", "gate-runs", "fix-attempts", "stall", "changed-files"];
var BLOCKING = ["gate-runs", "fix-attempts", "stall", "changed-files"];
var blocksStory = (end) => BLOCKING.includes(end);
var END_NAMES = [...LIMITS, "goal", "commit", "commit-check", "context"];
var NO_USE = { gateRuns: 0, fixAttempts: 0, changedFiles: 0 };
var fixesUsed = (failing) => Math.max(0, ...[...failing.values()].map((n) => n - 1));
var isCount = (value) => Number.isSafeInteger(value) && value >= 0;
function readGoal(value) {
  if (!isObject6(value)) throw new Damaged("its goal is not a record");
  if (value.kind === "story") {
    onlyKeys(value, ["kind", "story"]);
    if (typeof value.story !== "string" || !STORY_ID2.test(value.story)) throw new Damaged("its goal names no story id");
    return { kind: "story", story: value.story };
  }
  if (value.kind === "feature") {
    onlyKeys(value, ["kind", "feature"]);
    if (typeof value.feature !== "string" || !FEATURE2.test(value.feature))
      throw new Damaged("its goal names no feature");
    return { kind: "feature", feature: value.feature };
  }
  throw new Damaged("its goal is not a story or a feature");
}
function readFiles(value) {
  if (value === null) return null;
  if (!isObject6(value)) throw new Damaged("its base is not a list of files");
  const files = /* @__PURE__ */ new Map();
  for (const [path, hash] of Object.entries(value)) {
    if (typeof hash !== "string" || !HASH3.test(hash)) throw new Damaged(`its base has no hash for ${path}`);
    files.set(path, hash);
  }
  return files;
}
function readMost(value) {
  if (value === void 0) return { ...NO_USE };
  if (!isObject6(value)) throw new Damaged("what it used is not a record");
  onlyKeys(value, ["gateRuns", "fixAttempts", "changedFiles"]);
  const { gateRuns, fixAttempts, changedFiles } = value;
  if (!isCount(gateRuns) || !isCount(fixAttempts) || !isCount(changedFiles))
    throw new Damaged("what it used is not whole numbers");
  return { gateRuns, fixAttempts, changedFiles };
}
function readEnded(value) {
  if (value === null) return null;
  if (!isObject6(value)) throw new Damaged("its end is not a record");
  onlyKeys(value, ["why", "reason", "at"]);
  if (typeof value.why !== "string" || !END_NAMES.includes(value.why))
    throw new Damaged("its end names no limit DOGGO Stack counts");
  if (typeof value.reason !== "string" || blockerTextProblem(value.reason))
    throw new Damaged("its end gives no reason on one line");
  if (!isTimestamp(value.at)) throw new Damaged("its end has no ISO timestamp");
  return { why: value.why, reason: value.reason, at: value.at };
}
function readLoop2(root) {
  const read2 = readRecord(root, LOOP_PATH, (data) => {
    onlyKeys(data, [
      "schema",
      "mode",
      "goal",
      "armedAt",
      "story",
      "base",
      "gateRuns",
      "failing",
      "lastFailure",
      "done",
      "ended",
      // Optional: a record from before S-037 has no "most", and one from before S-041 no "commit".
      ...Object.hasOwn(data, "most") ? ["most"] : [],
      ...Object.hasOwn(data, "commit") ? ["commit"] : []
    ]);
    if (data.mode !== "hitl" && data.mode !== "unattended") throw new Damaged("its mode is not hitl or unattended");
    if (!isTimestamp(data.armedAt)) throw new Damaged("it has no ISO timestamp for when it was armed");
    if (data.story !== null && (typeof data.story !== "string" || !STORY_ID2.test(data.story)))
      throw new Damaged("its story is not a story id");
    if (!isCount(data.gateRuns)) throw new Damaged("its count of gate runs is not a whole number");
    if (!isObject6(data.failing)) throw new Damaged("its failing checks are not a record");
    const failing = /* @__PURE__ */ new Map();
    for (const [check, count] of Object.entries(data.failing)) {
      if (!CHECK_NAME.test(check) || check.length > 40) throw new Damaged("its failing checks name no check");
      if (!isCount(count) || count === 0) throw new Damaged(`its count for ${check} is not a whole number above 0`);
      failing.set(check, count);
    }
    if (data.lastFailure !== null && (typeof data.lastFailure !== "string" || !HASH3.test(data.lastFailure)))
      throw new Damaged("its last failure is not a hash");
    if (!Array.isArray(data.done) || !data.done.every((id) => typeof id === "string" && STORY_ID2.test(id)))
      throw new Damaged("its stories Done are not story ids");
    return {
      mode: data.mode,
      goal: readGoal(data.goal),
      armedAt: data.armedAt,
      story: data.story,
      base: readFiles(data.base),
      gateRuns: data.gateRuns,
      failing,
      lastFailure: data.lastFailure,
      done: data.done,
      ended: readEnded(data.ended),
      most: readMost(data.most),
      commit: readCommit(data.commit)
    };
  });
  if (read2.state === "missing") return { state: "none" };
  return read2.state === "ok" ? { state: "armed", loop: read2.data } : read2;
}
function readCommit(value) {
  if (value === void 0 || value === null) return null;
  if (!isObject6(value)) throw new Damaged("its awaited commit is not a record");
  onlyKeys(value, ["story", "head", "fingerprint"]);
  if (typeof value.story !== "string" || !STORY_ID2.test(value.story))
    throw new Damaged("its awaited commit names no story");
  if (typeof value.head !== "string" || !/^[0-9a-f]{40,64}$/.test(value.head))
    throw new Damaged("its awaited commit names no commit");
  if (typeof value.fingerprint !== "string" || !HASH3.test(value.fingerprint))
    throw new Damaged("its awaited commit has no fingerprint");
  return { story: value.story, head: value.head, fingerprint: value.fingerprint };
}
function loopChange(loop2) {
  const ended2 = loop2.ended && { why: loop2.ended.why, reason: loop2.ended.reason, at: loop2.ended.at };
  if (ended2 && blockerTextProblem(ended2.reason)) throw new Error("DOGGO Stack cannot record an end with that reason.");
  return {
    path: LOOP_PATH,
    content: recordText({
      mode: loop2.mode,
      goal: loop2.goal,
      armedAt: loop2.armedAt,
      story: loop2.story,
      base: loop2.base && Object.fromEntries(loop2.base),
      gateRuns: loop2.gateRuns,
      failing: Object.fromEntries(loop2.failing),
      lastFailure: loop2.lastFailure,
      done: loop2.done,
      ended: ended2,
      most: loop2.most,
      commit: loop2.commit
    })
  };
}
function armLoop(mode, goal, story2, base, armedAt) {
  return startIn(blankLoop(mode, goal, armedAt), story2, base);
}
var blankLoop = (mode, goal, armedAt) => ({
  mode,
  goal,
  armedAt,
  story: null,
  base: null,
  gateRuns: 0,
  failing: /* @__PURE__ */ new Map(),
  lastFailure: null,
  done: [],
  ended: null,
  most: { ...NO_USE },
  commit: null
});
var startIn = (loop2, story2, base) => ({
  ...loop2,
  commit: null,
  story: story2,
  base,
  gateRuns: 0,
  failing: /* @__PURE__ */ new Map(),
  lastFailure: null
});
var inLoopGoal = (goal, story2) => goal.kind === "story" ? story2.id === goal.story : story2.feature === goal.feature;
var goalText = (goal) => goal.kind === "story" ? `the story ${goal.story}` : `every story of the feature ${goal.feature}`;
var describeLoop = (loop2) => `armed at ${loop2.armedAt} in ${loop2.mode} mode, with the goal ${goalText(loop2.goal)}` + (loop2.story ? `, on ${loop2.story}` : "");
function failureSignature(name, run) {
  const lines = run ? failingLines(outputLines(run.output)).shown : [];
  const ended2 = run ? [run.exit, run.signal, run.timedOut, run.error] : ["not run"];
  return hashContent(JSON.stringify([name, ended2, lines]).replace(/\d+/g, "0"));
}
function countGateRun(loop2, seen) {
  const failing = new Map(loop2.failing);
  for (const check of seen?.checks ?? []) {
    if (check.result === "pass") failing.delete(check.name);
    else if (check.result === "fail") failing.set(check.name, (failing.get(check.name) ?? 0) + 1);
  }
  const failure = seen ? seen.failure : loop2.lastFailure;
  const repeated = seen !== null && failure !== null && failure === loop2.lastFailure;
  const gateRuns = loop2.gateRuns + 1;
  const most = {
    ...loop2.most,
    gateRuns: Math.max(loop2.most.gateRuns, gateRuns),
    fixAttempts: Math.max(loop2.most.fixAttempts, fixesUsed(failing))
  };
  return { loop: { ...loop2, gateRuns, failing, lastFailure: failure, most }, repeated };
}
function changedCount(base, files) {
  let count = 0;
  for (const [path, hash] of files) if (base.get(path) !== hash) count += 1;
  for (const path of base.keys()) if (!files.has(path)) count += 1;
  return count;
}
var plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
function limitReached(loop2, settings, nowMs, files, gateRun2 = false) {
  const minutes2 = Math.floor((nowMs - Date.parse(loop2.armedAt)) / 6e4);
  if (minutes2 >= settings.maxMinutes)
    return {
      limit: "minutes",
      reason: `The run has gone on for ${plural(minutes2, "minute", "minutes")} since it was armed, and loop.maxMinutes is ${settings.maxMinutes}.`
    };
  if (loop2.done.length >= settings.maxStoriesPerRun) {
    const shown = loop2.done.slice(0, 5).join(", ") + (loop2.done.length > 5 ? " and more" : "");
    return {
      limit: "stories",
      reason: `${plural(loop2.done.length, "story is", "stories are")} Done in this run (${shown}), and loop.maxStoriesPerRun is ${settings.maxStoriesPerRun}.`
    };
  }
  const story2 = loop2.story ?? "the story";
  for (const [check, count] of loop2.failing)
    if (count > settings.maxFixAttempts)
      return {
        limit: "fix-attempts",
        reason: `${check} has failed ${plural(count, "gate run", "gate runs")} in a row on ${story2}, after ${plural(count - 1, "fix attempt", "fix attempts")}, and loop.maxFixAttempts is ${settings.maxFixAttempts}.`
      };
  if (loop2.gateRuns >= settings.maxGateRuns && (gateRun2 || loop2.lastFailure !== null))
    return {
      limit: "gate-runs",
      reason: `The gate has run ${plural(loop2.gateRuns, "time", "times")} on ${story2} in this run, and loop.maxGateRuns is ${settings.maxGateRuns}.`
    };
  if (loop2.base && files) {
    const changed = changedCount(loop2.base, files);
    if (changed > settings.maxChangedFiles)
      return {
        limit: "changed-files",
        reason: `${plural(changed, "file has", "files have")} changed since ${story2}'s part of the run began, and loop.maxChangedFiles is ${settings.maxChangedFiles}.`
      };
  }
  return null;
}
var stallReason = (loop2, check) => `${check} failed twice in a row on ${loop2.story ?? "the story"} with the same failure, so the fix in between made no progress.`;
var BLOCKER_DO = {
  "gate-runs": "Look at why the gate keeps running, then fix the cause, or split the story.",
  "fix-attempts": "Look at the failure and the fixes tried, then fix the cause, or give the agent what it lacks.",
  stall: "Look at the failure and the fix tried, then fix the cause, or give the agent what it lacks.",
  "changed-files": "Look at the changes: keep what the story needs and undo the rest, or raise loop.maxChangedFiles if the story is that large."
};
function limitBlocker(limit, reason, at) {
  return { reason: `A limit of the loop was reached. ${reason}`, do: BLOCKER_DO[limit], at };
}
var endLoop = (loop2, why, reason, at) => ({
  ...loop2,
  ended: { why, reason, at }
});

// src/core/closing.ts
var WHY_SAYS = {
  test: "a test that was there when the story started",
  own: "a file of DOGGO Stack's, or the agent's settings",
  sensitive: "a sensitive path in the config"
};
function protectedChanges(start, now, paths) {
  const result = [];
  for (const path of [.../* @__PURE__ */ new Set([...start.keys(), ...now.keys()])].sort()) {
    const before = start.get(path);
    const after2 = now.get(path);
    if (before === after2) continue;
    const change = before === void 0 ? "added" : after2 === void 0 ? "deleted" : "changed";
    let why = null;
    if (change !== "added" && matchesAny(path, paths.tests)) why = "test";
    else if (paths.ownFiles.has(path) || matchesAny(path, paths.own)) why = "own";
    else if (matchesAny(path, paths.sensitive)) why = "sensitive";
    if (why) result.push({ path, change, why });
  }
  return result;
}
var changeKey = (change) => `${change.change} ${change.path}`;
function sameChanges(a, b) {
  const first = a.map(changeKey).sort();
  const second = b.map(changeKey).sort();
  return first.length === second.length && first.every((key, index) => key === second[index]);
}
var SEVERITIES = ["critical", "high", "medium", "low"];
var BLOCKING2 = ["critical", "high"];
var isObject7 = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
function gateChecks(detail) {
  const checks = detail.checks;
  if (!Array.isArray(checks)) return null;
  const lines = [];
  for (const check of checks) {
    if (!isObject7(check) || typeof check.name !== "string" || typeof check.result !== "string") return null;
    const exit = typeof check.exit === "number" ? check.exit : null;
    const ms = typeof check.ms === "number" ? check.ms : null;
    lines.push({ name: check.name, result: check.result, exit, ms });
  }
  return lines;
}
var verifyMap = (detail) => {
  const map = detail.map;
  return isObject7(map) && Object.values(map).every((file) => typeof file === "string") ? map : null;
};
function signedCriteria(detail) {
  const criteria = detail.criteria;
  if (!isObject7(criteria)) return null;
  for (const signed of Object.values(criteria))
    if (!isObject7(signed) || typeof signed.note !== "string" || !isStrings(signed.evidence)) return null;
  return criteria;
}
function confirmedChanges(detail) {
  const list = detail.protected;
  if (!Array.isArray(list)) return null;
  const ok = list.every(
    (item) => isObject7(item) && typeof item.path === "string" && ["added", "changed", "deleted"].includes(item.change) && ["test", "own", "sensitive"].includes(item.why)
  );
  return ok ? list : null;
}
function reviewFindings(detail) {
  const findings = detail.findings;
  if (!Array.isArray(findings)) return null;
  const ok = findings.every(
    (item) => isObject7(item) && SEVERITIES.includes(item.severity) && typeof item.text === "string"
  );
  return ok ? findings : null;
}
var STEPS = [
  "red",
  "gate-unapproved",
  "gate-not-run",
  "gate-missing",
  "gate-stale",
  "gate-failed",
  "verify",
  "review",
  "review-findings",
  "signoff"
];
var RED_TYPES = ["feature", "fix"];
var holds = (read2, ignored) => read2.state === "current" || read2.state === "stale" && read2.changed.every((name) => ignored.includes(name));
function staleSays(read2, ignored, what) {
  const changed = read2.changed.filter((name) => !ignored.includes(name));
  const says = {
    fingerprint: "the code changed",
    gates: "the gate settings changed",
    spec: "the criteria changed"
  };
  return `${changed.map((name) => says[name]).join(", and ")} after ${what}`;
}
function judgeDone(input) {
  const { story: story2, files } = input;
  const id = story2.id;
  const problems = [];
  const add = (step, text2) => problems.push({ step, text: text2 });
  const unreadable = (step, what, read2) => add(step, `The record of ${what} cannot be read (${read2.why}). Record it again.`);
  let checks = [];
  let storyTests = [];
  const gate2 = input.gate;
  const runGate = 'Run "doggo-stack gate".';
  if (gate2.state === "missing") add("gate-missing", `The gate was not run for ${id}. ${runGate}`);
  else if (gate2.state === "unreadable") unreadable("gate-stale", "the gate", gate2);
  else if (gate2.state === "stale")
    add("gate-stale", `The gate's result is out of date: ${staleSays(gate2, [], "it ran")}. ${runGate}`);
  else {
    const detail = gate2.evidence.detail;
    checks = gateChecks(detail) ?? [];
    storyTests = isStrings(detail.storyTests) ? detail.storyTests : [];
    if (gate2.evidence.outcome === "not-run")
      add(
        "gate-not-run",
        "The gate ran no checks, since none are set in the config. Nothing that ran no check can close a story."
      );
    else if (gate2.evidence.outcome === "fail") {
      const failed = checks.filter((check) => check.result === "fail").map((check) => check.name);
      add(
        "gate-failed",
        `The gate failed${failed.length > 0 ? `: ${failed.join(", ")}` : ""}. Fix the cause, then ${runGate.toLowerCase()}`
      );
    }
    if (gate2.evidence.bindings.gates !== input.approvedGates)
      add(
        "gate-unapproved",
        'The gate ran with settings that are not approved, so its result cannot close a story. Approve them in a terminal with "doggo-stack gate approve".'
      );
    const missed = story2.tests.filter((test) => !storyTests.includes(test));
    if (gate2.evidence.outcome === "pass" && missed.length > 0)
      add("gate-stale", `The gate did not run ${missed.join(", ")}, which ${id} lists now. ${runGate}`);
  }
  let redFiles = [];
  const needsRed = RED_TYPES.includes(story2.type);
  if (needsRed) {
    const red = input.red;
    const why = `A ${story2.type} must show its tests failing before its code is written (TD-27).`;
    if (red.state === "missing") add("red", `Red was never seen for ${id}. ${why}`);
    else if (red.state === "unreadable") unreadable("red", "red", red);
    else if (!holds(red, ["fingerprint"]))
      add(
        "red",
        `Red is out of date: ${staleSays(red, ["fingerprint"], "it was seen")}. ${why}`
      );
    else if (red.evidence.outcome !== "pass") add("red", `Red was not seen for ${id}: its tests did not fail. ${why}`);
    else redFiles = isStrings(red.evidence.detail.files) ? red.evidence.detail.files : [];
  }
  const map = input.verify.state === "unreadable" ? null : readable(input.verify, ["fingerprint", "gates"], verifyMap);
  if (input.verify.state === "unreadable") unreadable("verify", "the mapping of criteria to tests", input.verify);
  const signoff = input.signoff;
  const signed = signoff.state === "unreadable" ? null : readable(signoff, ["gates"], signedCriteria);
  const confirmed = signoff.state === "unreadable" ? null : readable(signoff, ["gates"], confirmedChanges);
  if (signoff.state === "unreadable") unreadable("signoff", "the sign off", signoff);
  const signoffStale = signoff.state === "stale" && !holds(signoff, ["gates"]) ? ` A sign off was given, and ${staleSays(signoff, ["gates"], "it")}, so it no longer counts.` : "";
  const criteria = [];
  const unmapped = [];
  const unsigned = [];
  for (const criterion of story2.criteria) {
    if (criterion.kind === "test") {
      const file = map?.[criterion.id];
      if (file === void 0) {
        unmapped.push(criterion.id);
        continue;
      }
      if (!files.has(file)) add("verify", `${criterion.id} is shown by ${file}, which is not there any more.`);
      else if (!story2.tests.includes(file))
        add("verify", `${criterion.id} is shown by ${file}, which ${id} no longer lists in "tests".`);
      else if (needsRed && redFiles.length > 0 && !redFiles.includes(file))
        add("verify", `${criterion.id} is shown by ${file}, which was not among the tests seen failing.`);
      criteria.push({
        id: criterion.id,
        kind: "test",
        says: `${file}${needsRed ? ", seen failing, then passing" : ", passing"}`
      });
    } else {
      const given = signed?.[criterion.id];
      if (!given) {
        unsigned.push(criterion.id);
        continue;
      }
      const evidence = given.evidence.length > 0 ? ` (evidence: ${given.evidence.join(", ")})` : "";
      criteria.push({ id: criterion.id, kind: "manual", says: `signed off: ${given.note}${evidence}` });
    }
  }
  if (unmapped.length > 0)
    add(
      "verify",
      `${listed(unmapped)} ${unmapped.length === 1 ? "has" : "have"} no test named for ${unmapped.length === 1 ? "it" : "them"}. Map each to one of ${id}'s tests with "doggo-stack story verify ${id} ${unmapped[0]}:<test file>".`
    );
  if (unsigned.length > 0)
    add(
      "signoff",
      `${listed(unsigned)} ${unsigned.length === 1 ? "is" : "are"} not signed off.${signoffStale} A person signs off in a terminal with "doggo-stack story signoff ${id}".`
    );
  if (input.changes.length > 0 && !(confirmed && sameChanges(confirmed, input.changes))) {
    const shown = input.changes.slice(0, 5).map((change) => `${change.path} (${change.change})`);
    const more = input.changes.length > 5 ? ` and ${input.changes.length - 5} more` : "";
    add(
      "signoff",
      `${id} changed files that a person must see: ${shown.join(", ")}${more}.${signoffStale} A person confirms them in a terminal with "doggo-stack story signoff ${id}".`
    );
  }
  let findings = [];
  const review = input.review;
  const again = `Record a review of the current code with "doggo-stack story review ${id}".`;
  if (review.state === "missing") add("review", `No review of ${id} is recorded. ${again}`);
  else if (review.state === "unreadable") unreadable("review", "the review", review);
  else if (!holds(review, ["gates"]))
    add(
      "review",
      `The review is out of date: ${staleSays(review, ["gates"], "it")}. ${again}`
    );
  else {
    findings = reviewFindings(review.evidence.detail) ?? [];
    const open = findings.filter((finding) => BLOCKING2.includes(finding.severity));
    if (open.length > 0)
      add(
        "review-findings",
        `The review has ${open.length} open ${open.length === 1 ? "finding" : "findings"} at critical or high: ${open.map((finding) => finding.text).join(" ")} Fix ${open.length === 1 ? "it" : "them"}, run the gate, and record a new review.`
      );
  }
  return { problems, checks, criteria, findings };
}
function readable(read2, ignored, pick2) {
  if (read2.state !== "current" && read2.state !== "stale") return null;
  if (!holds(read2, ignored)) return null;
  return pick2(read2.evidence.detail);
}
var listed = (ids) => ids.length === 1 ? ids[0] : `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`;
var cell = (text2) => text2.replaceAll("|", "\\|");
var seconds2 = (ms) => ms === null ? "" : `${(ms / 1e3).toFixed(1)}s`;
function recordText2(input) {
  const { verdict, fingerprint, date, changes } = input;
  const lines = [`Done on ${date}. Verified on the content with fingerprint ${fingerprint}.`, ""];
  lines.push("| Check | Result | Exit | Time |", "|---|---|---|---|");
  for (const check of verdict.checks)
    lines.push(`| ${cell(check.name)} | ${cell(check.result)} | ${check.exit ?? ""} | ${seconds2(check.ms)} |`);
  lines.push("", "| Criterion | Kind | Result |", "|---|---|---|");
  for (const criterion of verdict.criteria)
    lines.push(`| ${criterion.id} | ${criterion.kind} | ${cell(criterion.says)} |`);
  const lower = verdict.findings.length;
  lines.push("", `Review: no open finding at critical or high${lower > 0 ? `, and ${lower} lower` : ""}.`);
  if (changes.length > 0)
    lines.push(`Confirmed by a person: ${changes.map((change) => `${change.path} (${change.change})`).join(", ")}.`);
  return lines.join("\n");
}

// src/core/done-input.ts
function readProtectedPaths(root, agentSettings2) {
  const { paths } = readConfig(root);
  const manifest = readManifest(root);
  return {
    tests: paths.tests,
    sensitive: paths.sensitive,
    own: [".doggo-stack/**", ...agentSettings2],
    ownFiles: new Set(manifest?.entries.map((entry) => entry.path) ?? [])
  };
}
function readDoneInput(root, story2, start, gates, agentSettings2, options = {}) {
  const now = takeFingerprint(root, { useCache: options.useCache });
  const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story2) };
  const read2 = (kind) => readEvidence(root, story2.id, kind, bindings);
  const input = {
    story: story2,
    files: now.files,
    approvedGates: readApprovals(root).gates?.hash ?? null,
    gate: read2("gate"),
    red: read2("red"),
    verify: read2("verify"),
    signoff: read2("signoff"),
    review: read2("review"),
    changes: protectedChanges(start.files, now.files, readProtectedPaths(root, agentSettings2))
  };
  return { input, now, bindings };
}

// src/core/router.ts
var WHO = {
  recover: "agent",
  "fix-story": "agent",
  repair: "person",
  plan: "agent",
  "add-gates": "agent",
  "approve-gates": "person",
  approve: "person",
  unblock: "person",
  start: "agent",
  red: "agent",
  build: "agent",
  gate: "agent",
  fix: "agent",
  verify: "agent",
  review: "agent",
  signoff: "person",
  done: "agent",
  commit: "agent",
  finished: "agent",
  stop: "agent",
  wait: "person"
};
function readLoopState(root, nowMs) {
  const read2 = readLoop2(root);
  if (read2.state !== "armed") return { loop: read2, fixesLeft: null, awaited: null };
  const { loop: loop2 } = read2;
  const settings = readConfig(root).loop;
  const files = loop2.base ? takeFingerprint(root).files : null;
  const reached = loop2.ended ? null : limitReached(loop2, settings, nowMs, files);
  const stopped = loop2.ended ?? (reached && { why: reached.limit, reason: reached.reason });
  const used = fixesUsed(loop2.failing);
  return {
    loop: {
      state: "armed",
      mode: loop2.mode,
      goal: loop2.goal,
      story: loop2.story,
      stopped: stopped && { why: stopped.why, reason: stopped.reason }
    },
    fixesLeft: Math.max(0, settings.maxFixAttempts - used),
    awaited: loop2.commit
  };
}
function readRouterState(root, agentSettings2, nowMs = Date.now()) {
  const empty = {
    interrupted: null,
    loop: { state: "none" },
    broken: null,
    damaged: null,
    stories: [],
    gates: { count: 0, approved: false },
    started: null,
    fixesLeft: null,
    unguarded: null,
    commit: null
  };
  const recovery = pendingRecovery(root);
  if (recovery) return { ...empty, interrupted: recovery.command };
  const config = readConfig(root);
  const gates = gatesHash(config.gates);
  const ledger = readLedger(root);
  const { awaited, ...loopState } = readLoopState(root, nowMs);
  const state = {
    ...empty,
    ...loopState,
    broken: ledger.broken,
    gates: { count: config.gates.length, approved: readApprovals(root).gates?.hash === gates }
  };
  for (const file of ledger.stories) {
    try {
      const checkpoint = checkpointOf(root, file.story.id);
      state.stories.push({
        story: file.story,
        approval: checkApproval(file.story, gates),
        blocker: checkpoint.blocked
      });
    } catch (error) {
      if (!(error instanceof LedgerError)) throw error;
      state.damaged ??= error.message;
      state.stories.push({ story: file.story, approval: checkApproval(file.story, gates), blocker: null });
    }
  }
  if (state.broken || state.damaged) return state;
  let started;
  try {
    started = startedStory(root);
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    state.damaged = error.message;
    return state;
  }
  if (started) {
    const start = checkpointOf(root, started.story.id).start;
    const { input } = readDoneInput(root, started.story, start, gates, agentSettings2);
    state.started = { id: started.story.id, done: input };
  }
  if (!started && awaited) {
    const check = checkCommit(root, awaited, config.paths.secrets);
    const title = ledger.stories.find((file) => file.story.id === awaited.story)?.story.title ?? awaited.story;
    if (check.state !== "made")
      state.commit = {
        story: awaited.story,
        title,
        failed: check.state === "failed" ? { reason: check.reason, todo: check.todo } : null
      };
  }
  return state;
}
var commitCommand = (id, title) => `git add -A && git commit -m "${id}: ${title.replace(/["$`\\]/g, "")}"`;
var make = (action, story2, reason, todo, command = null) => ({ action, who: WHO[action], story: story2, reason, do: todo, command, waitingFor: null });
var sentence2 = (text2) => `${text2.charAt(0).toUpperCase()}${text2.slice(1)}`;
function route(state, goal, mode) {
  let action = decide(state, goal);
  if (action.action === "finished" && state.loop.state === "armed")
    action = {
      ...action,
      do: "Disarm the loop, report that the goal is met, and end the run.",
      command: PAUSE_COMMAND
    };
  if (mode !== "unattended" || action.who !== "person" || action.action === "wait") return action;
  return {
    ...action,
    action: "wait",
    who: "person",
    waitingFor: action.action,
    do: `End the run, and report what a person must do: ${action.do}`
  };
}
function decide(state, goal) {
  if (state.interrupted !== null)
    return make(
      "recover",
      null,
      `An earlier doggo-stack command, ${state.interrupted}, was interrupted, so what is on disk may be half written.`,
      "Put it right before anything else.",
      "doggo-stack doctor --repair"
    );
  const loop2 = state.loop;
  if (loop2.state === "unreadable")
    return make(
      "repair",
      null,
      `The loop's record, ${LOOP_PATH}, cannot be read (${loop2.why}), so the limits of its run cannot be counted.`,
      "A person looks at what the run did, then removes the record, which disarms the loop.",
      PAUSE_COMMAND
    );
  if (loop2.state === "armed" && state.commit) {
    const { story: story2, title, failed } = state.commit;
    if (failed)
      return make(
        "stop",
        story2,
        `${sentence2(failed.reason)}.`,
        `End the run: disarm the loop, which blocks ${story2} for a person, and report it. ${failed.todo}`,
        PAUSE_COMMAND
      );
    if (state.unguarded)
      return make(
        "stop",
        story2,
        `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${state.unguarded}`,
        `End the run without committing: disarm the loop, and report that ${story2} is Done and its work is not committed, and what is not in place.`,
        PAUSE_COMMAND
      );
    return make(
      "commit",
      story2,
      `${story2} is Done, and the commit authorisation, policy.standing.commit, lets this unattended run commit its work, which is not committed yet.`,
      "Commit the story's work with this command, as it is, and nothing else. Then ask again.",
      commitCommand(story2, title)
    );
  }
  if (loop2.state === "armed" && loop2.stopped) {
    if (loop2.stopped.why === "goal")
      return make("finished", null, loop2.stopped.reason, "Report that the goal is met, and end the run.");
    if (loop2.stopped.why === "commit")
      return make(
        "stop",
        loop2.story,
        loop2.stopped.reason,
        "End the run: disarm the loop, and report that a person commits the story's work.",
        PAUSE_COMMAND
      );
    return make(
      "stop",
      loop2.story,
      `The loop's run has reached a limit. ${loop2.stopped.reason}`,
      "End the run: disarm the loop, and report why it stopped and what is left to do.",
      PAUSE_COMMAND
    );
  }
  if (loop2.state === "armed" && loop2.mode === "unattended" && state.unguarded)
    return make(
      "stop",
      loop2.story,
      `The unattended run relies on DOGGO Stack's hooks, and they are not all in place. ${state.unguarded}`,
      "End the run: disarm the loop, and report what is not in place and what puts it right.",
      PAUSE_COMMAND
    );
  if (state.broken)
    return make(
      "fix-story",
      /S-\d{3,}/.exec(state.broken.path.split("/").at(-1) ?? "")?.[0] ?? null,
      state.broken.why,
      `Correct ${state.broken.path} so that it reads as a story. Its approval and its record are the CLI's, and are not edited by hand.`
    );
  if (state.damaged)
    return make("repair", null, sentence2(state.damaged), "A person looks at the local state and puts it right.");
  const byId = new Map(state.stories.map((entry) => [entry.story.id, entry]));
  if (goal.kind === "story" && !byId.has(goal.story)) throw new LedgerError(`there is no story ${goal.story}.`);
  if (state.started) {
    const entry = byId.get(state.started.id);
    const action = routeStarted(state, entry, state.started.done);
    if (inGoal(entry.story, goal)) return action;
    return {
      ...action,
      reason: `${entry.story.id} is started, and one story is worked on at a time, so it is finished first. ${action.reason}`
    };
  }
  return routeNext(state, byId, goal);
}
var inGoal = (story2, goal) => goal.kind === "project" || (goal.kind === "story" ? story2.id === goal.story : story2.feature === goal.feature);
function gatesNeed(state) {
  if (state.gates.count === 0)
    return make(
      "add-gates",
      null,
      `There are no gates in ${CONFIG_PATH}, so nothing can check a story's code.`,
      `Add the project's checks, such as its lint and test commands, to "gates" in ${CONFIG_PATH}. A person then approves them.`
    );
  if (!state.gates.approved)
    return make(
      "approve-gates",
      null,
      `The gates in ${CONFIG_PATH} are not the ones a person approved, and stories are approved and closed against approved gates only.`,
      "A person reads how they differ from the approved ones, and approves them in a terminal.",
      "doggo-stack gate approve"
    );
  return null;
}
function unblock2(entry) {
  const { id } = entry.story;
  const blocker = entry.blocker;
  return make(
    "unblock",
    id,
    `${id} is blocked: ${blocker.reason}`,
    `${blocker.do} Then a person unblocks it in a terminal.`,
    `doggo-stack story unblock ${id}`
  );
}
function approve(entry) {
  const { id, status: status2 } = entry.story;
  const check = entry.approval;
  const reason = status2 === "Draft" ? `${id} is in Draft.` : check.state === "stale" ? `${id}'s approval is out of date: ${staleWhy(check)}.` : `${id} says Approved, and no approval is recorded in it.`;
  return make(
    "approve",
    id,
    reason,
    "A person reads its criteria and approves them in a terminal.",
    `doggo-stack story approve ${id}`
  );
}
var fixesSaid = (left) => left === null ? " No loop is armed, so nothing counts the fix attempts." : ` This run allows ${left} more fix ${left === 1 ? "attempt" : "attempts"}, by loop.maxFixAttempts.`;
function routeStarted(state, entry, done) {
  const { id } = entry.story;
  if (entry.blocker) return unblock2(entry);
  const gates = gatesNeed(state);
  if (gates) return gates;
  if (entry.approval.state !== "current") return approve(entry);
  const problems = judgeDone(done).problems;
  const first = (step2) => problems.find((problem) => problem.step === step2);
  const step = STEPS.find((candidate) => first(candidate));
  if (!step)
    return make(
      "done",
      id,
      `Every criterion of ${id} has its evidence on the current code.`,
      "Close it. Done is written with its record.",
      `doggo-stack story done ${id}`
    );
  const reason = first(step).text;
  const gate2 = "doggo-stack gate";
  switch (step) {
    case "red":
      return make(
        "red",
        id,
        reason,
        `Write ${id}'s tests for its test criteria, if they are not written yet, and run them before its code is written. They must fail.`,
        "doggo-stack gate --red"
      );
    case "gate-unapproved":
      return gatesNeed({ ...state, gates: { ...state.gates, approved: false } });
    case "gate-not-run":
      return gatesNeed({ ...state, gates: { ...state.gates, count: 0 } });
    case "gate-missing":
      return make(
        "build",
        id,
        `${id} is started, and the gate has not run on its code yet.`,
        "Write the code it needs, so that its tests pass, then run the gate.",
        gate2
      );
    case "gate-stale":
      return make("gate", id, reason, "Run the gate on the code as it is now.", gate2);
    case "gate-failed":
    case "review-findings":
      return make(
        "fix",
        id,
        reason,
        "Find the cause and fix the code, then run the gate. Never delete, skip or weaken a test to make it pass." + (step === "gate-failed" ? fixesSaid(state.fixesLeft) : ""),
        gate2
      );
    case "verify": {
      const pairs2 = entry.story.criteria.filter((criterion) => criterion.kind === "test").map((criterion) => `${criterion.id}:<test file>`);
      return make(
        "verify",
        id,
        reason,
        "Name the test file that shows each test criterion.",
        `doggo-stack story verify ${id} ${pairs2.join(" ")}`
      );
    }
    case "review":
      return make(
        "review",
        id,
        reason,
        `Review the current code against ${id}'s criteria, with fresh eyes, and record what the review found with "doggo-stack story review ${id}": --finding "<severity>: <what>" for each finding, or --clean for none.`
      );
    case "signoff":
      return make(
        "signoff",
        id,
        reason,
        "A person checks each manual criterion, and any changes listed, and signs off in a terminal.",
        `doggo-stack story signoff ${id}`
      );
  }
}
function byOrder(a, b) {
  const priority = (entry) => entry.story.priority ?? Number.POSITIVE_INFINITY;
  const number = (entry) => Number(entry.story.id.slice(2));
  return priority(a) - priority(b) || number(a) - number(b);
}
var PLAN_COMMAND = 'doggo-stack story new "<title>"';
function routeNext(state, byId, goal) {
  if (state.stories.length === 0)
    return make(
      "plan",
      null,
      "There are no stories yet.",
      "Draft stories, each with criteria that can be checked, from the idea or the requirements. They start in Draft, for a person to approve.",
      PLAN_COMMAND
    );
  const scope = state.stories.filter((entry) => inGoal(entry.story, goal));
  if (goal.kind === "feature" && scope.length === 0)
    return make(
      "plan",
      null,
      `No story has the feature ${goal.feature}.`,
      `Draft its stories, with "feature: ${goal.feature}" in each. They start in Draft, for a person to approve.`,
      PLAN_COMMAND
    );
  const isDone = (id) => byId.get(id)?.story.status === "Done";
  const remaining = scope.filter((entry) => entry.story.status !== "Done").sort(byOrder);
  if (remaining.length === 0) {
    if (goal.kind === "project")
      return make(
        "plan",
        null,
        "Every story is Done.",
        "Draft the next stories, if there is more to build.",
        PLAN_COMMAND
      );
    const met = goal.kind === "story" ? `${goal.story} is Done` : `Every story of the feature ${goal.feature} is Done`;
    return make("finished", null, `${met}, which was the goal.`, "Report that the goal is met, and end the run.");
  }
  const gates = gatesNeed(state);
  if (gates) return gates;
  const ready = (entry) => entry.story.after.every(isDone);
  const eligible = remaining.find(
    (entry) => entry.story.status === "Approved" && entry.approval.state === "current" && !entry.blocker && ready(entry)
  );
  if (eligible) {
    const { id } = eligible.story;
    return make(
      "start",
      id,
      `${id} is approved, every story it comes after is Done, and it comes first by priority, then by id.`,
      "Start it. The start records the content it starts from.",
      `doggo-stack story start ${id}`
    );
  }
  const next2 = remaining.find(ready);
  if (next2) return next2.blocker ? unblock2(next2) : approve(next2);
  return waitOn(remaining[0], byId, goal);
}
function waitOn(first, byId, goal) {
  const path = [first.story.id];
  let entry = first;
  for (; ; ) {
    const id = entry.story.id;
    const dep = entry.story.after.find((after2) => byId.get(after2)?.story.status !== "Done");
    const found = byId.get(dep);
    if (!found)
      return make(
        "wait",
        id,
        `${id} comes after ${dep}, and there is no story ${dep}.`,
        `A person corrects ${id}'s "after" list, or drafts ${dep}.`
      );
    if (!inGoal(found.story, goal))
      return make(
        "wait",
        id,
        `${id} comes after ${dep}, which is not Done, and ${dep} is not part of the goal.`,
        `Finish ${dep} first, or work towards a goal that includes it.`
      );
    const seen = path.indexOf(dep);
    if (seen >= 0) {
      const circle = [...path.slice(seen), dep].join(" after ");
      return make(
        "wait",
        id,
        `No story left can start, since their "after" lists go round in a circle: ${circle}.`,
        `A person corrects the "after" lists so that one of them can start first.`
      );
    }
    path.push(dep);
    entry = found;
  }
}

// src/cli/commands/story-shared.ts
var STORY_ID3 = /^S-\d{3,}$/;
function storyArgs(command, args, spec = {}) {
  const label = `doggo-stack story ${command}`;
  const { values, flags, words } = readOptions(label, args, spec);
  if (words.length === 0)
    throw new UsageError(`${label}: say which story, for example: doggo-stack story ${command} S-001`);
  if (words.length > 1 && !spec.extras)
    throw new UsageError(`${label}: it takes one story id, and was given ${words.join(", ")}.`);
  const [id, ...extras] = words;
  if (!STORY_ID3.test(id))
    throw new UsageError(`${label}: "${id}" is not a story id. A story id is S- and a number, such as S-001.`);
  return { id, values, flags, extras };
}
function requireApproval(story2, gates, doing = "start") {
  const { id, status: status2 } = story2;
  if (status2 === "Done") throw new LedgerError(`${id} is Done.`);
  const again = `Approve it in a terminal with "doggo-stack story approve ${id}".`;
  if (status2 === "Draft") throw new LedgerError(`${id} is in Draft, and only an approved story can ${doing}. ${again}`);
  const problem = approvalProblem(story2, gates);
  if (problem) throw new LedgerError(`${problem.reason}. ${problem.todo}`);
}
function approvalProblem(story2, gates) {
  const { id } = story2;
  const todo = `Approve it in a terminal with "doggo-stack story approve ${id}".`;
  const check = checkApproval(story2, gates);
  if (check.state === "none") return { reason: `${id} says Approved, and no approval is recorded in it`, todo };
  if (check.state === "stale") return { reason: `${id}'s approval is out of date: ${staleWhy(check)}`, todo };
  return null;
}
var blockedWhy = (id, checkpoint) => {
  const blocked = checkpoint.blocked;
  if (!blocked) return "";
  return `${id} is blocked: ${blocked.reason} What to do: ${blocked.do} Once that is done, a person unblocks it with "doggo-stack story unblock ${id}".`;
};

// src/cli/unattended.ts
var NAMED2 = 10;
function cleanTree(root) {
  const changed = uncommitted(root);
  if (changed === null)
    return {
      reason: "git could not say whether the working tree has changes that are not committed",
      todo: 'Check that "git status" works here.'
    };
  if (changed.length === 0) return null;
  const named2 = changed.slice(0, NAMED2).join(", ");
  const rest = changed.length > NAMED2 ? `, and ${changed.length - NAMED2} more` : "";
  return {
    reason: `the working tree has changes that are not committed: ${named2}${rest}`,
    todo: "Commit them or stash them, so that everything the run changes is its own work."
  };
}
var versions = /* @__PURE__ */ new Map();
function agentVersion(adapter) {
  if (!versions.has(adapter.id)) versions.set(adapter.id, adapter.version());
  return versions.get(adapter.id) ?? null;
}
function agentReady() {
  const refusals = [];
  for (const adapter of adapters) {
    const installed = agentVersion(adapter);
    if (installed === null) {
      refusals.push({
        reason: `${adapter.name} was not found, or did not say its version, so what it can do cannot be checked`,
        todo: `Check that ${adapter.name} runs here and says its version.`
      });
      continue;
    }
    const lacking = adapter.capabilities().filter((capability) => standing(capability, installed) !== "has");
    if (lacking.length === 0) continue;
    const needed = lacking.map((capability) => capability.since).filter((since) => since !== null).sort((a, b) => a.localeCompare(b, void 0, { numeric: true })).at(-1);
    refusals.push({
      reason: `${adapter.name} ${installed} lacks what unattended mode needs: ` + lacking.map(
        (capability) => capability.since === null ? `${capability.name}, whose first version is not on record` : `${capability.name}, from ${capability.since}`
      ).join("; "),
      todo: needed ? `Update ${adapter.name} to ${needed} or later.` : `Check ${adapter.name} with "doggo-stack doctor".`
    });
  }
  return refusals;
}
function hookProblems(root) {
  const install2 = installState(root);
  if (install2.state === "none")
    return [{ reason: "DOGGO Stack is not installed here, so none of its hooks are", todo: 'Run "doggo-stack init".' }];
  if (install2.state === "newer")
    return [{ reason: install2.why.replace(/\.$/, ""), todo: "Use that newer DOGGO Stack here." }];
  const manifest = install2.state === "unreadable" ? null : readManifest(root);
  if (!manifest)
    return [
      {
        reason: `the manifest at ${MANIFEST_PATH} cannot be read, so DOGGO Stack's hooks cannot be checked`,
        todo: 'Run "doggo-stack doctor --repair". It rebuilds the manifest.'
      }
    ];
  const settings = new Set(agentSettings);
  const relied = manifest.entries.filter(
    (entry) => entry.path === RUNTIME_PATH || entry.class === "merged" && settings.has(entry.path)
  );
  const findings = [
    ...checkInstall(root, { ...manifest, entries: relied }),
    ...adapters.flatMap((adapter) => adapter.hooksOff(root))
  ];
  return findings.map((finding) => ({ reason: finding.text, todo: finding.next }));
}
function commitAuthorisation(root) {
  let standing2;
  try {
    standing2 = readConfig(root).policy.standing;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return null;
  }
  const branches = gitBranches(root)("origin");
  return { on: standing2.commit, branch: branches.current, problem: commitBranchProblem(standing2, branches) };
}
function commitBranch(root) {
  const authorisation = commitAuthorisation(root);
  if (!authorisation?.on || !authorisation.problem) return null;
  return {
    reason: `the commit authorisation, policy.standing.commit, is on, and ${authorisation.problem}`,
    todo: authorisation.branch === null ? "Switch to a branch for the run's work." : `Switch to a branch for the run's work, such as one made with "git switch -c <name>", or turn policy.standing.commitOnDefaultBranch on in ${CONFIG_PATH}.`
  };
}
function loopFree(root) {
  const read2 = readLoop2(root);
  if (read2.state === "armed")
    return {
      reason: `a loop is armed already in this working tree, ${describeLoop(read2.loop)}`,
      todo: `One loop runs at a time. Disarm it with "${PAUSE_COMMAND}" first.`
    };
  if (read2.state === "unreadable")
    return {
      reason: `the loop's record, ${LOOP_PATH}, is here and cannot be read (${read2.why})`,
      todo: `Remove it with "${PAUSE_COMMAND}" first.`
    };
  return null;
}
function approvalsCurrent(root) {
  let gates;
  try {
    gates = readConfig(root).gates;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return [{ reason: error.message.replace(/\.$/, ""), todo: `Fix ${CONFIG_PATH}.` }];
  }
  const hash = gatesHash(gates);
  const refusals = [];
  if (gates.length === 0)
    refusals.push({
      reason: `there are no gates in ${CONFIG_PATH}, so nothing can check a story's code`,
      todo: `Add the project's checks to "gates" in it, and approve them in a terminal with "doggo-stack gate approve".`
    });
  else if (readApprovals(root).gates?.hash !== hash)
    refusals.push({
      reason: `the gates in ${CONFIG_PATH} are not the ones a person approved`,
      todo: 'Approve them in a terminal with "doggo-stack gate approve".'
    });
  for (const file of readLedger(root).stories) {
    if (file.story.status !== "Approved") continue;
    const problem = approvalProblem(file.story, hash);
    if (problem) refusals.push(problem);
  }
  return refusals;
}
function preconditions(root) {
  const tree = cleanTree(root);
  const loop2 = loopFree(root);
  const branch = commitBranch(root);
  const authorisation = commitAuthorisation(root);
  const agents = adapters.map((adapter) => `${adapter.name} ${agentVersion(adapter) ?? ""}`.trim()).join(", ");
  return [
    { holds: "the working tree is clean", refusals: tree ? [tree] : [] },
    {
      holds: authorisation?.on ? `the commit authorisation, policy.standing.commit, is on, and covers a commit on ${authorisation.branch}, once each story is Done` : "the commit authorisation, policy.standing.commit, is off, so the run commits nothing: it ends after each story is Done, for a person to commit",
      refusals: branch ? [branch] : []
    },
    { holds: "no loop is armed in this working tree", refusals: loop2 ? [loop2] : [] },
    {
      holds: "the gates are approved, and so is every story that says Approved, as they read now",
      refusals: approvalsCurrent(root)
    },
    { holds: `${agents} has every capability unattended mode needs`, refusals: agentReady() },
    {
      holds: "DOGGO Stack's hook entries, permission rules and runtime are in place, and no settings file in the project turns every hook off",
      refusals: hookProblems(root)
    }
  ];
}
function unattendedRefusals(root) {
  const tree = cleanTree(root);
  const branch = commitBranch(root);
  return [...tree ? [tree] : [], ...branch ? [branch] : [], ...agentReady(), ...hookProblems(root)];
}
function routerState(root) {
  const state = readRouterState(root, agentSettings);
  if (state.loop.state !== "armed" || state.loop.mode !== "unattended") return state;
  if (state.loop.stopped && !state.commit) return state;
  const problems = hookProblems(root);
  return problems.length > 0 ? { ...state, unguarded: refusalText(problems) } : state;
}
function hookWarning(problems) {
  if (problems.length === 0) return [];
  return [
    "Warning: DOGGO Stack's hooks are not all in place, so this run is not guarded as it should be:",
    ...problems.map((problem) => `  - ${refusalText([problem])}`),
    'Run "doggo-stack doctor" to see the install as a whole. An unattended run would refuse to start or go on.'
  ];
}
var refusalText = (refusals) => refusals.map((refusal) => `${refusal.reason[0]?.toUpperCase()}${refusal.reason.slice(1)}. ${refusal.todo}`).join(" ");

// src/core/content.ts
import { readdirSync as readdirSync6, readFileSync as readFileSync7 } from "node:fs";
import { join as join10, relative as relative2, sep as sep2 } from "node:path";
import { fileURLToPath } from "node:url";
function loadContent() {
  if (typeof define_DOGGO_STACK_CONTENT_default === "object") return define_DOGGO_STACK_CONTENT_default;
  const dir = fileURLToPath(new URL("../../content/", import.meta.url));
  const files = {};
  const entries = readdirSync6(dir, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join10(entry.parentPath, entry.name)).sort();
  for (const path of entries) {
    const key = relative2(dir, path).split(sep2).join("/");
    if (key !== "README.md") files[key] = readFileSync7(path, "utf8");
  }
  return files;
}

// src/core/runtime.ts
import { readFileSync as readFileSync8 } from "node:fs";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function runtimeBytes() {
  if (true) return readFileSync8(fileURLToPath2(import.meta.url));
  return readFileSync8(fileURLToPath2(new URL("../../dist/doggo-stack.mjs", import.meta.url)));
}

// src/cli/commands/shared.ts
var EXPECTED = [
  LockHeldError,
  UnsafePathError,
  JournalError,
  ChangedOnDiskError,
  ManifestError,
  SchemaTooNewError,
  ConfigError,
  ApprovalsError,
  StoryError,
  LedgerError,
  FingerprintError
];
var isExpected = (error) => EXPECTED.some((kind) => error instanceof kind);
var shippedOps = (root, proposal = propose(root)) => desiredOps(
  adapters,
  loadContent(),
  runtimeBytes(),
  configSeed(proposal.gates, proposal.workspace),
  workspaceInForce(root, proposal),
  policyInForce(root)
);
function cannotRun(command, found) {
  if (found.git === "not-installed")
    return `doggo-stack ${command}: git was not found on this machine. DOGGO Stack needs git. Install it, then try again.`;
  if (!found.root)
    return `doggo-stack ${command}: this folder is not inside a git repository.
DOGGO Stack relies on git to show you what it changed and to undo it. Run "git init" first, then "doggo-stack ${command}" again.`;
  if (!found.node.ok)
    return `doggo-stack ${command}: DOGGO Stack needs Node ${MIN_NODE_MAJOR} or later, and this is Node ${found.node.version}. Nothing was changed.`;
  return null;
}
function findProject(io, label) {
  const found = detect(io.cwd, adapters, io.nodeVersion);
  const problem = cannotRun(label, found);
  if (problem) {
    io.err(problem);
    return null;
  }
  const install2 = found.install;
  if (install2.state === "none") {
    io.err(`doggo-stack ${label}: DOGGO Stack is not set up in this project. Run "doggo-stack init" first.`);
    return null;
  }
  if (install2.state === "newer" || install2.state === "unreadable") {
    io.err(`doggo-stack ${label}: ${install2.why}`);
    return null;
  }
  return { root: found.root, interrupted: found.interrupted !== null };
}
function projectRoot(io, label) {
  const found = findProject(io, label);
  if (!found) return null;
  const root = found.root;
  if (found.interrupted)
    reportRecovery(
      io,
      withProject(root, label, (recovered) => recovered)
    );
  return root;
}
function needsPerson(io, label, doing, command, nothing = "Nothing was changed.") {
  if (io.terminal) return false;
  io.err(
    `doggo-stack ${label}: ${doing} needs a person at a terminal, and this is not one. ${nothing} Run "doggo-stack ${command}" yourself, in a terminal.`
  );
  return true;
}
function reportRecovery(io, recovered) {
  if (!recovered) return;
  io.out(
    `Note: an earlier "${recovered.command}" was interrupted here. The project was put back as it was before that run.`
  );
  if (recovered.conflicts.length > 0) {
    io.out(
      `These files were changed after it, so they were left as they are, and may still hold some of what it wrote: ${recovered.conflicts.join(", ")}. Check each one and keep only what you want.`
    );
  }
}
function rebuildRecord(root) {
  const plan2 = planInstall(root, shippedOps(root), null, "rebuild");
  return plan2.manifest.entries.length > 0 ? plan2 : null;
}
var notOurs = (plan2) => plan2.items.filter((item) => item.action === "collision" || item.action === "skip");

// src/cli/commands/doctor.ts
var REPAIR = 'Run "doggo-stack doctor --repair".';
function environment(found) {
  const findings = [];
  if (found.git === "not-installed")
    findings.push({ text: "git was not found on this machine", next: "Install git. DOGGO Stack needs it." });
  else if (!found.root)
    findings.push({
      text: "this folder is not inside a git repository",
      next: `Run doggo-stack from inside your project's repository, or "git init" to make one here.`
    });
  if (!found.node.ok)
    findings.push({
      text: `Node ${found.node.version} is older than Node ${MIN_NODE_MAJOR}, which DOGGO Stack needs`,
      next: `Install Node ${MIN_NODE_MAJOR} or later.`
    });
  return findings;
}
function unrecorded(root, manifest) {
  const recorded = new Set(manifest.entries.map((entry) => `${entry.adapter}
${entry.path}`));
  const parts = new Set(
    manifest.entries.flatMap(
      (entry) => entry.class === "merged" ? entry.parts.map((part2) => `${entry.adapter}
${entry.path}
${part2.id}`) : []
    )
  );
  const findings = [];
  const notes = [];
  const said = /* @__PURE__ */ new Set();
  for (const item of planInstall(root, shippedOps(root), manifest).items) {
    if (item.theirs || said.has(`${item.path}
${item.action}
${item.note}`)) continue;
    said.add(`${item.path}
${item.action}
${item.note}`);
    const key = `${item.adapter}
${item.path}`;
    if (item.part === void 0 ? recorded.has(key) : parts.has(`${key}
${item.part}`)) continue;
    if (item.class === "seeded" && item.action === "skip") {
      notes.push(`${item.path}: not DOGGO Stack's content, so it is treated as yours. Uninstall leaves it.`);
      continue;
    }
    if (item.action === "create" || item.action === "merge")
      findings.push({ text: `not set up: ${item.path}`, next: 'Run "doggo-stack init" to add it.' });
    else if (item.action === "collision")
      findings.push({
        text: `${item.path} is not DOGGO Stack's content, so it is treated as yours and init will not overwrite it`,
        next: 'If it is not yours, delete it and run "doggo-stack init".'
      });
    else if (item.action === "skip")
      findings.push({
        text: `${item.path} was left out: ${item.note}`,
        next: 'Fix what is noted, then run "doggo-stack init".'
      });
  }
  return { findings, notes };
}
function inTheWay(root) {
  return planInstall(root, shippedOps(root), null).collisions.map(
    (item) => `${item.path} is at a path DOGGO Stack uses, and init will stop on it. Move it if it is yours, or delete it if an interrupted run left it and you do not want it.`
  );
}
function agentTable(io) {
  for (const adapter of adapters) {
    const installed = agentVersion(adapter);
    io.out(
      installed === null ? `${adapter.name} was not found, or did not say its version, so it is not checked. DOGGO Stack uses:` : `${adapter.name} ${installed}, against what DOGGO Stack uses of it:`
    );
    for (const capability of adapter.capabilities()) {
      const since = capability.since === null ? "first version not on record" : `from ${capability.since}`;
      const state = installed === null ? null : standing(capability, installed);
      if (state === null) io.out(`  uses     ${capability.name}, ${since}`);
      else if (state === "has") io.out(`  has      ${capability.name}, ${since}`);
      else if (state === "missing")
        io.out(
          `  warning  ${capability.name} needs ${adapter.name} ${capability.since} or later, for ${capability.use}. Without it: ${capability.without}.`
        );
      else
        io.out(
          `  unknown  ${capability.name}: the first version with it is not on record. It is for ${capability.use}.`
        );
    }
    for (const caveat of adapter.caveats) io.out(`  note     ${caveat}`);
  }
}
function print(io, findings) {
  for (const finding of findings) io.out(`  problem  ${finding.text}. Next: ${finding.next}`);
}
var line = (io, label, text2) => io.out(`  ${label.padEnd(7)}  ${text2}`);
function unattendedReport(io, root) {
  io.out("");
  if (!root) {
    io.out("An unattended run starts only inside a git repository, and this folder is not in one.");
    return false;
  }
  io.out("An unattended run, as arming one would check it now:");
  let ready = true;
  for (const condition of preconditions(root)) {
    if (condition.refusals.length === 0) line(io, "ok", condition.holds);
    for (const refusal of condition.refusals) line(io, "problem", `${refusal.reason}. Next: ${refusal.todo}`);
    if (condition.refusals.length > 0) ready = false;
  }
  for (const adapter of adapters) {
    const view = adapter.unattendedView(root, permissionsOf(POLICY_DEFAULTS, RUNTIME_PATH));
    io.out(`What ${adapter.name} would still stop to ask about, from the project's settings:`);
    for (const ask of view.asks) line(io, ask.state, `${ask.text}.`);
    io.out("What cannot be seen from here:");
    for (const text2 of view.unseen) line(io, "unseen", `${text2}.`);
    io.out("Recommended:");
    for (const text2 of view.advice) line(io, "advice", `${text2}.`);
  }
  io.out(
    ready ? "An unattended run can start here, as far as the project shows." : "An unattended run cannot start here until each problem above is put right."
  );
  return ready;
}
function doctor(args, io) {
  const flags = parseFlags("doctor", args, ["--repair", "--unattended"]);
  const { status: status2, root } = install(flags.has("--repair"), io);
  if (!flags.has("--unattended")) return status2;
  return unattendedReport(io, root) ? status2 : EXIT.failed;
}
function install(repair, io) {
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const root = found.root;
  io.out(`DOGGO Stack ${version()} doctor${root ? `, in ${root}` : ""}`);
  if (repair && root && found.install.state !== "newer") {
    withProject(root, "doctor", (recovered) => {
      reportRecovery(io, recovered);
      const state = installState(root).state;
      if (state !== "none" && state !== "unreadable") return;
      const plan2 = rebuildRecord(root);
      if (!plan2) return;
      commit(root, "doctor", { writes: [] }, plan2.manifest);
      io.out(
        `The manifest was rebuilt from what DOGGO Stack ${version()} ships: ${plan2.manifest.entries.length} entries.`
      );
    });
    found = detect(io.cwd, adapters, io.nodeVersion);
  }
  agentTable(io);
  const findings = environment(found);
  if (found.legacy) findings.push({ text: LEGACY_FOUND, next: LEGACY_NEXT });
  const base = root ?? io.cwd;
  if (found.interrupted)
    findings.push({
      text: `an earlier "${found.interrupted.command}" was interrupted, and the project may be half changed`,
      next: `${REPAIR} It puts the project back as it was.`
    });
  const install2 = found.install;
  if (install2.state === "newer")
    findings.push({ text: install2.why.replace(/\.$/, ""), next: "Use that newer DOGGO Stack here." });
  else if (install2.state === "unreadable")
    findings.push({
      text: `the manifest at .doggo-stack/manifest.json cannot be read`,
      next: `${REPAIR} It rebuilds the manifest.`
    });
  else if (install2.state === "none") {
    if (root && rebuildRecord(root))
      findings.push({
        text: "DOGGO Stack's files are here, but its manifest is missing",
        next: `${REPAIR} It rebuilds the manifest.`
      });
    else if (findings.length === 0) {
      io.out('DOGGO Stack is not installed in this project. Run "doggo-stack init" to set it up.');
      if (root) for (const note of inTheWay(root)) io.out(`  note     ${note}`);
      return { status: EXIT.ok, root };
    }
  } else {
    const manifest = readManifest(base);
    if (manifest) findings.push(...checkInstall(base, manifest));
    if (manifest && install2.state === "current") {
      const extra = unrecorded(base, manifest);
      findings.push(...extra.findings);
      for (const note of extra.notes) io.out(`  note     ${note}`);
    }
    if (install2.state === "older")
      io.out(
        `  note     installed by DOGGO Stack ${install2.version}; this is ${version()}. "doggo-stack update" will move it across.`
      );
  }
  if (findings.length === 0) {
    io.out("The install is healthy.");
    return { status: EXIT.ok, root };
  }
  print(io, findings);
  return { status: EXIT.failed, root };
}

// src/core/clock.ts
function today(now = /* @__PURE__ */ new Date()) {
  const pad = (number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// src/cli/show.ts
var WORDS = {
  create: "create",
  merge: "merge",
  adopt: "record",
  keep: "ok",
  skip: "skip",
  collision: "STOP",
  absent: "absent"
};
var LEGEND = {
  managed: "DOGGO Stack's own files. DOGGO Stack updates and removes them, unless you change them.",
  seeded: "Created once, then yours. DOGGO Stack does not touch them again.",
  merged: "Your own file. DOGGO Stack adds its own entries and leaves the rest as it is."
};
function grouped(items) {
  const groups = [];
  for (const item of items) {
    const last = groups.at(-1);
    const same2 = last && ["action", "path", "class", "note"].every((key) => last.item[key] === item[key]);
    if (last && same2) last.count += 1;
    else groups.push({ item, count: 1 });
  }
  return groups;
}
var counted = (note, count) => count > 1 ? `${note} (${count} entries)` : note;
function showPlan(io, plan2) {
  const width = Math.max(...plan2.items.map((item) => item.path.length));
  io.out("");
  for (const { item, count } of grouped(plan2.items)) {
    const note = counted(item.note, count);
    io.out(`  ${WORDS[item.action].padEnd(7)} ${item.path.padEnd(width)}  ${item.class.padEnd(7)}  ${note}`);
  }
  io.out("");
  for (const [name, meaning] of Object.entries(LEGEND)) {
    if (plan2.items.some((item) => item.class === name)) io.out(`  ${name.padEnd(7)}  ${meaning}`);
  }
  io.out("");
}
function gateView(root, proposal) {
  const view = {
    source: "proposed",
    gates: proposal.gates,
    problem: null,
    note: proposal.gatesNote,
    workspace: proposal.workspace,
    workspaceNote: proposal.workspaceNote,
    approval: { state: "none", date: null, why: null }
  };
  let existing = null;
  try {
    existing = readProjectFile(root, CONFIG_PATH);
  } catch (error) {
    if (!(error instanceof UnsafePathError)) throw error;
    Object.assign(view, { source: "config", gates: null, workspace: null, note: null, workspaceNote: null });
    view.problem = `${CONFIG_PATH} cannot be read: ${error.why}.`;
  }
  if (existing) {
    Object.assign(view, { source: "config", note: null, workspaceNote: null });
    try {
      const config = parseConfig(existing.content.toString("utf8"));
      view.gates = config.gates;
      view.workspace = config.paths.workspace;
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      Object.assign(view, { gates: null, workspace: null, problem: error.message });
    }
  }
  try {
    const record3 = readApprovals(root).gates;
    if (record3) {
      const same2 = view.gates !== null && record3.hash === gatesHash(view.gates);
      view.approval = { state: same2 ? "same" : "differs", date: record3.date, why: null };
    }
  } catch (error) {
    if (!(error instanceof ApprovalsError || error instanceof UnsafePathError)) throw error;
    view.approval = { state: "unreadable", date: null, why: error.message };
  }
  return view;
}
function gateLines(gates) {
  const name = Math.max(...gates.map((gate2) => gate2.name.length));
  const command = Math.max(...gates.map((gate2) => gate2.command.length));
  return gates.map((gate2) => {
    const line2 = `${gate2.name.padEnd(name)}  ${gate2.command.padEnd(command)}  time limit ${gate2.timeoutMinutes} minutes`;
    return gate2.files === void 0 ? line2 : `${line2}; a story's tests: ${gate2.files}`;
  });
}
function approvalLine(view, route2) {
  const { state, date, why } = view.approval;
  if (state === "same") return `Approved on ${date}.`;
  if (state === "differs")
    return `They differ from the gates approved on ${date}. Run "doggo-stack gate approve" in a terminal to see how, and to approve them.`;
  if (state === "unreadable") return why ?? "";
  if (route2 === "yes")
    return 'With --yes they are written but not approved, because approving needs a person at a terminal. Run "doggo-stack gate approve" there.';
  if (route2 === "no-terminal")
    return 'This is not a terminal, so they are written but not approved. Run "doggo-stack gate approve" in a terminal.';
  return `Confirming this plan approves them. To change them later, edit ${CONFIG_PATH}, then run "doggo-stack gate approve" in a terminal.`;
}
function showGates(io, view, route2) {
  const own = view.source === "config" ? ` in ${CONFIG_PATH}` : "";
  if (view.gates === null) io.out(`  Gates: ${view.problem}`);
  else if (view.gates.length === 0) {
    io.out(`  Gates${own}: none.${view.note ? ` ${view.note}` : ""}`);
    io.out(`  To add one, put it under "gates" in ${CONFIG_PATH}, then run "doggo-stack gate approve" in a terminal.`);
  } else {
    io.out(`  Gates${own}, the checks every story must pass, in the order they run:`);
    for (const line2 of gateLines(view.gates)) io.out(`    ${line2}`);
    if (view.note) io.out(`  ${view.note}`);
    io.out(`  ${approvalLine(view, route2)}`);
  }
  if (view.workspace !== null) {
    io.out("");
    io.out(
      view.source === "config" ? `  Workspace: ${view.workspace}, as set in ${CONFIG_PATH}. Stories go in ${view.workspace}/stories, and memory in ${view.workspace}/memory.` : `  Workspace: ${view.workspace}. Stories go in ${view.workspace}/stories, and memory in ${view.workspace}/memory.`
    );
    if (view.workspaceNote) io.out(`  ${view.workspaceNote}`);
  }
  io.out("");
}

// src/core/run.ts
var RUN_PATH = `${LOCAL_DIR2}/run.json`;
var ARMED_BY_PATH = `${LOCAL_DIR2}/armed-by.json`;
var REFUSED_PATH = `${LOCAL_DIR2}/refused.jsonl`;
var EXITS = ["Done", "Blocked", "Waiting", "Budget"];
function exitOf(why) {
  if (why === "goal") return "Done";
  if (why === "commit") return "Waiting";
  return why === "minutes" || why === "stories" || why === "context" ? "Budget" : "Blocked";
}
function limitUse(loop2, settings, endedMs, files) {
  const changed = loop2.base && files ? changedCount(loop2.base, files) : 0;
  return [
    {
      setting: "loop.maxMinutes",
      used: Math.max(0, Math.floor((endedMs - Date.parse(loop2.armedAt)) / 6e4)),
      allowed: settings.maxMinutes
    },
    { setting: "loop.maxStoriesPerRun", used: loop2.done.length, allowed: settings.maxStoriesPerRun },
    {
      setting: "loop.maxGateRuns",
      used: Math.max(loop2.most.gateRuns, loop2.gateRuns),
      allowed: settings.maxGateRuns
    },
    {
      setting: "loop.maxFixAttempts",
      used: Math.max(loop2.most.fixAttempts, fixesUsed(loop2.failing)),
      allowed: settings.maxFixAttempts
    },
    {
      setting: "loop.maxChangedFiles",
      used: Math.max(loop2.most.changedFiles, changed),
      allowed: settings.maxChangedFiles
    }
  ];
}
var workedOn = (loop2) => [
  ...loop2.done,
  ...loop2.story && !loop2.done.includes(loop2.story) ? [loop2.story] : []
];
function runRecord(root, loop2, end, disarmedAt, files) {
  const texts = new Map(readLedger(root).stories.map((file) => [file.story.id, file.text]));
  return {
    mode: loop2.mode,
    goal: loop2.goal,
    armedAt: loop2.armedAt,
    endedAt: end.at,
    disarmedAt,
    exit: end.exit,
    why: end.why,
    done: loop2.done,
    limits: limitUse(loop2, readConfig(root).loop, Date.parse(end.at), files),
    assumptions: workedOn(loop2).flatMap(
      (story2) => loopAssumptions(texts.get(story2) ?? "").map((text2) => ({ story: story2, text: text2 }))
    ),
    refused: readRefused(root, loop2.armedAt)
  };
}
function readRefused(root, since) {
  let text2;
  try {
    text2 = readProjectFile(root, REFUSED_PATH)?.content.toString("utf8") ?? "";
  } catch (error) {
    if (error instanceof UnsafePathError) return [];
    throw error;
  }
  const refused = [];
  for (const line2 of text2.split("\n")) {
    try {
      const data = JSON.parse(line2);
      if (!isObject6(data) || !isTimestamp(data.at) || !isText(data.command) || !isText(data.reason)) continue;
      if (Date.parse(data.at) >= Date.parse(since))
        refused.push({ at: data.at, command: data.command, reason: data.reason });
    } catch {
    }
  }
  return refused;
}
var refusedLine = (refused) => `${JSON.stringify({ at: refused.at, command: refused.command, reason: refused.reason })}
`;
function armedFromSession(root, session) {
  const note = readRecord(root, ARMED_BY_PATH, (data) => {
    onlyKeys(data, ["schema", "session", "at"]);
    if (!isText(data.session) || !isTimestamp(data.at)) throw new Damaged("it names no session and time");
    return { session: data.session, at: data.at };
  });
  if (note.state !== "ok" || note.data.session !== session) return null;
  const loop2 = readLoop2(root);
  const run = loop2.state === "armed" ? null : readRun(root);
  const last = loop2.state === "armed" ? loop2.loop : run?.state === "ok" ? run.run : null;
  if (last?.mode !== "unattended" || Date.parse(last.armedAt) < Date.parse(note.data.at)) return null;
  return last.armedAt;
}
var armedByChange = (session, at) => ({
  path: ARMED_BY_PATH,
  content: recordText({ session, at })
});
function runChange(run) {
  return {
    path: RUN_PATH,
    content: recordText({
      mode: run.mode,
      goal: run.goal,
      armedAt: run.armedAt,
      endedAt: run.endedAt,
      disarmedAt: run.disarmedAt,
      exit: run.exit,
      why: run.why,
      done: run.done,
      limits: run.limits.map((limit) => ({ setting: limit.setting, used: limit.used, allowed: limit.allowed })),
      assumptions: run.assumptions.map((assumption) => ({ story: assumption.story, text: assumption.text })),
      refused: run.refused.map((refused) => ({ at: refused.at, command: refused.command, reason: refused.reason }))
    })
  };
}
var isCount2 = (value) => Number.isSafeInteger(value) && value >= 0;
var isText = (value) => typeof value === "string" && value.length > 0;
function readRun(root) {
  const read2 = readRecord(root, RUN_PATH, (data) => {
    onlyKeys(data, [
      "schema",
      "mode",
      "goal",
      "armedAt",
      "endedAt",
      "disarmedAt",
      "exit",
      "why",
      "done",
      "limits",
      "assumptions",
      "refused"
    ]);
    if (data.mode !== "hitl" && data.mode !== "unattended") throw new Damaged("its mode is not hitl or unattended");
    if (!isObject6(data.goal)) throw new Damaged("its goal is not a record");
    if (!isTimestamp(data.armedAt) || !isTimestamp(data.endedAt)) throw new Damaged("its times are not ISO timestamps");
    if (data.disarmedAt !== null && !isTimestamp(data.disarmedAt))
      throw new Damaged("when it was disarmed is not an ISO timestamp");
    if (!EXITS.includes(data.exit)) throw new Damaged("its end is not Done, Blocked, Waiting or Budget");
    if (!isText(data.why)) throw new Damaged("it gives no reason for its end");
    if (!Array.isArray(data.done) || !data.done.every((id) => typeof id === "string" && STORY_ID2.test(id)))
      throw new Damaged("its stories Done are not story ids");
    if (!Array.isArray(data.limits) || !data.limits.every(
      (limit) => isObject6(limit) && isText(limit.setting) && isCount2(limit.used) && isCount2(limit.allowed)
    ))
      throw new Damaged("its limits are not settings with what was used and allowed");
    if (!Array.isArray(data.assumptions) || !data.assumptions.every(
      (assumption) => isObject6(assumption) && STORY_ID2.test(String(assumption.story)) && isText(assumption.text)
    ))
      throw new Damaged("its assumptions do not each name a story");
    if (!Array.isArray(data.refused) || !data.refused.every(
      (refused) => isObject6(refused) && isTimestamp(refused.at) && isText(refused.command) && isText(refused.reason)
    ))
      throw new Damaged("its refusals do not each give a time, a command and a reason");
    return {
      mode: data.mode,
      goal: data.goal,
      armedAt: data.armedAt,
      endedAt: data.endedAt,
      disarmedAt: data.disarmedAt,
      exit: data.exit,
      why: data.why,
      done: data.done,
      limits: data.limits,
      assumptions: data.assumptions,
      refused: data.refused
    };
  });
  if (read2.state === "missing") return { state: "none" };
  return read2.state === "ok" ? { state: "ok", run: read2.data } : read2;
}

// src/cli/commands/loop.ts
var subcommands = { pause: loopPause };
function loop(args, io) {
  const [name, ...rest] = args;
  const names = Object.keys(subcommands).join(", ");
  if (name === void 0) throw new UsageError(`doggo-stack loop: say what to do. It takes: ${names}.`);
  const run = Object.hasOwn(subcommands, name) ? subcommands[name] : void 0;
  if (!run) throw new UsageError(`doggo-stack loop: unknown subcommand "${name}". It takes: ${names}.`);
  try {
    return run(rest, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`doggo-stack loop ${name}: ${error.message}`);
    return EXIT.failed;
  }
}
function blockerChange(root, loop2, why, reason, at) {
  if (why === "goal" || !blocksStory(why) || !loop2.story) return null;
  if (startedStory(root)?.story.id !== loop2.story) return null;
  const checkpoint = checkpointOf(root, loop2.story);
  return checkpoint.blocked ? null : checkpointChange({ ...checkpoint, blocked: limitBlocker(why, reason, at) });
}
function endChanges(root, loop2, why, reason, files = filesNow(root, loop2)) {
  const at = (/* @__PURE__ */ new Date()).toISOString();
  const blocker = blockerChange(root, loop2, why, reason, at);
  const ended2 = endLoop(loop2, why, reason, at);
  const run = runRecord(root, ended2, { exit: exitOf(why), why: reason, at }, null, files);
  return { writes: [loopChange(ended2), runChange(run), ...blocker ? [blocker] : []], blocked: blocker !== null };
}
var clip2 = (text2) => text2.length > BLOCKER_TEXT_MAX ? `${text2.slice(0, BLOCKER_TEXT_MAX - 3)}...` : text2;
function commitFailure(root, loop2) {
  if (!loop2.commit) return null;
  const check = checkCommit(root, loop2.commit, readConfig(root).paths.secrets);
  if (check.state !== "failed") return null;
  const why = clip2(`${sentence2(check.reason)}.`);
  const todo = clip2(check.todo);
  const checkpoint = checkpointOf(root, loop2.commit.story);
  const blocked = { reason: why, do: todo, at: (/* @__PURE__ */ new Date()).toISOString() };
  return { why, todo, blocker: checkpoint.blocked ? null : checkpointChange({ ...checkpoint, blocked }) };
}
function blockedNote(root, loop2) {
  if (!loop2.story || startedStory(root)?.story.id !== loop2.story) return null;
  if (!checkpointOf(root, loop2.story).blocked) return null;
  return `${loop2.story} is blocked for a person to look. Once that is done, a person unblocks it in a terminal with "doggo-stack story unblock ${loop2.story}".`;
}
function endedWhy(root, loop2, reason) {
  const blocked = blockedNote(root, loop2);
  return `the loop's run has ended. ${reason}` + (blocked ? ` ${blocked}` : "") + ` Disarm the loop with "${PAUSE_COMMAND}", then go on by hand or arm a new run.`;
}
var filesNow = (root, loop2) => loop2.base ? takeFingerprint(root).files : null;
function runGoesOn(root, label, options = {}) {
  const read2 = readLoop2(root);
  if (read2.state === "none") return null;
  if (read2.state === "unreadable")
    throw new LedgerError(
      `the loop's record, ${LOOP_PATH}, cannot be read (${read2.why}), so its limits cannot be counted. Remove it with "${PAUSE_COMMAND}", which disarms the loop.`
    );
  const armed = read2.loop;
  if (armed.ended) throw new LedgerError(endedWhy(root, armed, armed.ended.reason));
  const failure = commitFailure(root, armed);
  if (failure) {
    const at = (/* @__PURE__ */ new Date()).toISOString();
    const ended2 = endLoop(armed, "commit-check", failure.why, at);
    const run = runRecord(root, ended2, { exit: exitOf("commit-check"), why: failure.why, at }, null, null);
    applyTransaction(root, label, {
      writes: [loopChange(ended2), runChange(run), ...failure.blocker ? [failure.blocker] : []]
    });
    throw new LedgerError(
      endedWhy(root, armed, `${failure.why} ${armed.commit?.story} is blocked for a person to look. ${failure.todo}`)
    );
  }
  if (armed.commit && checkCommit(root, armed.commit, readConfig(root).paths.secrets).state === "due")
    throw new LedgerError(
      `${armed.commit.story} is Done, and its work is not committed yet, so nothing else goes on until it is: run the commit that "doggo-stack next" gives.`
    );
  const reached = limitReached(armed, readConfig(root).loop, Date.now(), filesNow(root, armed), options.gateRun);
  if (!reached) return armed;
  applyTransaction(root, label, { writes: endChanges(root, armed, reached.limit, reached.reason).writes });
  throw new LedgerError(endedWhy(root, armed, reached.reason));
}
function doneInLoop(root, id, files, fingerprint) {
  const read2 = readLoop2(root);
  if (read2.state !== "armed" || read2.loop.ended || read2.loop.story !== id) return { writes: [], note: null };
  const changed = read2.loop.base ? changedCount(read2.loop.base, files) : 0;
  const config = readConfig(root);
  const head = read2.loop.mode === "unattended" && config.policy.standing.commit ? headCommit(root) : null;
  const loop2 = {
    ...read2.loop,
    most: { ...read2.loop.most, changedFiles: Math.max(read2.loop.most.changedFiles, changed) },
    story: null,
    base: null,
    gateRuns: 0,
    failing: /* @__PURE__ */ new Map(),
    lastFailure: null,
    done: [...read2.loop.done, id],
    commit: head ? { story: id, head, fingerprint } : null
  };
  const goal = loop2.goal;
  const ledger = readLedger(root);
  const met = goal.kind === "story" ? goal.story === id : !ledger.broken && ledger.stories.every(
    (file) => file.story.feature !== goal.feature || file.story.id === id || file.story.status === "Done"
  );
  const at = (/* @__PURE__ */ new Date()).toISOString();
  const ending = (why, reason) => {
    const ended2 = endLoop(loop2, why, reason, at);
    return [loopChange(ended2), runChange(runRecord(root, ended2, { exit: exitOf(why), why: reason, at }, null, null))];
  };
  const commitNote = loop2.mode === "unattended" && !config.policy.standing.commit ? `${id} is Done, and its work is not committed. The commit authorisation, policy.standing.commit, is off, so an unattended run ends after each story is Done: a person commits the work, then arms the next run.` : null;
  if (met) {
    const reason = `The goal is met: ${goalText(goal)} is Done.${commitNote ? ` ${commitNote}` : ""}`;
    return {
      writes: ending("goal", reason),
      note: `${reason} The run has ended. Disarm the loop with "${PAUSE_COMMAND}".`
    };
  }
  if (commitNote)
    return {
      writes: ending("commit", commitNote),
      note: `${commitNote} The run has ended. Disarm the loop with "${PAUSE_COMMAND}".`
    };
  const reached = limitReached(loop2, config.loop, Date.now(), null);
  if (!reached) return { writes: [loopChange(loop2)], note: null };
  return {
    writes: ending(reached.limit, reached.reason),
    note: `A limit of the loop was reached. ${reached.reason} The run has ended. Disarm the loop with "${PAUSE_COMMAND}".`
  };
}
function pausedEnd(root, armed, at) {
  if (armed.story && startedStory(root)?.story.id === armed.story) {
    const blocked = checkpointOf(root, armed.story).blocked;
    if (blocked) return { exit: "Blocked", why: `${armed.story} is blocked: ${blocked.reason}`, at };
  }
  let action;
  try {
    action = route(routerState(root), armed.goal, armed.mode);
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    return {
      exit: "Waiting",
      why: `The loop was disarmed, and what comes next cannot be worked out: ${error.message}`,
      at
    };
  }
  if (action.action === "finished") return { exit: "Done", why: action.reason, at };
  if (action.who === "agent" && action.action !== "stop")
    return {
      exit: "Waiting",
      why: `The loop was disarmed before its run ended, with the agent's next action still to take: ${action.action}${action.story ? ` ${action.story}` : ""}.`,
      at
    };
  return { exit: "Waiting", why: action.reason, at };
}
var minutesSince = (at) => Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 6e4));
function loopPause(args, io) {
  parseFlags("loop pause", args, []);
  const root = projectRoot(io, "loop pause");
  if (!root) return EXIT.failed;
  return withProject(root, "loop pause", (recovered) => {
    reportRecovery(io, recovered);
    const read2 = readLoop2(root);
    if (read2.state === "none") {
      io.out("No loop is armed. Nothing to do.");
      return EXIT.ok;
    }
    if (read2.state === "unreadable") {
      applyTransaction(root, "loop pause", { removes: [LOOP_PATH] });
      io.out(`The loop's record could not be read (${read2.why}), and was removed. No loop is armed now.`);
      return EXIT.ok;
    }
    const armed = read2.loop;
    const files = filesNow(root, armed);
    const at = (/* @__PURE__ */ new Date()).toISOString();
    const failure = commitFailure(root, armed);
    const reached = armed.ended || failure ? null : limitReached(armed, readConfig(root).loop, Date.now(), files);
    const blocker = failure ? failure.blocker : reached && blockerChange(root, armed, reached.limit, reached.reason, at);
    const end = failure ? {
      exit: exitOf("commit-check"),
      why: failure.why,
      at: armed.ended?.why === "commit-check" ? armed.ended.at : at
    } : armed.ended ? { exit: exitOf(armed.ended.why), why: armed.ended.reason, at: armed.ended.at } : reached ? { exit: exitOf(reached.limit), why: reached.reason, at } : pausedEnd(root, armed, at);
    const run = runChange(runRecord(root, armed, end, at, files));
    applyTransaction(root, "loop pause", { writes: [...blocker ? [blocker] : [], run], removes: [LOOP_PATH] });
    for (const line2 of summary(armed, reached)) io.out(line2);
    const blocked = blockedNote(root, armed);
    if (blocked) io.out(blocked);
    if (failure) io.out(`${failure.why} ${armed.commit?.story} is blocked for a person to look. ${failure.todo}`);
    io.out(`The run ended ${end.exit}. Its record is in ${RUN_PATH}, until the next run is armed.`);
    return EXIT.ok;
  });
}
function summary(armed, reached) {
  const done = armed.done.length === 0 ? "no story" : armed.done.join(", ");
  const lines = [
    `Disarmed the loop ${describeLoop(armed)}.`,
    `It ran for ${minutesSince(armed.armedAt)} minutes, and closed ${done}.`
  ];
  const end = armed.ended ?? (reached && { why: reached.limit, reason: reached.reason });
  if (!end) lines.push("It had reached no limit.");
  else if (end.why === "goal") lines.push(`It ended with its goal met: ${goalText(armed.goal)}.`);
  else lines.push(`It ended at a limit. ${end.reason}`);
  return lines;
}

// src/cli/commands/gate.ts
var subcommands2 = { approve: gateApprove, baseline: gateBaseline };
async function gate(args, io) {
  const [name, ...rest] = args;
  const sub = name !== void 0 && Object.hasOwn(subcommands2, name) ? subcommands2[name] : void 0;
  if (name !== void 0 && !name.startsWith("-") && !sub)
    throw new UsageError(
      `doggo-stack gate: unknown subcommand "${name}". It takes: ${Object.keys(subcommands2).join(", ")}, or --red.`
    );
  const label = sub ? `gate ${name}` : "gate";
  try {
    return sub ? await sub(rest, io) : await gateRun(args, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`doggo-stack ${label}: ${error.message}`);
    return EXIT.failed;
  }
}
function gateDiff(before, after2) {
  const key = (gate2) => JSON.stringify([gate2.name, gate2.command, gate2.timeoutMinutes, gate2.files ?? null]);
  const a = before.map(key);
  const b = after2.map(key);
  const common = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i2 = a.length - 1; i2 >= 0; i2 -= 1) {
    for (let j2 = b.length - 1; j2 >= 0; j2 -= 1) {
      const row = common[i2];
      const below = common[i2 + 1];
      row[j2] = a[i2] === b[j2] ? (below[j2 + 1] ?? 0) + 1 : Math.max(below[j2] ?? 0, row[j2 + 1] ?? 0);
    }
  }
  const lines = gateLines([...before, ...after2]);
  const shown = (side, index) => lines[side === "before" ? index : before.length + index];
  const result = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      result.push(`    ${shown("after", j)}`);
      i += 1;
      j += 1;
    } else if (j >= b.length || i < a.length && (common[i + 1]?.[j] ?? 0) >= (common[i]?.[j + 1] ?? 0)) {
      result.push(`  - ${shown("before", i)}`);
      i += 1;
    } else {
      result.push(`  + ${shown("after", j)}`);
      j += 1;
    }
  }
  return result;
}
function gateApprove(args, io) {
  parseFlags("gate approve", args, []);
  const root = projectRoot(io, "gate approve");
  if (!root) return EXIT.failed;
  if (!readProjectFile(root, CONFIG_PATH)) {
    io.err(
      `doggo-stack gate approve: ${CONFIG_PATH} is missing. Run "doggo-stack init" to put it back, then try again.`
    );
    return EXIT.failed;
  }
  const { gates } = readConfig(root);
  if (gates.length === 0) {
    io.err(
      `doggo-stack gate approve: there are no gates in ${CONFIG_PATH} to approve. Add one under "gates", such as { "name": "test", "command": "npm test", "timeoutMinutes": 10 }, then run this again.`
    );
    return EXIT.failed;
  }
  let seen = null;
  let approved = null;
  let unreadable = null;
  try {
    const record3 = readApprovals(root);
    seen = record3.text;
    approved = record3.gates;
  } catch (error) {
    if (!(error instanceof ApprovalsError)) throw error;
    seen = readProjectFile(root, APPROVALS_PATH)?.content.toString("utf8") ?? null;
    unreadable = error.message;
  }
  const hash = gatesHash(gates);
  if (approved?.hash === hash) {
    io.out(`The gates in ${CONFIG_PATH} are approved already, since ${approved.date}. Nothing to do.`);
    return EXIT.ok;
  }
  if (approved) {
    io.out(`The gates in ${CONFIG_PATH} differ from the ones approved on ${approved.date}.`);
    io.out("Lines with - were approved and are gone or changed now. Lines with + are new, and not approved:");
  } else {
    if (unreadable) io.out(unreadable);
    io.out(`No gates are approved in this project yet. These are the gates in ${CONFIG_PATH}, in the order they run:`);
  }
  io.out("");
  for (const line2 of approved ? gateDiff(approved.gates, gates) : gateDiff([], gates)) io.out(line2);
  io.out("");
  if (needsPerson(io, "gate approve", "approving the gates", "gate approve")) return EXIT.failed;
  if (!saidYes(io.ask("Approve these gates? [y/N] "))) {
    io.out("Nothing was approved.");
    return EXIT.failed;
  }
  return withProject(root, "gate approve", (recovered) => {
    reportRecovery(io, recovered);
    if (gatesHash(readConfig(root).gates) !== hash) {
      io.err(
        'doggo-stack gate approve: the gates changed while they were on screen. Nothing was approved. Run "doggo-stack gate approve" again.'
      );
      return EXIT.failed;
    }
    const content = approvalsText({ hash, date: today(), gates });
    applyTransaction(root, "gate approve", { writes: [{ path: APPROVALS_PATH, content, expect: seen }] });
    io.out(`Approved. Stories can now be approved against these gates. Commit ${APPROVALS_PATH} with the config.`);
    return EXIT.ok;
  });
}
var STORY_TESTS = "story_tests";
var MINUTE_MS = Number(process.env.DOGGO_STACK_TEST_MINUTE_MS) > 0 ? Number(process.env.DOGGO_STACK_TEST_MINUTE_MS) : 6e4;
var minutes = (gate2) => gate2.timeoutMinutes * MINUTE_MS;
var progress = (io, text2) => {
  if (io.terminal) io.out(text2);
};
function checkRecord(check, command) {
  const run = check.run;
  return {
    name: check.name,
    command,
    result: check.result,
    exit: run?.exit ?? null,
    signal: run?.signal ?? null,
    timedOut: run?.timedOut ?? false,
    ms: run ? Math.round(run.ms) : null,
    log: check.log
  };
}
var logChanges = (root, story2, kind, checks) => {
  const writes = checks.flatMap(
    (check) => check.run && check.log ? [{ path: check.log, content: check.run.output }] : []
  );
  const removes = logsOf(root, story2, kind).filter((path) => !writes.some((write) => write.path === path));
  return { writes, removes };
};
function changedDuring(before, after2) {
  const paths = /* @__PURE__ */ new Set([...before.files.keys(), ...after2.files.keys()]);
  return [...paths].filter((path) => before.files.get(path) !== after2.files.get(path)).sort();
}
function changedNote(changed) {
  if (changed.length === 0) return [];
  const shown = changed.slice(0, 3).join(", ");
  const more = changed.length > 3 ? ` and ${changed.length - 3} more` : "";
  return [
    `The checks changed ${shown}${more}, so this result is out of date already. Make the checks leave files alone, then run the gate again.`
  ];
}
function filesGate(gates, story2) {
  const found = gates.find((gate2) => gate2.files !== void 0);
  if (!found)
    throw new LedgerError(
      `${story2.story.id} lists test files, and no gate in ${CONFIG_PATH} says how to run some test files. Add "files" to the test gate, such as "files": "npm test {files}", then approve the gates with "doggo-stack gate approve".`
    );
  return found;
}
function baselineNow(root, gates) {
  const read2 = readEvidence(root, null, "baseline", { fingerprint: "", gates, spec: null });
  if (read2.state === "missing") return { failing: /* @__PURE__ */ new Set(), note: null };
  const again = 'Take it again in a terminal with "doggo-stack gate baseline".';
  if (read2.state === "unreadable")
    return { failing: /* @__PURE__ */ new Set(), note: `The baseline cannot be read (${read2.why}), so it is not used. ${again}` };
  if (read2.state === "stale" && read2.changed.includes("gates"))
    return { failing: /* @__PURE__ */ new Set(), note: `The baseline was taken with other gates, so it is not used. ${again}` };
  const failing = read2.evidence.detail.failing;
  if (!Array.isArray(failing) || !failing.every((name) => typeof name === "string"))
    return { failing: /* @__PURE__ */ new Set(), note: `The baseline does not list its failing checks, so it is not used. ${again}` };
  return { failing: new Set(failing), note: null };
}
function approvalNote(root, hash) {
  let approved = null;
  try {
    approved = readApprovals(root).gates?.hash ?? null;
  } catch (error) {
    if (!(error instanceof ApprovalsError)) throw error;
  }
  if (approved === hash) return [];
  return [
    'These gates are not approved, so this result cannot close a story. Approve them in a terminal with "doggo-stack gate approve".'
  ];
}
function countInLoop(root, story2, seen) {
  const read2 = readLoop2(root);
  if (read2.state !== "armed" || read2.loop.ended || story2 === null) return { writes: [], note: null };
  const { loop: loop2, repeated } = countGateRun(read2.loop, seen);
  const failed = seen?.checks.find((check) => check.result === "fail")?.name;
  const reached = repeated && failed ? { limit: "stall", reason: stallReason(loop2, failed) } : limitReached(loop2, readConfig(root).loop, Date.now(), null);
  if (!reached) return { writes: [loopChange(loop2)], note: null };
  const { writes, blocked: blocking } = endChanges(root, loop2, reached.limit, reached.reason);
  const blocked = blocking || checkpointOf(root, story2).blocked !== null;
  const note = `A limit of the loop was reached. ${reached.reason} The run has ended` + (blocked && blocksStory(reached.limit) ? `, and ${story2} is blocked for a person to look` : "") + `. Disarm the loop with "${PAUSE_COMMAND}".`;
  return { writes, note };
}
function record(root, command, evidence, checks, after2, seen) {
  const logs = logChanges(root, evidence.story, evidence.kind, checks);
  return withProject(root, command, () => {
    const loop2 = seen === void 0 ? { writes: [], note: null } : countInLoop(root, evidence.story, seen);
    applyTransaction(root, command, {
      writes: [evidenceChange(evidence), ...logs.writes, after2.cache, ...loop2.writes],
      removes: logs.removes
    });
    return loop2.note;
  });
}
var gateSeen = (checks) => {
  const failed = checks.find((check) => check.result === "fail");
  return {
    checks: checks.map((check) => ({ name: check.name, result: check.result })),
    failure: failed ? failureSignature(failed.name, failed.run) : null
  };
};
var interruptedRun = (io, checks) => {
  if (!checks.some((check) => check.run?.interrupted)) return false;
  io.err("doggo-stack gate: interrupted. The checks were stopped, and nothing was recorded.");
  return true;
};
async function gateRun(args, io) {
  const flags = parseFlags("gate", args, ["--red"]);
  const label = flags.has("--red") ? "gate --red" : "gate";
  const root = projectRoot(io, label);
  if (!root) return EXIT.failed;
  withProject(root, label, () => runGoesOn(root, label, { gateRun: true }));
  if (flags.has("--red")) return gateRed(root, io);
  const { gates } = readConfig(root);
  const started = startedStory(root);
  const scope = started?.story.id ?? null;
  const subject = scope ?? "the project";
  const hash = gatesHash(gates);
  const bindings = (fingerprint) => ({
    fingerprint,
    gates: hash,
    spec: started ? specHash(started.story) : null
  });
  if (gates.length === 0) {
    const now = takeFingerprint(root);
    const evidence2 = {
      kind: "gate",
      story: scope,
      bindings: bindings(now.fingerprint),
      outcome: "not-run",
      at: (/* @__PURE__ */ new Date()).toISOString(),
      detail: { checks: [] }
    };
    record(root, "gate", evidence2, [], now);
    io.out(`Gate not run for ${subject}: no checks are set in ${CONFIG_PATH}, so nothing here can count as a pass.`);
    io.out(`Add the project's checks under "gates", then approve them with "doggo-stack gate approve".`);
    return EXIT.failed;
  }
  const storyTests = started && started.story.tests.length > 0 ? started : null;
  const testsGate = storyTests ? filesGate(gates, storyTests) : null;
  const before = takeFingerprint(root);
  const baseline = baselineNow(root, hash);
  const checks = [];
  const commands2 = [];
  let stopped = false;
  if (storyTests && testsGate) {
    const command = filesCommand(testsGate.files, storyTests.story.tests);
    progress(io, `Running ${storyTests.story.id}'s tests...`);
    const run = await runCheck(root, command, minutes(testsGate));
    const ok = passed(run);
    checks.push({
      name: "story tests",
      result: ok ? "pass" : "fail",
      run,
      timeoutMinutes: testsGate.timeoutMinutes,
      log: logPath(scope, "gate", STORY_TESTS)
    });
    commands2.push(command);
    stopped = !ok;
  }
  for (const gate2 of gates) {
    commands2.push(gate2.command);
    if (stopped) {
      checks.push({ name: gate2.name, result: "not-run", run: null, timeoutMinutes: gate2.timeoutMinutes, log: null });
      continue;
    }
    progress(io, `Running ${gate2.name}...`);
    const run = await runCheck(root, gate2.command, minutes(gate2));
    const result = passed(run) ? "pass" : baseline.failing.has(gate2.name) && !run.interrupted ? "baseline" : "fail";
    checks.push({
      name: gate2.name,
      result,
      run,
      timeoutMinutes: gate2.timeoutMinutes,
      log: logPath(scope, "gate", gate2.name)
    });
    stopped = result === "fail";
  }
  if (interruptedRun(io, checks)) return EXIT.failed;
  const after2 = takeFingerprint(root);
  const changed = changedDuring(before, after2);
  const outcome = checks.some((check) => check.result === "fail") ? "fail" : "pass";
  const evidence = {
    kind: "gate",
    story: scope,
    bindings: bindings(before.fingerprint),
    outcome,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    detail: {
      checks: checks.map((check, index) => checkRecord(check, commands2[index])),
      changedDuringRun: changed,
      // The story's test files this gate ran, so that Done can tell when the list grew afterwards (S-015).
      storyTests: storyTests ? storyTests.story.tests : []
    }
  };
  const loopNote = record(root, "gate", evidence, checks, after2, gateSeen(checks));
  const counts = ["pass", "fail", "baseline", "not-run"].map((result) => [result, checks.filter((check) => check.result === result).length]).filter(([, count]) => count > 0).map(
    ([result, count]) => `${count} ${{ pass: "passed", fail: "failed", baseline: "failed as in the baseline", "not-run": "not run" }[result]}`
  );
  const notes = [];
  const inBaseline = checks.filter((check) => check.result === "baseline").map((check) => check.name);
  if (inBaseline.length > 0)
    notes.push(
      `${inBaseline.join(", ")} failed as in the baseline, which does not stop the gate. A new failure inside a check that already fails cannot be seen, because only exit codes are read.`
    );
  if (baseline.note && checks.some((check) => check.result === "fail")) notes.push(baseline.note);
  notes.push(...changedNote(changed), ...approvalNote(root, hash));
  if (loopNote) notes.push(loopNote);
  const summary2 = {
    headline: `Gate ${outcome === "pass" ? "passed" : "failed"} for ${subject}. ${checks.length === 1 ? "1 check" : `${checks.length} checks`}: ${counts.join(", ")}.`,
    checks,
    notes
  };
  for (const line2 of renderSummary(summary2)) io.out(line2);
  return outcome === "pass" ? EXIT.ok : EXIT.failed;
}
var RED_TYPES2 = ["feature", "fix"];
async function gateRed(root, io) {
  const started = startedStory(root);
  if (!started)
    throw new LedgerError(
      'no story is started, so there are no tests to see fail. Start one with "doggo-stack story start <id>".'
    );
  const { id, type, tests } = started.story;
  if (!RED_TYPES2.includes(type)) {
    io.out(
      `${id} is a ${type}, and only a feature or a fix must show its tests failing first (TD-27). Nothing was run.`
    );
    return EXIT.ok;
  }
  if (tests.length === 0)
    throw new LedgerError(
      `${id} lists no test files, so there is nothing to see fail. Name them in its "tests" field.`
    );
  for (const test of tests)
    if (!readProjectFile(root, test))
      throw new LedgerError(`${test}, which ${id} lists, does not exist. Write the test first, then run this again.`);
  const { gates } = readConfig(root);
  const testsGate = filesGate(gates, started);
  const command = filesCommand(testsGate.files, tests);
  const before = takeFingerprint(root);
  progress(io, `Running ${id}'s tests, which should fail...`);
  const run = await runCheck(root, command, minutes(testsGate));
  const check = {
    name: "story tests",
    result: passed(run) ? "pass" : "fail",
    run,
    timeoutMinutes: testsGate.timeoutMinutes,
    log: logPath(id, "red", STORY_TESTS)
  };
  if (interruptedRun(io, [check])) return EXIT.failed;
  const failedForReal = run.exit !== null && run.exit !== 0 && run.exit !== 126 && run.exit !== 127 && !run.timedOut && run.error === null;
  const after2 = takeFingerprint(root);
  const changed = changedDuring(before, after2);
  const bindings = { fingerprint: before.fingerprint, gates: gatesHash(gates), spec: specHash(started.story) };
  const earlier = readEvidence(root, id, "red", bindings);
  if (!failedForReal && earlier.state !== "missing" && earlier.state !== "unreadable" && earlier.evidence.outcome === "pass" && (earlier.state === "current" || earlier.changed.every((name) => name === "fingerprint"))) {
    const now = passed(run) ? "pass now, which is green" : howItEnded(check);
    const loopNote2 = withProject(root, "gate --red", () => {
      const loop2 = countInLoop(root, id, null);
      if (loop2.writes.length > 0) applyTransaction(root, "gate --red", { writes: loop2.writes });
      return loop2.note;
    });
    io.out(`Red was seen for ${id} on ${earlier.evidence.at}, and that record is kept. Its tests ${now}.`);
    if (loopNote2) io.out(loopNote2);
    return passed(run) ? EXIT.ok : EXIT.failed;
  }
  const evidence = {
    kind: "red",
    story: id,
    bindings,
    outcome: failedForReal ? "pass" : "fail",
    at: (/* @__PURE__ */ new Date()).toISOString(),
    detail: { seen: failedForReal, files: tests, ...checkRecord(check, command), changedDuringRun: changed }
  };
  const loopNote = record(root, "gate --red", evidence, [check], after2, null);
  const ended2 = howItEnded(check);
  const headline = failedForReal ? `Red seen for ${id}: its tests failed (${ended2}), as they should before the code is written.` : passed(run) ? `Red not seen for ${id}: its tests passed. A test must fail before the code that makes it pass is written (TD-27).` : `Red not seen for ${id}: its tests ${ended2}, which is not a test failing.`;
  const notes = [...changedNote(changed), ...loopNote ? [loopNote] : []];
  for (const line2 of renderSummary({ headline, checks: [check], notes })) io.out(line2);
  return failedForReal ? EXIT.ok : EXIT.failed;
}
async function gateBaseline(args, io) {
  parseFlags("gate baseline", args, []);
  const root = projectRoot(io, "gate baseline");
  if (!root) return EXIT.failed;
  if (needsPerson(io, "gate baseline", "recording a baseline", "gate baseline", "Nothing was run or recorded."))
    return EXIT.failed;
  const started = startedStory(root);
  if (started)
    throw new LedgerError(
      `${started.story.id} is started. The baseline is what fails before any story starts, so it is taken with no story started.`
    );
  const { gates } = readConfig(root);
  if (gates.length === 0)
    throw new LedgerError(`there are no gates in ${CONFIG_PATH}, so there is nothing to take a baseline of.`);
  const hash = gatesHash(gates);
  const before = takeFingerprint(root);
  const checks = [];
  for (const gate2 of gates) {
    io.out(`Running ${gate2.name}...`);
    const run = await runCheck(root, gate2.command, minutes(gate2));
    checks.push({
      name: gate2.name,
      result: passed(run) ? "pass" : "fail",
      run,
      timeoutMinutes: gate2.timeoutMinutes,
      log: logPath(null, "baseline", gate2.name)
    });
  }
  if (interruptedRun(io, checks)) return EXIT.failed;
  const after2 = takeFingerprint(root);
  const failing = checks.filter((check) => check.result === "fail").map((check) => check.name);
  io.out("");
  for (const check of checks) io.out(`  ${check.result.padEnd(4)}  ${check.name}  ${howItEnded(check)}`);
  io.out("");
  for (const line2 of changedNote(changedDuring(before, after2))) io.out(line2);
  const question = failing.length === 0 ? "Every check passes. Record that as the baseline, so that each must keep passing? [y/N] " : `Record ${failing.join(", ")} as failing before any story starts? A check in the baseline may keep failing without stopping a story, and every other check must pass. [y/N] `;
  if (!saidYes(io.ask(question))) {
    io.out("Nothing was recorded.");
    return EXIT.failed;
  }
  if (gatesHash(readConfig(root).gates) !== hash) {
    io.err(
      'doggo-stack gate baseline: the gates changed while the checks ran. Nothing was recorded. Run "doggo-stack gate baseline" again.'
    );
    return EXIT.failed;
  }
  const evidence = {
    kind: "baseline",
    story: null,
    bindings: { fingerprint: before.fingerprint, gates: hash, spec: null },
    outcome: failing.length === 0 ? "pass" : "fail",
    at: (/* @__PURE__ */ new Date()).toISOString(),
    detail: { failing, checks: checks.map((check, index) => checkRecord(check, gates[index]?.command ?? "")) }
  };
  record(root, "gate baseline", evidence, checks, after2);
  io.out(
    failing.length === 0 ? "Recorded: every check passes before any story starts." : `Recorded: ${failing.join(", ")} failing before any story starts.`
  );
  return EXIT.ok;
}

// src/cli/commands/handoff.ts
var CONTEXT_END = "The context budget was reached: the agent saved a handoff note, and the next session carries on from it.";
var LABEL = "doggo-stack handoff";
var EXAMPLE = 'doggo-stack handoff --step "<what is in progress>" --first "<the first thing to do>"';
function part(values, option) {
  const value = values.get(option)?.[0];
  if (value === void 0) return null;
  const text2 = value.replace(/\r\n?/g, "\n").trim();
  if (text2 === "") throw new UsageError(`${LABEL}: ${option} is empty. Leave it out, or say what it is.`);
  return text2;
}
function handoff(args, io) {
  const { values, words } = readOptions(LABEL, args, { options: ["--step", "--learned", "--first"] });
  if (words.length > 0)
    throw new UsageError(`${LABEL}: it takes only options, and was given ${words.join(", ")}. For example: ${EXAMPLE}`);
  const step = part(values, "--step");
  const first = part(values, "--first");
  if (step === null || first === null)
    throw new UsageError(`${LABEL}: say what is in progress and the first thing to do, for example: ${EXAMPLE}`);
  const text2 = handoffText({ step, learned: part(values, "--learned"), first }, (/* @__PURE__ */ new Date()).toISOString());
  if (text2.length > HANDOFF_LIMIT)
    throw new UsageError(
      `${LABEL}: the note is ${text2.length} characters, over its limit of ${HANDOFF_LIMIT}. Point to files rather than copy them, and keep only what the files do not say.`
    );
  const root = projectRoot(io, "handoff");
  if (!root) return EXIT.failed;
  return withProject(root, "handoff", (recovered) => {
    reportRecovery(io, recovered);
    const earlier = readProjectFile(root, HANDOFF_PATH) !== null;
    const read2 = readLoop2(root);
    const ending = read2.state === "armed" && read2.loop.mode === "unattended" && !read2.loop.ended ? endChanges(root, read2.loop, "context", CONTEXT_END).writes : [];
    applyTransaction(root, "handoff", { writes: [{ path: HANDOFF_PATH, content: text2 }, ...ending] });
    io.out(
      `Saved the handoff note in ${HANDOFF_PATH}. The next session's digest shows it once.` + (earlier ? " It replaces the earlier note." : "")
    );
    if (ending.length > 0)
      io.out(
        `${CONTEXT_END} The unattended run has ended there, as Budget: "doggo-stack next" says what is left, then disarm the loop with "${PAUSE_COMMAND}".`
      );
    return EXIT.ok;
  });
}

// src/cli/commands/hook.ts
import { existsSync as existsSync6, readFileSync as readFileSync9 } from "node:fs";
import { dirname as dirname2, join as join11 } from "node:path";

// src/core/stop.ts
var STOP_REASON_TOKENS = 100;
var ENDS = /* @__PURE__ */ new Set(["stop", "finished", "wait"]);
function asksPerson(message) {
  const end = message.trim().replace(/[\s*_`"')\]]+$/, "");
  return end.endsWith("?");
}
function holdReason(action, mode, lastMessage) {
  if (action.who === "person" || ENDS.has(action.action)) return null;
  if (mode === "hitl" && (lastMessage === null || asksPerson(lastMessage))) return null;
  const subject = action.story ? ` ${action.story}` : "";
  const head = `The armed loop has an action left: ${action.action}${subject}.`;
  const run = action.command ? ` Run: ${action.command}` : "";
  const tail = mode === "hitl" ? " Ask the person before you go on, and end your message with the question." : ` Take it, then ask doggo-stack next again. To end the run instead: ${PAUSE_COMMAND}.`;
  const budget = STOP_REASON_TOKENS * 3;
  const fixed = `${head}${run}${tail}`;
  const room = budget - fixed.length - 2;
  let todo = room > 20 ? action.do : "";
  if (todo.length > room) todo = `${todo.slice(0, Math.max(0, room - 3)).replace(/\s+\S*$/, "")}...`;
  const reason = todo ? `${head} ${todo}${run}${tail}` : fixed;
  return estimateTokens(reason) <= STOP_REASON_TOKENS ? reason : fixed.slice(0, budget);
}

// src/core/board.ts
var STEP_PHASE = {
  red: "red",
  "gate-unapproved": "gate",
  "gate-not-run": "gate",
  "gate-missing": "build",
  "gate-stale": "gate",
  "gate-failed": "fix",
  verify: "verify",
  review: "review",
  "review-findings": "fix",
  signoff: "signoff"
};
function readBoard(root, state) {
  const quiet = state.interrupted !== null || state.started !== null || state.broken || state.damaged;
  const projectGate = quiet ? { state: "missing" } : readEvidence(root, null, "gate", bindingsNow(root, takeFingerprint(root).fingerprint, null));
  const lastRun = state.loop.state === "none" ? readRun(root) : { state: "none" };
  return { state, projectGate, lastRun };
}
var byNumber = (a, b) => Number(a.story.id.slice(2)) - Number(b.story.id.slice(2));
function needFor(entry, phase) {
  const { id, status: status2 } = entry.story;
  if (status2 === "Done") return null;
  if (entry.blocker)
    return {
      action: "unblock",
      story: id,
      do: `It is blocked: ${entry.blocker.reason} What to do: ${entry.blocker.do} Then unblock it.`,
      command: `doggo-stack story unblock ${id}`
    };
  if (status2 === "Draft")
    return {
      action: "approve",
      story: id,
      do: "Read its criteria and approve them.",
      command: `doggo-stack story approve ${id}`
    };
  if (entry.approval.state !== "current")
    return {
      action: "approve",
      story: id,
      do: "Its approval is out of date. Read its criteria and approve them again.",
      command: `doggo-stack story approve ${id}`
    };
  if (phase === "signoff")
    return {
      action: "signoff",
      story: id,
      do: "Check each manual criterion, and any changes listed, and sign off.",
      command: `doggo-stack story signoff ${id}`
    };
  return null;
}
function progressOf(feature, stories) {
  const byPoints = stories.length > 0 && stories.every((story2) => story2.points !== null);
  const weight = (story2) => byPoints ? story2.points : 1;
  const sum = (list) => list.reduce((total, story2) => total + weight(story2), 0);
  return {
    feature,
    done: sum(stories.filter((story2) => story2.status === "Done")),
    total: sum(stories),
    by: byPoints ? "points" : "stories"
  };
}
function board(input, goal, mode) {
  const { state } = input;
  const rows = [...state.stories].sort(byNumber).map((entry) => {
    const { story: story2 } = entry;
    const started = state.started?.id === story2.id;
    let phase;
    if (story2.status === "Done") phase = "done";
    else if (story2.status === "Draft") phase = "draft";
    else if (started && state.started) {
      const problems = judgeDone(state.started.done).problems;
      const step = STEPS.find((candidate) => problems.some((problem) => problem.step === candidate));
      phase = step ? STEP_PHASE[step] : "close";
    } else phase = "approved";
    return { story: story2, phase, started, blocked: entry.blocker, needs: needFor(entry, phase) };
  });
  const needs = [];
  if (state.gates.count > 0 && !state.gates.approved)
    needs.push({
      action: "approve-gates",
      story: null,
      do: "The gates are not the ones a person approved. Read how they differ, and approve them.",
      command: "doggo-stack gate approve"
    });
  if (state.damaged) needs.push({ action: "repair", story: null, do: sentence2(state.damaged), command: null });
  for (const row of rows) if (row.needs) needs.push(row.needs);
  const stories = rows.map((row) => row.story);
  const features = [...new Set(stories.flatMap((story2) => story2.feature ? [story2.feature] : []))].sort();
  return {
    rows,
    needs,
    progress: {
      project: progressOf(null, stories),
      features: features.map(
        (name) => progressOf(
          name,
          stories.filter((story2) => story2.feature === name)
        )
      )
    },
    next: route(state, goal, mode),
    mode,
    goal,
    loop: state.loop,
    lastGate: state.started ? state.started.done.gate : input.projectGate,
    broken: state.broken,
    lastRun: input.lastRun ?? { state: "none" }
  };
}

// src/cli/commands/next.ts
var NEXT_SCHEMA = 1;
var LABEL2 = "doggo-stack next";
var FEATURE3 = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function nextArgs(args) {
  const result = { json: false, mode: null, goal: null };
  const given = /* @__PURE__ */ new Set();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const equals = arg.indexOf("=");
    const name = arg.startsWith("--") && equals >= 0 ? arg.slice(0, equals) : arg;
    if (!["--json", "--mode", "--feature", "--story"].includes(name))
      throw new UsageError(`${LABEL2}: unknown option "${arg}". It takes: --json, --mode, --feature, --story.`);
    if (given.has(name)) throw new UsageError(`${LABEL2}: ${name} is given twice.`);
    given.add(name);
    if (name === "--json") {
      if (equals >= 0) throw new UsageError(`${LABEL2}: --json takes no value.`);
      result.json = true;
      continue;
    }
    const value = equals >= 0 ? arg.slice(equals + 1) : args[++index];
    if (value === void 0) throw new UsageError(`${LABEL2}: ${name} needs a value after it.`);
    if (name === "--mode") {
      if (value !== "hitl" && value !== "unattended")
        throw new UsageError(`${LABEL2}: --mode is hitl or unattended, and was given "${value}".`);
      result.mode = value;
    } else if (name === "--feature") {
      if (!FEATURE3.test(value))
        throw new UsageError(`${LABEL2}: "${value}" is not a feature name: lower case letters, digits and dashes.`);
      result.goal = { kind: "feature", feature: value };
    } else {
      if (!STORY_ID3.test(value))
        throw new UsageError(`${LABEL2}: "${value}" is not a story id. A story id is S- and a number, such as S-001.`);
      result.goal = { kind: "story", story: value };
    }
  }
  if (given.has("--feature") && given.has("--story"))
    throw new UsageError(`${LABEL2}: the goal is one story or one feature: give --story or --feature, not both.`);
  return result;
}
function nextJson(action, goal, mode) {
  return {
    schema: NEXT_SCHEMA,
    action: action.action,
    who: action.who,
    story: action.story,
    reason: action.reason,
    do: action.do,
    command: action.command,
    waitingFor: action.waitingFor,
    mode,
    goal: {
      kind: goal.kind,
      name: goal.kind === "story" ? goal.story : goal.kind === "feature" ? goal.feature : null
    }
  };
}
function nextText(action) {
  const subject = action.story ? ` ${action.story}` : "";
  const title = action.action === "wait" ? `wait${action.waitingFor ? `, for a person to ${action.waitingFor}${subject}` : subject}` : `${action.action}${subject}`;
  const lines = [
    `Next: ${title}`,
    `Who: ${action.who === "agent" ? "the agent" : "a person"}`,
    `Why: ${action.reason}`,
    `Do: ${action.do}`
  ];
  if (action.command) lines.push(`Run: ${action.command}`);
  return lines;
}
function next(args, io) {
  const given = nextArgs(args);
  const found = findProject(io, "next");
  if (!found) return EXIT.failed;
  const state = routerState(found.root);
  const armed = state.loop.state === "armed" ? state.loop : null;
  const mode = given.mode ?? armed?.mode ?? "hitl";
  const goal = given.goal ?? armed?.goal ?? { kind: "project" };
  const { json } = given;
  const action = route(state, goal, mode);
  if (json) io.out(JSON.stringify(nextJson(action, goal, mode), null, 2));
  else for (const line2 of nextText(action)) io.out(line2);
  return EXIT.ok;
}

// src/cli/commands/status.ts
var STATUS_SCHEMA = 1;
var BRIEF_TOKENS = GATE_SUMMARY_TOKENS;
var LABEL3 = "doggo-stack status";
function statusArgs(args) {
  const given = /* @__PURE__ */ new Set();
  for (const arg of args) {
    if (arg !== "--brief" && arg !== "--json") {
      const name = arg.split("=")[0];
      if (name === "--brief" || name === "--json") throw new UsageError(`${LABEL3}: ${name} takes no value.`);
      throw new UsageError(`${LABEL3}: unknown option "${arg}". It takes: --brief, --json.`);
    }
    if (given.has(arg)) throw new UsageError(`${LABEL3}: ${arg} is given twice.`);
    given.add(arg);
  }
  if (given.size === 2) throw new UsageError(`${LABEL3}: give --brief or --json, not both.`);
  return { brief: given.has("--brief"), json: given.has("--json") };
}
var goalName = (goal) => goal.kind === "story" ? goal.story : goal.kind === "feature" ? goal.feature : null;
var clip3 = (text2, most) => text2.length > most ? `${text2.slice(0, most - 3)}...` : text2;
var percent = (progress2) => progress2.total === 0 ? 0 : Math.floor(progress2.done / progress2.total * 100);
function progressText(progress2) {
  const unit = progress2.by === "points" ? progress2.total === 1 ? "point" : "points" : progress2.total === 1 ? "story" : "stories";
  return `${progress2.done} of ${progress2.total} ${unit} Done (${percent(progress2)}%)`;
}
var ended = (text2) => text2.endsWith(".") ? text2 : `${text2}.`;
function lastRunText(last) {
  if (last.state === "none") return "";
  if (last.state === "unreadable") return `. The last run's record, ${RUN_PATH}, cannot be read (${last.why})`;
  const why = last.run.why.endsWith(".") ? last.run.why : `${last.run.why}.`;
  return `. The last run ended ${last.run.exit} at ${last.run.endedAt}: ${why} Its record is in ${RUN_PATH}`;
}
var needText = (need) => `${need.story ? `${need.story}: ` : ""}${need.do}${need.command ? ` Run: ${need.command}` : ""}`;
function gateText(read2) {
  if (read2.state === "missing") return "not run yet";
  if (read2.state === "unreadable") return `its record cannot be read (${read2.why})`;
  const { outcome, at, detail } = read2.evidence;
  const checks = Array.isArray(detail.checks) ? detail.checks : [];
  const failed = checks.find((check) => check.result === "fail")?.name;
  const said = outcome === "pass" ? "passed" : outcome === "not-run" ? "ran no checks" : `failed${typeof failed === "string" ? ` at ${failed}` : ""}`;
  const freshness = read2.state === "current" ? "on the code as it is" : "on code that has changed since";
  return `${said}, ${freshness}, at ${at}`;
}
function loopText(loop2, last = { state: "none" }) {
  if (loop2.state === "none") return `none armed${lastRunText(last)}`;
  if (loop2.state === "unreadable") return `its record cannot be read (${loop2.why})`;
  const on = loop2.story ? `, on ${loop2.story}` : "";
  const stopped = loop2.stopped ? `. Stopped: ${loop2.stopped.reason}` : "";
  return `armed in ${loop2.mode} mode, with the goal ${goalText(loop2.goal)}${on}${stopped}`;
}
var nextLine = (next2) => `Next: ${next2.action}${next2.story ? ` ${next2.story}` : ""}, by ${next2.who === "agent" ? "the agent" : "a person"}.${next2.command ? ` Run: ${next2.command}` : ""}`;
function rowLine(row, widths) {
  const { id, title, feature } = row.story;
  const marks = [row.started ? "started" : "", row.blocked ? "BLOCKED" : "", row.needs ? "needs you" : ""].filter(Boolean).join(", ");
  const cells2 = [id.padEnd(widths.id), row.phase.padEnd(8), clip3(title, 48).padEnd(widths.title)];
  if (widths.feature > 0) cells2.push((feature ?? "").padEnd(widths.feature));
  return `  ${[...cells2, marks].join("  ")}`.trimEnd();
}
function boardText(view) {
  const lines = [];
  const done = view.rows.filter((row) => row.phase === "done").length;
  lines.push(
    view.rows.length === 0 ? "No stories yet." : `${view.rows.length} ${view.rows.length === 1 ? "story" : "stories"}, ${done} Done.`
  );
  if (view.broken) lines.push(`A story file does not read, so it is not counted: ${view.broken.why}`);
  if (view.rows.length > 0) {
    const widest = (cell2) => Math.max(...view.rows.map((row) => cell2(row).length));
    const widths = {
      id: widest((row) => row.story.id),
      title: widest((row) => clip3(row.story.title, 48)),
      feature: widest((row) => row.story.feature ?? "")
    };
    lines.push("");
    for (const row of view.rows) lines.push(rowLine(row, widths));
  }
  lines.push("", view.needs.length === 0 ? "Nothing needs you now." : "Needs you:");
  for (const need of view.needs) lines.push(`  - ${needText(need)}`);
  if (view.rows.length > 0) {
    lines.push("", "Progress:");
    const scopes = [...view.progress.features, view.progress.project];
    const width = Math.max(...scopes.map((scope) => (scope.feature ?? "project").length));
    for (const scope of scopes) lines.push(`  ${(scope.feature ?? "project").padEnd(width)}  ${progressText(scope)}`);
  }
  lines.push("", `Loop: ${ended(loopText(view.loop, view.lastRun))}`, nextLine(view.next));
  return lines;
}
function briefText(view, budget = BRIEF_TOKENS) {
  for (let most = 240; ; most = Math.floor(most / 2)) {
    const lines = briefLines(view, most);
    if (estimateTokens(lines.join("\n")) <= budget || most <= 10) return lines;
  }
}
function briefLines(view, most) {
  const active = view.rows.find((row) => row.started);
  const lines = [
    active ? `Active: ${active.story.id}, phase ${active.phase}: ${clip3(active.story.title, most)}` : "Active: no story is started."
  ];
  if (active?.blocked)
    lines.push(`Blocked: ${clip3(active.blocked.reason, most)} What to do: ${clip3(active.blocked.do, most)}`);
  lines.push(`${active ? "Last gate" : "Last gate outside a story"}: ${ended(clip3(gateText(view.lastGate), most))}`);
  if (view.loop.state !== "none") lines.push(`Loop: ${ended(clip3(loopText(view.loop), most))}`);
  const next2 = view.next;
  lines.push(
    `Next: ${next2.action}${next2.story ? ` ${next2.story}` : ""}, by ${next2.who === "agent" ? "the agent" : "a person"}: ${clip3(next2.reason, most)}` + (next2.command ? ` Run: ${clip3(next2.command, most)}` : "")
  );
  const others = view.needs.filter((need) => need.story !== active?.story.id || need.action !== "unblock");
  if (others.length > 0)
    lines.push(
      `Needs a person: ${others.length === 1 ? "1 thing" : `${others.length} things`}. "doggo-stack status" lists them.`
    );
  return lines;
}
function boardJson(view) {
  const gate2 = view.lastGate;
  const loop2 = view.loop;
  const progress2 = (scope) => ({ done: scope.done, total: scope.total, by: scope.by });
  return {
    schema: STATUS_SCHEMA,
    stories: view.rows.map((row) => ({
      id: row.story.id,
      title: row.story.title,
      type: row.story.type,
      status: row.story.status,
      feature: row.story.feature,
      points: row.story.points,
      phase: row.phase,
      started: row.started,
      blocked: row.blocked && { reason: row.blocked.reason, do: row.blocked.do, at: row.blocked.at },
      needs: row.needs && { action: row.needs.action, do: row.needs.do, command: row.needs.command }
    })),
    needs: view.needs.map((need) => ({ action: need.action, story: need.story, do: need.do, command: need.command })),
    progress: {
      project: progress2(view.progress.project),
      features: view.progress.features.map((scope) => ({ name: scope.feature, ...progress2(scope) }))
    },
    lastGate: {
      state: gate2.state,
      outcome: gate2.state === "current" || gate2.state === "stale" ? gate2.evidence.outcome : null,
      at: gate2.state === "current" || gate2.state === "stale" ? gate2.evidence.at : null
    },
    loop: loop2.state === "armed" ? {
      state: loop2.state,
      mode: loop2.mode,
      goal: { kind: loop2.goal.kind, name: goalName(loop2.goal) },
      story: loop2.story,
      stopped: loop2.stopped && { why: loop2.stopped.why, reason: loop2.stopped.reason }
    } : loop2.state === "unreadable" ? { state: loop2.state, why: loop2.why } : { state: loop2.state },
    next: nextJson(view.next, view.goal, view.mode),
    lastRun: view.lastRun.state === "ok" ? {
      exit: view.lastRun.run.exit,
      why: view.lastRun.run.why,
      armedAt: view.lastRun.run.armedAt,
      endedAt: view.lastRun.run.endedAt,
      record: RUN_PATH
    } : null
  };
}
function projectBoard(root) {
  const input = readBoard(root, routerState(root));
  const armed = input.state.loop.state === "armed" ? input.state.loop : null;
  return board(input, armed?.goal ?? { kind: "project" }, armed?.mode ?? "hitl");
}
function status(args, io) {
  const { brief, json } = statusArgs(args);
  const found = findProject(io, "status");
  if (!found) return EXIT.failed;
  const view = projectBoard(found.root);
  if (json) io.out(JSON.stringify(boardJson(view), null, 2));
  else for (const line2 of brief ? briefText(view) : boardText(view)) io.out(line2);
  return EXIT.ok;
}

// src/cli/commands/hook.ts
var REFUSE = 2;
var READ_ONLY_GIT = /^git (diff|log|show|status)( [^;&|`$<>(){}\\\r\n]*)?$/;
var WRITES = /(^| )--(output|ext-diff|textconv)\b/;
var reviewerMayRun = (command) => READ_ONLY_GIT.test(command) && !WRITES.test(command);
function reviewerGuard(agent, agentEvent, io) {
  const said = "The watchdog reviewer reads only. It may run git diff, git log, git show and git status, one at a time";
  try {
    const event = adapters.find((adapter) => adapter.id === agent)?.translate(agentEvent) ?? null;
    const call = JSON.parse(readFileSync9(0, "utf8"));
    const command = call.tool_input?.command;
    if (event === "tool.before" && call.tool_name === "Bash" && typeof command === "string")
      if (reviewerMayRun(command.trim())) return EXIT.ok;
      else {
        io.err(`${said}, with no pipe, redirect or option that writes. Refused: ${command.trim().slice(0, 200)}`);
        return REFUSE;
      }
    io.err(`${said}. This call could not be read as one, so it is refused.`);
  } catch {
    io.err(`${said}. This call could not be read, so it is refused.`);
  }
  return REFUSE;
}
function eventInput() {
  try {
    const data = JSON.parse(readFileSync9(0, "utf8"));
    return typeof data === "object" && data !== null ? data : {};
  } catch {
    return {};
  }
}
function takeNote(root) {
  if (!readProjectFile(root, HANDOFF_PATH) || pendingRecovery(root)) return null;
  try {
    return withProject(root, "hook", () => {
      const file = readProjectFile(root, HANDOFF_PATH);
      if (!file) return null;
      applyTransaction(root, "hook", { removes: [HANDOFF_PATH] });
      return file.content.toString("utf8").trimEnd();
    });
  } catch (error) {
    if (error instanceof LockHeldError) return null;
    throw error;
  }
}
function sessionStart(io) {
  const source2 = eventInput().source;
  const compacted = source2 === "compact";
  const found = detect(io.cwd, adapters, io.nodeVersion);
  if (!found.root || found.install.state !== "current") return [];
  const root = found.root;
  const view = projectBoard(root);
  const word = !compacted ? null : view.loop.state === "armed" ? "The context was compacted. Before the next action, hand over to /stay: it saves the note and asks whether to clear. Then route from disk: run `doggo-stack next`, since the files hold what the context lost." : "The context was compacted. Route from disk: run `doggo-stack next` for the next action, since the files hold what the context lost, and consider a clear, with /stay first.";
  const lines = word ? [word, ...briefText(view, BRIEF_TOKENS - estimateTokens(word) - 1)] : briefText(view, BRIEF_TOKENS);
  const note = source2 === "resume" || compacted ? null : takeNote(root);
  return note ? [...lines, "", note] : lines;
}
function installedRoot(from) {
  for (let dir = from; ; dir = dirname2(dir)) {
    if (existsSync6(join11(dir, MANIFEST_PATH))) return dir;
    if (dirname2(dir) === dir) return null;
  }
}
function nextAction(root) {
  try {
    const state = routerState(root);
    return state.loop.state === "armed" ? route(state, state.loop.goal, state.loop.mode).action : null;
  } catch {
    return null;
  }
}
function guardWrite(root, change) {
  try {
    if (pendingRecovery(root)) return;
    withProject(root, "hook", () => applyTransaction(root, "hook", { writes: [change()] }));
  } catch {
  }
}
function toolBefore(adapter, io) {
  const input = eventInput();
  const call = adapter.toolCall(input);
  const root = call ? installedRoot(io.cwd) : null;
  if (!call || !root) return [];
  let policy = POLICY_DEFAULTS;
  let workspace = DEFAULT_WORKSPACE;
  let loopMode = "hitl";
  let secrets = DEFAULT_SECRET_PATHS;
  try {
    const config = readConfig(root);
    policy = config.policy;
    workspace = config.paths.workspace;
    loopMode = config.loop.mode;
    secrets = config.paths.secrets;
  } catch {
  }
  const loop2 = readLoop2(root);
  const session = adapter.session(input);
  const context = {
    root,
    policy,
    workspace,
    settings: adapter.settings,
    mode: loop2.state === "armed" ? loop2.loop.mode : loop2.state === "none" ? "hitl" : "unknown",
    story: loop2.state === "armed" ? loop2.loop.story : null,
    secrets,
    run: {
      permissionMode: adapter.permissionMode(input),
      refusingModes: adapter.refusingModes,
      loopMode,
      next: () => nextAction(root),
      armedFromSession: () => session ? armedFromSession(root, session) : null
    }
  };
  const verdict = judge(call, context);
  const at = (/* @__PURE__ */ new Date()).toISOString();
  if (verdict?.decision === "deny" && loop2.state === "armed")
    guardWrite(root, () => {
      const before = readProjectFile(root, REFUSED_PATH)?.content.toString("utf8") ?? "";
      return {
        path: REFUSED_PATH,
        content: before + refusedLine({ at, command: callText(call), reason: verdict.reason })
      };
    });
  else if (!verdict && session && loop2.state === "none" && armsLoop(call))
    guardWrite(root, () => armedByChange(session, at));
  return verdict ? [adapter.answer(verdict)] : [];
}
function turnStop(adapter, io) {
  const input = eventInput();
  const root = installedRoot(io.cwd);
  if (!root || readLoop2(root).state !== "armed") return [];
  const state = routerState(root);
  if (state.loop.state !== "armed") return [];
  const action = route(state, state.loop.goal, state.loop.mode);
  const reason = holdReason(action, state.loop.mode, adapter.lastMessage(input));
  return reason ? [adapter.holdStop(reason)] : [];
}
function hook(args, io) {
  const [agent = "", agentEvent = "", role = ""] = args;
  if (role === "reviewer") return reviewerGuard(agent, agentEvent, io);
  try {
    const adapter = adapters.find((candidate) => candidate.id === agent);
    const event = adapter?.translate(agentEvent) ?? null;
    const lines = event === "session.start" ? sessionStart(io) : event === "tool.before" && adapter ? toolBefore(adapter, io) : event === "turn.stop" && adapter ? turnStop(adapter, io) : [];
    for (const line2 of lines) io.out(line2);
  } catch {
  }
  return EXIT.ok;
}

// src/cli/commands/init.ts
var signature = (plan2) => JSON.stringify(plan2.items) + serializeManifest(plan2.manifest);
var approvable = (view) => view.gates !== null && view.gates.length > 0 && view.approval.state === "none";
function init(args, io) {
  const flags = parseFlags("init", args, ["--dry-run", "--yes"]);
  const dryRun = flags.has("--dry-run");
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const blocked = cannotRun("init", found);
  if (blocked || !found.root) {
    io.err(blocked ?? "");
    return EXIT.failed;
  }
  const root = found.root;
  if (found.interrupted && dryRun) {
    io.out(
      `Note: an earlier "${found.interrupted.command}" was interrupted here. The next doggo-stack command that writes will first put the project back as it was. This preview shows the project as it is now.`
    );
  } else if (found.interrupted) {
    reportRecovery(
      io,
      withProject(root, "init", (recovered) => recovered)
    );
    found = detect(io.cwd, adapters, io.nodeVersion);
  }
  if (found.legacy) {
    io.err(
      `doggo-stack init: ${LEGACY_FOUND}. Nothing was changed, because two installs would run every hook twice.
${LEGACY_NEXT} Then run "doggo-stack init" again.`
    );
    return EXIT.failed;
  }
  if (found.install.state === "newer" || found.install.state === "unreadable") {
    io.err(`doggo-stack init: ${found.install.why}`);
    return EXIT.failed;
  }
  if (found.install.state === "older") {
    io.err(
      `doggo-stack init: this project has DOGGO Stack ${found.install.version}, and this is ${version()}. Nothing was changed.
Moving an install to a newer version is the job of "doggo-stack update".`
    );
    return EXIT.failed;
  }
  const proposal = propose(root);
  const plan2 = planInstall(root, shippedOps(root, proposal), readManifest(root));
  const gates = gateView(root, proposal);
  const agents = found.agents.filter((agent) => agent.found);
  io.out(`DOGGO Stack ${version()}, in ${root}`);
  io.out(
    agents.length > 0 ? `Agent setup found: ${agents.map((agent) => `${agent.name} (${agent.paths.join(", ")})`).join("; ")}` : `No agent setup found yet. DOGGO Stack adds its files for: ${found.agents.map((agent) => agent.name).join(", ")}.`
  );
  if (!plan2.changes) {
    io.out(`DOGGO Stack ${version()} is already set up here. Nothing to do.`);
    if (approvable(gates) || gates.approval.state === "differs")
      io.out('The gates are not approved as they stand. Run "doggo-stack gate approve" in a terminal to review them.');
    return EXIT.ok;
  }
  showPlan(io, plan2);
  const how = dryRun || io.terminal && !flags.has("--yes") ? "confirm" : flags.has("--yes") ? "yes" : "no-terminal";
  showGates(io, gates, how);
  if (plan2.collisions.length > 0) {
    for (const item of plan2.collisions) io.err(`doggo-stack init: ${item.path} is in the way (${item.note}).`);
    io.err(
      'DOGGO Stack never overwrites your files. Nothing was written. Move or rename what is in the way, then run "doggo-stack init" again.'
    );
    return EXIT.failed;
  }
  if (dryRun) {
    io.out('Dry run: nothing was written. Run "doggo-stack init" to apply this plan.');
    return EXIT.ok;
  }
  if (found.dirty) {
    io.out(
      "Note: this project has uncommitted changes. DOGGO Stack writes only the paths listed above. Committing or stashing first keeps the install in a commit of its own.\n"
    );
  }
  if (!flags.has("--yes") && !saidYes(io.ask("Write these changes? [y/N] "))) {
    io.out("Nothing was written.");
    return EXIT.failed;
  }
  const approve2 = approvable(gates) && how === "confirm";
  const written = withProject(root, "init", () => {
    const fresh = planInstall(root, shippedOps(root), readManifest(root));
    if (signature(fresh) !== signature(plan2)) return null;
    const writes = [...fresh.tx.writes ?? []];
    if (approve2 && gates.gates) {
      const now = gateView(root, propose(root));
      if (!now.gates || gatesHash(now.gates) !== gatesHash(gates.gates)) return null;
      const approval = { hash: gatesHash(gates.gates), date: today(), gates: gates.gates };
      writes.push({ path: APPROVALS_PATH, content: approvalsText(approval), expect: null });
    }
    return commit(root, "init", { ...fresh.tx, writes }, fresh.manifest);
  });
  if (written === null) {
    io.err(
      'doggo-stack init: the project changed while the plan was on screen. Nothing was written. Run "doggo-stack init" again.'
    );
    return EXIT.failed;
  }
  io.out(`Done. DOGGO Stack ${version()} is set up: ${written.length} files written.`);
  for (const { item, count } of grouped(plan2.items.filter((entry) => entry.action === "skip"))) {
    io.out(`Skipped ${item.path}: ${counted(item.note, count)}.`);
  }
  if (approve2) io.out("The gates are approved, so stories can be approved against them.");
  else if (approvable(gates))
    io.out('The gates are not approved yet. Run "doggo-stack gate approve" in a terminal before you approve a story.');
  io.out(
    'Commit these files so that everyone on the project gets the same setup. To take DOGGO Stack out again: "doggo-stack uninstall".'
  );
  io.out("Next, in Claude Code: type /doghouse to finish setting up, then /unleash to start work.");
  return EXIT.ok;
}

// src/cli/commands/story-close.ts
import { lstatSync as lstatSync7 } from "node:fs";
import { join as join12 } from "node:path";
function inProgress(root, id, doing) {
  const file = findStory(root, id);
  const gates = gatesHash(readConfig(root).gates);
  requireApproval(file.story, gates, doing);
  const checkpoint = checkpointOf(root, id);
  if (!checkpoint.start)
    throw new LedgerError(
      `${id} is not started, so there is no start to compare its changes with. Start it with "doggo-stack story start ${id}".`
    );
  return { file, checkpoint, gates };
}
function record2(root, command, kind, id, bindings, now, detail) {
  const evidence = { kind, story: id, bindings, outcome: "pass", at: (/* @__PURE__ */ new Date()).toISOString(), detail };
  applyTransaction(root, command, { writes: [evidenceChange(evidence), now.cache] });
}
function pairs(command, words, what, example) {
  const result = /* @__PURE__ */ new Map();
  for (const word of words) {
    const match = /^(AC-\d+)[:=](.*)$/.exec(word);
    if (!match)
      throw new UsageError(
        `doggo-stack story ${command}: "${word}" is not a criterion and ${what}, such as ${example}.`
      );
    const [, criterion = "", value = ""] = match;
    if (result.has(criterion)) throw new UsageError(`doggo-stack story ${command}: ${criterion} is given twice.`);
    result.set(criterion, value);
  }
  return result;
}
var isFile = (root, path) => lstatSync7(join12(root, path), { throwIfNoEntry: false })?.isFile() === true;
var listed2 = (items) => items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
function storyVerify(args, io) {
  const { id, extras } = storyArgs("verify", args, { extras: true });
  const example = "AC-1:test/sign-in.test.ts";
  if (extras.length === 0)
    throw new UsageError(
      `doggo-stack story verify: name a test for each test criterion, for example: doggo-stack story verify ${id} ${example}`
    );
  const map = pairs("verify", extras, "a test file", example);
  const root = projectRoot(io, "story verify");
  if (!root) return EXIT.failed;
  return withProject(root, "story verify", (recovered) => {
    reportRecovery(io, recovered);
    runGoesOn(root, "story verify");
    const { file, gates } = inProgress(root, id, "be verified");
    const story2 = file.story;
    for (const criterion of map.keys()) {
      const found = story2.criteria.find((item) => item.id === criterion);
      if (!found) throw new LedgerError(`${id} has no criterion ${criterion}.`);
      if (found.kind === "manual")
        throw new LedgerError(
          `${criterion} is manual, so no test shows it. A person signs it off in a terminal with "doggo-stack story signoff ${id}".`
        );
    }
    const missing = story2.criteria.filter((item) => item.kind === "test" && !map.has(item.id)).map((item) => item.id);
    if (missing.length > 0)
      throw new LedgerError(
        `${listed2(missing)} ${missing.length === 1 ? "has" : "have"} no test named. Name a test for every test criterion of ${id} in one call.`
      );
    for (const [criterion, test] of map) {
      if (!story2.tests.includes(test))
        throw new LedgerError(
          `${test}, named for ${criterion}, is not one of ${id}'s tests. Add it to its "tests" field first.`
        );
      if (!isFile(root, test)) throw new LedgerError(`${test}, named for ${criterion}, does not exist.`);
    }
    const now = takeFingerprint(root);
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story2) };
    if (story2.type === "feature" || story2.type === "fix") {
      const red = readEvidence(root, id, "red", bindings);
      const holds2 = (red.state === "current" || red.state === "stale" && red.changed.every((name) => name === "fingerprint")) && red.evidence.outcome === "pass";
      if (!holds2)
        throw new LedgerError(
          `red has not been seen for ${id} with its criteria and gates as they are now, so no test of it can be mapped yet. Run "doggo-stack gate --red" before the code is written.`
        );
      const seen = Array.isArray(red.evidence.detail.files) ? red.evidence.detail.files : [];
      for (const [criterion, test] of map)
        if (!seen.includes(test))
          throw new LedgerError(
            `${test}, named for ${criterion}, was not among the tests seen failing. A test that never failed shows nothing.`
          );
    }
    record2(root, "story verify", "verify", id, bindings, now, { map: Object.fromEntries(map) });
    io.out(`Mapped each test criterion of ${id} to a test:`);
    const width = Math.max(...[...map.keys()].map((criterion) => criterion.length));
    for (const [criterion, test] of map) io.out(`  ${criterion.padEnd(width)}  ${test}`);
    return EXIT.ok;
  });
}
function storyReview(args, io) {
  const { id, values, flags } = storyArgs("review", args, { repeated: ["--finding"], flags: ["--clean"] });
  const given = values.get("--finding") ?? [];
  const label = "doggo-stack story review";
  if (flags.has("--clean") && given.length > 0) throw new UsageError(`${label}: give --clean or --finding, not both.`);
  if (!flags.has("--clean") && given.length === 0)
    throw new UsageError(
      `${label}: say what the review found: --finding "high: what is wrong" for each finding, or --clean when it found nothing.`
    );
  const findings = given.map((text2) => {
    const match = /^\s*([a-zA-Z]+)\s*:\s*(.*)$/.exec(text2);
    const severity = match?.[1]?.toLowerCase() ?? "";
    if (!match || !SEVERITIES.includes(severity))
      throw new UsageError(
        `${label}: "${text2}" does not start with a severity. Start each finding with ${SEVERITIES.join(", ")} and a colon, such as "high: the token is logged".`
      );
    const said = (match[2] ?? "").trim();
    const problem = blockerTextProblem(said);
    if (problem) throw new UsageError(`${label}: a finding ${problem}.`);
    return { severity, text: said };
  });
  const root = projectRoot(io, "story review");
  if (!root) return EXIT.failed;
  return withProject(root, "story review", (recovered) => {
    reportRecovery(io, recovered);
    runGoesOn(root, "story review");
    const { file, gates } = inProgress(root, id, "be reviewed");
    const now = takeFingerprint(root);
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(file.story) };
    record2(root, "story review", "review", id, bindings, now, { findings });
    if (findings.length === 0) {
      io.out(`Recorded a review of ${id} on the current content, with no findings.`);
      return EXIT.ok;
    }
    const counts = SEVERITIES.map(
      (severity) => [severity, findings.filter((f) => f.severity === severity).length]
    ).filter(([, count]) => count > 0).map(([severity, count]) => `${count} ${severity}`);
    io.out(`Recorded a review of ${id} on the current content: ${counts.join(", ")}.`);
    if (findings.some((finding) => finding.severity === "critical" || finding.severity === "high"))
      io.out("A finding at critical or high stops Done. Fix it, run the gate, and record a review of the new code.");
    return EXIT.ok;
  });
}
function storySignoff(args, io) {
  const { id, values } = storyArgs("signoff", args, { repeated: ["--evidence", "--note"] });
  const evidence = /* @__PURE__ */ new Map();
  for (const word of values.get("--evidence") ?? []) {
    const [criterion, path] = [...pairs("signoff", [word], "a path", "AC-3=shots/phone.png")][0];
    const problem = pathProblem(path);
    if (problem)
      throw new UsageError(
        `doggo-stack story signoff: the evidence ${JSON.stringify(path)} cannot be used: ${problem}.`
      );
    evidence.set(criterion, [...evidence.get(criterion) ?? [], path]);
  }
  const notes = pairs("signoff", values.get("--note") ?? [], "a note", '"AC-3=Checked on a phone"');
  for (const [criterion, note] of notes) {
    const problem = blockerTextProblem(note);
    if (problem) throw new UsageError(`doggo-stack story signoff: the note for ${criterion} ${problem}.`);
  }
  const root = projectRoot(io, "story signoff");
  if (!root) return EXIT.failed;
  const { file, checkpoint, gates } = inProgress(root, id, "be signed off");
  const story2 = file.story;
  const manual = story2.criteria.filter((criterion) => criterion.kind === "manual");
  for (const criterion of /* @__PURE__ */ new Set([...evidence.keys(), ...notes.keys()])) {
    const found = story2.criteria.find((item) => item.id === criterion);
    if (!found) throw new LedgerError(`${id} has no criterion ${criterion}.`);
    if (found.kind !== "manual")
      throw new LedgerError(
        `${criterion} is a test criterion. A test shows it, mapped with "doggo-stack story verify".`
      );
  }
  for (const [criterion, paths] of evidence)
    for (const path of paths)
      if (!isFile(root, path)) throw new LedgerError(`${path}, the evidence for ${criterion}, does not exist.`);
  const shown = takeFingerprint(root);
  const changes = protectedChanges(checkpoint.start.files, shown.files, readProtectedPaths(root, agentSettings));
  if (manual.length === 0 && changes.length === 0) {
    io.out(`${id} has no manual criterion and changed nothing protected, so there is nothing to sign off.`);
    return EXIT.ok;
  }
  if (needsPerson(io, "story signoff", "signing off a story", `story signoff ${id}`)) return EXIT.failed;
  const signed = {};
  for (const criterion of manual) {
    io.out("");
    io.out(`${criterion.id}  ${criterion.text}`);
    const paths = evidence.get(criterion.id) ?? [];
    if (paths.length > 0) io.out(`  Evidence the agent gathered: ${paths.join(", ")}`);
    let note = notes.get(criterion.id)?.trim();
    if (note !== void 0) io.out(`  Note: ${note}`);
    else note = (io.ask("  What did you check? ") ?? "").trim();
    const problem = blockerTextProblem(note);
    if (problem) {
      io.out(
        `  ${criterion.id} is not signed off: a sign off needs a note of what was checked, one line of up to 500 characters.`
      );
      continue;
    }
    if (saidYes(io.ask(`  Sign off ${criterion.id}? [y/N] `))) signed[criterion.id] = { note, evidence: paths };
  }
  let confirmed = changes.length === 0 ? [] : null;
  if (changes.length > 0) {
    io.out("");
    io.out(
      `${id} changed ${changes.length === 1 ? "a file" : `${changes.length} files`} that a person must see before Done:`
    );
    const width = Math.max(...changes.map((change) => change.path.length));
    for (const change of changes)
      io.out(`  ${change.change.padEnd(7)}  ${change.path.padEnd(width)}  ${WHY_SAYS[change.why]}`);
    if (saidYes(io.ask(changes.length === 1 ? "Confirm this change? [y/N] " : "Confirm these changes? [y/N] ")))
      confirmed = changes;
  }
  const signedIds = Object.keys(signed);
  if (signedIds.length === 0 && (confirmed === null || changes.length === 0)) {
    io.out("");
    io.out("Nothing was signed off.");
    return EXIT.failed;
  }
  return withProject(root, "story signoff", (recovered) => {
    reportRecovery(io, recovered);
    const now = takeFingerprint(root);
    const again = findStory(root, id);
    if (now.fingerprint !== shown.fingerprint || specHash(again.story) !== specHash(story2)) {
      io.err(
        `doggo-stack story signoff: files changed while the sign off was on screen. Nothing was recorded. Run "doggo-stack story signoff ${id}" again.`
      );
      return EXIT.failed;
    }
    const bindings = { fingerprint: now.fingerprint, gates, spec: specHash(story2) };
    record2(root, "story signoff", "signoff", id, bindings, now, { criteria: signed, protected: confirmed });
    const unsigned = manual.filter((criterion) => !signed[criterion.id]).map((criterion) => criterion.id);
    io.out("");
    if (signedIds.length > 0) io.out(`Signed off ${listed2(signedIds)} on the current content.`);
    if (changes.length > 0) io.out(confirmed ? "The changes are confirmed." : "The changes are not confirmed.");
    if (unsigned.length > 0) io.out(`${listed2(unsigned)} ${unsigned.length === 1 ? "is" : "are"} not signed off.`);
    return unsigned.length === 0 && confirmed !== null ? EXIT.ok : EXIT.failed;
  });
}
function storyDone(args, io) {
  const { id } = storyArgs("done", args);
  const root = projectRoot(io, "story done");
  if (!root) return EXIT.failed;
  return withProject(root, "story done", (recovered) => {
    reportRecovery(io, recovered);
    const found = findStory(root, id);
    if (found.story.status === "Done") {
      io.out(`${id} is Done already. Nothing to do.`);
      return EXIT.ok;
    }
    const run = runGoesOn(root, "story done");
    const problems = run ? hookProblems(root) : [];
    if (run?.mode === "unattended" && problems.length > 0)
      throw new LedgerError(
        `${id} is not closed: an unattended run is armed, and it relies on DOGGO Stack's hooks, which are not all in place. ${refusalText(problems)}`
      );
    const { file, checkpoint, gates } = inProgress(root, id, "be Done");
    if (checkpoint.blocked) throw new LedgerError(blockedWhy(id, checkpoint));
    const { input, now } = readDoneInput(root, file.story, checkpoint.start, gates, agentSettings, {
      useCache: false
    });
    const verdict = judgeDone(input);
    for (const line2 of hookWarning(problems)) io.err(line2);
    if (verdict.problems.length > 0) {
      io.err(`doggo-stack story done: ${id} cannot be Done yet.`);
      for (const problem of verdict.problems) io.err(`  - ${problem.text}`);
      return EXIT.failed;
    }
    const text2 = recordText2({ verdict, fingerprint: now.fingerprint, date: today(), changes: input.changes });
    const content = setRecord(setStatus(file.text, file.path, "Done"), file.path, text2);
    const loop2 = doneInLoop(root, id, now.files, now.fingerprint);
    applyTransaction(root, "story done", {
      writes: [{ path: file.path, content, expect: file.text }, now.cache, ...loop2.writes]
    });
    io.out(`${id} is Done: verified on the current content, as its record says.`);
    io.out(`${file.path} now holds the record. Commit it with the work.`);
    if (loop2.note) io.out(loop2.note);
    return EXIT.ok;
  });
}

// src/cli/commands/story.ts
var subcommands3 = {
  new: storyNew,
  approve: storyApprove,
  start: storyStart,
  block: storyBlock,
  unblock: storyUnblock,
  verify: storyVerify,
  signoff: storySignoff,
  review: storyReview,
  done: storyDone
};
function story(args, io) {
  const [name, ...rest] = args;
  const names = Object.keys(subcommands3).join(", ");
  if (name === void 0) throw new UsageError(`doggo-stack story: say what to do. It takes: ${names}.`);
  const run = Object.hasOwn(subcommands3, name) ? subcommands3[name] : void 0;
  if (!run) throw new UsageError(`doggo-stack story: unknown subcommand "${name}". It takes: ${names}.`);
  try {
    return run(rest, io);
  } catch (error) {
    if (!isExpected(error)) throw error;
    io.err(`doggo-stack story ${name}: ${error.message}`);
    return EXIT.failed;
  }
}
function readTitle(args) {
  const words = [];
  let options = true;
  for (const arg of args) {
    if (options && arg === "--") options = false;
    else if (options && arg.startsWith("-") && arg !== "-")
      throw new UsageError(`doggo-stack story new: unknown option "${arg}". It takes none.`);
    else words.push(arg);
  }
  const title = words.join(" ").trim();
  if (title === "")
    throw new UsageError(
      'doggo-stack story new: give the story a title, for example: doggo-stack story new "Sign in with email"'
    );
  if (/[\r\n]/.test(title)) throw new UsageError("doggo-stack story new: the title must be one line.");
  return title;
}
function storyNew(args, io) {
  const title = readTitle(args);
  const root = projectRoot(io, "story new");
  if (!root) return EXIT.failed;
  return withProject(root, "story new", (recovered) => {
    reportRecovery(io, recovered);
    const folder = storiesFolder(root);
    const id = nextStoryId(takenNumbers(root, folder));
    const path = `${folder}/${id}-${slugify(title)}.md`;
    const content = newStoryText(id, title);
    if (parseStory(content, path).title !== title) throw new Error(`the title did not read back as written: ${title}`);
    applyTransaction(root, "story new", { writes: [{ path, content, expect: null }] });
    io.out(`Created ${path}, story ${id}, in Draft.`);
    io.out(
      `Next: write the story and its acceptance criteria, then approve it in a terminal with "doggo-stack story approve ${id}".`
    );
    return EXIT.ok;
  });
}
function approvedGates(root, gates, hash) {
  if (gates.length === 0)
    throw new LedgerError(
      `there are no gates in ${CONFIG_PATH}, and a story is approved against the project's checks. Add them under "gates", then approve them in a terminal with "doggo-stack gate approve".`
    );
  const approved = readApprovals(root).gates;
  if (approved?.hash !== hash)
    throw new LedgerError(
      `${approved ? `the gates in ${CONFIG_PATH} differ from the ones approved on ${approved.date}` : "no gates are approved in this project yet"}, and a story's approval binds the approved gates. Approve them first, in a terminal, with "doggo-stack gate approve".`
    );
  return { date: approved.date };
}
var KIND_SAYS = {
  test: "each must be shown by a test that passes",
  manual: "a person must sign each one off, in a terminal"
};
function approvalLines(file, check, gatesDate) {
  const { id, type, title, criteria, status: status2 } = file.story;
  const lines = [`${id}, a ${type}: ${title}`];
  if (check.state === "stale") lines.push(`Its approval is out of date: ${staleWhy(check)}.`);
  else if (status2 === "Approved" && check.state === "none")
    lines.push("Its status says Approved, and no approval is recorded in it.");
  const count = (kind) => criteria.filter((criterion) => criterion.kind === kind).length;
  const plural2 = criteria.length === 1 ? "criterion" : "criteria";
  lines.push(
    "",
    `${criteria.length} acceptance ${plural2}: ${KINDS.map((kind) => `${count(kind)} ${kind}`).join(", ")}.`
  );
  const width = Math.max(...criteria.map((criterion) => criterion.id.length));
  for (const kind of KINDS) {
    const these = criteria.filter((criterion) => criterion.kind === kind);
    if (these.length === 0) continue;
    lines.push("", `${these.length} ${kind}: ${KIND_SAYS[kind]}.`);
    for (const criterion of these) lines.push(`  ${criterion.id.padEnd(width)}  ${criterion.text}`);
  }
  if (count("test") === criteria.length)
    lines.push("", "Every criterion is a test, so no person looks at the result before Done.");
  lines.push(
    "",
    `Approving locks these criteria, their kinds and the type, with the gates approved on ${gatesDate}. Changing any of them later needs a new approval.`,
    ""
  );
  return lines;
}
function storyApprove(args, io) {
  const { id } = storyArgs("approve", args);
  const root = projectRoot(io, "story approve");
  if (!root) return EXIT.failed;
  const file = findStory(root, id);
  const { story: story2 } = file;
  if (story2.status === "Done") throw new LedgerError(`${id} is Done, and a story that is Done is not approved again.`);
  if (story2.criteria.length === 0)
    throw new LedgerError(
      `${id} has no acceptance criteria, so there is nothing to approve. Add rows to the table in ${file.path}.`
    );
  const { gates } = readConfig(root);
  const hash = gatesHash(gates);
  const check = checkApproval(story2, hash);
  if (story2.status === "Approved" && check.state === "current") {
    io.out(`${id} is approved already, since ${check.approval.date}. Nothing to do.`);
    return EXIT.ok;
  }
  const gatesApproved = approvedGates(root, gates, hash);
  if (needsPerson(io, "story approve", "approving a story", `story approve ${id}`)) return EXIT.failed;
  for (const line2 of approvalLines(file, check, gatesApproved.date)) io.out(line2);
  if (!saidYes(io.ask(`Approve ${id}? [y/N] `))) {
    io.out("Nothing was approved.");
    return EXIT.failed;
  }
  return withProject(root, "story approve", (recovered) => {
    reportRecovery(io, recovered);
    const now = findStory(root, id);
    if (now.path !== file.path || now.text !== file.text) {
      io.err(
        `doggo-stack story approve: ${file.path} changed while it was on screen. Nothing was approved. Run "doggo-stack story approve ${id}" again.`
      );
      return EXIT.failed;
    }
    const gatesNow = readConfig(root).gates;
    if (gatesHash(gatesNow) !== hash || readApprovals(root).gates?.hash !== hash) {
      io.err(
        `doggo-stack story approve: the gates changed while the story was on screen. Nothing was approved. Run "doggo-stack story approve ${id}" again.`
      );
      return EXIT.failed;
    }
    const approval = { spec: specHash(story2), gates: hash, date: today() };
    const content = setApproval(setStatus(file.text, file.path, "Approved"), file.path, approval);
    applyTransaction(root, "story approve", { writes: [{ path: file.path, content, expect: file.text }] });
    io.out(`Approved ${id}. ${file.path} now records the approval: commit it with the story.`);
    io.out(`Next: start it with "doggo-stack story start ${id}".`);
    return EXIT.ok;
  });
}
var FEATURE4 = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function loopArgs(values, flags) {
  const mode = values.get("--mode")?.[0];
  const feature = values.get("--feature")?.[0];
  if (!flags.has("--loop")) {
    if (mode !== void 0 || feature !== void 0)
      throw new UsageError("doggo-stack story start: --mode and --feature arm a loop, and are given with --loop.");
    return null;
  }
  if (mode !== void 0 && mode !== "hitl" && mode !== "unattended")
    throw new UsageError(`doggo-stack story start: --mode is hitl or unattended, and was given "${mode}".`);
  if (feature !== void 0 && !FEATURE4.test(feature))
    throw new UsageError(
      `doggo-stack story start: "${feature}" is not a feature name: lower case letters, digits and dashes.`
    );
  return { ...mode ? { mode } : {}, ...feature ? { feature } : {} };
}
function storyStart(args, io) {
  const { id, values, flags } = storyArgs("start", args, { options: ["--mode", "--feature"], flags: ["--loop"] });
  const arming = loopArgs(values, flags);
  const root = projectRoot(io, "story start");
  if (!root) return EXIT.failed;
  return withProject(root, "story start", (recovered) => {
    reportRecovery(io, recovered);
    const config = readConfig(root);
    const armed = arming ? noLoopYet(root) : runGoesOn(root, "story start");
    const { story: story2 } = findStory(root, id);
    requireApproval(story2, gatesHash(config.gates));
    const checkpoint = checkpointOf(root, id);
    if (checkpoint.blocked) throw new LedgerError(blockedWhy(id, checkpoint));
    let goal = null;
    let warning = [];
    if (arming) {
      goal = arming.feature ? { kind: "feature", feature: arming.feature } : { kind: "story", story: id };
      if (!inLoopGoal(goal, story2))
        throw new LedgerError(
          `${id} is not part of the feature ${arming.feature}, so a loop with that goal cannot start on it.`
        );
      if ((arming.mode ?? config.loop.mode) === "unattended") {
        const refusals = unattendedRefusals(root);
        if (refusals.length > 0)
          throw new LedgerError(`an unattended run cannot be armed here. ${refusalText(refusals)}`);
      } else warning = hookWarning(hookProblems(root));
    } else if (armed && !inLoopGoal(armed.goal, story2))
      throw new LedgerError(
        `a loop is armed with the goal ${goalText(armed.goal)}, and ${id} is not part of it. Disarm the loop with "${PAUSE_COMMAND}" first, or start a story of its goal.`
      );
    const started = startedStory(root);
    const at = (/* @__PURE__ */ new Date()).toISOString();
    if (started?.story.id === id && checkpoint.start) {
      if (!arming && (!armed || armed.story === id)) {
        io.out(`${id} is started already, since ${checkpoint.start.at}. Nothing was changed.`);
        return EXIT.ok;
      }
      const now2 = takeFingerprint(root);
      const run2 = arming ? armLoop(arming.mode ?? config.loop.mode, goal, id, now2.files, at) : startIn(armed, id, now2.files);
      applyTransaction(root, "story start", {
        writes: [loopChange(run2), now2.cache],
        removes: arming ? [RUN_PATH, REFUSED_PATH] : []
      });
      io.out(`${id} is started already, since ${checkpoint.start.at}, and its start is kept.`);
      io.out(arming ? armedLine(run2) : `The loop moves on to ${id}.`);
      for (const line2 of warning) io.err(line2);
      return EXIT.ok;
    }
    if (started)
      throw new LedgerError(
        `${started.story.id} is started, and one story is worked on at a time. Take it to Done before starting ${id}.`
      );
    const now = takeFingerprint(root);
    const start = { fingerprint: now.fingerprint, files: now.files, at };
    const run = arming ? armLoop(arming.mode ?? config.loop.mode, goal, id, now.files, at) : armed && startIn(armed, id, now.files);
    applyTransaction(root, "story start", {
      writes: [
        checkpointChange({ ...checkpoint, phase: "start", start }),
        now.cache,
        ...run ? [loopChange(run)] : []
      ],
      removes: arming ? [RUN_PATH, REFUSED_PATH] : []
    });
    const count = now.files.size === 1 ? "1 file" : `${now.files.size} files`;
    io.out(
      `Started ${id}. The content of the project's ${count} is recorded, so that Done can tell what the story changed.`
    );
    if (run) io.out(arming ? armedLine(run) : `The loop moves on to ${id}.`);
    for (const line2 of warning) io.err(line2);
    io.out(
      story2.type === "feature" || story2.type === "fix" ? `Next: write its tests, name them in its "tests" field, and run "doggo-stack gate --red" to see them fail before the code is written.` : `Next: make the change, then run "doggo-stack gate". A ${story2.type} needs no failing tests first.`
    );
    return EXIT.ok;
  });
}
function noLoopYet(root) {
  const busy = loopFree(root);
  if (busy) throw new LedgerError(`${busy.reason}. ${busy.todo}`);
  return null;
}
var armedLine = (run) => `Armed a loop in ${run.mode} mode, with the goal ${goalText(run.goal)}. Its limits are counted from now. Disarm it with "${PAUSE_COMMAND}".`;
function blockerText(values, option) {
  const value = values.get(option)?.[0];
  if (value === void 0)
    throw new UsageError(
      'doggo-stack story block: say why, and what a person should do, for example: doggo-stack story block S-001 --reason "The API key is missing." --do "Add it to .env."'
    );
  const problem = blockerTextProblem(value);
  if (problem) throw new UsageError(`doggo-stack story block: ${option} ${problem}.`);
  return value.trim();
}
function storyBlock(args, io) {
  const { id, values } = storyArgs("block", args, { options: ["--reason", "--do"] });
  const reason = blockerText(values, "--reason");
  const todo = blockerText(values, "--do");
  const root = projectRoot(io, "story block");
  if (!root) return EXIT.failed;
  return withProject(root, "story block", (recovered) => {
    reportRecovery(io, recovered);
    const { story: story2 } = findStory(root, id);
    if (story2.status === "Done") throw new LedgerError(`${id} is Done, so there is nothing to block.`);
    const checkpoint = checkpointOf(root, id);
    if (checkpoint.blocked)
      throw new LedgerError(`${blockedWhy(id, checkpoint)} A blocker is not replaced, so the first reason is kept.`);
    const blocked = { reason, do: todo, at: (/* @__PURE__ */ new Date()).toISOString() };
    applyTransaction(root, "story block", { writes: [checkpointChange({ ...checkpoint, blocked })] });
    io.out(`Blocked ${id}: ${reason}`);
    io.out(`What a person should do: ${todo}`);
    io.out(`Once that is done, a person unblocks it in a terminal with "doggo-stack story unblock ${id}".`);
    return EXIT.ok;
  });
}
function storyUnblock(args, io) {
  const { id } = storyArgs("unblock", args);
  const root = projectRoot(io, "story unblock");
  if (!root) return EXIT.failed;
  findStory(root, id);
  const shown = checkpointOf(root, id).blocked;
  if (!shown) {
    io.out(`${id} is not blocked. Nothing to do.`);
    return EXIT.ok;
  }
  io.out(`${id} is blocked, since ${shown.at}: ${shown.reason}`);
  io.out(`What a person should do: ${shown.do}`);
  if (needsPerson(io, "story unblock", "unblocking a story", `story unblock ${id}`)) return EXIT.failed;
  if (!saidYes(io.ask(`Is that done? Unblock ${id}? [y/N] `))) {
    io.out("Nothing was changed.");
    return EXIT.failed;
  }
  return withProject(root, "story unblock", (recovered) => {
    reportRecovery(io, recovered);
    const checkpoint = checkpointOf(root, id);
    const now = checkpoint.blocked;
    if (!now || now.reason !== shown.reason || now.do !== shown.do || now.at !== shown.at) {
      io.err(
        `doggo-stack story unblock: the blocker of ${id} changed while it was on screen. Nothing was changed. Run "doggo-stack story unblock ${id}" again.`
      );
      return EXIT.failed;
    }
    applyTransaction(root, "story unblock", { writes: [checkpointChange({ ...checkpoint, blocked: null })] });
    io.out(`Unblocked ${id}. Nothing else was changed.`);
    return EXIT.ok;
  });
}

// src/core/remove.ts
function planMerged(root, entry, writes, removes) {
  const item = (action, note) => ({
    action,
    path: entry.path,
    class: "merged",
    note
  });
  let original;
  try {
    const file = readProjectFile(root, entry.path);
    if (!file) return item("gone", "already gone");
    original = file.content.toString("utf8");
    if (!Buffer.from(original, "utf8").equals(file.content)) return item("keep", "it is not text; not touched");
  } catch (error) {
    if (error instanceof UnsafePathError) return item("keep", `${error.why}; not touched`);
    throw error;
  }
  let text2 = original;
  let changed = 0;
  let blocked = "";
  for (const part2 of [...entry.parts].reverse()) {
    if (text2 === null) break;
    const recorded = { text: part2.text, replaced: part2.replaced, depth: part2.depth };
    const result = unmerge(text2, part2.op, { created: entry.created, recorded });
    if (result.status === "removed") text2 = result.text;
    else if (result.status === "modified") changed += 1;
    else if (result.status === "blocked") blocked = result.why;
  }
  if (text2 === null) {
    removes.push(entry.path);
    return item("remove", "DOGGO Stack made this file, and nothing else is in it");
  }
  if (text2 !== original) writes.push({ path: entry.path, content: text2 });
  if (blocked) return item("keep", `${blocked}, so DOGGO Stack's entry cannot be found in it; not touched`);
  if (changed > 0) return item("keep", "DOGGO Stack's entry in it was changed; left in place");
  if (text2 === original) return item("gone", "DOGGO Stack's entry is already gone from it");
  return item("restore", "DOGGO Stack's entry is taken out; the rest stays as it is");
}
function planUninstall(root, manifest, options) {
  const items = [];
  const writes = [];
  const removes = [];
  for (const entry of manifest.entries) {
    if (entry.class === "merged") {
      items.push(planMerged(root, entry, writes, removes));
      continue;
    }
    const item = (action, note, purged = false) => items.push({ action, path: entry.path, class: entry.class, note, ...purged ? { purged: true } : {} });
    let disk;
    try {
      disk = readProjectFile(root, entry.path);
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      item("keep", `${error.why}; not touched`);
      continue;
    }
    if (!disk) item("gone", "already gone");
    else if (hashContent(disk.content) === entry.hash) {
      removes.push(entry.path);
      item("remove", entry.class === "seeded" ? "unchanged since DOGGO Stack wrote it" : "");
    } else if (entry.class === "seeded" && options.purge) {
      removes.push(entry.path);
      item("remove", "yours, and deleted because you asked for a purge", true);
    } else if (entry.class === "seeded") item("keep", "it may hold your own work; --purge removes it");
    else item("keep", "you changed this file; it is kept as yours");
  }
  const state = (path, note) => {
    try {
      if (!readProjectFile(root, path)) return;
      removes.push(path);
      items.push({ action: "remove", path, class: "state", note });
    } catch (error) {
      if (!(error instanceof UnsafePathError)) throw error;
      items.push({ action: "keep", path, class: "state", note: `${error.why}; not touched` });
    }
  };
  state(APPROVALS_PATH, "DOGGO Stack's record of the approved gates");
  const local = localRecords(root);
  if (local.files.length > 0) {
    removes.push(...local.files);
    const count = local.files.length === 1 ? "1 file" : `${local.files.length} files`;
    const note = `DOGGO Stack's local records: ${count} of evidence, checkpoints, cache and the handoff note`;
    items.push({ action: "remove", path: `${LOCAL_DIR2}/`, class: "state", note });
  }
  return { items, tx: { writes, removes, pruneDirs: [...manifest.dirs, ...local.folders] } };
}

// src/cli/commands/uninstall.ts
function armedLoop(root) {
  const read2 = readLoop2(root);
  if (read2.state === "none") return null;
  return read2.state === "armed" ? `a loop is armed in this project, ${describeLoop(read2.loop)}` : `the loop's record, ${LOOP_PATH}, is here and cannot be read (${read2.why})`;
}
function show(io, removal) {
  const width = Math.max(...removal.items.map((item) => item.path.length));
  io.out("");
  for (const item of removal.items) {
    io.out(`  ${item.action.padEnd(8)} ${item.path.padEnd(width)}  ${item.class.padEnd(7)}  ${item.note}`.trimEnd());
  }
  io.out("");
  io.out("  The manifest goes too, and so do the folders DOGGO Stack made, where they are left empty.");
  io.out("");
}
function uninstall(args, io) {
  const flags = parseFlags("uninstall", args, ["--dry-run", "--purge", "--yes"]);
  const dryRun = flags.has("--dry-run");
  let found = detect(io.cwd, adapters, io.nodeVersion);
  const blocked = cannotRun("uninstall", found);
  if (blocked || !found.root) {
    io.err(blocked ?? "");
    return EXIT.failed;
  }
  const root = found.root;
  if (found.interrupted && dryRun) {
    io.out(
      `Note: an earlier "${found.interrupted.command}" was interrupted here. The next doggo-stack command that writes will first put the project back as it was. This preview shows the project as it is now.`
    );
  } else if (found.interrupted) {
    reportRecovery(
      io,
      withProject(root, "uninstall", (recovered) => recovered)
    );
    found = detect(io.cwd, adapters, io.nodeVersion);
  }
  if (found.install.state === "newer" || found.install.state === "unreadable") {
    io.err(`doggo-stack uninstall: ${found.install.why}`);
    return EXIT.failed;
  }
  const armed = armedLoop(root);
  if (armed) {
    io.err(
      `doggo-stack uninstall: ${armed}. Nothing was removed. Disarm it with "${PAUSE_COMMAND}", then run "doggo-stack uninstall" again.`
    );
    return EXIT.failed;
  }
  const record3 = () => readManifest(root) ?? rebuildRecord(root)?.manifest ?? null;
  const manifest = record3();
  if (!manifest) {
    io.out("DOGGO Stack is not installed in this project. Nothing to do.");
    if (found.legacy) io.out(`Note: ${LEGACY_FOUND}. ${LEGACY_NEXT}`);
    return EXIT.ok;
  }
  const rebuilt = found.install.state === "none" ? rebuildRecord(root) : null;
  if (rebuilt) {
    io.out(
      "The manifest is missing, so DOGGO Stack worked out what is its own from what this version ships. Files at its paths that do not match are treated as yours and kept."
    );
  }
  io.out(`DOGGO Stack ${manifest.runtime} will be taken out of ${root}`);
  show(io, planUninstall(root, manifest, { purge: false }));
  if (dryRun) {
    if (flags.has("--purge")) {
      const theirs = planUninstall(root, manifest, { purge: true }).items.filter((item) => item.purged);
      if (theirs.length > 0)
        io.out(`--purge would also delete what you made yourself: ${theirs.map((item) => item.path).join(", ")}`);
    }
    io.out('Dry run: nothing was removed. Run "doggo-stack uninstall" to remove it.');
    return EXIT.ok;
  }
  if (!flags.has("--yes") && !saidYes(io.ask("Remove DOGGO Stack from this project? [y/N] "))) {
    io.out("Nothing was removed.");
    return EXIT.failed;
  }
  let purge = false;
  if (flags.has("--purge")) {
    const theirs = planUninstall(root, manifest, { purge: true }).items.filter((item) => item.purged);
    if (theirs.length > 0) {
      io.out(`--purge also deletes what you made yourself: ${theirs.map((item) => item.path).join(", ")}`);
      if (!saidYes(io.ask("Delete these too? They cannot be brought back by DOGGO Stack. [y/N] "))) {
        io.out("Nothing was removed.");
        return EXIT.failed;
      }
      purge = true;
    }
  }
  const shown = JSON.stringify(planUninstall(root, manifest, { purge }).items);
  const done = withProject(root, "uninstall", () => {
    if (armedLoop(root)) return null;
    const current = record3();
    if (!current) return null;
    const fresh = planUninstall(root, current, { purge });
    if (JSON.stringify(fresh.items) !== shown) return null;
    commit(root, "uninstall", fresh.tx, null);
    return fresh;
  });
  if (!done) {
    io.err(
      'doggo-stack uninstall: the project changed while the list was on screen. Nothing was removed. Run "doggo-stack uninstall" again.'
    );
    return EXIT.failed;
  }
  io.out("DOGGO Stack was taken out of this project.");
  for (const item of rebuilt ? notOurs(rebuilt) : []) io.out(`Kept: ${item.path} (${item.note}).`);
  for (const item of done.items.filter((entry) => entry.action === "keep")) {
    const calls = item.class === "merged" && item.note.includes("was changed");
    const next2 = calls ? `It still calls ${RUNTIME_PATH}, which is gone now: remove the entry by hand.` : "It is yours now: delete it yourself if you do not need it.";
    io.out(`Kept: ${item.path} (${item.note}). ${next2}`);
  }
  return EXIT.ok;
}

// src/cli/main.ts
var commands = { init, uninstall, doctor, story, gate, next, status, loop, handoff, hook };
var USAGE = `doggo-stack ${version()}

Usage: doggo-stack <command> [options]

Commands:
  init        Set DOGGO Stack up in this project
                --dry-run   show what would be written, and write nothing
                --yes       do not ask before writing
  uninstall   Take DOGGO Stack out of this project again, once no loop is armed
                --dry-run   show what would be removed and kept, and remove nothing
                --yes       do not ask before removing
                --purge     also delete DOGGO Stack files that you edited to hold your own settings
  doctor      Check that the install is healthy, and say what to do about each problem
                --repair    put right an interrupted run, and rebuild a lost manifest
                --unattended   say whether an unattended run could start here, and what it would still ask
  story       Work with the project's stories
                new "<title>"   start a story, in Draft, at the next free number
                approve <id>    show a story's criteria by kind, and approve them, in a terminal
                start <id>      start an approved story, recording the content it starts from
                start <id> --loop [--mode <mode>] [--feature <name>]
                                also arm a loop, which works towards the story or the feature inside limits.
                                The mode is hitl, with a person in the loop, by default, or unattended, with
                                nobody at it: see docs/UNATTENDED.md before a first unattended run
                block <id> --reason "<why>" --do "<what a person should do>"
                                record why a story cannot go on
                unblock <id>    clear a story's blocker, in a terminal
                verify <id> AC-1:<test file> ...
                                name the test that shows each test criterion
                review <id> --finding "<severity>: <what>" ... | --clean
                                record a review of the current code
                signoff <id> [--evidence AC-3=<path>] [--note "AC-3=<what was checked>"]
                                sign off the manual criteria and confirm protected changes, in a terminal
                done <id>       close the story, when the evidence on the current code says so
  gate        Run the checks every story must pass, set in .doggo-stack/config.json, and record what they did
                --red       run the started story's tests, which must fail before its code is written
                baseline    record the checks that fail before any story starts, in a terminal
                approve     show how the gates differ from the approved ones, and approve them, in a terminal
  next        Say the one next action, who takes it and why, worked out from the files alone
                --json      as JSON, with a schema number
                --mode <mode>   the run mode: hitl, by default, or unattended
                --feature <name> | --story <id>   work towards one feature, or one story
                While a loop is armed, its mode and its goal are the default.
  status      Show every story, its phase, what blocks it and what needs you, and progress per feature
                --brief     the session digest: the active story, the last gate and the next action
                --json      as JSON, with a schema number
  loop        Work with the armed loop
                pause       disarm it, and say how its run went
  handoff     Keep a note for the next session, before the context is cleared. A new note replaces the last
                --step "<what is in progress>" --first "<the first thing to do>"
                --learned "<what was learned>"   also what the session found out, when it found something

Options:
  --version   Print the version
  --help      Print this help`;
async function main(argv, io = stdio) {
  const [first, ...rest] = argv;
  if (first === "--version" || first === "-v") {
    io.out(version());
    return EXIT.ok;
  }
  if (first === void 0 || first === "--help" || first === "-h" || first === "help") {
    io.out(USAGE);
    return EXIT.ok;
  }
  const command = Object.hasOwn(commands, first) ? commands[first] : void 0;
  if (!command) {
    io.err(`doggo-stack: unknown command "${first}". Run "doggo-stack --help" for the list.`);
    return EXIT.usage;
  }
  try {
    return await command(rest, io);
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(error.message);
      return EXIT.usage;
    }
    if (isExpected(error)) {
      io.err(`doggo-stack ${first}: ${error.message}`);
      return EXIT.failed;
    }
    throw error;
  }
}

// src/cli/bin.ts
process.exitCode = await main(process.argv.slice(2));
/*! Bundled license information:

js-yaml/dist/js-yaml.mjs:
  (*! js-yaml 5.5.0 https://github.com/nodeca/js-yaml @license MIT *)
*/

/*
Libraries bundled into this file, and their licences.

js-yaml 5.5.0 (MIT)

(The MIT License)

Copyright (C) 2011-2015 by Vitaly Puzrin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

---

jsonc-parser 3.3.1 (MIT)

The MIT License (MIT)

Copyright (c) Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
