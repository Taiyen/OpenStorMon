import { ArrayResponseDTO } from "@dto/basicResponse.dto";
import { AbstractContainerProps, BaseDeviceProps } from "@hostcfgs/deviceProps";
import { Button, Card, Checkbox, Form } from "antd";
import { NamePath } from "antd/es/form/interface";
import { HostCfgItem } from "src/content/configuration/device/ConfigurationTypes";
import { AbstractPlatform } from "src/content/configuration/device/lpar/AbstractPlatform";
import { API_URL } from "src/data/Api";
import { HostCfgCardProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";

export abstract class AbstractContainer<P extends AbstractContainerProps> extends AbstractPlatform<P, { loading: boolean; }> {

  /**
   * projects or namespaces, depending on the platform
   */
  protected readonly abstract projSpacesName: 'projects' | 'namespaces';

  private getAvailableKey() {
    return this.projSpacesName + 'Available';
  }

  private getSelectedKey() {
    return this.projSpacesName + 'Selected';
  }

  protected loadProjSpaces() {
    this.formRef.current.validateFields().then(() => {
      this.setState({ dialog: { loading: true } });
      const cfg = this.formRef.current.getFieldsValue(true) as HostCfgItem<P>;
      postApi<ArrayResponseDTO, BaseDeviceProps>(`${API_URL.MICROSERVICES}/${this.hwType}/${this.projSpacesName}${cfg.hostcfg_id ? '?hostcfg_id=' + cfg.hostcfg_id : ''}`, cfg.data).then(response => {
        const projSpaces = response.data.data;
        if (projSpaces?.length) {
          this.state.cfgInEdit.data[this.getAvailableKey()] = projSpaces;
          this.formRef.current.setFieldValue(['data', this.getAvailableKey()] as NamePath, projSpaces);
        } else {
          Log.warn(`No ${this.projSpacesName} returned, please check your configuration!`);
        }
      }, reason => Log.error(`Failed to get ${this.projSpacesName}!`, reason)).finally(() => this.setState({ dialog: { loading: false } }));
    }, reason => Log.error('Form invalid', reason));
  }

  protected projSpacesCard(cfg: HostCfgItem<P>) {
    const projects = cfg?.data[this.getAvailableKey()] as string[];
    return <Card {...HostCfgCardProps} title={'Monitor ' + this.projSpacesName} extra={<>
      <Checkbox
        checked={this.state.cfgInEdit?.data.monitorAll}
        onChange={e => {
          this.formRef.current.setFieldValue(this.path(t => t.data.monitorAll), e.target.checked);
          this.setState({ cfgInEdit: this.formRef.current.getFieldsValue(true) });
        }}>Monitor all</Checkbox>
      <Button disabled={this.state.cfgInEdit?.data.monitorAll} title="Select all loaded projects" onClick={() => {
        this.formRef.current.setFieldValue(['data', this.getSelectedKey()] as NamePath, projects);
        this.setState({ cfgInEdit: this.formRef.current.getFieldsValue(true) });
      }} >Select all</Button>
      <Button disabled={this.state.cfgInEdit?.data.monitorAll} title='Load available projects' onClick={this.loadProjSpaces.bind(this)}
        loading={this.state.dialog.loading}>Load</Button>
    </>}>

      <Form.Item name={['data', this.getSelectedKey()]} labelCol={{ span: null }} wrapperCol={{ span: 24 }}>
        <Checkbox.Group style={{ marginLeft: '1em' }}>
          {projects?.map(value => <div key={value}>
            <Checkbox disabled={this.state.cfgInEdit?.data.monitorAll} value={value}>{value}</Checkbox>
          </div>)}
        </Checkbox.Group>
      </Form.Item>

    </Card>;
  }
}