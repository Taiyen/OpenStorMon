import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Checkbox, Form, InputNumber } from "antd";
import { useForm } from "antd/es/form/Form";
import { FC, useEffect, useState } from "react";
import { PasswordUtil } from "src/common/util/PasswordUtil";
import { BasicFormProps } from "../../../data/props";
import { Log } from "../../../service/log.service";
import { getSettings, saveSettings } from "../../../service/settings.service";


export const PasswordOptions: FC = props => {

  const [isEnabled, setIsEnabled] = useState(false);
  const [form] = useForm<SettingsItem>();
  const keys = SettingKey.PASSWORD;

  useEffect(() => {
    void getSettings(keys.PREFIX).then(response => {
      const defaults = PasswordUtil.getDefaults();
      const settings = response.data.data;
      keys.reType(settings);
      for (const setting in defaults) {
        settings[setting] = settings[setting] ?? defaults[setting];
      }
      form.setFieldsValue(settings);
      setIsEnabled(settings.PASSWORD_ENABLED as unknown as boolean);
    });
  }, []);

  const handleEnabledChange = (e: any) => {
    setIsEnabled(e.target.checked);
  };

  function saveCfg(values: SettingsItem) {
    void saveSettings(values).then(response => {
      Log.info('Settings saved');
    });
  }

  return <Form className='xm-form xm-form-space' style={{ minHeight: '20em', maxWidth: '53em', padding: '1em 0' }} {...BasicFormProps}
    form={form} onFinish={saveCfg}>

    <Form.Item label="Policy">
      <Form.Item noStyle name={keys.get('ENABLED')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox onChange={handleEnabledChange} />
      </Form.Item>
      <div>Check to enforce password strength for OpenStorMon users.</div>
    </Form.Item>

    <Form.Item label="Minimum length">
      <Form.Item noStyle name={keys.get('MIN_LENGTH')} rules={[{ required: true, type: 'number', min: 5, max: 50 }]}>
        <InputNumber disabled={!isEnabled} min={5} max={50} step={1} />
      </Form.Item>
      <span> characters</span>
      <div>Minimum number of characters in the password.</div>
    </Form.Item>

    <Form.Item label="Digits">
      <Form.Item noStyle name={keys.get('NUMERALS')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox disabled={!isEnabled} />
      </Form.Item>
      <div>Require a digit in the password.</div>
    </Form.Item>

    <Form.Item label="Uppercase">
      <Form.Item noStyle name={keys.get('UPPERCASE')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox disabled={!isEnabled} />
      </Form.Item>
      <div>Require an uppercase letter in the password.</div>
    </Form.Item>

    <Form.Item label="Lowercase">
      <Form.Item noStyle name={keys.get('LOWERCASE')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox disabled={!isEnabled} />
      </Form.Item>
      <div>Require a lowercase letter in the password.</div>
    </Form.Item>

    <Form.Item label="Special">
      <Form.Item noStyle name={keys.get('SPECIAL')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox disabled={!isEnabled} />
      </Form.Item>
      <div>Require a special character in the password.</div>
    </Form.Item>

    <Form.Item label="Expiration">
      <Form.Item noStyle name={keys.get('EXPIRATION_DAYS')} rules={[{ required: true, type: 'number', min: 0 }]}>
        <InputNumber disabled={!isEnabled} min={0} step={1} />
      </Form.Item>
      <span> days</span>
      <div>Number of days to expire password validity after. Set 0 to never expire.</div>
    </Form.Item>

    {/* <Form.Item label="Password history">
      <Form.Item noStyle name={keys.get('HISTORY_COUNT')} rules={[{ required: true, type: 'number', min: 1, max: 10 }]}>
        <InputNumber disabled={!isEnabled} min={1} max={10} step={1} />
      </Form.Item>
      <span> passwords</span>
      <div>How many latest passwords (including current) should be blocked from reuse.</div>
    </Form.Item> */}

    <Button type="primary" htmlType="submit" style={{ display: 'flex', marginLeft: 'auto', marginTop: '1rem', marginRight: 100 }}>Save</Button>

  </Form>;
};
