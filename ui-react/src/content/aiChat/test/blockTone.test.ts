import {
  XbotBlockTone, XbotClaim, XbotClaimKind, XbotMessage, XbotMessageBlock, XbotTableBlock, XbotTextBlock,
} from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { assistantEntry, storedChatItems, storedXbotMessage, xbotOf } from "../agent/chatThread";
import { claimsOf, composedTone, toneOfBlock } from "../agent/tone";
import { XbotTurnProgress } from "../agent/turnState";
import { EMPTY_ANSWER_TEXT, endingNotice, XbotAnswer } from "../agent/XbotAnswer";

// Plotly will not load without a browser; no chart is drawn here.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null }));

const MESSAGE = allBlocks as unknown as XbotMessage;
const TABLE = MESSAGE.blocks.find((block) => block.type === "table") as XbotTableBlock;

const REFUSED = "I could not answer this question: NG returned no CPU usage for app02 in this window.";
const NOTHING = "No object with a matching address was returned.";

function claim(id: string, kind: XbotClaimKind, text: string): XbotClaim {
  return {
    id,
    kind,
    text,
    subject: { object_refs: [], selection_ref: null, subject_count_found: null },
    source: { result_refs: [], tool: null, rows_used: null, reloaded: false, derived: null },
    measure_ref: null,
    window: null,
    values_mode: null,
    verification: { rule: "R-TEST", checks: [], failed: [], passed: true },
    turn_seq: 2,
  };
}

function text(id: string, claimIds: string[], markdown: string, tone?: XbotBlockTone | null): XbotTextBlock {
  const block: XbotTextBlock = {
    id,
    type: "text",
    state: "ready",
    title: null,
    fallback_text: markdown,
    claim_ids: claimIds,
    badges: [],
    error: null,
    config: { markdown, citations: [] },
  };
  return tone === undefined ? block : { ...block, tone };
}

function messageOf(blocks: XbotMessageBlock[], claims: XbotClaim[], over: Partial<XbotMessage> = {}): XbotMessage {
  return { ...MESSAGE, blocks, claims, standing: null, ...over };
}

function tagOf(html: string, id: string): string {
  const at = html.indexOf(`data-block-id="${id}"`);
  return at < 0 ? "" : html.slice(html.lastIndexOf("<section", at), html.indexOf(">", at) + 1);
}

describe("the tone the composer wrote", () => {
  it("is read as the page's look", () => {
    expect(composedTone(text("b_1", [], REFUSED, "cannot_answer"))).toBe("cannot-answer");
    expect(composedTone(text("b_1", [], NOTHING, "nothing_found"))).toBe("nothing-found");
    expect(composedTone(text("b_1", [], "Which one?", "question"))).toBe("question");
    expect(composedTone(text("b_1", [], "app01 is fine.", null))).toBe("normal");
  });

  it("is missing only for a block that carries none, which leaves the look to the claims", () => {
    expect(composedTone(text("b_1", [], REFUSED))).toBeUndefined();
  });

  it("is an ordinary block for a word this page does not know, never a guess", () => {
    const newer = { ...text("b_1", [], REFUSED), tone: "alarming" } as unknown as XbotMessageBlock;
    expect(composedTone(newer)).toBe("normal");
  });

  it("decides over what the claims would say", () => {
    const claims = claimsOf(messageOf([], [claim("c_1", "unavailable", REFUSED)]));
    expect(toneOfBlock(text("b_1", ["c_1"], REFUSED, null), claims).tone).toBe("normal");
    expect(toneOfBlock(text("b_1", ["c_1"], REFUSED, "nothing_found"), claims).tone).toBe("nothing-found");
  });

  it("gives a card without any claim, as an answer opened again from the history has none", () => {
    const claims = claimsOf(messageOf([], []));
    expect(toneOfBlock(text("b_1", ["c_1"], REFUSED, "cannot_answer"), claims)).toEqual({ tone: "cannot-answer", segments: null });
  });

  it("still leaves a block without a tone to its claims (an older service)", () => {
    const claims = claimsOf(messageOf([], [claim("c_1", "unavailable", REFUSED)]));
    expect(toneOfBlock(text("b_1", ["c_1"], REFUSED), claims).tone).toBe("cannot-answer");
    expect(toneOfBlock(text("b_1", ["c_1"], REFUSED), claimsOf(messageOf([], []))).tone).toBe("normal");
  });

  it("never sets apart a block that draws data, a block still pending, or a message of an unknown contract", () => {
    const claims = claimsOf(messageOf([], []));
    expect(toneOfBlock({ ...TABLE, tone: "nothing_found" }, claims).tone).toBe("normal");
    expect(toneOfBlock({ ...text("b_1", [], REFUSED, "cannot_answer"), state: "pending" }, claims).tone).toBe("normal");
    const newer = claimsOf({ ...messageOf([], []), schema_version: "agent.message/2" } as unknown as XbotMessage);
    expect(toneOfBlock(text("b_1", [], REFUSED, "cannot_answer"), newer).tone).toBe("normal");
  });
});

describe("an answer kept in the history", () => {
  it("keeps the tone of every block while its claims are left out", () => {
    const message = messageOf([text("b_1", ["c_1"], REFUSED, "cannot_answer")], [claim("c_1", "unavailable", REFUSED)]);
    const stored = storedXbotMessage(message);
    expect(stored.claims).toEqual([]);
    expect(stored.blocks[0].tone).toBe("cannot_answer");
  });

  it("shows the same card when the conversation is opened again", () => {
    const message = messageOf([text("b_1", ["c_1"], REFUSED, "cannot_answer")], [claim("c_1", "unavailable", REFUSED)]);
    const entry = assistantEntry(message);
    const [item] = storedChatItems({ localId: "l1", threadId: MESSAGE.thread_id, topic: "t", updated: "", messages: [entry] });
    const again = xbotOf(entry);
    expect(item.message).toEqual(again);
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: again }));
    expect(tagOf(html, "b_1")).toContain("xm-xbot-callout-cannot-answer");
  });

  it("loses the card of a block without a tone, which is why the tone travels on the block", () => {
    const message = messageOf([text("b_1", ["c_1"], REFUSED)], [claim("c_1", "unavailable", REFUSED)]);
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: storedXbotMessage(message) }));
    expect(tagOf(html, "b_1")).not.toContain("xm-xbot-callout");
  });
});

describe("a notice about the whole answer", () => {
  const running: XbotTurnProgress = { outcome: "running", phase: null, cancelled: null, lastSeq: 1 };

  it("sits in a card chosen by how the turn ended", () => {
    // A failure is the one red card; a turn that was stopped or did not finish could not answer.
    expect(endingNotice("error", null, null, false)?.tone).toBe("error");
    expect(endingNotice("unfinished", null, null, false)).toMatchObject({ tone: "cannot-answer", stopped: true });
    expect(endingNotice("cancelled", null, null, false)).toMatchObject({ tone: "cannot-answer", stopped: true });
    expect(endingNotice("done", null, null, true)?.tone).toBe("nothing-found");
    // an answer that is one, or one still on its way, has no card of its ending
    expect(endingNotice("done", null, null, false)).toBeNull();
    expect(endingNotice("running", null, null, true)).toBeNull();
  });

  it("puts an answer that failed into the red failure card", () => {
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: messageOf([], [], { state: "error", error: null }) }));
    expect(html).toContain('class="xm-xbot-callout xm-xbot-callout-error"');
    expect(html).toContain("The answer could not be finished.");
  });

  it("puts the service's own sentence of a failed answer into the same card", () => {
    const error = { code: "timeout", message: "The model did not answer in time." };
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: messageOf([], [], { state: "error", error }) }));
    expect(html).toContain("xm-xbot-callout-error");
    expect(html).toContain("The model did not answer in time.");
  });

  it("puts an answer that came back empty into the nothing-found card", () => {
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: messageOf([], [], { state: "ready" }) }));
    expect(html).toContain('class="xm-xbot-callout xm-xbot-callout-nothing-found"');
    expect(html).toContain(EMPTY_ANSWER_TEXT);
  });

  it("is not there for an answer with blocks, nor while the turn still runs", () => {
    const withBlocks = renderToStaticMarkup(createElement(XbotAnswer, { message: messageOf([text("b_1", [], "app01 is fine.", null)], []) }));
    expect(withBlocks).not.toContain("xm-xbot-outcome");
    const waiting = renderToStaticMarkup(createElement(XbotAnswer, { message: messageOf([], [], { state: "pending" }), progress: running }));
    expect(waiting).not.toContain("xm-xbot-outcome");
    expect(waiting).not.toContain(EMPTY_ANSWER_TEXT);
  });
});
