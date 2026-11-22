import { XbotHistory, XbotMessage, XbotQuestionBlock, XbotTableBlock } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { optionAnswer } from "../agent/blocks/QuestionBlock";
import {
  closeXbotThread, dataPageUrl, errorBodyOf, loadXbotPage, loadXbotStarters, sendXbotChat, XBOT_CHAT_ERRORS, xbotPageContext,
} from "../agent/chatClient";
import {
  afterStop, answerText, assistantEntry, beforeNewTurn, lastAnswerKey, newXbotConversation, OpenThreads, settleTurn,
  storedChatItems, threadAfterStarters, userEntry, xbotChatBody, XbotChatItem,
} from "../agent/chatThread";
import { firstRows, readNextRows } from "../agent/pages";

const MESSAGE = allBlocks as unknown as XbotMessage;
const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const TABLE = MESSAGE.blocks.find((block) => block.type === "table") as XbotTableBlock;
const QUESTION = MESSAGE.blocks.find((block) => block.type === "question") as XbotQuestionBlock;

/** The fields the chat door accepts; it refuses any other. */
const DOOR_FIELDS = ["answer_to", "message", "page_context", "thread_id", "turn_token"];

interface Sent {
  url: string;
  init: RequestInit;
}

const realFetch = globalThis.fetch;
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Every request the code makes is recorded and answered with the next response in line. */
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

function withNavigator(value: unknown): void {
  Object.defineProperty(globalThis, "navigator", { value, configurable: true, writable: true });
}

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realNavigator) {
    Object.defineProperty(globalThis, "navigator", realNavigator);
  }
});

describe("a message on its way to the chat door", () => {
  it("goes as one JSON request with exactly the fields the door accepts, and comes back as the message", async () => {
    const sent = serve(json(MESSAGE));
    const body = xbotChatBody({ text: "top 10 vms by cpu" }, THREAD, "turn-1", null);

    const outcome = await sendXbotChat(body);

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/api/pyxbot/v1/chat");
    expect(sent[0].init.method).toBe("POST");
    expect(sent[0].init.credentials).toBe("include");
    const wire = JSON.parse(String(sent[0].init.body));
    expect(Object.keys(wire).sort()).toEqual(DOOR_FIELDS);
    expect(wire).toEqual({
      message: "top 10 vms by cpu",
      thread_id: THREAD,
      turn_token: "turn-1",
      page_context: null,
      answer_to: null,
    });
    expect(outcome).toEqual({ kind: "message", message: MESSAGE });
  });

  it("carries the finished text exactly as it was given: trimming is done once, before it (finalizeDraft)", () => {
    // Cutting here again would move every picked range; see suggestions/draft.test.ts for the trim itself.
    expect(xbotChatBody({ text: "  top 10 vms by cpu  " }, THREAD, "turn-1", null).message).toBe("  top 10 vms by cpu  ");
    const long = "x".repeat(2100);
    expect(xbotChatBody({ text: long }, THREAD, "turn-1", null).message).toBe(long);
  });

  it("carries picked objects only when there are some, and never with a reply to a question", () => {
    const picked = [{
      type: "object" as const,
      range: { start: 9, end: 17 },
      text: "app-prod",
      target: { item_id: "k8s_ns_app-prod_c2", platform: "kubernetes", kind: "namespace" },
    }];
    const body = xbotChatBody({ text: "show cpu app-prod", bindings: picked }, THREAD, "turn-3", null);
    expect(Object.keys(body).sort()).toEqual([...DOOR_FIELDS, "bindings"].sort());
    expect(body.bindings).toEqual(picked);

    expect(Object.keys(xbotChatBody({ text: "show cpu app-prod", bindings: [] }, THREAD, "t", null)).sort()).toEqual(DOOR_FIELDS);
    expect("bindings" in xbotChatBody({ text: "show cpu app-prod" }, THREAD, "t", null)).toBe(false);
    const reply = xbotChatBody({ text: "", bindings: picked, answerTo: optionAnswer(QUESTION.config, QUESTION.config.options[1]) }, THREAD, "t", null);
    expect("bindings" in reply).toBe(false);
  });

  it("brings the detail of a refused pick through to the page, as the service wrote it (T30)", async () => {
    const refusal = {
      schema_version: "agent.ask/1",
      error: {
        code: "invalid_binding",
        message: "The selection of \u2018app-prod\u2019 no longer matches the text. Pick it again, or send the sentence without it.",
        detail: { index: 1, reason: "text_mismatch", item_id: "k8s_ns_app-prod_c2" },
      },
    };
    serve(json(refusal, 400));
    const outcome = await sendXbotChat(xbotChatBody({ text: "show cpu app-prod" }, THREAD, "t", null), undefined, () => undefined);
    expect(outcome.kind).toBe("refused");
    const error = outcome.kind === "refused" ? outcome.error : null;
    expect(error).toEqual(refusal.error);
    expect((error?.detail as { index: number }).index).toBe(1);
    expect(errorBodyOf({ error: { code: "x", message: "y" } })).toEqual({ code: "x", message: "y" });
    expect(errorBodyOf({ error: { code: "x" } })).toBeNull();
  });

  it("answers a question with the option pressed and no words of its own", () => {
    const body = xbotChatBody({ text: "ignored", answerTo: optionAnswer(QUESTION.config, QUESTION.config.options[1]) }, THREAD, "turn-2", null);
    expect(body).toEqual({
      message: "",
      thread_id: THREAD,
      turn_token: "turn-2",
      page_context: null,
      answer_to: { question_id: "q_1", option_id: "o_5", free_text: null },
    });
  });

  it("brings back the sentence of a refusal as it was written for the person", async () => {
    serve(json({ schema_version: "agent.ask/1", error: { code: "not_configured", message: "Xbot is not configured. Ask an administrator." } }, 503));
    const outcome = await sendXbotChat(xbotChatBody({ text: "hi" }, THREAD, "t", null));
    expect(outcome).toEqual({
      kind: "refused",
      status: 503,
      error: { code: "not_configured", message: "Xbot is not configured. Ask an administrator." },
    });
  });

  it("says so in its own words when there is no answer to read", async () => {
    serve(new Error("connection refused"));
    const lost = await sendXbotChat(xbotChatBody({ text: "hi" }, THREAD, "t", null));
    expect(lost).toMatchObject({ kind: "refused", error: { message: XBOT_CHAT_ERRORS.unreachable } });

    serve(new Response("<html>Bad gateway</html>", { status: 502 }));
    const garbled = await sendXbotChat(xbotChatBody({ text: "hi" }, THREAD, "t", null));
    expect(garbled).toMatchObject({ kind: "refused", status: 502, error: { message: XBOT_CHAT_ERRORS.unreadable } });

    serve(json({ statusCode: 401 }, 401));
    const signedOut = await sendXbotChat(xbotChatBody({ text: "hi" }, THREAD, "t", null));
    expect(signedOut).toMatchObject({ kind: "refused", status: 401, error: { message: XBOT_CHAT_ERRORS.signedOut } });
  });

  it("is only 'aborted' when the person stopped it", async () => {
    const aborter = new AbortController();
    aborter.abort();
    serve(new Error("aborted"));
    expect(await sendXbotChat(xbotChatBody({ text: "hi" }, THREAD, "t", null), aborter.signal)).toEqual({ kind: "aborted" });
  });
});

describe("the page the chat was opened on, as the door takes it", () => {
  it("keeps only the fields the door knows, in whole seconds", () => {
    const loose = {
      item_id: "vm-42",
      label: "app01",
      platform: "VMware",
      kind: "vm",
      class: "virtualization",
      page: "/virtualization/VMWARE/vm-42",
      window: { start: 1758000000.25, end: 1758086400.75 },
      extra: "not for the door",
    };
    expect(xbotPageContext(loose as never)).toEqual({
      item_id: "vm-42",
      label: "app01",
      platform: "VMware",
      kind: "vm",
      class: "virtualization",
      page: "/virtualization/VMWARE/vm-42",
      window: { start: 1758000000, end: 1758086401 },
    });
    expect(xbotPageContext({ item_id: "vm-42", window: { preset: "week" } })).toEqual({ item_id: "vm-42", window: { preset: "week" } });
  });

  it("travels as no page at all when it names no item, and without a range that is not one", () => {
    expect(xbotPageContext(undefined)).toBeNull();
    expect(xbotPageContext({ label: "All storage" })).toBeNull();
    expect(xbotPageContext({ item_id: "vm-42", window: { start: 0, end: 0 } })).toEqual({ item_id: "vm-42" });
  });
});

describe("the rest of a table", () => {
  it("is read through the door's data route, a page at a time", async () => {
    expect(dataPageUrl(THREAD, "r_2", { offset: 6, limit: 25, series_index: null }))
      .toBe(`/api/pyxbot/v1/data/${THREAD}/r_2?offset=6&limit=25`);
    expect(dataPageUrl(THREAD, "r_4", { offset: 0, limit: 200, series_index: 1 }))
      .toBe(`/api/pyxbot/v1/data/${THREAD}/r_4?offset=0&limit=200&series_index=1`);

    const page = {
      schema_version: "agent.data-page/1", ref: "r_2", kind: "rows", offset: 6, limit: 25, total: 57, next_offset: 31,
      state: "present", rows: Array.from({ length: 25 }, (_, i) => [`vm-${i + 7}`, i]), access_checked_at: 1,
    };
    const sent = serve(json(page));
    const read = await readNextRows(firstRows(TABLE.config), TABLE.config.data_ref, THREAD, loadXbotPage);

    expect(sent[0].url).toBe(`/api/pyxbot/v1/data/${THREAD}/r_2?offset=6&limit=25`);
    expect(sent[0].init.method).toBe("GET");
    expect(sent[0].init.credentials).toBe("include");
    expect(read.rows).toHaveLength(31);
    expect(read.nextOffset).toBe(31);
    expect(read.problem).toBeNull();
  });

  it("says why it cannot be read, and offers another try only when trying again can help", async () => {
    serve(json({ schema_version: "agent.data-page/1", error: { code: "expired", message: "gone" } }, 410));
    const expired = await readNextRows(firstRows(TABLE.config), TABLE.config.data_ref, THREAD, loadXbotPage);
    expect(expired.problem).toContain("no longer kept");
    expect(expired.canRetry).toBe(false);

    // The door's own refusal when it could not ask the service: same envelope, a code of the door's.
    serve(json({ schema_version: "agent.data-page/1", error: { code: "unavailable", message: "Xbot is not available right now." } }, 503));
    const down = await readNextRows(firstRows(TABLE.config), TABLE.config.data_ref, THREAD, loadXbotPage);
    expect(down.problem).toBe("The next rows could not be read.");
    expect(down.canRetry).toBe(true);
  });
});

describe("closing the chat window", () => {
  it("gives the thread's key back with a beacon", () => {
    const beacons: string[] = [];
    withNavigator({
      sendBeacon: (url: string) => {
        beacons.push(url);
        return true;
      },
    });
    const sent = serve();
    closeXbotThread(THREAD);
    expect(beacons).toEqual([`/api/pyxbot/v1/thread/${THREAD}/close`]);
    expect(sent).toHaveLength(0);
  });

  it("falls back to a request that may outlive the page when there is no beacon", () => {
    withNavigator({});
    const sent = serve(new Response(null, { status: 204 }));
    closeXbotThread(THREAD);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(`/api/pyxbot/v1/thread/${THREAD}/close`);
    expect(sent[0].init).toMatchObject({ method: "POST", credentials: "include", keepalive: true });
  });

  it("closes each thread that was asked something, once", () => {
    const open = new OpenThreads();
    expect(open.leave("never-asked")).toBe(false);
    open.asked("t-1");
    open.asked("t-2");
    expect(open.leave("t-1")).toBe(true);
    expect(open.leave("t-1")).toBe(false);
    open.asked("t-1");
    expect(open.leaveAll().sort()).toEqual(["t-1", "t-2"]);
    expect(open.leaveAll()).toEqual([]);
  });
});

describe("the conversation as the tab keeps it", () => {
  it("stores an answer small, and a reopened conversation draws it from the same message", () => {
    const entry = assistantEntry(MESSAGE);
    expect(entry.message).toBe(answerText(MESSAGE));
    expect(entry.message.split("\n\n")).toHaveLength(MESSAGE.blocks.length);
    expect(entry.xbot?.claims).toEqual([]);
    expect(entry.xbot?.trace).toEqual([]);
    expect(entry.xbot?.usage).toBeNull();
    expect(entry.xbot?.blocks).toEqual(MESSAGE.blocks);

    // Through the tab's storage and back, as the history list does it.
    const conversation: XbotHistory = JSON.parse(JSON.stringify({
      localId: "local-1", threadId: THREAD, topic: "top 10 vms by cpu", updated: "2026-09-25",
      messages: [userEntry("top 10 vms by cpu"), entry],
    }));
    const items = storedChatItems(conversation);
    expect(items.map((item) => item.role)).toEqual(["user", "assistant"]);
    expect(items[0].content).toBe("top 10 vms by cpu");
    expect(items[1].message?.thread_id).toBe(THREAD);
    expect(items[1].message?.blocks.map((block) => block.type)).toEqual(MESSAGE.blocks.map((block) => block.type));
  });

  it("lets only the newest answer ask, and never adds an answer to a list that moved on", () => {
    const answered: XbotChatItem = { key: "a-1", role: "assistant", content: "", message: MESSAGE };
    const asked: XbotChatItem = { key: "u-2", role: "user", content: "and memory?" };
    const waiting: XbotChatItem = { key: "a-2", role: "assistant", content: "", pending: true };
    const greeting: XbotChatItem = { key: "hello", role: "assistant", content: "Hi" };

    expect(lastAnswerKey([greeting, asked, answered])).toBe("a-1");
    expect(lastAnswerKey([answered, asked, waiting])).toBe("");
    expect(beforeNewTurn([answered, asked, waiting])).toEqual([answered, asked]);

    const settled = settleTurn([answered, asked, waiting], "a-2", { ...waiting, pending: false, message: MESSAGE });
    expect(settled[2]).toMatchObject({ key: "a-2", message: MESSAGE });
    expect(lastAnswerKey(settled)).toBe("a-2");
    expect(settleTurn([answered], "a-2", { ...waiting, message: MESSAGE })).toEqual([answered]);
    expect(settleTurn([answered, asked, waiting], "a-2", null)).toEqual([answered, asked]);
  });

  it("lets a question be answered again when its answer was stopped before the turn began", () => {
    const question: XbotChatItem = { key: "a-1", role: "assistant", content: "", message: MESSAGE };
    const answer: XbotChatItem = {
      key: "u-2", role: "user", content: "app03", sent: { text: "", answerTo: { question_id: "q", option_id: "o", free_text: null } },
    };
    const waiting: XbotChatItem = { key: "a-2", role: "assistant", content: "", pending: true };
    const stopped = afterStop([question, answer, waiting], "a-2");
    expect(stopped).toEqual([question]);
    expect(lastAnswerKey(stopped)).toBe("a-1");
    // once the turn began the service took the answer: the line stays, the question is spent (counter-example)
    const began = afterStop([question, answer, { ...waiting, turn: { message: MESSAGE } as never }], "a-2");
    expect(began).toEqual([question, answer]);
    expect(lastAnswerKey(began)).toBe("");
    // a typed question that was stopped stays in the thread, as before
    const typed: XbotChatItem = { key: "u-2", role: "user", content: "and memory?", sent: { text: "and memory?" } };
    expect(afterStop([question, typed, waiting], "a-2")).toEqual([question, typed]);
  });
});

describe("the examples the window opens with", () => {
  const PAGE = { item_id: "vmware:esxi:0042", label: "Summary", platform: "vmware", kind: "esxi", class: "virtualization" };
  const STARTERS = {
    schema_version: "agent.starters/1",
    about: {
      item_id: "vmware:esxi:0042", name: "esxi-04.dr.lab.local", class: "virtualization", class_label: "Server",
      platform: "vmware", platform_label: "VMware", kind: "esxi", kind_label: "ESXi", ui_path: null,
    },
    page_examples: [{ key: "trend", label: "show the CPU usage of esxi-04.dr.lab.local over the last 7 days" }],
    examples: [{ key: "list", label: "list all VMware VMs" }],
    thread_id: THREAD,
  };

  it("are asked of the server with the thread and the page, and come back as the service gave them", async () => {
    const sent = serve(json(STARTERS));
    const starters = await loadXbotStarters(PAGE, THREAD);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("/api/pyxbot/v1/starters");
    expect(sent[0].init.method).toBe("POST");
    expect(sent[0].init.credentials).toBe("include");
    expect(JSON.parse(String(sent[0].init.body))).toEqual({ thread_id: THREAD, page_context: xbotPageContext(PAGE) });
    expect(starters).toEqual(STARTERS);
  });

  it("go without a page when the chat was opened on none, and without a thread when there is none yet", async () => {
    const sent = serve(json({ ...STARTERS, about: null, page_examples: [] }), json({ ...STARTERS, about: null, page_examples: [] }));
    await loadXbotStarters(null, THREAD);
    expect(JSON.parse(String(sent[0].init.body))).toEqual({ thread_id: THREAD });
    await loadXbotStarters({ label: "All storage" }, null);
    expect(JSON.parse(String(sent[1].init.body))).toEqual({});
  });

  it("keep only examples that say something", async () => {
    serve(json({ ...STARTERS, examples: [{ key: "list", label: "list all VMware VMs" }, { key: "count" }, "x", { key: "rank", label: "  " }] }));
    expect((await loadXbotStarters(PAGE, THREAD))?.examples).toEqual([{ key: "list", label: "list all VMware VMs" }]);
  });

  it("are nothing, never an error, when the service cannot give them: the window shows its own examples", async () => {
    serve(json({ schema_version: "agent.starters/1", error: { code: "unavailable", message: "Xbot is not available." } }, 503));
    expect(await loadXbotStarters(PAGE, THREAD)).toBeNull();
    serve(new TypeError("Failed to fetch"));
    expect(await loadXbotStarters(PAGE, THREAD)).toBeNull();
    serve(json({ ...STARTERS, schema_version: "agent.starters/2" }));
    expect(await loadXbotStarters(PAGE, THREAD)).toBeNull();
    serve(json({ ...STARTERS, examples: "list" }));
    expect(await loadXbotStarters(PAGE, THREAD)).toBeNull();
    const aborter = new AbortController();
    aborter.abort();
    serve(new DOMException("aborted", "AbortError"));
    expect(await loadXbotStarters(PAGE, THREAD, aborter.signal)).toBeNull();
  });

  it("name the thread the first message goes to, which then has a key to give back", () => {
    const fresh = newXbotConversation("local-1", THREAD, "2026-09-27T08:00:00Z");
    expect(threadAfterStarters(fresh, { ...STARTERS } as never)).toBe(THREAD);
    const open = new OpenThreads();
    open.asked(threadAfterStarters(fresh, STARTERS as never));
    expect(open.leave(THREAD)).toBe(true);
    // the server made a thread of its own: the conversation takes it
    const other = "0c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e";
    expect(threadAfterStarters(fresh, { ...STARTERS, thread_id: other } as never)).toBe(other);
  });

  it("never move a conversation that has asked something already, nor one the server named no thread for", () => {
    const asked: XbotHistory = { ...newXbotConversation("local-2", THREAD, "2026-09-27T08:00:00Z"), messages: [userEntry("find esxi-04")] };
    expect(threadAfterStarters(asked, STARTERS as never)).toBeNull();
    const fresh = newXbotConversation("local-3", THREAD, "2026-09-27T08:00:00Z");
    expect(threadAfterStarters(fresh, { ...STARTERS, thread_id: undefined } as never)).toBeNull();
    expect(threadAfterStarters(null, STARTERS as never)).toBeNull();
    expect(threadAfterStarters(fresh, null)).toBeNull();
  });
});

describe("the chat and the earlier chat", () => {
  it("never asks the earlier chat's stream route any more", () => {
    for (const file of ["../AIChatConversation.tsx", "../chatService.ts"]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(source, file).not.toContain("/chat/stream");
      expect(source, file).not.toContain("streamPyxbotChat");
    }
  });
});
