import { HwTypeKey } from "@const/hwTypeKey.constants";
import { NutanixProps } from '@hostcfgs/nutanix.data';
import { Card, Form, Input, Select } from 'antd';
import { ReactNode } from 'react';
import { XmSelect } from "src/component/select/XmSelect";
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

enum ApiType {
  'Prism Element (API v1)' = 'element_old',
  'Prism Element (API v2)' = 'element',
  'Prism Central (API v3)' = 'central',
  'Prism Central (API v4)' = 'central_v4'
}

enum LicType {
  central = 'central', element = 'element'
}

export default class Nutanix extends AbstractPlatform<NutanixProps> {

  protected installUrl = "https://xormon.com/Nutanix-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.NUTANIX, NutanixProps);
  }

  protected getCfgToSave(): HostCfgItem<NutanixProps> {
    const data = super.getCfgToSave();
    data.data.type?.includes('central') ? data.data.licType = LicType.central : data.data.licType = LicType.element;
    return data;
  }

  protected getFormItems(initialCfg: HostCfgItem<NutanixProps>): ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label="Protocol" name={this.path(t => t.data.protocol)} rules={[{ required: true }]} >
          {this.protoSelect()}
        </Form.Item>

        {this.getPort('Port', this.path(t => t.data.port))}

        <Form.Item label="API Type" name={this.path(t => t.data.type)} rules={[{ required: true }]} >
          <XmSelect ignoreReadonly>
            {Object.entries(ApiType).map(([key, val]) => <Select.Option key={val} value={val}>{key}</Select.Option>)}
          </XmSelect>
        </Form.Item>

        <Form.Item label='Username' name={this.path(t => t.data.username)} rules={[{ required: true, message: 'Please input username!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label='Password' name={this.path(t => t.data.password)} rules={[{ required: !this.isEdit(), message: 'Please input password!' }]} >
          <XmInputPassword />
        </Form.Item>

      </Card>

    </>;
  }
}
