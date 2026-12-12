---
name: watchdog
description: Has the watchdog reviewer, a subagent with a fresh context, review a story's changes or anything you name, and shows its findings by severity. Use it whenever you want code reviewed.
metadata:
  modes: hitl, unattended
---

# /watchdog

Get a review from the `watchdog` subagent, which did not write the code and starts with a fresh context. Do not review in this context yourself: hand the review over, and show what comes back.

## Hand it over

1. Decide what is reviewed. With no request, or when the person names the started story, it is that story: `doggo-stack status --brief` names it. Otherwise it is what the person named: files, a branch, or changes.
2. Start the `watchdog` subagent with a short brief: for a story, its id and the path of its file; otherwise what to review. Give it nothing more, since it reads the rest itself: not what to look for, and not a scale of severities, since it has its own and the CLI records only those.

## Show and record

1. Show its findings as it returned them, most severe first, or that it found none.
2. When the review was of the started story, record it through the CLI, with every finding: `doggo-stack story review <id> --finding "<severity>: <what>"`, giving `--finding` once for each. With no findings: `doggo-stack story review <id> --clean`. A critical or high finding keeps the story from Done until it is fixed and reviewed again.

A review of anything else is shown, and not recorded.

## Modes

| Point | hitl | unattended |
|---|---|---|
| The review | The reviewer asks no questions | The same |
