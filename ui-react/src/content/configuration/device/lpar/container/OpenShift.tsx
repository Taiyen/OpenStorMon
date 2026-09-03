import { HwTypeKey } from "@const/hwTypeKey.constants";
import { OpenshiftProps } from '@hostcfgs/openshift.data';
import { Card, Checkbox, Form, Input } from 'antd';
import React from 'react';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { AbstractContainer } from "src/content/configuration/device/lpar/container/AbstractContainer";
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';

export default class OpenShift extends AbstractContainer<OpenshiftProps> {
  protected projSpacesName: "projects" | "namespaces" = 'projects';

  protected installUrl = "https://xormon.com/install-container.php#OpenShiftCLI";

  constructor(props) {
    super(props, HwTypeKey.OPENSHIFT, OpenshiftProps);
  }

  protected getFormItems(cfg: HostCfgItem<OpenshiftProps>): React.ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">
        <Form.Item label="Protocol" name={this.path(t => t.data.protocol)} rules={[{ required: true }]} >
          {this.protoSelect()}
        </Form.Item>

        <Form.Item label="Endpoint" name={this.path(t => t.data.host)} rules={[{ required: true, whitespace: true }]}>
          <Input placeholder='<hostname>:<port>' />
        </Form.Item>

        <Form.Item label="Token" name={this.path(t => t.data.token)} rules={[{ required: !this.isEdit(), whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

      <Card {...HostCfgCardProps} title="Prometheus (for virtualization monitoring)">
        <Form.Item label="Protocol" name={this.path(t => t.data.prometheusProtocol)} >
          {this.protoSelect()}
        </Form.Item>

        <Form.Item label="Endpoint" name={this.path(t => t.data.prometheusHost)} rules={[{ whitespace: true }]}>
          <Input placeholder='<hostname>:<port>' />
        </Form.Item>
      </Card>

      {this.projSpacesCard(cfg)}

      <Card {...HostCfgCardProps} title="Configuration">

        <Form.Item label="Skip containers" name={this.path(t => t.data.skipContainer)}
          valuePropName="checked">
          <Checkbox />
        </Form.Item>

        <p style={{ marginLeft: '1em' }}>Container statistics for Kubernetes / OpenShift can take up significant space in the OpenStorMon database.</p>

      </Card>

    </>;
  }

}
