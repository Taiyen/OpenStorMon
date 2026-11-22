import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ArrayOfObjectResponseDTO } from '@dto/basicResponse.dto';
import { IBMCloudProps, IBMCloudVPCRegion } from "@hostcfgs/ibmcloud.data";
import { Button, Card, Checkbox, Form } from 'antd';
import { AxiosError } from 'axios';
import { ReactNode } from 'react';
import { XmAsyncButton } from 'src/component/asyncButton/XmAsyncButton';
import { API_URL } from 'src/data/Api';
import { postApi } from 'src/util/apiCalls';
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { HostCfgCardProps } from '../../../../../data/props';
import { Log } from '../../../../../service/log.service';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform } from '../AbstractPlatform';

export default class IBMCloud extends AbstractPlatform<IBMCloudProps, { regionsAvailable: IBMCloudVPCRegion[]; }> {

  protected installUrl = "https://xormon.com/IBMCloud-monitoring-installation.php";

  constructor(props) {
    super(props, HwTypeKey.IBMCLOUD, IBMCloudProps);

  }

  private async loadRegions() {
    try {
      await this.formRef.current.validateFields();

      const cfg: HostCfgItem<IBMCloudProps> = this.formRef.current.getFieldsValue(true);

      return postApi<ArrayOfObjectResponseDTO, IBMCloudProps>(`${API_URL.MICROSERVICES}/${this.hwType}/regions${cfg.hostcfg_id ? '?hostcfg_id=' + cfg.hostcfg_id : ''}`,
        cfg.data).then(response => {
          const regions = response.data.data as IBMCloudVPCRegion[];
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

  protected getFormItems(cfg: HostCfgItem<IBMCloudProps>): ReactNode {
    return <>
      {this.commonCard()}


      <Card {...HostCfgCardProps} title="API">

        <Form.Item label={"API Key"} name={this.path(t => t.data.apiKey)} rules={[{ required: !this.isEdit(), message: 'Please input API Key!' }]} >
          <XmInputPassword />
        </Form.Item>
      </Card>
      <Card {...HostCfgCardProps} title="Regions" extra={<>
        <XmAsyncButton onClickAsync={this.loadRegions.bind(this)}>Load</XmAsyncButton>
        <Button
          style={{ marginLeft: '0.5em' }}
          disabled={!(this.state.dialog.regionsAvailable || cfg?.data.available_regions)?.length}
          title="Select all loaded regions"
          onClick={() => {
            const available = this.state.dialog.regionsAvailable || cfg?.data.available_regions || [];
            this.formRef.current.setFieldValue(this.path(t => t.data.regions), available);
            this.setState({ cfgInEdit: this.formRef.current.getFieldsValue(true) });
          }}
        >Select all</Button>
      </>}>
        <Form.Item
          name={this.path(t => t.data.regions)}
          labelCol={{ span: null }}
          wrapperCol={{ span: 24 }}
          getValueProps={(regions: IBMCloudVPCRegion[]) => ({ value: (regions || []).map(region => region.label) })}
          normalize={(labels: string[]) => {
            const available = this.state.dialog.regionsAvailable || cfg?.data.available_regions || [];
            return available.filter(region => labels?.includes(region.label));
          }}
        >
          <Checkbox.Group style={{ marginLeft: '1em' }}>
            {(this.state.dialog.regionsAvailable || cfg?.data.available_regions)?.map(region => <div key={region.label}>
              <Checkbox value={region.label}>{region.name}</Checkbox>
            </div>)}
          </Checkbox.Group>
        </Form.Item>
      </Card>
    </>;
  }
}
