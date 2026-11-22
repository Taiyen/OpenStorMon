import {
  XbotComparisonSide, XbotDistributionBlock, XbotMessage, XbotPoint, XbotValueBlock, XbotWindowLabel,
} from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { MemoryRouter } from "react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { Label } from "src/data/Label";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { humanKindPlatform } from "../agent/format";
import { DistributionView } from "../agent/blocks/DistributionBlock";
import { kindIcon, sharedPlatform } from "../agent/blocks/RelationsBlock";
import { compareBars, leadingSide, percentBar, pointsDelta, sideOrder, ValueBlock, valueQualifier } from "../agent/blocks/ValueBlock";
import { distHeadline, objectsInBar, topObjects, windowRange, windowTimes } from "../agent/distribution";
import { axisTickFormat, graphHover, legendNames, seriesFigure, TICK_FORMAT_PLAIN, TICK_FORMAT_SI, TICK_FORMAT_STOPS } from "../agent/charts/chartLook";
import { GraphLegend, isolate, lineStats } from "../agent/charts/GraphLegend";
import { answerTextExport } from "../agent/exportData";
import { foldButtonText, foldMarkdown, inlineSpans, MarkdownText, plainMarks, propertyPairs, valueLines } from "../agent/markdownText";
import { picturesLine, TextBlock } from "../agent/blocks/TextBlock";
import { chosenText, optionWords, QUESTION_CLOSED_TEXT, QuestionBlock, sharedDetails } from "../agent/blocks/QuestionBlock";
import { copiesInCorner } from "../agent/XbotAnswerTools";
import { ASK_SMALLER_TEXT, endingNotice, shownBlocks, XbotAnswer } from "../agent/XbotAnswer";
import { toneBody, TonedMarkdown } from "../agent/tone";
import { askedBefore, lastAnswerKey, withoutAnswerLine } from "../agent/chatThread";
import { shownSteps, slowText, STEPS_SHOWN, STOP_HINT, XbotProgressBar } from "../agent/XbotProgressBar";
import { PendingShape } from "../agent/XbotBlockView";
import { withStep } from "../agent/turnState";
import { answerWindow, foldingBlocks, PARTS_SHOWN, standingWords, withoutWindowNotes } from "../agent/XbotAnswer";
import { BadgeLead, BadgeNotes, unsaid } from "../agent/parts";

// The look of the answers: what each block draws, said in plain words, and the counter-examples that stay as they are.

// Plotly draws into a browser and will not load without one; the chart block's helpers need none of it.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null, chartImage: () => Promise.resolve(null) }));

const THEME = { ink: "#222", paper: "#fff", grid: "#eee", tip: "#fff", tipEdge: "#ccc" };
const POINTS: XbotPoint[] = [[1790200800000, 12], [1790204400000, 46], [1790208000000, 25]];
const line = (label: string, unit: string, unitKey: string | null) => ({ label, unit, unitKey, points: POINTS, precision: 1 });

describe("the chart", () => {
  it("draws the lines as XorMon's graphs do: 1 px, no fill, one hover label per line, hours on the axis", () => {
    const figure = seriesFigure([line("app01", "%", "percent")], "Etc/UTC", THEME);
    const trace = figure.data[0] as Record<string, unknown>;
    expect(trace.line).toEqual({ color: expect.any(String), width: 1 });
    expect(trace.fill).toBeUndefined();
    expect(trace.hovertemplate).toBe(graphHover("app01", (trace.line as { color: string }).color));
    expect(figure.layout.hovermode).toBe("x");
    expect(figure.layout.xaxis?.tickformatstops).toBe(TICK_FORMAT_STOPS);
  });

  it("writes a percentage plain on a 0-100 axis titled percent, and other units as SI with the unit as the title", () => {
    const percent = seriesFigure([line("app01", "%", "percent")], "Etc/UTC", THEME).layout.yaxis;
    expect(percent?.tickformat).toBe(TICK_FORMAT_PLAIN);
    expect(percent?.range).toEqual([0, 101]);
    expect(percent?.title).toEqual({ text: "percent", standoff: 10 });
    expect(percent?.ticksuffix).toBeUndefined();
    const iops = seriesFigure([line("vol1", "IOPS", null)], "Etc/UTC", THEME).layout.yaxis;
    // under 1000 a count is written plain; SI ("12k") only where the numbers are big
    expect(iops?.tickformat).toBe(TICK_FORMAT_PLAIN);
    const big = seriesFigure([{ ...line("vol1", "IOPS", null), points: [[1790200800000, 12000], [1790204400000, 46000]] }], "Etc/UTC", THEME).layout.yaxis;
    expect(big?.tickformat).toBe(TICK_FORMAT_SI);
    expect(iops?.title).toEqual({ text: "IOPS", standoff: 10 });
  });
});

describe("the comparison", () => {
  const side = (number: number | null, unit: string): XbotComparisonSide =>
    ({ value: { number, unit, text: `${number} ${unit}` } }) as unknown as XbotComparisonSide;

  it("measures a percentage against 100 and anything else against the larger side", () => {
    expect(compareBars([side(25, "%"), side(12, "%")])).toEqual([25, 12]);
    expect(compareBars([side(80, "GiB"), side(20, "GiB")])).toEqual([100, 25]);
  });

  it("draws no bar when the units differ or a side is below zero", () => {
    expect(compareBars([side(25, "%"), side(12, "GiB")])).toEqual([null, null]);
    expect(compareBars([side(-3, "%"), side(12, "%")])).toEqual([null, null]);
  });
});

describe("the text", () => {
  it("reads an item's properties as label and value, and an ordinary list as a list", () => {
    expect(propertyPairs(["**Name:** docker-dev", "Type: vm", "IP: 192.0.2.10, 192.0.2.11"]))
      .toEqual([["Name", "docker-dev"], ["Type", "vm"], ["IP", "192.0.2.10, 192.0.2.11"]]);
    expect(propertyPairs(["CPU peaked at 46 %.", "2 VMs sent no data.", "app01 is the busiest."])).toBeNull();
    expect(propertyPairs(["Name: a", "Type: vm"])).toBeNull();
  });

  it("draws an item's properties as a card, and an ordinary list as a list", () => {
    const markdown = "- Name: docker-dev\n- Type: vm\n- Cluster: DR";
    const card = renderToStaticMarkup(createElement(MarkdownText, { markdown }));
    expect(card).toContain('class="xm-xbot-sheet"');
    expect(card).toContain("<dt>Cluster</dt>");
    const list = renderToStaticMarkup(createElement(MarkdownText, { markdown: "- CPU peaked at 46 %.\n- 2 VMs sent no data." }));
    expect(list).not.toContain("xm-xbot-sheet");
    expect(list).toContain("<li>");
  });

  it("keeps a strong inside an emphasis, and prints a title's words without its marks", () => {
    expect(inlineSpans("*Peak **46 %** at 07:00*")).toEqual([{ mark: "*", text: "Peak **46 %** at 07:00" }]);
    expect(plainMarks("**Peak load:** *45 %*")).toBe("Peak load: 45 %");
    expect(plainMarks("Average of `cpu_usage_percent`")).toBe("Average of cpu_usage_percent");
  });
});

describe("the text, folded and sourced", () => {
  const steps = "Alerting sends a mail or a webhook when a metric crosses a threshold.\n\n"
    + [1, 2, 3, 4].map((at) => `${at}. Step ${at}: ${"do the thing that the step says ".repeat(3)}`).join("\n")
    + "\n\nA rule can be limited to a group of objects, and a maintenance window keeps it quiet while they are worked on.";

  it("cuts a long text after a whole step and says how much is left", () => {
    const fold = foldMarkdown(steps, 300);
    expect(fold).not.toBeNull();
    expect(fold?.shown.split("\n").at(-1)).toMatch(/^2\. Step 2: .*says$/);
    expect(fold).toMatchObject({ steps: 2, items: 0, paragraphs: 1 });
    expect(foldButtonText(fold)).toBe("Show 2 more steps and 1 paragraph");
    expect(foldButtonText({ shown: "", steps: 0, items: 0, paragraphs: 1 })).toBe("Show 1 more paragraph");
  });

  it("does not fold a text whose rest is a short sentence, nor a short text", () => {
    expect(foldMarkdown("Short.", 300)).toBeNull();
    expect(foldMarkdown(`${"word ".repeat(70)}\n\nOne more line.`, 300)).toBeNull();
  });

  it("puts a listed value's parts one under another, but not a number or a value with a comma in it", () => {
    expect(valueLines("192.0.2.10,192.0.2.11,192.0.2.12")).toEqual(["192.0.2.10", "192.0.2.11", "192.0.2.12"]);
    expect(valueLines("sda, sdb, sdc")).toEqual(["sda", "sdb", "sdc"]);
    expect(valueLines("Linux, 64-bit")).toBeNull();
    expect(valueLines("1,024 MB")).toBeNull();
    expect(valueLines("16 GiB")).toBeNull();
  });

  it("names the pictures once over the row, and copies every text of the answer in one go", () => {
    expect(picturesLine(3, [{ title: "Alerting", url: null }])).toBe("3 pictures from the manual: Alerting");
    expect(picturesLine(1, [])).toBe("Picture from the manual");
    const text = (id: string, markdown: string, title: string | null = null) => ({
      id, type: "text", state: "ready", title, fallback_text: "", claim_ids: [], badges: [], error: null,
      config: { markdown, citations: [] },
    });
    expect(answerTextExport([text("a", "**app01** is busiest."), text("b", "- one\n- two", "**More**")]).text)
      .toBe("app01 is busiest.\n\nMore\n- one\n- two");
    const message = (blocks: unknown[]) => ({ blocks }) as unknown as XbotMessage;
    expect(copiesInCorner(message([text("a", "x")]))).toBe(true);
    expect(copiesInCorner(message([text("a", "x"), (allBlocks as { blocks: unknown[] }).blocks.find((block) => (block as { type: string }).type === "value")]))).toBe(false);
  });

  it("shows the sources as one line and leaves Copy to the corner in the bubble, under the text when enlarged", () => {
    const block = {
      id: "t", type: "text", state: "ready", title: null, fallback_text: "", claim_ids: [], badges: [], error: null,
      config: { markdown: "Open Settings.", citations: [{ title: "Alerting", url: "https://example.com/alerting" }] },
    } as unknown as Parameters<typeof TextBlock>[0]["block"];
    const draw = (wide = false) => renderToStaticMarkup(createElement(TextBlock, { block, host: { threadId: "t", copyText: true, wide } }));
    const bubble = draw();
    expect(bubble).toContain("xm-xbot-sources");
    expect(bubble).not.toContain("xm-xbot-citations");
    expect(bubble).not.toContain("xm-xbot-export");
    expect(draw(true)).toContain("xm-xbot-export");
  });
});

describe("the distribution", () => {
  const bar = (range: string, count: number, share: string) => ({ key: range, range, exact: range, count, share, width: 0, lower: 0, upper: 0, upperInclusive: false });
  const plain = (text: string) => text.replace(/ /g, " ").replace(/⁠/g, "");

  it("names up to three ranges, each with its share", () => {
    expect(plain(distHeadline([bar("0–8 GiB", 140, "96 %"), bar("8–16 GiB", 6, "4 %")], "vm")))
      .toBe("140 VMs (96 %) are at 0–8 GiB and 6 VMs (4 %) at 8–16 GiB.");
    expect(plain(distHeadline([bar("0–10 %", 1, "50 %"), bar("10–20 %", 1, "50 %")], "vm")))
      .toBe("1 VM (50 %) is at 0–10 % and 1 VM (50 %) at 10–20 %.");
  });

  it("says 'most' only when the largest range holds more than half", () => {
    const most = [bar("0–20 %", 30, "55 %"), bar("20–40 %", 18, "33 %"), bar("40–60 %", 5, "9 %"), bar("60–80 %", 2, "4 %"), bar("80–100 %", 0, "0 %")];
    expect(plain(distHeadline(most, "vm"))).toBe("Most VMs, 30 of 55 (55 %), are at 0–20 %.");
    const spread = [bar("a", 30, "30 %"), bar("b", 25, "25 %"), bar("c", 25, "25 %"), bar("d", 20, "20 %")];
    expect(plain(distHeadline(spread, "vm"))).toBe("The largest group, 30 VMs of 100 (30 %), is at a.");
  });

  it("speaks of one range, of a single object, and says nothing when nothing was measured", () => {
    expect(plain(distHeadline([bar("0–20 %", 55, "100 %")], "vm"))).toBe("All 55 VMs are at 0–20 %.");
    expect(plain(distHeadline([bar("0–20 %", 1, "100 %")], "vm"))).toBe("The one VM is at 0–20 %.");
    expect(distHeadline([bar("0–20 %", 0, "0 %")], "vm")).toBe("");
  });

  it("gives the times alone for a window within one day, and the dates otherwise", () => {
    const day = { label: "today so far", from: Date.UTC(2026, 8, 24, 0, 0), to: Date.UTC(2026, 8, 24, 10, 15), timezone: "Etc/UTC" };
    expect(windowTimes(day as XbotWindowLabel)).toBe("00:00–10:15");
    const week = { ...day, label: "this week", from: Date.UTC(2026, 8, 21, 0, 0) };
    expect(windowTimes(week as XbotWindowLabel)).toBe(windowRange(week as XbotWindowLabel));
  });

  it("draws the conclusion and one quiet line instead of the technical head and the long sentence", () => {
    const block = (allBlocks as unknown as XbotMessage).blocks.find((one) => one.type === "distribution") as XbotDistributionBlock;
    const drawn = plain(renderToStaticMarkup(createElement(DistributionView, {
      block, items: { state: "none", reason: "No values per object were kept." }, view: "histogram", perObject: "",
    })));
    expect(drawn).toContain("Most VMs, 30 of 55 (55 %), are at 0–20 %.");
    expect(drawn).toContain("55 VMs · 2 without data · today so far");
    // the technical head is not drawn (a screen reader still hears it as the bars' name)
    expect(drawn).not.toContain("xm-xbot-dist-title");
    expect(drawn).not.toContain("heatmap");
    expect(drawn).not.toContain(block.fallback_text);
  });
});

describe("the value card", () => {
  const message = allBlocks as unknown as XbotMessage;
  const value = message.blocks.find((one) => one.type === "value") as XbotValueBlock;
  const claims = new Map(message.claims.map((claim) => [claim.id, claim]));
  const changed = (config: Partial<XbotValueBlock["config"]>, claimIds: string[] = []) =>
    ({ ...value, claim_ids: claimIds, config: { ...value.config, ...config } }) as XbotValueBlock;

  it("says what the number is and when: the claim's way of reading it, or the latest sample with its time", () => {
    expect(valueQualifier(value, claims)).toBe("average · today so far");
    const latest = changed({ at: Date.UTC(2026, 8, 24, 5, 0) });
    expect(valueQualifier(latest, null)).toMatch(/^latest sample · /);
    expect(valueQualifier(changed({}), null)).toBe("today so far");
  });

  it("draws a bar only for a percentage between 0 and 100", () => {
    expect(percentBar(value)).toBe(25);
    expect(percentBar(changed({ value: { number: 12.4, unit: "GiB", text: "12.4 GiB" } }))).toBeNull();
    expect(percentBar(changed({ value: { number: 140, unit: "%", text: "140 %" } }))).toBeNull();
  });

  it("does not repeat the title in a head and offers Copy alone", () => {
    const host = { threadId: message.thread_id, claims };
    const drawn = renderToStaticMarkup(createElement(ValueBlock, { block: value, host }));
    expect(drawn).not.toContain("xm-xbot-value-head");
    expect(drawn).toContain("average · today so far");
    expect(drawn).toContain('data-export="copy"');
    expect(drawn).toContain("xm-xbot-compare-bar");
  });
});

describe("the comparison rows", () => {
  const side = (number: number | null, unit: string): XbotComparisonSide =>
    ({ subject: null, window: null, value: { number, unit, text: `${number} ${unit}` } });

  it("names the side ahead, but no one on a tie, a missing number or mixed units", () => {
    expect(leadingSide([side(25, "%"), side(12, "%")])).toBe(0);
    expect(leadingSide([side(6.1, "GiB"), side(28.7, "GiB"), side(3.2, "GiB")])).toBe(1);
    expect(leadingSide([side(12, "%"), side(12, "%")])).toBeNull();
    expect(leadingSide([side(12, "%"), side(null, "%")])).toBeNull();
    expect(leadingSide([side(12, "%"), side(3, "GiB")])).toBeNull();
  });

  it("says the difference of two percentages in points, and leaves any other sentence as it is", () => {
    const delta = { number: 13, unit: "%", direction: "up" as const, text: "app01 is 13 % higher" };
    expect(pointsDelta(delta, [side(25, "%"), side(12, "%")])?.text).toBe("app01 is 13 points higher");
    expect(pointsDelta({ ...delta, text: "app01 is 6.3 GiB more" }, [side(12.4, "GiB"), side(6.1, "GiB")])?.text).toBe("app01 is 6.3 GiB more");
    expect(pointsDelta(null, [])).toBeNull();
  });
});

describe("the notes and warnings", () => {
  const badges = [
    { kind: "note" as const, text: "Shown: Average CPU." },
    { kind: "assumed" as const, text: "No time was given, so the last hour was used." },
    { kind: "alerts" as const, text: "2 active alerts" },
    { kind: "partial" as const, text: "Nutanix VMs are not in this answer" },
    { kind: "stale" as const, text: "Data older than 1 hour" },
  ];

  it("keeps above the data only the tags to act on and one line of caveats", () => {
    const lead = renderToStaticMarkup(createElement(BadgeLead, { badges }));
    expect(lead).toContain("2 active alerts");
    expect(lead).toContain("xm-xbot-caveats");
    expect(lead.replace(/<[^>]+>/g, "")).toContain("Nutanix VMs are not in this answer · Data older than 1 hour");
    expect(lead).not.toContain("Shown: Average CPU.");
    // one tag (the alerts): the caveats are a line of text, not tags of their own
    expect((lead.match(/data-badge="/g) || []).length).toBe(3);
    const tagOf = (kind: string) => new RegExp(`<span(?=[^>]*ant-tag)(?=[^>]*data-badge="${kind}")[^>]*>`).test(lead);
    expect(tagOf("alerts")).toBe(true);
    expect(tagOf("partial")).toBe(false);
    expect(tagOf("stale")).toBe(false);
  });

  it("puts the explanations under the data as notes", () => {
    const notes = renderToStaticMarkup(createElement(BadgeNotes, { badges }));
    expect(notes).toContain("Shown: Average CPU.");
    expect(notes).toContain("Assumed:");
    expect(notes).not.toContain("2 active alerts");
  });
});

describe("the comparison, more of it", () => {
  const side = (number: number | null): XbotComparisonSide => ({ subject: null, window: null, value: { number, unit: "GiB", text: `${number} GiB` } });

  it("ranks three sides and more from the largest, and keeps two in the question's order", () => {
    expect(sideOrder([side(12.4), side(6.1), side(28.7), side(3.2)])).toEqual([2, 0, 1, 3]);
    expect(sideOrder([side(6.1), side(28.7)])).toEqual([0, 1]);
    expect(sideOrder([side(null), side(1), side(2)])).toEqual([2, 1, 0]);
  });

  it("names a kind as the menu does when the agent sent only keys", () => {
    expect(humanKindPlatform({ platform: "vmware", platform_label: null, kind: "vm", kind_label: null })).toBe("VMware VM");
    expect(humanKindPlatform({ platform: "nutanix", platform_label: null, kind: "host", kind_label: null })).toBe("Nutanix host");
    expect(humanKindPlatform({ platform: "acme", platform_label: null, kind: "storage_pool", kind_label: null })).toBe("Acme storage pool");
    expect(humanKindPlatform({ platform: "vmware", platform_label: "VMware vSphere", kind: "vm", kind_label: "Virtual machine" }))
      .toBe("VMware vSphere Virtual machine");
  });
});

describe("the chart, its legend and its numbers", () => {
  it("names the lines without the measure every one of them shares", () => {
    expect(legendNames(["app01 · Memory active", "app02 · Memory active"])).toEqual(["app01", "app02"]);
    expect(legendNames(["app01 · CPU", "app01 · Memory"])).toEqual(["app01 · CPU", "app01 · Memory"]);
    expect(legendNames(["app01 · CPU"])).toEqual(["app01 · CPU"]);
  });

  it("names each line without what the lines share", () => {
    const two = seriesFigure([line("app01 · CPU", "%", "percent"), line("app02 · CPU", "%", "percent")], "Etc/UTC", THEME);
    expect((two.data[0] as Record<string, unknown>).name).toBe("app01");
  });

  it("tells that the data was read again as a note under the data, not as a warning above it", () => {
    const badges = [{ kind: "reloaded" as const, text: "Read again: the earlier data had expired." }];
    expect(renderToStaticMarkup(createElement(BadgeLead, { badges }))).toBe("");
    expect(renderToStaticMarkup(createElement(BadgeNotes, { badges }))).toContain("Read again: the earlier data had expired.");
  });
});

describe("the chart's legend, as XorMon's graphs have it", () => {
  it("takes avg and max of a line without its missing samples", () => {
    expect(lineStats([2, null, 4, 6, 3])).toEqual({ avg: 3.75, max: 6, min: 2, last: 3, maxIndex: 3, minIndex: 0 });
    const none = lineStats([null, null]);
    expect(Number.isNaN(none.avg) && Number.isNaN(none.max)).toBe(true);
  });

  it("keeps only the line double-clicked, and a second double click shows them all again", () => {
    expect(isolate([false, false, false], 1)).toEqual([true, false, true]);
    expect(isolate([true, false, true], 1)).toEqual([false, false, false]);
  });

  it("draws a square, the name with the unit once, and Avg/Max as XorMon's table does", () => {
    const html = renderToStaticMarkup(createElement(GraphLegend, {
      lines: [
        { name: "app01", color: "#e00", avg: 11.32, max: 12.01, min: 9.5, last: 11.3 },
        { name: "app02", color: "#00e", avg: 5.96, max: 6.7, min: 4.2, last: 6 },
      ],
      unit: "GiB", decimals: 1, hidden: [false, true], onHidden: () => undefined,
    }));
    expect(html).toContain("Name [GiB]");
    expect(html).toContain(">11.3<");
    expect(html).toContain(">6.7<");
    expect(html).toContain('aria-label="Show app02"');
    expect(html).toContain("opacity:0.4");
  });

  it("gives a single line every number of it - Avg, Max, Min, Last - with the time of the highest on hover", () => {
    const html = renderToStaticMarkup(createElement(GraphLegend, {
      lines: [{ name: "app01 · CPU", color: "#e00", avg: 25, max: 46, min: 11, last: 45, maxAt: "2026-09-24 07:00", minAt: "" }],
      unit: "%", decimals: 2, hidden: [false], onHidden: () => undefined,
    }));
    for (const head of ["Avg", "Max", "Min", "Last"]) {
      expect(html).toContain(`>${head}<`);
    }
    expect(html).toContain('title="at 2026-09-24 07:00"');
    expect(html).toContain(">46.00<");
  });
});

describe("the chart's legend links", () => {
  it("makes a line's name a link to its object's page, as XorMon's graph pages do", () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(GraphLegend, {
      lines: [
        { name: "app01", link: "/virtualization/vmware/vm?item_id=vm-1001", color: "#e00", avg: 1, max: 2, min: 0, last: 1 },
        { name: "app02", color: "#00e", avg: 1, max: 2, min: 0, last: 1 },
      ],
      unit: "GiB", decimals: 1, hidden: [false, false], onHidden: () => undefined,
    })));
    expect(html).toMatch(/<a [^>]*href="[^"]*item_id=vm-1001"[^>]*>app01<\/a>/);
    expect(html).not.toMatch(/<a [^>]*>app02<\/a>/);
  });
});

describe("the distribution's objects", () => {
  const object = (name: string, value: number | null) => ({ itemId: name, name, platform: "vmware", kind: "vm", unit: null, value, link: `/vm?${name}` });
  const objects = [object("a", 12), object("b", 77), object("c", null), object("d", 20), object("e", 64)];

  it("names the three highest objects, highest first, and none without a value", () => {
    expect(topObjects(objects, 3).map((one) => one.name)).toEqual(["b", "e", "d"]);
  });

  it("lists the objects of a range by its own edges: the upper one only when the range includes it", () => {
    expect(objectsInBar(objects, { lower: 0, upper: 20, upperInclusive: false }).map((one) => one.name)).toEqual(["a"]);
    expect(objectsInBar(objects, { lower: 0, upper: 20, upperInclusive: true }).map((one) => one.name)).toEqual(["d", "a"]);
    expect(objectsInBar(objects, { lower: 60, upper: 80, upperInclusive: false }).map((one) => one.name)).toEqual(["b", "e"]);
  });
});

describe("the relations", () => {
  const node = (kind: string, platform = "vmware") => ({
    id: kind, label: kind, kind, kind_label: null, platform, platform_label: null, item_id: null, link: null, asked: false, muted: false,
  });

  it("gives each kind of object its own icon and a plain dot to anything else", () => {
    expect(kindIcon("vm")).not.toBe(kindIcon("esxi"));
    expect(kindIcon("cluster")).not.toBe(kindIcon("datastore"));
    expect(kindIcon("esxi")).toBe(kindIcon("host"));
    expect(kindIcon("something")).toBe(kindIcon(null));
  });

  it("says a platform every node shares once, and none when they differ", () => {
    expect(sharedPlatform([node("vm"), node("esxi"), node("datastore")])).toBe("VMware");
    expect(sharedPlatform([node("vm"), node("host", "nutanix")])).toBe("");
  });
});

describe("the question back", () => {
  const question = (allBlocks as unknown as XbotMessage).blocks.find((block) => block.type === "question") as Parameters<typeof QuestionBlock>[0]["block"];

  it("reads an option's kind and platform in the menu's words, and finds what every option shares", () => {
    expect(optionWords("app03 · vm · vmware · cluster-a")).toEqual({ name: "app03", details: ["VMware VM", "cluster-a"] });
    expect(optionWords("db01 · lpar · power · p10")).toEqual({ name: "db01", details: ["IBM Power LPAR", "p10"] });
    expect(optionWords("Last hour")).toEqual({ name: "Last hour", details: [] });
    const words = ["app03 · vm · vmware · cluster-a", "app03 · vm · vmware · cluster-b"].map(optionWords);
    expect([...sharedDetails(words)]).toEqual(["VMware VM"]);
  });

  it("says what was chosen without what every option shares, and the person's own words in quotes", () => {
    expect(chosenText(question.config, { question_id: "q_1", option_id: "o_5", free_text: null })).toBe("app03 · cluster-b");
    expect(chosenText(question.config, { question_id: "q_1", option_id: null, free_text: "the new one" })).toBe("\u201cthe new one\u201d");
  });

  it("draws the options as rows, hides own words behind Something else, and says when it is closed", () => {
    const draw = (onAnswer?: () => void) => renderToStaticMarkup(createElement(QuestionBlock, { block: question, host: { threadId: "t", onAnswer } }));
    const open = draw(() => undefined);
    expect(open).toContain("xm-xbot-question-row");
    expect(open).toContain("Something else");
    expect(open).not.toContain("<input");
    expect(open).not.toContain(QUESTION_CLOSED_TEXT);
    expect(draw()).toContain(QUESTION_CLOSED_TEXT);
  });
});

describe("the answer that is not one", () => {
  it("says a stop as its head and reason, with advice when it was too big, and Try again unless replaced", () => {
    const timeout = endingNotice("cancelled", null, { reason: "timeout" } as never, false);
    expect(timeout).toMatchObject({ head: "Stopped", text: "The answer took too long.", hint: ASK_SMALLER_TEXT, retry: true, stopped: true });
    expect(endingNotice("cancelled", null, { reason: "replaced" } as never, false)).toMatchObject({ hint: "", retry: false });
    expect(endingNotice("error", { code: "ng_unavailable", message: "XorMon did not answer in time." }, null, false))
      .toMatchObject({ tone: "error", head: "The answer failed", text: "XorMon did not answer in time.", retry: true });
    expect(endingNotice("done", null, null, true)).toMatchObject({ tone: "nothing-found", head: "Nothing found" });
    expect(endingNotice("done", null, null, false)).toBeNull();
  });

  it("puts the head on its own line and drops the refusal's own opening under it", () => {
    expect(toneBody("cannot-answer", "I could not answer this question: the data is not there.")).toBe("The data is not there.");
    // without a reason after a colon the refusal says it plainly and is kept whole
    expect(toneBody("cannot-answer", "I could not answer this.")).toBe("I could not answer this.");
    expect(toneBody("nothing-found", "No rows for Storage.")).toBe("No rows for Storage.");
    const html = renderToStaticMarkup(createElement(TonedMarkdown, { markdown: "No rows for Storage.", tone: "nothing-found" }));
    expect(html).toContain('<div class="xm-xbot-callout-head">Nothing found</div>');
    expect(html).not.toContain("Nothing found:");
  });

  it("offers Try again only with somewhere to send it, and finds the question it asks again", () => {
    const failed = { ...(allBlocks as unknown as XbotMessage), blocks: [], state: "error", error: { code: "ng_unavailable", message: "No answer." } } as XbotMessage;
    const draw = (onRetry?: () => void) => renderToStaticMarkup(createElement(XbotAnswer, { message: failed, onRetry }));
    expect(draw(() => undefined)).toContain("Try again");
    expect(draw()).not.toContain("Try again");
    const items = [{ key: "u1", role: "user", content: " list all volumes " }, { key: "a1", role: "assistant", content: "" }] as never;
    expect(askedBefore(items, "a1")).toEqual({ outgoing: { text: "list all volumes" }, shown: "list all volumes" });
    expect(askedBefore(items, "u1")).toBeNull();
    // a line sent in this visit goes again as it went: its picked objects and the question it answered
    const answered = { question_id: "q_1", option_id: "o_5", free_text: null };
    const sent = [{ key: "u2", role: "user", content: "app03 · cluster-b", sent: { text: "", answerTo: answered } }, { key: "a2", role: "assistant", content: "" }] as never;
    expect(askedBefore(sent, "a2")).toEqual({ outgoing: { text: "", answerTo: answered }, shown: "app03 · cluster-b" });
    // the draft it was sent from goes back with it, so a refusal of the retry can offer the picks again
    const draft = { message: "cpu of app02", bindings: [{ range: { start: 7, end: 12 }, text: "app02" }] };
    const picked = [{ key: "u3", role: "user", content: "cpu of app02", sent: { text: "cpu of app02" }, draft },
      { key: "a3", role: "assistant", content: "" }] as never;
    expect(askedBefore(picked, "a3")?.draft).toBe(draft);
  });

  it("leaves out the empty table under a card that says nothing was found", () => {
    const empty = { id: "t", type: "table", state: "ready", title: "0 objects", fallback_text: "", claim_ids: [], badges: [], error: null,
      config: { columns: [], rows_inline: [], offset: 0, data_ref: null, total_rows: 0, order: null, status_palette: null, collapsed: false, window: null } };
    const text = (tone: string | null) => ({ id: "x", type: "text", state: "ready", title: null, fallback_text: "", claim_ids: [], badges: [],
      error: null, tone, config: { markdown: "No rows.", citations: [] } });
    const claims = new Map() as never;
    expect(shownBlocks([text("nothing_found"), empty] as never, claims).map((block) => block.id)).toEqual(["x"]);
    expect(shownBlocks([text(null), empty] as never, claims).map((block) => block.id)).toEqual(["x", "t"]);
  });
});

describe("the wait", () => {
  const phase = (kind: string, note = "") => ({ event: "status", phase: kind, note, tool: null }) as never;

  it("keeps the steps said, each once in a row, and lists the last few with the step now last", () => {
    expect(withStep(undefined, "Reading the question…")).toEqual(["Reading the question…"]);
    expect(withStep(["a"], "a")).toEqual(["a"]);
    expect(withStep(["a", "b"], "a")).toEqual(["a", "b", "a"]);
    const progress = { outcome: "running", phase: phase("waiting_ng", "Reading CPU"), cancelled: null, lastSeq: 1, steps: ["one", "two", "three", "Reading CPU"] } as const;
    expect(shownSteps(progress as never)).toEqual(["two", "three", "Reading CPU"]);
    expect(shownSteps(progress as never)).toHaveLength(STEPS_SHOWN);
    expect(shownSteps(null)).toEqual(["Working on it…"]);
  });

  it("says who is slow: the product, named as the steps name it, while it is asked for data; the answer otherwise", () => {
    expect(slowText(phase("waiting_ng"))).toBe(`${Label.XORMON_NG} is taking longer than usual.`);
    expect(slowText(phase("composing"))).toBe("Big questions can take a minute.");
  });

  it("lists the steps with ticks and, after half a minute, says how to stop", () => {
    const progress = { outcome: "running", phase: phase("composing"), cancelled: null, lastSeq: 1, steps: ["Found app01", "Putting the answer together…"] };
    const draw = (ago: number) => renderToStaticMarkup(createElement(XbotProgressBar, { progress: progress as never, since: Date.now() - ago }));
    const slow = draw(35_000);
    expect(slow).toContain('class="is-done"');
    expect(slow).toContain("Big questions can take a minute.");
    expect(slow).toContain(STOP_HINT);
    expect(draw(2_000)).not.toContain(STOP_HINT);
    expect(draw(2_000)).not.toContain("Big questions");
  });

  it("draws a coming block in its own shape, an unknown one as lines of text", () => {
    const shape = (type: string) => renderToStaticMarkup(createElement(PendingShape, { type }));
    expect(shape("table")).toContain('data-shape="table"');
    expect(shape("value")).toContain("is-number");
    expect(shape("someday")).toContain('data-shape="text"');
  });
});

describe("the whole answer", () => {
  const all = allBlocks as unknown as XbotMessage;

  it("folds the parts with data after the first three, never a text or a question", () => {
    const folded = foldingBlocks(all.blocks);
    const types = all.blocks.filter((block) => folded?.has(block.id)).map((block) => block.type);
    expect(types).toEqual(["timeseries", "distribution", "relations"]);
    expect(foldingBlocks(all.blocks.slice(0, PARTS_SHOWN))).toBeNull();
  });

  it("says a window every part shares once, and only when two parts or more have it", () => {
    expect(answerWindow(all.blocks)?.label).toBe("today so far");
    expect(answerWindow(all.blocks.filter((block) => block.type === "value"))).toBeNull();
    expect(unsaid("today so far", "today so far")).toBe("");
    expect(unsaid("last week", "today so far")).toBe("last week");
    expect(unsaid("today so far", null)).toBe("today so far");
  });

  it("moves the parts' note that the window was assumed to the top line, and leaves other notes", () => {
    const { blocks, notes } = withoutWindowNotes(all.blocks, "today so far");
    expect(notes).toEqual(["No time was given, so today so far was used."]);
    expect(blocks.flatMap((block) => block.badges).some((badge) => badge.kind === "assumed")).toBe(false);
    expect(blocks.flatMap((block) => block.badges).length).toBe(all.blocks.flatMap((block) => block.badges).length - 1);
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(XbotAnswer, { message: all })));
    expect(html).toContain('title="No time was given, so today so far was used."');
    expect(html).not.toContain("Assumed:");
  });

  it("says what the thread carries in plain words", () => {
    expect(standingWords("Carrying: app01 · CPU · today so far")).toBe("Next questions continue with: app01 · CPU · today so far");
    expect(standingWords("Something else")).toBe("Something else");
  });

  it("draws the folded parts as cards with their sentence, the window on top, and all of it enlarged", () => {
    const draw = (wide = false) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(XbotAnswer, { message: all, wide })));
    const drawn = draw();
    expect(drawn.match(/is-folded/g)).toHaveLength(3);
    expect(drawn).toContain("xm-xbot-answer-window");
    expect(drawn).toContain("Next questions continue with:");
    expect(drawn).toContain("Show chart");
    expect(drawn).not.toContain("Carrying:");
    expect(draw(true)).not.toContain("is-folded");
  });
});

describe("an answer to a question that never reached the service", () => {
  it("leaves the question the newest answer again, so it can be answered again", () => {
    const question = { key: "a1", role: "assistant", content: "", message: { blocks: [] } };
    const items = [question, { key: "u2", role: "user", content: "app03 · cluster-b" }, { key: "p", role: "assistant", content: "", pending: true }] as never;
    const left = withoutAnswerLine(items, "p");
    expect((left as { key: string }[]).map((item) => item.key)).toEqual(["a1", "p"]);
    // once the pending line settles as a refusal, the question is the newest answer again
    const settled = [question, { key: "e", role: "error", content: "Xbot is not available." }] as never;
    expect(lastAnswerKey(settled)).toBe("a1");
    // a line that is not the person's is never taken (counter-example)
    expect(withoutAnswerLine([question, { key: "p", role: "assistant", content: "", pending: true }] as never, "p")).toHaveLength(2);
  });
});

describe("the chart's value axis", () => {
  it("never writes a tick below 1 as \"500m\" under a stepped unit, and lets a percentage go over 100", () => {
    expect(axisTickFormat(false, 1024 ** 3, 1.5)).toBe(TICK_FORMAT_PLAIN);
    expect(axisTickFormat(false, 1, 0.3)).toBe(TICK_FORMAT_PLAIN);
    expect(axisTickFormat(false, 1, 12000)).toBe(TICK_FORMAT_SI);
    expect(axisTickFormat(true, 1, 12000)).toBe(TICK_FORMAT_PLAIN);
    const over = seriesFigure([{ ...line("app01", "%", "percent"), points: [[1790200800000, 120], [1790204400000, 250]] }], "Etc/UTC", THEME);
    expect(over.layout.yaxis?.range).toBeUndefined();
    const under = seriesFigure([line("app01", "%", "percent")], "Etc/UTC", THEME);
    expect(under.layout.yaxis?.range).toEqual([0, 101]);
  });

  it("writes an axis of tiny counts in SI, never every tick as \"0\"", () => {
    // counter-example: five plain decimals write 0.0002, 0.0004 … as "0"
    expect(axisTickFormat(false, 1, 0.0005)).toBe(TICK_FORMAT_SI);
    expect(axisTickFormat(false, 1, 0.0009999)).toBe(TICK_FORMAT_SI);
    // an empty axis, a percentage, a stepped unit and values from 0.001 up stay plain
    expect(axisTickFormat(false, 1, 0)).toBe(TICK_FORMAT_PLAIN);
    expect(axisTickFormat(true, 1, 0.0005)).toBe(TICK_FORMAT_PLAIN);
    expect(axisTickFormat(false, 1024, 0.0005)).toBe(TICK_FORMAT_PLAIN);
    expect(axisTickFormat(false, 1, 0.001)).toBe(TICK_FORMAT_PLAIN);
    const tiny = seriesFigure([{ ...line("disk", "s", null), points: [[1790200800000, 0.0002], [1790204400000, 0.0004]] }], "Etc/UTC", THEME);
    expect(tiny.layout.yaxis?.tickformat).toBe(TICK_FORMAT_SI);
  });

  it("does not cut off a percentage below 0 (a change can fall)", () => {
    const change = seriesFigure([{ ...line("app01", "%", "percent"), points: [[1790200800000, -40], [1790204400000, 25]] }], "Etc/UTC", THEME);
    expect(change.layout.yaxis?.range).toBeUndefined();
    // counter-example: within 0-100 the axis stays fixed
    const within = seriesFigure([{ ...line("app01", "%", "percent"), points: [[1790200800000, 0], [1790204400000, 25]] }], "Etc/UTC", THEME);
    expect(within.layout.yaxis?.range).toEqual([0, 101]);
  });
});
