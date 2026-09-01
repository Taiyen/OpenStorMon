import { HwTypeKey } from "@const/hwTypeKey.constants";
import { RestDeviceProps } from '@hostcfgs/deviceProps';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';

class QumuloProps extends RestDeviceProps { }

@DeviceRegisterDecorator
export default class Qumulo extends AbstractRestDevice<QumuloProps> {

  static readonly HW_TYPES = [HwTypeKey.QUMULO];

  protected readonly dataClass = QumuloProps;

  getNewHwType(): HwTypeKey {
    return Qumulo.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {this.restSlice(true)}
    </Card>;
  }
}
