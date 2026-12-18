#!/usr/bin/env python3
"""The factory's runner (basic B).

A small HTTP server that n8n calls. It keeps its own clone of the repository,
starts the coding agent on branch issue-N, stops it after 30 minutes, pushes the
branch and reports done, question or stuck. The contract is docs/runner-api.md.

Standard library only. Start it with:  python runner/runner.py
"""
import hmac
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent

PROMPT = ("Work on issue #{issue}. You are started by the runner: "
          "follow the section 'When started by the runner' in CLAUDE.md.")
LOG_TAIL_LINES = 40
STATUS_RE = re.compile(r"^[\s>*`_]*STATUS:\s*(DONE|QUESTION|STUCK)\b\s*:?\s*(.*?)[\s*`_]*$", re.I)
SUMMARY_RE = re.compile(r"<!--\s*pr-summary\s*-->(.*?)<!--\s*/pr-summary\s*-->", re.S)


# ---------------------------------------------------------------- settings

def load_env_file(path):
    """Reads KEY=VALUE lines into os.environ (existing variables win)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key.strip(), value)


class Config:
    def __init__(self, env=None):
        env = os.environ if env is None else env
        self.runner_token = env.get("RUNNER_TOKEN", "")
        self.github_token = env.get("GITHUB_TOKEN", "")
        self.repo = env.get("REPO", "bananpalme/Software-Factory-Chessgame")
        self.host = env.get("HOST", "0.0.0.0")
        self.port = int(env.get("PORT", "8787"))
        self.timeout_s = float(env.get("TIMEOUT_MIN", "30")) * 60
        self.work_dir = Path(env.get("WORK_DIR", HERE / "work"))
        self.log_dir = Path(env.get("LOG_DIR", HERE / "logs"))
        self.git_name = env.get("GIT_NAME", "factory-agent")
        self.git_email = env.get("GIT_EMAIL", "factory-agent@users.noreply.github.com")
        # REMOTE_URL is only for tests (a local repository instead of GitHub).
        self.remote_url = env.get("REMOTE_URL") or (
            f"https://x-access-token:{self.github_token}@github.com/{self.repo}.git")
        self.quiet = env.get("QUIET", "") == "1"
        cmd = env.get("CLAUDE_CMD", "claude").strip()
        self.claude_cmd = json.loads(cmd) if cmd.startswith("[") else [cmd]

    def check(self):
        problems = []
        if len(self.runner_token) < 20:
            problems.append("RUNNER_TOKEN is missing or shorter than 20 characters")
        if not self.github_token and "REMOTE_URL" not in os.environ:
            problems.append("GITHUB_TOKEN is missing")
        if not shutil.which(self.claude_cmd[0]) and not Path(self.claude_cmd[0]).exists():
            problems.append(f"the agent command '{self.claude_cmd[0]}' was not found on the PATH")
        return problems


# ---------------------------------------------------------------- helpers

def now():
    return datetime.now(timezone.utc)


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def write_json_atomic(path, data):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, path)


def kill_tree(proc):
    """Stops the agent and every process it started."""
    if proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


def parse_agent_output(raw):
    """Returns (final message text, is_error) from `claude -p --output-format json`.
    Falls back to the raw output if it is not the expected JSON."""
    for candidate in [raw] + raw.strip().splitlines()[::-1]:
        try:
            data = json.loads(candidate)
        except (ValueError, TypeError):
            continue
        if isinstance(data, dict) and "result" in data:
            return str(data.get("result") or ""), bool(data.get("is_error"))
    return raw, False


def read_status(text):
    """The last STATUS: line -> (status, message) or (None, None)."""
    for line in reversed(text.splitlines()):
        m = STATUS_RE.match(line)
        if m:
            return m.group(1).lower(), m.group(2).strip()
    return None, None


def read_summary(text):
    m = SUMMARY_RE.search(text)
    return m.group(1).strip() if m else ""


# ---------------------------------------------------------------- the runner

class Runner:
    def __init__(self, cfg):
        self.cfg = cfg
        self.lock = threading.Lock()
        self.running = None          # {"issue", "run_id", "started_at"} while a run is going
        self.repo_dir = cfg.work_dir / "repo"
        self.results_file = cfg.work_dir / "results.json"
        cfg.work_dir.mkdir(parents=True, exist_ok=True)
        cfg.log_dir.mkdir(parents=True, exist_ok=True)
        self.results = json.loads(self.results_file.read_text(encoding="utf-8")) \
            if self.results_file.exists() else []

    # -- API -----------------------------------------------------------

    def start(self, issue, title):
        """Returns (http_status, body)."""
        with self.lock:
            if self.running:
                return 409, {"error": "busy", "running_issue": self.running["issue"]}
            pending = [r for r in self.results if r["issue"] == issue]
            if pending:
                return 409, {"error": "unacknowledged_result", "run_id": pending[0]["run_id"]}
            started = now()
            run = {"issue": issue, "title": title, "branch": f"issue-{issue}",
                   "run_id": f"{issue}-{started.strftime('%Y%m%dT%H%M%SZ')}",
                   "started_at": iso(started), "_t0": time.monotonic()}
            self.running = run
        threading.Thread(target=self._run, args=(run,), daemon=True).start()
        return 202, {k: run[k] for k in ("run_id", "issue", "branch", "started_at")}

    def list_results(self):
        with self.lock:
            return list(self.results)

    def ack(self, run_id):
        with self.lock:
            match = [r for r in self.results if r["run_id"] == run_id]
            if not match:
                return 404, {"error": "not_found"}
            self.results = [r for r in self.results if r["run_id"] != run_id]
            write_json_atomic(self.results_file, self.results)
        write_json_atomic(self.cfg.log_dir / f"{run_id}.json", match[0])
        return 200, {"acked": run_id}

    def health(self):
        with self.lock:
            run = self.running
            return {"ok": True, "busy": bool(run), "running": None if not run else {
                "issue": run["issue"], "run_id": run["run_id"], "started_at": run["started_at"],
                "elapsed_s": int(time.monotonic() - run["_t0"])}}

    # -- one run ---------------------------------------------------------

    def _run(self, run):
        result = {"run_id": run["run_id"], "issue": run["issue"], "branch": run["branch"],
                  "status": "stuck", "message": "", "summary": "", "pushed": False, "commits": 0,
                  "started_at": run["started_at"], "finished_at": None, "duration_s": 0,
                  "log_tail": ""}
        log_path = self.cfg.log_dir / f"{run['run_id']}.out"
        try:
            base = self._prepare_branch(run["branch"])
            text, exit_code, timed_out = self._run_agent(run, log_path)
            result["log_tail"] = "\n".join(text.splitlines()[-LOG_TAIL_LINES:])
            result["commits"] = int(self._git("rev-list", "--count", f"{base}..refs/heads/{run['branch']}"))

            status, message = read_status(text)
            if timed_out:
                status, message = "stuck", "timeout"
            elif status is None:
                status = "stuck"
                message = "no status line" if exit_code == 0 else f"agent exited with code {exit_code}"
            if status == "done":
                result["summary"] = read_summary(text)
                if result["commits"] == 0:
                    status, message = "stuck", "done but no commits"
            result["status"], result["message"] = status, message

            if result["commits"] > 0:   # push whatever the outcome, so no work is lost
                ok, out = self._push(run["branch"])
                result["pushed"] = ok
                if not ok:
                    result["status"] = "stuck"
                    result["message"] = (f"{result['message']}; " if result["message"] else "") \
                        + f"push failed: {out}"
        except Exception as exc:  # noqa: BLE001  (any failure is reported as stuck)
            result["status"], result["message"] = "stuck", f"runner error: {self._redact(str(exc))}"
        finally:
            finished = now()
            result["finished_at"] = iso(finished)
            result["duration_s"] = int(time.monotonic() - run["_t0"])
            result["log_tail"] = self._redact(result["log_tail"])
            with self.lock:
                self.results.append(result)               # stored on disk before it is reported
                write_json_atomic(self.results_file, self.results)
                self.running = None
            if not self.cfg.quiet:
                print(f"[runner] #{run['issue']} finished: {result['status']} {result['message']}", flush=True)

    def _prepare_branch(self, branch):
        """Own clone; reuse origin/issue-N if it exists, else start it from origin/main."""
        if not (self.repo_dir / ".git").exists():
            subprocess.run(["git", "clone", "--quiet", self.cfg.remote_url, str(self.repo_dir)],
                           check=True, capture_output=True, text=True)
        self._git("remote", "set-url", "origin", self.cfg.remote_url)
        self._git("config", "user.name", self.cfg.git_name)
        self._git("config", "user.email", self.cfg.git_email)
        self._git("fetch", "--quiet", "--prune", "origin")
        self._git("reset", "--quiet", "--hard")
        self._git("clean", "-fdq")
        remote_branch = f"refs/remotes/origin/{branch}"
        exists = subprocess.run(["git", "rev-parse", "--verify", "--quiet", remote_branch],
                                cwd=self.repo_dir, capture_output=True).returncode == 0
        self._git("checkout", "--quiet", "-B", branch, remote_branch if exists else "origin/main")
        return self._git("rev-parse", "HEAD")

    def _run_agent(self, run, log_path):
        """Runs the agent with the 30-minute limit. Returns (final text, exit code, timed out)."""
        args = list(self.cfg.claude_cmd)
        args[0] = shutil.which(args[0]) or args[0]
        args += ["-p", PROMPT.format(issue=run["issue"]),
                 "--output-format", "json", "--permission-mode", "acceptEdits"]
        allowed = self._allowed_tools_from_main()
        if allowed:
            # claude -p ignores a project's allow rules until the folder is trusted, and the
            # runner's clone never is. So pass them explicitly. They are read from origin/main,
            # not from the task branch, so an agent cannot widen its own permissions.
            args += ["--allowedTools", *allowed]
        env = dict(os.environ, GH_TOKEN=self.cfg.github_token or os.environ.get("GH_TOKEN", ""))
        kwargs = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" \
            else {"start_new_session": True}
        with open(log_path, "w", encoding="utf-8", errors="replace") as log:
            proc = subprocess.Popen(args, cwd=self.repo_dir, env=env, stdin=subprocess.DEVNULL,
                                    stdout=log, stderr=subprocess.STDOUT, **kwargs)
            timed_out = False
            try:
                proc.wait(timeout=self.cfg.timeout_s)
            except subprocess.TimeoutExpired:
                timed_out = True
                kill_tree(proc)
        raw = log_path.read_text(encoding="utf-8", errors="replace")
        text, is_error = parse_agent_output(raw)
        code = proc.returncode if proc.returncode is not None else -1
        if is_error and code == 0:
            code = 1
        return text, code, timed_out

    def _allowed_tools_from_main(self):
        """permissions.allow from .claude/settings.json on origin/main ([] if there is none)."""
        p = subprocess.run(["git", "show", "origin/main:.claude/settings.json"],
                           cwd=self.repo_dir, capture_output=True, text=True)
        if p.returncode != 0:
            return []
        try:
            rules = json.loads(p.stdout).get("permissions", {}).get("allow", [])
        except (ValueError, AttributeError):
            return []
        return [r for r in rules if isinstance(r, str) and r.strip()]

    def _push(self, branch):
        p = subprocess.run(["git", "push", "--quiet", "origin", f"refs/heads/{branch}:refs/heads/{branch}"],
                           cwd=self.repo_dir, capture_output=True, text=True)
        return p.returncode == 0, self._redact((p.stderr or p.stdout).strip())

    def _git(self, *args):
        p = subprocess.run(["git", *args], cwd=self.repo_dir, capture_output=True, text=True)
        if p.returncode != 0:
            raise RuntimeError(f"git {args[0]} failed: {self._redact(p.stderr.strip())}")
        return p.stdout.strip()

    def _redact(self, text):
        token = self.cfg.github_token
        return text.replace(token, "***") if token else text


# ---------------------------------------------------------------- HTTP

def make_handler(runner):
    class Handler(BaseHTTPRequestHandler):
        server_version = "factory-runner/1"

        def _send(self, code, body):
            data = json.dumps(body).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _authorized(self):
            given = self.headers.get("X-Runner-Token", "")
            if hmac.compare_digest(given.encode(), runner.cfg.runner_token.encode()):
                return True
            self._send(401, {"error": "unauthorized"})
            return False

        def do_GET(self):  # noqa: N802
            if not self._authorized():
                return
            if self.path == "/health":
                return self._send(200, runner.health())
            if self.path == "/results":
                return self._send(200, runner.list_results())
            self._send(404, {"error": "not_found"})

        def do_POST(self):  # noqa: N802
            if not self._authorized():
                return
            if self.path == "/tasks":
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    body = json.loads(self.rfile.read(length) or b"{}")
                except ValueError:
                    return self._send(400, {"error": "body must be JSON"})
                issue = body.get("issue") if isinstance(body, dict) else None
                if not isinstance(issue, int) or isinstance(issue, bool) or issue <= 0:
                    return self._send(400, {"error": "issue must be a positive integer"})
                return self._send(*runner.start(issue, str(body.get("title", ""))))
            m = re.fullmatch(r"/results/([^/]+)/ack", self.path)
            if m:
                return self._send(*runner.ack(m.group(1)))
            self._send(404, {"error": "not_found"})

        def log_message(self, fmt, *args):
            # Log task starts, acks and errors, not W4's polling every minute.
            if runner.cfg.quiet or (self.command == "GET" and "401" not in (fmt % args)):
                return
            sys.stderr.write(f"[http] {self.address_string()} {fmt % args}\n")

    return Handler


def make_server(cfg):
    runner = Runner(cfg)
    server = ThreadingHTTPServer((cfg.host, cfg.port), make_handler(runner))
    server.daemon_threads = True
    return server, runner


def main():
    load_env_file(HERE / ".env")
    cfg = Config()
    problems = cfg.check()
    if problems:
        print("The runner cannot start:\n  - " + "\n  - ".join(problems)
              + "\nSee runner/README.md.", file=sys.stderr)
        sys.exit(1)
    server, _ = make_server(cfg)
    print(f"[runner] listening on {cfg.host}:{cfg.port} for {cfg.repo} "
          f"(timeout {cfg.timeout_s / 60:g} min). Ctrl+C to stop.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[runner] stopped.")


if __name__ == "__main__":
    main()
