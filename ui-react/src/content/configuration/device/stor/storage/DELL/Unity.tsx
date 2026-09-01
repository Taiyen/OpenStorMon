import { HwTypeKey } from "@const/hwTypeKey.constants";
import { UniCliDeviceProps } from '@hostcfgs/deviceProps';
import { Card } from 'antd';
import { ReactNode } from 'react';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractUniCliDevice } from "../../AbstractUniCliDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

@DeviceRegisterDecorator
export class Unity extends AbstractUniCliDevice<UniCliDeviceProps> {

  static readonly HW_TYPES = [HwTypeKey.UNITY];

  protected readonly dataClass = UniCliDeviceProps;

  getNewHwType(): HwTypeKey {
    return Unity.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card {...HostCfgCardProps} title={Label.UNISPHERE_CLI}>
      {this.cliSlice()}
    </Card>;
  }
}
