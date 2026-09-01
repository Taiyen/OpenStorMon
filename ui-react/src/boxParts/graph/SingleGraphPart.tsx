import { SingleGraphBox } from "@dto/pageResponse.dto";
import React from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmGraph } from "../../component/graph/XmGraph";
import { AbstractGraphPart } from "./AbstractGraphPart";
import './GraphPart.less';

export default class SingleGraphPart extends AbstractGraphPart<SingleGraphBox> {

  constructor(props) {
    super(props);
    this.common = {
      tabName: this.props.tabName, subTabName: this.props.subTabName, tabId: this.props.tabId,
      //dashUrl: this.props.url,
      colorMap: null,
      //setDashboardItems: (dgs: FindItem[]) => this.setState({ dashboardGraphs: dgs })
    };
  }

  render(): React.ReactNode {
    const box = this.props.box;
    return <div className="xm-graph-part">
      <LazyLoadComponent>
        <XmGraph box={box} interval={box.interval} common={this.common} type={GraphType.regular}
          end={this.getEnd(box.interval)} start={this.getStart(box.interval)} title={"Last " + box.interval} />
      </LazyLoadComponent>
    </div>;
  }

}