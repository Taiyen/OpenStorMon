import { SingleTimeRangeGraphBox } from "@dto/pageResponse.dto";
import React from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmGraph } from "../../component/graph/XmGraph";
import { AbstractGraphPart } from "./AbstractGraphPart";
import './GraphPart.less';

export default class SingleTimeRangeGraphPart extends AbstractGraphPart<SingleTimeRangeGraphBox> {

  constructor(props) {
    super(props);
    this.interval = false;
    this.common = {
      tabName: this.props.tabName, subTabName: this.props.subTabName, tabId: this.props.tabId, dashUrl: this.props.url, colorMap: null,
      //setDashboardItems: () => null
    };
  }

  render(): React.ReactNode {
    const box = this.props.box;
    return <div className="xm-graph-range-part">
      <LazyLoadComponent>
        <XmGraph box={box} common={this.common} end={box.end} start={box.start} title={box.label} type={GraphType.regular} />
      </LazyLoadComponent>
    </div>;
  }

}