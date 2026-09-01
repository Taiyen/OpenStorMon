import { WarningOutlined } from "@ant-design/icons";
import { LDAP_PROTOCOL } from "@const/ldap.constants";
import { Ldap, LdapResponseDTO, LdapSave, LdapsResponseDTO } from "@dto/ldap.dto";
import { Button, Card, Form, Input, Modal, ModalFuncProps, Spin, Tabs } from "antd";
import axios, { AxiosError, AxiosResponse } from "axios";
import { useState } from "react";
import { XmHelp } from "src/component/help/XmHelp";
import { XmModal } from "src/component/modal/XmModal";
import useGetApiData from "src/hook/useGetApiData";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { postApi, putApi } from "src/util/apiCalls";
import { useManagementStore } from "../store/storeUserManagement";
import "./Ldap.less";
import LdapForm, { whiteSpace } from "./LdapForm";

const LdapConfiguration = () => {
  const [apiData, , loading] = useGetApiData<Ldap[], LdapsResponseDTO>("/api/ldap/v1", "Failed to get LDAP config list", [], () => ([]));
  const [apiLastChange, setApiLastChange] = useState<Ldap[]>(apiData);
  const [deleteModal, contextModalDelete] = useDeleteModal();
  const [addModalVisible, setAddModalVisible] = useState(false);
  const toggleAddModalVisible = () => setAddModalVisible(prev => !prev);
  const [configs, setConfigs] = useState<Ldap[]>([]);
  const [activeTab, setActiveTab] = useState<string>(configs[0]?.label);
  const [configChange, setConfigChange] = useState<Record<string, boolean>>({});
  const setLdapUpdated = useManagementStore(s => s.setLdapUpdated);;
  const [addForm] = Form.useForm<FormLabel>();

  if (loading) {
    return <div style={{ display: 'flex', justifyContent: 'center' }}>
      <Spin style={{ position: 'fixed', top: '50%' }} />
    </div>;
  }

  if (apiLastChange !== apiData) {
    setApiLastChange(apiData);
    setConfigs(apiData);
  }

  const handleDelete = (key: string) => {
    const { label, ldap_id } = configs.find(({ ldap_id }) => ldap_id === key);
    function changeConfigs() {
      setConfigs(prev => {
        const newConfigs = prev.filter(({ ldap_id }) => ldap_id !== key);
        if (activeTab === key)
          setActiveTab(newConfigs[0] ? newConfigs[0].ldap_id : null);

        return newConfigs;
      });
      setLdapUpdated(Date.now());
    }

    if (key.startsWith("new_")) {
      deleteModal(label, changeConfigs);
      return;
    }

    deleteModal(label, () => {
      axios.delete(`/api/ldap/v1/${ldap_id}`).then(
        changeConfigs,
        (reason: AxiosError) => Log.error(`Failed to delete LDAP configuration '${label}'`, reason)
      );
    });
  };

  const handleSave = (id: string, payload: LdapSave,) => {
    function syncState({ data: { data } }: AxiosResponse<LdapResponseDTO, LdapSave>) {
      setActiveTab(data.ldap_id);
      setConfigChange(prev => ({ ...prev, [data.ldap_id]: false }));
      setConfigs(prev => prev.map(config => {
        if (config.ldap_id === id)
          return data;

        return config;
      }));
      setLdapUpdated(Date.now());
    }

    if (id.startsWith('new_'))
      return create(payload, syncState);

    return edit(id, payload, syncState);
  };

  const handleAddConfiguration = ({ label }: FormLabel) => {
    setActiveTab(`new_${label}`);
    setConfigs(prev => ([...prev, { ldap_id: `new_${label}`, ...emptyConfig, label }]));
    toggleAddModalVisible();
  };

  const handleFormChange = (name: string) => {
    setConfigChange(prev => ({ ...prev, [name]: true }));
  };

  return (
    <Card title={<Header onAdd={toggleAddModalVisible} />} className="xm-ldap-card">
      {configs.length ?
        <Form.Provider onFormChange={handleFormChange}>
          <Tabs
            activeKey={activeTab}
            type="editable-card"
            hideAdd
            onTabClick={(key) => setActiveTab(key)}
            onEdit={handleDelete}
            items={configs.map(item => ({
              key: item.ldap_id,
              label: <TabLabel change={item.ldap_id.startsWith("new_") || configChange[item.ldap_id]} title={item.label} onClick={() => { setActiveTab(item.ldap_id); }} />,
              children:
                <LdapForm
                  onSave={handleSave}
                  key={item.ldap_id}
                  tabLabel={item.label}
                  ldap={item}
                />
            }))}>
          </Tabs>
        </Form.Provider>
        : <span className="xm-no-ldap-cfg">No LDAP configuration yet.</span>
      }
      <XmModal
        title="Create new LDAP configuration"
        open={addModalVisible}
        onOk={() => addForm.submit()}
        onCancel={toggleAddModalVisible}
        afterClose={() => addForm.resetFields()}
        footer={null}
        closable={false}
        width={350}
        centered
        mask={XmModal.MASK_NOT_CLOSABLE}
        className='xm-ldap-modal'
      >
        <Form name='xm-ldap-new-configuration-label'
          form={addForm}
          onFinish={handleAddConfiguration}
        >
          <div className="xm-form-body">
            <Form.Item name="label"
              rules={[
                { required: true, message: 'Set name for new LDAP Configuration!' },
                { validator: differentName(configs.map(({ label }) => label)) },
                GLOB.TitleCharactersValidatorRule,
                whiteSpace
              ]}
            >
              <Input ref={r => setTimeout(() => {
                r?.focus();
              })} placeholder="Name" />
            </Form.Item>
          </div>
          <ModalFormFooter onCancel={toggleAddModalVisible} />
        </Form>
      </XmModal>
      {contextModalDelete}
    </Card>
  );
};

const create = (payload: LdapSave, onResolve: (value: AxiosResponse<LdapResponseDTO, LdapSave>) => void) => {
  return postApi<LdapResponseDTO, LdapSave>(`/api/ldap/v1`, payload).then(
    response => {
      onResolve(response);
      Log.success(`Successfully created configuration with name '${payload.label}'`);
    },
    (reason: AxiosError) => Log.error(`Failed to create configuration with name '${payload.label}'`, reason)
  );
};

const edit = (id: string, payload: LdapSave, onResolve: (value: AxiosResponse<LdapResponseDTO, LdapSave>) => void) => {
  return putApi<LdapResponseDTO, LdapSave>(`/api/ldap/v1/${id}`, payload).then(
    response => {
      onResolve(response);
      Log.success(`LDAP configuration '${payload.label}' updated`);
    },
    (reason: AxiosError) => Log.error(`Failed to edit LDAP configuration '${payload.label}'`, reason)
  );
};

const emptyConfig: Omit<Ldap, 'ldap_id'> = {
  label: "",
  url: [''],
  protocol: LDAP_PROTOCOL.ldap,
  base_dn: "",
  group_base: "",
  group_object_class: "group",
  group_filter_type: 'group',
  group_filter_attribute: "member",
  group_filter_match: "dn",
  primary_group_group_attr: "objectSid",
  primary_group_user_attr: "primaryGroupID",
  user_base: "",
  user_object_class: "user",
  user_filter_attribute: "userPrincipalName",
  required_user_group: "",
  user_prefix: "",
  user_postfix: "",
  full_dn_auth: false,
  groups: []
};

const Header = ({ onAdd }: { onAdd: () => void; }) => {
  return (
    <div className="xm-ldap-header">
      <Button key="AddConfiguration" onClick={onAdd} >{"Add Configuration"}</Button>
      <XmHelp key="HeaderHelp" className="help-icon" title="LDAP configuration documentation" href="https://xormon.com/ldap.php" />
    </div>
  );
};

interface FormLabel { label: string; };
const differentName = (existingLabels: string[]) => (_, value: string) => {
  if (existingLabels.includes(value))
    return Promise.reject(new Error("LDAP Configuration with this name already exists!"));

  return Promise.resolve();
};

function useDeleteModal(modalProps?: ModalFuncProps): [(label: string, onOk: () => void) => void, React.ReactElement] {
  const [modal, contextHolder] = Modal.useModal();

  function showModal(label: string, onOk: () => void) {
    modal.confirm({
      ...modalProps,
      className: 'xm-ldap-modal',
      bodyStyle: { padding: 0 },
      icon: false,
      centered: true,
      onOk: onOk,
      content: (
        <div className="delete-alert-title">
          <WarningOutlined
            className="delete-alert-icon"
            style={{ fontSize: "3.5em" }} />
          <div className="delete-alert-title-text">
            <div><b>DELETE</b></div>
            <div>Are you sure you want to delete configuration <b>{label}</b>?</div>
          </div>
        </div>
      )
    });
  }

  return [showModal, contextHolder];
}

interface TabLabelProps {
  title: string;
  onClick: React.MouseEventHandler<HTMLSpanElement>;
  change: boolean;
}

const TabLabel = ({ title, onClick, change }: TabLabelProps) => {
  return (
    <div className="tab-label">
      <span onClick={onClick}>
        {change ? `${title}*` : title}
      </span>
    </div>
  );
};




interface ModalFormFooterProps {
  onCancel?: React.MouseEventHandler<HTMLElement>;
}

export const ModalFormFooter = ({ onCancel }: ModalFormFooterProps) => {
  return (
    <div className="xm-modal-footer">
      <Button onClick={onCancel}>Cancel</Button>
      <Form.Item className="" noStyle>
        <Button type="primary" htmlType="submit" >Ok</Button>
      </Form.Item>
    </div>
  );
};

export default LdapConfiguration;