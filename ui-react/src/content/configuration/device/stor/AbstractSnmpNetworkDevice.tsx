import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import { Fabric, FabricResponseDTO, FabricsResponseDTO, SaveFabric } from "@dto/fabric.dto";
import { BaseDeviceProps, FabricProps, SnmpNetworkDeviceProps, VfIdProps } from "@hostcfgs/deviceProps";
import { SnmpVersion } from "@hostcfgs/hostcfgData.types";
import { Button, Divider, Form, Input, InputNumber, Modal, Popconfirm, Space } from "antd";
import { DefaultOptionType } from "antd/es/select";
import axios, { AxiosError } from "axios";
import React from "react";
import { XmAsyncButton } from "src/component/asyncButton/XmAsyncButton";
import { XmSelect } from "src/component/select/XmSelect";
import { API_URL } from "src/data/Api";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { getApi, postApi, putApi } from "src/util/apiCalls";
import { nameof } from "ts-simple-nameof";
import { XmHelp } from "../../../../component/help/XmHelp";
import { HostCfgItem } from "../ConfigurationTypes";
import { AbstractDevice } from "./AbstractDevice";
import { AbstractSnmpDevice, SnmpDeviceState } from "./AbstractSnmpDevice";

interface FabricOption extends DefaultOptionType {
  node: string;
}

interface SnmpNetworkDeviceState extends SnmpDeviceState, FabricState {
}

export class FabricState {
  fabrics: Fabric[];
  newLabel: string;
  renFabric: Fabric;
}

type FabricType = HostCfgItem<BaseDeviceProps & FabricProps & VfIdProps>;

function path(selector: (props: FabricType) => unknown) {
  return nameof<FabricType>(selector).split('.');
}

export abstract class AbstractSnmpNetworkDevice<P extends SnmpNetworkDeviceProps> extends AbstractSnmpDevice<P, SnmpNetworkDeviceState> {

  public isProxySupported(): boolean {
    return false;
  }

  private static fabricSort(a: Fabric, b: Fabric) {
    return GLOB.naturalSort(a.label, b.label);
  }

  protected getInitialState() {
    return { ...this.getInitialBaseState(), fabrics: [], newLabel: '', renFabric: null };
  }

  componentDidMount(): void {
    super.componentDidMount?.();
    void AbstractSnmpNetworkDevice.getFabrics(this.abortCtrl.signal).then(fabrics => fabrics && this.setState({ fabrics: fabrics }));
  }

  static getFabrics(abortSignal: AbortSignal) {
    return getApi<FabricsResponseDTO>(API_URL.FABRIC, abortSignal).then(response => {

      return response.data.data.sort((a, b) => AbstractSnmpNetworkDevice.fabricSort(a, b));

    }, (reason: AxiosError) => Log.error('Failed to get fabrics!', reason));
  }

  static fabricSlice(cmp: AbstractDevice<BaseDeviceProps & FabricProps, FabricState>) {
    const addFabric = (e: React.MouseEvent) => {
      const promise = postApi<FabricResponseDTO, SaveFabric>(API_URL.FABRIC, { label: cmp.state.newLabel }).then(response => {
        cmp.setState({ fabrics: [response.data.data, ...cmp.state.fabrics] });
        cmp.setState({ newLabel: '' });
      }, (reason: AxiosError) => Log.error('Failed to add fabric label!', reason));
      return promise;
    };
    const fabricToOpt = (fabric: Fabric): FabricOption => {
      return {
        node: fabric.label,
        label: <div className="xm-option-actions">
          <span title={fabric.label}>{fabric.label}</span>
          <div className="xm-option-actions-float">
            <Button title="Rename label" className="hover-info" type="text" icon={<EditOutlined />} onClick={e => {
              cmp.setState({ renFabric: { ...fabric } });
            }} />
            <Popconfirm title={<span>Delete fabric label <strong>{fabric.label}</strong>?</span>} okText="Delete"
              onConfirm={e => {
                return axios.delete(API_URL.FABRIC + '/' + fabric.fabric_id).then(() => {
                  cmp.setState({ fabrics: cmp.state.fabrics.filter(f => f.fabric_id !== fabric.fabric_id) });
                  const namePath = path(t => t.data.fabric_id);
                  if (cmp.props.form.getFieldValue(namePath) === fabric.fabric_id)
                    cmp.props.form.setFieldValue(namePath, null);
                }, (reason: AxiosError) => Log.error('Failed to delete fabric!', reason));
              }}>
              <Button title="Delete label" className="hover-danger" type="text" icon={<DeleteOutlined />}
                onClick={e => {
                  e.stopPropagation();
                  e.preventDefault();
                }} />
            </Popconfirm>
          </div>
        </div>, value: fabric.fabric_id
      };
    };
    return <>
      <Modal destroyOnHidden open={!!cmp.state.renFabric?.fabric_id} title="Rename fabric label" okText="Rename"
        onCancel={e => cmp.setState({ renFabric: null })}
        onOk={e => {
          if (cmp.state.fabrics.some(f => f.label === cmp.state.renFabric.label && f.fabric_id !== cmp.state.renFabric.fabric_id)) {
            Log.warn(`Fabric label ${cmp.state.renFabric.label} already in use!`);
            return;
          }
          return putApi<FabricResponseDTO, Fabric>(API_URL.FABRIC + '/' + cmp.state.renFabric.fabric_id, cmp.state.renFabric).then(response => {
            cmp.setState({ renFabric: null, fabrics: cmp.state.fabrics.map(f => f.fabric_id === cmp.state.renFabric.fabric_id ? cmp.state.renFabric : f) });
          }, (reason: AxiosError) => Log.error('Failed to rename fabric!', reason));
        }}>
        <Input autoFocus value={cmp.state.renFabric?.label} onChange={e => cmp.setState({ renFabric: { ...cmp.state.renFabric, label: e.target.value } })}
          ref={r => {
            if (!r) return;
            setTimeout(() => {
              r.input.focus();
            });
          }} />
      </Modal>
      <Form.Item label="Fabric name" name={path(t => t.data.fabric_id)}>
        <XmSelect ignoreReadonly showSearch={{ optionFilterProp: 'node' }} optionLabelProp="node" popupRender={menu => (
          <>
            {menu}
            <Divider style={{ margin: '8px 0' }} />
            <Space style={{ padding: '0 8px 4px' }}>
              <Input
                placeholder="New fabric label"
                value={cmp.state.newLabel}
                onChange={e => cmp.setState({ newLabel: e.target.value })}
              />
              <XmAsyncButton type="text" icon={<PlusOutlined />} onClickAsync={addFabric}
                disabled={cmp.state.newLabel.length < 1 || cmp.state.fabrics.some(f => f.label === cmp.state.newLabel)}>
                Add label
              </XmAsyncButton>
            </Space>
          </>
        )} options={cmp.state.fabrics.map(f => fabricToOpt(f))} />
      </Form.Item>
    </>;
  }

  protected snmpHostFabricSlice() {
    return <>
      {AbstractSnmpNetworkDevice.fabricSlice(this)}
      {this.snmpHostSlice()}
      {this.state.version === SnmpVersion.SNMPv3 ? AbstractSnmpNetworkDevice.vfIdSlice(this) : null}
    </>;
  }

  static vfIdSlice(cmp: AbstractDevice<BaseDeviceProps & VfIdProps>) {
    return <Form.Item className="xm-form-item-extra" label="Virtual fabric ID" name={path(t => t.data.vfId)}
      rules={[{ type: 'number', min: 1, max: 128 }]} extra={<XmHelp title="Set only for Virtual Switch. VF:ID possible range 1-128." href={null} />}>
      <InputNumber min={1} max={128} />
    </Form.Item>;
  }
}
