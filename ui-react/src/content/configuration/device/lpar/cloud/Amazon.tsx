import { HwTypeKey } from '@const/hwTypeKey.constants';
import { AwsProps, Intervals } from '@hostcfgs/aws.data';
import { Card, Form, Input } from 'antd';
import { ReactNode } from 'react';
import { XmAsyncButton } from 'src/component/asyncButton/XmAsyncButton';
import { XmCheckboxList } from 'src/component/checkboxList/XmCheckboxList';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { XmSelect } from 'src/component/select/XmSelect';
import { HostCfgItem } from 'src/content/configuration/device/ConfigurationTypes';
import { AbstractPlatform } from 'src/content/configuration/device/lpar/AbstractPlatform';
import { HostCfgCardProps } from 'src/data/props';

const INTERVAL_OPTIONS = [
  { label: '1 minute', value: Intervals.ONE },
  { label: '5 minutes', value: Intervals.FIVE },
];

export default class Amazon extends AbstractPlatform<AwsProps, { regionsAvailable: string[]; }> {

  protected installUrl = 'https://xormon.com/install-cloud.php#AWS';

  constructor(props) {
    super(props, HwTypeKey.AWS, AwsProps);
  }

  private async loadRegions() {
    const regions = await this.loadOptions('regions', this.path(t => t.data.regions));
    if (!regions) return;
    this.formRef.current.setFieldValue(this.path(p => p.data.available_regions), regions);
    this.setState({ dialog: { regionsAvailable: regions } });
  }

  protected getFormItems(cfg: HostCfgItem<AwsProps>): ReactNode {
    const regionsAvailable = this.state.dialog.regionsAvailable || cfg?.data.available_regions;

    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label="Access key" name={this.path(t => t.data.aws_access_key_id)} rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>

        <Form.Item label="Secret key" name={this.path(t => t.data.aws_secret_access_key)} rules={[{ required: !this.isEdit(), whitespace: true }]}>
          <XmInputPassword />
        </Form.Item>

        <Form.Item label="Interval" name={this.path(t => t.data.interval)} rules={[{ required: true }]}>
          <XmSelect ignoreReadonly options={INTERVAL_OPTIONS} />
        </Form.Item>

      </Card>

      <Card {...HostCfgCardProps} title="Regions" extra={<XmAsyncButton onClickAsync={() => this.loadRegions()}>Load</XmAsyncButton>}>

        <Form.Item name={this.path(t => t.data.regions)} labelCol={{ span: null }} wrapperCol={{ span: 24 }}
          rules={[{ required: true, message: 'Please select at least one region!' }]}>
          <XmCheckboxList options={regionsAvailable} />
        </Form.Item>

      </Card>

    </>;
  }
}
