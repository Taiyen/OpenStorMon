import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { LLM_DEFAULT_URL } from "@dto/llm.dto";
import { LLM_PROVIDER, SettingKey, SettingsItem } from "@dto/settings.dto";
import { Button, Card, Checkbox, Form, FormProps, Input, SelectProps, Space } from "antd";
import { useForm } from "antd/es/form/Form";
import { AxiosResponse } from "axios";
import { FC, useEffect, useRef, useState } from "react";
import { XmAsyncButton } from "src/component/asyncButton/XmAsyncButton";
import { XmHelp } from "src/component/help/XmHelp";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { XmSelect } from "src/component/select/XmSelect";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { API_URL } from "src/data/Api";
import { BasicFormProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { getSettings, saveSettings } from "src/service/settings.service";
import { getApi } from "src/util/apiCalls";
import { nameof } from "ts-simple-nameof";

const keys = SettingKey.LLM;
const OLLAMA = nameof(() => LLM_PROVIDER.ollama);
const WATSONX = nameof(() => LLM_PROVIDER.watsonx);

export const AIChatOptions: FC = () => {

  const [data, setData] = useState<SettingsItem>();
  const [isLoading, setIsLoading] = useState(true);
  const aborter = useRef<AbortController>();
  const [form] = useForm();

  useEffect(() => {
    aborter.current = new AbortController();
    void getSettings(keys.PREFIX).then(({ data: { data: settings } }) => {
      keys.reType(settings);
      setData(settings);
    }).finally(() => setIsLoading(false));
    return () => {
      aborter.current?.abort();
    };
  }, []);

  function saveCfg(values: SettingsItem) {
    void saveSettings(values).then(() => {
      form.resetFields();
      setData(prev => ({ ...prev }));
      Log.success('Settings saved');
    });
  }

  const onFormChange: FormProps<SettingsItem>['onValuesChange'] = (changed, all) => {
    setData(all);
  };

  async function test() {
    aborter.current?.abort();
    aborter.current = new AbortController();
    return getApi<BasicResponseDTO>(API_URL.LLM + '/test', aborter.current.signal).then(response => {
      Log.info('AI test success. ' + response.data.message);
    }, (reason: AxiosResponse<BasicResponseDTO>) => Log.error("AI test failed! " + reason?.data?.message, reason));
  }

  const onLlmProviderChange: SelectProps['onChange'] = (value, option) => {
    const url = LLM_DEFAULT_URL[value];
    const urlPrev = LLM_DEFAULT_URL[data.LLM_PROVIDER];
    if ((url || urlPrev) && (!data.LLM_ENDPOINT || data.LLM_ENDPOINT === urlPrev)) {
      setTimeout(() => {
        setData(prev => ({ ...prev, LLM_ENDPOINT: url }));
        form.setFieldValue(keys.get('ENDPOINT'), url);
      });
    }
  };

  if (isLoading)
    return <XmSpinner />;

  return <Form<SettingsItem>
    form={form}
    className='xm-form xm-form-space'
    style={{ minHeight: '20em', maxWidth: '53em', padding: '1em' }}
    {...BasicFormProps} initialValues={data}
    onFinish={saveCfg} onValuesChange={onFormChange}
  >
    <Card title="XBot AI Chat" extra={<XmHelp href="https://xormon.com/AI.php" />}>

      <Form.Item name={keys.get('ENABLED')} valuePropName="checked" label="AI chat enabled" >
        <Checkbox />
      </Form.Item>

      <Form.Item label="LLM Provider" name={keys.get('PROVIDER')} rules={[{ required: !!data.LLM_ENABLED }]}>
        <XmSelect style={{ width: '15em' }} disabled={!data.LLM_ENABLED}
          onChange={onLlmProviderChange}
          ignoreReadonly
          options={Object.entries(LLM_PROVIDER).map(([key, val]) => ({ label: val, value: key }))} />
      </Form.Item>

      <Form.Item label="Model" name={keys.get('MODEL')} rules={[{ required: !!data.LLM_ENABLED, whitespace: true }]}>
        <Input disabled={!data.LLM_ENABLED} />
      </Form.Item>

      <Form.Item label="Endpoint" name={keys.get('ENDPOINT')} rules={[{ required: !!data.LLM_ENABLED, whitespace: true }]}>
        <Input disabled={!data.LLM_ENABLED} />
      </Form.Item>

      <Form.Item label="API Key" name={keys.get('API_KEY')} rules={[{ required: !!data.LLM_ENABLED && data.LLM_PROVIDER !== OLLAMA && data.LLM_API_KEY !== null, whitespace: true }]}>
        <XmInputPassword disabled={!data.LLM_ENABLED} />
      </Form.Item>

      <Form.Item label="Project ID" name={keys.get('PROJECT_ID')} rules={[{ required: !!data.LLM_ENABLED && data.LLM_PROVIDER === WATSONX, whitespace: true }]}>
        <Input disabled={!data.LLM_ENABLED} />
      </Form.Item>

    </Card>

    <Card title="MCP" extra={<XmHelp href="https://xormon.com/AI.php#MCP" />}>
      <Form.Item name={keys.get('MCP_ENABLED')} valuePropName="checked" label="MCP enabled">
        <Checkbox />
      </Form.Item>
    </Card>

    <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
      <XmAsyncButton onClickAsync={test} disabled={form.isFieldsTouched() || form.getFieldsError().some((item) => item.errors.length > 0)}>Test</XmAsyncButton>
      <Button type="primary" htmlType="submit">Save</Button>
    </Space>

  </Form>;
};