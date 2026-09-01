import { HwTypeKey } from "@const/hwTypeKey.constants";
import { OceanstorProps } from '@hostcfgs/oceanstor.data';
import { Card, Form } from 'antd';
import { XmSelect } from "src/component/select/XmSelect";
import { nameof } from "ts-simple-nameof";
import { Label } from '../../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../../data/props';
import { HostCfgItem } from "../../../ConfigurationTypes";
import { AbstractRestDevice } from '../../AbstractRestDevice';
import { DeviceRegisterDecorator } from '../../deviceRegister';
import { nodeSlide } from '../INodes';


function path(selector: (props: HostCfgItem<OceanstorProps>) => unknown) {
  return nameof<HostCfgItem<OceanstorProps>>(selector).split('.');
}

@DeviceRegisterDecorator
export default class OceanStor extends AbstractRestDevice<OceanstorProps> {

  static readonly HW_TYPES = [HwTypeKey.OCEANSTOR];

  protected readonly dataClass = OceanstorProps;

  getNewHwType(): HwTypeKey {
    return OceanStor.HW_TYPES[0];
  }

  render() {
    return <Card {...HostCfgCardProps} title={Label.REST_API}>
      {nodeSlide(this.dataClass)}
      {this.userPasSlice()}
      <Form.Item label="User type" name={path(t => t.data.userType)} rules={[{ required: true, transform: (value: undefined | number) => !value ? 0 : 1, validator: (_, _val, callback) => callback() }]}>
        <XmSelect
          options={[
            { label: 'Local', value: 0 },
            { label: 'Ldap', value: 1 }
          ]}
          defaultValue={0}
          ignoreReadonly
        />
      </Form.Item>
    </Card>;
  }
}
