import { HwTypeKey } from "@const/hwTypeKey.constants";
import { AccessMethod, ExportTool, VspgProps } from "@hostcfgs/vspg.data";
import { Card, CheckboxOptionType, Form, Input, Radio, Space } from "antd";
import { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { XmHelp } from "../../../../../component/help/XmHelp";
import { Label } from "../../../../../data/Label";
import { HostCfgCardProps } from "../../../../../data/props";
import { AbstractDevice } from "../AbstractDevice";
import { AbstractRestDevice } from "../AbstractRestDevice";
import { DeviceRegisterDecorator } from "../deviceRegister";
import { nodeSlide } from "./INodes";

const exportOptions: CheckboxOptionType[] = [
  { label: <span>REST API <XmHelp title="Supported models" href="https://xormon.com/Hitachi-VSPG-REST_API.php" style={{ marginRight: 0 }} /></span>, value: ExportTool.REST },
  { label: <span>Hitachi Configuration Manager<XmHelp href="https://xormon.com/Hitachi_Configuration_Manager.php" style={{ marginRight: 0 }} /></span>, value: ExportTool.MANAGER },
];

const accessOptions: CheckboxOptionType[] = [
  { label: 'Direct', value: AccessMethod.DIRECT },
  { label: 'Ops Center', value: AccessMethod.OPS_CENTER },
];

interface VspgState {
  exportRadio: ExportTool;
  isTierVisible: boolean;
  accessMethod: AccessMethod;
}

@DeviceRegisterDecorator
export class VSPG extends AbstractDevice<VspgProps, VspgState> {

  static readonly HW_TYPES = [HwTypeKey.VSPG];

  protected readonly dataClass = VspgProps;

  constructor(props) {
    super(props);
    this.state = { exportRadio: this.props.cfg.data?.exportRadio, isTierVisible: false, accessMethod: this.props.cfg.data?.accessMethod || AccessMethod.DIRECT };
  }

  componentDidUpdate(prevProps: typeof this.props, prevState: Readonly<VspgState>) {
    if (this.props?.cfg.data?.exportRadio !== prevProps?.cfg.data?.exportRadio) {
      this.setState({ exportRadio: this.props?.cfg.data?.exportRadio });
    }
    if (this.props?.cfg.data?.accessMethod !== prevProps?.cfg.data?.accessMethod) {
      this.setState({ accessMethod: this.props?.cfg.data?.accessMethod });
    }
  }

  getNewHwType(): HwTypeKey {
    return VSPG.HW_TYPES[0];
  }

  render(): ReactNode {
    return <Card  {...HostCfgCardProps} title={<Space> Access method:
      <Form.Item name={this.path(t => t.data.accessMethod)} noStyle initialValue={AccessMethod.DIRECT} rules={[{ required: true }]}>
        <Radio.Group
          options={accessOptions}
          onChange={e => this.setState({ accessMethod: e.target.value })}
          optionType="button"
          buttonStyle="solid"
        />
      </Form.Item>
    </Space>
    }>

      {this.state.accessMethod === AccessMethod.DIRECT ? <>
        <Card size="small" title="VSP">
          {nodeSlide(this.dataClass)}
          <Form.Item label={`SVP ${Label.HOSTNAME_IP}`} name={this.path(t => t.data.svpHost)}
            rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          {AbstractRestDevice.getUserPasSlice(this)}
          <Form.Item label="Export Tool home" name={this.path(t => t.data.exportToolHome)} rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Export Tool port">
            <Input readOnly value="default (443 mostly)" />
          </Form.Item>
        </Card>

        <Card size="small" title={<Form.Item name={this.path(t => t.data.exportRadio)} labelCol={{ span: null }} rules={[{ required: true }]}>
          <Radio.Group
            options={exportOptions}
            onChange={e => this.setState({ ...this.state, exportRadio: e.target.value })}
            optionType="button"
            buttonStyle="solid"
          />
        </Form.Item>}>
          {
            this.state.exportRadio === ExportTool.REST && <Form.Item label="Protocol" name={this.path(t => t.data.restProto)} rules={[{ required: true }]}>
              {this.getProtoSelect()}
            </Form.Item>
          }
          {
            this.state.exportRadio === ExportTool.MANAGER && <>
              <Form.Item label={Label.HOSTNAME_IP} name={this.path(t => t.data.hcmHost)}
                rules={[{ required: true, whitespace: true }]}>
                <Input />
              </Form.Item>
              {this.getPort('API port', this.path(t => t.data.hcmPort))}
              <Form.Item label="Protocol" name={this.path(t => t.data.hcmProto)} rules={[{ required: true }]}>
                {this.getProtoSelect()}
              </Form.Item>
              <Form.Item label="Device ID" name={this.path(t => t.data.hcmDeviceId)}
                rules={[{ required: true, whitespace: true }]}>
                <Input />
              </Form.Item>
            </>
          }
        </Card>
      </>
        : <>
          <Form.Item label={`Ops Center ${Label.HOSTNAME_IP}`} name={this.path(t => t.data.opsCenterHost)}
            rules={[{ required: true, whitespace: true }]} extra="Ports 443, 22016 are used automatically">
            <Input />
          </Form.Item>
          <Form.Item label="Username" name={this.path(t => t.data.opsUsername)}
            rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item label={"Password"} name={this.path(t => t.data.opsPassword)} rules={[{ required: !this.props.editing, whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>
          <Form.Item label="Device ID" name={this.path(t => t.data.deviceID)} rules={[{ required: true, whitespace: true }]}>
            <Input suffix={<XmHelp style={{ lineHeight: 'normal', margin: 0 }} href="https://xormon.com/storage/monitoring/Hitachi/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.php#OpsCenterDeviceID" />} />
          </Form.Item>
          <Form.Item label={`Cfg Manager ${Label.HOSTNAME_IP}`} name={this.path(t => t.data.cfgManagerHost)} rules={[{ whitespace: true }]}
            extra="Port 23451. Only if Configuration manager runs on a different host. ">
            <Input placeholder="optional - default same as Ops Center" />
          </Form.Item>
        </>}

    </Card>;
  }

}