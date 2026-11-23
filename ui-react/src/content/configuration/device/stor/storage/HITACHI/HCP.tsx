import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { HcpProps, Tenant } from "@hostcfgs/hcp.data";
import { ValidateErrorEntity } from '@rc-component/form/es/interface';
import { Button, Card, Form, Input, Space } from "antd";
import { Rule, RuleObject } from "antd/es/form";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { Log } from "src/service/log.service";
import { nameof } from "ts-simple-nameof";
import { Label } from "../../../../../../data/Label";
import { FormItemFullWrap, HostCfgCardProps } from "../../../../../../data/props";
import { AbstractRestDevice } from "../../AbstractRestDevice";
import { AbstractSnmpStorageDevice } from "../../AbstractSnmpStorageDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

function path(selector: (props: Tenant) => unknown) {
  return nameof<Tenant>(selector);
}
const uniqueHostErrMsg = 'Host must be unique!';
const uniqueAliasErrMsg = 'Alias must be unique!';
@DeviceRegisterDecorator
export class HCP extends AbstractSnmpStorageDevice<HcpProps> {
  static readonly HW_TYPES = [HwTypeKey.HCP];
  protected readonly dataClass = HcpProps;
  private isTenantValid = true;
  protected getInitialState() {
    return this.getInitialBaseState();
  }

  getNewHwType(): HwTypeKey {
    return HCP.HW_TYPES[0];
  }

  private validateTenant(tenantIndx: number, prop: keyof Tenant, errMsg: string): Rule {
    const form = this.props.form;
    console.log(form.getFieldsValue());
    const validator: RuleObject['validator'] = (_, value: string) => {
      const tenants: Tenant[] = form.getFieldValue(this.path(t => t.data.tenants));
      if (tenants.some((tenant, indx) => tenantIndx != indx && (tenant?.[prop] == value))) {
        Log.warn(errMsg);
        this.isTenantValid = false;
        return Promise.reject(new Error(errMsg));
      }
      setTimeout(() => {
        if (!form.isFieldsValidating() && !this.isTenantValid) {
          form.validateFields().then(res => {
            this.isTenantValid = true;
          }, (reason: ValidateErrorEntity) => {
            if (!reason.errorFields.some(p => p.errors.some(e => e === errMsg))) {
              this.isTenantValid = true;
            }
          });
        }
      });
      return Promise.resolve();
    };
    return {
      validator,
      message: errMsg
    };
  }

  private setDependencies(tenantIndx: number, prop: keyof Tenant, tenantsLength: number) {
    const dependencies: (string | number)[][] = [];
    for (let i = 0; i < tenantsLength; i++) {
      if (i === tenantIndx)
        continue;

      dependencies.push(['data', 'tenants', i, prop]);
    }

    return dependencies;
  }

  render(): ReactNode {
    const listName = this.path(t => t.data.tenants);
    return <>
      <Form.List name={listName}>
        {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
          {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
          title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> HCP Tenant</Button>}>
          {fields.map(({ key, name, ...restField }, indx) => <Space key={key} className="xm-form-smaller xm-form-no-message">
            <Form.Item {...restField} name={[name, path(t => t.alias)]} rules={[{ required: true, whitespace: true }, this.validateTenant(indx, 'alias', uniqueAliasErrMsg)]} dependencies={this.setDependencies(indx, 'alias', fields.length)} {...FormItemFullWrap}>
              <Input placeholder="Alias" />
            </Form.Item>
            <Form.Item {...restField} name={[name, path(t => t.host)]} rules={[{ required: true, whitespace: true }, this.validateTenant(indx, 'host', uniqueHostErrMsg)]} dependencies={this.setDependencies(indx, 'host', fields.length)} {...FormItemFullWrap}>
              <Input placeholder={Label.HOSTNAME_IP} />
            </Form.Item>
            <Form.Item {...restField} name={[name, path(t => t.username)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
              <Input placeholder="Username" />
            </Form.Item>
            <Form.Item {...restField} name={[name, path(t => t.password)]} rules={[{ required: !this.props.editing, whitespace: true }]} {...FormItemFullWrap}>
              <XmInputPassword placeholder="Password" />
            </Form.Item>
            <MinusCircleOutlined title="Remove tenant" onClick={() => op.remove(name)} />
          </Space>)}
        </Card>
        }
      </Form.List>
      <Card  {...HostCfgCardProps} title={Label.REST_API}>
        {AbstractRestDevice.getHostSlice(this.dataClass, this)}
        {AbstractRestDevice.getUserPasSlice(this)}
      </Card>
      <Card  {...HostCfgCardProps} title="SNMP">
        {this.snmpHostContextSlice()}
      </Card>
    </>;
  }

}