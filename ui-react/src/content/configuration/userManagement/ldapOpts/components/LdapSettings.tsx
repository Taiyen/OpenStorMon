import { SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Card, Form, InputNumber } from "antd";
import { useForm } from "antd/es/form/Form";
import { AxiosError } from "axios";
import { FC, useEffect } from "react";
import { BasicFormProps, FormValidateMessages } from "src/data/props";
import { Log } from "src/service/log.service";
import { getSettings, saveSettings } from "src/service/settings.service";

const LdapSettings: FC = props => {

  const [form] = useForm<SettingsItem>();

  const keys = SettingKey.LDAP;

  useEffect(() => {
    getSettings(keys.PREFIX).then(response => {
      const settings = response.data.data;
      keys.reType(settings);
      form.setFieldsValue(settings);
    }).catch((reason: AxiosError) => Log.error('Failed to get LDAP settings!', reason));
  }, []);

  function onFormFail(error) {
    Log.error('Form contains error!', error);
  }

  function saveLdap(values: SettingsItem) {
    void saveSettings(values).then(() => {
      Log.info('Settings saved');
    });
  }

  return <Card title="Settings" style={{ width: 350, marginTop: 20 }}>
    <Form<SettingsItem> form={form} {...BasicFormProps} labelCol={{ span: 13 }} wrapperCol={{ span: 11 }}
      validateMessages={FormValidateMessages} onFinish={saveLdap} onFinishFailed={onFormFail}>
      <Form.Item name={keys.get('PAGE_SIZE')} label="Search results per page" rules={[{ required: true, min: 1, type: 'number' }]}>
        <InputNumber placeholder="500" min={1} step={1} style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name={keys.get('TIMEOUT_SEC')} label="Search timeout (sec)" rules={[{ required: true, min: 1, pattern: /\d+/, }]}>
        <InputNumber placeholder="3600" min={1} step={1} style={{ width: '100%' }} />
      </Form.Item>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5em' }}>
        <Button type="primary" htmlType="submit">Save</Button>
      </div>
    </Form>
  </Card>;
};

export default LdapSettings;