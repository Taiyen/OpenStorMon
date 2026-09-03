import { HwTypeKey } from "@const/hwTypeKey.constants";
import { KubernetesProps } from '@hostcfgs/kubernetes.data';
import { Card, Checkbox, Form, Input } from 'antd';
import React from 'react';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { AbstractContainer } from "src/content/configuration/device/lpar/container/AbstractContainer";
import { HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';

export default class Kubernetes extends AbstractContainer<KubernetesProps> {
  protected projSpacesName: "projects" | "namespaces" = 'namespaces';

  protected installUrl = "https://xormon.com/install-container.php#Kubernetes";

  constructor(props) {
    super(props, HwTypeKey.KUBERNETES, KubernetesProps);
  }

  protected getFormItems(cfg: HostCfgItem<KubernetesProps>): React.ReactNode {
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
