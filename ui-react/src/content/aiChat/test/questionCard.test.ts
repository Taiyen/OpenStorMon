import { XbotClaim, XbotMessage, XbotMessageBlock, XbotQuestionBlock, XbotTableBlock, XbotTextBlock } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { storedXbotMessage } from "../agent/chatThread";
import { outcomeOfMessage, settledMessage, UNFINISHED_CODE, XbotTurn } from "../agent/turnState";
import { endingNotice, XbotAnswer } from "../agent/XbotAnswer";
import { blockLook } from "../agent/XbotBlockView";

// Plotly will not load without a browser; no chart is drawn here.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null }));

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../agent");

/** The cards' rules in the answer's stylesheet: from `.xm-xbot-callout {` to the end of the `.xm-xbot-answer` block around it. */
function calloutRules(): string {
  const less = readFileSync(path.join(CODE, "xbot.less"), "utf8");
  const start = less.indexOf(".xm-xbot-callout {");
  for (let at = start, depth = 1; start >= 0 && at < less.length; at += 1) {
    depth += less[at] === "{" ? 1 : less[at] === "}" ? -1 : 0;
    if (depth === 0) {
      return less.slice(start, at);
    }
  }
  return "";
}
const MESSAGE = allBlocks as unknown as XbotMessage;
const QUESTION = MESSAGE.blocks.find((block) => block.type === "question") as XbotQuestionBlock;
const TABLE = MESSAGE.blocks.find((block) => block.type === "table") as XbotTableBlock;

/** The rule of one card in the stylesheet: what stands between `&-<tone> {` and its closing brace. */
function cardRule(tone: string): string {
  const less = calloutRules();
  const start = less.indexOf(`&-${tone} {`);
  return start < 0 ? "" : less.slice(start, less.indexOf("}", start) + 1);
}

function draw(message: XbotMessage): string {
  return renderToStaticMarkup(createElement(XbotAnswer, { message }));
}

function messageOf(blocks: XbotMessageBlock[], claims: XbotClaim[], over: Partial<XbotMessage> = {}): XbotMessage {
  return { ...MESSAGE, blocks, claims, standing: null, ...over };
}

function sectionOf(html: string, id: string): string {
  const at = html.indexOf(`data-block-id="${id}"`);
  return at < 0 ? "" : html.slice(html.lastIndexOf("<section", at), html.indexOf(">", at) + 1);
}

const REFUSAL: XbotClaim = {
  id: "c_1",
  kind: "unavailable",
  text: "I could not answer this question: NG returned no CPU usage for app02 in this window.",
  subject: { object_refs: [], selection_ref: null, subject_count_found: null },
  source: { result_refs: [], tool: null, rows_used: null, reloaded: false, derived: null },
  measure_ref: null,
  window: null,
  values_mode: null,
  verification: { rule: "R-TEST", checks: [], failed: [], passed: true },
  turn_seq: 2,
} as unknown as XbotClaim;

const REFUSAL_BLOCK: XbotTextBlock = {
  id: "b_r",
  type: "text",
  state: "ready",
  title: null,
  fallback_text: REFUSAL.text,
  claim_ids: ["c_1"],
  badges: [],
  error: null,
  tone: "cannot_answer",
  config: { markdown: REFUSAL.text, citations: [] },
};

describe("the card of a question", () => {
  it("is a question card with its icon inside it", () => {
    const html = draw(messageOf([QUESTION], []));
    const section = sectionOf(html, QUESTION.id);
    expect(section).toContain("xm-xbot-callout-question");
    const inside = html.slice(html.indexOf(section) + section.length);
    expect(inside.indexOf("xm-xbot-callout-icon")).toBeGreaterThanOrEqual(0);
    expect(inside.indexOf("xm-xbot-callout-icon")).toBeLessThan(inside.indexOf("Two VMs are called app03."));
  });

  it("is blue on its edge and its icon, on the ground of the answer: the informative colour of Ant Design", () => {
    const rule = cardRule("question");
    expect(rule).toContain("--xm-xbot-callout-accent: var(--ant-color-info);");
    expect(rule).toContain("--xm-xbot-callout-icon: var(--ant-color-info);");
    expect(rule).not.toContain("background");
  });

  it("is never orange, red or grey (counter-examples: the colours it had and must not have)", () => {
    const rule = cardRule("question");
    expect(rule).not.toContain("warning");
    expect(rule).not.toContain("error");
    expect(rule).not.toContain("fill-alter");
    expect(rule).not.toContain("fill-");
  });
});

describe("red is kept for a failure", () => {
  it("draws a turn that failed in the red failure card", () => {
    expect(endingNotice("error", null, null, false)?.tone).toBe("error");
    const html = draw(messageOf([], [], { state: "error", error: { code: "timeout", message: "The model did not answer in time." } }));
    expect(html).toContain('class="xm-xbot-callout xm-xbot-callout-error"');
    expect(html).toContain('<div class="xm-xbot-callout-head">The answer failed</div>');
    expect(html).toContain("The model did not answer in time.");
  });

  it("draws a block that failed in the red failure card, whatever its claims said", () => {
    const failed = { ...TABLE, state: "error", error: { code: "ng_error", message: "XorMon did not answer in time." } } as XbotMessageBlock;
    expect(blockLook(failed, { tone: "cannot-answer", segments: null })).toBe("error");
    const html = draw(messageOf([failed], []));
    expect(sectionOf(html, TABLE.id)).toContain("xm-xbot-callout-error");
    expect(html).toContain("XorMon did not answer in time.");
  });

  it("the red edge is Ant Design's error colour, and no other card uses it", () => {
    const rule = cardRule("error");
    expect(rule).toContain("--xm-xbot-callout-accent: var(--ant-color-error);");
    expect(rule).not.toContain("background");
    for (const tone of ["question", "nothing-found", "cannot-answer"]) {
      expect(cardRule(tone)).not.toContain("error");
    }
  });

  it("never draws a refusal, a question or an empty answer red (counter-examples)", () => {
    const refusal = draw(messageOf([REFUSAL_BLOCK], [REFUSAL]));
    expect(refusal).toContain("xm-xbot-callout-cannot-answer");
    expect(refusal).not.toContain("xm-xbot-callout-error");
    expect(draw(messageOf([QUESTION], []))).not.toContain("xm-xbot-callout-error");
    const empty = draw(messageOf([], [], { state: "ready" }));
    expect(empty).toContain("xm-xbot-callout-nothing-found");
    expect(empty).not.toContain("xm-xbot-callout-error");
    expect(blockLook(QUESTION, { tone: "question", segments: null })).toBe("question");
    expect(blockLook(TABLE, undefined)).toBeNull();
  });

  it("never draws a turn that was stopped or did not finish red: it could not answer, it did not fail", () => {
    expect(endingNotice("cancelled", null, null, false)).toMatchObject({ tone: "cannot-answer", stopped: true });
    expect(endingNotice("unfinished", null, null, false)).toMatchObject({ tone: "cannot-answer", stopped: true });
    const stopped = draw(messageOf([], [], { state: "cancelled" }));
    expect(stopped).toContain("xm-xbot-callout-cannot-answer");
    expect(stopped).not.toContain("xm-xbot-callout-error");
  });

  it("keeps an unfinished answer blue when the conversation is opened again, and a real failure red", () => {
    const turn: XbotTurn = {
      message: messageOf([], [], { state: "pending", error: null }),
      progress: { outcome: "unfinished", phase: null, cancelled: null, lastSeq: 3 },
    };
    const settled = settledMessage(turn);
    expect(settled.error?.code).toBe(UNFINISHED_CODE);
    expect(outcomeOfMessage(settled)).toBe("unfinished");
    const reopened = draw(storedXbotMessage(settled));
    expect(reopened).toContain("xm-xbot-callout-cannot-answer");
    expect(reopened).not.toContain("xm-xbot-callout-error");
    const failed = messageOf([], [], { state: "error", error: { code: "timeout", message: "The model did not answer in time." } });
    expect(outcomeOfMessage(failed)).toBe("error");
    expect(draw(storedXbotMessage(failed))).toContain("xm-xbot-callout-error");
  });
});
