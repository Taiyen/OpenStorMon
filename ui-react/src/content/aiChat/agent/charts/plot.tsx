import { Color } from "@const/color.constants";
import { Button, theme as antTheme } from "antd";
import type { Data, Layout, PlotlyHTMLElement, PlotRelayoutEvent } from "plotly.js";
import Plotly from "plotly.js/lib/core";
import { FC, RefObject, useCallback, useMemo, useRef, useState } from "react";
import { useResizeDetector } from "react-resize-detector";
import Plot from "src/PlotlyFactory";
import { dataUrlBlob } from "../exportData";
import { timeText } from "../format";
import { XbotOnOpenLink } from "../host";
import { CHART_CONFIG, ChartTheme, chartTheme, type PlotSeries, seriesAxis, seriesFigure, ZOOM_RESET, zoomedAfter } from "./chartLook";
import { GraphLegend, LegendLine, lineStats } from "./GraphLegend";

// Reached only from lazily loaded chart blocks, so Plotly is fetched only when an answer actually has a chart.

const HEIGHT = 240;
/** The chart in the enlarged answer, read on a monitor. */
const HEIGHT_WIDE = 420;

// The compiler does not take antTheme.useToken() for a hook, so this one is never compiled: the theme is kept by
// hand, or every render would hand Plotly a new layout and redraw the chart.
function useChartTheme(): ChartTheme {
  const { token } = antTheme.useToken();
  return useMemo(() => chartTheme(token), [token]);
}

/**
 * The chart's frame, written as XorMon's graphs do: Plotly's own font at 10 px (12 enlarged). Plotly's legend
 * stays off: XorMon's own legend, a table under the plot, takes its place.
 */
function baseLayout(theme: ChartTheme, wide = false): Partial<Layout> {
  const size = wide ? 12 : 10;
  return {
    autosize: true,
    showlegend: false,
    height: wide ? HEIGHT_WIDE : HEIGHT,
    margin: { t: 8, r: 10, b: 25, l: 8 },
    paper_bgcolor: theme.paper,
    plot_bgcolor: theme.paper,
    font: { size, color: theme.ink },
    // Keeps zoom across redraws (e.g. more series data arriving) so the "Reset zoom" button stays in sync.
    uirevision: "xbot-chart",
    hoverlabel: { bgcolor: theme.tip, bordercolor: theme.tipEdge, font: { size: size + 1, color: theme.ink }, align: "left" },
  };
}

const ChartFrame: FC<{
  data: Partial<Data>[];
  layout: Partial<Layout>;
  label: string;
  /** Handed the drawn chart, so the block can save it as a picture. */
  chartRef?: RefObject<PlotlyHTMLElement | null>;
}> = ({ data, layout, label, chartRef }) => {
  const plotEl = useRef<PlotlyHTMLElement | null>(null);
  const drawn = useCallback((el: PlotlyHTMLElement | null) => {
    plotEl.current = el;
    if (chartRef) {
      chartRef.current = el;
    }
  }, [chartRef]);
  const [zoomed, setZoomed] = useState(false);
  const onResize = useCallback(() => {
    if (plotEl.current) {
      Plotly.Plots.resize(plotEl.current);
    }
  }, []);
  const { ref } = useResizeDetector<HTMLDivElement>({
    onResize,
    skipOnMount: true,
    refreshMode: "debounce",
    refreshRate: 80,
  });
  const onRelayout = useCallback((event: Readonly<PlotRelayoutEvent>) => {
    setZoomed((was) => zoomedAfter(was, event));
  }, []);
  const resetZoom = useCallback(() => {
    if (plotEl.current) {
      void Plotly.relayout(plotEl.current, ZOOM_RESET);
    }
    setZoomed(false);
  }, []);
  return <div ref={ref} className="xm-xbot-chart">
    <div role="img" aria-label={label}>
      <Plot
        data={data}
        layout={layout}
        config={CHART_CONFIG}
        style={{ width: "100%", height: typeof layout.height === "number" ? layout.height : HEIGHT }}
        useResizeHandler
        onRelayout={onRelayout}
        onInitialized={(_, el) => drawn(el as PlotlyHTMLElement)}
        onUpdate={(_, el) => drawn(el as PlotlyHTMLElement)}
        onPurge={() => drawn(null)}
      />
    </div>
    {zoomed
      ? <Button size="small" className="xm-xbot-chart-reset" onClick={resetZoom} title="Show the whole chart again. A double click on the chart does the same.">
        Reset zoom
      </Button>
      : null}
  </div>;
};

export type { PlotSeries } from "./chartLook";

// Exported at 2x screen size so it stays sharp in a document or email; null while no chart is drawn.
export async function chartImage(el: PlotlyHTMLElement | null | undefined): Promise<Blob | null> {
  if (!el) {
    return null;
  }
  const url = await Plotly.toImage(el, { format: "png", width: null, height: null, scale: 2 });
  return dataUrlBlob(url);
}

export const SeriesPlot: FC<{
  series: PlotSeries[];
  timezone: string | null;
  chartRef?: RefObject<PlotlyHTMLElement | null>;
  /** drawn in the enlarged answer */
  wide?: boolean;
  /** Opens the page of a line's object from its name in the legend. */
  onOpenLink?: XbotOnOpenLink;
}> = ({ series, timezone, chartRef, wide: wideProp, onOpenLink }) => {
  // No default in the props themselves: the React Compiler (Babel 8) skips a component with one, and then the
  // figure below is made anew, and Plotly redraws, on every render of the answer.
  const wide = wideProp ?? false;
  const theme = useChartTheme();
  // XorMon's own legend, a table under the plot, instead of Plotly's: its squares hide and show the lines, so
  // the plot draws a line only while the legend shows it.
  const [hidden, setHidden] = useState<boolean[]>(() => series.map((one) => Boolean(one.hidden)));
  // after the hooks, so the compiler can keep the figure while its inputs stay the same
  const figure = seriesFigure(series, timezone, theme);
  const shownHidden = hidden.length === series.length ? hidden : series.map((one) => Boolean(one.hidden));
  const data = figure.data.map((trace, index) => ({ ...trace, visible: shownHidden[index] ? "legendonly" as const : true }));
  const layout: Partial<Layout> = { ...baseLayout(theme, wide), ...figure.layout };
  const lines = useMemo<LegendLine[]>(() => figure.data.map((trace, index) => {
    const stats = lineStats(((trace as { y?: (number | null)[] }).y ?? []));
    const when = (at: number) => {
      const point = series[index]?.points[at];
      return point ? timeText(point[0], timezone) : "";
    };
    return {
      name: String(trace.name ?? ""),
      link: series[index]?.link ?? null,
      color: Color.getIndexColor(index),
      avg: stats.avg, max: stats.max, min: stats.min, last: stats.last,
      maxAt: stats.maxIndex >= 0 ? when(stats.maxIndex) : "",
      minAt: stats.minIndex >= 0 ? when(stats.minIndex) : "",
    };
  }), [figure.data, series, timezone]);
  const axis = seriesAxis(series);
  // XorMon's graphs print one decimal for bytes and CPU cores, two for anything else (UnitUtil.getUnitFractionDigits)
  const keys = series.map((one) => one.unitKey || "");
  const decimals = keys.every((key) => key.startsWith("bytes") || key === "cpu_core") ? 1 : 2;
  return <>
    <ChartFrame data={data} layout={layout} label={series.map((one) => one.label).join(", ")} chartRef={chartRef} />
    {series.length > 0
      ? <GraphLegend lines={lines} unit={axis.unit} decimals={decimals} hidden={shownHidden} onHidden={setHidden} onOpenLink={onOpenLink} />
      : null}
  </>;
};
