import { MinusCircleOutlined, PlusOutlined } from "@ant-design/icons";
import { LDAP_PROTOCOL } from "@const/ldap.constants";
import { WORKER_INDEX_HEADER } from '@const/workerPin.constants';
import { Ldap, LdapGroupsResponse, LdapProtocol, LdapSave } from "@dto/ldap.dto";
import { ValidatorRule } from '@rc-component/form/es/interface';
import { Button, Checkbox, Col, Form, FormItemProps, Input, InputRef, Row, SelectProps, Space, Spin, Tooltip } from "antd";
import { CheckboxChangeEvent } from "antd/es/checkbox";
import { FormInstance, Rule } from "antd/es/form";
import { AxiosResponse } from "axios";
import { FC, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { XmListy } from "src/component/list/XmListy";
import { XmModal } from "src/component/modal/XmModal";
import { XmSelect } from "src/component/select/XmSelect";
import { Log } from "src/service/log.service";
import { postApi } from "src/util/apiCalls";
import { ModalFormFooter } from "./Ldap";

interface FormCred { password: string, login: string, login_is_dn?: boolean; };
type Updater = (key: keyof Ldap) => FormItemProps<Ldap>['shouldUpdate'];
interface Props {
  tabLabel: string;
  ldap: Ldap;
  onSave: (id: string, payload: LdapSave, testWorker?: string) => Promise<void>;
}

const baseDnTip = <p>
  Specify common prefix for distinguished name<br />
  e.g. <span className="xm-tooltip-example">dc=xorux,dc=com</span><br />
</p>;

const requiredGroupTip = <p>
  Specify full DN of group required for users to log-in<br />
  e.g. <span className="xm-tooltip-example">cn=OpenStorMon Users,cn=Groups,dc=example,dc=com</span>
</p>;

const technicalDnTip = <p>
  Specify full DN of the technical (service) account used to search the directory<br />
  e.g. <span className="xm-tooltip-example">uid=xormon,ou=services,dc=xorux,dc=com</span>
</p>;

const userObjectClassTip = <p>
  Specify objectClass value identifying user object<br />
  e.g. <span className="xm-tooltip-example">user</span>
</p>;

const userFilterAttributeTip = <p>
  Specify user object&apos;s attribute identifying
  individual login name<br />
  e.g. <span className="xm-tooltip-example">userPrincipalName</span>
</p>;

const userEmailAttributeTip = <p>
  Specify user object&apos;s attribute identifying the email address<br />
  e.g. <span className="xm-tooltip-example">email</span>
</p>;

const groupObjectClassTip = <p>
  Specify objectClass value identifying group object<br />
  e.g. <span className="xm-tooltip-example">group</span>
</p>;

const groupFilterAttributeTip = <p>
  Specify how to check user group membership.<br />
  Select Group and provide group&apos;s object attribute name for assigned users.<br />
  e.g. <span className="xm-tooltip-example">member</span><br />
  Or select User and provide user&apos;s object attribute name for assigned groups.<br />
  e.g. <span className="xm-tooltip-example">memberOf</span>
</p>;

const groupFilterMatchTip = <p>
  User&apos;s attribute to match group membership.<br />
  e.g. <span className="xm-tooltip-example">dn</span> or <span className="xm-tooltip-example">uid</span><br />
  Filter will then match groups with <span className="xm-tooltip-example">member=dn</span>
</p>;

const primaryGroupUserAttrTip = <p>
  Attribute identifying primary group on user object.<br />
  e.g <span className="xm-tooltip-example">primaryGroupID</span> or <span className="xm-tooltip-example">gidNumber</span>
</p>;

const primaryGroupGroupAttrTip = <p>
  Attribute identifying primary group on group object.<br />
  e.g <span className="xm-tooltip-example">objectSid</span> or <span className="xm-tooltip-example">gidNumber</span>
</p>;

const userBaseTip = <p>
  Specify DN identifying user&apos;s group<br />
  (excluding Base DN part above)<br />
  e.g. <span className="xm-tooltip-example">cn=Users</span>
</p>;

const groupBaseTip = <p>
  Specify base DN for groups search<br />
  (excluding Base DN part above)<br />
  e.g. <span className="xm-tooltip-example">cn=Groups</span>
</p>;

const userPrefixTip = <p>Enter text to pretend to the username on login.</p>;

const userPostfixTip = <p>Enter text to append to the username on login.</p>;

const LdapForm: FC<Props> = ({ ldap, tabLabel, onSave }) => {
  const { ldap_id, groups: groupsProp, ...ldapFormData } = ldap;
  // the server sends null when it has a password stored, which is also what XmInputPassword emits to keep it
  const passwordStored = ldap.technical_password === null;
  const [groups, setGroups] = useState(groupsProp);
  const [groupFilter, setGroupFilter] = useState('');
  const [tip, setTip] = useState<JSX.Element>(undefined);
  const [disableSave, setDisableSave] = useState(true);
  const [testModalVisible, setTestModalVisible] = useState(false);
  const toggleTestModalVisible = () => setTestModalVisible(prev => !prev);
  const [form] = Form.useForm<Ldap>();
  const [testForm] = Form.useForm<FormCred>();
  const credentials = useRef<FormCred>({ ...emptyCredentials });
  /** Worker that ran the test; only it holds the group DNs the save reuses. */
  const testWorker = useRef<string>(undefined);
  const [apiLoading, setApiLoading] = useState(false);
  const toggleApiLoading = () => setApiLoading(prev => !prev);
  const testUsernameInput = useRef<InputRef>(undefined);
  const [groupsListHeight, setGroupsListHeight] = useState(defaultGroupsListHeight);
  const groupsViewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = groupsViewport.current;
    if (!viewport)
      return undefined;

    const observer = new ResizeObserver(([entry]) => setGroupsListHeight(Math.floor(entry.contentRect.height)));
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (testModalVisible) {
      setTimeout(() => {
        testUsernameInput.current?.focus();
      });
    }
  }, [testModalVisible]);

  // a stored technical_dn means the account is in use, but the fields must also stay open before one is typed
  const [technicalAccount, setTechnicalAccount] = useState(ldap.technical_dn != null);
  const filterType = Form.useWatch('group_filter_type', form) ?? ldap.group_filter_type;
  // watched, not read on render - the test modal is outside this form and would otherwise keep a stale value
  const fullDnAuth: boolean = Form.useWatch('full_dn_auth', form) ?? ldap.full_dn_auth;
  // the fields below Base DN can only be filled in once it is set
  const baseDn: string = Form.useWatch('base_dn', form) ?? ldap.base_dn;

  const updater: Updater = (key) => (prevValues, curValues) => prevValues[key] !== curValues[key];
  const validateForm = () => {
    form.validateFields().then(
      // the technical account binds on its own, no user credentials needed to list the groups
      () => technicalAccount ? runTest(emptyCredentials) : toggleTestModalVisible(),
      handleFormFail
    );
  };

  const runTest = (values: FormCred) => {
    toggleApiLoading();
    const payload: LdapSave = {
      label: tabLabel,
      ...values,
      ...form.getFieldsValue(),
      // lets the server fall back to the stored technical account password when it wasn't retyped
      ldap_id: ldap_id.startsWith('new_') ? undefined : ldap_id
    };

    const onResolve = ({ data, headers }: AxiosResponse<LdapGroupsResponse, LdapSave>) => {
      setDisableSave(false);
      credentials.current = values;
      testWorker.current = headers[WORKER_INDEX_HEADER];
      setGroups(data.data.map(g => g.dn));
      Log.info(<div>LDAP groups loaded for &quot;{tabLabel}&quot;.<br />You can save configuration now.</div>, 5);
    };

    postApi<LdapGroupsResponse, LdapSave>('/api/ldap/v2/test', payload).then(
      onResolve,
      error => Log.error("Failed to test configuration and obtain groups", error)
    ).finally(toggleApiLoading);
  };

  const handleTestModalFormFinish = (values: FormCred) => {
    runTest(values);
    toggleTestModalVisible();
  };

  const handleValueChange = () => {
    setDisableSave(true);
    credentials.current = { ...emptyCredentials };
    testWorker.current = undefined;
  };
  const handleFinish = (values: Ldap) => {
    toggleApiLoading();
    void onSave(ldap_id, { label: tabLabel, ...values, ...credentials.current }, testWorker.current)
      .finally(toggleApiLoading);
  };

  const trimWhiteSpace = ({ target: { value } }: React.ChangeEvent<HTMLInputElement>) => value.trim();
  const handleDisabled = ({ target: { checked } }: CheckboxChangeEvent) => {
    if (checked)
      setDisableSave(false);
  };

  const handleTechnicalAccount = ({ target: { checked } }: CheckboxChangeEvent) => {
    setTechnicalAccount(checked);
    // the fields only unmount, antd preserves their values - clearing the DN is what turns the account off,
    // and the server drops the password with it. The password itself keeps its "keep the stored one" null.
    if (!checked)
      form.setFieldsValue({ technical_dn: null });

    handleValueChange(); // setFieldsValue and this checkbox are both outside onValuesChange
  };

  const shownGroups = useMemo(
    () => groupFilter ? groups.filter(group => group.includes(groupFilter)) : groups,
    [groups, groupFilter]
  );

  const showTip = (info: JSX.Element) => ({ onFocus: () => setTip(info), onBlur: () => setTip(undefined) });

  return (
    <>
      <Row gutter={[ROW_GUTTER, ROW_GUTTER]} className="ldap-wrapper">
        <Col xs={24} xxl={12}>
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
                  const inputDisabled = disabled || apiLoading;
                  const needsBaseDn = inputDisabled || !baseDn;
                  // the attribute sits alone in its cell when matching on a user attribute, next to Match when on a group one
                  const matchesOnGroup = filterType === 'group';
                  const groupFilterAttribute = (
                    <Tooltip
                      title={groupFilterAttributeTip}
                      placement="bottomLeft"
                      classNames={{ root: "input-tooltip" }}
                      mouseLeaveDelay={0}
                    >
                      <Space.Compact
                        className={matchesOnGroup ? undefined : 'xm-ldap-row-fit'}
                        style={matchesOnGroup ? { width: '55%', minWidth: 0 } : undefined}
                      >
                        <Form.Item noStyle name='group_filter_type'>
                          <XmSelect
                            className="select-before"
                            style={{ width: '7em', flex: 'none' }}
                            disabled={inputDisabled}
                            ignoreReadonly
                            options={[
                              { value: 'group', label: 'Group' },
                              { value: 'user', label: 'User' },
                            ]}
                          />
                        </Form.Item>
                        <Form.Item noStyle name="group_filter_attribute" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                          <Input
                            className="grid-item"
                            style={{ minWidth: 0 }}
                            placeholder="member"
                            {...showTip(groupFilterAttributeTip)}
                            disabled={inputDisabled}
                          />
                        </Form.Item>
                      </Space.Compact>
                    </Tooltip>
                  );
                  return (<div className="left-side">
                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div className="urls-item">
                          <Form.Item name='protocol' className="xm-urls-protocol">
                            <ProtocolSelect selectProps={{ disabled: inputDisabled }} />
                          </Form.Item>
                          <Form.List name='url' rules={[atLeastOneURL]}>
                            {(urls, { add, remove }, { errors }) => (
                              <div className="xm-urls-container">
                                {urls.map(({ name, key }) =>
                                  <Form.Item shouldUpdate={updater('protocol')} key={key}>
                                    {({ getFieldValue }) =>
                                      <Form.Item className="xm-url-item">
                                        <Space.Compact block>
                                          <Space.Addon disabled={inputDisabled}>{getFieldValue('protocol') + "://"}</Space.Addon>
                                          <Form.Item noStyle name={name} rules={disabled ? [] : [required]} getValueFromEvent={trimWhiteSpace}>
                                            <Input
                                              placeholder="localhost:3269"
                                              autoFocus
                                              disabled={inputDisabled}
                                            />
                                          </Form.Item>
                                        </Space.Compact>
                                      </Form.Item>
                                    }
                                  </Form.Item>
                                )}
                                <p className="xm-urls-error">{errors}</p>
                              </div>
                            )}
                          </Form.List>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div className="input-helper">{tip}</div>
                      </Col>
                    </Row>

                    <Row>
                      <Col span={24}>
                        <div className="xm-notice">Note: All RDNs entered below must have following special characters escaped:
                          <Tooltip title="\\ \, \; \&quot; \# \+ \&gt; \= \&lt;"><strong> \ , ; " # + &gt; = &lt; </strong></Tooltip>
                        </div>
                      </Col>
                    </Row>

                    <Row>
                      <Col span={24}>
                        <div className="check-box-dn-auth">
                          <Tooltip mouseLeaveDelay={0}
                            title="When checked, the server binds with the technical account below to look up users and their groups,
      and the user's own bind is used only to verify the password (for directory servers that don't let users search, e.g. Linux DS).">
                            <Checkbox checked={technicalAccount} onChange={handleTechnicalAccount} disabled={inputDisabled}>
                              Use technical account
                            </Checkbox>
                          </Tooltip>
                        </div>
                      </Col>
                    </Row>

                    {technicalAccount &&
                      <Row gutter={ROW_GUTTER}>
                        <Col xs={24} lg={12}>
                          <div>
                            <div>Technical account DN</div>
                            <Tooltip
                              title={technicalDnTip}
                              placement="bottomLeft"
                              classNames={{ root: "input-tooltip" }}
                              mouseLeaveDelay={0}
                            >
                              <Form.Item name="technical_dn" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                                <Input
                                  className="grid-item"
                                  placeholder="uid=xormon, ou=services, dc=xorux, dc=com"
                                  onBlur={() => setTip(undefined)}
                                  onFocus={() => setTip(technicalDnTip)}
                                  disabled={inputDisabled}
                                />
                              </Form.Item>
                            </Tooltip>
                          </div>
                        </Col>
                        <Col xs={24} lg={12}>
                          <div>
                            <div>Technical account password</div>
                            <Form.Item name="technical_password" rules={disabled || passwordStored ? [] : [required]}>
                              <XmInputPassword
                                className="grid-item"
                                title="Technical account password"
                                placeholder="Enter technical account password"
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </div>
                        </Col>
                      </Row>}

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Base DN</div>
                          <Tooltip
                            title={baseDnTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="base_dn" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                placeholder="dc=xorux, dc=com"
                                onBlur={() => setTip(undefined)}
                                onFocus={() => setTip(baseDnTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                        <div>
                          <div>Required user group (optional)</div>
                          <Tooltip
                            title={requiredGroupTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="required_user_group" rules={disabled ? [] : [whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                placeholder="cn=xm users, dc=xorux, dc=com"
                                onBlur={() => setTip(undefined)}
                                onFocus={() => setTip(requiredGroupTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <Form.List name='readonly_user_group'>
                          {(fields, { add, remove }, { errors }) => (
                            <Tooltip title={<p>
                              Specify full DN of group for readonly users<br />
                              e.g. <span className="xm-tooltip-example">cn=Xormon Readonly,ou=groups,dc=ad,dc=xorux,dc=com</span>
                            </p>}
                              placement="bottomLeft"
                              classNames={{ root: "input-tooltip" }}
                              mouseLeaveDelay={0}>
                              <div className="xm-ldap-readonly" >
                                <div className="xm-ldap-readonly-header">Readonly user groups (optional)
                                  <Button type="text" className="hover-info" title="Add readonly group" size="small"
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
                                            disabled={inputDisabled}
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
                            </Tooltip>
                          )}
                        </Form.List>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>User ObjectClass</div>
                          <Tooltip
                            title={userObjectClassTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="user_object_class" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="user"
                                {...showTip(userObjectClassTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <Row gutter={ROW_GUTTER}>
                          <Col span={12}>
                            <div>User Filter Attribute</div>
                            <Tooltip
                              title={userFilterAttributeTip}
                              placement="bottomLeft"
                              classNames={{ root: "input-tooltip" }}
                              mouseLeaveDelay={0}
                            >
                              <Form.Item name="user_filter_attribute" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                                <Input
                                  className="grid-item"
                                  style={{ minWidth: 0 }}
                                  placeholder="userPrincipalName"
                                  {...showTip(userFilterAttributeTip)}
                                  disabled={inputDisabled}
                                />
                              </Form.Item>
                            </Tooltip>
                          </Col>
                          <Col span={12}>
                            <div>User Email Attribute (optional)</div>
                            <Tooltip
                              title={userEmailAttributeTip}
                              placement="bottomLeft"
                              classNames={{ root: "input-tooltip" }}
                              mouseLeaveDelay={0}
                            >
                              <Form.Item name="user_email_attribute" rules={disabled ? [] : [whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                                <Input
                                  className="grid-item"
                                  style={{ minWidth: 0 }}
                                  placeholder="email"
                                  {...showTip(userEmailAttributeTip)}
                                  disabled={inputDisabled}
                                />
                              </Form.Item>
                            </Tooltip>
                          </Col>
                        </Row>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Group ObjectClass</div>
                          <Tooltip
                            title={groupObjectClassTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="group_object_class" rules={disabled ? [] : [required, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="group"
                                {...showTip(groupObjectClassTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Group Filter Attribute</div>
                          {/* the nameless item carries the row spacing and renders the errors of the noStyle items inside it */}
                          <Form.Item>
                            {/* matching on a group attribute needs a second field for the user attribute to match it against */}
                            {matchesOnGroup
                              ? <Space.Compact block className="xm-ldap-row-fit">
                                {groupFilterAttribute}
                                <Tooltip
                                  title={groupFilterMatchTip}
                                  placement="topRight"
                                  classNames={{ root: "input-tooltip" }}
                                  mouseLeaveDelay={0}
                                >
                                  <div style={{ width: '45%', minWidth: 0 }}>
                                    <Space.Compact block>
                                      <Space.Addon disabled={inputDisabled}>Match: </Space.Addon>
                                      <Form.Item noStyle name='group_filter_match' rules={disabled ? [] : [required, whiteSpace]}>
                                        <Input placeholder="Match attribute" disabled={inputDisabled} style={{ minWidth: 0 }} />
                                      </Form.Item>
                                    </Space.Compact>
                                  </div>
                                </Tooltip>
                              </Space.Compact>
                              : groupFilterAttribute}
                          </Form.Item>
                        </div>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Primary Group user attribute (optional)</div>
                          <Tooltip
                            title={primaryGroupUserAttrTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="primary_group_user_attr" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="primaryGroupID"
                                {...showTip(primaryGroupUserAttrTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Primary Group group attribute (optional)</div>
                          <Tooltip
                            title={primaryGroupGroupAttrTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="primary_group_group_attr" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="objectSid"
                                {...showTip(primaryGroupGroupAttrTip)}
                                disabled={inputDisabled}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>User Base (optional)</div>
                          <Tooltip
                            title={userBaseTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="user_base" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="cn=Users"
                                {...showTip(userBaseTip)}
                                disabled={needsBaseDn}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Group Base (optional)</div>
                          <Tooltip
                            title={groupBaseTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="group_base" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="cn=Builtin"
                                {...showTip(groupBaseTip)}
                                disabled={needsBaseDn}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Username prefix (optional)</div>
                          <Tooltip
                            title={userPrefixTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="user_prefix" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="AD\"
                                {...showTip(userPrefixTip)}
                                disabled={needsBaseDn}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div>
                          <div>Username postfix (optional)</div>
                          <Tooltip
                            title={userPostfixTip}
                            placement="bottomLeft"
                            classNames={{ root: "input-tooltip" }}
                            mouseLeaveDelay={0}
                          >
                            <Form.Item name="user_postfix" dependencies={['base_dn']} rules={disabled ? [] : [isBaseDn, whiteSpace]} validateTrigger={['onChange', 'onBlur']}>
                              <Input
                                className="grid-item"
                                style={{ minWidth: 0 }}
                                placeholder="@ad.company.com"
                                {...showTip(userPostfixTip)}
                                disabled={needsBaseDn}
                              />
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                    </Row>

                    <Row gutter={ROW_GUTTER}>
                      <Col xs={24} lg={12}>
                        <div className="check-box-dn-auth">
                          <Tooltip mouseLeaveDelay={0}
                            title={technicalAccount
                              ? "Not used with a technical account - the user's DN is looked up in the directory instead of being built from the form."
                              : "When checked, user authenticates against LDAP using all specified base DNs (for non-Microsoft AD servers)."}>
                            <Form.Item name="full_dn_auth" valuePropName="checked">
                              <Checkbox disabled={inputDisabled || technicalAccount} >Enable full DN authentication</Checkbox>
                            </Form.Item>
                          </Tooltip>
                        </div>
                      </Col>
                      <Col xs={24} lg={12}>
                        <div className="config-btns">
                          <Button onClick={validateForm} disabled={inputDisabled}>
                            Test configuration and obtain groups
                          </Button>
                          <Button disabled={disableSave || apiLoading} htmlType="submit" type="primary">Save Configuration</Button>
                        </div>
                      </Col>
                    </Row>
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
        </Col>
        <Col xs={24} xxl={12}>
          <XmListy<string>
            size="small"
            cardProps={{
              className: "ldap-groups-list",
              title: <ListHeaderGroup groupNumber={groups.length} filter={groupFilter} onFilter={setGroupFilter} />,
              styles: {
                // without this the title cuts off the search input
                title: { overflow: 'visible', whiteSpace: 'normal', textOverflow: 'clip' },
              },
            }}
            viewportRef={groupsViewport}
            viewportClassName="ldap-groups-viewport"
            virtual
            height={groupsListHeight}
            items={shownGroups}
            rowKey={group => group}
            itemRender={group => <div className="ldap-group">{group}</div>}
          />
        </Col>
      </Row>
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
              LDAP user credentials not persisted.
            </div>
            {/* a technical account binds on its own, so this modal never opens for one */}
            {fullDnAuth && <Tooltip mouseLeaveDelay={0}
              title="When checked, test username must be full DN.
It can be outside of configured base DN paths in the form behind (which is for regular users).">
              <Form.Item name="login_is_dn" valuePropName="checked" style={{ margin: '0.5em 0 0' }}>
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

const defaultGroupsListHeight = 500;
/** Horizontal only, the rows carry their own bottom spacing through the form items inside them. */
const ROW_GUTTER = "1em";
const emptyCredentials: FormCred = { password: '', login: '' };

const handleFormFail = () => Log.info('Fill in all required information first.');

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

interface ListHeaderGroupProps {
  groupNumber: number;
  filter: string;
  onFilter: (value: string) => void;
}

/** Controlled so that clearing on Escape empties the input as well as the filter. */
const ListHeaderGroup = ({ groupNumber, filter, onFilter }: ListHeaderGroupProps) => (
  <div className="xm-ldap-list-header">
    <div className="label">{`Detected LDAP Groups: ${groupNumber}`}</div>
    <Input.Search
      className="search-ldap-groups"
      placeholder="Filter by group DN"
      allowClear
      value={filter}
      onChange={e => onFilter(e.target.value)}
      onSearch={onFilter}
      onKeyDown={e => e.key === 'Escape' && onFilter('')}
    />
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

export default LdapForm;
