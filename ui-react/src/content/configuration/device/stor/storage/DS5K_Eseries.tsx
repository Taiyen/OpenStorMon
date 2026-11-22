import { HwTypeKey } from "@const/hwTypeKey.constants";
import { EseriesProps } from "@hostcfgs/eseries.data";
import { Card, Form, Input } from "antd";
import { ReactNode } from 'react';
import { Label } from "src/data/Label";
import { XmHelp } from "../../../../../component/help/XmHelp";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractRestDevice, path } from "../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";

@DeviceRegisterDecorator
export class DS5K_Eseries extends AbstractRestDevice<EseriesProps> {

  static readonly HW_TYPES = [HwTypeKey.ESERIES];

  protected dataClass = EseriesProps;

  getNewHwType(): HwTypeKey {
    return HwTypeKey.ESERIES;
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps}
      title={Label.REST_API}
      extra={<XmHelp title="REST API supported models" href="https://xormon.com/NetApp_E-series-REST-API.php" />}>
      {AbstractRestDevice.getHostSlice(this.dataClass, this, undefined, "Host name or IP 1")}
      <Form.Item label="Host name or IP 2" name={path<EseriesProps>(t => t.data.apiHost2)}>
        <Input />
      </Form.Item>
      {this.portSlice()}
      {this.userPasSlice()}
    </Card>;
  }
}
