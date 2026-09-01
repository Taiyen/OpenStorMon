import { HwTypeKey } from "@const/hwTypeKey.constants";
import { OracleZfsProps } from "@hostcfgs/oraclezfs.data";
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import { nodeSlide } from '../INodes';

@DeviceRegisterDecorator
export default class OracleZFS extends AbstractRestDevice<OracleZfsProps> {

  static readonly HW_TYPES = [HwTypeKey.ORACLEZFS];

  protected readonly dataClass = OracleZfsProps;

  getNewHwType(): HwTypeKey {
    return OracleZFS.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {nodeSlide(this.dataClass)}
      {this.userPasSlice()}
    </Card>;
  }
}
