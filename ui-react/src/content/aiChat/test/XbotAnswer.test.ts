import {
  XBOT_BLOCK_TYPES, XbotAnswerToQuestion, XbotMessage, XbotMessageBlock, XbotQuestionBlock, XbotStreamEvent, XbotTableBlock,
  XbotValueBlock,
} from "@dto/pyxbot-agent.dto";
import { createElement, isValidElement, ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import pending from "./__fixtures__/message-pending.json";
import streamTurn from "./__fixtures__/stream-turn.json";
import { QuestionBlock, QuestionView } from "../agent/blocks/QuestionBlock";
import { TableBlock } from "../agent/blocks/TableBlock";
import { applyEvent, endOfStream, XbotTurn } from "../agent/turnState";
import { XbotAnswer } from "../agent/XbotAnswer";
import { XBOT_BLOCK_REGISTRY } from "../agent/XbotBlockView";

// Plotly needs a real browser; these tests care which block renders, not how Plotly paints it.
vi.mock("../agent/charts/plot", async () => {
  const { createElement: h } = await import("react");
  return {
    SeriesPlot: ({ series }: { series: { label: string; points: [number, number | null][] }[] }) =>
      h("div", { className: "stand-in-series" }, series
        .map((one) => `${one.label}: ${one.points.map((point) => (point[1] === null ? "gap" : String(point[1]))).join(",")}`)
        .join(" | ")),
  };
});

const MESSAGE = allBlocks as unknown as XbotMessage;
const PENDING = pending as unknown as XbotMessage;
const EVENTS = streamTurn as unknown as XbotStreamEvent[];

function blockOf<B extends XbotMessageBlock>(type: string): B {
  return MESSAGE.blocks.find((block) => block.type === type) as B;
}

const VALUE = blockOf<XbotValueBlock>("value");
const TABLE = blockOf<XbotTableBlock>("table");
const QUESTION = blockOf<XbotQuestionBlock>("question");

// Forces one full chunk so lazy blocks are already resolved, instead of the placeholder React would defer.
async function drawSettled(node: ReactElement): Promise<string> {
  const { prelude } = await prerender(node, { progressiveChunkSize: Number.MAX_SAFE_INTEGER });
  return new Response(prelude).text();
}

function draw(message: XbotMessage, turn?: XbotTurn | null): string {
  return renderToStaticMarkup(createElement(XbotAnswer, { message, progress: turn?.progress ?? null }));
}

function blockTag(html: string, id: string): string {
  const at = html.indexOf(`data-block-id="${id}"`);
  if (at < 0) {
    return "";
  }
  return html.slice(html.lastIndexOf("<section", at), html.indexOf(">", at) + 1);
}

function fold(events: XbotStreamEvent[]): XbotTurn | null {
  return events.reduce<XbotTurn | null>((turn, event) => applyEvent(turn, event), null);
}

// Calls the view as a plain function and walks its output for onClick handlers, so presses can be
// exercised without a browser.
function clicksOf(node: ReactNode, found: (() => void)[] = []): (() => void)[] {
  if (Array.isArray(node)) {
    node.forEach((child) => clicksOf(child as ReactNode, found));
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

describe("the block registry", () => {
  it("knows the eight block types of the contract and nothing else", () => {
    expect([...XBOT_BLOCK_REGISTRY.keys()].sort()).toEqual([...XBOT_BLOCK_TYPES].sort());
  });

  it("draws every one of the eight types from the sample message", async () => {
    // enlarged, so no part of the long answer starts folded
    const html = await drawSettled(createElement(XbotAnswer, { message: MESSAGE, wide: true }));

    for (const block of MESSAGE.blocks) {
      expect(blockTag(html, block.id)).toContain(`data-block-type="${block.type}"`);
      expect(blockTag(html, block.id)).toContain('data-state="ready"');
    }
    expect(html).not.toContain("xm-xbot-fallback");

    // value
    expect(html).toContain('xm-xbot-value-number">25 %<');
    expect(html).toContain('href="/virtualization/vmware/vm?item_id=vm-1001"');
    // table
    expect(html).toContain("Average CPU (%)");
    expect(html).toContain('href="/virtualization/vmware/vm?item_id=vm-1017"');
    // one count of decimals a column: 19.75 among 25.0 and 22.4 reads 19.8
    expect(html).toContain("19.8");
    expect(html).toContain("background-color:#ffa500");
    // the times of one day say the time alone, the date on hover
    expect(html).toContain("2026-09-24 10:10");
    expect(html).toContain(">10:10<");
    expect(html).toContain("Showing 6 of 57 rows");
    // a ranking is numbered; its order is said on the count's hover
    expect(html).toContain("Order: average CPU, highest first");
    // comparison
    expect(html).toContain("app01 is 13 points higher");
    expect(html).toContain('xm-xbot-compare-value">12 %<');
    // timeseries (its numbers are in the legend under the plot, which needs a browser)
    expect(html).toContain("app01 · CPU: 14,12,11,13,18,27,39,46,45,gap");
    // distribution
    expect(html).toContain("vmware · vm · CPU · %");
    expect(html).toContain("55 VMs · 2 without data");
    expect(html).toContain(">0–20 %<");
    expect(html).toContain('data-count="30"');
    expect(html).toContain(">55 %<");
    expect(html).toContain("Most VMs, 30 of 55 (55 %), are at 0");
    // relations
    expect(html).toContain("runs on");
    expect(html).toContain("member of");
    expect(html).toContain("ds-ssd-01");
    // text
    expect(html).toContain("<strong>app01</strong>");
    expect(html).toContain("<em>46 %</em>");
    expect(html).toContain("<code>cpu_usage_percent</code>");
    // question
    expect(html).toContain("Two VMs are called app03. Which one did you mean?");
    expect(html).toContain("cluster-b");
    expect(blockTag(html, QUESTION.id)).toBeTruthy();
    // badges
    expect(html).toContain("No time was given, so today so far was used.");
    expect(html).toContain("app03 was found but not answered.");
    expect(html).toContain("Read again: the earlier data had expired.");
    expect(html).toContain("Next questions continue with: app01 · CPU · today so far");
  });

  it("shows only the rows in view of a long table", () => {
    const rows = Array.from({ length: 300 }, (_, index) => [`row ${String(index + 1).padStart(4, "0")}`, index]);
    const long = {
      ...TABLE,
      config: {
        ...TABLE.config,
        rows_inline: rows,
        total_rows: 300,
        data_ref: { ...TABLE.config.data_ref, total: 300 },
      },
    } as XbotTableBlock;
    const html = renderToStaticMarkup(createElement(TableBlock, { block: long, host: { threadId: MESSAGE.thread_id } }));
    expect(html).toContain("row 0001");
    expect(html).not.toContain("row 0300");
    expect(html.split("<tr").length).toBeLessThan(40);
    expect(html).toContain("300 rows");
  });
});

describe("a block on its way", () => {
  it("is a placeholder while pending, and is drawn under the same id once ready", () => {
    const early = fold(EVENTS.slice(0, 4));
    const first = draw(early.message, early);
    expect(blockTag(first, "b_1")).toContain('data-state="ready"');
    expect(blockTag(first, "b_2")).toContain('data-state="pending"');
    expect(blockTag(first, "b_2")).toContain('aria-busy="true"');
    expect(first).toContain("Busiest VMs by CPU");
    expect(first).toContain("Looking it up in XorMon…");
    expect(first).not.toContain("web03");

    const later = fold(EVENTS.slice(0, 6));
    const second = draw(later.message, later);
    expect(later.message.blocks.map((block) => block.id)).toEqual(["b_1", "b_2"]);
    expect(blockTag(second, "b_2")).toContain('data-state="ready"');
    expect(blockTag(second, "b_2")).not.toContain("aria-busy");
    expect(second).toContain("web03");
    expect(second).toContain("Putting the answer together…");

    const done = fold(EVENTS);
    const third = draw(done.message, done);
    expect(done.progress.outcome).toBe("done");
    expect(third).not.toContain("xm-xbot-phase");
    expect(third).toContain("Next questions continue with: app01 · CPU · today so far");
  });

  it("is drawn as pending in a message read back while its turn still runs", () => {
    const html = draw(PENDING);
    expect(blockTag(html, "b_2")).toContain('data-state="pending"');
    expect(html).toContain("Working on it…");
  });

  it("is said to be unfinished when the stream ends before the turn does", () => {
    const cut = endOfStream(fold(EVENTS.slice(0, 4)));
    const html = draw(cut.message, cut);
    expect(cut.progress.outcome).toBe("unfinished");
    expect(blockTag(html, "b_2")).not.toContain("aria-busy");
    expect(html).toContain("This part was not finished.");
    expect(html).toContain("The answer stopped before it was finished.");
  });

  it("ignores an event it has seen, and events of another turn", () => {
    const turn = fold(EVENTS.slice(0, 4));
    expect(applyEvent(turn, EVENTS[3])).toBe(turn);
    expect(applyEvent(turn, { ...EVENTS[4], turn_seq: 3 })).toBe(turn);
  });

  it("says why when it failed, next to its own sentences", () => {
    const failed = { ...TABLE, state: "error", error: { code: "ng_error", message: "XorMon did not answer in time." } };
    const html = draw({ ...MESSAGE, blocks: [failed as XbotMessageBlock] });
    expect(blockTag(html, TABLE.id)).toContain('data-state="error"');
    expect(html).toContain("XorMon did not answer in time.");
    expect(html).toContain(TABLE.fallback_text);
  });
});

describe("a block this page does not know", () => {
  it("is drawn as its fallback text and the rest of the answer as usual", () => {
    const gauge = { ...VALUE, id: "b_9", type: "gauge", fallback_text: "Disk of app01 is 71 % full.", config: { needle: 71 } };
    const html = draw({ ...MESSAGE, blocks: [VALUE, gauge as unknown as XbotMessageBlock] });
    expect(blockTag(html, "b_9")).toContain('data-block-type="gauge"');
    expect(html).toContain("Disk of app01 is 71 % full.");
    expect(html).toContain('xm-xbot-value-number">25 %<');
  });

  it("is never an empty space, even without sentences of its own", () => {
    const bare = { ...VALUE, id: "b_9", type: "gauge", fallback_text: "", config: {} };
    const html = draw({ ...MESSAGE, blocks: [bare as unknown as XbotMessageBlock] });
    expect(html).toContain("This part of the answer cannot be shown here.");
  });

  it("covers every block of a message from a newer contract", () => {
    const newer = { ...MESSAGE, schema_version: "agent.message/2" } as unknown as XbotMessage;
    const html = draw(newer);
    for (const block of MESSAGE.blocks) {
      expect(html).toContain(block.fallback_text);
    }
    expect(html).not.toContain("xm-xbot-value-number");
  });
});

describe("a question", () => {
  function viewOf(text: string, given: XbotAnswerToQuestion | null, sent: [XbotAnswerToQuestion, string][], ownOpen = false): ReactElement {
    return QuestionView({
      config: QUESTION.config,
      given,
      text,
      ownOpen,
      onOwnOpen: () => undefined,
      onText: () => undefined,
      onAnswer: (answer, shownText) => {
        sent.push([answer, shownText]);
      },
    });
  }

  it("sends the option pressed back as answer_to", () => {
    const sent: [XbotAnswerToQuestion, string][] = [];
    const presses = clicksOf(viewOf("", null, sent));
    expect(presses).toHaveLength(3); // two options, then "Something else…"
    presses[1]();
    expect(sent).toEqual([
      [{ question_id: "q_1", option_id: "o_5", free_text: null }, "app03 · vm · vmware · cluster-b"],
    ]);
  });

  it("sends the person's own words back as answer_to", () => {
    const sent: [XbotAnswerToQuestion, string][] = [];
    // "Something else…" opened the field: the two options, then Send
    clicksOf(viewOf("  the one that is powered off  ", null, sent, true))[2]();
    clicksOf(viewOf("   ", null, sent, true))[2]();
    expect(sent).toEqual([
      [{ question_id: "q_1", option_id: null, free_text: "the one that is powered off" }, "the one that is powered off"],
    ]);
  });

  it("cannot be answered twice, nor without a place to send the answer", () => {
    const sent: [XbotAnswerToQuestion, string][] = [];
    const given = { question_id: "q_1", option_id: "o_4", free_text: null };
    clicksOf(viewOf("", given, sent)).forEach((press) => press());
    expect(sent).toEqual([]);

    // once answered, one line says what was chosen; no option is left to press
    expect(clicksOf(viewOf("", given, sent))).toEqual([]);
    const html = renderToStaticMarkup(createElement(QuestionBlock, { block: QUESTION, host: { threadId: MESSAGE.thread_id } }));
    expect(html.split("disabled=\"\"").length - 1).toBe(2);
    expect(html).toContain("No longer open");
  });
});
