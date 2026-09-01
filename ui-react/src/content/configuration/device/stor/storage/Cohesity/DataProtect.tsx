import { HwTypeKey } from "@const/hwTypeKey.constants";
import { DataprotectProps } from '@hostcfgs/dataprotect.data';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

@DeviceRegisterDecorator
export default class DataProtect extends AbstractRestDevice<DataprotectProps> {

  static readonly HW_TYPES = [HwTypeKey.COHESITY];

  protected readonly dataClass = DataprotectProps;

  getNewHwType(): HwTypeKey {
    return DataProtect.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.restSlice()}
    </Card>;
  }
}
