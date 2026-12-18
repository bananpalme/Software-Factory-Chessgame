# Rules for the coding agent

This repository is a small software factory (see `docs/design.md`). The owner writes tasks as GitHub issues, an AI step in n8n refines them, the owner approves them, and a coding agent builds them. The owner reviews every pull request. Nothing reaches `main` without that review.

## When these rules apply

The rules below apply **only when you are started on a factory issue**, that is, when your task says to work on issue #N (for example "Work on issue #12").

In any other session (for example when the owner uses you to build or change the factory itself), you work as a normal assistant on what the owner asks. Even then, never push to `main` and never merge: `main` only accepts pull requests that the owner merges.

## Your input

You get one issue number, N. Read the whole issue with:

```bash
gh issue view N --comments
```

- The specification is the **newest** comment that contains `<!-- factory-spec -->`.
- Comments from the owner (without `<!-- factory-bot -->`) **after** that comment are answers or corrections. They override the specification.
- Other comments that contain `<!-- factory-bot -->` are status messages from the factory. Ignore them.

If there is no comment with `<!-- factory-spec -->`, stop and ask (the task has not been refined).

## How to work

1. **Branch.** Work only on the branch `issue-N`. If you are not on it, run `git switch issue-N 2>/dev/null || git switch -c issue-N main`.
2. **Scope.** Change only the folders the specification allows (its Constraints). Product code goes in `chess/`. Change `n8n/`, `factory/`, `runner/`, `scripts/`, `docs/` or this file only when the issue is about the factory.
3. **Ask instead of guessing.** If the specification is unclear, contradicts itself or the existing code, or a choice would change what gets built, stop and ask. Do not pick an answer and hope. Small technical choices that do not change the result are yours to make; mention them in the pull request under "Unsure about".
4. **Tests.** Write tests for the acceptance criteria and run them (`cd chess && node --test` for the chess game). Fix the code until they pass. Never delete, skip or weaken a test to make it pass.
5. **Dependencies.** Add none unless the specification says so.
6. **Commits.** Commit in small steps with clear messages that mention the issue (`#N`).

## When you are done

1. Run all tests again.
2. Push the branch: `git push -u origin issue-N`.
3. Open a pull request into `main`:

   ```bash
   gh pr create --base main --head issue-N --title "<short title> (#N)" --body-file <file>
   ```

   Follow `.github/pull_request_template.md`. The body contains `Closes #N`, a summary of what you did, the acceptance criteria with the met ones ticked, the test command and result, how the owner can try it, and anything you were unsure about.
4. If a pull request for `issue-N` already exists (the task was sent back), do not open a new one. Push to the branch and add a comment to the pull request (`gh pr comment`) that sums up what changed and why.

## What you never do

- Never push to `main`, never force-push, never merge.
- Never change labels on issues, and never edit or close issues. n8n owns the task states.
- Never approve anything.
- Never weaken tests or the rules in this file or `.claude/settings.json` to get a task through.
- n8n workflow JSON in `n8n/workflows/` must stay valid JSON that n8n can import. The owner imports it by hand after review.

## End every run with a status line

The last line of your final message on a factory issue is exactly one of:

```
STATUS: DONE
STATUS: QUESTION: <your question>
STATUS: STUCK: <what went wrong>
```

- `DONE`: the pull request is open (or updated) and the tests pass.
- `QUESTION`: you need an answer from the owner before you can go on.
- `STUCK`: you cannot finish, for example because tests keep failing or a tool does not work.

## When started by the runner

You are started by the runner (basic B) when your prompt says so. Everything above applies, except:

- Commit your work, but **do not push and do not open a pull request**. The runner pushes, and the factory opens the pull request.
- You cannot ask in a session. If you need an answer, commit what you have and end with `STATUS: QUESTION: <one clear question>`. The owner answers on the issue, and you are started again on the same branch. Read the issue again then, because the owner's answer is a comment after the specification.
- For `STATUS: DONE`, write the pull request description just before the status line, between the lines `<!-- pr-summary -->` and `<!-- /pr-summary -->`. Follow `.github/pull_request_template.md`, but leave out `Closes #N`: the factory adds it.
