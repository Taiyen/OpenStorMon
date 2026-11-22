import { XbotAcceptedEvent, XbotStatusEvent } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import { answerText, XbotChatItem, withTurn } from "../agent/chatThread";
import { applyEvent, beginTurn, outcomeOfMessage, settledMessage, stepText, STOPPED_SENTENCE, stopReasonOf, UNFINISHED_SENTENCE } from "../agent/turnState";
import { ASK_SMALLER_TEXT, endingNotice } from "../agent/XbotAnswer";

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";

const ACCEPTED: XbotAcceptedEvent = {
  event: "accepted",
  seq: 1,
  thread_id: THREAD,
  turn_seq: 3,
  turn_token: null,
  at: 1790237704000,
  message_id: "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f",
  cancelled_turn_seq: null,
};

const STATUS: XbotStatusEvent = {
  event: "status",
  seq: 2,
  thread_id: THREAD,
  turn_seq: 3,
  turn_token: null,
  at: 1790237705000,
  phase: "calling_tool",
  tool: null,
  note: "Finding db01…",
  ms: 900,
};

const ITEMS: XbotChatItem[] = [
  { key: "user-1", role: "user", content: "How is db01?" },
  { key: "ai-2", role: "assistant", content: "", pending: true },
];

describe("the waiting line", () => {
  it("takes the turn as its events build it", () => {
    const turn = applyEvent(beginTurn(ACCEPTED, 1000), STATUS);
    const next = withTurn(ITEMS, "ai-2", turn);
    expect(next[1].turn).toBe(turn);
    expect(next[1].pending).toBe(true);
    expect(next[0]).toBe(ITEMS[0]);
    expect(ITEMS[1].turn).toBeUndefined();
  });

  it("is left alone once it has settled, or when the list shows something else", () => {
    const turn = beginTurn(ACCEPTED, 1000);
    const settled: XbotChatItem[] = [ITEMS[0], { key: "ai-2", role: "assistant", content: "db01 is fine." }];
    expect(withTurn(settled, "ai-2", turn)).toBe(settled);
    expect(withTurn(ITEMS, "ai-9", turn)).toBe(ITEMS);
  });
});

describe("the words of a turn", () => {
  it("say a step the way the progress bar says it", () => {
    expect(stepText(STATUS)).toBe("Finding db01…");
    expect(stepText(null)).toBe("Working on it…");
  });

  it("say an unfinished turn with the one sentence the stored answer keeps too", () => {
    // the card says what happened and offers Try again; the stored answer's sentence says the same, with "ask again"
    const said = endingNotice("unfinished", null, null, false)?.text ?? "";
    expect(said).toBe("The answer stopped before it was finished.");
    expect(UNFINISHED_SENTENCE.startsWith(said)).toBe(true);
    expect(endingNotice("done", null, null, false)).toBeNull();
  });
});

describe("a stopped answer, once it has settled", () => {
  it("still says why it was stopped, and what to try", () => {
    const turn = {
      message: { schema_version: "agent.message/1", id: "m", thread_id: "t", turn_seq: 2, state: "pending", blocks: [], claims: [], error: null },
      progress: { outcome: "cancelled", phase: null, cancelled: { event: "cancelled", reason: "timeout" }, lastSeq: 4 },
    } as never;
    const settled = settledMessage(turn);
    expect(settled?.state).toBe("cancelled");
    expect(stopReasonOf(settled, null)).toBe("timeout");
    // the history and a copied answer read its sentence, not the service's code word
    expect(answerText(settled)).toBe("The answer took too long.");
    expect(outcomeOfMessage(settled)).toBe("cancelled");
    const notice = endingNotice("cancelled", settled?.error, null, false, settled);
    expect(notice).toMatchObject({ text: "The answer took too long.", hint: ASK_SMALLER_TEXT, retry: true });
    // one replaced by a newer question offers no Try again
    const replaced = settledMessage({ ...(turn as object), progress: { ...(turn as { progress: object }).progress, cancelled: { reason: "replaced" } } } as never);
    expect(endingNotice("cancelled", replaced?.error, null, false, replaced)?.retry).toBe(false);
    // a reason this page does not know yet reads as the card's own plain sentence
    const unknown = settledMessage({ ...(turn as object), progress: { ...(turn as { progress: object }).progress, cancelled: { reason: "later" } } } as never);
    expect(answerText(unknown)).toBe(STOPPED_SENTENCE);
    expect(endingNotice("cancelled", unknown?.error, null, false, unknown)?.text).toBe(STOPPED_SENTENCE);
  });
});
