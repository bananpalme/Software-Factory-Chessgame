The n8n workflows live here as JSON (see `docs/design.md` §4). Import and setup: the root README, sections 5–7.

| File | Workflow | Step |
|---|---|---|
| `01-refine.json` | W1 Refine: `Ideas → Refining → Ready for approval`, and back to `Refining` on your comment | 4 |
| `02-start-task.json` | W2 Start task: `Approved → Building`, one at a time, only tasks you wrote and approved | 5 |
| `03-track-prs.json` | W3 Track pull requests: `Building → Your QA → Done`, and closed issues → `Done` | 6 |
| `04-collect-results.json` | W4 Collect results (basic B) | 10 |
