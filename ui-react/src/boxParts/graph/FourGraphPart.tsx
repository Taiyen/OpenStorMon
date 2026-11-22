import { GRAPH_INTERVAL } from '@const/pageResponse.constants';
import { IMetric } from '@dto/architecture.dto';
import { FindItem } from "@dto/dashboard.dto";
import { FourGraphBox, GraphInterval } from '@dto/pageResponse.dto';
import { Col, Row } from 'antd';
import React from 'react';
import { LazyLoadComponent } from 'react-lazy-load-image-component';
import { GraphType, getMinYRange } from 'src/component/graph/GraphTypes';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { TabsContext } from 'src/content/basePage/BasePage';
import { XmGraph } from '../../component/graph/XmGraph';
import { AbstractGraphPart, AbstractGraphPartState, GraphPartProps } from './AbstractGraphPart';
import './GraphPart.less';

interface FourGraphState extends AbstractGraphPartState {
  canLoadNonDaily: boolean;
}
export default class FourGraphPart extends AbstractGraphPart<FourGraphBox, FourGraphState> {

  static readonly contextType = TabsContext;
  declare context: React.ContextType<typeof TabsContext>;

  /**
   * Max values in currently visible plot data per interval
   */
  private readonly maxValues = {} as Record<GraphInterval, number>;

  constructor(props: GraphPartProps<FourGraphBox>) {
    super(props);
    this.common = {
      availableMetrics: [],
      tabName: this.props.tabName,
      subTabName: this.props.subTabName,
      tabId: this.props.tabId,
      dashUrl: this.props.url,
      colorMap: null, // AbstractGraphPart.mapColors(props.box.uuids, props.box.metrics, props.box.aggregated).colorPalette,
      setDashboardItems: (fgs: FindItem[]) => this.setState({ dashboardGraphs: fgs }),
      // all four intervals share the threshold step fitting their overall maximum
      setMaxValue: (value, interval) => {
        this.maxValues[interval] = value;
        const maxes = Object.values(this.maxValues);
        if (maxes.length !== Object.keys(GRAPH_INTERVAL).length) return;
        const top = getMinYRange(this.props.box.metrics, Math.max(...maxes))?.[1];
        if (top !== this.common.minYTop) {
          this.common.minYTop = top;
          this.setState(prev => ({ ...prev }));
        }
      },
    };
  }

  private plotBox: { src: FourGraphBox; box: FourGraphBox; } | null = null;

  /**
   * Box without graphLabel (set to the tab title by the backend), so each graph is titled by its interval (Last day, ...)
   */
  private getPlotBox(): FourGraphBox {
    const src = this.props.box;
    if (this.plotBox?.src !== src) this.plotBox = { src, box: { ...src, graphLabel: undefined } };
    return this.plotBox.box;
  }

  private getAvailableMetrics() {
    return this.context?.filter(t => t.title !== this.props.tabName && t.content?.[0]?.type === 'FourGraphBox')
      .flatMap(t => (t.content[0] as FourGraphBox).metrics).map(m => ({ ...m, color: null })) as IMetric[];
  }

  componentDidMount(): void {
    super.componentDidMount();
    this.common.availableMetrics = this.getAvailableMetrics();
    this.setState({ ...this.state, canLoadNonDaily: this.props.box.uuids.length < 500 });
  }

  render(): React.ReactNode {
    return (
      <div className="xm-graph-part">
        <Row>
          <Col xl={12}>
            {this.state.canLoadNonDaily == null ?
              <XmSpinner />
              : <XmGraph key={'graph_d'} box={this.getPlotBox()} interval={GRAPH_INTERVAL.day} common={this.common} type={GraphType.regular}
                end={this.state.endShort} start={this.state.startDay} title="Last day" onLoadFinished={() => this.setState({ canLoadNonDaily: true })} />}
          </Col>
          <Col xl={12}>
            {this.state.canLoadNonDaily ? <LazyLoadComponent>
              <XmGraph key={'graph_w'} box={this.getPlotBox()} interval={GRAPH_INTERVAL.week} common={this.common} type={GraphType.regular}
                end={this.state.endLong} start={this.state.startWeek} title="Last week"></XmGraph>
            </LazyLoadComponent>
              : <XmSpinner />}
          </Col>
          <Col xl={12}>
            {this.state.canLoadNonDaily ? <LazyLoadComponent>
              <XmGraph key={'graph_m'} box={this.getPlotBox()} interval={GRAPH_INTERVAL.month} common={this.common} type={GraphType.regular}
                end={this.state.endLong} start={this.state.startMonth} title="Last month"></XmGraph>
            </LazyLoadComponent>
              : <XmSpinner />}
          </Col>
          <Col xl={12}>
            {this.state.canLoadNonDaily ? <LazyLoadComponent>
              <XmGraph key={'graph_y'} box={this.getPlotBox()} interval={GRAPH_INTERVAL.year} common={this.common} type={GraphType.regular}
                end={this.state.endLong} start={this.state.startYear} title="Last year"></XmGraph>
            </LazyLoadComponent>
              : <XmSpinner />}
          </Col>
        </Row>
      </div>
    );
  }
}
