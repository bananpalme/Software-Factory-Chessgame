The n8n workflows live here as JSON (see `docs/design.md` §4). Import and setup: the root README, sections 5–7.

| File | Workflow | Step |
|---|---|---|
| `01-refine.json` | W1 Refine: `Ideas → Refining → Ready for approval`, and back to `Refining` on your comment; basic B: `Waiting for you → Approved` on your answer | 4, 10b |
| `02-start-task.json` | W2 Start task: `Approved → Building`, one at a time, only tasks you wrote and approved; basic B: via the runner | 5, 10a |
| `03-track-prs.json` | W3 Track pull requests: `Building → Your QA` (basic A), `Your QA → Done`, closed issues → `Done` | 6, 10a |
| `04-collect-results.json` | W4 Collect results (basic B): pull request + `Your QA`, `Waiting for you` or `Stuck` | 10b |
