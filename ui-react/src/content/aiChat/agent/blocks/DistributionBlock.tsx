import { XbotDistributionBlock } from "@dto/pyxbot-agent.dto";
import { FC, Fragment, ReactNode, useCallback, useMemo, useState } from "react";
import { useTheme } from "src/theme/ThemeProvider";
import { ColorUtil } from "src/util/ColorUtil";
import {
  countsLine, DistPanel, distPanels, distributionExport, DistView, heatmapBlocked, initialItems, ITEMS_READING,
  distHeadline, itemsFromRead, ItemsState, kindNoun, ObjectValue, objectsInBar, rampGradient, tileColor, topObjects, valuesModeText,
  valueText, windowRange, windowTimes,
} from "../distribution";
import { XbotExportBar } from "../ExportBar";
import { labelOrKey } from "../format";
import { XbotBlockProps, XbotOnOpenLink } from "../host";
import { readAllItems, useReadWhile } from "../pages";
import { blockNames, namedNodes } from "../markdownText";
import { NgLink, pressable, unsaid, useSaidWindow, WindowText } from "../parts";

// Bars ship with the block; the heatmap's per-object values are read once via items_data_ref as soon as it's drawn.
export const DistributionBlock: FC<XbotBlockProps<XbotDistributionBlock>> = ({ block, host }) => {
  const dataRef = block.config?.items_data_ref ?? null;
  const { loadPage, threadId, claims } = host;
  const [view, setView] = useState<DistView>("histogram");
  const [items, setItems] = useState<ItemsState>(() => initialItems(dataRef, Boolean(loadPage)));

  useReadWhile(items.state === "reading", null, (signal) => {
    if (!loadPage || !dataRef) {
      return;
    }
    const total = dataRef.total;
    void readAllItems(threadId, dataRef, loadPage, signal).then(
      (got) => {
        if (!signal.aborted) {
          setItems(itemsFromRead(got, total));
        }
      },
      () => {
        if (!signal.aborted) {
          setItems({ state: "failed", reason: "The values per object could not be read." });
        }
      },
    );
  });

  return <DistributionView
    block={block}
    items={items}
    view={view}
    onView={setView}
    perObject={valuesModeText(block, claims)}
    onOpenLink={host.onOpenLink}
  />;
};

export interface DistributionViewProps {
  block: XbotDistributionBlock;
  items: ItemsState;
  view: DistView;
  /** Without it the switch is shown but does nothing. */
  onView?: (view: DistView) => void;
  /** "average per object" - how each object's one value was made; "" when the claims do not say. */
  perObject?: string;
  /** Opens an object's page from its name or its square. */
  onOpenLink?: XbotOnOpenLink;
}

/** The block as drawn for a given view and a given state of the values per object. */
export const DistributionView: FC<DistributionViewProps> = ({ block, items, view, onView, perObject, onOpenLink }) => {
  const config = block.config;
  const histograms = useMemo(() => (Array.isArray(config?.histograms) ? config.histograms : []), [config]);
  const objects = items.state === "read" ? items.objects : null;
  // Colours follow the theme that is on, as an input (the React Compiler would memoise a lookup away).
  const dark = useTheme().theme.name === "dark";
  const said = useSaidWindow();
  const panels = useMemo(() => distPanels(histograms, objects ?? [], dark), [histograms, objects, dark]);
  const blocked = heatmapBlocked(items);
  const shown: DistView = view === "heatmap" && !blocked ? "heatmap" : "histogram";
  // The rows of the view on screen, like every other block's Copy, CSV and JSON.
  const collect = useCallback(
    () => Promise.resolve(distributionExport(block, panels, items, shown, perObject)),
    [block, panels, items, shown, perObject],
  );
  // the names the block's sentence says open their object's page (its `links`)
  const names = blockNames(block, onOpenLink);
  if (!panels.length) {
    return <div className="xm-xbot-fallback">{namedNodes(block.fallback_text, names)}</div>;
  }
  const single = panels.length === 1;
  const head = single ? panels[0].head : "Distribution across objects";
  const range = windowRange(config.window);
  const summary = (block.fallback_text || "").trim();
  const foot = <div className="xm-xbot-dist-foot">
    <XbotExportBar collect={collect} name={block.title || head} />
  </div>;
  const views = <span className="xm-xbot-dist-views" role="group" aria-label="View">
    <ViewButton on={shown === "histogram"} onClick={() => onView?.("histogram")}>histogram</ViewButton>
    <ViewButton on={shown === "heatmap"} disabled={Boolean(blocked)} title={blocked ?? undefined} onClick={() => onView?.("heatmap")}>
      heatmap
    </ViewButton>
  </span>;

  if (single) {
    // The block's title names it, one sentence says what the bars say, one quiet line says how many and when;
    // the agent's long sentence stays in Copy and the fallback.
    const panel = panels[0];
    const headline = distHeadline(panel.bars, labelOrKey(panel.histogram.kind_label, panel.histogram.kind));
    const window = unsaid(config.window?.label, said);
    const times = windowTimes(config.window);
    const quiet = [countsLine(histograms), perObject, [window, times].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
    return <div className="xm-xbot-dist" data-view={shown}>
      {/* the sentence holds for both views; the switch sits at its end, only when it can switch */}
      <div className="xm-xbot-dist-lead">
        {headline ? <div className="xm-xbot-dist-headline">{headline}</div> : <span />}
        {blocked ? null : views}
      </div>
      <div className="xm-xbot-dist-quiet">
        <span className="xm-xbot-muted">{quiet}</span>
      </div>
      <SinglePanel panel={panel} items={items} view={shown} dark={dark} onOpenLink={onOpenLink} />
      {foot}
    </div>;
  }

  // several histograms at once: each panel under its own head
  return <div className="xm-xbot-dist" data-view={shown}>
    <div className="xm-xbot-dist-head">
      <span className="xm-xbot-dist-title">{head}</span>
      {views}
    </div>
    {blocked ? <div className="xm-xbot-muted xm-xbot-dist-why">{blocked}</div> : null}
    <div className="xm-xbot-dist-counts">{countsLine(histograms)}</div>
    {config.window || perObject ? <div className="xm-xbot-dist-window">
      {perObject ? <span className="xm-xbot-dist-mode">{perObject}</span> : null}
      {config.window ? <>
        {perObject ? <span aria-hidden="true">·</span> : null}
        <WindowText window={config.window} />
      </> : null}
      {range ? <span>{`· ${range}`}</span> : null}
    </div> : null}
    {summary ? <div className="xm-xbot-dist-summary">{namedNodes(summary, names)}</div> : null}
    {panels.map((panel) => <PanelView key={panel.key} panel={panel} items={items} view={shown} dark={dark} />)}
    {foot}
  </div>;
};

/**
 * One histogram's panel: bars of percentages coloured on XorMon's heatmap scale where their
 * range falls, a click on a bar lists its objects, the squares from the highest with their pages, the three
 * highest objects as links.
 */
const SinglePanel: FC<{ panel: DistPanel; items: ItemsState; view: DistView; dark: boolean; onOpenLink?: XbotOnOpenLink }> = ({
  panel, items, view, dark, onOpenLink,
}) => {
  const [open, setOpen] = useState<string | null>(null);
  const objects = panel.objects;
  const top = topObjects(objects, 3);
  const opened = open ? panel.bars.find((bar) => bar.key === open) : undefined;
  const inBar = opened ? objectsInBar(objects, opened) : [];
  // a percentage's bar takes the heatmap's colour of where it stands; other units stay plain
  const heat = (value: number | null) => (panel.percent && value !== null ? tileColor(value, true, 0, 0, dark) : undefined);
  const missing = Math.max(0, panel.histogram.missing_count || 0);
  const fullest = Math.max(0, ...panel.bars.map((bar) => bar.count));
  const missingWidth = fullest > 0 ? Math.max(2, (missing / fullest) * 100) : 0;
  const name = (object: ObjectValue) => <NgLink path={object.link} onOpen={onOpenLink}>{object.name}</NgLink>;
  // a member's bar: against 100 for percentages, against the highest value of the panel otherwise
  const highest = Math.max(0, ...objects.map((object) => object.value ?? 0));
  const memberWidth = (value: number | null) => {
    const top = panel.percent ? 100 : highest;
    return value === null || top <= 0 ? 0 : Math.max(2, Math.min(100, (value / top) * 100));
  };
  return <div className="xm-xbot-dist-panel">
    {view === "heatmap"
      ? <HeatmapView panel={panel} items={items} dark={dark} sorted onOpenLink={onOpenLink} />
      : panel.bars.length
        ? <div className="xm-xbot-dist-bars" role="list" aria-label={`${panel.head}: objects per range`}>
          {panel.bars.map((bar) => {
            // a range can list its objects only when the values per object are here and it holds any
            const listable = objects.length > 0 && bar.count > 0;
            const toggle = listable ? () => setOpen(open === bar.key ? null : bar.key) : undefined;
            return <div
              key={bar.key}
              className={`xm-xbot-dist-bar${listable ? " is-listable" : ""}${open === bar.key ? " is-open" : ""}`}
              role="listitem"
              onClick={toggle}
              {...pressable(toggle)}
              title={listable ? `${bar.exact} · show which objects` : bar.exact}
            >
              <span className="xm-xbot-dist-range">{bar.range}</span>
              <span className="xm-xbot-dist-track" aria-hidden="true">
                <span className="xm-xbot-dist-fill" data-count={bar.count} style={{ width: `${bar.width}%`, background: heat((bar.lower + bar.upper) / 2) }} />
              </span>
              <span className="xm-xbot-dist-count">{bar.count}</span>
              <span className="xm-xbot-dist-share">{bar.share}</span>
            </div>;
          })}
          {/* the objects that sent no value close the list in grey, so the rows add up to all of them */}
          {missing > 0
            ? <div className="xm-xbot-dist-bar is-missing" role="listitem" title="Sent no value; not in any range">
              <span className="xm-xbot-dist-range">no data</span>
              <span className="xm-xbot-dist-track" aria-hidden="true">
                <span className="xm-xbot-dist-fill" data-count={missing} style={{ width: `${missingWidth}%`, background: ColorUtil.NO_DATA_COLOR }} />
              </span>
              <span className="xm-xbot-dist-count">{missing}</span>
              <span className="xm-xbot-dist-share" />
            </div>
            : null}
        </div>
        : <BarsView panel={panel} />}
    {opened && view === "histogram"
      ? <div className="xm-xbot-dist-members" role="region" aria-label={`Objects at ${opened.range}`}>
        <div className="xm-xbot-dist-members-head">
          <span>{`${opened.range} · ${inBar.length} ${kindNoun(labelOrKey(panel.histogram.kind_label, panel.histogram.kind), inBar.length)}`}</span>
          <button type="button" className="xm-xbot-dist-members-close" aria-label="Close the list" onClick={() => setOpen(null)}>×</button>
        </div>
        {/* one row an object, highest first: the name to open, a bar on the heatmap scale, the value */}
        <div className="xm-xbot-dist-members-rows">
          {inBar.map((object, at) => <div key={object.itemId || `${object.name}-${at}`} className="xm-xbot-dist-member">
            <span className="xm-xbot-dist-member-name">{name(object)}</span>
            <span className="xm-xbot-dist-member-track" aria-hidden="true">
              <span style={{ width: `${memberWidth(object.value)}%`, background: heat(object.value) }} />
            </span>
            <span className="xm-xbot-dist-member-value">{valueText(object.value, panel.scale)}</span>
          </div>)}
        </div>
      </div>
      : null}
    {top.length
      ? <div className="xm-xbot-dist-highest">
        {"Highest: "}
        {top.map((object, at) => <Fragment key={object.itemId || `${object.name}-${at}`}>
          {at ? " · " : null}{name(object)} <span className="xm-xbot-muted">{valueText(object.value, panel.scale)}</span>
        </Fragment>)}
      </div>
      : null}
  </div>;
};

const ViewButton: FC<{
  on: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}> = ({ on, disabled, title, onClick, children }) => (
  <button
    type="button"
    className={on ? "xm-xbot-dist-view is-on" : "xm-xbot-dist-view"}
    aria-pressed={on}
    disabled={disabled}
    title={title}
    onClick={onClick}
  >{children}</button>
);

const PanelView: FC<{ panel: DistPanel; items: ItemsState; view: DistView; dark?: boolean }> = ({ panel, items, view, dark }) => (
  <div className="xm-xbot-dist-panel">
    <div className="xm-xbot-dist-panel-head">{panel.head}</div>
    <div className="xm-xbot-muted">{panel.counts}</div>
    {view === "heatmap" ? <HeatmapView panel={panel} items={items} dark={dark} /> : <BarsView panel={panel} />}
    {panel.highest ? <div className="xm-xbot-dist-highest">{panel.highest}</div> : null}
  </div>
);

/** One row per range: the range, a bar as long as its count against the fullest range, the count and the share. */
const BarsView: FC<{ panel: DistPanel }> = ({ panel }) => {
  if (!panel.bars.length) {
    return <div className="xm-xbot-muted">
      {panel.histogram.missing_count > 0 ? "No object sent a value, so no range holds any." : "No ranges were sent."}
    </div>;
  }
  return <div className="xm-xbot-dist-bars" role="list" aria-label={`${panel.head}: objects per range`}>
    {panel.bars.map((bar) => <div key={bar.key} className="xm-xbot-dist-bar" role="listitem">
      {/* The row itself draws no box (its four parts sit in the grid), so the exact range is on the parts. */}
      <span className="xm-xbot-dist-range" title={bar.exact}>{bar.range}</span>
      <span className="xm-xbot-dist-track" aria-hidden="true" title={`${bar.exact} · ${bar.count}`}>
        <span className="xm-xbot-dist-fill" data-count={bar.count} style={{ width: `${bar.width}%` }} />
      </span>
      <span className="xm-xbot-dist-count">{bar.count}</span>
      <span className="xm-xbot-dist-share">{bar.share}</span>
    </div>)}
  </div>;
};

/**
 * One square per object on the VM heatmap page's colours, grey for no data, the name on hover. Sorted, the squares
 * stand as XorMon's heatmap draws them: from the highest value, a click opens the object's page.
 */
const HeatmapView: FC<{ panel: DistPanel; items: ItemsState; dark?: boolean; sorted?: boolean; onOpenLink?: XbotOnOpenLink }> = ({
  panel, items, dark, sorted, onOpenLink,
}) => {
  if (items.state === "reading") {
    return <div className="xm-xbot-muted">{ITEMS_READING}</div>;
  }
  if (!panel.tiles.length) {
    return <div className="xm-xbot-muted">No values per object came back.</div>;
  }
  const tiles = sorted
    ? [...panel.tiles].sort((a, b) => (b.value ?? Number.NEGATIVE_INFINITY) - (a.value ?? Number.NEGATIVE_INFINITY))
    : panel.tiles;
  const problem = !sorted && items.state === "read" ? items.problem : null;
  return <div className="xm-xbot-dist-heatmap">
    <div className="xm-xbot-dist-tiles" role="img" aria-label={`${panel.head}: one square per object${sorted ? ", the highest first" : ""}`}>
      {tiles.map((tile) => {
        const square = <span
          key={tile.key}
          className="xm-xbot-dist-tile"
          data-measured={tile.measured ? "true" : "false"}
          title={tile.title}
          style={{ background: tile.color }}
        />;
        // a square per object, often hundreds: the mouse opens one, Tab does not stop at each (the bars list them)
        return sorted && tile.link
          ? <NgLink key={tile.key} path={tile.link} onOpen={onOpenLink} className="xm-xbot-dist-tile-link" tabIndex={-1}>{square}</NgLink>
          : square;
      })}
    </div>
    <div className="xm-xbot-dist-legend">
      {panel.legend.low ? <span>{panel.legend.low}</span> : null}
      <span className="xm-xbot-dist-ramp" style={{ background: rampGradient(dark) }} />
      {panel.legend.high ? <span>{panel.legend.high}</span> : null}
      <span aria-hidden="true">·</span>
      <span className="xm-xbot-dist-swatch" style={{ background: ColorUtil.NO_DATA_COLOR }} />
      <span>no data</span>
    </div>
    {problem ? <div className="xm-xbot-muted">{problem}</div> : null}
  </div>;
};
