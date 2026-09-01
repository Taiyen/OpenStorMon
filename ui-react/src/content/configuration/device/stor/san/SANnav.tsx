import { HwTypeKey } from "@const/hwTypeKey.constants";
import { RestDeviceProps } from "@hostcfgs/deviceProps";
import { Card } from "antd";
import { ReactNode } from "react";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractDevice } from "../AbstractDevice";
import { AbstractRestDevice } from "../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";

class SANnavProps extends RestDeviceProps {
  apiPort = 443;
  kafkaHost: string;
  brokerPort = 9092;
  registryPort = 8081;
}

@DeviceRegisterDecorator
export class SANnav extends AbstractRestDevice<SANnavProps> {

  static readonly HW_TYPES = [HwTypeKey.SANNAV];
  protected readonly dataClass = SANnavProps;

  getNewHwType(): HwTypeKey {
    return SANnav.HW_TYPES[0];
  }

  render(): ReactNode {
    return <>
      <Card {...HostCfgCardProps} title={Label.REST_API}>
        {this.restSlice()}
      </Card>

      <Card {...HostCfgCardProps} title="KAFKA">
        {AbstractRestDevice.getHostSlice(this.dataClass, this, this.path(t => t.data.kafkaHost))}
        {AbstractDevice.getPort('Broker port', this.path(t => t.data.brokerPort))}
        {AbstractDevice.getPort('Schema registry port', this.path(t => t.data.registryPort))}
      </Card>
    </>;
  }
}