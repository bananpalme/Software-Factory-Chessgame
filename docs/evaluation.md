# Evaluation log

One entry per task that goes through the factory. For each task: how long it spent in each state, how many refinement rounds it took, which questions the agent asked, where the factory stopped, and where I had to step in. The **Findings** at the end collect what the runs taught me. They feed the evaluation chapter of the report.

Times are local (Copenhagen). The label history comes from the GitHub issue events.

## Overview

| Issue | Task | Kind | Mode | Refinement rounds | Agent questions | Sent back | Result | Approved → Done | I stepped in |
|---|---|---|---|---|---|---|---|---|---|
| [#7](https://github.com/bananpalme/Software-Factory-Chessgame/issues/7) | Make the chessboard | chess | basic A | 2 | 0 | no | merged ([#10](https://github.com/bananpalme/Software-Factory-Chessgame/pull/10)) | 32 min | started the agent by hand; activated the workflows |

---

## #7 Make the chessboard (basic A)

**Rough idea:** "Show the board and the pieces, for two players on one machine."

### Timeline

| Time | State | What happened |
|---|---|---|
| 06:31:39 | Ideas | I created the issue from the Idea template. |
| 06:31:48 | Refining | W1 picked it up 9 seconds later. |
| 06:32:04 | Ready for approval | The AI posted its spec after 16 seconds. One question: display only, or moving pieces too? |
| 06:34:14 | — | I answered: display only, moving pieces comes later. |
| 06:34:21 | Refining | W1 saw my answer (a second refinement round). |
| 06:34:33 | Ready for approval | A new complete spec, with the question gone. |
| 06:42:21 | Approved | I set the label. |
| 06:42:30 | Building | W2 picked it 9 seconds later and posted the start command. |
| ~06:4x | — | I started Claude Code in the VS Code extension with "Work on issue #7". |
| 07:03:46 | — | The agent opened pull request #10: 5 new files, +271 lines, 2 commits. |
| 07:11:36 | Your QA | W3 moved it, 8 minutes late, because the workflows were not activated yet (finding F2). |
| 07:12:13 | — | I merged #10. `Closes #7` closed the issue. |
| 07:14:23 | Done | W3 set `Done` at its next run. |

### What worked

- **Every basic A transition happened through the factory.** The only label I set was `Approved`.
- **The refinement loop:** the AI asked the one question that really mattered (scope: display only or moving pieces). My answer was built into a complete new version within 20 seconds.
- **The pull request followed the rules in `CLAUDE.md`:** `Closes #7`, a summary, the acceptance criteria ticked, test results, how to try it, and an honest "Unsure about" section. Only `chess/` was changed.
- **Tests:** the agent wrote 8 tests for the starting position and the board layout (all 64 squares, 16 pieces per side, White at the bottom, a1 dark). 8 of 8 pass.
- **Scope held:** display only, no move logic, as the spec said. The agent added rank and file labels on its own, but it listed that under "Unsure about" instead of hiding it.

### Where it stopped, and where I stepped in

- **I started the agent by hand.** That is expected in basic A, and it is the step basic B automates.
- **W3 did not run** until I activated the workflows. Until then the task stayed in `Building` for 8 minutes after the pull request existed (F2).
- **Agent questions in the session:** none. The spec was clear enough for the agent to work straight through, and it ended with `STATUS: DONE`. In its final message it pointed out the one thing it could not check (the board in a browser) and gave the exact commands for it.
- **QA:** I checked the board in the browser before merging: White at the bottom, a1 dark, each queen on her own colour (screenshot below). I did that while the task still showed `Building`, because W3 was not active yet. That is why it then spent only 37 seconds in `Your QA`.

![The board from #7 in the browser](images/issue-7-board.png)

---

## Findings

| # | Finding | Seen in | Status |
|---|---|---|---|
| F1 | The refinement AI overuses "Assumption:". Even the Goal, which only restates my own words, is marked as one, so the tag no longer shows what the AI added. | #7 | Open. Planned as a factory task: change rule 1 in `factory/prompts/refine.md`. |
| F2 | Importing a workflow is not enough: its schedule only runs once it is activated (published). Manual "Execute workflow" runs hid this during testing. | #7 | Fixed by activating W1–W3. README §7 should also say to check the **Executions** tab. |
| F3 | I use Claude Code through the VS Code extension, but W2's comment only shows the terminal command `claude "Work on issue #N"`. | #7 | Open. W2's comment will mention both ways (basic B work). |
| F4 | On Windows, the Claude Code command-line tool installed outside the PATH. The runner in basic B needs `claude` on the PATH. | setup | Fixed by adding `%USERPROFILE%\.local\bin` to the user PATH. Note it in the runner setup. |
| F5 | The factory can show me a pull request, but nothing makes me check it: the label `Your QA` is only a reminder. In #7 I did check it (before W3 had moved the label), so the short time in `Your QA` is not a skipped review. | #7 | Watch it in later runs. A test gate (advanced) would enforce the automated half of QA. |
| F6 | Headless `claude -p` ignored the project's allow list: the runner's clone was never "trusted" (the trust dialog only exists in interactive sessions). The first smoke test ended `stuck`, because `gh issue view` needed approval. The agent's stuck message pointed at exactly the right place. | runner smoke test | Fixed: the runner passes the allow list from `main` with `--allowedTools`. Reading it from `main`, not the task branch, also stops an agent from widening its own permissions. |
