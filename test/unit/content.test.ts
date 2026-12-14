// The content DOGGO Stack installs, checked as each M3a story adds to it. S-021: what is always loaded stays within
// its budget, each skill keeps to one procedure with its run modes declared, every command named exists, and no rule
// of the constitution is said again in a skill. Each check is also run on made up content, so it is seen to catch what
// it is for. Later stories add the checks of their own skills below.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { claudeCode } from "../../src/adapters/claude-code/index.ts";
import { MODE_RESULTS } from "../../src/adapters/claude-code/modes.ts";
import { USAGE } from "../../src/cli/main.ts";
import { buildBundle } from "../../src/core/bundle.ts";
import { loadContent } from "../../src/core/content.ts";
import { UPDATE_DIR } from "../../src/core/evidence.ts";
import {
  alwaysLoaded,
  BUDGET,
  cliSurface,
  commandProblems,
  descriptionOf,
  frontMatter,
  namedCommands,
  repeated,
  skillProblems,
} from "../helpers/content-checks.ts";

const content = loadContent();
const CONSTITUTION = content["rules/doggo-stack.md"] ?? "";
const surface = cliSurface(USAGE);
// Every Markdown file shipped beside the constitution: the skills, the reviewer and the templates.
const shipped = Object.keys(content).filter((key) => key !== "rules/doggo-stack.md" && key.endsWith(".md"));
const skillFiles = Object.keys(content).filter((key) => /^skills\/[^/]+\/SKILL\.md$/.test(key));

// A workflow skill as S-021 asks for one: its modes in the front matter and one Modes table.
const skill = (body: string, metadata = "metadata:\n  modes: hitl, unattended\n") =>
  `---\nname: dig\ndescription: Finds the cause of a failed gate.\n${metadata}---\n\n${body}`;
const MODES_TABLE = "## Modes\n\n| Point | hitl | unattended |\n|---|---|---|\n| A fix | Asks | Proceeds |\n";

// ---------------------------------------------------------------- what ships

test("the content holds the constitution, skills, the reviewer and the memory templates, and nothing else", () => {
  const kinds =
    /^(rules\/doggo-stack\.md|skills\/[a-z]+\/[^/]+\.md|agents\/[a-z]+\.md|templates\/memory\/(PROJECT|DECISIONS|LEARNINGS)\.md)$/;
  for (const key of Object.keys(content)) assert.match(key, kinds);
  assert.ok(content["rules/doggo-stack.md"] && content["skills/doghouse/SKILL.md"]);
});

// ---------------------------------------------------------------- the constitution

test("AC-1: the constitution holds the workflow's invariants, and init installs it in place of the placeholder", () => {
  const rules: [string, RegExp][] = [
    ["route from disk with next", /`doggo-stack next`/],
    ["after a compaction too", /compaction/i],
    ["the CLI records every result", /CLI record/i],
    ["only the CLI writes Done", /only the CLI marks a story Done/i],
    ["never edit DOGGO Stack's records", /never edit .*`\.doggo-stack\/`.*record block/i],
    ["never weaken a test", /never delete, skip or loosen a test/i],
    ["a person's steps at a terminal", /approve, sign off and unblock are a person's, in a terminal/i],
  ];
  for (const [rule, pattern] of rules) assert.match(CONSTITUTION, pattern, rule);
  assert.doesNotMatch(CONSTITUTION, /placeholder/i);
  const installed = claudeCode
    .render(buildBundle(content))
    .find((op) => op.kind === "file" && op.path === ".claude/rules/doggo-stack.md");
  assert.equal(installed?.kind === "file" ? installed.content : null, CONSTITUTION);
});

test("AC-2: the constitution says that doggo-stack means the pinned runtime, never npx", () => {
  assert.match(CONSTITUTION, /`doggo-stack` means `node \.doggo-stack\/bin\/doggo-stack\.mjs`/);
  assert.match(CONSTITUTION, /never `npx`/);
});

// ---------------------------------------------------------------- the budget

test("AC-3: what is always loaded stays within its budget, item by item and in all", () => {
  const loaded = alwaysLoaded(content);
  assert.ok(loaded.constitution <= BUDGET.constitution, `constitution: ${loaded.constitution} tokens`);
  assert.ok(loaded.skills <= BUDGET.skills, `${loaded.skills} skills`);
  assert.ok(loaded.descriptions <= BUDGET.descriptions, `skill descriptions: ${loaded.descriptions} tokens`);
  for (const reviewer of loaded.reviewers)
    assert.ok(reviewer.tokens <= BUDGET.reviewer, `${reviewer.key}: ${reviewer.tokens} tokens`);
  assert.ok(loaded.total <= BUDGET.alwaysLoaded, `always loaded: ${loaded.total} tokens`);
});

test("AC-3: the count goes over when the constitution or the descriptions grow past their budget", () => {
  const big = { ...content, "rules/doggo-stack.md": "x".repeat(BUDGET.constitution * 3 + 3) };
  assert.ok(alwaysLoaded(big).constitution > BUDGET.constitution);
  const wordy = { ...content, "skills/wordy/SKILL.md": `---\nname: wordy\ndescription: ${"y".repeat(3000)}\n---\n` };
  assert.ok(alwaysLoaded(wordy).descriptions > BUDGET.descriptions);
  assert.ok(alwaysLoaded(wordy).total > BUDGET.alwaysLoaded);
});

// ---------------------------------------------------------------- each skill

test("AC-4 and AC-5: every skill shipped keeps to its budget and, for a workflow skill, to one procedure with its modes", () => {
  for (const key of skillFiles) assert.deepEqual(skillProblems(key.split("/")[1] as string, content[key] ?? ""), []);
});

test("AC-4: a skill whose body is over 1,500 tokens is caught", () => {
  const long = skill(`${MODES_TABLE}\n${"z".repeat(BUDGET.skillBody * 3 + 3)}\n`);
  assert.match(skillProblems("dig", long).join("\n"), /its body is \d+ tokens, over 1500/);
});

test("AC-5: a workflow skill with no modes declared, no Modes table, two of them, or a procedure for one mode is caught", () => {
  assert.deepEqual(skillProblems("dig", skill(`Steps.\n\n${MODES_TABLE}`)), []);
  assert.match(skillProblems("dig", skill(MODES_TABLE, "")).join(), /declares no run modes/);
  assert.match(skillProblems("dig", skill("Steps.\n")).join(), /0 Modes sections/);
  assert.match(skillProblems("dig", skill(`${MODES_TABLE}\n${MODES_TABLE}`)).join(), /2 Modes sections/);
  assert.match(
    skillProblems("dig", skill("## Modes\n\n| Point | hitl |\n|---|---|\n| A | B |\n")).join(),
    /no column for unattended/,
  );
  assert.match(skillProblems("dig", skill(`${MODES_TABLE}\n## Unattended\n\nDo it alone.\n`)).join(), /one procedure/);
  assert.match(
    skillProblems("dig", skill(MODES_TABLE, "metadata:\n  modes: solo\n")).join(),
    /"solo" is not a run mode/,
  );
  // A skill that runs no workflow need not declare modes.
  assert.deepEqual(skillProblems("doghouse", "---\nname: doghouse\ndescription: Setup.\n---\n\nSteps.\n"), []);
});

// ---------------------------------------------------------------- the commands named

test("AC-6: every doggo-stack command the constitution, the skills and the templates name exists and takes the options shown", () => {
  for (const key of ["rules/doggo-stack.md", ...shipped])
    assert.deepEqual(commandProblems(content[key] ?? "", surface), [], key);
  assert.ok(namedCommands(CONSTITUTION).length > 0, "the constitution names the commands it relies on");
});

test("AC-6: a command, subcommand or option that the CLI does not have is caught, in code spans and code blocks", () => {
  const text = [
    "Run `doggo-stack next --json`, then `doggo-stack story start S-001 --loop --feature auth`.",
    'Block it with `doggo-stack story block S-001 --reason "why" --do "what"`.',
    "Or `node .doggo-stack/bin/doggo-stack.mjs gate --red`.",
    "Never `doggo-stack story finish S-001`, `doggo-stack gate --fast` or `doggo-stack deploy`.",
    "```sh\ndoggo-stack status --brief\ndoggo-stack loop stop\n```",
  ].join("\n");
  assert.deepEqual(commandProblems(text, surface), [
    '"doggo-stack story finish S-001": story has no subcommand finish',
    '"doggo-stack gate --fast": gate takes no option --fast',
    '"doggo-stack deploy": there is no command deploy',
    '"doggo-stack loop stop": loop has no subcommand stop',
  ]);
});

test("AC-6: the CLI's list comes from its help, and has each command with its subcommands and options", () => {
  assert.deepEqual(
    [...surface.commands.keys()],
    ["init", "update", "uninstall", "doctor", "story", "gate", "next", "status", "loop", "handoff"],
  );
  assert.ok(surface.commands.get("story")?.subcommands.has("signoff"));
  assert.ok(surface.commands.get("gate")?.options.has("--red"));
  assert.ok(surface.commands.get("next")?.options.has("--feature"));
});

// ---------------------------------------------------------------- said once

test("AC-7: no rule of the constitution is written again in a skill or a template", () => {
  for (const key of shipped) assert.deepEqual(repeated(CONSTITUTION, content[key] ?? ""), [], key);
});

test("AC-7: a skill that copies a rule of the constitution is caught, and one that refers to it is not", () => {
  const rule = "Never delete, skip or loosen a test, or change the gates, to get a check to pass.";
  const constitution = `# Rules\n\n- ${rule}\n- Short.\n`;
  assert.deepEqual(repeated(constitution, `Steps.\n\n${rule.replace("a test, ", "a test,\n")}\n`), [rule]);
  assert.deepEqual(repeated(constitution, "Steps. The constitution's rule on tests holds.\n"), []);
});

// ---------------------------------------------------------------- S-022: the memory files and /doghouse

// Each memory file's budget (FR-205, MVP_SCOPE.md), which its template states so that whoever fills it in knows it.
const MEMORY: [string, RegExp][] = [
  ["PROJECT.md", /100 lines or fewer/],
  ["DECISIONS.md", /5 lines or fewer/],
  ["LEARNINGS.md", /60 lines or fewer/],
];

test("S-022 AC-1: the three memory templates ship, each short and stating its budget", () => {
  for (const [name, budget] of MEMORY) {
    const template = content[`templates/memory/${name}`] ?? "";
    assert.match(template, new RegExp(`^# ${name.replace(".md", "")}$`, "im"), name);
    assert.match(template, budget, `${name} states its budget`);
    assert.ok(template.split("\n").length <= 30, `${name} is a short template`);
  }
});

const DOGHOUSE = content["skills/doghouse/SKILL.md"] ?? "";

test("S-022 AC-3: /doghouse is a skill with work to do, no longer the placeholder", () => {
  assert.doesNotMatch(DOGHOUSE, /placeholder/i);
  for (const command of ["`doggo-stack doctor`", "`doggo-stack uninstall --dry-run`", "`doggo-stack uninstall --yes`"])
    assert.ok(DOGHOUSE.includes(command), command);
  assert.match(DOGHOUSE, /PROJECT\.md/);
  assert.match(DOGHOUSE, /\.doggo-stack\/config\.json/, "it proposes gates in the config");
});

test("S-022 AC-4: /doghouse shows each change first, leaves the gates' approval to a person, and never purges", () => {
  assert.match(DOGHOUSE, /show[^.]*before[^.]*(make|write|change)/i);
  assert.match(DOGHOUSE, /never run `doggo-stack gate approve`[^.]*\./i);
  assert.match(DOGHOUSE, /`doggo-stack gate approve`[^.]*terminal/i);
  assert.match(DOGHOUSE, /never run `doggo-stack uninstall --purge`/i);
});

// ---------------------------------------------------------------- S-053: an update, which a person runs

const UPDATE_COMMAND = "`npx doggo-stack@latest update`";

// The part of a skill under the heading that has this word, up to the next heading.
const sectionOf = (text: string, word: string) =>
  new RegExp(`^## [^\\n]*\\b${word}\\b[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "im").exec(text)?.[1] ?? "";

// The numbered steps of a section, each with its number taken off.
const stepsOf = (section: string) =>
  section
    .split("\n")
    .filter((line) => /^\d+\. /.test(line))
    .map((line) => line.replace(/^\d+\. /, ""));

// Where a step that matches comes among the steps, -1 when none does.
const stepWith = (steps: string[], pattern: RegExp) => steps.findIndex((step) => pattern.test(step));

test("S-053 AC-1: asked to update, /doghouse says which version is installed, then gives the person the command for their own terminal", () => {
  const section = sectionOf(DOGHOUSE, "update");
  const steps = stepsOf(section);
  const version = stepWith(steps, /`doggo-stack doctor`[^.]*\bversion\b[^.]*\binstalled\b/i);
  const command = stepWith(steps, /npx/);
  assert.equal(version, 0, "the version comes first");
  assert.ok(command > version, "then the command");
  const step = steps[command] ?? "";
  assert.ok(step.includes(UPDATE_COMMAND), step);
  assert.match(step, /\bgive\b[^.]*\bin their own terminal\b/i);
  assert.match(step, /\bplan\b[^.]*\banswer\b/i, "they see the plan and answer it there");
  assert.doesNotMatch(DOGHOUSE, /no update command|\bM4\b/i, "the old section is gone");
});

test("S-053 AC-2: once the update is done, /doghouse runs doctor, compares each file they had changed, and writes a merge only once they agree", () => {
  const steps = stepsOf(sectionOf(DOGHOUSE, "update"));
  const order = [
    stepWith(steps, /npx/),
    stepWith(steps, /\bonce they say\b[^.]*\bdone\b[^.]*`doggo-stack doctor`/i),
    stepWith(steps, /\bcompare\b/i),
    stepWith(steps, /\bmerged\b/i),
  ];
  assert.ok(!order.includes(-1), `the command, doctor, the two copies and the merged text are all there: ${order}`);
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "in that order",
  );
  // Each file that was kept and that this version still ships has its copy there, also a link, which doctor does not
  // call modified.
  assert.ok(
    steps.some((step) => step.includes(`Each file in \`${UPDATE_DIR}/\` is the new copy of the one at that path`)),
    "it says where the new copies are, and that each is of a file they had changed",
  );
  // With their copy and the new one alone, a line that the new version dropped looks like one of theirs.
  const compare = steps[order[2] as number] ?? "";
  assert.match(compare, /\bcompare each with theirs\b/i);
  assert.match(compare, /\bgit history\b[^.]*\bstarted from\b/i);
  const merge = steps[order[3] as number] ?? "";
  assert.match(merge, /\bfor each\b/i);
  assert.match(merge, /\bpropose\b[^.]*\bmerged\b/i);
  assert.match(merge, /\bonly once they agree\b/i);
  // What the person takes out of the policy stays in force until an update (F-30).
  assert.match(sectionOf(DOGHOUSE, "update"), /^The update also takes a rule they removed from the policy out\b/m);
  // A changed runtime has its copy there too. It is a program that hooks run, so nobody merges it: the person puts the
  // new one in, as the update told them. Before that, an older one refuses the newer install, so doctor runs again.
  const runtime = steps.find((step) => /\bif the runtime is there\b/i.test(step)) ?? "";
  assert.match(runtime, /\bnever merge it\b[^.]*\bthey first do the step the update printed for it\b/i);
  assert.match(runtime, /\bthen run `doctor` once more\b/i);
});

test("S-053 AC-3: /doghouse never runs the update itself, and npx is in no skill but as the person's command", () => {
  assert.match(sectionOf(DOGHOUSE, "update"), /never run it yourself/i);
  for (const key of shipped)
    for (const line of (content[key] ?? "").split("\n")) {
      if (!/\bnpx\b/.test(line)) continue;
      assert.equal(key, "skills/doghouse/SKILL.md", line);
      assert.equal(line.replaceAll(UPDATE_COMMAND, "").search(/\bnpx\b/), -1, `another use of npx: ${line}`);
      assert.match(line, /\btheir own terminal\b/i, line);
    }
});

test("S-053 AC-3: of the steps that doctor gives, /doghouse offers to run only those of the project's own runtime", () => {
  const section = sectionOf(DOGHOUSE, "install");
  assert.match(section, /\boffer to run\b[^.]*\bcommand starts with `node \.doggo-stack\/`/i);
  assert.match(section, /\bany other is the person's to run\b/i);
});

test("S-053 AC-4: /doghouse with the update in it stays inside its budget, and so does what is always loaded", () => {
  assert.ok(stepsOf(sectionOf(DOGHOUSE, "update")).length > 0, "the update is in it");
  assert.deepEqual(skillProblems("doghouse", DOGHOUSE), []);
  const loaded = alwaysLoaded(content);
  assert.ok(loaded.constitution <= BUDGET.constitution, `constitution ${loaded.constitution}`);
  assert.ok(loaded.descriptions <= BUDGET.descriptions, `descriptions ${loaded.descriptions}`);
  assert.ok(loaded.total <= BUDGET.alwaysLoaded, `all ${loaded.total}`);
  assert.match(descriptionOf(DOGHOUSE), /\bupdate/i, "the description says that it helps with an update");
});

test("S-053: before the gates are approved, /doghouse has the checks run once, what they change committed, and the files they read named", () => {
  const steps = stepsOf(sectionOf(DOGHOUSE, "gates"));
  const approve = stepWith(steps, /`doggo-stack gate approve`/);
  const once = stepWith(steps, /\brun\b[^.]*\bonce\b/i);
  assert.ok(once !== -1 && once < approve, `the checks run before the approval: ${once}, ${approve}`);
  assert.match(steps[once] ?? "", /\bchange[sd]?\b[^.]*\bcommit/i);
  // A list there takes the place of the default, so the default's own entries have to be found and kept.
  const sensitive = stepWith(steps, /`paths\.sensitive`/);
  assert.ok(sensitive !== -1 && sensitive < approve, `the files are named before the approval: ${sensitive}`);
  assert.match(steps[sensitive] ?? "", /\breplaces\b/i);
  // A list that the project has already is the one in force, and is added to.
  assert.match(steps[sensitive] ?? "", /\blist in force\b[^.]*\bpropose that list with\b[^.]*\badded\b/i);
  // A story with tests cannot run when no gate has `files`, and the config is refused when two have it.
  assert.match(steps.join(" "), /\bone gate, and only one, needs `files`/i);
  // test/e2e/build.test.ts checks that the runtime has the list under this name.
  assert.match(steps[sensitive] ?? "", /`DEFAULT_SENSITIVE_PATHS`/);
  // `init` proposes gates as well, and they need the same look.
  const lead = sectionOf(DOGHOUSE, "gates").split("\n1. ")[0] ?? "";
  assert.match(lead, /\bafter `init`/i);
});

// ---------------------------------------------------------------- S-046: a linter or a formatter of the project's

test("S-046 AC-5: /doghouse offers the change to a linter's config, shows it first, and makes it only once the person agrees", () => {
  const section = /^## [^\n]*\blinter\b[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/im.exec(DOGHOUSE)?.[1] ?? "";
  assert.match(section, /`doggo-stack doctor`[^.]*note/i, "it starts from what doctor says");
  for (const tool of ["Biome", "ESLint", "Prettier"]) assert.ok(section.includes(tool), tool);
  const steps = [/\boffer\b/i, /\bshow\b[^.]*\bchange\b/i, /\bonly once (they|the person) agrees?\b/i].map((step) =>
    section.search(step),
  );
  assert.ok(!steps.includes(-1), `offer, show and agree are all there: ${steps}`);
  // What puts the files back after a formatter run: the person's steps, with a commit first, so that no edit is lost.
  const back = section.slice(section.search(/formatter has already changed/i));
  const order = [
    /\badd the lines first\b/i,
    /\bcommit comes first\b/i,
    /\bafterwards\b[^.]*\bdiff\b[^.]*\btheir own\b/i,
  ].map((step) => back.search(step));
  assert.ok(!order.includes(-1), `the lines, the commit and the diff are all there: ${order}`);
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "in that order",
  );
  assert.match(back, /in their own terminal[^.]*\. Do none of them yourself/i, "the steps are the person's");
  assert.deepEqual(
    steps,
    [...steps].sort((a, b) => a - b),
    "in that order",
  );
});

// ---------------------------------------------------------------- S-023: /chew

const CHEW = content["skills/chew/SKILL.md"] ?? "";

test("S-023 AC-2: /chew makes each story with story new, in Draft, and gives the approve command rather than running it", () => {
  assert.match(CHEW, /`doggo-stack story new "<title>"`/);
  assert.match(CHEW, /in Draft/);
  assert.match(CHEW, /`doggo-stack story approve S-\d+`/);
  assert.match(CHEW, /own terminal/);
  assert.match(CHEW, /never run `doggo-stack story approve`/i);
});

test("S-023 AC-3: /chew's description says its job plainly: an idea into stories with criteria", () => {
  const description = descriptionOf(CHEW);
  for (const word of [/\bidea\b/i, /\bstories\b/i, /\bcriteria\b/i]) assert.match(description, word);
});

// ---------------------------------------------------------------- S-024: /dig

const DIG = content["skills/dig/SKILL.md"] ?? "";

test("S-024 AC-1: /dig reads the summary and the full log, states the cause and its evidence, then makes its fix and runs the gate", () => {
  assert.match(DIG, /summary/i);
  assert.match(DIG, /full log/i);
  assert.match(DIG, /`\.doggo-stack\/local\/evidence\/<id>\/gate\.<check>\.log`/);
  const cause = DIG.indexOf("**Cause:**");
  const evidence = DIG.indexOf("**Evidence:**");
  const gate = DIG.indexOf("`doggo-stack gate`");
  assert.ok(
    cause > 0 && evidence > cause && gate > evidence,
    "the cause and its evidence come before the fix and the gate",
  );
});

test("S-024 AC-2: /dig blocks the story with a reason and what a person should do, and stops", () => {
  assert.match(DIG, /`doggo-stack story block <id> --reason "[^"]+" --do "[^"]+"`/);
  assert.match(DIG, /\bstop\b/i);
});

test("S-024 AC-3: /dig takes the number of attempts from next, and states none of its own", () => {
  assert.match(DIG, /`doggo-stack next`/);
  assert.match(DIG, /maxFixAttempts|attempts? the run allows|allows another/i);
  const prose = frontMatter(DIG).body.replace(/^\s*\d+\.\s/gm, "");
  assert.doesNotMatch(prose, /\d|\b(once|twice|one|two|three|single)\b/i);
});

// ---------------------------------------------------------------- S-025: /stay

const STAY = content["skills/stay/SKILL.md"] ?? "";

test("S-025 AC-1: /stay saves the note with handoff, in its three parts, pointing to files rather than copying them", () => {
  assert.match(STAY, /doggo-stack handoff --step "[^"]+" --learned "[^"]+" --first "[^"]+"/);
  assert.match(STAY, /only what the files do not say/i);
  assert.match(STAY, /point to files/i);
});

test("S-025 AC-3: /stay keeps lasting lessons in LEARNINGS.md within its budget, and asks before a clear in hitl", () => {
  assert.match(STAY, /`LEARNINGS\.md`/);
  assert.match(STAY, /60 lines/);
  assert.match(
    STAY,
    /`docs\/memory\/`, unless `paths\.workspace` in `\.doggo-stack\/config\.json` names another workspace/,
  );
  assert.match(STAY, /\| The note is saved \| Ask[^|]*clear[^|]*\|/);
  assert.match(STAY, /`\/clear`[^.]*`\/unleash`/);
});

// ---------------------------------------------------------------- S-026: watchdog and /watchdog

const REVIEWER = content["agents/watchdog.md"] ?? "";
const WATCHDOG = content["skills/watchdog/SKILL.md"] ?? "";

test("S-026 AC-1: the watchdog subagent's tools only read, and its Bash goes through the reviewer's guard", () => {
  const { data, body } = frontMatter(REVIEWER);
  assert.equal(data.name, "watchdog");
  assert.deepEqual(String(data.tools).split(/,\s*/), ["Read", "Grep", "Glob", "Bash"]);
  const hooks = data.hooks as { PreToolUse?: { matcher: string; hooks: { type: string; command: string }[] }[] };
  assert.deepEqual(hooks.PreToolUse, [
    {
      matcher: "Bash",
      hooks: [
        {
          type: "command",
          command: 'node "$CLAUDE_PROJECT_DIR/.doggo-stack/bin/doggo-stack.mjs" hook claude-code PreToolUse reviewer',
        },
      ],
    },
  ]);
  assert.match(body, /asks? no questions/i);
  for (const severity of ["critical", "high", "medium", "low"]) assert.match(body, new RegExp(`\\b${severity}\\b`));
  assert.match(body, /these four severities and no others, even when your brief names a different scale/i);
});

test("S-026 AC-2: /watchdog hands the review to the subagent and shows its findings, without reviewing itself", () => {
  assert.match(WATCHDOG, /`watchdog` subagent/);
  assert.match(WATCHDOG, /do not review in this context yourself/i);
  assert.match(WATCHDOG, /show its findings/i);
  assert.match(WATCHDOG, /Give it nothing more[^.]*not what to look for, and not a scale of severities/);
});

test("S-026 AC-4: a review of the started story is recorded with story review, finding by finding or clean, and nothing else is", () => {
  assert.match(WATCHDOG, /`doggo-stack story review <id> --finding "<severity>: <what>"/);
  assert.match(WATCHDOG, /`doggo-stack story review <id> --clean`/);
  assert.match(WATCHDOG, /anything else is shown, and not recorded/i);
});

// ---------------------------------------------------------------- S-027: /unleash

const UNLEASH = content["skills/unleash/SKILL.md"] ?? "";

test("S-027 AC-1: /unleash arms a loop, then asks next, takes its one action, asks again, and ends saying how", () => {
  assert.match(UNLEASH, /`doggo-stack story start <id> --loop`/);
  assert.match(UNLEASH, /`doggo-stack next --json`/);
  assert.match(UNLEASH, /the one action/i);
  for (const end of ["Done", "Blocked", "Waiting", "Budget"]) assert.match(UNLEASH, new RegExp(`\\*\\*${end}:\\*\\*`));
});

test("S-027 AC-2: a person's commands appear only as commands for the person, who runs them", () => {
  const personal = /doggo-stack (story (approve|signoff|unblock)|gate (approve|baseline))/;
  for (const line of UNLEASH.split("\n")) if (personal.test(line)) assert.match(line, /person/i, line);
  for (const action of ["approve-gates", "approve", "unblock", "signoff"])
    assert.match(UNLEASH, new RegExp(`\\| [^|]*\`${action}\`[^|]*\\| Give the person`), action);
  assert.match(UNLEASH, /Never run it yourself/);
});

test("S-027 AC-3: /unleash hands over to /chew, /dig, watchdog and /stay", () => {
  assert.match(UNLEASH, /\| `plan` \| Hand over to `\/chew`/);
  assert.match(UNLEASH, /\| `fix` \| After a failed gate, hand over to `\/dig`/);
  assert.match(UNLEASH, /\| `review` \| [^|]*`watchdog` subagent[^|]*story's id and file and nothing more/);
  assert.match(UNLEASH, /hand over to `\/stay`/);
  assert.match(UNLEASH, /100,000 tokens/);
  assert.match(UNLEASH, /After each story is Done, the last one of a run included/);
  assert.match(UNLEASH, /before the next action, even when the person has just said to go on/);
  assert.match(
    UNLEASH,
    /\| `done` \| Run its `command`\. Then, before anything else, hand over to `\/stay`, even when the run ends here\. \|/,
  );
});

test("S-027 AC-4: the story's tests are written and seen failing with gate --red before its code", () => {
  assert.match(UNLEASH, /\| `red` \| Write the story's tests[^|]*`doggo-stack gate --red`[^|]*fail[^|]*before/);
});

// S-044 AC-4 changed this test: until M3b was done it checked that nothing offered unattended mode (TD-41 item 2).
test("S-027 AC-5: the mode is hitl by default, and unattended mode is offered by /unleash and the help alone", () => {
  for (const key of Object.keys(content).filter((name) => /^(skills\/[^/]+\/SKILL|agents\/[^/]+)\.md$/.test(name))) {
    const { data } = frontMatter(content[key] ?? "");
    const offered = /unattended/i.test(`${data.description ?? ""} ${data["argument-hint"] ?? ""}`);
    assert.equal(offered, key === "skills/unleash/SKILL.md", key);
  }
  assert.match(USAGE, /unattended/);
  assert.match(UNLEASH, /with none, it is `hitl`/);
});

// ---------------------------------------------------------------- S-042: the skills in an unattended run

const modesRow = (text: string, point: string) =>
  text.split("\n").find((line) => line.startsWith(`| ${point} |`)) ?? "";
const unattendedCell = (text: string, point: string) => modesRow(text, point).split("|")[3]?.trim() ?? "";

test("S-042 AC-2: /stay in unattended mode saves the note, ends the run once next says stop, and says the note is saved", () => {
  const cell = unattendedCell(STAY, "The note is saved");
  assert.match(cell, /^The note ends the run at the context budget\./);
  assert.match(cell, /when it says `commit`, run that command first and ask again/);
  assert.match(cell, /When it says `stop`, run its `command`, end the run, and say that the note is saved$/);
  // The note is saved first, with handoff.
  assert.ok(STAY.indexOf("doggo-stack handoff --step") < STAY.indexOf("## Modes"));
});

test("S-042 AC-3: /chew in unattended mode takes each recommended answer, lists it under Assumptions, and leaves every story in Draft", () => {
  assert.match(CHEW, /The mode is the argument, as in `\/chew unattended`/);
  assert.equal(
    unattendedCell(CHEW, "An open choice with an answer to recommend"),
    'Take the recommended answer, and list it under "Assumptions" in the notes of each story it touches',
  );
  assert.equal(unattendedCell(CHEW, "The stories, before any file is made"), "Go on");
  assert.match(CHEW, /`doggo-stack story new "<title>"`\. It makes the file in Draft/);
  assert.match(
    CHEW,
    /Never run `doggo-stack story approve` yourself: every story stays in Draft until a person approves it, in either mode\./,
  );
});

test("S-042 AC-4: a choice with no answer to recommend is not guessed: no story that depends on it is drafted, and it is reported", () => {
  assert.equal(
    unattendedCell(CHEW, "An open choice with no answer to recommend"),
    "Draft no story that depends on it, and report the question at the end",
  );
  const end = CHEW.slice(CHEW.indexOf("## End"));
  assert.match(
    end,
    /In unattended mode, list next each open question that no story was drafted for, with what it holds back/,
  );
});

test("S-042 AC-5: /unleash unattended, with no goal, takes the word as the mode, and the goal is what next names", () => {
  const start = UNLEASH.slice(UNLEASH.indexOf("## Start"), UNLEASH.indexOf("## The loop"));
  assert.match(start, /With none, it is what `doggo-stack next` names\./);
  assert.match(
    start,
    /or stand alone, as in `\/unleash unattended`: a word that is a mode, `hitl` or `unattended`, is never taken for a goal, and with none, it is `hitl`\./,
  );
  assert.match(start, /`--mode <mode>` for a mode other than `hitl`/);
});

// ---------------------------------------------------------------- S-044: offering unattended mode

// Read as Unix text: a Windows checkout gives the guide CRLF line endings.
const GUIDE = readFileSync(new URL("../../docs/UNATTENDED.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const BYPASS = /bypassPermissions|dangerously-skip-permissions|bypass permission mode/;

test("S-044 AC-1: the CLI's help lists the values of --mode, hitl and unattended", () => {
  assert.match(USAGE, /--mode <mode> {3}the run mode: hitl, by default, or unattended\n/);
  const start = USAGE.slice(USAGE.indexOf("start <id> --loop [--mode <mode>]"), USAGE.indexOf("block <id>"));
  assert.match(start, /The mode is hitl, with a person in the loop, by default, or unattended/);
  assert.match(start, /docs\/UNATTENDED\.md/);
  assert.ok(surface.commands.get("doctor")?.options.has("--unattended"), "doctor --unattended is not in the help");
});

test("S-044 AC-2: /unleash's argument hint names unattended mode, and what is always loaded stays inside its budget", () => {
  const { data } = frontMatter(UNLEASH);
  assert.match(String(data["argument-hint"]), /\[hitl \| unattended\]/);
  assert.match(String(data.description), /unattended/);
  const loaded = alwaysLoaded(content);
  assert.ok(loaded.descriptions <= BUDGET.descriptions, `skill descriptions: ${loaded.descriptions} tokens`);
  assert.ok(loaded.total <= BUDGET.alwaysLoaded, `always loaded: ${loaded.total} tokens`);
});

test("S-044 AC-3: the guide says what a run does and never does, and names what a safe start needs", () => {
  assert.match(GUIDE, /^## What a run does$/m);
  assert.match(GUIDE, /^## What a run never does$/m);
  for (const [what, pattern] of [
    ["doctor --unattended", /`doggo-stack doctor --unattended`/],
    ["the commit authorisation", /commit authorisation, `policy\.standing\.commit`/],
    ["the sandbox", /`"sandbox": \{ "enabled": true \}`/],
    ["a platform cap for a headless run", /headless run[^\n]*\n+```sh\n[^\n]*--max-budget-usd/],
  ] as [string, RegExp][])
    assert.match(GUIDE, pattern, what);
  // Every mode where a refusal was seen, on the version it was seen on, so the guide follows S-039's table.
  for (const result of MODE_RESULTS.filter((entry) => entry.refused)) {
    assert.match(GUIDE, new RegExp(`\`${result.mode}\``), result.mode);
    assert.ok(GUIDE.includes(`Claude Code ${result.seenOn}`), result.seenOn);
  }
  // Every doggo-stack command the guide names is one the CLI has.
  assert.deepEqual(commandProblems(GUIDE, surface), []);
});

test("S-044 AC-3: the guide never recommends the bypass permission mode", () => {
  const lines = GUIDE.split("\n").filter((line) => BYPASS.test(line));
  assert.ok(lines.length > 0, "the guide does not warn against the bypass mode");
  for (const line of lines) assert.match(line, /^Never use the bypass permission mode/, line);
  // The modes it tells a person to start in leave bypass out.
  const start =
    GUIDE.split("\n").find((line) => line.startsWith("Start Claude Code in one of these permission modes")) ?? "";
  assert.ok(start.length > 0);
  assert.doesNotMatch(start, BYPASS);
  assert.doesNotMatch(GUIDE, /headless run[^\n]*\n+```sh\n[^\n]*(bypass|dangerously)/);
});

test("S-044 AC-3: a guide that recommends the bypass mode, or names no cap, is caught", () => {
  const recommends = GUIDE.replace("`acceptEdits`, `auto`", "`bypassPermissions`, `acceptEdits`, `auto`");
  const start =
    recommends.split("\n").find((line) => line.startsWith("Start Claude Code in one of these permission modes")) ?? "";
  assert.match(start, BYPASS);
  assert.doesNotMatch(GUIDE.replace(/--max-budget-usd/g, ""), /headless run[^\n]*\n+```sh\n[^\n]*--max-budget-usd/);
});

// ---------------------------------------------------------------- S-047: commands in a form that runs

const RUNS = "node .doggo-stack/bin/doggo-stack.mjs";

test("S-047 AC-1: the constitution says what its short name stands for, as the CLI prints it, and the skills keep the short name", () => {
  const constitution = content["rules/doggo-stack.md"] ?? "";
  assert.ok(constitution.includes(`\`doggo-stack\` means \`${RUNS}\``), "the constitution does not define the name");
  for (const [key, text] of Object.entries(content))
    if (key.startsWith("skills/")) assert.ok(!text.includes(RUNS), `${key} writes the long form`);
});

test("S-047 AC-1: the guide says that the CLI prints commands that run, and what its own short name stands for", () => {
  const line = GUIDE.split("\n").find((text) => text.includes(RUNS)) ?? "";
  assert.match(line, /^- /);
  assert.match(line, /DOGGO Stack prints[^.]*\bruns?\b/);
  assert.match(line, /`doggo-stack` in this guide as short for that/);
});
