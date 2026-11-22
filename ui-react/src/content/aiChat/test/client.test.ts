import type { XbotSuggestRequest } from "@dto/pyxbot-agent.dto";
import { afterEach, describe, expect, it } from "vitest";
import { readXbotCapabilities, sendXbotSuggest } from "../suggestions/client";

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const DRAFT = "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f";

const REQUEST: XbotSuggestRequest = {
  draft_id: DRAFT,
  request_id: 3,
  thread_id: THREAD,
  fragment: "esxi-0",
  range: { start: 4, end: 10 },
  mode: "auto",
  name_op: "prefix",
  filter: { scope: "last_answer", platform: null, kind: null, class: null },
  selected: null,
};

const SOURCE = { state: "ok", reason: null, searched: 12, read: null, total: null, turn_seq: 1, name_filter: null };

const OFFER = {
  type: "object",
  label: "esxi-01.lab.local",
  insert_text: "esxi-01.lab.local",
  target: { item_id: "vmware_esxi_01", platform: "vmware", kind: "esxi", class: "virtualization" },
  labels: { platform_label: "VMware", kind_label: "ESXi", class_label: "Server" },
  parent: { item_id: "vmware_cluster_1", name: "Production", kind: "cluster" },
  distinguish: ["ESXi", "VMware", "Production"],
  ui_path: "/virtualization/vmware/esxi?item_id=vmware_esxi_01",
  source: "last_answer",
  match: { field: "name", op: "prefix", text: "esxi-0" },
  ref: "o_2",
};

const RESPONSE = {
  schema_version: "agent.suggest/1",
  draft_id: DRAFT,
  request_id: 3,
  range: { start: 4, end: 10 },
  suggestions: [OFFER],
  sources: { last_answer: SOURCE, thread: { ...SOURCE, state: "empty" }, ng: { ...SOURCE, state: "skipped", reason: "scope" } },
  partial: false,
};

interface Sent {
  url: string;
  init: RequestInit;
}

const realFetch = globalThis.fetch;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function serve(...responses: (Response | Error)[]): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (url: string, init: RequestInit) => {
    sent.push({ url: String(url), init });
    const next = responses.shift();
    if (next instanceof Error) {
      return Promise.reject(next);
    }
    return next ? Promise.resolve(next) : Promise.reject(new Error("no response"));
  };
  return sent;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("asking the server for objects", () => {
  it("posts the editor's request as it is, under the person's login, and brings the offer back", async () => {
    const sent = serve(json(RESPONSE));
    const outcome = await sendXbotSuggest(REQUEST);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/api/pyxbot/v1/suggest");
    expect(sent[0].init).toMatchObject({ method: "POST", credentials: "include" });
    expect(JSON.parse(String(sent[0].init.body))).toEqual(REQUEST);
    expect(outcome).toEqual({ kind: "ok", response: RESPONSE });
  });

  it("leaves out an offered object it cannot use, and keeps the rest", async () => {
    serve(json({ ...RESPONSE, suggestions: [OFFER, { ...OFFER, target: { platform: "vmware" } }, { ...OFFER, insert_text: "" }, "x"] }));
    const outcome = await sendXbotSuggest(REQUEST);
    expect(outcome.kind === "ok" && outcome.response.suggestions).toEqual([OFFER]);
  });

  it("brings a refusal back with its status, and never throws", async () => {
    serve(json({ schema_version: "agent.suggest/1", error: { code: "rate_limited", message: "Too many suggestion requests; slow down for a moment." } }, 429));
    expect(await sendXbotSuggest(REQUEST)).toEqual({
      kind: "refused", status: 429, error: { code: "rate_limited", message: "Too many suggestion requests; slow down for a moment." },
    });

    serve(new TypeError("Failed to fetch"));
    expect(await sendXbotSuggest(REQUEST)).toMatchObject({ kind: "refused", status: 0, error: { code: "unavailable" } });

    serve(new Response("<html>Bad gateway</html>", { status: 502 }));
    expect(await sendXbotSuggest(REQUEST)).toMatchObject({ kind: "refused", status: 502 });

    serve(json({ statusCode: 401 }, 401));
    expect(await sendXbotSuggest(REQUEST)).toMatchObject({ kind: "refused", status: 401, error: { code: "unauthorized" } });

    // an answer that is not an offer is refused as unreadable, not shown
    serve(json({ ...RESPONSE, schema_version: "agent.suggest/2" }));
    expect(await sendXbotSuggest(REQUEST)).toMatchObject({ kind: "refused", status: 200, error: { code: "bad_response" } });
    serve(json({ ...RESPONSE, sources: null }));
    expect(await sendXbotSuggest(REQUEST)).toMatchObject({ kind: "refused", error: { code: "bad_response" } });
  });

  it("is only 'aborted' when the editor dropped it", async () => {
    const aborter = new AbortController();
    aborter.abort();
    serve(new DOMException("aborted", "AbortError"));
    expect(await sendXbotSuggest(REQUEST, aborter.signal)).toEqual({ kind: "aborted" });
  });
});

describe("what the server takes", () => {
  it("is read once from the server's own route", async () => {
    const sent = serve(json({ schema_version: "agent.capabilities/1", bindings: true, suggest: true }));
    expect(await readXbotCapabilities()).toEqual({ schema_version: "agent.capabilities/1", bindings: true, suggest: true });
    expect(sent[0].url).toBe("/api/pyxbot/v1/capabilities");
    expect(sent[0].init).toMatchObject({ method: "GET", credentials: "include" });
  });

  it("is nothing at all from an older server that has no such route, or from any answer that is not one (T19)", async () => {
    const off = { schema_version: "agent.capabilities/1", bindings: false, suggest: false };
    serve(new Response("Not Found", { status: 404 }));
    expect(await readXbotCapabilities()).toEqual(off);
    serve(new TypeError("Failed to fetch"));
    expect(await readXbotCapabilities()).toEqual(off);
    serve(json({ schema_version: "agent.capabilities/2", bindings: true, suggest: true }));
    expect(await readXbotCapabilities()).toEqual(off);
    serve(json({ schema_version: "agent.capabilities/1", bindings: "yes", suggest: true }));
    expect(await readXbotCapabilities()).toEqual(off);
  });
});
