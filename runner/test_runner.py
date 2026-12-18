"""Tests for the runner, without GitHub or Claude.

A local bare git repository stands in for GitHub, and a small Python script stands
in for the agent (`claude -p ...`). Run from the repository root:

    python -m unittest runner/test_runner.py -v
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import importlib.util  # noqa: E402

# Load runner.py by its path: the folder is also called "runner", so a plain import is ambiguous.
_spec = importlib.util.spec_from_file_location("factory_runner", Path(__file__).resolve().parent / "runner.py")
R = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R)

TOKEN = "test-token-0123456789-abcdef"

# The fake agent. Its behaviour is chosen with the FAKE_MODE environment variable.
FAKE_AGENT = r'''
import json, os, subprocess, sys, time
mode = os.environ.get("FAKE_MODE", "done")
prompt = sys.argv[sys.argv.index("-p") + 1]

def commit(name, text):
    with open(name, "a", encoding="utf-8") as f:
        f.write(text + "\n")
    subprocess.run(["git", "add", name], check=True)
    subprocess.run(["git", "commit", "-q", "-m", "fake work"], check=True)

def finish(result):
    print(json.dumps({"type": "result", "is_error": False, "result": result}))

if mode == "done":
    commit("work.txt", "line from " + prompt)
    finish("All good.\n<!-- pr-summary -->\n## Summary\n- added work.txt\n<!-- /pr-summary -->\nSTATUS: DONE")
elif mode == "question":
    commit("wip.txt", "half done")
    finish("I need to know something.\nSTATUS: QUESTION: Should easy mode take pieces when it can?")
elif mode == "agent_stuck":
    finish("STATUS: STUCK: tests keep failing")
elif mode == "no_status":
    finish("I did some things but forgot the status line.")
elif mode == "done_no_commits":
    finish("**STATUS: DONE**")
elif mode == "crash":
    print("something broke", file=sys.stderr)
    sys.exit(1)
elif mode == "sleep":
    time.sleep(120)
elif mode == "show_args":
    i = sys.argv.index("--allowedTools") if "--allowedTools" in sys.argv else len(sys.argv)
    finish("ALLOWED=" + json.dumps(sys.argv[i + 1:]) + "\nSTATUS: STUCK: just showing args")
'''


def git(*args, cwd=None):
    return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *args],
                          cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


class RunnerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="runner-test-"))
        self.origin = self.tmp / "origin.git"
        git("init", "-q", "--bare", "-b", "main", str(self.origin))
        seed = self.tmp / "seed"
        git("clone", "-q", str(self.origin), str(seed))
        (seed / "README.md").write_text("seed\n")
        git("add", "README.md", cwd=seed)
        git("commit", "-q", "-m", "seed", cwd=seed)
        git("push", "-q", "origin", "HEAD:main", cwd=seed)
        agent = self.tmp / "fake_agent.py"
        agent.write_text(FAKE_AGENT)
        self.env = {
            "RUNNER_TOKEN": TOKEN, "REMOTE_URL": str(self.origin), "HOST": "127.0.0.1", "PORT": "0",
            "WORK_DIR": str(self.tmp / "work"), "LOG_DIR": str(self.tmp / "logs"),
            "CLAUDE_CMD": json.dumps([sys.executable, str(agent)]), "TIMEOUT_MIN": "1", "QUIET": "1",
        }
        self.start_server()

    def start_server(self, **overrides):
        cfg = R.Config({**self.env, **overrides})
        self.server, self.runner = R.make_server(cfg)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop_server(self):
        self.server.shutdown()
        self.server.server_close()

    def tearDown(self):
        os.environ.pop("FAKE_MODE", None)
        self.stop_server()
        shutil.rmtree(self.tmp, ignore_errors=True)

    # -- helpers ---------------------------------------------------------

    def call(self, method, path, body=None, token=TOKEN):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method,
                                     data=None if body is None else json.dumps(body).encode())
        if token:
            req.add_header("X-Runner-Token", token)
        req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def run_task(self, issue, mode, wait=40):
        os.environ["FAKE_MODE"] = mode
        code, body = self.call("POST", "/tasks", {"issue": issue, "title": f"task {issue}"})
        self.assertEqual(code, 202, body)
        return self.wait_result(body["run_id"], wait)

    def wait_result(self, run_id, wait=40):
        deadline = time.time() + wait
        while time.time() < deadline:
            _, results = self.call("GET", "/results")
            match = [r for r in results if r["run_id"] == run_id]
            if match:
                return match[0]
            time.sleep(0.2)
        self.fail(f"no result for {run_id} within {wait}s")

    def origin_branch_log(self, branch):
        return git("log", "--format=%s", f"refs/heads/{branch}", cwd=self.origin).splitlines()

    # -- tests -----------------------------------------------------------

    def test_token_is_required(self):
        self.assertEqual(self.call("GET", "/health", token=None)[0], 401)
        self.assertEqual(self.call("GET", "/health", token="wrong")[0], 401)
        self.assertEqual(self.call("POST", "/tasks", {"issue": 1}, token="wrong")[0], 401)
        code, body = self.call("GET", "/health")
        self.assertEqual((code, body), (200, {"ok": True, "busy": False, "running": None}))

    def test_bad_input(self):
        for bad in [{}, {"issue": 0}, {"issue": -3}, {"issue": "4"}, {"issue": True}]:
            self.assertEqual(self.call("POST", "/tasks", bad)[0], 400, bad)

    def test_done_pushes_branch_with_summary(self):
        r = self.run_task(5, "done")
        self.assertEqual(r["status"], "done")
        self.assertEqual((r["commits"], r["pushed"], r["branch"]), (1, True, "issue-5"))
        self.assertIn("added work.txt", r["summary"])
        self.assertEqual(self.origin_branch_log("issue-5")[0], "fake work")

    def test_question_pushes_work_in_progress(self):
        r = self.run_task(6, "question")
        self.assertEqual(r["status"], "question")
        self.assertEqual(r["message"], "Should easy mode take pieces when it can?")
        self.assertTrue(r["pushed"])
        self.assertIn("fake work", self.origin_branch_log("issue-6"))

    def test_agent_reports_stuck(self):
        r = self.run_task(7, "agent_stuck")
        self.assertEqual((r["status"], r["message"], r["pushed"]), ("stuck", "tests keep failing", False))

    def test_no_status_line_is_stuck(self):
        r = self.run_task(8, "no_status")
        self.assertEqual((r["status"], r["message"]), ("stuck", "no status line"))

    def test_crash_is_stuck_with_exit_code(self):
        r = self.run_task(9, "crash")
        self.assertEqual((r["status"], r["message"]), ("stuck", "agent exited with code 1"))
        self.assertIn("something broke", r["log_tail"])

    def test_done_without_commits_is_stuck(self):
        r = self.run_task(10, "done_no_commits")
        self.assertEqual((r["status"], r["message"]), ("stuck", "done but no commits"))

    def test_one_at_a_time_and_timeout(self):
        self.stop_server()
        self.start_server(TIMEOUT_MIN=str(3 / 60))         # 3 seconds
        os.environ["FAKE_MODE"] = "sleep"
        code, first = self.call("POST", "/tasks", {"issue": 11})
        self.assertEqual(code, 202)
        code, body = self.call("POST", "/tasks", {"issue": 12})
        self.assertEqual((code, body), (409, {"error": "busy", "running_issue": 11}))
        _, health = self.call("GET", "/health")
        self.assertTrue(health["busy"])
        self.assertEqual(health["running"]["issue"], 11)
        r = self.wait_result(first["run_id"], wait=30)
        self.assertEqual((r["status"], r["message"]), ("stuck", "timeout"))
        self.assertLess(r["duration_s"], 20)
        self.assertFalse(self.call("GET", "/health")[1]["busy"])

    def test_unacknowledged_result_blocks_a_new_run_of_the_same_issue(self):
        r = self.run_task(13, "done")
        code, body = self.call("POST", "/tasks", {"issue": 13})
        self.assertEqual((code, body), (409, {"error": "unacknowledged_result", "run_id": r["run_id"]}))

    def test_ack_removes_result_and_keeps_log(self):
        r = self.run_task(14, "done")
        self.assertEqual(self.call("POST", f"/results/{r['run_id']}/ack"), (200, {"acked": r["run_id"]}))
        self.assertEqual(self.call("GET", "/results"), (200, []))
        self.assertEqual(self.call("POST", f"/results/{r['run_id']}/ack")[0], 404)
        self.assertTrue((self.tmp / "logs" / f"{r['run_id']}.json").exists())

    def test_sent_back_task_continues_existing_branch(self):
        first = self.run_task(15, "done")
        self.call("POST", f"/results/{first['run_id']}/ack")
        time.sleep(1.1)                                     # a new run_id (one-second resolution)
        second = self.run_task(15, "done")
        self.assertEqual((second["status"], second["commits"]), ("done", 1))
        self.assertEqual(self.origin_branch_log("issue-15")[:3], ["fake work", "fake work", "seed"])

    def push_settings(self, branch, allow):
        """Commits a .claude/settings.json with this allow list to `branch` of the origin."""
        work = self.tmp / f"edit-{branch}"
        git("clone", "-q", str(self.origin), str(work))
        git("checkout", "-q", "-B", branch, cwd=work)
        (work / ".claude").mkdir(exist_ok=True)
        (work / ".claude" / "settings.json").write_text(json.dumps(
            {"permissions": {"allow": allow, "deny": ["Bash(gh pr merge:*)"]}}))
        git("add", ".claude/settings.json", cwd=work)
        git("commit", "-q", "-m", "settings", cwd=work)
        git("push", "-q", "origin", f"HEAD:{branch}", cwd=work)

    def allowed_seen_by_agent(self, issue):
        r = self.run_task(issue, "show_args")
        line = [x for x in r["log_tail"].splitlines() if x.startswith("ALLOWED=")][0]
        return json.loads(line[len("ALLOWED="):])

    def test_allow_list_is_passed_from_main(self):
        self.assertEqual(self.allowed_seen_by_agent(17), [])          # no settings file yet
        self.push_settings("main", ["Bash(gh issue view:*)", "Bash(node --test:*)"])
        self.call("POST", f"/results/{self.call('GET', '/results')[1][0]['run_id']}/ack")
        time.sleep(1.1)
        self.assertEqual(self.allowed_seen_by_agent(17), ["Bash(gh issue view:*)", "Bash(node --test:*)"])

    def test_task_branch_cannot_widen_its_own_permissions(self):
        self.push_settings("main", ["Bash(gh issue view:*)"])
        self.push_settings("issue-18", ["Bash(gh issue view:*)", "Bash(*)"])
        self.assertEqual(self.allowed_seen_by_agent(18), ["Bash(gh issue view:*)"])

    def test_results_survive_a_restart(self):
        r = self.run_task(16, "question")
        self.stop_server()
        self.start_server()
        code, results = self.call("GET", "/results")
        self.assertEqual(code, 200)
        self.assertEqual([x["run_id"] for x in results], [r["run_id"]])


class ParsingTest(unittest.TestCase):
    def test_status_line_variants(self):
        self.assertEqual(R.read_status("x\nSTATUS: DONE"), ("done", ""))
        self.assertEqual(R.read_status("**STATUS: QUESTION: Why?**"), ("question", "Why?"))
        self.assertEqual(R.read_status("`STATUS: STUCK: no node`"), ("stuck", "no node"))
        self.assertEqual(R.read_status("STATUS: QUESTION: a\nSTATUS: DONE"), ("done", ""))
        self.assertEqual(R.read_status("no status here"), (None, None))

    def test_claude_json_output(self):
        raw = json.dumps({"type": "result", "is_error": False, "result": "hi\nSTATUS: DONE"})
        self.assertEqual(R.parse_agent_output(raw), ("hi\nSTATUS: DONE", False))
        self.assertEqual(R.parse_agent_output("warning line\n" + raw), ("hi\nSTATUS: DONE", False))
        self.assertEqual(R.parse_agent_output("plain text"), ("plain text", False))

    def test_token_is_redacted(self):
        cfg = R.Config({"RUNNER_TOKEN": TOKEN, "GITHUB_TOKEN": "ghp_secret", "WORK_DIR": tempfile.mkdtemp(),
                        "LOG_DIR": tempfile.mkdtemp()})
        self.assertNotIn("ghp_secret", R.Runner(cfg)._redact("fatal: https://x:ghp_secret@github.com"))


if __name__ == "__main__":
    unittest.main()
