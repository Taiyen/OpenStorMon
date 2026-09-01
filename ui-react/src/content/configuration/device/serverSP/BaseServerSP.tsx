import { ProtoRestDeviceProps } from '@hostcfgs/deviceProps';
import { Card, Form } from 'antd';
import React from 'react';
import { HostCfgCardProps } from 'src/data/props';
import { AbstractRestDevice } from '../stor/AbstractRestDevice';

export default abstract class BaseServerSP<T extends ProtoRestDeviceProps = ProtoRestDeviceProps> extends AbstractRestDevice<T> {
  protected readonly dataClass = ProtoRestDeviceProps as new () => T;

  protected renderBase(extra?: React.ReactNode) {
    return <>
      <Card {...HostCfgCardProps} title="REST API">
        {this.hostSlice()}
        <Form.Item label="Protocol" name={this.path(t => t.data.proto)} rules={[{ required: true }]}>
          {this.getProtoSelect()}
        </Form.Item>
        {this.userPasSlice()}
        {extra}
      </Card>
    </>;
  }

  render() {
    return this.renderBase();
  }
}