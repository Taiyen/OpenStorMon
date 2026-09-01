import { HwTypeKey } from "@const/hwTypeKey.constants";
import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { SettingsResponseDTO } from "@dto/settings.dto";
import { VmwareProps } from "@hostcfgs/vmware.data";
import { Card, Form, Input, Spin } from "antd";
import axios, { AxiosError } from "axios";
import { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { Label } from "src/data/Label";
import { HostCfgCardProps } from "src/data/props";
import { HostCfgItem } from "../../ConfigurationTypes";
import { AbstractPlatform } from "../AbstractPlatform";
import VMWareUpload from "./components/VMWareUpload";
import VMwareDescription from "./components/VMwareDescription";


export default class VMware extends AbstractPlatform<
  VmwareProps,
  { isSDK: boolean; isLoading: boolean }
> {
  protected installUrl = "https://xormon.com/VMware-monitoring-installation.php"

  constructor(props) {
    super(props, HwTypeKey.VMWARE, VmwareProps)
  }

  componentDidMount(): void {
    super.componentDidMount()
    //this.setState({ dialog: { isSDK: true, isLoading: true } })
    void this.getStatusVMware()
  }

  protected getFormItems(initialCfg: HostCfgItem<VmwareProps>): ReactNode {
    return (
      <>
        {this.commonCard("vCenter alias")}

        <Card {...HostCfgCardProps} title='API'>
          <Form.Item
            label={Label.HOST_NAME_IP}
            name={this.path((t) => t.data.host)}
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>

          {this.getPort(
            "Port",
            this.path((t) => t.data.port)
          )}

          <Form.Item
            label='Username'
            name={this.path((t) => t.data.username)}
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>

          <Form.Item label="Password" name={this.path((t) => t.data.password)} rules={[{ required: !this.isEdit(), whitespace: true }]}>
            <XmInputPassword />
          </Form.Item>
        </Card>
      </>
    )
  }

  protected canAddDevice(): boolean {
    return super.canAddDevice() && this.state.dialog.isSDK;
  }

  protected getNewDialogState() {
    const dlg = super.getNewDialogState();
    //TODO: keep state out of dialog
    dlg.isSDK = this.state.dialog.isSDK;
    return dlg;
  }

  getStatusVMware = async () => {
    this.setState({ dialog: { isLoading: true } });
    await axios
      .get<SettingsResponseDTO>("/api/configuration/v1/settings?filter=GLOB_VMWARE_SDK")
      .then((response) => {
        if (response.data?.data?.GLOB_VMWARE_SDK == "1") {
          this.setState({
            dialog: {
              isSDK: true,
              isLoading: false,
            },
            canAddDevice: super.canAddDevice()
          });
          this.cannotAddReason = Label.LICENSE_LIMIT;
        } else {
          this.cannotAddReason = 'SDK must be installed first';
          this.setState({
            dialog: {
              isSDK: false,
              isLoading: false,
            },
            canAddDevice: false
          });
        }
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>
        console.error(axiosError)
        this.setState({ dialog: { isLoading: false } });
      })
  }

  render(): ReactNode {
    return (
      <div className='xm-host-cfg xm-host-cfg-lpar'>
        {super.render()}
        <Spin spinning={!!this.state.dialog?.isLoading}>
          {this.state.dialog?.isSDK === false && (
            <>
              <VMwareDescription />
              <VMWareUpload updIsSDK={this.getStatusVMware} />
            </>
          )}
        </Spin>
      </div>
    )
  }
}
