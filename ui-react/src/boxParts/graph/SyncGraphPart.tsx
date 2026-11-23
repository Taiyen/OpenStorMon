import { GRAPH_INTERVAL } from "@const/pageResponse.constants";
import { GraphBase, GraphInterval, Metric, SyncGraphBox } from "@dto/pageResponse.dto";
import { sameMembers, uniqueArrayFilterFce } from "@dto/util/util";
import SummaryFlexbox from "@parts/summary/SummaryFlexbox";
import { debounce } from "lodash-es";
import React, { FC } from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphPlotUtil, GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { CommonGraphProps, GraphType, RegroupContext, RegroupProps, SharedYRangeContext, StartEnd } from "src/component/graph/GraphTypes";
import { GLOB } from "src/util/Glob";
import { SyncBoxSlice, useAppGlobStore } from "../../appGlobalStore";
import { XmGraph } from "../../component/graph/XmGraph";
import { AbstractGraphPart, AbstractGraphPartState, ColorMap, GraphPartProps } from "./AbstractGraphPart";
import './GraphPart.less';
import { useShallow } from "zustand/react/shallow";

interface SyncGraphState extends AbstractGraphPartState {
  syncProps: RegroupProps;
}

interface SyncGraphPartInnerProps extends GraphPartProps<SyncGraphBox> {
  syncSlice: SyncBoxSlice;
}

/** Seconds, matching syncBoxCtx start/end */
const DAY_RANGE_SEC = 24 * 60 * 60;

class SyncGraphPartInner extends AbstractGraphPart<SyncGraphBox, SyncGraphState> {

  declare props: Readonly<SyncGraphPartInnerProps>;

  /** Per graph; a graph opted out of color sync gets a view with its own color map, other fields stay shared live. */
  private readonly graphCommons: CommonGraphProps[];

  constructor(props: SyncGraphPartInnerProps) {
    super(props);
    this.common = this.createCommmon();
    this.graphCommons = props.box.graphs.map(g => g.noSyncColors
      ? Object.create(this.common, { colorMap: { value: undefined, writable: true } }) as CommonGraphProps
      : this.common);
  }

  private createCommmon(): CommonGraphProps {
    const colorMap = new ColorMap();
    const metricGraphs: GraphBase[] = [];
    const itemGraphs: GraphBase[] = [];
    for (const g of this.props.box.graphs) {
      if (g.noSyncColors) continue;
      if (GraphPlotUtil.isMetricItems(g.metrics, g.aggregated)) {
        metricGraphs.push(g);
      } else {
        itemGraphs.push(g);
      }
    }
    for (const mg of metricGraphs) {
      AbstractGraphPart.mapColors(mg.uuids, mg.metrics, mg.aggregated, colorMap);
    }
    const isMultipleMetrics = itemGraphs.some(g => g.metrics.length > 1);
    const metrics = itemGraphs.flatMap(g => g.metrics).filter(uniqueArrayFilterFce((a, b) => a.metric === b.metric));
    const aggregated = itemGraphs.some(g => g.aggregated);
    AbstractGraphPart.mapColors(itemGraphs.flatMap(g => g.uuids).filter(GLOB.uniqueArrayFilter),
      isMultipleMetrics ? metrics : [{ metric: GraphPlotUtil.SINGLE_ITEM } as Metric], aggregated, colorMap);

    return {
      tabName: this.props.tabName,
      subTabName: this.props.subTabName,
      tabId: this.props.tabId,
      dashUrl: this.props.url,
      colorMap: colorMap.colorPalette,
      setDashboardItems: (fgs) => this.setState({ dashboardGraphs: fgs })
    };
  }

  private setZoomRangeIf(zoomRange: StartEnd) {
    const oldZoom = this.state.syncProps.zoomRange;
    if (oldZoom?.start === zoomRange?.start && oldZoom?.end === zoomRange?.end) return;
    useAppGlobStore.setState(prev => ({
      syncBoxCtx: {
        ...prev.syncBoxCtx,
        zoomStart: zoomRange?.start,
        zoomEnd: zoomRange?.end
      }
    }));
    this.setState(prev => ({
      ...(zoomRange ? prev : this.initialState()) as SyncGraphState,
      syncProps: { ...prev.syncProps, zoomRange }
    }));
  }

  private setHiddenItemsIf(itemKeys: string[]) {
    if (sameMembers(itemKeys, this.state.syncProps.hiddenItems)) return;
    this.setState(prev => ({ syncProps: { ...prev.syncProps, hiddenItems: itemKeys } }));
  }

  protected initialState(): Partial<SyncGraphState & GraphRangeState> {
    return {
      ...super.initialState(),
      syncProps: {
        hiddenItems: [],
        setHiddenItems: this.setHiddenItemsIf.bind(this),
        zoomRange: null,
        setZoomRange: this.setZoomRangeIf.bind(this),
        hover: {
          xval: null,
          sourceID: null,
          setVals: debounce((xval, sourceID) => this.setState(prev => ({ syncProps: { ...prev.syncProps, hover: { ...prev.syncProps.hover, xval, sourceID } } })), 300)
        }
      }
    };
  }

  render(): React.ReactNode {
    const { interval, showLegend, start, end } = this.props.syncSlice;
    let rangeInterval: GraphInterval;
    let custom = false;
    if (interval === "custom") {
      rangeInterval = end - start > DAY_RANGE_SEC ? GRAPH_INTERVAL.month : GRAPH_INTERVAL.day;
      custom = true;
    }
    else rangeInterval = interval;
    return <div className="xm-graph-part">
      <RegroupContext.Provider value={this.state.syncProps}>
        <SharedYRangeContext.Provider value={this.state.sharedY}>
          <SummaryFlexbox>
            {this.props.box.graphs.map((g, i) => {
              const graphProps = {
                box: g,
                interval: rangeInterval,
                common: this.graphCommons[i],
                showLegend,
                start: custom ? start : this.getStart(rangeInterval),
                end: custom ? end : this.getEnd(rangeInterval),
                title: g.graphLabel || `Last ${interval}`,
              };

              return <LazyLoadComponent key={g.graphLabel || i}>
                <XmGraph {...graphProps} type={GraphType.regular} />
              </LazyLoadComponent>;
            })}
          </SummaryFlexbox>
        </SharedYRangeContext.Provider>
      </RegroupContext.Provider>
    </div>;
  }

}

const SyncGraphPart: FC<GraphPartProps<SyncGraphBox>> = props => {
  const syncSlice = useAppGlobStore(useShallow(s => ({
    interval: s.syncBoxCtx.interval,
    showLegend: s.syncBoxCtx.showLegend,
    start: s.syncBoxCtx.start,
    end: s.syncBoxCtx.end,
  })));
  return <SyncGraphPartInner {...props} syncSlice={syncSlice} />;
};

export default SyncGraphPart;