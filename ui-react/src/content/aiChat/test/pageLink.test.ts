import { XbotMessage, XbotValueBlock } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { isPageLink, ValueBlock } from "../agent/blocks/ValueBlock";

// Plotly will not load without a browser; no chart is drawn here.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null }));

// a block that's only a way to a page is just the linked name, no "open in NG" and no export - it holds nothing to take away

const MESSAGE = allBlocks as unknown as XbotMessage;
const VALUE = MESSAGE.blocks.find((block) => block.type === "value") as XbotValueBlock;

const MAP_PAGE = "/virtualization/vmware/topology?item_id=esxi-04";

/** The page card as the composer writes it today. */
const PAGE: XbotValueBlock = {
  id: "b_p",
  type: "value",
  state: "ready",
  title: "Page in NG",
  fallback_text: "NG draws the maps of esxi-04.dr.lab.local on its own page, Topology.",
  claim_ids: ["c_p"],
  badges: [],
  error: null,
  tone: null,
  config: {
    subject: {
      ref: null, label: "Topology", item_id: null, platform: null, platform_label: null, kind: null, kind_label: null,
      link: MAP_PAGE,
    },
    measure: null,
    window: null,
    value: { number: null, unit: null, text: "open in NG" },
    at: null,
    delta: null,
    status: null,
    status_palette: null,
  },
};

function withConfig(block: XbotValueBlock, over: Record<string, unknown>): XbotValueBlock {
  return { ...block, config: { ...block.config, ...over } };
}

function draw(block: XbotValueBlock): string {
  return renderToStaticMarkup(createElement(ValueBlock, { block, host: { threadId: MESSAGE.thread_id } }));
}

describe("a block that is only a way to a page", () => {
  it("is the page's name, linked to the page, and nothing else", () => {
    const html = draw(PAGE);
    expect(html).toContain(`href="${MAP_PAGE.replace("&", "&amp;")}"`);
    expect(html).toContain(">Topology</a>");
    expect(html).toContain("xm-xbot-page-link");
  });

  it("says no 'open in NG' under the name and offers nothing to export", () => {
    const html = draw(PAGE);
    expect(html).not.toContain("open in NG");
    expect(html).not.toContain("xm-xbot-value-number");
    expect(html).not.toContain("xm-xbot-export");
    expect(html).not.toContain("Copy");
  });

  it("is known by what the composer says on the block, both ways", () => {
    expect(isPageLink(withConfig(PAGE, { page_link: true }))).toBe(true);
    // Counter-example: the composer's word wins over the shape.
    expect(isPageLink(withConfig(PAGE, { page_link: false }))).toBe(false);
    expect(draw(withConfig(PAGE, { page_link: false }))).toContain("xm-xbot-value-number");
    expect(isPageLink(withConfig(VALUE, { page_link: true }))).toBe(true);
  });

  it("is read from its shape only when the block does not say, and never from the words of its value", () => {
    expect(isPageLink(PAGE)).toBe(true);
    expect(isPageLink(withConfig(PAGE, { value: { number: null, unit: null, text: "any words at all" } }))).toBe(true);
  });
});

describe("a value block that holds data (counter-examples)", () => {
  it("keeps its value and its export", () => {
    expect(isPageLink(VALUE)).toBe(false);
    const html = draw(VALUE);
    expect(html).toContain('xm-xbot-value-number">25 %<');
    expect(html).toContain("xm-xbot-export");
  });

  it("stays a value when it holds a number, a measure, a state, a time or a change, even with a page", () => {
    expect(isPageLink(withConfig(PAGE, { value: { number: 3, unit: null, text: "3" } }))).toBe(false);
    expect(isPageLink(withConfig(PAGE, { measure: VALUE.config.measure }))).toBe(false);
    expect(isPageLink(withConfig(PAGE, { status: "ok", status_palette: "health" }))).toBe(false);
    expect(isPageLink(withConfig(PAGE, { at: 1758787200000 }))).toBe(false);
    expect(isPageLink(withConfig(PAGE, { window: VALUE.config.window }))).toBe(false);
  });

  it("stays a value when there is no page to open, whatever its words say", () => {
    const noPage = withConfig(PAGE, { subject: { ...PAGE.config.subject, link: null } });
    expect(isPageLink(noPage)).toBe(false);
    expect(draw(noPage)).toContain("open in NG");
    const elsewhere = withConfig(PAGE, { subject: { ...PAGE.config.subject, link: "https://example.com/page" } });
    expect(isPageLink(elsewhere)).toBe(false);
  });
});
