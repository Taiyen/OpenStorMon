import {
  XbotClaim, XbotClaimKind, XbotMessage, XbotMessageBlock, XbotQuestionBlock, XbotTableBlock, XbotTextBlock,
} from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { claimsOf, textSegments, toneBody, toneOfBlock, toneOfClaim, toneOfKind, XbotTone } from "../agent/tone";
import { XbotAnswer } from "../agent/XbotAnswer";

// Plotly needs a real browser; no chart is drawn here.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null }));

const MESSAGE = allBlocks as unknown as XbotMessage;
const QUESTION = MESSAGE.blocks.find((block) => block.type === "question") as XbotQuestionBlock;
const TABLE = MESSAGE.blocks.find((block) => block.type === "table") as XbotTableBlock;

// Sentences as the service writes them.
const REFUSED = "I could not answer this question: the agent is not installed in this service yet, so nothing was read.";
const REFUSED_FOR = "I could not answer this for app02: NG returned no CPU usage for it in this window.";
const NO_ADDRESS = "No object with a matching address was returned.";
const NONE_PASSED = "None of the 120 objects passed this narrowing (filter: average CPU usage above 90 % at any "
  + "sample in the window), today so far.";
const HEALTH = "app01 health: warning (as of Sep 24 09:58).";

function claim(id: string, kind: XbotClaimKind, text: string, extra: Record<string, unknown> = {}): XbotClaim {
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
    ...extra,
  };
}

function textBlock(id: string, claimIds: string[], markdown: string): XbotTextBlock {
  return {
    id,
    type: "text",
    state: "ready",
    title: null,
    fallback_text: markdown.split("\n\n").join(" "),
    claim_ids: claimIds,
    badges: [],
    error: null,
    config: { markdown, citations: [] },
  };
}

function messageOf(blocks: XbotMessageBlock[], claims: XbotClaim[]): XbotMessage {
  return { ...MESSAGE, blocks, claims, standing: null };
}

function draw(message: XbotMessage, onAnswer?: () => void): string {
  return renderToStaticMarkup(createElement(XbotAnswer, { message, onAnswer }));
}

function blockTag(html: string, id: string): string {
  const at = html.indexOf(`data-block-id="${id}"`);
  return at < 0 ? "" : html.slice(html.lastIndexOf("<section", at), html.indexOf(">", at) + 1);
}

function timesIn(html: string, text: string): number {
  return html.split(text).length - 1;
}

describe("which card a claim asks for", () => {
  it("maps every kind of claim in the contract", () => {
    // A Record over the whole union: a kind added to the contract fails here until it is given a look.
    const expected: Record<XbotClaimKind, XbotTone> = {
      value: "normal",
      count: "normal",
      ranking: "normal",
      comparison: "normal",
      state: "normal",
      absence: "nothing-found",
      none_passed: "nothing-found",
      forecast: "normal",
      recommendation: "normal",
      property: "normal",
      existence: "normal",
      relation: "normal",
      distribution: "normal",
      unavailable: "cannot-answer",
      question: "question",
      doc_answer: "normal",
      about: "normal",
    };
    for (const [kind, tone] of Object.entries(expected)) {
      expect(toneOfKind(kind), kind).toBe(tone);
    }
  });

  it("reads a count of nothing as nothing found, and anything it does not know as ordinary", () => {
    expect(toneOfClaim(claim("c_1", "count", "No VM was returned for this request.", { count: 0 }))).toBe("nothing-found");
    expect(toneOfClaim(claim("c_1", "count", "3 VMs.", { count: 3 }))).toBe("normal");
    expect(toneOfKind("constructor")).toBe("normal");
    expect(toneOfKind("gauge")).toBe("normal");
    expect(toneOfKind(undefined)).toBe("normal");
    expect(toneOfClaim(null)).toBe("normal");
  });
});

describe("which card a block gets", () => {
  const claims = claimsOf(messageOf([], [
    claim("c_1", "unavailable", REFUSED),
    claim("c_2", "absence", NO_ADDRESS),
    claim("c_3", "none_passed", NONE_PASSED),
    claim("c_4", "state", HEALTH),
    claim("c_5", "unavailable", REFUSED_FOR),
  ]));

  it("takes the one look all its claims share", () => {
    expect(toneOfBlock(textBlock("b_1", ["c_1"], REFUSED), claims)).toEqual({ tone: "cannot-answer", segments: null });
    expect(toneOfBlock(textBlock("b_1", ["c_2"], NO_ADDRESS), claims)).toEqual({ tone: "nothing-found", segments: null });
    expect(toneOfBlock(textBlock("b_1", ["c_3"], NONE_PASSED), claims)).toEqual({ tone: "nothing-found", segments: null });
    expect(toneOfBlock(textBlock("b_1", ["c_2", "c_3"], `${NO_ADDRESS}\n\n${NONE_PASSED}`), claims).tone).toBe("nothing-found");
    expect(toneOfBlock(textBlock("b_1", ["c_4"], HEALTH), claims).tone).toBe("normal");
  });

  it("is a question card for a question block, claims or not", () => {
    expect(toneOfBlock(QUESTION, claims)).toEqual({ tone: "question", segments: null });
  });

  it("keeps its own look while pending or failed, when it draws data, or when its claims are not known", () => {
    expect(toneOfBlock({ ...textBlock("b_1", ["c_1"], REFUSED), state: "pending" }, claims).tone).toBe("normal");
    expect(toneOfBlock({ ...textBlock("b_1", ["c_1"], REFUSED), state: "error" }, claims).tone).toBe("normal");
    expect(toneOfBlock({ ...TABLE, claim_ids: ["c_2"] }, claims).tone).toBe("normal");
    expect(toneOfBlock(textBlock("b_1", ["c_404"], REFUSED), claims).tone).toBe("normal");
    // One claim of the block is missing: the known refusal alone must not colour the whole block.
    expect(toneOfBlock(textBlock("b_1", ["c_1", "c_404"], `${REFUSED}\n\n${HEALTH}`), claims).tone).toBe("normal");
    const newer = { ...messageOf([], [claim("c_1", "unavailable", REFUSED)]), schema_version: "agent.message/2" } as unknown as XbotMessage;
    expect(claimsOf(newer)).toBeNull();
    expect(toneOfBlock(textBlock("b_1", ["c_1"], REFUSED), claimsOf(newer)).tone).toBe("normal");
    expect(toneOfBlock(QUESTION, claimsOf(newer)).tone).toBe("normal");
  });

  it("sets apart only the refusal in a block that also answers", () => {
    const mixed = textBlock("b_1", ["c_4", "c_5"], `${HEALTH}\n\n${REFUSED_FOR}`);
    expect(toneOfBlock(mixed, claims)).toEqual({
      tone: "normal",
      segments: [{ markdown: HEALTH, tone: "normal" }, { markdown: REFUSED_FOR, tone: "cannot-answer" }],
    });
  });

  it("joins neighbours of one look, and follows a sentence said for several claims", () => {
    const refusals = [claim("c_1", "state", HEALTH), claim("c_2", "unavailable", REFUSED_FOR),
      claim("c_3", "unavailable", REFUSED_FOR), claim("c_4", "absence", NO_ADDRESS)];
    const markdown = `${HEALTH}\n\n${REFUSED_FOR.slice(0, -1)} (2 times).\n\n${NO_ADDRESS}`;
    expect(textSegments(markdown, refusals)).toEqual([
      { markdown: HEALTH, tone: "normal" },
      { markdown: `${REFUSED_FOR.slice(0, -1)} (2 times).`, tone: "cannot-answer" },
      { markdown: NO_ADDRESS, tone: "nothing-found" },
    ]);
    const twoRefusals = [claim("c_1", "state", HEALTH), claim("c_2", "unavailable", REFUSED_FOR),
      claim("c_3", "unavailable", REFUSED)];
    expect(textSegments(`${HEALTH}\n\n${REFUSED_FOR}\n\n${REFUSED}`, twoRefusals)).toEqual([
      { markdown: HEALTH, tone: "normal" },
      { markdown: `${REFUSED_FOR}\n\n${REFUSED}`, tone: "cannot-answer" },
    ]);
  });

  it("stays ordinary when its sentences cannot be matched to its claims", () => {
    const reworded = textBlock("b_1", ["c_4", "c_5"], `${HEALTH} ${REFUSED_FOR}`);
    expect(toneOfBlock(reworded, claims)).toEqual({ tone: "normal", segments: null });
  });
});

describe("how a card opens", () => {
  it("says a refusal's own reason under the head, without its own opening", () => {
    expect(toneBody("cannot-answer", REFUSED)).toBe("The agent is not installed in this service yet, so nothing was read.");
    // an opening that names what was not answered is kept whole, so the name stays in the sentence
    expect(toneBody("cannot-answer", "I could not answer this for db:01: NG did not answer."))
      .toBe("I could not answer this for db:01: NG did not answer.");
  });

  it("keeps every other sentence whole: the head above it says what kind of card it is", () => {
    expect(toneBody("cannot-answer", "The advisor does not cover ESXi hosts.")).toBe("The advisor does not cover ESXi hosts.");
    expect(toneBody("nothing-found", NO_ADDRESS)).toBe(NO_ADDRESS);
    expect(toneBody("question", "Which one did you mean?")).toBe("Which one did you mean?");
    expect(toneBody("normal", HEALTH)).toBe(HEALTH);
  });
});

describe("the cards as drawn", () => {
  it("draws a refusal as a card with its head on a line of its own and only its reason under it", () => {
    const html = draw(messageOf([textBlock("b_1", ["c_1"], REFUSED)], [claim("c_1", "unavailable", REFUSED)]));
    const tag = blockTag(html, "b_1");
    expect(tag).toContain("xm-xbot-callout xm-xbot-callout-cannot-answer");
    expect(tag).toContain('data-tone="cannot-answer"');
    expect(html).toContain('<div class="xm-xbot-callout-head">Couldn&#x27;t answer</div>');
    expect(html).toContain("The agent is not installed in this service yet, so nothing was read.");
    expect(html).not.toContain("I could not answer");
  });

  it("gives a refusal without its own opening the same head, its sentence whole under it", () => {
    const said = "The advisor does not cover ESXi hosts.";
    const html = draw(messageOf([textBlock("b_1", ["c_1"], said)], [claim("c_1", "unavailable", said)]));
    expect(timesIn(html, "xm-xbot-callout-head")).toBe(1);
    expect(html).toContain(said);
  });

  it("draws an answer without data as the quieter card headed \"Nothing found\"", () => {
    const html = draw(messageOf([textBlock("b_1", ["c_1"], NO_ADDRESS)], [claim("c_1", "absence", NO_ADDRESS)]));
    const tag = blockTag(html, "b_1");
    expect(tag).toContain("xm-xbot-callout-nothing-found");
    expect(timesIn(html, '<div class="xm-xbot-callout-head">Nothing found</div>')).toBe(1);
    expect(html).toContain(NO_ADDRESS);
    expect(html).not.toContain("Couldn&#x27;t answer");
  });

  it("puts a question in the blue card with its options still there to press", () => {
    const html = draw(messageOf([QUESTION], []), () => undefined);
    const tag = blockTag(html, QUESTION.id);
    expect(tag).toContain("xm-xbot-callout-question");
    expect(tag).toContain('data-tone="question"');
    expect(html).toContain("xm-xbot-callout-icon");
    expect(html).not.toContain("xm-xbot-callout-head");
    expect(html).toContain("Two VMs are called app03. Which one did you mean?");
    const option = 'xm-xbot-question-row"';
    expect(timesIn(html, option)).toBe(2);
    // The options sit inside the card, and a place to send the answer leaves them pressable.
    const at = html.indexOf(option);
    expect(html.indexOf("xm-xbot-callout-body")).toBeLessThan(at);
    const firstButton = html.slice(html.lastIndexOf("<button", at), html.indexOf(">", at) + 1);
    expect(firstButton).toContain("<button");
    expect(firstButton).not.toContain("disabled");
  });

  it("sets apart only the refused part of a block that also answers", () => {
    const html = draw(messageOf(
      [textBlock("b_1", ["c_1", "c_2"], `${HEALTH}\n\n${REFUSED_FOR}`)],
      [claim("c_1", "state", HEALTH), claim("c_2", "unavailable", REFUSED_FOR)],
    ));
    expect(blockTag(html, "b_1")).not.toContain("xm-xbot-callout");
    expect(timesIn(html, 'role="note"')).toBe(1);
    const card = html.indexOf("xm-xbot-callout-cannot-answer");
    expect(html.indexOf(HEALTH)).toBeLessThan(card);
    expect(html.indexOf("NG returned no CPU usage for it in this window.")).toBeGreaterThan(card);
    expect(html).toContain("I could not answer this for app02:");
  });

  it("keeps an ordinary text block as plain sentences, with no card", () => {
    const html = draw(messageOf([textBlock("b_1", ["c_1"], HEALTH)], [claim("c_1", "state", HEALTH)]));
    // In the bubble a text answer's Copy is in the answer's corner (XbotFramedAnswer), not under the sentences.
    expect(html).toContain(
      '<section class="xm-xbot-block xm-xbot-block-text" data-block-id="b_1" data-block-type="text" data-state="ready">'
      + '<div class="xm-xbot-text"><div class="xm-xbot-markdown"><p>' + HEALTH + '</p></div></div></section>',
    );
    expect(html).not.toContain("xm-xbot-callout");
  });

  it("leaves every data block of the sample answer as it was; only the question gets a card", () => {
    const html = draw(MESSAGE);
    expect(timesIn(html, "data-tone=")).toBe(1);
    expect(blockTag(html, QUESTION.id)).toContain('data-tone="question"');
  });

  it("keeps the head when a refusal is drawn from its sentences", () => {
    const notice = { ...textBlock("b_1", ["c_1"], REFUSED), type: "notice", config: { level: 2 } };
    const html = draw(messageOf([notice as unknown as XbotMessageBlock], [claim("c_1", "unavailable", REFUSED)]));
    expect(html).toContain("xm-xbot-fallback");
    expect(blockTag(html, "b_1")).toContain("xm-xbot-callout-cannot-answer");
    expect(html).toContain('<div class="xm-xbot-callout-head">Couldn&#x27;t answer</div>');

    const newer = { ...messageOf([textBlock("b_1", ["c_1"], REFUSED)], [claim("c_1", "unavailable", REFUSED)]),
      schema_version: "agent.message/2" } as unknown as XbotMessage;
    const plain = draw(newer);
    expect(plain).toContain(REFUSED);
    expect(plain).not.toContain("xm-xbot-callout");
  });
});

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

describe("the ground of a card", () => {
  const less = calloutRules();

  /** The declarations a rule makes itself, before its first nested rule; comments left out. */
  function ownDeclarations(head: string): string[] {
    const start = less.indexOf(head);
    if (start < 0) {
      return [];
    }
    const open = less.indexOf("{", start) + 1;
    let end = open;
    while (end < less.length && less[end] !== "{" && less[end] !== "}") {
      end += 1;
    }
    return less.slice(open, end).split("\n")
      .map((line) => line.trim())
      .filter((line) => line.endsWith(";") && !line.startsWith("//"))
      .map((line) => line.slice(0, -1));
  }

  function grounds(head: string): string[] {
    return ownDeclarations(head)
      .filter((line) => line.startsWith("background:"))
      .map((line) => line.slice("background:".length).trim());
  }

  const NOT_A_FAILURE = ["cannot-answer", "nothing-found", "question"];

  it("is the bubble's own ground for every card: the edge and the icon say what kind it is", () => {
    expect(grounds(".xm-xbot-callout {")).toEqual(["transparent"]);
    for (const tone of [...NOT_A_FAILURE, "error"]) {
      // no ground of its own: the card's ground is the one every card starts from
      expect({ tone, grounds: grounds(`&-${tone} {`) }).toEqual({ tone, grounds: [] });
    }
  });

  it("tints only the edge and the icon, by how much it matters", () => {
    expect(ownDeclarations("&-nothing-found {")).toEqual([
      "--xm-xbot-callout-accent: var(--ant-color-border)",
      "--xm-xbot-callout-icon: var(--ant-color-text-tertiary)",
    ]);
    expect(ownDeclarations("&-cannot-answer {")).toEqual([
      "--xm-xbot-callout-accent: var(--ant-color-warning)",
      "--xm-xbot-callout-icon: var(--ant-color-warning)",
    ]);
    expect(ownDeclarations("&-question {")).toEqual([
      "--xm-xbot-callout-accent: var(--ant-color-info)",
      "--xm-xbot-callout-icon: var(--ant-color-info)",
    ]);
  });

  it("is never the grey of a fill, on any card (counter-example: the answer without data was grey)", () => {
    const rules = less.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
    expect(rules).not.toContain("fill-alter");
    expect(rules).not.toContain("--ant-color-fill");
    expect("background: var(--ant-color-fill-alter);").toContain("fill-alter");
  });

  it("is red for a failure alone, on its edge and its icon", () => {
    expect(ownDeclarations("&-error {")).toEqual([
      "--xm-xbot-callout-accent: var(--ant-color-error)",
      "--xm-xbot-callout-icon: var(--ant-color-error)",
    ]);
    for (const tone of NOT_A_FAILURE) {
      expect(ownDeclarations(`&-${tone} {`).join(" ")).not.toContain("error");
    }
  });
});
