import { AbstractContainerProps } from '@hostcfgs/deviceProps';
import { Button, Card, Checkbox, Form } from 'antd';
import { NamePath } from 'antd/es/form/interface';
import { XmAsyncButton } from 'src/component/asyncButton/XmAsyncButton';
import { XmCheckboxList } from 'src/component/checkboxList/XmCheckboxList';
import { HostCfgItem } from 'src/content/configuration/device/ConfigurationTypes';
import { AbstractPlatform } from 'src/content/configuration/device/lpar/AbstractPlatform';
import { HostCfgCardProps } from 'src/data/props';

export abstract class AbstractContainer<P extends AbstractContainerProps> extends AbstractPlatform<P> {

  /** projects or namespaces, depending on the platform */
  protected abstract readonly projSpacesName: 'projects' | 'namespaces';

  private get availableField() {
    return `${this.projSpacesName}Available`;
  }

  private get selectedPath(): NamePath {
    return ['data', `${this.projSpacesName}Selected`];
  }

  /** Sets a form field and re-renders the card from the new form values */
  private setField(name: NamePath, value: unknown) {
    this.formRef.current.setFieldValue(name, value);
    this.setState({ cfgInEdit: this.formRef.current.getFieldsValue(true) });
  }

  protected async loadProjSpaces() {
    const projSpaces = await this.loadOptions(this.projSpacesName, this.selectedPath);
    if (projSpaces?.length) {
      this.setField(['data', this.availableField], projSpaces);
    }
  }

  protected projSpacesCard(cfg: HostCfgItem<P>) {
    const monitorAll = cfg?.data.monitorAll;
    const projects = cfg?.data[this.availableField] as string[];
    return <Card {...HostCfgCardProps} title={`Monitor ${this.projSpacesName}`} extra={<>
      <Checkbox checked={monitorAll} onChange={e => this.setField(this.path(t => t.data.monitorAll), e.target.checked)}>Monitor all</Checkbox>
      <Button disabled={monitorAll} title={`Select all loaded ${this.projSpacesName}`} onClick={() => this.setField(this.selectedPath, projects)}>Select all</Button>
      <XmAsyncButton disabled={monitorAll} title={`Load available ${this.projSpacesName}`} onClickAsync={() => this.loadProjSpaces()}>Load</XmAsyncButton>
    </>}>

      <Form.Item name={this.selectedPath} labelCol={{ span: null }} wrapperCol={{ span: 24 }}
        rules={[{ required: !monitorAll, message: `Please select at least one of the ${this.projSpacesName}!` }]}>
        <XmCheckboxList options={projects} disabled={monitorAll} />
      </Form.Item>

    </Card>;
  }
}
