import { NETFLOW_DEFAULTS, SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Checkbox, Form, InputNumber } from "antd";
import { useForm } from "antd/es/form/Form";
import { FC, useEffect } from "react";
import { BasicFormProps } from "../../../data/props";
import { Log } from "../../../service/log.service";
import { getSettings, saveSettings } from "../../../service/settings.service";

const keys = SettingKey.NETFLOW;
const PORT = keys.get('PORT');
const SFLOW_PORT = keys.get('SFLOW_PORT');
// checkbox rows: no left label, the text follows the checkbox, in line with the other inputs
const CHECKBOX_ROW = { wrapperCol: { offset: BasicFormProps.labelCol.span as number, span: BasicFormProps.wrapperCol.span as number } };

export const NetflowOptions: FC = () => {
  const [form] = useForm<SettingsItem>();

  useEffect(() => {
    void getSettings(keys.PREFIX).then(response => {
      const settings = response.data.data;
      keys.reType(settings);
      for (const [name, value] of Object.entries(NETFLOW_DEFAULTS)) {
        const key = keys.PREFIX + name;
        settings[key] = settings[key] ?? value;
      }
      form.setFieldsValue(settings);
    });
  }, []);

  function saveCfg(values: SettingsItem) {
    void saveSettings(values).then(() => {
      Log.info('Settings saved');
    });
  }

  return <Form className='xm-form xm-form-space' style={{ minHeight: '20em', maxWidth: '53em', padding: '1em 0' }} {...BasicFormProps}
    form={form} onFinish={saveCfg}>

    <Form.Item {...CHECKBOX_ROW}>
      <Form.Item noStyle name={keys.get('ENABLED')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox>Enabled</Checkbox>
      </Form.Item>
      <div>Uncheck to pause the collection: XorMon stops listening on the ports below and stores no new flow data. Data already collected is kept.</div>
    </Form.Item>

    <Form.Item label="NetFlow / IPFIX port">
      <Form.Item noStyle name={PORT} rules={[{ required: true, type: 'number', min: 1, max: 65535 }]}>
        <InputNumber min={1} max={65535} step={1} />
      </Form.Item>
      <span> UDP</span>
      <div>Port for NetFlow v5, v9 and IPFIX.</div>
    </Form.Item>

    <Form.Item label="sFlow port">
      <Form.Item noStyle name={SFLOW_PORT} dependencies={[PORT]} rules={[
        { required: true, type: 'number', min: 1, max: 65535 },
        ({ getFieldValue }) => ({
          validator: (_, value) => value === getFieldValue(PORT)
            ? Promise.reject(new Error('sFlow port must differ from the NetFlow / IPFIX port'))
            : Promise.resolve(),
        }),
      ]}>
        <InputNumber min={1} max={65535} step={1} />
      </Form.Item>
      <span> UDP</span>
      <div>Port for sFlow v5.</div>
    </Form.Item>

    <Form.Item {...CHECKBOX_ROW}>
      <Form.Item noStyle name={keys.get('DEDUP')} rules={[{ required: true, type: 'boolean' }]} valuePropName="checked">
        <Checkbox>Deduplicate flows</Checkbox>
      </Form.Item>
      <div>Count a flow reported by several exporters only once. Does not apply to the Exporter tab, which shows each exporter as it reported the traffic.</div>
    </Form.Item>

    <Form.Item label="Minimum conversation size">
      <Form.Item noStyle name={keys.get('MIN_CONVERSATION_BYTES')} rules={[{ required: true, type: 'number', min: 0 }]}>
        <InputNumber min={0} step={1} />
      </Form.Item>
      <span> bytes</span>
      <div>Conversations smaller than this within 5 minutes are not stored in the Conversation tab. Set 0 to store all.</div>
    </Form.Item>

    <Form.Item label="Maximum conversations">
      <Form.Item noStyle name={keys.get('MAX_CONVERSATIONS')} rules={[{ required: true, type: 'number', min: 1, max: 100000 }]}>
        <InputNumber min={1} max={100000} step={1} />
      </Form.Item>
      <div>Only this many largest conversations (by bytes, above the minimum size) are stored every 5 minutes; the others are not shown in the Conversation tab.</div>
    </Form.Item>

    <Form.Item label="Maximum talkers">
      <Form.Item noStyle name={keys.get('MAX_TALKERS')} rules={[{ required: true, type: 'number', min: 1, max: 100000 }]}>
        <InputNumber min={1} max={100000} step={1} />
      </Form.Item>
      <div>Only this many largest source and as many destination IP addresses (by bytes) are stored every 5 minutes; the others are not shown in the Source and Destination tabs. Other tabs still count all traffic.</div>
    </Form.Item>

    <div>Changes are applied within 5 minutes, no restart is needed. The ports must be allowed on the firewall.</div>

    <Button type="primary" htmlType="submit" style={{ display: 'flex', marginLeft: 'auto', marginTop: '1rem', marginRight: 100 }}>Save</Button>

  </Form>;
};
