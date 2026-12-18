# Software Factory – Chess game

A small software factory. I write a rough task as a GitHub issue, an AI step in n8n turns it into a plain specification, and I approve it. Then a coding agent (Claude Code) builds it on its own branch and hands it back as a pull request for me to review. Nothing reaches `main` without that review.

The product the factory builds is a chess game in the browser, in `chess/`.

- **How the factory works:** [`docs/design.md`](docs/design.md), covering states, transitions, conventions, decisions and permissions.

## Repository layout

# LALALALAL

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

*Later steps add n8n setup, the coding agent setup and the runner here.*
