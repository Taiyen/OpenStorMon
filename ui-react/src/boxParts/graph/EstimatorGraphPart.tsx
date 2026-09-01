import { EstimatorGraphBox } from "@dto/pageResponse.dto";
import { BoxPart } from "@parts/BoxPart";
import { FC } from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmEstimatorGraph } from "src/component/graph/XmEstimatorGraph";
import './GraphPart.less';

const EstimatorGraphPart: FC<BoxPart<EstimatorGraphBox>> = props => {

  return <div className="xm-graph-part">
    <LazyLoadComponent>
      <XmEstimatorGraph type={GraphType.regular} tabName={props.tabName} box={props.box} />
    </LazyLoadComponent>
  </div>;
}

export default EstimatorGraphPart;