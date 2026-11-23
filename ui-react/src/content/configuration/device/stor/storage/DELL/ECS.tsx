import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { EcsProps, Vdc } from "@hostcfgs/ecs.data";
import { ValidateErrorEntity } from '@rc-component/form/es/interface';
import { Button, Card, Form, Input, Space } from "antd";
import { Rule, RuleObject } from "antd/es/form";
import { FormListFieldData, FormListOperation } from "antd/es/form/FormList";
import React, { ReactNode } from "react";
import { Log } from "src/service/log.service";
import { nameof } from "ts-simple-nameof";
import { XmHelp } from "../../../../../../component/help/XmHelp";
import { XmInputPassword } from "../../../../../../component/inputPassword/XmInputPassword";
import { FormItemFullWrap, HostCfgCardProps } from "../../../../../../data/props";
import { AbstractDevice } from "../../AbstractDevice";
import { DeviceRegisterDecorator } from "../../deviceRegister";

function path(selector: (props: Vdc) => unknown) {
  return nameof<Vdc>(selector);
}

const uniqueErrMsg = 'Nodes must be unique!';

@DeviceRegisterDecorator
export class ECS extends AbstractDevice<EcsProps> {

  static readonly HW_TYPES = [HwTypeKey.ECS];

  protected readonly dataClass = EcsProps;

  private isNodeValid = true;

  public isProxySupported(): boolean {
    return false;
  }

  getNewHwType(): HwTypeKey {
    return ECS.HW_TYPES[0];
  }

  private validateNodeAddress(vdcIndx: number): Rule {
    const form = this.props.form;
    const validator: RuleObject['validator'] = (rule, value: string) => {
      if (!value?.trim()) {
        return Promise.resolve();
      }
      const vdcs: Vdc[] = form.getFieldValue(this.path(t => t.data.vdc));
      if (vdcs[vdcIndx]?.node1 == vdcs[vdcIndx]?.node2 || vdcs.some((vdc, indx) => vdcIndx != indx && (vdc?.node1 == value || vdc?.node2 == value))) {
        Log.warn(uniqueErrMsg);
        this.isNodeValid = false;
        return Promise.reject(new Error(uniqueErrMsg));
      }
      setTimeout(() => {
        if (!form.isFieldsValidating() && !this.isNodeValid) {
          form.validateFields().then(res => {
            this.isNodeValid = true;
          }, (reason: ValidateErrorEntity) => {
            if (!reason.errorFields.some(p => p.errors.some(e => e === uniqueErrMsg))) {
              this.isNodeValid = true;
            }
          });
        }
      });
      return Promise.resolve();
    };
    return {
      validator,
      message: uniqueErrMsg
    };
  }

  render(): ReactNode {
    return <Form.List name={this.path(t => t.data.vdc)}>
      {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
        {...HostCfgCardProps} styles={{ body: { paddingLeft: '1em' } }}
        title={<Button className="xm-card-button" onClick={() => op.add()}><PlusOutlined /> ECS VDC</Button>}
        extra={<XmHelp href="https://xormon.com/storage/monitoring/EMC/EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php#ECS" />}>
        {fields.map(({ key, name, ...restField }, indx) => <Space key={key} className="xm-form-smaller xm-form-no-message">
          <Form.Item {...restField} name={[name, path(t => t.alias)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
            <Input placeholder="Alias" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.node1)]} rules={[{ required: true, whitespace: true }, this.validateNodeAddress(indx)]}  {...FormItemFullWrap}>
            <Input placeholder="Node 1" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.node2)]} rules={[{ whitespace: true }, this.validateNodeAddress(indx)]} {...FormItemFullWrap}>
            <Input placeholder="Node 2" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.username)]} rules={[{ required: true, whitespace: true }]} {...FormItemFullWrap}>
            <Input placeholder="Username" />
          </Form.Item>
          <Form.Item {...restField} name={[name, path(t => t.password)]} {...FormItemFullWrap}
            rules={[{ required: this.props.cfg.data.vdc.length > name && !this.props.editing, whitespace: true }]} >
            <XmInputPassword placeholder="Password" />
          </Form.Item>
          <MinusCircleOutlined title="Remove VDC" onClick={() => op.remove(name)} />
        </Space>)}
      </Card>
      }
    </Form.List>
      ;
  }
}