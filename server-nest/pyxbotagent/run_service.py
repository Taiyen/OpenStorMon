"""Starts the service: one uvicorn worker on PYXBOT_AGENT_HOST:PYXBOT_AGENT_PORT (single worker, since a new turn cancels the running one on its own thread)."""

from __future__ import annotations

import os
import signal
import socket
import sys
import threading
import time
from pathlib import Path

_SRC = Path(__file__).resolve().parent / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))


def _stop_with_parent(interval_s: float = 1.0) -> threading.Thread:
    """Ends the service once its parent is gone, so a process manager that died leaves no agent holding the port."""
    parent = os.getppid()

    def watch() -> None:
        while os.getppid() == parent:
            time.sleep(interval_s)
        os.kill(os.getpid(), signal.SIGTERM)  # uvicorn shuts down cleanly on SIGTERM

    thread = threading.Thread(target=watch, name="pyxbotagent-parent-watch", daemon=True)
    thread.start()
    return thread


def _port_in_use(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((host, port))
            return False
        except OSError:
            return True


def _modes_line(modes: dict) -> str:
    storage = modes.get("storage") or {}
    if storage:
        store = (f"memory (at most {storage.get('max_threads')} threads and "
                 f"{(storage.get('max_data_bytes') or 0) // (1024 * 1024)} MB of result data; gone on restart)")
    else:
        store = "none"
    ng = modes.get("ng") or {}
    if ng:
        reach = f"{ng.get('host') or 'no address'} with each call's own key"
    else:
        reach = "no client"
    line = f"[pyxbotagent] store: {store}; NG: {reach}"
    if ng.get("warning"):
        line += f"\n[pyxbotagent] WARNING: {ng['warning']}"
    return line


def main() -> int:
    import uvicorn

    from pyxbotagent.adapters import posting
    from pyxbotagent.catalog.metadata import check_service_revisions
    from pyxbotagent.core.config import ConfigError, bind_address, load_config
    from pyxbotagent.core.logs import configure_logging
    from pyxbotagent.core.runtime import build_runtime
    from pyxbotagent.service import create_app

    _stop_with_parent()
    configure_logging()
    try:
        config = load_config()
        host, port = bind_address(config)
    except ConfigError as exc:
        print(f"[pyxbotagent] {exc}", file=sys.stderr)
        return 2
    if not config.token_configured:
        print("[pyxbotagent] PYXBOT_AGENT_SERVICE_TOKEN is not set: every ask will be refused", file=sys.stderr)
    if _port_in_use(host, port):
        print(f"[pyxbotagent] {host}:{port} already in use", file=sys.stderr)
        return 1
    try:
        runtime = build_runtime(config)
    except ConfigError as exc:
        print(f"[pyxbotagent] {exc}", file=sys.stderr)
        return 2
    print(_modes_line(runtime.modes()), file=sys.stderr)
    # follow NG's definitions (revision, page titles, withheld columns) without a restart
    check_service_revisions()
    try:
        uvicorn.run(create_app(runtime=runtime), host=host, port=port, workers=1, log_level="info")
    finally:
        runtime.close()
        # the connections kept open to the model services are closed with the process, not left to the OS
        posting.reset_clients()
    return 0


if __name__ == "__main__":
    sys.exit(main())
