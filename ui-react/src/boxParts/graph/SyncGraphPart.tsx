import { GRAPH_INTERVAL } from "@const/pageResponse.constants";
import { GraphBase, GraphInterval, Metric, SyncGraphBox } from "@dto/pageResponse.dto";
import { uniqueArrayFilterFce } from "@dto/util/util";
import SummaryFlexbox from "@parts/summary/SummaryFlexbox";
import { debounce } from "lodash-es";
import React, { FC } from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphPlotUtil, GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { CommonGraphProps, GraphType, RegroupContext, RegroupProps, StartEnd } from "src/component/graph/GraphTypes";
import { GLOB } from "src/util/Glob";
import { SyncBoxCtx, useAppGlobStore } from "../../appGlobalStore";
import { XmGraph } from "../../component/graph/XmGraph";
import { AbstractGraphPart, AbstractGraphPartState, ColorMap, GraphPartProps } from "./AbstractGraphPart";
import './GraphPart.less';
import { useShallow } from "zustand/react/shallow";

interface SyncGraphState extends AbstractGraphPartState {
  syncProps: RegroupProps;
}

type SyncBoxSlice = Pick<SyncBoxCtx, 'interval' | 'showLegend' | 'start' | 'end'>;

interface SyncGraphPartInnerProps extends GraphPartProps<SyncGraphBox> {
  syncSlice: SyncBoxSlice;
}

const DAY_RANGE = 24 * 60 * 60 * 1000;

class SyncGraphPartInner extends AbstractGraphPart<SyncGraphBox, SyncGraphState> {

  declare props: Readonly<SyncGraphPartInnerProps>;

  constructor(props: SyncGraphPartInnerProps) {
    super(props);
    this.common = this.createCommmon();
  }

  private createCommmon(): CommonGraphProps {
    const colorMap = new ColorMap();
    const metricGraphs: GraphBase[] = [];
    const itemGraphs: GraphBase[] = [];
    for (const g of this.props.box.graphs) {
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
    const hiddenItems = this.state.syncProps.hiddenItems;
    if (itemKeys.length === hiddenItems.length) {
      for (const ik of itemKeys) {
        if (hiddenItems.includes(ik))
          continue;
        this.setState(prev => ({ syncProps: { ...prev.syncProps, hiddenItems: itemKeys } }));
        return;
      }
      return;
    }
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
      rangeInterval = end - start > DAY_RANGE ? GRAPH_INTERVAL.month : GRAPH_INTERVAL.day;
      custom = true;
    }
    else rangeInterval = interval;
    return <div className="xm-graph-part">
      <RegroupContext.Provider value={this.state.syncProps}>
        <SummaryFlexbox>
          {this.props.box.graphs.map((g, i) => {
            const graphProps = {
              box: g,
              interval: rangeInterval,
              common: this.common,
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