import { HwTypeKey } from '@const/hwTypeKey.constants';
import { OceanstorProps } from '@hostcfgs/oceanstor.data';
import { Card } from 'antd';
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import { nodeSlide } from '../INodes';

@DeviceRegisterDecorator
export default class OceanStorNAS extends AbstractRestDevice<OceanstorProps> {

  static readonly HW_TYPES = [HwTypeKey.OCEANSTORNAS];

  protected readonly dataClass = OceanstorProps;

  getNewHwType(): HwTypeKey {
    return OceanStorNAS.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {nodeSlide(this.dataClass)}
      {this.userPasSlice()}
    </Card>;
  }
}
