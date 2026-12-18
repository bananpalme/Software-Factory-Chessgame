# Factory design

This document sets how the factory works. Every later step (labels, prompt, workflows, runner) follows it. If a later step needs something different, this document is updated first.

## 1. Overview

The factory has four parts. Each part does one job and nothing else.

- **GitHub** is the factory's memory. An issue is a task, its label is the state, the comments are the conversation (specification, questions, answers), and a pull request is the result. No state is kept anywhere else.
- **n8n** is the orchestrator. On a schedule it reads GitHub, decides which transitions to make, runs the AI refinement step, sets labels and writes comments. It never writes code and never merges.
- **The runner** (basic B) is a small Python program that n8n calls over HTTP. It does only what n8n cannot do: check out branch `issue-N`, start Claude Code with the task, stop it after 30 minutes, push the branch (whatever the outcome, so no work is lost), and report `done`, `question` or `stuck`. In basic A, you do this part by hand. The full contract is in [`runner-api.md`](runner-api.md).
- **The coding agent** (Claude Code) builds the task on its branch, writes and runs tests, and ends every run with a status line. It never changes labels and never touches `main`.

## 2. States

One state label per issue at a time. n8n replaces the old state label with the new one and keeps any other labels.

| Label | Set by | Entered when | Next states | Basic A | Basic B |
|---|---|---|---|---|---|
| `Ideas` | you | you create an issue (the issue template sets the label) | Refining | ✓ | ✓ |
| `Refining` | n8n | a new idea is picked up, or you commented on a draft | Ready for approval | ✓ | ✓ |
| `Ready for approval` | n8n | the AI's draft specification is posted | Refining, Approved | ✓ | ✓ |
| `Approved` | **only you** (in B also n8n after your answer, see `Waiting for you`) | you accept the specification, or you retry a task | Building | ✓ | ✓ |
| `Building` | n8n | the factory has room (no other issue is `Building`) | Your QA; B: Waiting for you, Stuck | ✓ you start the agent | ✓ the runner starts the agent |
| `Waiting for you` | n8n | the agent ended with `STATUS: QUESTION` | Approved | not used | ✓ |
| `Stuck` | n8n | the agent ended with `STATUS: STUCK`, crashed, or ran over 30 min | Approved (retry), Done (drop) | not used | ✓ |
| `Your QA` | n8n | a pull request from `issue-N` exists | Approved (sent back), Done | ✓ | ✓ |
| `Done` | n8n | the pull request is merged or closed, or the issue is closed | — | ✓ | ✓ |

## 3. Transitions

Each rule below is something n8n can check with the GitHub REST API. W1 to W4 are the workflows (section 4). "Owner" means your GitHub user, set once in each workflow's config.

| From → To | Who | Rule |
|---|---|---|
| (new) → Ideas | you | You create an issue from the Idea template. |
| Ideas → Refining | W1 | Open issue, label `Ideas`, author is the owner. W1 sets `Refining` **before** calling the AI. |
| Refining → Ready for approval | W1 | W1 posts the AI's draft as a comment with both markers, then sets the label. **Recovery:** any issue still in `Refining` at the next run (for example after a crash) is refined again. |
| Ready for approval → Refining | W1 | The newest comment is from the owner and has no `factory-bot` marker. W1 sends the whole conversation to the AI again. |
| Ready for approval → Approved | you | You replace the label. |
| Approved → Building | W2 | No open issue is labelled `Building`. Take the oldest `Approved` issue whose author is the owner **and** whose newest "labeled Approved" event (from the issue events API) has the owner as actor. W2 sets `Building` and posts a comment. In A, the comment holds the command to start the agent. In B, W2 first sends the task to the runner (`POST /tasks`), and only sets `Building` if the runner accepts it (`202`); otherwise nothing changes and W2 tries again next run. |
| Building → Waiting for you | W4 (B) | The runner's result is `question`. W4 posts the question as a comment and sets the label. |
| Waiting for you → Approved | W1 (B) | The newest comment is from the owner and has no `factory-bot` marker. |
| Building → Stuck | W4 (B) | The runner's result is `stuck` or failed, or the run took over 30 min. Safety net: also when the issue has been `Building` for over 35 min and the runner's `/health` does not show it working on that issue. |
| Stuck → Approved / closed | you | Set `Approved` to retry, or close the issue to drop it. |
| Building → Your QA | W3 (A) / W4 (B) | **A:** W3 sees an open pull request with head branch `issue-N` that was updated after the newest "labeled Building" event. That second check stops a sent-back task from jumping straight back to `Your QA`. **B:** the runner's result is `done`; W4 opens the pull request itself (or comments on the open one), then sets the label. W3 skips this rule in B, because the runner also pushes on a question, which would update an open pull request ([`runner-api.md`](runner-api.md) §6). |
| Your QA → Approved | you | You comment on what to fix, then set `Approved`. The pull request stays open, and the agent pushes to it (in B: the runner pushes). |
| Your QA → Done | W3 | The pull request for `issue-N` is merged or closed. W3 closes the issue if it is still open. |
| any → Done | W3 | The issue is closed (by you, or by `Closes #N` on merge) and does not have `Done` yet. |

## 4. Conventions

- **Branch:** `issue-N`, where N is the issue number. This is how a pull request is linked to its task.
- **Comment markers** (HTML comments, invisible on GitHub):
  - `<!-- factory-bot -->` on every comment the factory writes. A comment without it counts as yours.
  - `<!-- factory-spec -->` also on the AI's specification comment. The agent builds from the **newest** spec comment, plus your comments after it.
- **Pull request:** from `issue-N` into `main`, using the PR template. The body contains `Closes #N`, a summary, the test results and how to try it.
- **Agent status:** the last line of every agent run is `STATUS: DONE`, `STATUS: QUESTION: …` or `STATUS: STUCK: …`. In basic B, a `DONE` run also writes the pull request description between `<!-- pr-summary -->` and `<!-- /pr-summary -->`.
- **Mode:** W2, W3 and W4 have a `mode` setting in their Config node, `A` or `B`.
- **Runner:** port `8787`, reached from n8n at `http://host.docker.internal:8787`, every request with an `X-Runner-Token` header.
- **Dependencies:** the rough idea says `Depends on: #N`. The AI copies it into the specification. For now you decide when to approve (see section 8).
- **Workflow files:** `n8n/workflows/01-refine.json` (W1), `02-start-task.json` (W2), `03-track-prs.json` (W3), `04-collect-results.json` (W4, basic B).

## 5. Repository layout

```
/
├── CLAUDE.md                      rules for the coding agent
├── .claude/settings.json          Claude Code permissions (allow / deny)
├── .github/
│   ├── ISSUE_TEMPLATE/idea.md     sets the Ideas label
│   └── pull_request_template.md
├── factory/prompts/refine.md      the AI step's prompt and specification template
├── n8n/workflows/                 W1–W4 as JSON, imported into n8n by hand
├── runner/                        the Python runner (basic B)
├── scripts/setup-labels.sh        creates the state labels
├── chess/                         the product: src/ (logic), test/, ui/, index.html
└── docs/                          design.md, evaluation.md, report
```

## 6. Decisions

| # | Decision | Choice | Reason |
|---|---|---|---|
| D1 | Who posts as the factory | n8n uses your token. Every factory comment carries `<!-- factory-bot -->`. A separate bot account comes later (advanced). | It works today with one account, and the marker is enough to tell your comments from the factory's. |
| D2 | Where the refined specification lives | A new comment on each refinement. The issue text stays untouched. | It keeps your rough idea and every version of the specification, which is useful for review and evaluation. |
| D3 | Where the prompt lives | `factory/prompts/refine.md`. n8n reads it from `main` through the GitHub API on every run. | A prompt change is a reviewed pull request like any other change, and it needs no re-import into n8n. |
| D4 | Check who approved | W2 checks that the newest "labeled Approved" event was made by the owner. | "Only you approve" is checked, not just promised. |
| D5 | Retry | A retry reuses branch `issue-N` and its open pull request. | One task, one branch, one pull request makes linking and review simple. |
| D6 | Polling | Every 2 minutes for W2 to W4, and every 3 minutes for W1, because the AI call takes longer. | Fast enough for working, and well inside GitHub's rate limits. |

## 7. Permissions

| Part | May | May not | How it is enforced |
|---|---|---|---|
| You | write ideas, comment, set `Approved`, merge, close | — | — |
| n8n | read issues and pull requests, set state labels (except `Approved`, apart from the B case in section 2), comment; in B also open pull requests | push code, merge | Its fine-grained token has only Issues read/write, Pull requests read/write and Contents read. |
| Runner (B) | clone, create and push `issue-N` | push to `main`, force-push | the ruleset on `main`; its own token (Contents read/write, Issues and Pull requests read-only); `X-Runner-Token` so only n8n can start it |
| Coding agent | edit files, run tests, commit, push `issue-N`, open a pull request | push to `main`, force-push, merge, change labels | deny rules in `.claude/settings.json` and the branch rule on `main` |

**Nothing reaches `main` without review.** A GitHub ruleset on `main` requires a pull request before merging, blocks force pushes and blocks deletion. It has no bypass list, so it applies to the factory's tokens as well. Only you press Merge.

**Only you approve.** No workflow sets `Approved`, apart from W1 in basic B after your own answer. W2 refuses tasks that were approved by anyone other than the owner, or that were written by anyone else (D4).

## 8. Known limits (accepted for now)

- **Comments look like yours.** Until there is a bot account (D1), the factory's comments appear under your name, and the D4 check cannot tell you apart from n8n. The marker covers comments, but not who set a label.
- **Polling looks only at recent items.** Each poll reads the newest 100 issues, comments and events. That is fine for a project of this size.
- **Runs can overlap.** If one W1 run takes longer than its interval, the next one may start before it finishes, and an issue may get two drafts. This is rare, and harmless apart from noise.
- **No automatic dependency check.** You decide when a dependent task is approved. Blocking on open dependencies is a candidate for the advanced step.
- **n8n workflows are not live from the repo.** A merged change to `n8n/workflows/*.json` only takes effect when you import it into n8n by hand. That manual step is part of the quality check.

## Later (advanced candidates)

- separate bot account
- dependency blocking in W2
- a test gate before `Your QA` (the runner runs `node --test` itself)
- a limit on how many times a task may go through `Stuck`
- a cost and time log per task
