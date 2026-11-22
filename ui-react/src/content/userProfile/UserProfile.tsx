import { DeleteOutlined } from "@ant-design/icons";
import { TIMESERIES_TOP_ORDER } from "@const/timeseriesRequest.contants";
import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { TimeseriesTopOrder } from "@dto/timeseriesRequest.dto";
import { ThemeName, UpdateLoggedUserDTO, UserDTO, UserResponseDTO } from "@dto/usersResponse.dto";
import { Button, Checkbox, Col, Descriptions, Form, Input, InputNumber, Popconfirm, Row, Switch, Tag, Tooltip } from "antd";
import { AxiosError } from "axios";
import { isEqual } from "lodash-es";
import { FC, useEffect, useRef, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { PasswordUtil } from "src/common/util/PasswordUtil";
import { SEPARATORS_CSV, SEPARATORS_DECIMAL } from "src/content/configuration/application/separators.constants";
import { API_URL } from "src/data/Api";
import { Label } from "src/data/Label";
import { BasicFormProps } from "src/data/props";
import { usePrompt } from "src/hook/usePrompt";
import { Log } from "src/service/log.service";
import { getSettings } from "src/service/settings.service";
import { GLOB } from "src/util/Glob";
import { PasswordUtil as PasswordUtilUI } from "src/util/PasswordUtil";
import { ThemeUtil } from "src/util/ThemeUtil";
import { putApi } from "src/util/apiCalls";
import { nameof } from "ts-simple-nameof";
import { XmButton } from "../../component/button/XmButton";
import { XmInputPassword } from "../../component/inputPassword/XmInputPassword";
import { XmModal } from "../../component/modal/XmModal";
import { XmSelect } from "../../component/select/XmSelect";
import XmTimeZoneSelect from "../../component/timezoneSelect/XmTimeZoneSelect";
import './UserProfile.less';

const toolTipHistoryText = 'Number of records stored in Search history';
const toolTipHistoryDisableText = 'Enable/Disable Search history';
const toolTipItemsText = 'Show only the top N items in graphs. Group the rest into a single item called "Others".';
const toolTipSeparatorDisableText = 'Enable/Disable custom decimal/CSV separator.';

/** `null` means no user override - the global default is used. */
interface ProfileSettings {
  readonly timezone: string;
  readonly theme: ThemeName;
  readonly top: number | null;
  readonly graphLegendOrderBy: TimeseriesTopOrder;
  readonly searchHistoryLimit: number | null;
  readonly showReleaseNotes: boolean;
  readonly decimalSeparator: string | null;
  readonly csvSeparator: string | null;
}

function path(selector: (obj: UpdateLoggedUserDTO) => unknown) {
  return nameof(selector);
}

// Keep path() at module level: React Compiler hoists arrows used inside a component
// into named functions, which nameof() then parses as the function name (`_temp7`).
const FIELD = {
  oldPassword: path(t => t.oldPassword),
  password: path(t => t.password),
  email: path(t => t.email),
} as const;

function isDemoMode() {
  return useAppGlobStore.getState().info.backend.demo;
}

function readSettings(): ProfileSettings {
  const cfg = GLOB.userInfo?.configuration ?? {};
  return {
    timezone: GLOB.userInfo?.timezone,
    theme: ThemeUtil.getThemeName(),
    top: cfg.top ?? null,
    graphLegendOrderBy: cfg.graphLegendOrderBy ?? TIMESERIES_TOP_ORDER.avg,
    searchHistoryLimit: cfg.searchHistoryLimit ?? null,
    showReleaseNotes: cfg.showReleaseNotes ?? false,
    decimalSeparator: cfg.decimalSeparator ?? null,
    csvSeparator: cfg.csvSeparator ?? null,
  };
}

export function updateUser(userUpdate: UpdateLoggedUserDTO) {
  return putApi<UserResponseDTO, UpdateLoggedUserDTO>(API_URL.USER, userUpdate);
}

function applyUserInfo(user: UserDTO): Readonly<UserDTO> {
  GLOB.userInfo = { ...GLOB.userInfo, ...user };
  return GLOB.userInfo;
}

export function updateUserInfo(userUpdate: UpdateLoggedUserDTO, updateText: string) {
  return updateUser(userUpdate).then(
    response => {
      applyUserInfo(response.data.data);
      Log.success(`User ${updateText} set.`);
    }, (reason: AxiosError) => {
      Log.error(`Failed to set user's ${updateText}`, reason);
    });
}

interface UserProfileProps {
  onDirtyChange?: (dirty: boolean) => void;
}

const UserProfile: FC<UserProfileProps> = ({ onDirtyChange }) => {
  const [passwordRules, setPasswordRules] = useState<Record<string, string | number | boolean>>({});
  const [passModalOpen, setPassModalOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  // GLOB.userInfo is a mutated global, so the shown email needs own state to rerender.
  const [email, setEmail] = useState(GLOB.userInfo.email);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [globSettings, setGlobSettings] = useState<SettingsItem>({});
  const [initial, setInitial] = useState<ProfileSettings>(readSettings);
  const [settings, setSettings] = useState<ProfileSettings>(initial);
  const [isSaving, setIsSaving] = useState(false);
  const { sso_server } = GLOB.userInfo;

  const isDirty = !isEqual(settings, initial);
  usePrompt({ message: 'You have unsaved profile changes!' }, isDirty);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const [passwordForm] = Form.useForm();
  const [emailForm] = Form.useForm();

  const savedThemeRef = useRef(initial.theme);

  // Theme is applied live as a preview - undo it when leaving unsaved.
  useEffect(() => () => {
    if (!isDemoMode() && ThemeUtil.getThemeName() !== savedThemeRef.current)
      ThemeUtil.setTheme(savedThemeRef.current);
  }, []);

  useEffect(() => {
    void getSettings(SettingKey.PASSWORD.PREFIX).then(response => {
      const defaults = PasswordUtil.getDefaults();
      const rules = response.data.data;
      SettingKey.PASSWORD.reType(rules);
      for (const setting in defaults) {
        rules[setting] = rules[setting] ?? defaults[setting];
      }
      setPasswordRules(rules);
    });
    void getSettings(SettingKey.GLOB.PREFIX).then(response => {
      const glob = response.data.data;
      SettingKey.GLOB.reType(glob);
      setGlobSettings(glob);
    });
  }, []);

  const update = (patch: Partial<ProfileSettings>) => setSettings(prev => ({ ...prev, ...patch }));

  const changeTheme = (name: ThemeName) => {
    ThemeUtil.setTheme(name);
    update({ theme: name });
    // Demo rejects every PUT, so there the applied theme is already the committed one.
    if (isDemoMode()) {
      savedThemeRef.current = name;
      setInitial(prev => ({ ...prev, theme: name }));
    }
  };

  const handleReset = () => {
    setSettings(initial);
    ThemeUtil.setTheme(initial.theme);
  };

  const handleSave = () => {
    const saved = settings;
    const { timezone, ...configuration } = saved;
    setIsSaving(true);
    updateUser({ timezone, configuration })
      .then(response => {
        applyUserInfo(response.data.data);
        savedThemeRef.current = saved.theme;
        setInitial(saved);
        Log.success('Profile saved');
      }, (reason: AxiosError) => Log.error('Failed to save profile!', reason))
      .finally(() => setIsSaving(false));
  };

  const closePasswordModal = () => {
    setPassModalOpen(false);
    passwordForm.resetFields();
  };

  const handlePasswordUpdate = (values: UpdateLoggedUserDTO) => {
    setConfirmLoading(true);
    updateUser({ oldPassword: values.oldPassword, password: values.password })
      .then(() => {
        closePasswordModal();
        Log.success('User password changed');
      }, (reason: AxiosError) => Log.error('Failed to change user password!', reason))
      .finally(() => setConfirmLoading(false));
  };

  const openEmailModal = () => {
    emailForm.setFieldValue(FIELD.email, email);
    setEmailModalOpen(true);
  };

  const closeEmailModal = () => {
    setEmailModalOpen(false);
    emailForm.resetFields();
  };

  const handleEmailUpdate = (values: UpdateLoggedUserDTO) => {
    setConfirmLoading(true);
    updateUser({ email: values.email })
      .then((response) => {
        setEmail(applyUserInfo(response.data.data).email ?? values.email);
        closeEmailModal();
        Log.success('User email changed');
      }, (reason: AxiosError) => Log.error('Failed to change user email!', reason))
      .finally(() => setConfirmLoading(false));
  };

  const handleEmailDelete = () => updateUser({ email: '' })
    .then((response) => {
      setEmail(applyUserInfo(response.data.data).email ?? '');
      Log.success('User email deleted');
    }, (reason: AxiosError) => Log.error('Failed to delete user email!', reason));

  return <div>
    <XmModal open={passModalOpen} destroyOnHidden={true} title="Change user password" confirmLoading={confirmLoading}
      onOk={() => passwordForm.submit()} onCancel={closePasswordModal}>
      <Form<UpdateLoggedUserDTO> form={passwordForm} preserve={false} id="changeUserPasswordForm" className="xm-form-validation" {...BasicFormProps}
        onFinish={handlePasswordUpdate}>
        <Form.Item
          name={FIELD.oldPassword}
          label="Current password"
          rules={[
            { required: true, whitespace: true, message: 'Existing password is required' }
          ]}
        >
          <Input.Password autoFocus placeholder="Enter your current password" />
        </Form.Item>
        <Form.Item
          name={FIELD.password}
          label="New password"
          dependencies={[FIELD.oldPassword]}
          rules={[
            { required: true, whitespace: true, message: 'New password must be entered' },
            ({ getFieldValue }) => ({
              // Check if new password is different from old password
              validator: (_, value: string) => (!value || value !== (getFieldValue(FIELD.oldPassword) as string))
                ? Promise.resolve()
                : Promise.reject(new Error('New password must be different from current password'))
            }),
            ({ getFieldValue }) => ({
              // Check password strength; message can be a ReactNode for detailed formatting
              validator: (_, value: string) => (!value || PasswordUtil.isStrong(value, passwordRules))
                ? Promise.resolve()
                : Promise.reject(new Error()),
              message: PasswordUtilUI.getPasswordValidationMessage((getFieldValue(FIELD.password) as string) || "", passwordRules)
            })
          ]}
          hasFeedback
        >
          <XmInputPassword placeholder="Enter your new password" />
        </Form.Item>
        <Form.Item
          label="Confirm password"
          name="confirm"
          dependencies={[FIELD.password]}
          rules={[
            { required: true, whitespace: true, message: 'Repeat new password' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue(FIELD.password) === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('Passwords do not match'));
              },
            })
          ]}
          hasFeedback
        >
          <XmInputPassword placeholder="Confirm your new password" />
        </Form.Item>
        <button type="submit" hidden />
      </Form>
    </XmModal>

    <XmModal open={emailModalOpen} destroyOnHidden={true} closable={false} title="Change user email" confirmLoading={confirmLoading}
      onOk={() => emailForm.submit()} onCancel={closeEmailModal} width={450}>
      <Form<UpdateLoggedUserDTO> form={emailForm} preserve={false} id="changeUserEmailForm" {...BasicFormProps} labelCol={{ span: 5 }} wrapperCol={null}
        onFinish={handleEmailUpdate}>
        <Form.Item name={FIELD.email} label="Email" rules={[{ type: 'email', whitespace: true, message: 'Valid email required' }]}>
          <Input autoFocus allowClear type="email" placeholder="Leave empty to remove the email" />
        </Form.Item>
      </Form>
    </XmModal>

    <Descriptions className="xm-profile" title="User Info" bordered column={1} style={{ maxWidth: '50em' }} items={[
      { key: 'username', label: 'Username', children: GLOB.userInfo.username },
      ...(!GLOB.userInfo.ldap_id ? [{
        key: 'password',
        label: 'Password',
        children: <Button style={{ float: 'right' }} onClick={() => setPassModalOpen(true)}>Change...</Button>,
      }] : []),
      {
        key: 'email',
        label: 'Email',
        style: { lineHeight: 2 },
        children: <>{email}
          {!GLOB.userInfo.ldap_id && !sso_server && <span className="xm-profile-actions">
            {email && <Popconfirm title={`Delete email ${email}?`} onConfirm={handleEmailDelete}>
              <XmButton ignoreReadonly className="hover-danger" icon={<DeleteOutlined />} aria-label="Delete email" title="Delete email" />
            </Popconfirm>}
            <Button onClick={openEmailModal}>Change...</Button>
          </span>}
        </>,
      },
      { key: 'admin', label: 'Admin', children: String(GLOB.userInfo.isAdmin) },
      { key: 'readonly', label: 'Readonly', children: String(GLOB.userInfo.readonly) },
      {
        key: 'groups',
        label: 'Groups',
        children: GLOB.userInfo.groups?.map(g => <Tag key={g.group_id} title={g.description}>{g.name}</Tag>),
      },
      ...(sso_server ? [{ key: 'sso', label: 'SSO server', children: sso_server }] : []),
      ...(GLOB.userInfo.ldapLabel ? [{ key: 'ldap', label: 'LDAP cfg', children: GLOB.userInfo.ldapLabel }] : []),
      {
        key: 'timezone',
        label: 'Timezone',
        children: <XmTimeZoneSelect value={settings.timezone} style={{ width: '20em' }}
          onChange={(value: string) => update({ timezone: value })} />,
      },
      {
        key: 'theme',
        label: 'Theme',
        children: <XmSelect
          ignoreReadonly
          value={settings.theme}
          onChange={changeTheme}
          style={{ width: '10em' }}
          options={[
            { value: 'blue', label: 'Blue' },
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'original', label: 'Original' },
          ]}
        />,
      },
      {
        key: 'graph-items-limit',
        label: 'Graph items limit',
        children: (
          <div className="xm-profile-form-block">
            <div>
              <Checkbox checked={settings.top != null}
                onChange={e => update({ top: e.target.checked ? GLOB.userInfo.configuration?.top || GLOB.graphTopItems : null })} />
              <Tooltip title={toolTipItemsText}>
                <span style={{ marginLeft: 8 }} title={`Current global top items: ${GLOB.graphTopItems}`}>Override global default</span>
              </Tooltip>
            </div>
            <Tooltip title={toolTipItemsText}>
              <InputNumber title={Label.GRAPH_TOP_ITEMS_TOOLTIP}
                disabled={settings.top == null} min={0} step={10} value={settings.top}
                onChange={value => {
                  if (!!value) {
                    update({ top: value });
                  }
                }} />
            </Tooltip>
          </div>
        ),
      },
      {
        key: 'graph-sort-order',
        label: 'Graph sort order by',
        children: <XmSelect
          options={Object.values(TIMESERIES_TOP_ORDER).map(o => ({ label: o, value: o }))}
          value={settings.graphLegendOrderBy}
          onChange={(value: TimeseriesTopOrder) => update({ graphLegendOrderBy: value })} />,
      },
      {
        key: 'search-history',
        label: 'Show search history',
        children: (
          <div className="xm-profile-form-block">
            <div>
              <Tooltip title={toolTipHistoryDisableText}>
                <Checkbox checked={settings.searchHistoryLimit != null} onChange={checkedValue => update({
                  searchHistoryLimit: checkedValue.target.checked ? GLOB.userInfo?.configuration?.searchHistoryLimit || 40 : null
                })} />
              </Tooltip>
              <Tooltip title={toolTipHistoryText}>
                <span style={{ marginLeft: 8 }}>History length</span>
              </Tooltip>
            </div>
            <Tooltip title={toolTipHistoryText}>
              <InputNumber title={'histories'} value={settings.searchHistoryLimit} onChange={(value) => {
                if (value) {
                  update({ searchHistoryLimit: value });
                }
              }} disabled={settings.searchHistoryLimit == null} min={1} step={1} />
            </Tooltip>
          </div>
        ),
      },
      {
        key: 'separators',
        label: 'Custom separators',
        children: (
          <div>
            <Tooltip title={toolTipSeparatorDisableText}>
              <Checkbox checked={!!settings.csvSeparator}
                onChange={checkedValue => update(checkedValue.target.checked
                  ? { csvSeparator: SEPARATORS_CSV.SEMICOLON, decimalSeparator: SEPARATORS_DECIMAL.DOT }
                  : { csvSeparator: null, decimalSeparator: null })} >
                <span title={`Current decimal/CSV separator: ${globSettings.GLOB_DECIMAL_SEPARATOR} / ${globSettings.GLOB_CSV_SEPARATOR}`}>Override global default</span>
              </Checkbox>
            </Tooltip>
            <Row className="xm-separators" align="middle" justify="start" >
              <Col span={6} className="xm-separators-label"><label>Decimal:</label></Col>
              <Col span={6}>
                <XmSelect
                  style={{ width: '4em' }}
                  options={Object.values(SEPARATORS_DECIMAL).map(c => ({ label: c, value: c, disabled: c === settings.csvSeparator, title: c === settings.csvSeparator && 'Separators must differ' || null }))}
                  value={settings.decimalSeparator || globSettings.GLOB_DECIMAL_SEPARATOR}
                  disabled={!settings.decimalSeparator}
                  placeholder={'.'}
                  onSelect={(value: string) => update({ decimalSeparator: value })}
                />
              </Col>
              <Col span={6} className="xm-separators-label"><label>CSV:</label></Col>
              <Col span={6}>
                <XmSelect
                  style={{ width: '4em' }}
                  options={Object.values(SEPARATORS_CSV).map(c => ({ label: c, value: c, disabled: c === settings.decimalSeparator, title: c === settings.decimalSeparator && 'Separators must differ' || null }))}
                  value={settings.csvSeparator || globSettings.GLOB_CSV_SEPARATOR}
                  disabled={!settings.csvSeparator}
                  placeholder={';'}
                  onSelect={(value: string) => update({ csvSeparator: value })}
                />
              </Col>
            </Row>
          </div>
        ),
      },
      {
        key: 'release-notes',
        label: 'Show release notes',
        children: <Switch checked={settings.showReleaseNotes} onChange={show => update({ showReleaseNotes: show })} />,
      },
    ]} />

    <div className="xm-profile-footer">
      <Button onClick={handleReset} disabled={!isDirty}>Reset</Button>
      <Button type="primary" onClick={handleSave} loading={isSaving} disabled={!isDirty}>Save</Button>
    </div>
  </div>;
};

export default UserProfile;
