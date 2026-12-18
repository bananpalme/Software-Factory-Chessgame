# Runner contract (basic B)

The runner is a small Python program on my own machine. It does only what n8n cannot do: it keeps a copy of the repository, starts the coding agent, stops it after 30 minutes, pushes the branch, and reports back. n8n tells it *what* to run and decides *what happens next*. This document is the contract between the two: the runner (step 9) and the workflows W2 and W4 (step 10) are built from it.

```
n8n (Docker)                                     runner (my machine, port 8787)
 W2  ── POST /tasks {issue, title} ──────────────▶  starts the agent in the background
     ◀───────────────── 202 {run_id} / 409 busy ──
 W4  ── GET /results (every minute) ─────────────▶  finished runs not yet handled
     ◀─────────────────── [{run_id, status, …}] ──
 W4  ── POST /results/{run_id}/ack ──────────────▶  "handled", removed from the list
```

## 1. Where it runs

- The runner listens on port **8787** on my machine. n8n runs in Docker, so it reaches the runner at **`http://host.docker.internal:8787`**, not `localhost`.
- **Every request** must carry the header `X-Runner-Token: <secret>`. The secret is a long random string, stored in the runner's `.env` file and in an n8n credential (Header Auth). A request without the right token gets `401` and does nothing. This stops other programs on the machine or the network from starting the agent.
- Bodies are JSON (`Content-Type: application/json`). Times are ISO 8601 in UTC.

## 2. Endpoints

### `POST /tasks`: start a run

Request:

```json
{ "issue": 12, "title": "Rules for the basic moves" }
```

| Response | When | Body |
|---|---|---|
| `202 Accepted` | the run has started in the background | `{ "run_id": "12-20261218T101500Z", "issue": 12, "branch": "issue-12", "started_at": "2026-12-18T10:15:00Z" }` |
| `409 Conflict` | a run is already going (**one at a time**), or this issue already has a result that has not been acknowledged | `{ "error": "busy", "running_issue": 9 }` or `{ "error": "unacknowledged_result", "run_id": "12-…" }` |
| `400 Bad Request` | `issue` missing or not a positive whole number | `{ "error": "issue must be a positive integer" }` |
| `401 Unauthorized` | wrong or missing `X-Runner-Token` | `{ "error": "unauthorized" }` |

The runner answers at once. It never makes n8n wait for the agent.

### `GET /results`: finished runs

It returns every finished run that W4 has not acknowledged yet, oldest first. While a run is going, it is **not** in the list (see `/health`).

```json
[
  {
    "run_id": "12-20261218T101500Z",
    "issue": 12,
    "branch": "issue-12",
    "status": "done",
    "message": "",
    "summary": "## Summary\n- …\n\n## Tests\n`cd chess && node --test`: 14 pass, 0 fail\n…",
    "pushed": true,
    "commits": 3,
    "started_at": "2026-12-18T10:15:00Z",
    "finished_at": "2026-12-18T10:31:40Z",
    "duration_s": 1000,
    "log_tail": "…last 40 lines of the agent's output…"
  }
]
```

| Field | Meaning |
|---|---|
| `status` | `done`, `question` or `stuck` (see §4) |
| `message` | for `question`: the question; for `stuck`: the reason (`timeout`, `no status line`, `agent exited with code 1`, the agent's own reason, …); for `done`: empty |
| `summary` | for `done`: the pull request description the agent wrote (§5); otherwise empty |
| `pushed` | whether `issue-N` was pushed in this run |
| `commits` | how many new commits this run made on `issue-N` |
| `log_tail` | the last 40 lines of the agent's output, for `Stuck` comments and debugging |

Response: `200` with a list (an empty list `[]` when there is nothing), or `401`.

### `POST /results/{run_id}/ack`: W4 has handled a result

No body. The result is removed from `GET /results` and kept on disk in `runner/logs/` for the evaluation.

| Response | When |
|---|---|
| `200 OK` `{ "acked": "12-…" }` | acknowledged |
| `404 Not Found` | no unacknowledged result with that id (for example acknowledged twice) |
| `401 Unauthorized` | wrong token |

### `GET /health`: is the runner up, and what is it doing?

```json
{ "ok": true, "busy": true, "running": { "issue": 12, "run_id": "12-…", "started_at": "2026-12-18T10:15:00Z", "elapsed_s": 420 } }
```

When idle: `{ "ok": true, "busy": false, "running": null }`. W4 uses this for the safety net in §6.

## 3. What the runner does with a task

1. **Repository copy.** The runner works in its own clone in `runner/work/repo` (ignored by git), never in my own working folder. It runs `git fetch origin`. Then:
   - if `origin/issue-N` exists, it checks it out and resets to it (a retry or an answer continues the same branch, D5);
   - otherwise it creates `issue-N` from `origin/main`.
2. **Start the agent** in that folder:

   ```
   claude -p "Work on issue #N. You are started by the runner: follow the section 'When started by the runner' in CLAUDE.md." \
          --output-format json --permission-mode acceptEdits
   ```

   `acceptEdits` lets the agent edit files without asking. Commands follow `.claude/settings.json`: the allow list runs, the deny list is refused, and anything else is refused too, because there is nobody to ask.

   **The allow list is passed explicitly** with `--allowedTools`. `claude -p` ignores a project's allow rules until the folder has been trusted, and the trust dialog only appears in interactive sessions, so the runner's clone is never trusted (deny rules still apply, since they only restrict). The runner reads the list from `.claude/settings.json` **on `origin/main`**, not from the task branch: an agent that edits the settings file on `issue-N` cannot give itself more permissions in its next run. Every change to the allow list goes through a reviewed pull request.
3. **The 30-minute limit.** The runner starts a timer when the agent starts. At 30 minutes it kills the agent process (and its child processes). The result is `stuck` with message `timeout`.
4. **Read the outcome** from the agent's final message: the last line beginning with `STATUS:` (§4). No such line means `stuck` with message `no status line`. A crash means `stuck` with the exit code.
5. **Push.** If the run made commits, the runner pushes `issue-N` with its own token, **whatever the status**: work done before a question or a timeout is not lost, and the next run continues from it. It never pushes any other branch, and never force-pushes.
6. **Store the result** in `runner/work/results.json` *before* it appears in `GET /results`. A restarted runner still has its unacknowledged results.

## 4. The agent's status line

The same convention as basic A (design §4); the runner reads the **last** line that starts with `STATUS:`.

| Final line | Result |
|---|---|
| `STATUS: DONE` | `done`; `summary` = the pull request description (§5) |
| `STATUS: QUESTION: <question>` | `question`; `message` = the question |
| `STATUS: STUCK: <reason>` | `stuck`; `message` = the reason |
| none / crash / timeout | `stuck`; `message` = `no status line` / `agent exited with code N` / `timeout` |

`done` with no commits is turned into `stuck` with `message` = `done but no commits`: an empty pull request is never opened.

## 5. The agent's rules when started by the runner

Step 9 adds this section to `CLAUDE.md`:

> **When started by the runner.** You are started by the runner when your prompt says so. Everything above applies, except:
> - Commit your work, but **do not push and do not open a pull request**. The runner pushes and the factory opens the pull request.
> - You cannot ask in a session. If you need an answer, commit what you have and end with `STATUS: QUESTION: <one clear question>`. The owner answers on the issue, and you are started again on the same branch; read the issue again, because the owner's answer is a comment after the specification.
> - For `STATUS: DONE`, write the pull request description just before the status line, between the lines `<!-- pr-summary -->` and `<!-- /pr-summary -->`, following `.github/pull_request_template.md` (without `Closes #N`; the factory adds it).

## 6. What n8n does

### W2 in basic B (`mode` = `B` in its Config)

1. Pick the next task exactly as in basic A (one at a time, written and approved by me).
2. Call `POST /tasks`.
3. **Only on `202`**: set `Building` and post a comment ("🏗️ Building. The runner started the agent at …").
4. On `409`, an error, or no answer: change nothing. W2 tries again on its next run. A runner that is down therefore never leaves a task in `Building`.

### W4 Collect results (new)

Every minute it calls `GET /results`. For each result, in order:

| `status` | W4 does | New state |
|---|---|---|
| `done` | if no open pull request from `issue-N` exists, open one (title: the issue title + `(#N)`; body: `Closes #N`, then `summary`, then the run time); if one exists (sent back), comment the summary on it | `Your QA` |
| `question` | post the question on the issue, with `<!-- factory-bot -->` and "Answer in a comment; the agent starts again with your answer." | `Waiting for you` |
| `stuck` | post the reason, the run time and `log_tail` (in a collapsed block) | `Stuck` |

Then, and only then, `POST /results/{run_id}/ack`. If n8n stops halfway, the result is still in the list next minute and is handled again. Opening the pull request and posting the comment check first whether they were already done, so a repeat does not duplicate them.

**Safety net.** If an issue has been `Building` for more than 35 minutes and `/health` does not show the runner working on it (or the runner does not answer), W4 sets `Stuck` with the message "runner lost the task".

### W1 in basic B

`Waiting for you → Approved`: when the newest comment on a `Waiting for you` issue is mine, without `<!-- factory-bot -->`, W1 sets `Approved`. W2 then starts a new run on the same branch, and the agent finds my answer on the issue (§5). No session state is kept between runs.

### W3 in basic B

W3 gets the same `mode` setting. In basic B it **skips its `Building → Your QA` rule**: W4 owns that transition. The reason is that the runner also pushes when the agent asks a question or gets stuck. If the task was sent back earlier, its pull request is still open, and that push updates it, so W3 would move the task to `Your QA` even though the agent only asked a question. W3 still handles `Your QA → Done` and closed issues, as in basic A.

## 7. Tokens

| Who | Token | Permissions |
|---|---|---|
| n8n | existing fine-grained token (design §7) | Issues read/write, Pull requests read/write, Contents **read-only** |
| runner | a **second** fine-grained token, only this repository, stored in `runner/.env` | Contents **read/write** (to push `issue-N`), Issues read-only (the agent runs `gh issue view`), Pull requests read-only (`gh issue view` may look up linked pull requests), Metadata read-only |
| n8n → runner | `X-Runner-Token` shared secret | — |

The ruleset on `main` applies to the runner's token too: it can push `issue-N` but never `main`.

## 8. How each guarantee is enforced

| Guarantee | Mechanism |
|---|---|
| One task at a time | W2 only starts a task when nothing is `Building` **and** the runner refuses a second run with `409` |
| 30-minute limit | the runner's own timer kills the agent; W4's 35-minute safety net covers a runner that died |
| Nothing is lost if n8n stops | results are stored on disk and stay in `GET /results` until W4 acknowledges them; W4's actions check whether they were already done |
| Nothing is lost if the agent stops early | the runner pushes `issue-N` whatever the status |
| Only the factory starts the agent | `X-Runner-Token` on every request |
| Nothing reaches `main` without review | the runner only pushes `issue-N`; the ruleset on `main`; W4 only opens pull requests, I merge |
