import { HwTypeKey } from "@const/hwTypeKey.constants";
import { IIsKeyFile } from "@hostcfgs/deviceProps";
import { SampleRate, SwizflashProps } from "@hostcfgs/swizflash.data";
import { Card, Form, Input, Select } from "antd";
import { ReactNode } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { Label } from "../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractSshDevice, ExclusiveParams } from "../AbstractSshDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";

@DeviceRegisterDecorator
export class SWIZFLASH extends AbstractSshDevice<SwizflashProps, { isTierVisible: boolean }> {

  static readonly HW_TYPES = [HwTypeKey.SWIZFLASH];

  protected readonly dataClass = SwizflashProps;

  protected getInitialState(): Partial<ExclusiveParams<IIsKeyFile, { isTierVisible: boolean; }>> {
    return { ...super.getInitialState(), isTierVisible: false };
  }

  getNewHwType(): HwTypeKey {
    return SWIZFLASH.HW_TYPES[0];
  }

  render(): ReactNode {
    return <>
      <Card {...HostCfgCardProps} title={Label.SSH}>
        <Form.Item label={Label.HOST_NAME_IP} name={this.path(t => t.data.host)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="SSH username" name={this.path(t => t.data.sshUsername)}
          rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Sample rate (minutes)" name={this.path(t => t.data.sampleRate)}
          rules={[{ required: true }]}>
          <XmSelect ignoreReadonly>
            {Object.entries(SampleRate).filter(([key, val]) => typeof val === 'number').map(([key, val]) => <Select.Option key={key} value={val}>{val}</Select.Option>)}
          </XmSelect>
        </Form.Item>
        {AbstractSshDevice.getPassKeySwitchSlice(this)}
      </Card>

      {/* <Card {...HostCfgCardProps} bodyStyle={{ display: this.state.isTierVisible ? 'block' : 'none' }}
        title={<div className="hover-info" onClick={() => this.setState({ ...this.state, isTierVisible: !this.state.isTierVisible })}>Tier price</div>}>
        <Row>
          <Col span={12}>
            <Form.Item label="Currency" name={this.path(t => t.data.currency)} labelCol={{ span: 14 }} wrapperCol={{ span: 6 }}>
              <Input />
            </Form.Item>
          </Col>
          <Col>
            <Help style={{ marginLeft: '-1em' }} href="https://xormon.com/tier-price-graphs.php" />
          </Col>
        </Row>
        <Form.Item label="Tier 0 Flash" name={this.path(t => t.data.tier0)}>
          <InputNumber min={0} />
        </Form.Item>
        <Form.Item label="Tier 1 Flash" name={this.path(t => t.data.tier1)}>
          <InputNumber min={0} />
        </Form.Item>
        <Form.Item label="Tier SCM" name={this.path(t => t.data.tierSCM)}>
          <InputNumber min={0} />
        </Form.Item>
        <Form.Item label="Enterprise Disk" name={this.path(t => t.data.enterpriseDisk)}>
          <InputNumber min={0} />
        </Form.Item>
        <Form.Item label="Nearline Disk" name={this.path(t => t.data.nearlineDisk)}>
          <InputNumber min={0} />
        </Form.Item>
      </Card> */}
    </>;
  }

}
