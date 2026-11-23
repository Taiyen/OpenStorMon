import type { XbotSuggestion, XbotSuggestRequest, XbotSuggestResponse, XbotSuggestSourceState } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import {
  answered, askNow, askSearch, buttonState, closeOffer, dismiss, due, FlowStep, forDraft, keyIntent, moveActive, moveSearchActive,
  offerGroups, offerNotes, offersSearchAll, optionCount, quietText, searchAnswered, startFlow, startSearch, SUGGEST_DELAY_MS,
  SUGGEST_MAX_DELAY_MS, SuggestFlow, SuggestOutcome, typed,
} from "../suggestions/flow";

const DRAFT = "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f";
const NEXT_DRAFT = "0c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e";
const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const CTX = { threadId: THREAD, selected: null };

const QUIET: XbotSuggestSourceState = { state: "skipped", reason: "scope", searched: null, read: null, total: null, turn_seq: null, name_filter: null };

function offered(name: string, itemId: string, source: XbotSuggestion["source"] = "last_answer"): XbotSuggestion {
  return {
    type: "object",
    label: name,
    insert_text: name,
    target: { item_id: itemId, platform: "vmware", kind: "esxi", class: "virtualization" },
    labels: { platform_label: "VMware", kind_label: "ESXi", class_label: "Server" },
    parent: { item_id: `${itemId}_cluster`, name: "Production", kind: "cluster" },
    distinguish: ["ESXi", "VMware", "Production"],
    ui_path: null,
    source,
    match: { field: "name", op: "prefix", text: "esxi" },
    ref: null,
  };
}

function reply(sent: XbotSuggestRequest, suggestions: XbotSuggestion[], more: Partial<XbotSuggestResponse> = {}): SuggestOutcome {
  return {
    kind: "ok",
    response: {
      schema_version: "agent.suggest/1",
      draft_id: sent.draft_id,
      request_id: sent.request_id,
      range: sent.range,
      suggestions,
      sources: { last_answer: { ...QUIET, state: "ok" }, thread: { ...QUIET, state: "empty" }, ng: QUIET },
      partial: false,
      ...more,
    },
  };
}

function refused(status: number, code: string): SuggestOutcome {
  return { kind: "refused", status, error: { code, message: `refused ${code}` } };
}

function at(text: string, start = 0) {
  return { start, end: start + text.length, fragment: text };
}

/** Types a word and lets its wait run out: the request that goes. */
function typeAndWait(flow: SuggestFlow, word: string, start = 0): FlowStep {
  const waited = typed(flow, at(word, start));
  expect(waited.wait).toBe(waited.flow.delayMs);
  return due(waited.flow, CTX);
}

describe("asking the service while the person types", () => {
  it("waits 250 ms after the last key, then asks once for the word at the cursor, with the draft's own numbering", () => {
    const flow = startFlow(DRAFT);
    const first = typed(flow, at("es"));
    expect(first.wait).toBe(SUGGEST_DELAY_MS);
    expect(first.send).toBeNull();
    const step = due(first.flow, CTX);
    expect(step.send).toEqual({
      draft_id: DRAFT,
      request_id: 1,
      thread_id: THREAD,
      fragment: "es",
      range: { start: 0, end: 2 },
      mode: "auto",
      name_op: "prefix",
      filter: { scope: "last_answer", platform: null, kind: null, class: null },
      selected: null,
    });
    expect(due(step.flow, CTX).send).toBeNull();
  });

  it("does not ask for a single character, but the button does", () => {
    const flow = startFlow(DRAFT);
    const short = typed(flow, at("e"));
    expect(short.wait).toBeNull();
    expect(due(short.flow, CTX).send).toBeNull();
    // one character of two units is still one character
    expect(typed(flow, at("𝔸")).wait).toBeNull();
    expect(askNow(flow, at("e"), CTX).send).toMatchObject({ fragment: "e", request_id: 1 });
  });

  it("keeps one request in flight; the newer words wait and only the newest goes (T15a)", () => {
    let step = typeAndWait(startFlow(DRAFT), "es");
    const first = step.send;
    expect(first.request_id).toBe(1);

    step = typed(step.flow, at("esx"));
    step = due(step.flow, CTX);
    expect(step.send).toBeNull();
    step = typed(step.flow, at("esxi"));
    step = due(step.flow, CTX);
    expect(step.send).toBeNull();

    step = answered(step.flow, first, reply(first, [offered("esxi-01", "id_1")]), "es");
    expect(step.wait).toBe(0);
    step = due(step.flow, CTX);
    expect(step.send).toMatchObject({ fragment: "esxi", request_id: 2 });
  });

  it("drops a late answer: an older request, another draft, or words no longer at the cursor (T14)", () => {
    let step = typeAndWait(startFlow(DRAFT), "esxi-0");
    const thirteen = { ...(step.send), request_id: 13 };
    const flow: SuggestFlow = { ...step.flow, lastRequestId: 14, inFlight: { requestId: 14, want: { fragment: "esxi-03", range: { start: 0, end: 7 }, manual: false } } };
    step = answered(flow, thirteen, reply(thirteen, [offered("esxi-01", "id_1")]), "show esxi-0");
    expect(step.flow.offer).toBeNull();
    expect(step.flow.inFlight?.requestId).toBe(14);

    const mine = typeAndWait(startFlow(DRAFT), "esxi-0");
    const sent = mine.send;
    const changed = answered(mine.flow, sent, reply(sent, [offered("esxi-01", "id_1")]), "esxi-9");
    expect(changed.flow.offer).toBeNull();

    const otherDraft = answered(forDraft(mine.flow, NEXT_DRAFT).flow, sent, reply(sent, [offered("esxi-01", "id_1")]), "esxi-0");
    expect(otherDraft.flow.offer).toBeNull();

    // the counter-example: the same words still there open the offer
    const fits = answered(mine.flow, sent, reply(sent, [offered("esxi-01", "id_1")]), "esxi-0 and more");
    expect(fits.flow.offer?.items.map((item) => item.label)).toEqual(["esxi-01"]);
    expect(fits.flow.active).toBe(-1);
  });

  it("starts the numbering again for a new draft and aborts what is still out", () => {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const next = forDraft(step.flow, NEXT_DRAFT);
    expect(next.abort).toBe(true);
    expect(next.flow.draftId).toBe(NEXT_DRAFT);
    expect(due(typed(next.flow, at("esxi")).flow, CTX).send).toMatchObject({ draft_id: NEXT_DRAFT, request_id: 1 });
  });

  it("does not ask without a thread to name", () => {
    const waited = typed(startFlow(DRAFT), at("esxi"));
    expect(due(waited.flow, { threadId: null, selected: null }).send).toBeNull();
  });

  it("never asks for words past the 2000 units of a message, which the service refuses (counter-example: up to 2000)", () => {
    // a word ending at unit 2000 is asked for; one ending past it is not, by typing or by the button
    const fits = due(typed(startFlow(DRAFT), at("ab", 1998)).flow, CTX);
    expect(fits.send?.range).toEqual({ start: 1998, end: 2000 });
    const past = due(typed(startFlow(DRAFT), at("abc", 2000)).flow, CTX);
    expect(past.send).toBeNull();
    expect(past.flow.want).toBeNull();
    expect(askNow(startFlow(DRAFT), at("abc", 2000), CTX).send).toBeNull();
  });
});

describe("a request out belongs to the word at the cursor in the focused editor", () => {
  const found = (sent: XbotSuggestRequest) => reply(sent, [offered("esxi-01", "id_1")]);

  it("is dropped when a blank follows the word before the answer comes, and the answer opens nothing", () => {
    const out = typeAndWait(startFlow(DRAFT), "esxi-0");
    const blank = typed(out.flow, null);
    expect(blank.abort).toBe(true);
    expect(blank.flow.inFlight).toBeNull();
    const late = answered(blank.flow, out.send, found(out.send), "esxi-0 ", null);
    expect(late.flow.offer).toBeNull();
  });

  it("is dropped when the person goes on in another word, whose request then goes without waiting for the old answer", () => {
    const out = typeAndWait(startFlow(DRAFT), "esxi-0");
    const next = typed(out.flow, at("cpu", 7));
    expect(next.abort).toBe(true);
    expect(next.wait).toBe(SUGGEST_DELAY_MS);
    const cpu = due(next.flow, CTX);
    expect(cpu.send).toMatchObject({ fragment: "cpu", range: { start: 7, end: 10 }, request_id: 2 });
    // the dropped request comes back aborted: it changes nothing, the new word's wait is its own
    const aborted = answered(cpu.flow, out.send, { kind: "aborted" }, "esxi-0 cpu", at("cpu", 7));
    expect(aborted.flow).toBe(cpu.flow);
    expect(aborted.wait).toBeNull();
    // and should its answer still get through, it opens nothing
    expect(answered(cpu.flow, out.send, found(out.send), "esxi-0 cpu", at("cpu", 7)).flow.offer).toBeNull();
  });

  it("is dropped when the editor loses the focus, or the offer shuts for a pick or an undo", () => {
    const out = typeAndWait(startFlow(DRAFT), "esxi-0");
    const blurred = closeOffer(out.flow);
    expect(blurred.abort).toBe(true);
    expect(blurred.flow.inFlight).toBeNull();
    expect(answered(blurred.flow, out.send, found(out.send), "esxi-0", at("esxi-0")).flow.offer).toBeNull();
    // with nothing out there is nothing to abort
    expect(closeOffer(startFlow(DRAFT)).abort).toBe(false);
  });

  it("opens nothing when the cursor was moved into another word without typing", () => {
    const out = typeAndWait(startFlow(DRAFT), "esxi-0", 5);
    const clicked = answered(out.flow, out.send, found(out.send), "show esxi-0", at("show", 0));
    expect(clicked.flow.offer).toBeNull();
    expect(clicked.flow.inFlight).toBeNull();
  });

  it("stays while the same word grows, and its answer opens for it (counter-example)", () => {
    const out = typeAndWait(startFlow(DRAFT), "esxi");
    const grown = typed(out.flow, at("esxi-0"));
    expect(grown.abort).toBe(false);
    expect(grown.flow.inFlight?.requestId).toBe(1);
    const opened = answered(grown.flow, out.send, found(out.send), "esxi-0", at("esxi-0"));
    expect(opened.flow.offer?.items.map((item) => item.label)).toEqual(["esxi-01"]);
  });

  it("still opens for words the person asked for with a press, wherever the cursor stands (pick again)", () => {
    const asked = askNow(startFlow(DRAFT), at("app-prod", 9), CTX);
    const opened = answered(asked.flow, asked.send, found(asked.send), "show cpu app-prod", at("show", 0));
    expect(opened.flow.offer?.range).toEqual({ start: 9, end: 17 });
  });
});

describe("when the service cannot answer (T19, T20)", () => {
  it("slows down twice as much after each 429, up to 2 s, and back to 250 ms after an answer", () => {
    let step = typeAndWait(startFlow(DRAFT), "esxi");
    let sent = step.send;
    const delays: number[] = [];
    for (let i = 0; i < 5; i++) {
      step = answered(step.flow, sent, refused(429, "rate_limited"), "esxi");
      delays.push(step.wait);
      step = due(step.flow, CTX);
      sent = step.send;
      expect(sent.fragment).toBe("esxi");
    }
    expect(delays).toEqual([500, 1000, 2000, SUGGEST_MAX_DELAY_MS, SUGGEST_MAX_DELAY_MS]);
    step = answered(step.flow, sent, reply(sent, []), "esxi");
    expect(step.flow.delayMs).toBe(SUGGEST_DELAY_MS);
  });

  it("says 'unavailable' quietly under the input on 503, 504 or no connection, and keeps nothing open", () => {
    for (const [status, code] of [[503, "unavailable"], [504, "timeout"], [0, "unavailable"], [502, "bad_response"]] as const) {
      const step = typeAndWait(startFlow(DRAFT), "esxi");
      const after = answered(step.flow, step.send, refused(status, code), "esxi");
      expect(after.flow.offer).toBeNull();
      expect(quietText(after.flow)).toBe("Suggestions unavailable");
      expect(after.flow.offForSession).toBe(false);
    }
  });

  it("switches itself off for the session on 501, and the button says why", () => {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const after = answered(step.flow, step.send, refused(501, "unsupported"), "esxi");
    expect(after.unsupported).toBe(true);
    expect(after.flow.offForSession).toBe(true);
    expect(typed(after.flow, at("esxi-0")).wait).toBeNull();
    expect(forDraft(after.flow, NEXT_DRAFT).flow.offForSession).toBe(true);
    expect(buttonState({ schema_version: "agent.capabilities/1", bindings: true, suggest: true }, after.flow, true))
      .toEqual({ disabled: true, reason: "Xbot service needs updating" });
  });

  it("offers nothing when the server does not say it can (capabilities 404 read as both false)", () => {
    const off = { schema_version: "agent.capabilities/1" as const, bindings: false, suggest: false };
    expect(buttonState(off, startFlow(DRAFT), true)).toEqual({ disabled: true, reason: "Xbot service needs updating" });
    expect(buttonState({ ...off, suggest: true }, startFlow(DRAFT), true).disabled).toBe(true);
    expect(buttonState({ ...off, bindings: true, suggest: true }, startFlow(DRAFT), true))
      .toEqual({ disabled: false, reason: "Find an object by name and add it to your question (Ctrl+Space)" });
    expect(buttonState(null, startFlow(DRAFT), true).disabled).toBe(true);
    expect(buttonState({ ...off, bindings: true, suggest: true }, startFlow(DRAFT), false))
      .toEqual({ disabled: true, reason: "Suggestions need the plain text editor" });
  });

  it("stops asking for this draft when the thread is not the person's, and closes quietly on other refusals", () => {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const foreign = answered(step.flow, step.send, refused(400, "ref_not_in_context"), "esxi");
    expect(foreign.flow.offForDraft).toBe(true);
    expect(typed(foreign.flow, at("esxi-0")).wait).toBeNull();
    expect(forDraft(foreign.flow, NEXT_DRAFT).flow.offForDraft).toBe(false);

    const odd = answered(step.flow, step.send, refused(400, "malformed_request"), "esxi");
    expect(odd.flow.offer).toBeNull();
    expect(odd.flow.offForDraft).toBe(false);
    expect(quietText(odd.flow)).toBeNull();
  });

  it("shows what it has when NG failed inside the offer, and says NG did not answer when it has nothing", () => {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const sent = step.send;
    const failed = { ...QUIET, state: "timeout" as const };
    const some = answered(step.flow, sent, reply(sent, [offered("esxi-01", "id_1")], {
      partial: true, sources: { last_answer: { ...QUIET, state: "ok" }, thread: QUIET, ng: failed },
    }), "esxi");
    expect(some.flow.offer?.items).toHaveLength(1);
    expect(offerNotes(some.flow.offer)).toEqual(["…and more, type more", "XorMon did not answer"]);
    expect(quietText(some.flow)).toBeNull();

    const none = answered(step.flow, sent, reply(sent, [], { sources: { last_answer: { ...QUIET, state: "empty" }, thread: QUIET, ng: failed } }), "esxi");
    expect(none.flow.offer).toBeNull();
    expect(quietText(none.flow)).toBe("XorMon did not answer");
  });
});

describe("the offer on screen", () => {
  function open(items: XbotSuggestion[], more: Partial<XbotSuggestResponse> = {}): SuggestFlow {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const sent = step.send;
    return answered(step.flow, sent, reply(sent, items, more), "esxi").flow;
  }

  it("opens with nothing active; arrows walk the options round, the search of all NG last", () => {
    const flow = open([offered("esxi-01", "id_1"), offered("esxi-02", "id_2")]);
    expect(flow.active).toBe(-1);
    expect(optionCount(flow)).toBe(3);
    expect(moveActive(flow, 1).active).toBe(0);
    expect(moveActive(flow, -1).active).toBe(2);
    expect(moveActive(moveActive(moveActive(moveActive(flow, 1), 1), 1), 1).active).toBe(0);
  });

  it("maps keys to what they do: Enter picks only with an active option, IME composing is left alone", () => {
    const flow = open([offered("esxi-01", "id_1")]);
    const active = moveActive(flow, 1);
    const key = (k: string, more: Record<string, unknown> = {}) => ({ key: k, ...more });
    expect(keyIntent(key("ArrowDown"), flow)).toBe("next");
    expect(keyIntent(key("ArrowUp"), flow)).toBe("previous");
    expect(keyIntent(key("Enter"), flow)).toBe("none");
    expect(keyIntent(key("Enter"), active)).toBe("accept");
    expect(keyIntent(key("Enter", { shiftKey: true }), active)).toBe("none");
    expect(keyIntent(key("Enter"), moveActive(flow, -1))).toBe("searchAll");
    expect(keyIntent(key("Escape"), flow)).toBe("close");
    expect(keyIntent(key("Tab"), active)).toBe("none");
    expect(keyIntent(key("Enter", { isComposing: true }), active)).toBe("none");
    expect(keyIntent(key("z", { ctrlKey: true }), flow)).toBe("undo");
    expect(keyIntent(key("z", { metaKey: true }), flow)).toBe("undo");
    expect(keyIntent(key("Z", { metaKey: true, shiftKey: true }), flow)).toBe("redo");
    expect(keyIntent(key("y", { ctrlKey: true }), flow)).toBe("redo");
    // a layout that does not type "z" there still has the key where Z is
    expect(keyIntent(key("я", { ctrlKey: true, code: "KeyZ" }), flow)).toBe("undo");
    // with nothing open the arrows and Escape belong to the editor
    const closed = startFlow(DRAFT);
    expect(keyIntent(key("ArrowDown"), closed)).toBe("none");
    expect(keyIntent(key("Escape"), closed)).toBe("none");
    expect(keyIntent(key("z", { ctrlKey: true }), closed)).toBe("undo");
  });

  it("stays shut after Escape for the same words, until they change or the button is pressed", () => {
    const flow = open([offered("esxi-01", "id_1")]);
    const shut = dismiss(flow);
    expect(shut.offer).toBeNull();
    expect(typed(shut, at("esxi")).wait).toBeNull();
    expect(typed(shut, at("esxi-")).wait).toBe(SUGGEST_DELAY_MS);
    expect(askNow(shut, at("esxi"), CTX).send).toMatchObject({ fragment: "esxi" });
  });

  it("does not open for an answer to words the person shut meanwhile", () => {
    const step = typeAndWait(startFlow(DRAFT), "esxi");
    const sent = step.send;
    const shut = { ...step.flow, dismissed: { fragment: "esxi", start: 0 } };
    expect(answered(shut, sent, reply(sent, [offered("esxi-01", "id_1")]), "esxi").flow.offer).toBeNull();
  });

  it("searches all of NG on request and keeps that scope for the same word only", () => {
    const flow = open([offered("esxi-01", "id_1")]);
    const wide = askNow(flow, at("esxi"), CTX, "all");
    expect(wide.send?.filter.scope).toBe("all");
    expect(wide.send?.fragment).toBe("esxi");
    const sameWord = due(typed(wide.flow, at("esxi-0")).flow, CTX);
    expect(sameWord.send).toBeNull(); // the wide request is still out
    const after = answered(wide.flow, wide.send, reply(wide.send, []), "esxi");
    expect(optionCount(after.flow)).toBe(0);
    expect(due(typed(after.flow, at("esxi-0")).flow, CTX).send?.filter.scope).toBe("all");
    expect(due(typed(after.flow, at("vm", 10)).flow, CTX).send?.filter.scope).toBe("last_answer");
  });

  it("opens even empty for the button, so the person sees that nothing matched", () => {
    const step = askNow(startFlow(DRAFT), at("zz"), CTX);
    const after = answered(step.flow, step.send, reply(step.send, []), "zz");
    expect(after.flow.offer?.items).toEqual([]);
    expect(offerNotes(after.flow.offer)).toContain("No object of that name was found.");
    expect(optionCount(after.flow)).toBe(1);

    // nothing found and NG not answering are not the same thing, and the offer does not say both
    const silent = answered(step.flow, step.send, reply(step.send, [], {
      sources: { last_answer: { ...QUIET, state: "empty" }, thread: QUIET, ng: { ...QUIET, state: "error" } },
    }), "zz");
    expect(offerNotes(silent.flow.offer)).toEqual(["XorMon did not answer"]);
  });

  it("says the words are too short when the service searched nowhere for them, not that nothing was found", () => {
    const step = askNow(startFlow(DRAFT), at("e"), CTX);
    const short = { ...QUIET, reason: "too_short" };
    const after = answered(step.flow, step.send, reply(step.send, [], {
      sources: { last_answer: short, thread: short, ng: short },
    }), "e");
    expect(after.flow.offer?.items).toEqual([]);
    expect(offerNotes(after.flow.offer)).toEqual(["The words are too short to search: type at least 2 characters."]);
    // searching all of NG would be refused the same way, so it is not offered
    expect(offersSearchAll(after.flow)).toBe(false);
    expect(optionCount(after.flow)).toBe(0);

    // counter-example: one source searched and found nothing - then nothing was found
    const searched = answered(step.flow, step.send, reply(step.send, [], {
      sources: { last_answer: { ...QUIET, state: "empty" }, thread: short, ng: short },
    }), "e");
    expect(offerNotes(searched.flow.offer)).toEqual(["No object of that name was found."]);
    expect(offersSearchAll(searched.flow)).toBe(true);
  });

  it("groups by where each object was found, in the service's order, never re-sorted", () => {
    const flow = open([
      offered("esxi-01", "id_ng_eq", "ng"),
      offered("esxi-011", "id_1", "last_answer"),
      offered("esxi-012", "id_2", "last_answer"),
      offered("esxi-013", "id_3", "ng"),
    ]);
    expect(offerGroups(flow.offer).map((group) => [group.title, group.options.map((option) => option.index)])).toEqual([
      ["Found in XorMon", [0]],
      ["From the last answer", [1, 2]],
      ["Found in XorMon", [3]],
    ]);
  });

  it("says when NG matched anywhere in the name instead of at its start", () => {
    const ng = (confirmed: boolean, asked: "prefix" | "contains") => ({
      ...QUIET, state: "ok" as const, read: 1, total: 1, name_filter: { asked, applied: "contains" as const, confirmed },
    });
    const loose = open([offered("esxi-01", "id_1", "ng")], { sources: { last_answer: QUIET, thread: QUIET, ng: ng(false, "prefix") } });
    expect(offerNotes(loose.offer)).toContain("XorMon matched anywhere in the name");
    const exact = open([offered("esxi-01", "id_1", "ng")], { sources: { last_answer: QUIET, thread: QUIET, ng: { ...ng(true, "prefix"), name_filter: { asked: "prefix", applied: "prefix", confirmed: true } } } });
    expect(offerNotes(exact.offer)).not.toContain("XorMon matched anywhere in the name");
    const asked = open([offered("esxi-01", "id_1", "ng")], { sources: { last_answer: QUIET, thread: QUIET, ng: ng(false, "contains") } });
    expect(offerNotes(asked.offer)).not.toContain("XorMon matched anywhere in the name");
  });
});

describe("the Objects search's shortcut", () => {
  const space = (more: Record<string, unknown> = {}) => ({ key: " ", code: "Space", ...more });

  it("is Ctrl+Space, or ⌥Space for a Mac, with or without an offer open", () => {
    const flow = startFlow(DRAFT);
    expect(keyIntent(space({ ctrlKey: true }), flow)).toBe("search");
    expect(keyIntent(space({ altKey: true }), flow)).toBe("search");
  });

  it("is not a plain space, nor one with more keys held, nor one while an IME composes (counter-examples)", () => {
    const flow = startFlow(DRAFT);
    expect(keyIntent(space(), flow)).toBe("none");
    expect(keyIntent(space({ ctrlKey: true, shiftKey: true }), flow)).toBe("none");
    expect(keyIntent(space({ metaKey: true }), flow)).toBe("none");
    expect(keyIntent(space({ ctrlKey: true, isComposing: true }), flow)).toBe("none");
    // "@" is a letter again: it asks nothing
    expect(keyIntent({ key: "@" }, flow)).toBe("none");
  });
});

describe("the Objects search", () => {
  const SEARCH = { threadId: THREAD, selected: null, start: 4 };

  it("asks for the typed name anywhere in a name and everywhere at once, the pick going where the cursor was", () => {
    const step = askSearch(startSearch("d"), "  SCT ", SEARCH);
    expect(step.send).toMatchObject({
      draft_id: "d", request_id: 1, thread_id: THREAD, fragment: "SCT", range: { start: 4, end: 7 },
      mode: "auto", name_op: "contains", filter: { scope: "all" },
    });
    expect(step.state.status).toBe("reading");
  });

  it("asks with a range the service takes when the cursor stands near the message's end", () => {
    // the service refuses a range ending past 2000; the pick still goes where the cursor was (the window's own start)
    const near = askSearch(startSearch("d"), "esxi-07", { ...SEARCH, start: 1998 });
    expect(near.send?.range).toEqual({ start: 1993, end: 2000 });
    expect(near.state.status).toBe("reading");
    expect(askSearch(startSearch("d"), "esxi-07", { ...SEARCH, start: 100 }).send?.range).toEqual({ start: 100, end: 107 });
  });

  it("asks nothing for a name too short, or without a conversation to ask in", () => {
    expect(askSearch(startSearch("d"), "S", SEARCH)).toMatchObject({ send: null, state: { status: "short" } });
    expect(askSearch(startSearch("d"), "", SEARCH)).toMatchObject({ send: null, state: { status: "idle" } });
    expect(askSearch(startSearch("d"), "SCT", { ...SEARCH, threadId: null })).toMatchObject({ send: null, state: { status: "unavailable" } });
  });

  it("shows the newest answer only, and the arrows walk its objects and back to none", () => {
    const first = askSearch(startSearch("d"), "SC", SEARCH);
    const second = askSearch(first.state, "SCT", SEARCH);
    const late = searchAnswered(second.state, first.send, reply(first.send, [offered("old", "i-0")]));
    expect(late.offer).toBeNull();
    const shown = searchAnswered(second.state, second.send, reply(second.send, [offered("SCT-SRV-ADA", "i-0"), offered("SCT-SRV-CA", "i-1")]));
    expect(shown.offer?.items.map((item) => item.label)).toEqual(["SCT-SRV-ADA", "SCT-SRV-CA"]);
    expect([1, 1].reduce((was, delta) => moveSearchActive(was, delta), shown).active).toBe(1);
    expect([1, 1, 1].reduce((was, delta) => moveSearchActive(was, delta), shown).active).toBe(-1);
  });
});
