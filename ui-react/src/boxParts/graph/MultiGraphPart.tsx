import { Box, BoxType, GraphBase, GraphBaseInterval, GraphBaseTimeRange, Metric, MultiGraphBox } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { uniqueArrayFilterFce } from "@dto/util/util";
import { Col, Row } from "antd";
import React from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphPlotUtil, GraphRangeState } from "src/component/graph/GraphPlotUtil";
import { CommonGraphProps, GraphType, RegroupContext, RegroupProps, StartEnd } from "src/component/graph/GraphTypes";
import { GLOB } from "src/util/Glob";
import { XmGraph } from "../../component/graph/XmGraph";
import { AbstractGraphPart, AbstractGraphPartState, ColorMap, GraphPartProps } from "./AbstractGraphPart";
import './GraphPart.less';

class MultiBox implements Box {
  type: BoxType;
  graphs: GraphBase[];
}

export default class MultiGraphPart extends AbstractGraphPart<MultiGraphBox, RegroupProps & AbstractGraphPartState> {

  constructor(props: GraphPartProps<MultiGraphBox>) {
    super(props);
    this.common = MultiGraphPart.createCommmon(props, this.setState.bind(this));
  }

  //TODO: merge with other similar boxes
  protected initialState(): Partial<RegroupProps & AbstractGraphPartState & GraphRangeState> {
    return {
      zoomRange: null, setZoomRange: this.props.box.sync ? this.setZoomRangeIf.bind(this) : () => undefined,
      hiddenItems: [], setHiddenItems: this.setHiddenItemsIf.bind(this),
      ...DateUtil.initShort(), ...DateUtil.initLong()
    };
  }

  private setZoomRangeIf(range: StartEnd) {
    if (this.state.zoomRange?.start === range?.start && this.state.zoomRange?.end === range?.end) return;
    this.setState({ zoomRange: range });
  }

  private setHiddenItemsIf(itemKeys: string[]) {
    if (itemKeys.length === this.state.hiddenItems.length) {
      for (const ik of itemKeys) {
        if (this.state.hiddenItems.includes(ik))
          continue;
        this.setState({ hiddenItems: itemKeys });
        return;
      }
      return;
    }
    this.setState({ hiddenItems: itemKeys });
  }

  static createCommmon(props: GraphPartProps<MultiBox>, setState: (state: Partial<AbstractGraphPartState & GraphRangeState>) => void): CommonGraphProps {
    const colorMap = new ColorMap();
    const graphs = props.box.graphs;
    const metrics = graphs.flatMap(g => g.metrics).filter(uniqueArrayFilterFce((a, b) => a.metric === b.metric));
    const isMultipleMetrics = graphs.some(g => g.metrics.length > 1);
    const aggregated = graphs.some(g => g.aggregated);
    if (GraphPlotUtil.isMetricItems(metrics, aggregated)) {
      for (const graph of props.box.graphs) {
        AbstractGraphPart.mapColors(graph.uuids, graph.metrics, graph.aggregated, colorMap);
      }
    } else {
      AbstractGraphPart.mapColors(graphs.flatMap(g => g.uuids).filter(GLOB.uniqueArrayFilter),
        isMultipleMetrics ? metrics : [{ metric: GraphPlotUtil.SINGLE_ITEM } as Metric], aggregated, colorMap);
    }
    return {
      tabName: props.tabName,
      subTabName: props.subTabName,
      tabId: props.tabId,
      //dashUrl: props.url,
      colorMap: colorMap.colorPalette,
      //setDashboardGraphs: (fgs) => setState({ dashboardGraphs: fgs })
    };
  }

  render(): React.ReactNode {
    return <div className="xm-graph-part">
      <RegroupContext.Provider value={this.state}>
        <Row>
          {this.props.box.graphs.map((g: GraphBaseInterval & GraphBaseTimeRange) => <Col key={g.uuids.join() + g.metrics.map(m => m.metric).join() + g.interval}
            xl={this.props.box.noFlex || this.props.box.graphs.length < 2 ? 24 : 12}>
            <LazyLoadComponent>
              <XmGraph box={g} interval={g.interval} common={this.common} type={GraphType.regular}
                end={this.props.box.end ?? g.end ?? this.getEnd(g.interval)} start={this.props.box.start ?? g.start ?? this.getStart(g.interval)}
                title={g.graphLabel ?? "Last " + g.interval} />
            </LazyLoadComponent>
          </Col>)}
        </Row>
      </RegroupContext.Provider>
    </div>;
  }

}