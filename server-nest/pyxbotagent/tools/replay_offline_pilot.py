"""Replay the exact provider requests and public NG responses of a pilot, without network access."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import httpx

from tools.offline_pilot import (World, VerificationCache, ManualClock, NgMetadataCache, use_metadata_cache,
    MemoryStore, chat_context, Runtime, Config, load_catalog, model_config, run_turn, ask_request, credentials,
    pilot_adapter, evaluate, posting, contract_hash)


class ExactTransport(httpx.BaseTransport):
    def __init__(self, calls):
        self.calls = calls
        self.position = 0
        self.errors = []

    def handle_request(self, request):
        actual = {"method": request.method, "path": request.url.path,
                  "request": json.loads(request.content) if request.content else None}
        expected = self.calls[self.position] if self.position < len(self.calls) else {}
        if actual != {key: expected.get(key) for key in actual}:
            error = f"Exact model input differs at HTTP request {self.position + 1} ({request.url.path})"
            self.errors.append(error)
            raise AssertionError(error)
        self.position += 1
        if "error_type" in expected or "response" not in expected:
            self.errors.append("Recorded transport failure is not a verified training target")
            raise AssertionError(self.errors[-1])
        return httpx.Response(expected["status"], json=expected["response"])


def replay(folder, *, require_hash=True):
    folder = Path(folder)
    recording = json.loads((folder / "model.json").read_text())
    meta = recording["meta"]
    if require_hash and meta["contract_sha256"] != contract_hash():
        raise ValueError("Contract hash differs; replay using the recorded source snapshot")
    saved_world = json.loads((folder / "world.json").read_text())
    saved_outcome = json.loads((folder / "outcome.json").read_text())
    ng = World(allow_generated=False)
    ng_recordings = json.loads((folder / "ng.json").read_text())["recordings"]
    for row in ng_recordings:
        ng.add_recording(row)
    ng.truth, ng.now = saved_world["truth"], saved_world["now"]
    clock = ManualClock(ng.now)
    use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    store, ctx = MemoryStore(clock=clock), chat_context()
    store.open_thread(ctx)
    runtime = Runtime(config=Config(prompt_profile=meta["profile"]), clock=clock, store=store,
                      catalog=load_catalog(), ng_factory=lambda ctx, creds: ng)
    transport, cache = ExactTransport(recording["calls"]), VerificationCache()
    model = model_config(provider="ollama", endpoint=meta["endpoint"], model=meta["model"], api_key=None)
    try:
        message = run_turn(ask_request(meta["question"], credentials=credentials(model=model)), runtime,
            adapter_factory=lambda choice: pilot_adapter(choice, transport, cache, meta["temperature"]), environ={})
        verdict = evaluate(message, store, ctx, ng.truth, ng=ng)
        if transport.errors or transport.position != len(transport.calls):
            raise AssertionError(transport.errors or "Not every recorded model request was replayed")
        if ng.recorded != ng_recordings:
            raise AssertionError("NG replay calls or responses differ from the recording")
        if verdict != saved_outcome["evaluation"]:
            raise AssertionError("Independent evaluation changed during replay")
        return {"evaluation": verdict, "model_requests": transport.position, "ng_requests": len(ng.recorded)}
    finally:
        posting.reset_clients()
        use_metadata_cache(None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    result = replay(args.folder)
    print(json.dumps(result))
    return int(not result["evaluation"]["fulfilled"])


if __name__ == "__main__":
    raise SystemExit(main())
