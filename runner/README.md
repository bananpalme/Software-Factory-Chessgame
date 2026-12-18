# The runner (basic B)

The runner starts the coding agent for the factory. n8n calls it over HTTP; the contract is [`docs/runner-api.md`](../docs/runner-api.md).

- `runner.py`: the runner (Python standard library only, nothing to install)
- `test_runner.py`: tests, with a fake agent and a local git repository instead of GitHub
- `.env.example`: the settings; copy to `.env`
- `work/` and `logs/` are created when it runs, and are ignored by git: `work/repo` is the runner's own clone, `work/results.json` holds results that n8n has not handled yet, and `logs/` keeps the agent's output and every handled result.

## Setup

You need Python 3.10 or newer, git, and the Claude Code command-line tool on the PATH (`claude --version` must work in a new terminal).

1. **The runner's GitHub token.** On GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**. Name it `factory-runner`, choose only this repository, and give it:
   - Contents: **Read and write**
   - Issues: Read-only
   - Pull requests: Read-only
   - Metadata: Read-only (automatic)
2. **The shared secret.** Make up a random string of at least 20 characters, for example in PowerShell:

   ```powershell
   -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})
   ```

3. **The settings file.** Copy `runner/.env.example` to `runner/.env`, then fill in `RUNNER_TOKEN` (the secret) and `GITHUB_TOKEN` (the token from step 1).

## Start it

From the repository root:

```bash
python runner/runner.py
```

It prints `[runner] listening on 0.0.0.0:8787 …`. Keep the terminal open; Ctrl+C stops it. If a setting is missing, it says which one and stops. The first time, Windows may ask whether Python may accept network connections: allow it on **private networks** only.

## Check it

In a second terminal (PowerShell; replace `<secret>` with your `RUNNER_TOKEN`):

```powershell
curl.exe -s http://localhost:8787/health -H "X-Runner-Token: <secret>"
# {"ok": true, "busy": false, "running": null}

curl.exe -s http://localhost:8787/health
# {"error": "unauthorized"}
```

Start a run by hand (this is what W2 does in basic B):

```powershell
curl.exe -s -X POST http://localhost:8787/tasks -H "X-Runner-Token: <secret>" -H "Content-Type: application/json" -d '{\"issue\": 12, \"title\": \"test\"}'
curl.exe -s http://localhost:8787/results -H "X-Runner-Token: <secret>"
curl.exe -s -X POST http://localhost:8787/results/<run_id>/ack -H "X-Runner-Token: <secret>"
```

## Tests

From the repository root (no GitHub, no Claude needed; about 20 seconds):

```bash
python -m unittest runner/test_runner.py -v
```
