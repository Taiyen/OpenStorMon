import { Color } from "@const/color.constants";
import { XbotPoint } from "@dto/pyxbot-agent.dto";
import type { GlobalToken } from "antd";
import type { Config, Data, Layout, PlotRelayoutEvent } from "plotly.js";
import { AmountStep, amountStep, amountText, isFiniteNumber, wallClock } from "../format";

// Chart look/hover logic kept apart from Plotly so it's testable without a browser.
// Colors come from Ant Design tokens (not left transparent) so a saved chart image still reads on any page.

export interface ChartTheme {
  /** Text, ticks and the hover bubble's words. */
  ink: string;
  /** The chart's ground: the block's own. */
  paper: string;
  grid: string;
  /** The hover bubble's ground and edge. */
  tip: string;
  tipEdge: string;
}

export type ChartTokens = Pick<
  GlobalToken, "colorText" | "colorBgContainer" | "colorBorderSecondary" | "colorBgElevated" | "colorBorder"
>;

export function chartTheme(token: ChartTokens): ChartTheme {
  return {
    ink: token.colorText,
    paper: token.colorBgContainer,
    grid: token.colorBorderSecondary,
    tip: token.colorBgElevated,
    tipEdge: token.colorBorder,
  };
}

// Shown once at the top of the hover bubble ("25 Sep 13:35"); lines below never repeat it.
export const HOVER_TIME_FORMAT = "%-d %b %H:%M";

// "36.4 %", "78.3 GiB" / "55.5 Mb/s" for bytes and bits on NG's ladder, "" for a missing sample.
export function pointText(
  value: number | null | undefined,
  unit: string | null | undefined,
  precision?: number | null,
  unitKey?: string | null,
): string {
  // amountText says nothing ("") for a missing sample
  return amountText(value ?? Number.NaN, unitKey, unit, precision).text;
}

export interface PlotSeries {
  label: string;
  unit: string | null;
  points: XbotPoint[];
  precision?: number | null;
  unitKey?: string | null;
  // Line is included but starts switched off in the legend.
  hidden?: boolean;
  /** The page of the line's object in XorMon, for its name in the legend; absent when there is none. */
  link?: string | null;
}

// Bytes and bits share one axis unit sized to the largest value; other units keep their own numbers.
export function seriesAxis(series: readonly PlotSeries[]): AmountStep {
  const keys = [...new Set(series.map((one) => one.unitKey || ""))];
  const step = keys.length === 1 ? amountStep(axisHighest(series, (value) => value), keys[0]) : null;
  if (step) {
    return step;
  }
  const units = [...new Set(series.map((one) => (one.unit || "").trim()))];
  return { divisor: 1, unit: units.length === 1 ? units[0] : "" };
}

export interface SeriesFigure {
  data: Partial<Data>[];
  layout: Pick<Partial<Layout>, "hovermode" | "xaxis" | "yaxis">;
}

/** The time axis of XorMon's graphs: hours of a day, weekdays of a week, days of a month (GraphTypes.tsx). */
export const TICK_FORMAT_STOPS: Partial<Layout["xaxis"]>["tickformatstops"] = [
  { dtickrange: [null, 1000 * 60 * 59], value: "%H:%M" },
  { dtickrange: [null, 1000 * 60 * 60 * 12], value: "%H" },
  { dtickrange: [null, 1000 * 60 * 60 * 24], value: "%a" },
  { dtickrange: [null, 1000 * 60 * 60 * 24 * 14], value: "%d" },
  { dtickrange: [null, 1000 * 60 * 60 * 24 * 180], value: "%b" },
];

/** SI ticks ("5G", "10G") as XorMon's graphs write them; a percentage is written plain (0-100). */
export const TICK_FORMAT_SI = ".3~s";
export const TICK_FORMAT_PLAIN = ".5~f";

/**
 * A name as words in Plotly's hover text, which reads a little HTML and fills in %{…}: a name from a monitored
 * object ("x</b><br>CPU: 3 %", "%{y}") must not add lines or values of its own.
 */
export function hoverWords(name: string): string {
  return name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/%\{/g, "%&#123;");
}

/** One label per line in the line's own colour, as on a graph page; the time is on the axis. */
export function graphHover(name: string, color: string): string {
  return `<b style='color: ${color}'> ${hoverWords(name)}:</b> <b>%{customdata}</b><extra></extra>`;
}

/**
 * The legend's names without what every line shares: "app01 · Memory active" and "app02 · Memory active" are
 * "app01" and "app02" when the block's title already names the measure.
 */
export function legendNames(labels: readonly string[]): string[] {
  if (labels.length < 2) {
    return [...labels];
  }
  const tails = labels.map((label) => {
    const at = label.lastIndexOf(" · ");
    return at > 0 ? label.slice(at) : null;
  });
  const shared = tails[0];
  return shared && tails.every((tail) => tail === shared) ? labels.map((label) => label.slice(0, label.length - shared.length)) : [...labels];
}

/** The largest value drawn on the axis (in the axis's unit); 0 when there is none. */
export function axisHighest(series: readonly PlotSeries[], drawn: (value: number | null) => number | null): number {
  let highest = 0;
  for (const one of series) {
    for (const point of one.points) {
      const value = drawn(point[1]);
      if (isFiniteNumber(value) && Math.abs(value) > highest) {
        highest = Math.abs(value);
      }
    }
  }
  return highest;
}

/** The lowest value drawn on the axis, signed (in the axis's unit); 0 when there is none. */
export function axisLowest(series: readonly PlotSeries[], drawn: (value: number | null) => number | null): number {
  let lowest = Number.POSITIVE_INFINITY;
  for (const one of series) {
    for (const point of one.points) {
      const value = drawn(point[1]);
      if (isFiniteNumber(value) && value < lowest) {
        lowest = value;
      }
    }
  }
  return lowest === Number.POSITIVE_INFINITY ? 0 : lowest;
}

/** Below this the plain ticks (five decimals at most) would all read "0". */
const TINY_AXIS = 1e-3;

/**
 * SI ticks ("12k", "3M") only where they help: big counts in no stepped unit, and tiny ones ("200µ"), which plain
 * ticks would all write as "0". A value already stepped into its unit ("GiB") is under 1024, and SI would write a
 * tick below 1 as "500m" under a "GiB" title; such axes, and percentages, are written plain.
 */
export function axisTickFormat(percent: boolean, divisor: number, highest: number): string {
  const counts = !percent && divisor === 1;
  return counts && (highest >= 1000 || (highest > 0 && highest < TINY_AXIS)) ? TICK_FORMAT_SI : TICK_FORMAT_PLAIN;
}

// Missing samples stay gaps (never drawn as zero); underlying data points are unchanged so copy/export stays accurate.
// The lines are drawn as XorMon's own graphs do (GraphPlotUtil.ts, GraphTypes.tsx): 1 px lines without a fill,
// one hover label per line, hours on the time axis, SI ticks with the unit as the axis title, the zero line and a
// fixed 0-100 axis for a percentage.
export function seriesFigure(series: readonly PlotSeries[], timezone: string | null, theme: ChartTheme): SeriesFigure {
  const axis = seriesAxis(series);
  const names = legendNames(series.map((one) => one.label));
  const percent = axis.unit === "%";
  const drawn = (value: number | null) => (typeof value === "number" && axis.divisor !== 1 ? value / axis.divisor : value);
  const highest = axisHighest(series, drawn);
  const lowest = axisLowest(series, drawn);
  const data: Partial<Data>[] = series.map((one, index) => {
    const color = Color.getIndexColor(index);
    return {
      type: "scatter",
      mode: one.points.length < 3 ? "lines+markers" : "lines",
      name: names[index],
      x: one.points.map((point) => wallClock(point[0], timezone)),
      y: one.points.map((point) => drawn(point[1])),
      connectgaps: false,
      line: { color, width: 1 },
      // the unit comes from the measure, so it is words too, never a line or a value of its own
      customdata: one.points.map((point) => hoverWords(pointText(point[1], one.unit, one.precision, one.unitKey))),
      hovertemplate: graphHover(names[index], color),
    };
  });
  return {
    data,
    layout: {
      hovermode: "x",
      // the axes' labels stand a little off the plot, so the y axis's "0" and the time axis's "00" do not
      // meet in the corner where the two axes start
      xaxis: {
        type: "date", gridcolor: theme.grid, hoverformat: HOVER_TIME_FORMAT, tickformatstops: TICK_FORMAT_STOPS, tickmode: "auto",
        ticklabelstandoff: 4,
      },
      yaxis: {
        ticklabelstandoff: 6,
        gridcolor: theme.grid,
        zerolinecolor: theme.tipEdge,
        automargin: true,
        rangemode: "tozero",
        // a percentage on 0-100 as XorMon's graphs draw it; one that goes over 100 % or below 0 (a change, a few
        // metrics) is not cut
        range: percent && highest <= 100 && lowest >= 0 ? [0, 101] : undefined,
        tickformat: axisTickFormat(percent, axis.divisor, highest),
        title: axis.unit ? { text: percent ? "percent" : axis.unit, standoff: 10 } : undefined,
      },
    },
  };
}

// No mode bar in the chat; a "Reset zoom" button and double-click take its place.
export const CHART_CONFIG: Partial<Config> = {
  displayModeBar: false,
  displaylogo: false,
  responsive: true,
  doubleClick: "reset+autosize",
};

export const ZOOM_RESET: PlotRelayoutEvent = { "xaxis.autorange": true, "yaxis.autorange": true };

export function zoomedAfter(was: boolean, event: Readonly<PlotRelayoutEvent> | null | undefined): boolean {
  if (!event || typeof event !== "object") {
    return was;
  }
  const keys = Object.keys(event);
  if (keys.some((key) => key.startsWith("xaxis.range") || key.startsWith("yaxis.range"))) {
    return true;
  }
  if (event["xaxis.autorange"] === true || event["yaxis.autorange"] === true) {
    return false;
  }
  return was;
}
