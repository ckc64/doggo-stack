import { cli, pinned } from "./command.ts";
// The policy (ARCHITECTURE section 10, TD-15, S-029): what the agent may never do, what needs a person's approval
// first, and what the project authorises standing. It lives in `.doggo-stack/config.json`. `init` renders it into
// the agent's own permission rules, and the guard hook reads it on every call, to catch what those rules miss.
//
// Each rule has an id, the words a refusal uses, and the patterns rendered into the agent's own rules. The patterns
// match a command line from its start, so they are only a first layer: the guard reads the command (guard.ts).

export const RULE_IDS = [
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
  "agent-settings",
] as const;
export type RuleId = (typeof RULE_IDS)[number];

export interface PolicyRule {
  // What the rule covers, as a refusal says it: "Force pushing ...".
  what: string;
  // Patterns over a command line, with `*` for any text, as the agent's own rules take them.
  commands: string[];
  // Project paths, with `**` for any depth.
  paths: string[];
  // True when the rule covers the agent's own settings files, which only its adapter knows.
  settings?: true;
}

export const CI_PATHS = [
  ".github/workflows/**",
  ".gitlab-ci.yml",
  ".circleci/**",
  "azure-pipelines.yml",
  "bitbucket-pipelines.yml",
  "Jenkinsfile",
  ".buildkite/**",
];

export const RULES: Record<RuleId, PolicyRule> = {
  "merge-pull-request": { what: "Merging a pull request", commands: ["gh pr merge *"], paths: [] },
  "force-push": {
    what: "Force pushing",
    commands: ["git push --force*", "git push -f*", "git push * --force*", "git push * -f*"],
    paths: [],
  },
  "push-default-branch": {
    what: "Pushing to the default branch",
    commands: ["git push * main", "git push * master", "git push *:main", "git push *:master"],
    paths: [],
  },
  "recursive-delete": {
    what: "A recursive delete",
    commands: ["rm -r*", "rm -R*", "rm -fr*", "rm -fR*", "rm --recursive*"],
    paths: [],
  },
  "hard-reset": { what: "git reset --hard", commands: ["git reset --hard*", "git reset * --hard*"], paths: [] },
  "git-clean": { what: "git clean", commands: ["git clean*"], paths: [] },
  "delete-branch": {
    what: "Deleting a branch",
    commands: ["git branch -d *", "git branch -D *", "git branch --delete *", "git push * --delete *"],
    paths: [],
  },
  publish: {
    what: "Publishing a package",
    commands: ["npm publish*", "pnpm publish*", "yarn publish*", "yarn npm publish*", "bun publish*", "cargo publish*"],
    paths: [],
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
      "helm upgrade *",
    ],
    paths: [],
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
      "cdk destroy*",
    ],
    paths: [],
  },
  "database-reset": {
    what: "Dropping or resetting a database",
    commands: ["prisma migrate reset*", "npx prisma migrate reset*", "dropdb *", "supabase db reset*"],
    paths: [],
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
      "go get *",
      "dart pub add *",
      "dart pub remove *",
      "flutter pub add *",
      "flutter pub remove *",
    ],
    paths: [],
  },
  "doggo-stack-config": { what: "Editing DOGGO Stack's config", commands: [], paths: [".doggo-stack/config.json"] },
  "ci-config": { what: "Editing CI configuration", commands: [], paths: CI_PATHS },
  "agent-settings": { what: "Editing the agent's settings", commands: [], paths: [], settings: true },
};

export interface Policy {
  // Denied, whatever the mode.
  never: RuleId[];
  // Asked about. Denied in unattended mode, where nobody can answer (TD-34).
  approval: RuleId[];
  // What the project allows an unattended run to do. Both off by default (S-040). `commit` lets the run commit each
  // story's work once it is Done, with the command `next` gives, on a branch that is not a default branch.
  // `commitOnDefaultBranch` lets it commit on a default branch as well.
  standing: { commit: boolean; commitOnDefaultBranch: boolean };
}

export const POLICY_DEFAULTS: Policy = {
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
    "agent-settings",
  ],
  standing: { commit: false, commitOnDefaultBranch: false },
};

// DOGGO Stack's own records: the guard denies the agent a direct edit to each, whatever the policy says, and names
// the command to use instead. The CLI checks them all the same (TD-02). These are only the first refusal.
// `native` marks the records that are also a deny rule in the agent's own settings: those that only a person's command
// writes. The local state is left out, because the CLI writes it when the agent runs it, and an agent's sandbox turns a
// deny rule into a path that nothing run inside it may write (S-032).
export const RECORDS: { path: string; instead: string; native: boolean }[] = [
  {
    path: ".doggo-stack/local/HANDOFF.md",
    instead: `The handoff note is written with \`${cli('handoff --step "<...>" --first "<...>"')}\`.`,
    native: false,
  },
  {
    path: ".doggo-stack/local/**",
    instead: `Evidence and local state are written by the CLI: \`${cli("gate")}\` records a gate run, and the \`story\` commands record the rest.`,
    native: false,
  },
  {
    path: ".doggo-stack/manifest.json",
    instead: `The manifest is the CLI's record of the install: \`${cli("doctor")}\` checks it.`,
    native: true,
  },
  {
    path: ".doggo-stack/approvals.json",
    instead: `Gates are approved by a person, with \`${cli("gate approve")}\` in their own terminal.`,
    native: true,
  },
  {
    path: ".doggo-stack/bin/**",
    instead: "The runtime is pinned to the installed version, and only installing DOGGO Stack again replaces it.",
    native: true,
  },
];

// The policy as permission rules, in terms no agent owns. Each adapter writes them in its agent's own syntax.
export type Permission =
  | { kind: "command"; pattern: string }
  | { kind: "path"; pattern: string }
  // The agent's own settings files.
  | { kind: "settings" };

export interface Permissions {
  deny: Permission[];
  ask: Permission[];
  allow: Permission[];
}

function ruleTerms(ids: RuleId[]): Permission[] {
  return ids.flatMap((id) => {
    const rule = RULES[id];
    return [
      ...rule.commands.map((pattern): Permission => ({ kind: "command", pattern })),
      ...rule.paths.map((pattern): Permission => ({ kind: "path", pattern })),
      ...(rule.settings ? [{ kind: "settings" } as Permission] : []),
    ];
  });
}

// What `init` renders. The records only a person's command writes are denied first. DOGGO Stack's own runtime is
// allowed, so the loop's commands do not prompt: the CLI still refuses what is a person's when no one is at a
// terminal (T9).
export function permissionsOf(policy: Policy): Permissions {
  const records: Permission[] = RECORDS.filter((record) => record.native).map((record) => ({
    kind: "path",
    pattern: record.path,
  }));
  return {
    deny: [...records, ...ruleTerms(policy.never)],
    ask: ruleTerms(policy.approval),
    allow: [{ kind: "command", pattern: pinned("*") }],
  };
}
