import { XbotChatRequest, XbotMessage, XbotStreamEvent } from "@dto/pyxbot-agent.dto";
import { afterEach, describe, expect, it, vi } from "vitest";
import streamTurn from "./__fixtures__/stream-turn.json";
import { parseEventFrame, sendXbotChat, XBOT_CHAT_ERRORS, XBOT_STREAM_ACCEPT } from "../agent/chatClient";
import { settledMessage, UNFINISHED_SENTENCE, XbotTurn } from "../agent/turnState";

const EVENTS = streamTurn as unknown as XbotStreamEvent[];
const BODY: XbotChatRequest = {
  message: "CPU of app01?", thread_id: EVENTS[0].thread_id, turn_token: "turn-2", page_context: null, answer_to: null,
};

function frameOf(event: XbotStreamEvent): string {
  return `event: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`;
}

/** A response whose body arrives in the given pieces; `hold` keeps it open until the request is aborted. */
function streamed(pieces: string[], opts: { hold?: AbortSignal } = {}): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) {
        controller.enqueue(encoder.encode(piece));
      }
      if (opts.hold) {
        opts.hold.addEventListener("abort", () => controller.error(new DOMException("The request was aborted", "AbortError")));
        return;
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
}

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
}

function fetchAnswering(response: (init: RequestInit) => Response) {
  const calls: RequestInit[] = [];
  vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
    calls.push(init);
    return Promise.resolve(response(init));
  }));
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a followed turn", () => {
  it("asks for the turn's events and hears the turn after every event, then ends with its message", async () => {
    const calls = fetchAnswering(() => streamed(EVENTS.map(frameOf)));
    const heard: XbotTurn[] = [];

    const outcome = await sendXbotChat(BODY, undefined, (turn) => heard.push(turn));

    expect((calls[0].headers as Record<string, string>).Accept).toBe(XBOT_STREAM_ACCEPT);
    expect(heard.map((turn) => turn.progress.lastSeq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(heard[1].progress.phase?.phase).toBe("calling_tool");
    // the blocks are drawn as they come: the value first, the table pending, then ready
    expect(heard[2].message.blocks.map((block) => block.id)).toEqual(["b_1"]);
    expect(heard[3].message.blocks.map((block) => [block.id, block.state])).toEqual([["b_1", "ready"], ["b_2", "pending"]]);
    expect(outcome.kind).toBe("message");
    const done = EVENTS[6] as Extract<XbotStreamEvent, { event: "done" }>;
    expect(outcome.kind === "message" && outcome.message).toEqual(done.message);
    expect(outcome.kind === "message" && outcome.turn?.progress.outcome).toBe("done");
  });

  it("reads an event only once its blank line has come, however the bytes were cut, and skips comments", async () => {
    const text = EVENTS.map(frameOf).join(": still working\n\n").split("\n").join("\r\n");
    const pieces = [text.slice(0, 5), text.slice(5, 333), text.slice(333, 334), text.slice(334, 900), text.slice(900)];
    fetchAnswering(() => streamed(pieces));
    const heard: XbotTurn[] = [];

    const outcome = await sendXbotChat(BODY, undefined, (turn) => heard.push(turn));

    expect(heard.map((turn) => turn.progress.lastSeq)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(outcome.kind === "message" && outcome.message.state).toBe("ready");
  });

  it("says a turn whose stream ended before the turn did was not finished, also when it is read back", async () => {
    fetchAnswering(() => streamed(EVENTS.slice(0, 4).map(frameOf)));
    const heard: XbotTurn[] = [];

    const outcome = await sendXbotChat(BODY, undefined, (turn) => heard.push(turn));

    expect(heard[heard.length - 1].progress.outcome).toBe("unfinished");
    expect(outcome.kind).toBe("message");
    const message = (outcome as { message: XbotMessage }).message;
    expect(message.state).toBe("error");
    expect(message.error).toEqual({ code: "unfinished", message: UNFINISHED_SENTENCE });
    expect(message.blocks.map((block) => block.id)).toEqual(["b_1", "b_2"]);
  });

  it("keeps a stopped turn stopped", async () => {
    const cancelled = { ...EVENTS[1], seq: 3, event: "cancelled", by_turn_seq: 3, reason: "replaced" } as unknown as XbotStreamEvent;
    fetchAnswering(() => streamed([frameOf(EVENTS[0]), frameOf(EVENTS[1]), frameOf(cancelled)]));

    const outcome = await sendXbotChat(BODY, undefined, () => undefined);

    expect(outcome.kind === "message" && outcome.message.state).toBe("cancelled");
    expect(outcome.kind === "message" && outcome.turn?.progress.cancelled?.reason).toBe("replaced");
  });

  it("takes a refusal before the turn started as the refusal it is", async () => {
    fetchAnswering(() => json(404, { schema_version: "agent.ask/1", error: { code: "thread_not_found", message: "Gone." } }));
    const heard: XbotTurn[] = [];

    const outcome = await sendXbotChat(BODY, undefined, (turn) => heard.push(turn));

    expect(heard).toEqual([]);
    expect(outcome).toEqual({ kind: "refused", status: 404, error: { code: "thread_not_found", message: "Gone." } });
  });

  it("cannot show a stream that never said its turn was accepted", async () => {
    fetchAnswering(() => streamed([frameOf(EVENTS[1]), "event: nonsense\ndata: {oops\n\n"]));

    const outcome = await sendXbotChat(BODY, undefined, () => undefined);

    expect(outcome).toEqual({ kind: "refused", status: 200, error: { code: "bad_response", message: XBOT_CHAT_ERRORS.unreadable } });
  });

  it("ignores an event whose name and tag disagree", async () => {
    const wrong = frameOf(EVENTS[1]).replace("event: status", "event: done");
    fetchAnswering(() => streamed([frameOf(EVENTS[0]), wrong, frameOf(EVENTS[6])]));
    const heard: XbotTurn[] = [];

    await sendXbotChat(BODY, undefined, (turn) => heard.push(turn));

    expect(heard.map((turn) => turn.progress.lastSeq)).toEqual([1, 7]);
  });

  it("is simply aborted when the chat stops waiting", async () => {
    const aborter = new AbortController();
    fetchAnswering((init) => streamed([frameOf(EVENTS[0])], { hold: init.signal }));
    const heard: XbotTurn[] = [];

    const outcome = sendXbotChat(BODY, aborter.signal, (turn) => {
      heard.push(turn);
      aborter.abort();
    });

    expect(await outcome).toEqual({ kind: "aborted" });
    expect(heard).toHaveLength(1);
  });
});

describe("a message sent without following its turn", () => {
  it("asks for the answer alone and gets it whole, as before", async () => {
    const done = EVENTS[6] as Extract<XbotStreamEvent, { event: "done" }>;
    const calls = fetchAnswering(() => json(200, done.message));

    const outcome = await sendXbotChat(BODY);

    expect((calls[0].headers as Record<string, string>).Accept).toBe("application/json");
    expect(outcome).toEqual({ kind: "message", message: done.message });
  });
});

describe("reading one server-sent event", () => {
  it("gives its name and its data, the data lines joined", () => {
    expect(parseEventFrame("event: status\ndata: {\"a\":1}")).toEqual({ event: "status", data: "{\"a\":1}" });
    expect(parseEventFrame("data: one\ndata: two")).toEqual({ event: "message", data: "one\ntwo" });
    expect(parseEventFrame("event:done\ndata:{}")).toEqual({ event: "done", data: "{}" });
  });

  it("gives nothing for a comment or a frame without data", () => {
    expect(parseEventFrame(": still working")).toBeNull();
    expect(parseEventFrame("event: status")).toBeNull();
    expect(parseEventFrame("")).toBeNull();
  });
});

describe("what a finished stream leaves in the conversation", () => {
  it("is nothing while the turn runs", () => {
    const running = { message: EVENTS[0] as unknown as XbotMessage, progress: { outcome: "running", phase: null, cancelled: null, lastSeq: 1 } } as XbotTurn;
    expect(settledMessage(running)).toBeNull();
    expect(settledMessage(null)).toBeNull();
  });
});
