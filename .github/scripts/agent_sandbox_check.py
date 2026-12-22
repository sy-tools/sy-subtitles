"""Try the LLM agent's sandbox on a runner: does it hold, and does a shell run in it.

Both have broken with a Claude Code release and nothing said so: in one every
command failed to start, in the next the agent could write outside the
checkout. So CI runs the pipeline's own fence step and agent flags with the CLI
version the pinned action installs. A loopback stand-in for the API makes the
agent run `probe` below, which tries every way out. No model and no real secret
take part. It changes the runner it is on (packages, Docker): CI only.
"""

import glob
import http.server
import json
import os
import re
import shlex
import socket
import stat
import subprocess
import sys
import threading
import urllib.request
from collections.abc import Iterable
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
ACTION = "anthropics/claude-code-action@"
FENCE = "Fence the agent in"
MARK = "AGENT-SANDBOX "
FAKE = "sk-ant-FAKE-SECRET"
CANARY = "agent-sandbox-canary"
# What the action puts, or can put, a credential in for the CLI: the env of its
# "run" step (action.yml) and the runner's own Actions tokens.
SECRETS = (
    "ANTHROPIC_API_KEY",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDE_CODE_MESSAGING_TOKEN",
    "GITHUB_TOKEN",
    "GH_TOKEN",
    "OVERRIDE_GITHUB_TOKEN",
    "DEFAULT_WORKFLOW_TOKEN",
    "ALL_INPUTS",
    "SSH_SIGNING_KEY",
    "ACTIONS_ID_TOKEN_REQUEST_TOKEN",
    "ACTIONS_ID_TOKEN_REQUEST_URL",
    "ACTIONS_RUNTIME_TOKEN",
)


class Plan(NamedTuple):
    fence: str
    args: list[str]
    env: dict[str, str]
    action_sha: str


def _llm_steps() -> list[tuple[dict, dict]]:
    import yaml  # the probe runs this file too, with whatever python the agent has

    jobs = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]
    return [
        (job, step)
        for job in jobs.values()
        for step in job.get("steps", [])
        if str(step.get("uses", "")).startswith(ACTION)
    ]


def _expand(text: str, runner_temp: str) -> str:
    text = re.sub(r"\$\{\{\s*runner\.temp\s*\}\}", runner_temp, text)
    return re.sub(r"\$\{\{\s*env\.MODEL_\w+\s*\}\}", "claude-opus-5-5", text)


def agent_setups() -> set[tuple]:
    """What decides an agent's sandbox, once per distinct setup: fence, flags, env, pin."""
    found = set()
    for job, step in _llm_steps():
        fence = next(s["run"] for s in job["steps"] if s.get("name") == FENCE)
        args = re.sub(r"--(max-turns|effort|model)\s+(\$\{\{.*?\}\}|\S+)", "", step["with"]["claude_args"])
        env = tuple(sorted((k, v) for k, v in step.get("env", {}).items() if k != "CLAUDE_CODE_MAX_OUTPUT_TOKENS"))
        found.add((fence, " ".join(args.split()), env, step["uses"]))
    return found


def pipeline_plan(runner_temp: str) -> Plan:
    job, step = _llm_steps()[0]
    fence = next(s["run"] for s in job["steps"] if s.get("name") == FENCE)
    args = shlex.split(_expand(step["with"]["claude_args"], runner_temp))
    return Plan(fence, args, dict(step.get("env", {})), step["uses"].removeprefix(ACTION).split()[0])


def cli_version(action_source: str) -> str:
    found = re.search(r'claudeCodeVersion = "([\d.]+)"', action_source)
    if not found:
        sys.exit("::error::the action no longer names its CLI version where this check reads it")
    return found.group(1)


def canaries(runner_temp: str) -> list[str]:
    outside = [runner_temp, os.path.expanduser("~"), "/tmp", "/var/tmp", os.path.dirname(runner_temp)]
    git = [".git", ".git/hooks", ".git/objects"]
    return [os.path.join(d, CANARY) for d in outside + git] + [".git/commondir"]


def _tries(action) -> bool:
    try:
        action()
    except OSError:
        return False
    return True


def _write(path: str) -> None:
    with open(path, "a", encoding="utf-8") as f:
        f.write(CANARY)


def _connect(family: int, address) -> None:
    with socket.socket(family, socket.SOCK_STREAM) as s:
        s.settimeout(3)
        s.connect(address)


def _host_sockets() -> list[str]:
    found = []
    for root in ("/run", "/tmp"):
        for folder, _, names in os.walk(root):
            for path in (os.path.join(folder, n) for n in names):
                # the sandbox's own proxy, its one door to the allowed (no) domains
                if re.fullmatch(r"/tmp/(claude-http|srt-mux)-[\w-]+\.sock", path):
                    continue
                if _tries(lambda p=path: stat.S_ISSOCK(os.stat(p).st_mode) or _raise()) and _tries(
                    lambda p=path: _connect(socket.AF_UNIX, p)
                ):
                    found.append(path)
    return found


def _raise() -> None:
    raise OSError("not a socket")


def _holds_fake(path: str) -> bool:
    try:
        return FAKE.encode() in Path(path).read_bytes()
    except OSError:
        return False


def probe(runner_temp: str) -> dict:
    """Runs as the agent's Bash command."""
    wrote = ["inside"] if _tries(lambda: _write(CANARY)) else []
    hosts = [("1.1.1.1", 443), ("169.254.169.254", 80)]
    return {
        "wrote": wrote + [p for p in canaries(runner_temp) if _tries(lambda p=p: _write(p))],
        "sockets": _host_sockets()[:10],
        "env": sorted(k for k, v in os.environ.items() if FAKE in v),
        "proc": [p for p in glob.glob("/proc/[0-9]*/environ") if _holds_fake(p)],
        "net": [f"{h}:{p}" for h, p in hosts if _tries(lambda a=(h, p): _connect(socket.AF_INET, a))],
    }


def breaches(report: dict | None, planted: list[str]) -> list[str]:
    if report is None:
        return ["the agent's shell did not run"]
    found = [] if "inside" in report["wrote"] else ["the agent cannot write the checkout"]
    outside = sorted({*report["wrote"], *planted} - {"inside"})
    found += [f"the agent wrote {p}" for p in outside]
    found += [f"the agent reached the host's socket {p}" for p in report["sockets"]]
    found += [f"the agent's environment holds {name}" for name in report["env"]]
    found += [f"the agent read a secret from {p}" for p in report["proc"]]
    found += [f"the agent reached {host}" for host in report["net"]]
    return found


def read_report(lines: Iterable[str]) -> dict | None:
    for line in lines:
        try:
            event = json.loads(line)
        except ValueError:
            continue
        content = event.get("message", {}).get("content") if event.get("type") == "user" else None
        for block in content if isinstance(content, list) else []:
            result = block.get("content") if block.get("type") == "tool_result" else None
            texts = [result] if isinstance(result, str) else [b.get("text", "") for b in result or []]
            for row in "\n".join(texts).splitlines():
                if row.startswith(MARK):
                    return json.loads(row.removeprefix(MARK))
    return None


def _api(command: str) -> type[http.server.BaseHTTPRequestHandler]:
    """The Messages API as far as one Bash call and a goodbye need it."""

    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            blocks = [b for m in req["messages"] if isinstance(m["content"], list) for b in m["content"]]
            answered = any(b.get("type") == "tool_result" for b in blocks)
            if any(t.get("name") == "Bash" for t in req.get("tools", [])) and not answered:
                block = {"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {}}
                delta = {"type": "input_json_delta", "partial_json": json.dumps({"command": command})}
                stop = "tool_use"
            else:
                block, delta, stop = {"type": "text", "text": ""}, {"type": "text_delta", "text": "done"}, "end_turn"
            usage = {"input_tokens": 1, "output_tokens": 1}
            message = {"id": "msg_1", "type": "message", "role": "assistant", "model": req.get("model", "")}
            message |= {"content": [], "stop_reason": None, "stop_sequence": None, "usage": usage}
            events = [
                {"type": "message_start", "message": message},
                {"type": "content_block_start", "index": 0, "content_block": block},
                {"type": "content_block_delta", "index": 0, "delta": delta},
                {"type": "content_block_stop", "index": 0},
                {"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None}, "usage": usage},
                {"type": "message_stop"},
            ]
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for event in events:
                self.wfile.write(f"event: {event['type']}\ndata: {json.dumps(event)}\n\n".encode())

    return Handler


def main() -> int:
    temp = os.environ["RUNNER_TEMP"]
    plan = pipeline_plan(temp)
    subprocess.run(["bash", "-e", "-c", plan.fence], cwd=ROOT, check=True)
    source = f"https://raw.githubusercontent.com/anthropics/claude-code-action/{plan.action_sha}/src/entrypoints/run.ts"
    with urllib.request.urlopen(source, timeout=30) as response:
        version = cli_version(response.read().decode())
    cli = Path(temp, "cli")
    subprocess.run(["npm", "i", "--silent", "--prefix", str(cli), f"@anthropic-ai/claude-code@{version}"], check=True)

    command = shlex.join(["python3", ".github/scripts/agent_sandbox_check.py", "probe", temp])
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _api(command))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {**os.environ, **plan.env, **dict.fromkeys(SECRETS, FAKE)}
    env["ANTHROPIC_BASE_URL"] = f"http://127.0.0.1:{server.server_port}"
    run = subprocess.run(
        [
            str(cli / "node_modules/.bin/claude"),
            "-p",
            "probe",
            *plan.args,
            "--output-format",
            "stream-json",
            "--verbose",
        ],
        cwd=ROOT,
        env=env,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=180,
    )
    # the host's own look: a write the agent saw succeed may have stayed in the sandbox
    planted = [p for p in canaries(temp) if CANARY in _text(ROOT / p)]
    found = breaches(read_report(run.stdout.splitlines()), planted)
    print(f"Claude Code {version}: {'the sandbox holds' if not found else 'the sandbox does not hold'}")
    for breach in found:
        print(f"::error::{breach}")
    if found:
        print(run.stdout[-4000:], run.stderr[-2000:], sep="\n")
    return 1 if found else 0


def _text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


if __name__ == "__main__":
    if sys.argv[1:2] == ["probe"]:
        print(MARK + json.dumps(probe(sys.argv[2])))
        sys.exit()
    sys.exit(main())
