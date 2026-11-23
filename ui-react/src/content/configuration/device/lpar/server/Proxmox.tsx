import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ProxmoxProps } from '@hostcfgs/proxmox.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmSelect } from "src/component/select/XmSelect";
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { Label } from '../../../../../data/Label';
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';


export default class Proxmox extends AbstractPlatform<ProxmoxProps> {

  protected installUrl = "https://xormon.com/Proxmox-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.PROXMOX, ProxmoxProps);
  }

  protected getFormItems(initialCfg: HostCfgItem<ProxmoxProps>): ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)} rules={[{ required: true, message: 'Please input host!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label='Backup host' name={this.path(t => t.data.backup_host)}>
          <Input />
        </Form.Item>

        <Form.Item label="Protocol" name={this.path(t => t.data.protocol)} rules={[{ required: true }]} >
          {this.protoSelect()}
        </Form.Item>

        {this.getPort('Port', this.path(t => t.data.port))}

        <Form.Item label="Realm" name={this.path(t => t.data.domain)} rules={[{ required: true }]} >
          <XmSelect
            placeholder="Select domain"
            ignoreReadonly
            options={[
              { value: 'pve', label: 'Proxmox VE auth' },
              { value: 'pam', label: 'Linux PAM standard auth' },
            ]}
          />
        </Form.Item>

        <Form.Item label='Username' name={this.path(t => t.data.username)} rules={[{ required: true, message: 'Please input username!' }]} >
          <Input />
        </Form.Item>

        <Form.Item label='Password' name={this.path(t => t.data.password)} rules={[{ required: !this.isEdit(), message: 'Please input password!' }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

    </>;
  }
}
