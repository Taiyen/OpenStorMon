import { PredictionGraphBox } from "@dto/pageResponse.dto";
import { PredictionRequestDTO } from "@dto/timeseriesRequest.dto";
import { PredictionDTO, PredictionResponseDTO } from "@dto/timeseriesResponse.dto";
import { BoxPart } from "@parts/BoxPart";
import { AxiosError } from "axios";
import { FC, useState } from "react";
import { LazyLoadComponent } from "react-lazy-load-image-component";
import { GraphType } from "src/component/graph/GraphTypes";
import { XmPredictionGraph } from "src/component/graph/XmPredictionGraph";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import './GraphPart.less';

const PredictionGraphPart: FC<BoxPart<PredictionGraphBox>> = props => {

  const [predictionDTO, setPredictionDTO] = useState<PredictionDTO>();

  function loadPrediction() {
    postApi<PredictionResponseDTO, PredictionRequestDTO>(API_URL.METRICS + '/data/prediction',
      { ...props.box, metric: props.box.metric.metric, other_metrics: props.box.other_metrics.map(m => m.metric) }).then(response => {
        setPredictionDTO(response.data.data);
      }, (reason: AxiosError) => Log.error('Failed to get prediction data!', reason));
  }

  return <div className="xm-graph-part">
    <LazyLoadComponent beforeLoad={loadPrediction}>
      {predictionDTO ? <XmPredictionGraph type={GraphType.regular} tabName={props.tabName} box={props.box} {...predictionDTO} />
        : <XmSpinner />}
    </LazyLoadComponent>
  </div>;
};

export default PredictionGraphPart;