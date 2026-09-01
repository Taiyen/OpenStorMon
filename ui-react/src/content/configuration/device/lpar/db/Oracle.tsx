import { DeleteOutlined, EditOutlined, InfoCircleOutlined, MinusCircleOutlined, MinusSquareOutlined, PlusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { MenuGroupDTO as MenuGroup, MenuGroupDTO, MenuGroupResponseDTO, MenuGroupSubsystems } from '@dto/menuGroup.dto';
import { Export } from '@dto/pageResponse.dto';
import { HostService } from '@hostcfgs/hostcfgData.types';
import { OracledbProps } from '@hostcfgs/oracledb.data';
import { Button, Card, Col, Divider, Form, FormListFieldData, FormListOperation, Input, Popconfirm, Row, Select, Space, Tooltip, Typography } from 'antd';
import { NamePath } from "antd/es/form/interface";
import { DefaultOptionType } from 'antd/es/select';
import axios, { AxiosError } from 'axios';
import React from 'react';
import { XmAsyncButton } from 'src/component/asyncButton/XmAsyncButton';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { getApi, postApi, putApi } from 'src/util/apiCalls';
import { nameof } from 'ts-simple-nameof';
import { XmInputPassword } from '../../../../../component/inputPassword/XmInputPassword';
import { FormItemFullWrap, HostCfgCardProps } from '../../../../../data/props';
import { HostCfgItem } from '../../ConfigurationTypes';
import { AbstractPlatform, PlatformState } from '../AbstractPlatform';

const { Link } = Typography;

enum DbType {
  Standalone = 'Standalone', RAC = 'RAC Standalone', Multitenant = 'Multitenant', RACMultitenant = 'RAC Multitenant'
}

enum LicType {
  RAC = 'RAC', nonRAC = 'nonRAC'
}

interface MenuGroupOption extends DefaultOptionType {
  node: string;
}

class OracleState implements PlatformState<OracledbProps, { groupCls: Record<string, string>; }> {
  data: HostCfgItem<OracledbProps>[];
  dialog: Partial<{ groupCls: Record<string, string>; }>;
  cfgInEdit: HostCfgItem<OracledbProps>;
  modalVisible: boolean;
  actionName: string;
  timestamp: number;
  saving: boolean;
  canAddDevice: boolean;
  proxyColumn: boolean;
  menuGroups: MenuGroup[] = [];
  subMenuGroups: MenuGroup[] = [];
  newLabel = '';
  renMgroup: MenuGroup = null;
  renSubMgroup: MenuGroup = null;
  key?: string;
  useReset?: boolean;
  export?: Export;
}

function path(selector: (props: HostService) => unknown) {
  return nameof<HostService>(selector);
}

export default class Oracle extends AbstractPlatform<OracledbProps, { groupCls: Record<string, string>; }, OracleState> {

  readonly state: OracleState;

  protected installUrl = "https://xormon.com/install-database.php#OracleDB";

  constructor(props) {
    super(props, HwTypeKey.ORACLEDB, OracledbProps);

    this.state = {
      data: [],
      dialog: {},
      cfgInEdit: null,
      modalVisible: false,
      actionName: '',
      timestamp: null,
      saving: false,
      canAddDevice: false,
      proxyColumn: false,
      menuGroups: [],
      subMenuGroups: [],
      newLabel: '',
      renMgroup: null,
      renSubMgroup: null,
      key: "xmHostCfgModal",
      useReset: false,
      export: {
        fileName: "devices_export",
        method: "POST",
        url: "/api/exporter/v1/values",
        body: {
          headers: ["Device", "Hostname", "Description"],
          values: this.mapValues([])
        }
      }
    };
  }

  private readonly menuGroupSort = (a: MenuGroup, b: MenuGroup) => {
    return GLOB.naturalSort(a.label, b.label);
  };

  private menuGroupToOpt(menuGroup: MenuGroup, isMain = true): MenuGroupOption {
    return {
      node: menuGroup.label,
      label: <div className="xm-option-actions">
        <span title={menuGroup.label}>{menuGroup.label}</span>
        <div className="xm-option-actions-float">
          <Button title="Rename label" className="hover-info" type="text" icon={<EditOutlined />} onClick={e => {
            isMain ? this.setState({ renMgroup: { ...menuGroup } }) : this.setState({ renSubMgroup: { ...menuGroup } });
          }} />
          <Popconfirm title={<span>Delete fabric label <strong>{menuGroup.label}</strong>?</span>} okText="Delete"
            onConfirm={e => {
              return axios.delete(API_URL.MENUGROUP + '/' + menuGroup.group_id).then(() => {
                if (isMain) {
                  this.setState({
                    menuGroups: this.state.menuGroups.filter(f => f.group_id !== menuGroup.group_id),
                    cfgInEdit: { ...this.state.cfgInEdit, data: { ...this.state.cfgInEdit.data, main_group_id: null } }
                  });
                }
                else {
                  this.setState({
                    subMenuGroups: this.state.subMenuGroups.filter(f => f.group_id !== menuGroup.group_id),
                    cfgInEdit: { ...this.state.cfgInEdit, data: { ...this.state.cfgInEdit.data, sub_group_id: null } }
                  });
                }
                const namePath: NamePath<HostCfgItem<OracledbProps>> = isMain ? ["data", "main_group_id"] : ["data", "sub_group_id"];
                const menuNamePath: NamePath = isMain ? ["data", "main_group"] : ["data", "sub_group"];
                if (this.formRef.current.getFieldValue(namePath) === menuGroup.group_id) {
                  this.formRef.current.setFieldValue(namePath, null);
                  this.formRef.current.setFieldValue(menuNamePath, null);
                }
                if (isMain) {
                  this.formRef.current.setFieldValue(["data", "sub_group_id"], null);
                  this.formRef.current.setFieldValue(["data", "sub_group"] as NamePath, null);
                }
              }, (reason: AxiosError) => Log.error('Failed to delete menu group!', reason));
            }}>
            <Button title="Delete label" className="hover-danger" type="text" icon={<DeleteOutlined />}
              onClick={e => {
                e.stopPropagation();
                e.preventDefault();
              }} />
          </Popconfirm>
        </div>
      </div>, value: menuGroup.group_id
    };
  }

  private addMenuGroup(type: MenuGroupSubsystems) {
    const promise = postApi<MenuGroupResponseDTO, MenuGroup>(API_URL.MENUGROUP, { label: this.state.newLabel, type: type }).then(response => {
      if (type === MenuGroupSubsystems.MENUGROUP) {
        this.setState({ menuGroups: [response.data.data as MenuGroupDTO, ...this.state.menuGroups] });
      } else {
        this.setState({ subMenuGroups: [response.data.data as MenuGroupDTO, ... this.state.subMenuGroups] });
      }
      this.setState({ newLabel: '' });
    }, (reason: AxiosError) => Log.error('Failed to add menugroup label!', reason));
    return promise;
  }

  componentDidMount(): void {
    super.componentDidMount();
    getApi<MenuGroupResponseDTO>(API_URL.MENUGROUP + '/' + MenuGroupSubsystems.MENUGROUP, this.abortCtrl.signal).then(response => {
      if (Array.isArray(response.data.data)) {
        this.setState({
          menuGroups: response.data.data.toSorted(this.menuGroupSort)
        });
      } else {
        this.setState({
          menuGroups: [response.data.data]
        });
      }
    }, (reason: AxiosError) => Log.error('Failed to get menugroups!', reason));
    getApi<MenuGroupResponseDTO>(API_URL.MENUGROUP + '/' + MenuGroupSubsystems.SUBMENUGROUP, this.abortCtrl.signal).then(response => {
      if (Array.isArray(response.data.data)) {
        this.setState({
          subMenuGroups: response.data.data.sort(this.menuGroupSort)
        });
      } else {
        this.setState({
          subMenuGroups: [response.data.data]
        });
      }
    }, (reason: AxiosError) => Log.error('Failed to get menugroups!', reason));
  }


  private getHostForm(name: string[], title: string, type: DbType, required: boolean) {
    const groupName = name.join('');
    const typed = DbType[type];
    const isMultitenant = typed === DbType.Multitenant || typed === DbType.RACMultitenant;
    const isRAC = typed === DbType.RACMultitenant || typed === DbType.RAC;
    const hostName = isRAC ? 'Instance' : 'Host';
    return <Form.List name={name}>
      {(fields: FormListFieldData[], op: FormListOperation, meta: { errors: React.ReactNode[]; warnings: React.ReactNode[]; }) => <Card
        {...HostCfgCardProps} bodyStyle={{ paddingLeft: '1em' }}
        title={title}
        extra={isRAC && <Button className="xm-card-button" onClick={() => op.add(new HostService())}><PlusOutlined /> {hostName}</Button>}>
        {fields.filter((value, index) => isRAC || index === 0).map(({ key, name, ...restField }) => <div key={key} className={`xm-form-group ${this.state.dialog.groupCls?.[groupName + key] || ''}`}>
          <Row>
            <Col span={22}>
              <Form.Item {...restField} name={[name, path(t => t.host)]} label={hostName} rules={[{ required: required, whitespace: true }]} {...FormItemFullWrap}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={1} />
            <Col span={1}>
              {isRAC && fields.length > 1 ? <MinusSquareOutlined title={`Remove ${hostName}`} className='hover-danger xm-form-icon-btn'
                onClick={() => op.remove(name)}
                onMouseEnter={() => this.setState({ dialog: { groupCls: { ...this.state.dialog.groupCls, [groupName + key]: 'xm-form-group-remove' } } })}
                onMouseLeave={() => this.setState({ dialog: { groupCls: { ...this.state.dialog.groupCls, [groupName + key]: '' } } })} />
                : null}
            </Col>
          </Row>
          <Row>
            <Col span={22}>
              <Form.Item {...restField} name={[name, path(t => t.service)]} label="Service" rules={[{ required: required, whitespace: true }]} {...FormItemFullWrap}>
                <Input />
              </Form.Item>
            </Col>
          </Row>
          {isMultitenant && <Form.List name={[name, path(t => t.pdbs)]}>
            {(fields: FormListFieldData[], op: FormListOperation) => fields.map(({ key, name, ...restField }) => <Row key={key}>
              <Col span={22}>
                <Form.Item {...restField} name={[name]} label="PDB service" rules={[{ whitespace: true }]} {...FormItemFullWrap}>
                  <Input />
                </Form.Item>
              </Col>
              <Col span={1}>
                <PlusCircleOutlined title="Add PDB service" className='hover-info xm-form-icon-btn' onClick={() => op.add()} />
              </Col>
              <Col span={1}>
                {fields.length > 1 ? <MinusCircleOutlined title="Remove PDB service" className='hover-danger xm-form-icon-btn'
                  onClick={() => op.remove(name)} /> : null}
              </Col>
            </Row>)}
          </Form.List>}
        </div>
        )}
      </Card>
      }
    </Form.List>;
  }

  protected mainGroupSlice(isMain = true) {
    const group = isMain ? this.state.renMgroup : this.state.renSubMgroup;

    return <>
      <XmModal open={!!group?.group_id} title={`Rename ${isMain ? "menu" : "sub menu"} group label`} okText="Rename"
        onCancel={e => isMain ? this.setState({ renMgroup: null }) : this.setState({ renSubMgroup: null })}
        onOk={e => {
          if (this.state.menuGroups.some(f => f.label === group.label && f.group_id !== group.group_id)) {
            Log.warn(`Menu group label ${group.label} already in use!`);
            return;
          }
          return putApi<MenuGroupResponseDTO, MenuGroup>(API_URL.MENUGROUP + '/' + group.group_id, group).then(response => {
            isMain
              ?
              this.setState({ renMgroup: null, menuGroups: this.state.menuGroups.map(f => f.group_id === group.group_id ? response.data.data : f) as MenuGroupDTO[] })
              :
              this.setState({ renSubMgroup: null, subMenuGroups: this.state.subMenuGroups.map(f => f.group_id === group.group_id ? response.data.data : f) as MenuGroupDTO[] });
          }, (reason: AxiosError) => Log.error(`Failed to rename ${isMain ? "menu" : "sub menu"} group!`, reason));
        }}>
        <Input autoFocus value={group?.label} onChange={e => isMain ? this.setState({ renMgroup: { ...group, label: e.target.value } })
          : this.setState({ renSubMgroup: { ...group, label: e.target.value } })}
          ref={r => {
            if (!r) return;
            setTimeout(() => {
              r.input.focus();
            });
          }} />
      </XmModal>
      <Form.Item label={`${isMain ? "Menu" : "Sub Menu"} name`} id={isMain ? "mainsssss" : "subsssss"} name={isMain ? ["data", "main_group_id"] : ["data", "sub_group_id"]}>
        <XmSelect ignoreReadonly disabled={isMain ? false : !this.state.cfgInEdit?.data.main_group_id} showSearch={{ optionFilterProp: 'node' }} optionLabelProp="node" popupRender={menu => (
          <>
            {menu}
            <Divider style={{ margin: '8px 0' }} />
            <Space style={{ padding: '0 8px 4px' }}>
              <Input
                placeholder="New menu label"
                value={this.state.newLabel}
                onChange={e => this.setState({ newLabel: e.target.value })}
              />
              <XmAsyncButton type="text" icon={<PlusOutlined />} onClickAsync={() => this.addMenuGroup(isMain ? MenuGroupSubsystems.MENUGROUP : MenuGroupSubsystems.SUBMENUGROUP)}
                disabled={this.state.newLabel.length < 1 || (isMain ? this.state.menuGroups : this.state.subMenuGroups).some(f => f.label === this.state.newLabel)}>
                Add label
              </XmAsyncButton>
            </Space>
          </>
        )} options={(isMain ? this.state.menuGroups : this.state.subMenuGroups).map(f => this.menuGroupToOpt(f, isMain))}
          getPopupContainer={(triggerNode: HTMLElement) => triggerNode.parentNode as HTMLElement}
        />
      </Form.Item>
    </>;
  }



  protected getFormItems(cfg: HostCfgItem<OracledbProps>): React.ReactNode {
    return <>
      {this.commonCard()}
      <Card {...HostCfgCardProps} title="Menu groups">
        {this.mainGroupSlice()}
        {this.mainGroupSlice(false)}
      </Card>

      <Card {...HostCfgCardProps} title="Connection">

        <Tooltip title={
          <span>Configure global ORACLE_HOME path in Settings &rarr; Application &rarr; Advanced.<br /><Link target="_blank" href='https://xormon.com/install-database.php#OracleDB'>See Documentation</Link></span>
        }>
          <Form.Item name={this.path(t => t.data.driver)} label="ORACLE_HOME" rules={[{ required: false, whitespace: true }]}>
            <Input
              placeholder='optional'
              suffix={
                <Tooltip title={
                  <span>Configure global ORACLE_HOME path in Settings &rarr; Application &rarr; Advanced.<br /><Link target="_blank" href='https://xormon.com/install-database.php#OracleDB'>See Documentation</Link></span>
                }>
                  <InfoCircleOutlined style={{ color: 'rgba(0,0,0,.45)' }} />
                </Tooltip>
              }
            />
          </Form.Item>
        </Tooltip>

        <Form.Item label="DB type" name={this.path(t => t.data.type)} rules={[{ required: true }]} >
          <XmSelect ignoreReadonly onSelect={(value: string, option) => this.formRef.current.setFieldValue(this.path(t => t.data.licType), value.includes('RAC') ? LicType.RAC : LicType.nonRAC)}>
            {Object.entries(DbType).map(([key, val]) => <Select.Option key={key} value={key}>{val}</Select.Option>)}
          </XmSelect>
        </Form.Item>

        {this.getPort('Port', this.path(t => t.data.port))}

        <Form.Item name={this.path(t => t.data.username)} label="Username" rules={[{ required: true, whitespace: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name={this.path(t => t.data.password)} label="Password" rules={[{ required: !this.isEdit() }]}>
          <XmInputPassword />
        </Form.Item>

      </Card>

      {this.getHostForm(this.path(t => t.data.hosts) as string[], "Host Options", this.state.cfgInEdit?.data.type as DbType, true)}

      {this.getHostForm(this.path(t => t.data.dataguard) as string[], "Data Guard", this.state.cfgInEdit?.data.type as DbType, false)}

    </>;
  }
}
