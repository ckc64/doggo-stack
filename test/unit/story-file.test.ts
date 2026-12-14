// S-010: a story file is read into its fields and its criteria, checked strictly, and the CLI writes only its own lines.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Approval,
  newStoryText,
  nextStoryId,
  parseStory,
  RECORD_END,
  RECORD_NOTICE,
  RECORD_START,
  StoryError,
  setApproval,
  setRecord,
  setStatus,
  slugify,
} from "../../src/core/story.ts";

const FILE = "docs/stories/S-007-sign-in.md";

// A story written by hand, with comments, odd spacing and look-alikes that must not be read as structure.
const SAMPLE = [
  "---",
  "# Written by hand. Comments and spacing must survive every write.",
  "id: S-007",
  'title: "Sign in with email"',
  "type: feature",
  "feature: auth",
  "after: [S-003, S-005]",
  "priority: 2",
  "points: 3",
  "tests:",
  "  - test/unit/sign-in.test.ts",
  "  - test/e2e/sign-in.test.ts",
  "status: Draft",
  "---",
  "",
  "## Story",
  "As a returning user I want to sign in with my email so that I reach my account.",
  "",
  "## Acceptance criteria",
  "",
  "| ID | Criterion | Verified by |",
  "| --- | :--- | --- |",
  "| AC-1 | A known email and the right password sign the user in | test |",
  "| AC-2 | A wrong password is refused \\| and the message says so | test |",
  "|AC-3|The page reads well on a phone|manual|",
  "",
  "Text after the table is kept as it is.",
  "",
  "### A sub heading inside the section",
  "",
  "```md",
  "## Acceptance criteria",
  "| AC-9 | Inside a code block, so not a criterion | test |",
  "<!-- doggo-stack:record:start -->",
  "```",
  "",
  "## Notes",
  "- Trailing spaces stay.   ",
  "",
  "<!-- doggo-stack:record:start -->",
  "<!-- written by the CLI at Done. Do not edit. -->",
  "<!-- doggo-stack:record:end -->",
  "",
].join("\n");

const EXPECTED = {
  id: "S-007",
  title: "Sign in with email",
  type: "feature",
  after: ["S-003", "S-005"],
  priority: 2,
  tests: ["test/unit/sign-in.test.ts", "test/e2e/sign-in.test.ts"],
  status: "Draft",
  approval: null,
  feature: "auth",
  points: 3,
  criteria: [
    { id: "AC-1", text: "A known email and the right password sign the user in", kind: "test", line: 23 },
    { id: "AC-2", text: "A wrong password is refused | and the message says so", kind: "test", line: 24 },
    { id: "AC-3", text: "The page reads well on a phone", kind: "manual", line: 25 },
  ],
  record: "",
};

// A small valid story, built from its front matter lines and a body.
const CRITERIA =
  "## Acceptance criteria\n| ID | Criterion | Verified by |\n|---|---|---|\n| AC-1 | It is there | manual |\n";
const BASE = ["id: S-001", "title: Minimal", "type: chore", "status: Draft"];
const story = (fields: string[], body = CRITERIA) => ["---", ...fields, "---", "", body].join("\n");
const swap = (from: string, to: string) => BASE.map((line) => (line === from ? to : line));

const SPEC = `sha256:${"a".repeat(64)}`;
const GATES = `sha256:${"b".repeat(64)}`;
const APPROVAL: Approval = { spec: SPEC, gates: GATES, date: "2026-12-10" };
const APPROVAL_LINE = `approval: { spec: "${SPEC}", gates: "${GATES}", date: "2026-12-10" }`;

// Checks that parsing fails with a StoryError that names the file, the line where known, and the problem.
function refused(text: string, pattern: RegExp, line: number | null) {
  assert.throws(
    () => parseStory(text, FILE),
    (error: unknown) => {
      assert.ok(error instanceof StoryError, `not a StoryError: ${error}`);
      assert.equal(error.file, FILE);
      assert.equal(error.line, line, `wrong line for: ${error.message}`);
      assert.match(error.message, pattern);
      assert.ok(error.message.startsWith(line === null ? `${FILE}: ` : `${FILE}:${line}: `), error.message);
      return true;
    },
  );
}

test("AC-1: a story file is read into its fields and its criteria", () => {
  assert.deepEqual(parseStory(SAMPLE, FILE), EXPECTED);
});

test("AC-1: optional fields have plain defaults when they are left out or left empty", () => {
  const expected = {
    id: "S-001",
    title: "Minimal",
    type: "chore",
    after: [],
    priority: null,
    tests: [],
    status: "Draft",
    approval: null,
    feature: null,
    points: null,
    criteria: [{ id: "AC-1", text: "It is there", kind: "manual", line: 11 }],
    record: null,
  };
  assert.deepEqual(parseStory(story(BASE), FILE), expected);
  const empty = story([...BASE, "after:", "tests:", "priority:", "feature:", "points:", "approval:"]);
  assert.deepEqual(parseStory(empty, FILE), { ...expected, criteria: [{ ...expected.criteria[0], line: 17 }] });
});

test("AC-1: an approval reads the same on one line or as a block", () => {
  const block = ["approval:", `  spec: ${SPEC}`, `  gates: ${GATES}`, "  date: 2026-12-10"];
  assert.deepEqual(parseStory(story([...BASE, APPROVAL_LINE]), FILE).approval, APPROVAL);
  assert.deepEqual(parseStory(story([...BASE, ...block]), FILE).approval, APPROVAL);
});

test("AC-2: unknown, missing and wrong fields are refused, with the file, the field and what is wrong", () => {
  const cases: [string[], RegExp, number | null][] = [
    [[...BASE, "owner: me"], /"owner" is not a story field\. The fields are: id, title, type/, 6],
    [[...BASE, "__proto__: {}"], /"__proto__" is not a story field/, 6],
    [BASE.filter((line) => !line.startsWith("type")), /"type" is missing/, null],
    [BASE.filter((line) => !line.startsWith("id")), /"id" is missing/, null],
    [swap("id: S-001", "id: 7"), /"id" must be S- and a number of three digits or more, such as S-001\. It is 7\./, 2],
    [swap("id: S-001", "id: S-1"), /"id" must be S- and a number.*It is "S-1"/, 2],
    [swap("title: Minimal", 'title: ""'), /"title" must be one line of text, and not empty/, 3],
    [swap("title: Minimal", "title: 2026"), /"title" must be one line of text.*Put it in double quotes/, 3],
    [swap("title: Minimal", 'title: "two\\nlines"'), /"title" must be one line of text/, 3],
    [swap("type: chore", "type: epic"), /"type" must be one of feature, fix, refactor, chore, docs\. It is "epic"/, 4],
    [swap("status: Draft", "status: Started"), /"status" must be one of Draft, Approved, Done\. It is "Started"/, 5],
    [[...BASE, "after: S-003"], /"after" must be a list of story ids, such as \[S-001\]\. It is "S-003"/, 6],
    [[...BASE, "after: [three]"], /"after" holds "three", which is not a story id/, 6],
    [[...BASE, "after: [S-001]"], /"after" names the story itself/, 6],
    [[...BASE, "after: [S-003, S-003]"], /"after" names S-003 twice/, 6],
    [[...BASE, "priority: high"], /"priority" must be a whole number, 1 or more\. It is "high"/, 6],
    [[...BASE, "priority: 0"], /"priority" must be a whole number, 1 or more\. It is 0/, 6],
    [[...BASE, "priority: 1.5"], /"priority" must be a whole number.*It is 1\.5/, 6],
    [[...BASE, "points: -2"], /"points" must be a whole number, 1 or more\. It is -2/, 6],
    [[...BASE, "tests: test/a.test.ts"], /"tests" must be a list of file paths/, 6],
    [
      [...BASE, "tests: [../outside.test.ts]"],
      /"tests" holds "\.\.\/outside\.test\.ts", which cannot be used: it is not a plain path inside the project/,
      6,
    ],
    [[...BASE, "tests: [/abs/a.test.ts]"], /"tests" holds "\/abs\/a\.test\.ts", which cannot be used/, 6],
    [[...BASE, "tests: [a.test.ts, a.test.ts]"], /"tests" names a\.test\.ts twice/, 6],
    [
      [...BASE, "feature: Auth Module"],
      /"feature" must be a short name in lower case letters, digits and hyphens, such as auth/,
      6,
    ],
    [[...BASE, "approval: { spec: x }"], /"approval" must hold spec, gates and date, and nothing else/, 6],
    [
      [...BASE, `approval: { spec: x, gates: "${GATES}", date: "2026-12-10" }`],
      /"approval" has a spec that is not a hash/,
      6,
    ],
    [
      [...BASE, `approval: { spec: "${SPEC}", gates: "${GATES}", date: "2026-02-30" }`],
      /"approval" has a date that is not a real date/,
      6,
    ],
    [[...BASE, "approval: yes"], /"approval" must hold spec, gates and date/, 6],
  ];
  for (const [fields, pattern, line] of cases) refused(story(fields), pattern, line);
});

test("AC-2: front matter that is not plain YAML fields is refused, with the line", () => {
  refused(story([...BASE, "status: Done"]), /the front matter is not valid YAML: duplicated mapping key/, 6);
  refused(story(["id: &one S-001", "title: *one", "type: chore", "status: Draft"]), /not valid YAML/, 3);
  refused(story([...BASE, "points: !!binary aGk="]), /not valid YAML: unknown scalar tag/, 6);
  refused(story(["id: S-001", "title: Minimal", "  type: chore", "status: Draft"]), /not valid YAML/, 4);
  refused(story(["- id", "- title"]), /the front matter must be a set of fields, such as "id: S-001"/, null);
  refused(story([]), /the front matter is empty/, null);
  refused(story(["# only a comment"]), /the front matter is empty/, null);
  refused(CRITERIA, /the file does not start with front matter\. The first line must be "---"/, 1);
  refused("---\nid: S-001\n", /the front matter has no closing "---" line/, 1);
});

test("AC-3: every criterion has a unique id and a kind, test or manual, and anything else is refused", () => {
  const table = (...rows: string[]) =>
    ["## Acceptance criteria", "| ID | Criterion | Verified by |", "|---|---|---|", ...rows, ""].join("\n");
  const at = 11; // the first row's line in these files
  refused(
    story(BASE, table("| AC-1 | One | test |", "| AC-1 | Two | test |")),
    /AC-1 is used twice, here and on line 11/,
    at + 1,
  );
  refused(story(BASE, table("| AC-1 | One | auto |")), /AC-1 is verified by "auto"\. It must be test or manual/, at);
  refused(story(BASE, table("| AC-1 | One | Test |")), /AC-1 is verified by "Test"\. It must be test or manual/, at);
  refused(
    story(BASE, table("| AC-1 | One |")),
    /this row of the criteria table has 2 cells\. It needs 3: ID, Criterion, Verified by/,
    at,
  );
  refused(
    story(BASE, table("| C-1 | One | test |")),
    /"C-1" is not a criterion id\. Use AC- and a number, such as AC-1/,
    at,
  );
  refused(story(BASE, table("| AC-1 |  | test |")), /AC-1 has no criterion text/, at);
  refused(
    story(BASE, table("| AC-1 | One | test |", "AC-2 | Two | test")),
    /part of the criteria table, because no blank line comes before it\. Start it with \|/,
    at + 1,
  );
  refused(story(BASE, table("| AC-1 | One | test |", "", "| AC-2 | Two | test |")), /a second table/, at + 2);

  const header = (head: string, line2 = "|---|---|---|") =>
    ["## Acceptance criteria", head, line2, "| AC-1 | One | test |", ""].join("\n");
  refused(
    story(BASE, header("| ID | What | Verified by |")),
    /the criteria table must start with the header \| ID \| Criterion \| Verified by \|/,
    9,
  );
  refused(
    story(BASE, header("| ID | Criterion | Verified by |", "| AC-0 | Zero | test |")),
    /the line under the criteria table's header must be \|---\|---\|---\|/,
    10,
  );
  refused(story(BASE, "## Story\nNo criteria here.\n"), /the story has no "## Acceptance criteria" section/, null);
  refused(
    story(BASE, "## Acceptance criteria\nTo be written.\n\n## Notes\n"),
    /the "Acceptance criteria" section has no table/,
    8,
  );
  refused(story(BASE, `${CRITERIA}\n${CRITERIA}`), /there are two "## Acceptance criteria" sections/, 13);
});

test("AC-3: an empty criteria table is read as no criteria, and approval refuses it later", () => {
  const text = story(BASE, "## Acceptance criteria\n| ID | Criterion | Verified by |\n|---|---|---|\n");
  assert.deepEqual(parseStory(text, FILE).criteria, []);
});

test("the record block must be whole: one start line and one end line, in that order", () => {
  refused(story(BASE, `${CRITERIA}\n${RECORD_START}\n`), /the record block has a start line and no end line/, 13);
  refused(story(BASE, `${CRITERIA}\n${RECORD_END}\n`), /the record block has an end line and no start line/, 13);
  refused(
    story(BASE, `${CRITERIA}\n${RECORD_END}\n${RECORD_START}\n`),
    /the record block's end line comes before its start line/,
    13,
  );
  const twice = `${RECORD_START}\n${RECORD_END}\n`;
  refused(story(BASE, `${CRITERIA}\n${twice}${twice}`), /there is more than one record block/, 15);
});

test("AC-4: setting the status changes the status line and no other byte", () => {
  const after = setStatus(SAMPLE, FILE, "Approved");
  assert.equal(after, SAMPLE.replace("status: Draft\n", "status: Approved\n"));
  assert.equal(parseStory(after, FILE).status, "Approved");
  // A value written over several lines is replaced whole.
  const spread = story(["id: S-001", "title: Minimal", "type: chore", "status:", "  Draft"]);
  assert.equal(setStatus(spread, FILE, "Done"), spread.replace("status:\n  Draft\n", "status: Done\n"));
});

test("AC-4: the approval is added after the status line, or replaced where it is, and nothing else moves", () => {
  const added = setApproval(SAMPLE, FILE, APPROVAL);
  assert.equal(added, SAMPLE.replace("status: Draft\n", `status: Draft\n${APPROVAL_LINE}\n`));
  assert.deepEqual(parseStory(added, FILE).approval, APPROVAL);

  const renewed: Approval = { spec: `sha256:${"c".repeat(64)}`, gates: GATES, date: "2026-12-11" };
  const renewedLine = `approval: { spec: "${renewed.spec}", gates: "${GATES}", date: "2026-12-11" }`;
  assert.equal(setApproval(added, FILE, renewed), SAMPLE.replace("status: Draft\n", `status: Draft\n${renewedLine}\n`));

  // A block written by a person or another tool is replaced with the one line form.
  const block = ["approval:", `  spec: ${SPEC}`, "", `  gates: ${GATES}`, "  date: 2026-12-10"].join("\n");
  const withBlock = story([...BASE.slice(0, 3), block, "# kept", "status: Draft"]);
  assert.equal(setApproval(withBlock, FILE, renewed), withBlock.replace(block, renewedLine));
});

test("AC-4: the record block is written between its markers, or added at the end, and nothing else moves", () => {
  const record = "| Gate | Result |\n|---|---|\n| test | passed |";
  const written = setRecord(SAMPLE, FILE, record);
  const block = `${RECORD_START}\n${RECORD_NOTICE}\n${RECORD_END}\n`;
  assert.equal(written, SAMPLE.replace(block, `${RECORD_START}\n${RECORD_NOTICE}\n${record}\n${RECORD_END}\n`));
  assert.equal(parseStory(written, FILE).record, record);
  // Writing it again replaces the old record.
  assert.equal(
    setRecord(written, FILE, "again"),
    SAMPLE.replace(block, `${RECORD_START}\n${RECORD_NOTICE}\nagain\n${RECORD_END}\n`),
  );

  const bare = story(BASE).trimEnd(); // no record block, and no line ending at the end
  const appended = setRecord(bare, FILE, record);
  assert.equal(appended, `${bare}\n\n${RECORD_START}\n${RECORD_NOTICE}\n${record}\n${RECORD_END}\n`);
});

test("AC-4: nothing is written into a file that does not read as a story, or that a write would break", () => {
  const broken = story([...BASE, "owner: me"]);
  assert.throws(() => setStatus(broken, FILE, "Approved"), StoryError);
  assert.throws(() => setApproval(broken, FILE, APPROVAL), StoryError);
  assert.throws(() => setRecord(broken, FILE, "x"), StoryError);
  // A record that holds a marker line would end the block early.
  assert.throws(() => setRecord(SAMPLE, FILE, `before\n${RECORD_END}\nafter`), StoryError);
  // Values the CLI would not write itself are refused before anything is changed.
  assert.throws(() => setApproval(SAMPLE, FILE, { ...APPROVAL, date: "10 December" }), StoryError);
});

test("AC-5: Windows line endings, and a byte order mark, read the same as Unix line endings", () => {
  const crlf = SAMPLE.replaceAll("\n", "\r\n");
  assert.deepEqual(parseStory(crlf, FILE), EXPECTED);
  assert.deepEqual(parseStory(`\uFEFF${SAMPLE}`, FILE), EXPECTED);
  assert.deepEqual(parseStory(`\uFEFF${crlf}`, FILE), EXPECTED);
});

test("AC-5: every write keeps the file's own line endings", () => {
  const crlf = SAMPLE.replaceAll("\n", "\r\n");
  const lone = /(^|[^\r])\n/;
  const approved = setApproval(setStatus(crlf, FILE, "Approved"), FILE, APPROVAL);
  assert.equal(approved, crlf.replace("status: Draft\r\n", `status: Approved\r\n${APPROVAL_LINE}\r\n`));
  const recorded = setRecord(approved, FILE, "line one\nline two");
  assert.ok(!lone.test(recorded), "a bare line feed was written into a file with Windows line endings");
  assert.equal(parseStory(recorded, FILE).record, "line one\nline two");
  const bare = story(BASE).replaceAll("\n", "\r\n");
  assert.ok(!lone.test(setRecord(bare, FILE, "x")));
  // A byte order mark stays where it is.
  assert.ok(setStatus(`\uFEFF${crlf}`, FILE, "Done").startsWith("\uFEFF---\r\n"));
});

test("a new story's text reads back as a Draft with the title as given", () => {
  const title = 'Quotes "inside", a colon: and a # mark';
  const created = parseStory(newStoryText("S-004", title), FILE);
  assert.equal(created.id, "S-004");
  assert.equal(created.title, title);
  assert.equal(created.status, "Draft");
  assert.equal(created.type, "feature");
  assert.equal(created.criteria.length, 1);
  assert.equal(created.record, "");
});

test("the next id is one more than the highest number taken, with three digits at least", () => {
  assert.equal(nextStoryId([]), "S-001");
  assert.equal(nextStoryId([1, 9]), "S-010");
  assert.equal(nextStoryId([12, 3]), "S-013");
  assert.equal(nextStoryId([999]), "S-1000");
});

test("a title becomes a short file name", () => {
  assert.equal(
    slugify("Story files: the format, the parser and `story new`"),
    "story-files-the-format-the-parser-and-story-new",
  );
  assert.equal(slugify("Café über naïve"), "cafe-uber-naive");
  assert.equal(slugify("Don't break the build"), "dont-break-the-build");
  assert.equal(slugify("  !!!  "), "story");
  assert.equal(slugify("数据"), "story");
  const long = slugify("one two three four five six seven eight nine ten eleven twelve thirteen");
  assert.ok(long.length <= 48 && !long.endsWith("-"), long);
  assert.equal(slugify("a".repeat(60)), "a".repeat(48));
});
