import { HealthCheckBox } from "@dto/pageResponse.dto";
import { BoxPart } from "@parts/BoxPart";
import { FC } from "react";
import HealthMonitor from "src/content/configuration/application/HealthMonitor/HealthMonitor";

const HealthCheckPart: FC<BoxPart<HealthCheckBox>> = () => {

  return <HealthMonitor />;

};

export default HealthCheckPart;