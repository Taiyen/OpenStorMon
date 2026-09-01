import { HwTypeKey } from "@const/hwTypeKey.constants";
import { RestDeviceProps } from "@hostcfgs/deviceProps";
import { Card } from "antd";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "src/data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export default class ScalityRing extends AbstractRestDevice<RestDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.SCALITYRING];

  protected readonly dataClass = RestDeviceProps;

  getNewHwType(): HwTypeKey {
    return ScalityRing.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.restSlice(true)}
    </Card>;
  }
}