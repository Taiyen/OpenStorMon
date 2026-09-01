import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ArrayResponseDTO } from '@dto/basicResponse.dto';
import { AwsProps } from "@hostcfgs/aws.data";
import { Card, Checkbox, Form, Input, Select } from 'antd';
import { AxiosError } from 'axios';
import React from 'react';
import { XmAsyncButton } from 'src/component/asyncButton/XmAsyncButton';
import { XmInputPassword } from 'src/component/inputPassword/XmInputPassword';
import { XmSelect } from 'src/component/select/XmSelect';
import { API_URL } from 'src/data/Api';
import { postApi } from 'src/util/apiCalls';
import { HostCfgCardProps } from '../../../../../data/props';
import { Log } from '../../../../../service/log.service';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';


enum INTERVAL {
  '1 minute' = 60, '5 minutes' = 300
}

export default class Amazon extends AbstractPlatform<AwsProps, { regionsAvailable: string[]; }> {

  protected installUrl = "https://xormon.com/install-cloud.php#AWS";

  constructor(props) {
    super(props, HwTypeKey.AWS, AwsProps);
  }

  private async loadRegions() {
    try {
      await this.formRef.current.validateFields();

      const cfg: HostCfgItem<AwsProps> = this.formRef.current.getFieldsValue(true);

      return postApi<ArrayResponseDTO, AwsProps>(`${API_URL.MICROSERVICES}/${this.hwType}/regions${cfg.hostcfg_id ? '?hostcfg_id=' + cfg.hostcfg_id : ''}`,
        cfg.data).then(response => {
          const regions = response.data.data;
          this.formRef.current.setFieldValue(this.path(p => p.data.available_regions), regions);
          this.setState({ dialog: { regionsAvailable: regions } });
          if (!regions?.length) {
            Log.warn('No regions returned, please check your configuration!');
          }
        }, (reason: AxiosError) => Log.error('Failed to get regions!', reason));

    } catch (error) {
      Log.error('Form invalid', error);
      return Promise.resolve();
    }

  }

  protected getFormItems(cfg: HostCfgItem<AwsProps>): React.ReactNode {
    return <>
      {this.commonCard()}

      <Card {...HostCfgCardProps} title="API">

        <Form.Item label="Access key" name={this.path(t => t.data.aws_access_key_id)} rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>

        <Form.Item label="Secret key" name={this.path(t => t.data.aws_secret_access_key)} rules={[{ required: !this.isEdit(), whitespace: true }]} >
          <XmInputPassword />
        </Form.Item>

        <Form.Item label="Interval" name={this.path(t => t.data.interval)} rules={[{ required: true }]}>
          <XmSelect ignoreReadonly>
            {Object.entries(INTERVAL).filter(([key, val]) => typeof val === 'number').map(([key, val]) => <Select.Option key={key} value={val}>{key}</Select.Option>)}
          </XmSelect>
        </Form.Item>

      </Card>

      <Card {...HostCfgCardProps} title="Regions" extra={<XmAsyncButton onClickAsync={this.loadRegions.bind(this)}>Load</XmAsyncButton>}>

        <Form.Item name={this.path(t => t.data.regions)} labelCol={{ span: null }} wrapperCol={{ span: 24 }}>
          <Checkbox.Group style={{ marginLeft: '1em' }}>
            {(this.state.dialog.regionsAvailable || cfg?.data.available_regions)?.map(value => <div key={value}>
              <Checkbox value={value}>{value}</Checkbox>
            </div>)}
          </Checkbox.Group>
        </Form.Item>

      </Card>

    </>;
  }
}
