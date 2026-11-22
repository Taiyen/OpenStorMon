import { XbotSeries, XbotTimeseriesBlock } from "@dto/pyxbot-agent.dto";
import type { PlotlyHTMLElement } from "plotly.js";
import { FC, useCallback, useMemo, useRef, useState } from "react";
import { chartImage, PlotSeries, SeriesPlot } from "../charts/plot";
import { seriesExport } from "../exportData";
import { XbotExportBar } from "../ExportBar";
import { numberText, precisionOf } from "../format";
import { XbotBlockProps } from "../host";
import { PointsRead, readAllPoints, useReadWhile } from "../pages";

function hasMore(series: XbotSeries): boolean {
  const inline = Array.isArray(series.points_inline) ? series.points_inline.length : 0;
  return Boolean(series.data_ref) && series.data_ref.total > inline;
}

/**
 * What the chart reads its series from: each one's stored result, its place in it and its length. The same series
 * in a freshly parsed copy (the answer settling) give the same key; another series at the same place does not.
 */
export function seriesReadKey(series: readonly XbotSeries[]): string {
  return series.map((one) => {
    const ref = one.data_ref;
    return ref ? `${ref.ref}:${ref.series_index ?? ""}:${ref.total}` : "";
  }).join("|");
}

/** Points read in, by the series' place, together with the key of the series they were read for. */
interface ReadPoints {
  key: string;
  byIndex: Readonly<Record<number, PointsRead>>;
}

const NOTHING_READ: Readonly<Record<number, PointsRead>> = {};

// Draws inline points immediately; a series with more behind its data ref is read in full and redrawn.
export const TimeseriesBlock: FC<XbotBlockProps<XbotTimeseriesBlock>> = ({ block, host }) => {
  const config = block.config;
  const series = useMemo(() => (Array.isArray(config.series) ? config.series : []), [config.series]);
  const { loadPage, threadId } = host;
  const seriesKey = seriesReadKey(series);
  const [kept, setKept] = useState<ReadPoints>({ key: seriesKey, byIndex: NOTHING_READ });
  // points read for other series are never drawn at these places, nor exported under these names
  const read = kept.key === seriesKey ? kept.byIndex : NOTHING_READ;
  const chart = useRef<PlotlyHTMLElement | null>(null);
  // The file takes every point of every series: those the chart has read already, the rest read then.
  const collect = useCallback(
    (signal: AbortSignal) => seriesExport(block, { threadId, loadPage }, read, { signal }),
    [block, threadId, loadPage, read],
  );
  const picture = useCallback(() => chartImage(chart.current), []);

  // read again only when the series behind the chart change, not when the same series come in a new message (the
  // answer settling hands the block a freshly parsed copy of what it already has)
  useReadWhile(Boolean(loadPage) && series.some(hasMore), seriesKey, (signal) => {
    if (!loadPage) {
      return;
    }
    const key = seriesKey;
    const keep = (index: number, got: PointsRead) => setKept((was) => ({
      key,
      byIndex: { ...(was.key === key ? was.byIndex : NOTHING_READ), [index]: got },
    }));
    series.forEach((one, index) => {
      if (!hasMore(one)) {
        return;
      }
      void readAllPoints(threadId, one.data_ref, loadPage, signal).then(
        (got) => {
          if (!signal.aborted) {
            keep(index, got);
          }
        },
        () => {
          if (!signal.aborted) {
            keep(index, { points: [], complete: false, problem: "The rest of the series could not be read." });
          }
        },
      );
    });
  });

  const drawn: PlotSeries[] = series.map((one, index) => {
    const inline = Array.isArray(one.points_inline) ? one.points_inline : [];
    const full = read[index];
    return {
      label: one.label,
      unit: one.measure?.unit ?? null,
      unitKey: one.measure?.unit_key ?? null,
      precision: precisionOf(one.measure),
      points: (full?.points.length ?? -1) >= inline.length ? full.points : inline,
      hidden: one.hidden === true,
      link: one.subject?.link ?? null,
    };
  });
  const notes = series.map((one, index) => {
    if (!hasMore(one)) {
      return "";
    }
    const inline = Array.isArray(one.points_inline) ? one.points_inline.length : 0;
    const full = read[index];
    const whole = `${numberText(inline)} of ${numberText(one.data_ref.total)} points`;
    if (full) {
      return full.problem ? `${one.label}: ${full.problem}` : "";
    }
    return loadPage ? `${one.label}: drawing the first ${whole}; the rest is on its way.` : `${one.label}: showing the first ${whole}.`;
  }).filter(Boolean);

  return <div className="xm-xbot-series">
    {/* the numbers (avg, max, min, last) are in the legend's table under the plot (charts/GraphLegend.tsx) */}
    <SeriesPlot series={drawn} timezone={config.window?.timezone ?? null} chartRef={chart} wide={host.wide} onOpenLink={host.onOpenLink} />
    {notes.map((note) => <div key={note} className="xm-xbot-muted">{note}</div>)}
    <XbotExportBar collect={collect} name={block.title || series[0]?.label || "chart"} png={picture} />
  </div>;
};
