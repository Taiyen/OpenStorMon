import {
  XbotClaim, XbotDataPage, XbotDataPageError, XbotDataPageRequest, XbotDataRef, XbotDistributionBlock, XbotHistogram, XbotMessage,
} from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { DistributionBlock, DistributionView } from "../agent/blocks/DistributionBlock";
import {
  countsLine, distPanels, DistView, heatmapBlocked, heatmapTable, histogramBars, histogramHead, histogramTable,
  initialItems, itemsFromRead, ItemsState, kindNoun, NO_ITEMS_KEPT, objectValues, scalePoint, valueScale, valuesModeText,
  windowRange,
} from "../agent/distribution";
import { readAllItems } from "../agent/pages";
import { XbotAnswer } from "../agent/XbotAnswer";

const GIB = 1024 ** 3;

function histogram(over: Partial<XbotHistogram>): XbotHistogram {
  return {
    platform: "nutanix",
    platform_label: null,
    kind: "vm",
    kind_label: null,
    key: "cpu_utilization_percent",
    label: "CPU %",
    unit: "%",
    item_count: 4,
    measured_count: 3,
    missing_count: 1,
    bins: [
      { lower: 0, upper: 50, upper_inclusive: false, count: 1 },
      { lower: 50, upper: 100, upper_inclusive: true, count: 2 },
    ],
    ...over,
  };
}

const ITEMS_REF: XbotDataRef = { ref: "r_7", kind: "items", total: 4, series_index: null, page_size: 100, state: "present" };

function block(histograms: XbotHistogram[], itemsRef: XbotDataRef | null = ITEMS_REF): XbotDistributionBlock {
  return {
    id: "b_1",
    type: "distribution",
    state: "ready",
    title: "CPU %",
    fallback_text: "CPU % across 4 vm right now: 0-50 %: 1, 50-100 %: 2; 1 without a value.",
    claim_ids: ["c_1"],
    badges: [],
    error: null,
    config: {
      histograms,
      window: {
        label: "right now: the newest sample within the last hour",
        from: 1790318528000,
        to: 1790322128000,
        timezone: "Europe/Prague",
        assumed: true,
      },
      items_data_ref: itemsRef,
    },
  };
}

/** Rows as the service keeps them behind items_data_ref (the shape read from a running worker). */
function row(name: string, value: number | null, id: string): Record<string, unknown> {
  return {
    name: { text: name, item_id: id },
    platform: "nutanix",
    kind: "vm",
    parent: "NTNX-57A7B317-NUTANIX-1",
    value,
    time: { text: "Sep 25 09:36", time: 1790321760000 },
  };
}

const ROWS = [row("vm-idle", 0, "id-1"), row("vm-busy", 100, "id-2"), row("vm-quiet", null, "id-3"), row("vm-half", 50, "id-4")];

const READ: ItemsState = { state: "read", objects: objectValues(ROWS), total: 4, complete: true, problem: null };

/** The distribution claim a block points at, with just what the block reads from it. */
function claim(id: string, valuesMode: XbotClaim["values_mode"]): XbotClaim {
  return { id, kind: "distribution", values_mode: valuesMode, text: "" } as unknown as XbotClaim;
}

function claimsById(...claims: XbotClaim[]): ReadonlyMap<string, XbotClaim> {
  return new Map(claims.map((one) => [one.id, one]));
}

function draw(target: XbotDistributionBlock, items: ItemsState, view: DistView): string {
  return renderToStaticMarkup(createElement(DistributionView, { block: target, items, view }));
}

describe("the head of a distribution", () => {
  it("says the unit once, also when the measure's name already carries it", () => {
    expect(histogramHead(histogram({}), valueScale("%", 100))).toBe("nutanix · vm · CPU %");
    expect(histogramHead(histogram({ label: "CPU (%)" }), valueScale("%", 100))).toBe("nutanix · vm · CPU (%)");
    expect(histogramHead(histogram({ label: "Usage" }), valueScale("%", 100))).toBe("nutanix · vm · Usage · %");
    // the head is no line of its own (the block's title names it): a screen reader hears it as the bars' name
    const html = draw(block([histogram({})]), READ, "histogram");
    expect(html).toContain('aria-label="nutanix · vm · CPU %: objects per range"');
    expect(html).not.toContain("CPU % (%)");
    expect(html).not.toContain("CPU % · %");
  });

  it("sizes bytes the way XorMon graphs do and names the sized unit", () => {
    const memory = histogram({ label: "Memory", unit: "B", bins: [{ lower: 0, upper: 15 * GIB, upper_inclusive: true, count: 3 }] });
    expect(histogramHead(memory, valueScale("B", 15 * GIB))).toBe("nutanix · vm · Memory · GiB");
    expect(histogramHead(histogram({ label: "Memory (GiB)", unit: "B" }), valueScale("B", 15 * GIB))).toBe("nutanix · vm · Memory (GiB)");
  });

  it("counts the objects in the plural of their kind, and those without data", () => {
    expect(countsLine([histogram({ measured_count: 146, missing_count: 1 })])).toBe("146 VMs · 1 without data");
    expect(countsLine([histogram({ measured_count: 1, missing_count: 0 })])).toBe("1 VM");
    expect(countsLine([histogram({ kind: "host", measured_count: 3, missing_count: 0 })])).toBe("3 hosts");
    expect(countsLine([histogram({}), histogram({ kind: "host" })])).toBe("6 objects · 2 without data");
    expect(kindNoun("", 2)).toBe("objects");
    expect(kindNoun("volume_folder", 2)).toBe("volume folders");
  });

  it("says the window by its label and its time range", () => {
    const target = block([histogram({})]);
    expect(windowRange(target.config.window)).toBe("2026-09-25 08:42 – 09:42");
    // within one day the quiet line says the times alone
    const html = draw(target, READ, "histogram");
    expect(html).toContain("right now: the newest sample within the last hour, 08:42–09:42");
  });

  it("says how each object's one value was made, from the block's own claim", () => {
    const target = block([histogram({})]);
    expect(valuesModeText(target, claimsById(claim("c_1", "avg")))).toBe("average per object");
    expect(valuesModeText(target, claimsById(claim("c_1", "max")))).toBe("maximum per object");
    expect(valuesModeText(target, claimsById(claim("c_1", "last")))).toBe("latest sample per object");
    // without the claim, or with claims that disagree, nothing is guessed
    expect(valuesModeText(target, null)).toBe("");
    expect(valuesModeText(target, claimsById(claim("c_9", "avg")))).toBe("");
    expect(valuesModeText(target, claimsById(claim("c_1", null)))).toBe("");
    const two = { ...target, claim_ids: ["c_1", "c_2"] };
    expect(valuesModeText(two, claimsById(claim("c_1", "avg"), claim("c_2", "max")))).toBe("");

    // claims come from the chat host, not from the block itself
    const html = renderToStaticMarkup(createElement(DistributionBlock, {
      block: target,
      host: { threadId: "t-1", claims: claimsById(claim("c_1", "avg")) },
    }));
    expect(html).toContain("3 VMs · 1 without data · average per object · right now");
    expect(renderToStaticMarkup(createElement(DistributionBlock, { block: target, host: { threadId: "t-1" } })))
      .not.toContain("average per object");
  });

  it("gets the claims from the answer it is part of", async () => {
    const sample = allBlocks as unknown as XbotMessage;
    const message: XbotMessage = { ...sample, blocks: [block([histogram({})], null)], claims: [claim("c_1", "avg")] };
    // the distribution block is fetched lazily, so the answer is drawn the way a browser ends up with it
    const { prelude } = await prerender(createElement(XbotAnswer, { message }), { progressiveChunkSize: Number.MAX_SAFE_INTEGER });
    const html = await new Response(prelude).text();
    expect(html).toContain("average per object");
    expect(html).toContain("1 VM (33 %) is at 0");
  });

  it("says what the bars say in one sentence; the agent's long sentence stays in Copy and the fallback", () => {
    const target = block([histogram({})]);
    const html = draw(target, READ, "histogram");
    expect(html).toContain('<div class="xm-xbot-dist-headline">1 VM (33 %) is at 0');
    expect(html).not.toContain(target.fallback_text);
  });
});

describe("the histogram", () => {
  it("is one horizontal bar per range with its count and its share of the measured objects", () => {
    const memory = histogram({
      label: "Memory",
      unit: "B",
      measured_count: 146,
      missing_count: 1,
      item_count: 147,
      bins: [
        { lower: 0, upper: 8 * GIB, upper_inclusive: false, count: 140 },
        { lower: 8 * GIB, upper: 15 * GIB, upper_inclusive: true, count: 6 },
      ],
    });
    const bars = histogramBars(memory, valueScale("B", 15 * GIB));
    expect(bars.map((bar) => [bar.range, bar.count, bar.share])).toEqual([["0–8 GiB", 140, "96 %"], ["8–15 GiB", 6, "4 %"]]);
    expect(bars[0].width).toBe(100);
    expect(bars[1].width).toBeCloseTo((6 / 140) * 100);
    expect(bars[0].exact).toBe("0 ≤ value < 8 GiB");
    expect(bars[1].exact).toBe("8 ≤ value ≤ 15 GiB");

    const html = draw(block([memory]), READ, "histogram");
    expect(html).toContain('data-view="histogram"');
    expect(html).toContain(">0–8 GiB<");
    expect(html).toContain('data-count="140"');
    expect(html).toContain(">96 %<");
    expect(html).toContain(">4 %<");
    expect(html).toContain("146 VMs · 1 without data");
  });

  it("keeps the ends of a narrow range apart, and never says 0 % of a range that holds objects", () => {
    const narrow = histogram({
      measured_count: 1000,
      bins: [
        { lower: 34.047, upper: 34.4, upper_inclusive: false, count: 1 },
        { lower: 34.4, upper: 37.31, upper_inclusive: true, count: 999 },
      ],
    });
    const bars = histogramBars(narrow, valueScale("%", 100));
    expect(bars[0].range).toBe("34.05–34.4 %");
    expect(bars[0].share).toBe("<1 %");
    expect(bars[1].range).toBe("34–37 %");
    expect(bars[1].share).toBe(">99 %");
  });

  it("draws the sample message's bars from its bins", () => {
    const fixture = (allBlocks as unknown as XbotMessage).blocks.find((one) => one.type === "distribution") as XbotDistributionBlock;
    const bars = histogramBars(fixture.config.histograms[0], valueScale("%", 100));
    expect(bars.map((bar) => `${bar.range} ${bar.count} ${bar.share}`)).toEqual([
      "0–20 % 30 55 %", "20–40 % 18 33 %", "40–60 % 5 9 %", "60–80 % 2 4 %", "80–100 % 0 0 %",
    ]);
  });
});

describe("the heatmap", () => {
  it("is one square per object on the VM heatmap page's scale, grey without data, the name on hover", () => {
    const html = draw(block([histogram({})]), READ, "heatmap");
    expect(html).toContain('data-view="heatmap"');
    expect(html.split('class="xm-xbot-dist-tile"').length - 1).toBe(4);
    expect(html).toContain('title="vm-idle · 0 %" style="background:rgb(0, 128, 0)"');
    expect(html).toContain('title="vm-half · 50 %" style="background:rgb(255, 255, 0)"');
    expect(html).toContain('title="vm-busy · 100 %" style="background:rgb(255, 0, 0)"');
    expect(html).toContain('data-measured="false" title="vm-quiet · no data" style="background:lightgray"');
    expect(html).toContain(">0 %<");
    expect(html).toContain("linear-gradient(to right, green 0%, lightgreen 25%, yellow 50%, orange 75%, red 100%)");
    expect(html).toContain(">100 %<");
    expect(html).toContain(">no data<");
  });

  it("colours a unit other than percent from zero to the highest value, as the old block did", () => {
    const rows = [row("vm-small", 2 * GIB, "a"), row("vm-large", 16 * GIB, "b"), row("vm-mid", 8 * GIB, "c")];
    const memory = histogram({ label: "Memory", unit: "B", bins: [{ lower: 2 * GIB, upper: 16 * GIB, upper_inclusive: true, count: 3 }] });
    const [panel] = distPanels([memory], objectValues(rows));
    expect(panel.legend).toEqual({ low: "0 GiB", high: "16 GiB" });
    expect(panel.tiles.map((tile) => tile.title)).toEqual(["vm-small · 2 GiB", "vm-large · 16 GiB", "vm-mid · 8 GiB"]);
    expect(panel.tiles[1].color).toBe("rgb(255, 0, 0)");
    expect(panel.tiles[2].color).toBe("rgb(255, 255, 0)");
  });

  it("says which object is highest, from the values per object", () => {
    const [panel] = distPanels([histogram({})], objectValues(ROWS));
    expect(panel.highest).toBe("Highest: vm-busy · 100 %");
    // the bars name the three highest, each with its value
    expect(draw(block([histogram({})]), READ, "histogram"))
      .toContain('Highest: <span>vm-busy</span> <span class="xm-xbot-muted">100 %</span> · <span>vm-half</span>');
    // before the values are read there is nothing to say
    expect(distPanels([histogram({})], [])[0].highest).toBe("");
  });

  it("offers no switch when the block kept no values per object; the bars stay", () => {
    const target = block([histogram({})], null);
    const items = initialItems(null, true);
    expect(heatmapBlocked(items)).toBe(NO_ITEMS_KEPT);
    const html = draw(target, items, "heatmap");
    expect(html).toContain('data-view="histogram"');
    // a switch that cannot switch is not drawn at all; the sentence says what the bars say
    expect(html).not.toContain("xm-xbot-dist-view");
    expect(html).toContain('data-count="2"');
  });

  it("is switched off with a reason when the values cannot be read, and on while they are being read", () => {
    expect(heatmapBlocked(initialItems(ITEMS_REF, false))).toContain("cannot be read here");
    expect(heatmapBlocked(initialItems({ ...ITEMS_REF, state: "expired" }, true))).toContain("no longer kept");
    expect(heatmapBlocked(itemsFromRead({ items: [], complete: false, problem: "The values per object could not be read." }, 4)))
      .toBe("The values per object could not be read.");

    const reading = renderToStaticMarkup(createElement(DistributionBlock, {
      block: block([histogram({})]),
      host: { threadId: "t-1", loadPage: () => Promise.reject(new Error("not in this test")) },
    }));
    expect(reading).not.toContain("disabled");
    expect(draw(block([histogram({})]), { state: "reading" }, "heatmap")).toContain("Reading the values per object…");
  });
});

describe("taking a distribution away", () => {
  it("offers Copy, CSV and JSON of what is shown", () => {
    const html = draw(block([histogram({})]), READ, "histogram");
    expect(html).toContain(">Copy<");
    expect(html).toContain(">CSV<");
    expect(html).toContain(">JSON<");
  });

  it("has one row per range for the bars and one row per object for the heatmap, and says when objects are missing", () => {
    const panels = distPanels([histogram({})], objectValues(ROWS));
    expect(histogramTable(panels).rows).toEqual([
      ["nutanix · vm · CPU %", "CPU %", "nutanix", "vm", "%", "0–50 %", 1, "33 %"],
      ["nutanix · vm · CPU %", "CPU %", "nutanix", "vm", "%", "50–100 %", 2, "67 %"],
    ]);
    const complete = heatmapTable(panels, READ);
    expect(complete.rows[0]).toEqual(["id-1", "vm-idle", "CPU %", 0, "%"]);
    expect(complete.rows[2]).toEqual(["id-3", "vm-quiet", "CPU %", "no data", "%"]);
    expect(complete.missing).toBe(0);
    const short = heatmapTable(panels, { ...READ, total: 10, complete: false });
    expect(short.missing).toBe(6);
    expect(short.note).toContain("INCOMPLETE");
  });
});

describe("reading the values per object", () => {
  function page(offset: number, items: Record<string, unknown>[], next: number | null): XbotDataPage {
    return {
      schema_version: "agent.data-page/1", ref: "r_7", kind: "items", offset, limit: 2, total: 4, next_offset: next,
      state: "present", items, access_checked_at: 1,
    };
  }

  it("reads every page from the first one", async () => {
    const asked: XbotDataPageRequest[] = [];
    const load = (_thread: string, _ref: string, query: XbotDataPageRequest) => {
      asked.push(query);
      return Promise.resolve(query.offset === 0 ? page(0, ROWS.slice(0, 2), 2) : page(2, ROWS.slice(2), null));
    };
    const got = await readAllItems("t-1", ITEMS_REF, load);
    expect(asked.map((query) => query.offset)).toEqual([0, 2]);
    expect(got.complete).toBe(true);
    expect(objectValues(got.items).map((one) => [one.name, one.value])).toEqual([
      ["vm-idle", 0], ["vm-busy", 100], ["vm-quiet", null], ["vm-half", 50],
    ]);
  });

  it("says why when the service refuses", async () => {
    const refused: XbotDataPageError = { schema_version: "agent.data-page/1", error: { code: "expired", message: "gone" } };
    const got = await readAllItems("t-1", ITEMS_REF, () => Promise.resolve(refused));
    expect(got.complete).toBe(false);
    expect(got.problem).toContain("no longer kept");
    expect(itemsFromRead(got, 4)).toEqual({ state: "failed", reason: got.problem });
  });
});

describe("a platform's every object", () => {
  it("is coloured and scaled without overflowing the stack", () => {
    // counter-example: Math.min(...values) and Math.max(...values) throw a RangeError for this many objects
    const all = Array.from({ length: 200000 }, (_, at) => ({
      itemId: null, name: `vm-${at}`, platform: "nutanix", kind: "vm", unit: null, value: (at % 100) - 10,
    }));
    const [panel] = distPanels([histogram({ unit: "GiB", bins: [{ lower: -10, upper: 89, upper_inclusive: true, count: 200000 }] })], all);
    expect(panel.tiles).toHaveLength(200000);
    expect(panel.legend).toEqual({ low: "-10 GiB", high: "89 GiB" });
  });
});

describe("heatmap scale", () => {
  it("draws equal values at their height from zero, not as the coolest tile", () => {
    expect(scalePoint(50, false, 50, 50)).toBe(100);
    expect(scalePoint(0, false, 0, 0)).toBe(0);
    expect(scalePoint(25, false, 0, 100)).toBe(25);
  });
});
