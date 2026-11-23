"""The agent ends itself once the process that started it is gone, so no leftover of it keeps holding the port."""

from __future__ import annotations

import os
import select
import signal
import subprocess
import sys
import time
from pathlib import Path

import pytest

PACKAGE = Path(__file__).resolve().parents[2]
AGENT = (f"import os, sys, time\nsys.path.insert(0, {str(PACKAGE)!r})\nimport run_service\n"
         "run_service._stop_with_parent(0.05)\nprint(os.getpid(), flush=True)\ntime.sleep(60)\n")
MANAGER = f"import subprocess, sys, time\nsubprocess.Popen([sys.executable, '-c', {AGENT!r}])\ntime.sleep(60)\n"


def _running(pid: int) -> bool:
    try:
        state = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0]
    except (OSError, IndexError):
        return False
    return state not in ("Z", "X")  # a zombie has ended already, whoever reaps it


@pytest.mark.skipif(not Path("/proc/self/stat").exists(), reason="reads the process table in /proc")
def test_the_agent_stops_once_its_parent_is_gone():
    manager = subprocess.Popen([sys.executable, "-c", MANAGER], stdout=subprocess.PIPE)
    agent = 0
    try:
        assert select.select([manager.stdout], [], [], 20)[0], "the agent did not start"
        agent = int(manager.stdout.readline())
        assert _running(agent)

        manager.kill()
        manager.wait(10)
        deadline = time.monotonic() + 10
        while _running(agent) and time.monotonic() < deadline:
            time.sleep(0.05)
        assert not _running(agent)
    finally:
        manager.kill()
        manager.wait(10)
        manager.stdout.close()
        if agent and _running(agent):
            os.kill(agent, signal.SIGKILL)
