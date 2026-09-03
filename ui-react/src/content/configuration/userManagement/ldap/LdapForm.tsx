import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { LDAP_PROTOCOL } from "@const/ldap.constants";
import { Ldap, LdapBase, LdapGroupsResponse, LdapProtocol, LdapSave } from "@dto/ldap.dto";
import { ValidatorRule } from '@rc-component/form/es/interface';
import VirtualList from '@rc-component/virtual-list';
import { Button, Checkbox, Col, Form, FormItemProps, Input, InputProps, InputRef, List, Row, Select, SelectProps, Spin, Tooltip } from "antd";
import { CheckboxChangeEvent } from "antd/es/checkbox";
import { FormInstance, Rule } from "antd/es/form";
import { SearchProps } from "antd/es/input/Search";
import { AxiosResponse } from "axios";
import { FC, useEffect, useRef, useState } from "react";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import { ModalFormFooter } from "./Ldap";

const { Option } = Select;

interface FormCred { password: string, login: string, technical?: boolean; };
type Updater = (key: keyof Ldap) => FormItemProps<Ldap>['shouldUpdate'];
interface Props {
  tabLabel: string;
  ldap: Ldap;
  onSave: (id: string, payload: LdapSave) => Promise<void>;
}

const baseDnTip = <div className="input-tooltip-text">{<p>
  Specify common prefix for distinguished name<br />
  e.g. <span className="xm-tooltip-example">dc=xorux,dc=com</span><br />
</p>}</div>;

const requiredGroupTip = <p>
  Specify full DN of group required for users to log-in<br />
  e.g. <span className="xm-tooltip-example">cn=OpenStorMon Users,cn=Groups,dc=example,dc=com</span>
</p>;

const LdapForm: FC<Props> = ({ ldap, tabLabel, onSave }) => {
  const { ldap_id, groups: groupsProp, ...ldapFormData } = ldap;
  const [groups, setGroups] = useState(groupsProp);
  const [prevGroups, setPrevGroups] = useState<string[]>();
  const [shownGroups, setShownGroups] = useState<string[]>([]);
  const [tip, setTip] = useState<JSX.Element>(undefined);
  const [disableSave, setDisableSave] = useState(true);
  const [testModalVisible, setTestModalVisible] = useState(false);
  const toggleTestModalVisible = () => setTestModalVisible(prev => !prev);
  const [form] = Form.useForm<Ldap>();
  const [testForm] = Form.useForm<FormCred>();
  const credentials = useRef<FormCred>({ password: '', login: '' });
  const [apiLoading, setApiLoading] = useState(false);
  const toggleApiLoading = () => setApiLoading(prev => !prev);
  const searchVal = useRef({ value: '', groups: [] });
  const testUsernameInput = useRef<InputRef>();

  useEffect(() => {
    if (testModalVisible) {
      setTimeout(() => {
        testUsernameInput.current?.focus();
      });
    }
  }, [testModalVisible]);

  if (groups !== prevGroups) {
    setPrevGroups(groups);
    setShownGroups(groups.slice(0, numberOfGroupsInOneLoad));
  }

  const updater: Updater = (key) => (prevValues, curValues) => prevValues[key] !== curValues[key];
  const validateForm = () => {
    form.validateFields().then(
      toggleTestModalVisible,
      handleFormFail
    );
  };

  const handleTestModalFormFinish = (values: FormCred) => {
    toggleApiLoading();
    const payload: LdapSave = {
      label: tabLabel,
      ...values,
      ...form.getFieldsValue()
    };

    const onResolve = ({ data }: AxiosResponse<LdapGroupsResponse, LdapSave>) => {
      setDisableSave(false);
      credentials.current = values;
      setGroups(data.data.map(g => g.dn));
      Log.info(<div>LDAP groups loaded for &quot;{tabLabel}&quot;.<br />You can save configuration now.</div>, 5);
    };

    postApi<LdapGroupsResponse, LdapSave>('/api/ldap/v2/test', payload).then(
      onResolve,
      error => Log.error("Failed to test configuration and obtain groups", error)
    ).finally(toggleApiLoading);
    toggleTestModalVisible();
  };

  const handleValueChange = () => {
    setDisableSave(true);
    credentials.current = { password: '', login: '' };
  };
  const handleFinish = (values: Ldap) => {
    toggleApiLoading();
    void onSave(ldap_id, { label: tabLabel, ...values, ...credentials.current }).finally(toggleApiLoading);
  };

  const trimWhiteSpace = ({ target: { value } }: React.ChangeEvent<HTMLInputElement>) => value.trim();
  const handleDisabled = ({ target: { checked } }: CheckboxChangeEvent) => {
    if (checked)
      setDisableSave(false);
  };

  const handleScroll = (e: React.UIEvent<HTMLElement, UIEvent>) => {
    if (searchVal.current.value)
      return;

    if (e.currentTarget.scrollHeight - e.currentTarget.scrollTop <= groupsListHeight) {
      setShownGroups(prev => {
        const multiplier = Math.ceil(prev.length / numberOfGroupsInOneLoad) + 1;

        if (groups.length > numberOfGroupsInOneLoad * multiplier)
          return groups.slice(0, numberOfGroupsInOneLoad * multiplier);

        return groups;
      });
    }
  };

  const handleSearch = (value: string) => {
    searchVal.current = { ...searchVal.current, value };
    if (value) {
      if (!searchVal.current.groups.length)
        searchVal.current = { ...searchVal.current, groups: shownGroups };

      setShownGroups(groups.filter(group => group.includes(value)));
      return;
    }

    setShownGroups(searchVal.current.groups);
    searchVal.current = { ...searchVal.current, groups: [] };
  };

  function getLdapInput({ formItem, ...rest }: LdapInput, disabled: boolean) {
    return <Form.Item shouldUpdate={updater('base_dn')} key={formItem.name} noStyle>
      {({ getFieldValue }) =>
        <Form.Item {...formItem} rules={disabled ? [] : formItem.rules} validateTrigger={['onChange', 'onBlur']}>
          <LdapInput
            {...rest}
            form={form}
            inputProps={{
              ...rest.inputProps,
              onBlur: () => setTip(undefined),
              onFocus: () => setTip(rest.info),
              disabled: !disabled && !apiLoading ? addDisableProp(formItem.name) ? !getFieldValue('base_dn') : false : true
            }}
          />
        </Form.Item>
      }
    </Form.Item>;
  }

  return (
    <>
      <div className="ldap-wrapper">
        <Form
          form={form}
          name={ldap_id}
          onFinishFailed={handleFormFail}
          initialValues={ldapFormData}
          onValuesChange={handleValueChange}
          onFinish={handleFinish}
          className="xm-ldap-form"
        //validateTrigger={['onChange', 'onBlur']}
        >
          <div className="xm-ldap-form-items">
            <Form.Item name="disabled" valuePropName="checked" noStyle>
              <Checkbox className="xm-disable-configuration" onChange={handleDisabled} disabled={apiLoading}>Disable configuration</Checkbox>
            </Form.Item>
            <Form.Item shouldUpdate={updater('disabled')} noStyle>
              {({ getFieldValue }) => {
                const disabled: boolean = getFieldValue('disabled');
                return (<div className="left-side">
                  <div className="urls-item">
                    <Form.Item name='protocol' className="xm-urls-protocol">
                      <ProtocolSelect selectProps={{ disabled: disabled || apiLoading }} />
                    </Form.Item>
                    <Form.List name='url' rules={[atLeastOneURL]}>
                      {(urls, { add, remove }, { errors }) => (
                        <div className="xm-urls-container">
                          {urls.map(({ name, key }) =>
                            <Form.Item shouldUpdate={updater('protocol')} key={key}>
                              {({ getFieldValue }) =>
                                <Form.Item name={name} rules={disabled ? [] : [required]} className="xm-url-item" getValueFromEvent={trimWhiteSpace}>
                                  <Input
                                    addonBefore={getFieldValue('protocol') + "://"}
                                    placeholder="localhost:3269"
                                    autoFocus
                                    disabled={disabled || apiLoading}
                                  />
                                </Form.Item>
                              }
                            </Form.Item>
                          )}
                          <p className="xm-urls-error">{errors}</p>
                        </div>
                      )}
                    </Form.List>
                  </div>
                  <div className="input-helper">{tip}</div>
                  <div className="xm-notice">Note: All RDNs entered below must have following special characters escaped:
                    <Tooltip title="\\ \, \; \&quot; \# \+ \&gt; \= \&lt;"><strong> \ , ; " # + &gt; = &lt; </strong></Tooltip>
                  </div>

                  <div>
                    <div>Base DN</div>
                    <Tooltip
                      title={baseDnTip}
                      placement="bottomLeft"
                      overlayClassName="input-tooltip"
                      mouseLeaveDelay={0}
                    >
                      <Form.Item name="base_dn" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                        <Input
                          className="grid-item"
                          placeholder="dc=xorux, dc=com"
                          onBlur={() => setTip(undefined)}
                          onFocus={() => setTip(baseDnTip)}
                          disabled={!disabled && !apiLoading ? false : true}
                        />
                      </Form.Item>
                    </Tooltip>
                  </div>

                  <div>
                    <div>Required user group (optional)</div>
                    <Tooltip
                      title={requiredGroupTip}
                      placement="bottomLeft"
                      overlayClassName="input-tooltip"
                      mouseLeaveDelay={0}
                    >
                      <Form.Item name="required_user_group" style={{ gridColumn: 1 }} rules={disabled ? [] : [whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                        <Input
                          className="grid-item"
                          placeholder="cn=xm users, dc=xorux, dc=com"
                          onBlur={() => setTip(undefined)}
                          onFocus={() => setTip(requiredGroupTip)}
                          disabled={!disabled && !apiLoading ? false : true}
                        />
                      </Form.Item>
                    </Tooltip>
                  </div>

                  <Tooltip title={<p>
                    Specify full DN of group for readonly users<br />
                    e.g. <span className="xm-tooltip-example">cn=OpenStorMon Readonly,ou=groups,dc=example,dc=com</span>
                  </p>}
                    placement="bottomLeft"
                    overlayClassName="input-tooltip"
                    mouseLeaveDelay={0}>
                    <Form.List name='readonly_user_group'>
                      {(fields, { add, remove }, { errors }) => (
                        <div className="xm-ldap-readonly" >
                          <div className="xm-ldap-readonly-header">Readonly user groups (optional)
                            <Button className="hover-info" ghost title="Add readonly group" size="small"
                              onClick={() => add()}><PlusOutlined /></Button></div>
                          <div className="xm-ldap-readonly-groups">
                            {fields.map(({ key, ...field }) =>
                              <Row key={key || field.name}>
                                <Col span={22}>
                                  <Form.Item {...field}
                                    key={key || field.name}
                                    rules={disabled ? [] : [whiteSpace, required]}
                                    getValueFromEvent={trimWhiteSpace}>
                                    <Input
                                      placeholder="cn=xm-readonly, dc=xorux, dc=com"
                                      autoFocus
                                      disabled={disabled || apiLoading}
                                    />
                                  </Form.Item>
                                </Col>
                                <Col span={2}>
                                  <Button type="text" className="hover-danger" title="Remove this readonly group" onClick={() => remove(field.name)}><MinusCircleOutlined /></Button>
                                </Col>
                              </Row>
                            )}
                            <p className="xm-urls-error">{errors}</p>
                          </div>
                        </div>
                      )}
                    </Form.List>
                  </Tooltip>

                  {inputs.map(ldapInput => (
                    ldapInput.cols ? <Row key={ldapInput.label} gutter={[10, 0]}>
                      {ldapInput.cols.map(li => <Col key={li.label} flex="auto">{getLdapInput(li, disabled)}</Col>)}
                    </Row>
                      : ldapInput.formItem ? getLdapInput(ldapInput, disabled)
                        : <Form.Item key="empty" />
                  ))}


                  <div className="check-box-dn-auth">
                    <Tooltip mouseLeaveDelay={0}
                      title="When checked, user authenticates against LDAP using all specified base DNs (for non-Microsoft AD servers).">
                      <Form.Item name="full_dn_auth" valuePropName="checked">
                        <Checkbox disabled={disabled || apiLoading} >Enable full DN authentication</Checkbox>
                      </Form.Item>
                    </Tooltip>
                  </div>
                  <div className="config-btns">
                    <Button onClick={validateForm} disabled={disabled || apiLoading}>
                      Test configuration and obtain groups
                    </Button>
                    <Button disabled={disableSave || apiLoading} htmlType="submit" type="primary">Save Configuration</Button>
                  </div>
                </div>);
              }}
            </Form.Item>
          </div>
          {apiLoading &&
            <div className="xm-loading-wrapper">
              <Spin />
            </div>
          }
        </Form>
        <List
          className="ldap-groups-list"
          bordered
          header={
            <ListHeaderGroup
              groupNumber={groups.length}
              onSearch={handleSearch}
            />
          }
        >
          <VirtualList<{ group: string, key: string; }>
            itemKey='key'
            data={shownGroups.map((group, indx) => ({ group, key: `ldap-group-${indx}` }))}
            onScroll={handleScroll}
            height={groupsListHeight}
          >
            {item => (
              <List.Item key={item.key}>
                <div className="ldap-group">{item.group}</div>
              </List.Item>
            )}
          </VirtualList>
        </List>
      </div>
      <XmModal
        title="Enter LDAP user credentials"
        open={testModalVisible}
        onCancel={toggleTestModalVisible}
        footer={null}
        closable={false}
        width={350}
        centered
        mask={XmModal.MASK_NOT_CLOSABLE}
        className='xm-ldap-modal'
      >
        <Form name='xm-ldap-get-groups'
          form={testForm}
          onFinish={handleTestModalFormFinish}
          initialValues={{ password: '', login: '' }}
        >
          <div className="xm-form-body">
            <Form.Item name="login" rules={[required, whiteSpace]}>
              <Input ref={testUsernameInput} placeholder="Enter login name" />
            </Form.Item>
            <Form.Item name="password" rules={[required]}>
              <Input type='password' placeholder="Enter user`s password" />
            </Form.Item>
            <div style={{ margin: '-0.5em 0 0' }}>
              No LDAP user credentials are persisted.
            </div>
            {form.getFieldValue('full_dn_auth') && <Tooltip mouseLeaveDelay={0}
              title="When checked, test username must be full DN.
It can be outside of configured base DN paths in the form behind (which is for regular users).">
              <Form.Item name="technical" valuePropName="checked" style={{ margin: '0.5em 0 0' }}>
                <Checkbox>
                  Login using technical account to get list of groups
                </Checkbox>
              </Form.Item>
            </Tooltip>}
          </div>
          <ModalFormFooter onCancel={toggleTestModalVisible} />
        </Form>
      </XmModal>
    </>
  );
};

const numberOfGroupsInOneLoad = 30;
const groupsListHeight = 500;

const handleFormFail = () => Log.info('Fill in all required information first.');
type InputKey = keyof Omit<LdapBase, 'label' | 'url' | 'full_dn_auth' | 'protocol'>;
const dependedInputs = ['user_base', 'group_base', 'user_prefix', 'user_postfix'] as const;
function addDisableProp(key: InputKey) {
  return (dependedInputs as readonly string[]).includes(key);
}

interface ProtocolSelectProps {
  selectProps?: SelectProps;
  value?: LdapProtocol;
  onChange?: (value: LdapProtocol) => void;
}

const ProtocolSelect = ({ value, onChange, selectProps }: ProtocolSelectProps) => (
  <div className="header-scheme">
    <span className="label">Protocol scheme:</span>
    <XmSelect<LdapProtocol>
      {...selectProps}
      value={value}
      className="select-before"
      onChange={onChange}
      style={{ width: '7em' }}
      options={[
        { value: LDAP_PROTOCOL.ldap, label: LDAP_PROTOCOL.ldap },
        { value: LDAP_PROTOCOL.ldaps, label: LDAP_PROTOCOL.ldaps }
      ]}
      ignoreReadonly
    />
  </div>
);

interface LdapInputProps {
  value?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  inputProps?: InputProps;
  label: string;
  info: JSX.Element;
  form: FormInstance<Ldap>;
}

const GROUP_FILTER_ATTRIBUTE = 'Group Filter Attribute';

const LdapInput = ({ value, onChange, inputProps, label, info, form }: LdapInputProps) => {

  const filterType = Form.useWatch('group_filter_type', form) || form.getFieldValue('group_filter_type');

  function isGroupFilter() {
    return label === GROUP_FILTER_ATTRIBUTE;
  }

  function getInput() {
    return <Tooltip
      title={<div className="input-tooltip-text">{info}</div>}
      placement="bottomLeft"
      overlayClassName="input-tooltip"
      mouseLeaveDelay={0}
    ><Input
        className="grid-item"
        {...inputProps}
        style={{ width: isGroupFilter() && filterType === 'group' ? '55%' : undefined }}
        onChange={onChange}
        value={value}
        addonBefore={isGroupFilter() && <Form.Item noStyle name='group_filter_type'>
          <XmSelect
            className="select-before"
            disabled={inputProps.disabled}
            ignoreReadonly
          >
            <Option value="group">Group</Option>
            <Option value="user">User</Option>
          </XmSelect></Form.Item>}
      />
    </Tooltip>;
  }

  return <>
    <div>{label}</div>

    {isGroupFilter() && filterType === 'group' && <Input.Group compact>
      {getInput()}

      <Tooltip
        title={<div className="input-tooltip-text">User's attribute to match group membership.<br />
          e.g. <span className="xm-tooltip-example">dn</span> or <span className="xm-tooltip-example">uid</span><br />
          Filter will then match groups with <span className="xm-tooltip-example">member=dn</span></div>}
        placement="topRight"
        overlayClassName="input-tooltip"
        mouseLeaveDelay={0}
      ><div style={{ display: 'inline' }}>
          <Form.Item noStyle name='group_filter_match' rules={inputProps.disabled ? [] : [required, whiteSpace]}>
            <Input style={{ width: '45%' }} placeholder="Match attribute" disabled={inputProps.disabled}
              addonBefore="Match: " />
          </Form.Item>
        </div>
      </Tooltip>
    </Input.Group>}

    {(!isGroupFilter() || filterType === 'user') && getInput()}
  </>;
};

interface ListHeaderGroupProps extends SearchProps {
  groupNumber: number;
}

const ListHeaderGroup = ({ groupNumber, ...rest }: ListHeaderGroupProps) => (
  <div className="xm-ldap-list-header">
    <div className="label">{`Detected LDAP Groups: ${groupNumber}`}</div>
    <Input.Search className="search-ldap-groups" placeholder="Filter by group DN" {...rest} />
  </div>
);

const atLeastOneURL: ValidatorRule = {
  message: "At least one URL is required!",
  validator(_, value: string[]) {
    if (!value.length)
      return Promise.reject(new Error());

    return Promise.resolve();
  }
};

const isBaseDn: Rule = (formInstance: FormInstance<Ldap>) => ({
  message: "Set 'Base DN' first!",
  validator() {
    if (!formInstance.getFieldValue('base_dn'))
      return Promise.reject(new Error());

    return Promise.resolve();
  }
});

export const whiteSpace: Rule = {
  required: true,
  message: 'Remove whitespace from the beginning and end!',
  validateTrigger: 'onBlur',
  validator(_, value: string) {
    if (value && value.length !== value.trim().length)
      return Promise.reject(new Error());

    return Promise.resolve();
  },
};

const required: Rule = {
  required: true,
  message: 'This field is required!',
  validateTrigger: 'onChange'
};

interface LdapInput {
  label: string;
  info: JSX.Element;
  formItem: Omit<FormItemProps<Ldap>, 'name'> & { name: InputKey; };
  inputProps?: InputProps;
  cols?: LdapInput[];
}

const inputs: LdapInput[] = [
  // {
  //   label: "Base DN",
  //   info: <p>
  //     Specify common prefix for distinguished name<br />
  //     e.g. <span className="xm-tooltip-example">dc=xorux,dc=com</span><br />
  //   </p>,
  //   formItem: {
  //     name: 'base_dn',
  //     rules: [required, whiteSpace]
  //   },
  //   inputProps: {
  //     placeholder: "cn=xm users, dc=xorux, dc=com"
  //   }
  // },
  // {
  //   formItem: null,
  //   info: null,
  //   label: null
  // },
  // {
  //   label: "Required user group (optional)",
  //   info: <p>
  //     Specify full DN of group required for users to log-in<br />
  //     e.g. <span className="xm-tooltip-example">cn=OpenStorMon Users,cn=Groups,dc=example,dc=com</span>
  //   </p>,
  //   formItem: {
  //     name: 'required_user_group',
  //     rules: [whiteSpace]
  //   },
  //   inputProps: {
  //     placeholder: "cn=xm users, dc=xorux, dc=com",
  //   }
  // },
  // {
  //   label: "Readonly user group (optional)",
  //   info: <p>
  //     Specify full DN of group for readonly users<br />
  //     e.g. <span className="xm-tooltip-example">cn=OpenStorMon Readonly,ou=groups,dc=example,dc=com</span>
  //   </p>,
  //   formItem: {
  //     name: 'readonly_user_group',
  //     rules: [whiteSpace]
  //   },
  //   inputProps: {
  //     placeholder: "cn=xm-readonly, ou=groups, dc=xorux, dc=com",
  //   }
  // },
  {
    label: "User ObjectClass",
    info: <p>
      Specify objectClass value identifying user object<br />
      e.g. <span className="xm-tooltip-example">user</span>
    </p>,
    formItem: {
      name: 'user_object_class',
      rules: [required, whiteSpace]
    },
    inputProps: {
      placeholder: "user",
    }
  },
  {
    formItem: null,
    info: null,
    label: null,
    cols: [
      {
        label: "User Filter Attribute",
        info: <p>
          Specify user object&apos;s attribute identifying
          individual login name<br />
          e.g. <span className="xm-tooltip-example">userPrincipalName</span>
        </p>,
        formItem: {
          name: 'user_filter_attribute',
          rules: [required, whiteSpace]
        },
        inputProps: {
          placeholder: "userPrincipalName",
        }
      },
      {
        label: "User Email Attribute (optional)",
        info: <p>
          Specify user object&apos;s attribute identifying the email address<br />
          e.g. <span className="xm-tooltip-example">email</span>
        </p>,
        formItem: {
          name: 'user_email_attribute',
          rules: [whiteSpace]
        },
        inputProps: {
          placeholder: "email",
        }
      },
    ]
  },
  {
    label: "Group ObjectClass",
    info: <p>
      Specify objectClass value identifying group object<br />
      e.g. <span className="xm-tooltip-example">group</span>
    </p>,
    formItem: {
      name: 'group_object_class',
      rules: [required, whiteSpace]
    },
    inputProps: {
      placeholder: "group",
    }
  },
  {
    label: GROUP_FILTER_ATTRIBUTE,
    info: <p>
      Specify how to check user group membership.<br />
      Select Group and provide group's object attribute name for assigned users.<br />
      e.g. <span className="xm-tooltip-example">member</span><br />
      Or select User and provide user's object attribute name for assigned groups.<br />
      e.g. <span className="xm-tooltip-example">memberOf</span>
    </p>,
    formItem: {
      name: 'group_filter_attribute',
      rules: [required, whiteSpace]
    },
    inputProps: {
      placeholder: "member",
    }
  },
  {
    label: "Primary Group user attribute (optional)",
    info: <p>
      Attribute identifying primary group on user object.<br />
      e.g <span className="xm-tooltip-example">primaryGroupID</span> or <span className="xm-tooltip-example">gidNumber</span>
    </p>,
    formItem: {
      name: 'primary_group_user_attr',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "primaryGroupID",
    }
  },
  {
    label: "Primary Group group attribute (optional)",
    info: <p>
      Attribute identifying primary group on group object.<br />
      e.g <span className="xm-tooltip-example">objectSid</span> or <span className="xm-tooltip-example">gidNumber</span>
    </p>,
    formItem: {
      name: 'primary_group_group_attr',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "objectSid",
    }
  },
  {
    label: "User Base (optional)",
    info: <p>
      Specify DN identifying user&apos;s group<br />
      (excluding Base DN part above)<br />
      e.g. <span className="xm-tooltip-example">cn=Users</span>
    </p>,
    formItem: {
      name: 'user_base',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "cn=Users",
    }
  },
  {
    label: "Group Base (optional)",
    info: <p>
      Specify base DN for groups search<br />
      (excluding Base DN part above)<br />
      e.g. <span className="xm-tooltip-example">cn=Groups</span>
    </p>,
    formItem: {
      name: 'group_base',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "cn=Builtin",
    }
  },
  {
    label: "Username prefix (optional)",
    info: <p>Enter text to pretend to the username on login.</p>,
    formItem: {
      name: 'user_prefix',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "AD\\",
    }
  },
  {
    label: "Username postfix (optional)",
    info: <p>Enter text to append to the username on login.</p>,
    formItem: {
      name: 'user_postfix',
      dependencies: ['base_dn'],
      rules: [isBaseDn, whiteSpace]
    },
    inputProps: {
      placeholder: "@ad.company.com",
    }
  },
];

export default LdapForm;
