# Software Factory – Chess game

A small software factory. I write a rough task as a GitHub issue, an AI step in n8n turns it into a plain specification, and I approve it. Then a coding agent (Claude Code) builds it on its own branch and hands it back as a pull request for me to review. Nothing reaches `main` without that review.

The product the factory builds is a chess game in the browser, in `chess/`.

- **How the factory works:** [`docs/design.md`](docs/design.md), covering states, transitions, conventions, decisions and permissions.

## Repository layout

```
├── .github/           issue template (sets the Ideas label) and pull request template
├── chess/             the product: chess in the browser, built by the factory
├── docs/              design, evaluation, report
├── n8n/workflows/     the n8n workflows as JSON (imported into n8n by hand)
├── runner/            the runner that starts the coding agent (basic B)
└── scripts/           setup scripts
```

## Setup

You need a GitHub account, git, and the [GitHub CLI](https://cli.github.com/) (`gh`). On Windows, run the scripts from Git Bash or WSL.

### 1. Repository

The repository is `bananpalme/Software-Factory-Chessgame`. Clone it and put these files in it:

```bash
git clone https://github.com/bananpalme/Software-Factory-Chessgame.git
cd Software-Factory-Chessgame
# add the files, then:
git add .
git commit -m "Repo setup: layout, labels script, templates"
git push origin main
```

Push the setup **before** step 3 below. After that, `main` only accepts pull requests.

### 2. Labels

```bash
gh auth login        # once
bash scripts/setup-labels.sh bananpalme/Software-Factory-Chessgame
```

This creates the 9 state labels: `Ideas`, `Refining`, `Ready for approval`, `Approved`, `Building`, `Waiting for you`, `Stuck`, `Your QA` and `Done`. It is safe to run again; it updates the labels that already exist. If you use GitHub's default labels (`bug`, `enhancement` and so on), they stay. The factory ignores them.

### 3. Protect `main`

On GitHub, open the repository, then:

1. **Settings → Rules → Rulesets → New ruleset → New branch ruleset.**
2. **Ruleset name:** `protect-main`. **Enforcement status:** `Active`.
3. **Bypass list:** leave it empty, so the rule applies to everyone, including you and the factory's tokens.
4. **Target branches → Add target → Include default branch.**
5. Under **Branch rules**, tick:
   - **Restrict deletions**
   - **Require a pull request before merging**, with **Required approvals** set to `0` (GitHub does not let you approve your own pull request, so the review is you pressing Merge)
   - **Block force pushes**
6. **Create.**

Rulesets are free on public repositories. On a private repository they need a paid GitHub plan; if so, make the repository public or use **Settings → Branches → Add branch protection rule** with the same three settings.

### 4. Check that it works

- **New issue → Idea:** the issue gets the `Ideas` label by itself.
- **Open a pull request from any branch:** the description is prefilled from the template.
- **A direct push to `main` is refused:**

  ```bash
  git commit --allow-empty -m "test: direct push"
  git push origin main      # expected: rejected, "Changes must be made through a pull request"
  git reset --hard HEAD~1   # remove the test commit again
  ```

### 5. n8n

n8n runs in Docker on my own machine. If it is not running yet:

```bash
docker volume create n8n_data
docker run -d --name n8n --restart unless-stopped -p 5678:5678 \
  -e GENERIC_TIMEZONE="Europe/Copenhagen" -e TZ="Europe/Copenhagen" \
  -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

Open http://localhost:5678. The volume keeps workflows and credentials when the container restarts.

### 6. Credentials

**GitHub token.** On GitHub: your profile picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.

- **Repository access:** Only select repositories → `Software-Factory-Chessgame`
- **Repository permissions:**
  - Issues: **Read and write**
  - Pull requests: **Read and write**
  - Contents: **Read-only**
  - Metadata: Read-only (set automatically)
- Copy the token. GitHub shows it only once.

In n8n: **Credentials → Create credential → GitHub API**. Leave the server at `https://api.github.com`, set the user to `bananpalme`, and paste the token. Name the credential exactly **`GitHub account`**.

**OpenAI key.** Create an API key on platform.openai.com. In n8n: **Credentials → Create credential → OpenAI**, paste the key, and name it exactly **`OpenAI account`**.

**Runner token** (basic B). In n8n: **Credentials → Create credential → Header Auth**. Set **Name** (the header name) to `X-Runner-Token` and **Value** to the `RUNNER_TOKEN` from `runner/.env`. Name the credential exactly **`Runner token`**.

With these exact names, imported workflows find the credentials by themselves. If a node still shows a credential warning, open it and select the credential.

### 7. Workflows

The workflows are in `n8n/workflows/`. For each one:

1. In n8n: **Create workflow → ⋯ (top right) → Import from File…** and pick the JSON file.
2. Open the **Config** node and check the values (repository, your GitHub user, the OpenAI model).
3. Press **Execute workflow** once and look at each node's output.
4. Switch the workflow to **Active**. It now runs on its schedule.

After a change to a workflow file is merged, import it again (and delete or deactivate the old copy). That manual import is part of the review.

| File | Workflow | What it does |
|---|---|---|
| `01-refine.json` | W1 Refine | `Ideas → Refining → Ready for approval`, and back to `Refining` when you comment. Basic B: `Waiting for you → Approved` when you answer |
| `02-start-task.json` | W2 Start task | `Approved → Building`, one task at a time. A: posts how to start Claude Code. B: the runner starts it |
| `03-track-prs.json` | W3 Track pull requests | `Building → Your QA` when the pull request appears (A only), `Your QA → Done` when it is merged or closed, any closed issue → `Done` |
| `04-collect-results.json` | W4 Collect results | Basic B only: the runner's results → pull request + `Your QA`, `Waiting for you` or `Stuck`; lost tasks → `Stuck` |

### 8. Basic A or basic B

Each of W2, W3 and W4 has a `mode` field in its **Config** node:

- **`A`** (default): W2 posts how to start the agent, and you start it yourself (VS Code panel or `claude "Work on issue #N"`). W3 moves the task to `Your QA` when the pull request appears.
- **`B`**: W2 sends the task to the runner, and only sets `Building` if the runner accepts it. W4 collects the result and opens the pull request; W3 then only handles `Done`.

To switch to basic B:

1. Start the runner (`python runner/runner.py`, see [`runner/README.md`](runner/README.md)) and check `/health`.
2. Create the **Runner token** credential (section 6).
3. Import W4 (`04-collect-results.json`) if you have not yet.
4. Set `mode` to `B` in the Config nodes of W2, W3 and W4, check `runnerUrl` (`http://host.docker.internal:8787`), save and publish all three (and W1, which needs no setting).

If the runner is not running, nothing breaks: approved tasks simply stay `Approved` until it is back. To go back to basic A, set `mode` to `A` again.
