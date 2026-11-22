import { XbotMeasureLabel, XbotMessage, XbotTimeseriesBlock } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { seriesReadKey, TimeseriesBlock } from "../agent/blocks/TimeseriesBlock";
import type { PlotSeries } from "../agent/charts/chartLook";
import { ChartTheme, graphHover, HOVER_TIME_FORMAT, hoverWords, pointText, seriesFigure } from "../agent/charts/chartLook";
import { measureNumberText, numberText, precisionOf } from "../agent/format";

// The chart itself needs a browser; the stand-in reports each series' unit and precision instead.
vi.mock("../agent/charts/plot", async () => {
  const { createElement: h } = await import("react");
  return {
    SeriesPlot: ({ series }: { series: { label: string; unit: string | null; precision?: number | null; unitKey?: string | null; hidden?: boolean }[] }) =>
      h("div", {
        className: "stand-in-series",
        "data-drawn": series.map((one) => `${one.unitKey ?? "no key"}${one.hidden ? " hidden" : ""}`).join(" | "),
      }, series
        .map((one) => `${one.label} [${one.unit ?? "no unit"}, ${typeof one.precision === "number" ? `${one.precision} decimals` : "no precision"}]`)
        .join(" | ")),
    chartImage: () => Promise.resolve(null),
  };
});

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../agent");
const MESSAGE = allBlocks as unknown as XbotMessage;
const SERIES = MESSAGE.blocks.find((block) => block.type === "timeseries") as XbotTimeseriesBlock;

/** One line of the bubble as Plotly writes it from the template: the name and the value filled in, tags gone. */
function bubbleLine(name: string, valueText: string): string {
  const filled = graphHover(name, "#123456").replace("%{customdata}", valueText);
  let out = "";
  let inTag = false;
  for (const char of filled.replace("<extra></extra>", "")) {
    if (char === "<") {
      inTag = true;
    } else if (char === ">") {
      inTag = false;
    } else if (!inTag) {
      out += char;
    }
  }
  return out.replace(/ /g, " ").trim();
}

function measure(precision?: unknown): XbotMeasureLabel {
  const base: XbotMeasureLabel = { ref: "m_3", label: "CPU", key: "cpu_usage_percent", unit: "%", unit_key: "percent" };
  return (precision === undefined ? base : { ...base, precision }) as XbotMeasureLabel;
}

describe("a line of the hover bubble", () => {
  it("is the series' name and its value on one line, the unit once", () => {
    expect(bubbleLine("k8s-node-001.cluster.local", pointText(36.36, "%", 1))).toBe("k8s-node-001.cluster.local: 36.4 %");
  });

  it("never repeats the time the bubble opens with, nor the axis' own unit (counter-example: the old template did both)", () => {
    const template = graphHover("app01", "#123456");
    expect(template).not.toContain("%{x");
    expect(template).not.toContain("%{y");
    expect(template).toContain("<extra></extra>");
    // the line's name in its own colour, as on XorMon's graph pages
    expect(template).toContain("color: #123456");
    const old = "%{x|%-d %b %H:%M}<br><b>%{y}</b> %<extra>%{fullData.name}</extra>";
    expect(old).toContain("%{x");
    expect(old).toContain("%{y}");
  });

  it("says the time once, at the top of the bubble", () => {
    expect(HOVER_TIME_FORMAT).toBe("%-d %b %H:%M");
    // the chart module draws what seriesFigure makes of the lines
    const plot = readFileSync(path.join(CODE, "charts", "plot.tsx"), "utf8");
    expect(plot).toContain("seriesFigure(series, timezone, theme)");
    const figure = seriesFigure([line("k8s-node-001", [36.36], { unit: "%", unitKey: "percent", precision: 1 })], "Etc/UTC", THEME);
    const drawn = figure.data[0] as Record<string, unknown>;
    expect(drawn.hovertemplate).toBe(graphHover("k8s-node-001", (drawn.line as { color: string }).color));
    expect(figure.layout.xaxis?.hoverformat).toBe(HOVER_TIME_FORMAT);
    expect(figure.layout.hovermode).toBe("x");
    expect((figure.data[0] as Record<string, unknown>).customdata).toEqual(["36.4 %"]);
    const look = readFileSync(path.join(CODE, "charts", "chartLook.ts"), "utf8");
    expect(look).toContain("customdata: one.points.map((point) => hoverWords(pointText(point[1], one.unit, one.precision, one.unitKey)))");
  });
});

describe("the value of a point", () => {
  it("has the decimals NG shows the measure with, when the measure carries them", () => {
    expect(pointText(36.36, "%", 1)).toBe("36.4 %");
    expect(pointText(36.36, "%", 0)).toBe("36 %");
    expect(pointText(36, "%", 2)).toBe("36.00 %");
    expect(pointText(1234.5, "GiB", 1)).toBe("1,234.5 GiB");
  });

  it("is rounded as today when the measure carries no precision (counter-example)", () => {
    expect(pointText(36.36, "%", null)).toBe(`${numberText(36.36)} %`);
    expect(pointText(36.36, "%")).toBe("36.36 %");
    expect(pointText(0.01234, "s", undefined)).toBe("0.0123 s");
  });

  it("says a unit only when there is one, and nothing for a missing sample", () => {
    expect(pointText(12, null, 1)).toBe("12.0");
    expect(pointText(12, "  ", 1)).toBe("12.0");
    expect(pointText(null, "%", 1)).toBe("");
    expect(pointText(Number.NaN, "%", 1)).toBe("");
  });
});

describe("the precision a measure carries", () => {
  it("is a whole number of decimals from 0 to 20", () => {
    expect(precisionOf(measure(1))).toBe(1);
    expect(precisionOf(measure(0))).toBe(0);
    expect(precisionOf(measure(20))).toBe(20);
  });

  it("is none for anything else, never a guess (counter-examples)", () => {
    expect(precisionOf(measure())).toBeNull();
    expect(precisionOf(measure(null))).toBeNull();
    expect(precisionOf(measure(1.5))).toBeNull();
    expect(precisionOf(measure(-1))).toBeNull();
    expect(precisionOf(measure(21))).toBeNull();
    expect(precisionOf(measure("1"))).toBeNull();
    expect(precisionOf(null)).toBeNull();
    expect(measureNumberText(36.36, 1.5)).toBe(numberText(36.36));
  });

  it("goes from the block's measure to the chart; a measure without it gives none", () => {
    const withPrecision: XbotTimeseriesBlock = {
      ...SERIES,
      config: { ...SERIES.config, series: SERIES.config.series.map((one) => ({ ...one, measure: measure(1) })) },
    };
    const said = renderToStaticMarkup(createElement(TimeseriesBlock, { block: withPrecision, host: { threadId: MESSAGE.thread_id } }));
    expect(said).toContain("app01 · CPU [%, 1 decimals]");
    const plain = renderToStaticMarkup(createElement(TimeseriesBlock, { block: SERIES, host: { threadId: MESSAGE.thread_id } }));
    expect(plain).toContain("app01 · CPU [%, no precision]");
  });
});

const THEME: ChartTheme = { ink: "ink", paper: "paper", grid: "grid", tip: "tip", tipEdge: "tip-edge" };
const HOUR = 3600000;
const T0 = 1790200000000;

function line(label: string, values: (number | null)[], over: Partial<PlotSeries> = {}): PlotSeries {
  return { label, unit: "B", unitKey: "bytes", precision: null, points: values.map((value, at) => [T0 + at * HOUR, value]), ...over };
}

/** What Plotly is handed for one trace, read as plain data. */
function trace(series: PlotSeries[], index: number): Record<string, unknown> {
  return seriesFigure(series, "Etc/UTC", THEME).data[index];
}

describe("a chart of bytes", () => {
  const MEMORY = [line("esxi-04", [84083031528, 125285646336]), line("esxi-05", [1073741824, null])];

  it("draws every series in one unit of the axis, chosen from the largest value of all of them", () => {
    const figure = seriesFigure(MEMORY, "Etc/UTC", THEME);
    // the unit is the axis' title, as on XorMon's graphs
    expect(figure.layout.yaxis?.title).toEqual({ text: "GiB", standoff: 10 });
    expect(trace(MEMORY, 0).y).toEqual([84083031528 / 1024 ** 3, 125285646336 / 1024 ** 3]);
    // a series of smaller values is drawn in the same unit, and a missing sample stays a gap
    expect(trace(MEMORY, 1).y).toEqual([1, null]);
  });

  it("says each value in the bubble on NG's ladder, the unit once", () => {
    expect(trace(MEMORY, 0).customdata).toEqual(["78.3 GiB", "117 GiB"]);
    expect(trace(MEMORY, 1).customdata).toEqual(["1 GiB", ""]);
    expect(pointText(84083031528, "B", null, "bytes")).toBe("78.3 GiB");
    expect(pointText(84083031528, "B", 1, "bytes")).toBe("78.3 GiB");
  });

  it("keeps the points of the data raw: only what is drawn is scaled", () => {
    expect(MEMORY[0].points.map((point) => point[1])).toEqual([84083031528, 125285646336]);
  });

  it("never lets Plotly write its own B for billions", () => {
    const figure = seriesFigure(MEMORY, "Etc/UTC", THEME);
    // already stepped into GiB the axis is written plain (".5~f"), never "500m"; Plotly's "B" for billions never shows
    expect(figure.layout.yaxis?.tickformat).toBe(".5~f");
  });

  it("leaves a chart in percent as it was (counter-example)", () => {
    const cpu = [line("app01", [36.36, 41], { unit: "%", unitKey: "percent", precision: 1 })];
    expect(seriesFigure(cpu, "Etc/UTC", THEME).layout.yaxis?.title).toEqual({ text: "percent", standoff: 10 });
    expect(trace(cpu, 0).y).toEqual([36.36, 41]);
    expect(trace(cpu, 0).customdata).toEqual(["36.4 %", "41.0 %"]);
  });

  it("draws bytes without NG's key as they come, never guessed from the printed unit (counter-example)", () => {
    const plain = [line("x", [84083031528], { unitKey: null })];
    expect(seriesFigure(plain, "Etc/UTC", THEME).layout.yaxis?.title).toEqual({ text: "B", standoff: 10 });
    expect(trace(plain, 0).y).toEqual([84083031528]);
  });

  it("gives an axis of series in different units no unit of its own", () => {
    const mixed = [line("a", [1024]), line("b", [40], { unit: "%", unitKey: "percent" })];
    expect(seriesFigure(mixed, "Etc/UTC", THEME).layout.yaxis?.title).toBeUndefined();
    expect(trace(mixed, 0).y).toEqual([1024]);
  });
});

describe("a chart of a link's traffic in bits", () => {
  const WAN = [
    line("WAN in", [55537509, 141539762], { unit: "b/s", unitKey: "bits_per_second" }),
    line("WAN out", [8200000, null], { unit: "b/s", unitKey: "bits_per_second" }),
  ];

  it("reads the axis and every bubble in Mb/s, never a raw count of bits", () => {
    const figure = seriesFigure(WAN, "Etc/UTC", THEME);
    expect(figure.layout.yaxis?.title).toEqual({ text: "Mb/s", standoff: 10 });
    expect(trace(WAN, 0).y).toEqual([55537509 / 1e6, 141539762 / 1e6]);
    expect(trace(WAN, 0).customdata).toEqual(["55.5 Mb/s", "142 Mb/s"]);
    expect(trace(WAN, 1).customdata).toEqual(["8.2 Mb/s", ""]);
  });

  it("gives an axis of bits and bytes together no unit of its own (counter-example)", () => {
    const mixed = [WAN[0], line("WAN bytes in", [6942188], { unit: "B/s", unitKey: "bytes_per_second" })];
    expect(seriesFigure(mixed, "Etc/UTC", THEME).layout.yaxis?.title).toBeUndefined();
  });
});

describe("a series the chart holds but does not draw", () => {
  it("stays a line of the chart, which the legend under it switches on", () => {
    const series = [line("one", [1]), line("two", [2]), line("six", [6], { hidden: true })];
    expect(trace(series, 2).name).toBe("six");
  });

  it("goes from the block to the chart with its unit key, and hidden only when the block says so", () => {
    const bytes: XbotTimeseriesBlock = {
      ...SERIES,
      config: {
        ...SERIES.config,
        series: [
          { ...SERIES.config.series[0], measure: { ...measure(), unit: "B", unit_key: "bytes" } },
          { ...SERIES.config.series[0], label: "app02 · CPU", hidden: true },
        ],
      },
    };
    const said = renderToStaticMarkup(createElement(TimeseriesBlock, { block: bytes, host: { threadId: MESSAGE.thread_id } }));
    expect(said).toContain('data-drawn="bytes | percent hidden"');
    const plain = renderToStaticMarkup(createElement(TimeseriesBlock, { block: SERIES, host: { threadId: MESSAGE.thread_id } }));
    expect(plain).toContain('data-drawn="percent"');
  });
});

describe("a line's name in the hover bubble", () => {
  it("is words only: no lines, marks or values of its own from a monitored object's name", () => {
    const template = graphHover("x</b><br><b>CPU: %{y}", "#123456");
    expect(template).not.toContain("<br>");
    expect(template).not.toContain("%{y}");
    expect(template).toContain("x&lt;/b&gt;&lt;br&gt;&lt;b&gt;CPU: %&#123;y}");
    // the value still comes from the point
    expect(template).toContain("%{customdata}");
    expect(hoverWords("SIM - compellent & co")).toBe("SIM - compellent &amp; co");
  });

  it("says a point's value as words too: a unit from the measure adds no line or value of its own", () => {
    const odd = line("app01", [12], { unit: "</b><br>%{y}", unitKey: null, precision: 0 });
    const value = trace([odd], 0).customdata as string[];
    // counter-example: the unit as it came, which Plotly would read as a new line and a filled-in value
    expect(value[0]).not.toContain("<br>");
    expect(value[0]).not.toContain("%{y}");
    expect(value).toEqual(["12 &lt;/b&gt;&lt;br&gt;%&#123;y}"]);
  });
});

describe("the series a chart reads its points for", () => {
  it("are the same for a freshly parsed copy, and others for another series of the same result", () => {
    const series = SERIES.config.series;
    const withRef = series.map((one) => ({
      ...one, data_ref: { ref: "r_9", kind: "points" as const, total: 40, series_index: 0, page_size: 100, state: "present" as const },
    }));
    // the answer settling: the same series parsed anew, no new reading
    expect(seriesReadKey(JSON.parse(JSON.stringify(withRef)))).toBe(seriesReadKey(withRef));
    // counter-examples: the ref alone said these were the same, and the points read for one were drawn for the other
    const otherIndex = withRef.map((one) => ({ ...one, data_ref: { ...one.data_ref, series_index: 1 } }));
    expect(seriesReadKey(otherIndex)).not.toBe(seriesReadKey(withRef));
    const longer = withRef.map((one) => ({ ...one, data_ref: { ...one.data_ref, total: 80 } }));
    expect(seriesReadKey(longer)).not.toBe(seriesReadKey(withRef));
  });
});
