import { XBOT_FEEDBACK_NOTE_LIMIT, xbotFeedbackBodyOf, XbotMessage } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, isValidElement, ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { afterEach, describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { QUESTION_CLOSED_TEXT, QUESTION_IN_CHAT_TEXT } from "../agent/blocks/QuestionBlock";
import {
  EXPAND_LABEL, EXPANDED_WIDTH, FeedbackRow, feedbackResultOf, rateableTurn, sendXbotFeedback, STAGE_AFTER, XBOT_FEEDBACK_URL,
  XbotAnswerExpand, XbotAnswerTools, XbotFramedAnswer,
} from "../agent/XbotAnswerTools";

/** The window the larger view last drew, as the stand-in below was handed it. */
const shown: { modal?: { children?: unknown; modalRender?: (panel: unknown) => unknown } } = vi.hoisted(() => ({}));

// The notification bar belongs to the app shell, which no unit test loads.
vi.mock("src/service/log.service", () => ({
  Log: { success: () => undefined, warn: () => undefined, error: () => undefined },
}));

// Plotly needs a real browser; a chart stands in for itself.
vi.mock("../agent/charts/plot", async () => {
  const { createElement: h } = await import("react");
  return {
    SeriesPlot: ({ series }: { series: { label: string }[] }) =>
      h("div", { className: "stand-in-series" }, series.map((one) => one.label).join(" | ")),
    chartImage: () => Promise.resolve(null),
  };
});

// Modal portals into document.body, which a browserless render doesn't have; stand in with a plain div.
vi.mock("antd", async (importOriginal) => {
  const real = await importOriginal<typeof import("antd")>();
  const { createElement: h } = await import("react");
  const StandInModal = (props: { open?: boolean; title?: string; width?: string; children?: unknown }) => {
    shown.modal = props;
    return props.open ? h("div", { className: "stand-in-modal", "data-title": props.title, "data-width": props.width }, props.children as never) : null;
  };
  return { ...real, Modal: StandInModal };
});

const MESSAGE = allBlocks as unknown as XbotMessage;
// the folder of the code this test reads (the tests sit in their own folder)
const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../agent");

async function drawSettled(node: ReactElement): Promise<string> {
  const { prelude } = await prerender(node, { progressiveChunkSize: Number.MAX_SAFE_INTEGER });
  return new Response(prelude).text();
}

function timesIn(text: string, part: string): number {
  return text.split(part).length - 1;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the larger view of an answer", () => {
  it("is offered in a finished answer's corner by a button that says what it does", () => {
    const html = renderToStaticMarkup(createElement(XbotFramedAnswer, { message: MESSAGE }));
    expect(html).toContain('class="xm-xbot-corner-tools"');
    expect(html).toContain(`aria-label="${EXPAND_LABEL}"`);
    // one answer drawn once: the larger view is a button until it is pressed
    expect(timesIn(html, "data-message-id")).toBe(1);
    expect(html).not.toContain("stand-in-modal");
  });

  it("shows the whole answer, tables and charts included, in a large window", async () => {
    const html = await drawSettled(createElement(XbotAnswerExpand, { message: MESSAGE, initiallyOpen: true }));
    expect(html).toContain('class="stand-in-modal"');
    // as wide as the answer needs (the sheet sets its least and a chart's width)
    expect(html).toContain(`data-width="${EXPANDED_WIDTH}"`);
    const inside = html.slice(html.indexOf("stand-in-modal"));
    for (const block of MESSAGE.blocks) {
      expect(inside).toContain(`data-block-id="${block.id}"`);
    }
    expect(inside).toContain("Average CPU (%)");
    expect(inside).toContain("stand-in-series");
    expect(inside).toContain('xm-xbot-value-number">25 %<');
  });

  it("lets a question be read there but not answered, so it is never answered twice", async () => {
    const html = await drawSettled(createElement(XbotAnswerExpand, { message: MESSAGE, initiallyOpen: true }));
    const buttons = html.split("<button").slice(1).map((part) => part.slice(0, part.indexOf(">")));
    const classesOf = (tag: string): string[] => {
      const from = tag.indexOf('class="') + 'class="'.length;
      return tag.slice(from, tag.indexOf('"', from)).split(" ");
    };
    const options = buttons.filter((tag) => classesOf(tag).includes("xm-xbot-question-row"));
    expect(options.length).toBe(2);
    for (const option of options) {
      expect(option).toContain("disabled");
    }
    // it says where to answer it, not that the conversation went on (it may be the newest question)
    expect(html).toContain(QUESTION_IN_CHAT_TEXT);
    expect(html).not.toContain(QUESTION_CLOSED_TEXT);
  });

  it("opens a link of the answer in it on the page behind the chat", async () => {
    const opened: string[] = [];
    await drawSettled(createElement(XbotAnswerExpand, { message: MESSAGE, initiallyOpen: true, onOpenLink: (where) => opened.push(where) }));
    const answer = shown.modal?.children as ReactElement<{ onOpenLink: (path: string) => void }>;
    answer.props.onOpenLink("/virtualization/vmware/vm?item_id=vm-1001");
    expect(opened).toEqual(["/virtualization/vmware/vm?item_id=vm-1001"]);
  });

  it("keeps Esc inside, so the key does not close the chat around it", async () => {
    await drawSettled(createElement(XbotAnswerExpand, { message: MESSAGE, initiallyOpen: true }));
    const frame = shown.modal?.modalRender?.(null) as ReactElement<{ onKeyDown: (event: unknown) => void }>;
    const kept: string[] = [];
    const press = (key: string) => frame.props.onKeyDown({ key, nativeEvent: { stopPropagation: () => kept.push(key) } });
    press("Escape");
    // Counter-example: any other key goes on as it came.
    press("Enter");
    expect(kept).toEqual(["Escape"]);
  });

  it("is the same answer drawn by the same code, not a second way of drawing it", () => {
    const tools = readFileSync(path.join(CODE, "XbotAnswerTools.tsx"), "utf8");
    // the same component; "wide" only gives a table room for every column
    expect(tools).toContain("<XbotAnswer message={message} loadPage={loadPage} onOpenLink={openLink} wide />");
    expect(tools).not.toContain("onAnswer");
  });
});

describe("right or wrong under an answer", () => {
  it("shows the thumbs where ratings are offered, and nothing of them in production (counter-example)", () => {
    const offered = renderToStaticMarkup(createElement(XbotAnswerTools, { message: MESSAGE, ratings: true }));
    expect(offered).toContain("This answer is right");
    expect(offered).toContain("This answer is wrong");
    const production = renderToStaticMarkup(createElement(XbotAnswerTools, { message: MESSAGE, ratings: false }));
    expect(production).not.toContain("This answer is right");
    expect(production).not.toContain("xm-chat-feedback");
    // in production nothing is drawn under the answer: the larger view is in its corner
    expect(production).toBe("");
  });

  it("is decided in one place, from the backend's production flag", () => {
    const chat = readFileSync(path.join(CODE, "..", "AIChatConversation.tsx"), "utf8");
    expect(chat).toContain("const ratings = !GLOB.isProdEnv();");
    expect(timesIn(chat, "isProdEnv")).toBe(1);
  });

  it("rates a finished turn by its thread and its place in the thread", () => {
    expect(rateableTurn(MESSAGE)).toEqual({ threadId: MESSAGE.thread_id, turnSeq: 2, messageId: MESSAGE.id });
    // A question back, a failure or a stopped answer can be rated too: that is what ratings are for.
    const question = { ...MESSAGE, blocks: MESSAGE.blocks.filter((block) => block.type === "question") };
    expect(rateableTurn(question)).not.toBeNull();
    expect(rateableTurn({ ...MESSAGE, state: "error" })).not.toBeNull();
    expect(rateableTurn({ ...MESSAGE, state: "cancelled" })).not.toBeNull();
  });

  it("does not rate a turn still running, or one the service could not find (counter-examples)", () => {
    expect(rateableTurn({ ...MESSAGE, state: "pending" })).toBeNull();
    expect(rateableTurn({ ...MESSAGE, thread_id: "" })).toBeNull();
    expect(rateableTurn({ ...MESSAGE, thread_id: "t".repeat(201) })).toBeNull();
    expect(rateableTurn({ ...MESSAGE, turn_seq: 0 })).toBeNull();
    expect(rateableTurn({ ...MESSAGE, turn_seq: 1.5 })).toBeNull();
    expect(rateableTurn(null)).toBeNull();
    expect(renderToStaticMarkup(createElement(XbotAnswerTools, { message: { ...MESSAGE, turn_seq: 0 }, ratings: true })))
      .not.toContain("This answer is right");
  });

  it("sends the turn, the verdict and the reader's own words, at most 500 characters of them", () => {
    const turn = rateableTurn(MESSAGE);
    // The turn goes as `turn`, the field name of the shared body Nest checks (common/pyxbot-agent.dto.ts).
    expect(xbotFeedbackBodyOf(turn, "correct")).toEqual({
      thread_id: MESSAGE.thread_id, turn: 2, message_id: MESSAGE.id, verdict: "correct",
    });
    expect(xbotFeedbackBodyOf(turn, "wrong", "  it should have listed the containers  ")).toEqual({
      thread_id: MESSAGE.thread_id, turn: 2, message_id: MESSAGE.id, verdict: "wrong",
      note: "it should have listed the containers",
    });
    // Counter-example: the answer's own field name never reaches the server, and a missing id is left out.
    expect(xbotFeedbackBodyOf(turn, "correct")).not.toHaveProperty("turn_seq");
    expect(xbotFeedbackBodyOf({ ...turn, messageId: "" }, "correct")).not.toHaveProperty("message_id");
    expect(xbotFeedbackBodyOf(turn, "wrong", "x".repeat(600)).note).toHaveLength(XBOT_FEEDBACK_NOTE_LIMIT);
    // No words, no note at all.
    expect(xbotFeedbackBodyOf(turn, "wrong", "   ")).not.toHaveProperty("note");
  });

  it("goes to the agent door of the chat and nowhere else", async () => {
    let url = "";
    let init: RequestInit = {};
    const send = vi.fn((at: string, how: RequestInit) => {
      url = at;
      init = how;
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) } as Response);
    });
    const body = xbotFeedbackBodyOf(rateableTurn(MESSAGE), "wrong", "should be a list");
    expect(await sendXbotFeedback(body, send as unknown as typeof fetch)).toBe("taken");
    expect(url).toBe("/api/pyxbot/v1/feedback");
    expect(XBOT_FEEDBACK_URL).toBe(url);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it("thanks a filed rating, ends the offer when the turn is gone or ratings are refused, and lets a failed one be tried again", () => {
    expect(feedbackResultOf(200, { ok: true })).toBe("taken");
    expect(feedbackResultOf(200, { data: { ok: true } })).toBe("taken");
    expect(feedbackResultOf(404, { error: { code: "unknown_ref", message: "That turn is not held any more." } })).toBe("gone");
    expect(feedbackResultOf(403, { error: { code: "unsupported", message: "Ratings are not taken here." } })).toBe("gone");
    // Counter-examples: a server that did not file it is a failure, never a silent success.
    expect(feedbackResultOf(200, { ok: false })).toBe("failed");
    expect(feedbackResultOf(200, undefined)).toBe("failed");
    expect(feedbackResultOf(500, { ok: true })).toBe("failed");
  });

  it("is quiet when it does not arrive", async () => {
    const lost = vi.fn(() => Promise.reject(new Error("offline")));
    expect(await sendXbotFeedback(xbotFeedbackBodyOf(rateableTurn(MESSAGE), "correct"), lost as unknown as typeof fetch)).toBe("failed");
  });
});

// No browser here, so a click is pressed by calling the row as the function it is.
function clicksOf(node: ReactNode, found: (() => void)[] = []): (() => void)[] {
  if (Array.isArray(node)) {
    node.forEach((child) => clicksOf(child, found));
    return found;
  }
  if (!isValidElement(node)) {
    return found;
  }
  const props = (node as ReactElement).props as { onClick?: () => void; children?: ReactNode };
  if (typeof props.onClick === "function") {
    found.push(props.onClick);
  }
  clicksOf(props.children, found);
  return found;
}

const ROW = {
  stage: "idle" as const,
  note: "",
  onNote: () => undefined,
  onUp: () => undefined,
  onDown: () => undefined,
  onSend: () => undefined,
};

describe("right or wrong as it is drawn", () => {
  it("asks what it should have been only after a thumb down", () => {
    const idle = renderToStaticMarkup(createElement(FeedbackRow, ROW));
    expect(idle).not.toContain("What should it have been?");
    const asked = renderToStaticMarkup(createElement(FeedbackRow, { ...ROW, stage: "note" }));
    expect(asked).toContain("What should it have been?");
    expect(asked).toContain("Send");
    expect(asked).toContain('maxLength="500"');
  });

  it("opens that one line from the thumb down and sends from the button", () => {
    const opened: string[] = [];
    const down = clicksOf(FeedbackRow({ ...ROW, onDown: () => opened.push("down") }) as ReactNode);
    expect(down).toHaveLength(2);
    down[1]();
    expect(opened).toEqual(["down"]);

    const sent: string[] = [];
    const note = clicksOf(FeedbackRow({
      ...ROW,
      stage: "note",
      note: "it should have said the tape library is fine",
      onSend: () => sent.push("send"),
    }) as ReactNode);
    note[note.length - 1]();
    expect(sent).toEqual(["send"]);
  });

  it("says thanks and goes away once it has been sent", () => {
    const html = renderToStaticMarkup(createElement(FeedbackRow, { ...ROW, stage: "sent" }));
    expect(html).toContain("Thanks");
    expect(html).not.toContain("<button");
  });

  it("leaves nothing at all behind on an answer that can no longer be rated", () => {
    // Not thanks either: nobody was thanked, and the reader is not told about the bot's housekeeping.
    expect(renderToStaticMarkup(createElement(FeedbackRow, { ...ROW, stage: "gone" }))).toBe("");
  });

  it("thanks a filed rating, hides an unrateable answer, and offers a failed one again", () => {
    expect(STAGE_AFTER).toEqual({ taken: "sent", gone: "gone", failed: "idle" });
  });
});
