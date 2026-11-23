import { LLM_PROVIDER, SettingKey, SettingsItem } from "@dto/settings.dto";
import { AutoComplete, Button, Card, Checkbox, Form, FormProps, Input, SelectProps, Space, Spin, Typography } from "antd";
import { useForm } from "antd/es/form/Form";
import { FC, lazy, Suspense, useEffect, useRef, useState } from "react";
import { XmAsyncButton } from "src/component/asyncButton/XmAsyncButton";
import { XmHelp } from "src/component/help/XmHelp";
import { XmInputPassword } from "src/component/inputPassword/XmInputPassword";
import { XmSelect } from "src/component/select/XmSelect";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { BasicFormProps } from "src/data/props";
import { Log } from "src/service/log.service";
import { getSettings, saveSettings } from "src/service/settings.service";
import { nameof } from "ts-simple-nameof";
import { endpointForProvider, llmProviderFormValue, llmProviderOptions, projectIdHelp, usesProjectId } from "./llmProviders";
import { McpToolList } from "./McpToolList";
import {
  checkChatModel, loadMcpTools, loadModelHints, loadModelList, McpToolsState, modelFilter, ModelHints, modelListKey,
  ModelListOutcome, modelListRequestOf, modelOptions, modelPlaceholder, NO_HINTS,
} from "./aiSettings";
import { settingsSaveByPrefix } from "./settingsSave";
import { TextWithLinks } from "./TextWithLinks";
import { WorkspaceIdField } from "./WorkspaceIdField";

const keys = SettingKey.LLM;
// MCP needs no LLM here (the client brings its own model), so it has its own settings prefix.
const pyxbotKeys = SettingKey.PYXBOT;
const OLLAMA = nameof(() => LLM_PROVIDER.ollama);
const WATSONX = nameof(() => LLM_PROVIDER.watsonx);
const PROVIDER_OPTIONS = llmProviderOptions();
// its own chunk, loaded on Test: this page's bundle, and how the build merges chunks, stay as they were
const TestQuestion = lazy(() => import("./TestQuestion"));

export const AIChatOptions: FC = () => {
  // react compiler cannot track form.isFieldsTouched()/getFieldsError()
  'use no memo';

  const [data, setData] = useState<SettingsItem>();
  const [isLoading, setIsLoading] = useState(true);
  const [modelHints, setModelHints] = useState<ModelHints>(NO_HINTS);
  const [mcpTools, setMcpTools] = useState<McpToolsState>({ kind: 'loading' });
  const aborter = useRef<AbortController>(undefined);
  // the check that passed, and which press of Test it was (a new press asks the question anew)
  const [passed, setPassed] = useState<{ message: string; press: number }>();
  // The Model menu: the provider's list for one provider + endpoint + key, asked when the menu opens.
  const [modelList, setModelList] = useState<{ key: string; outcome: ModelListOutcome | 'loading' }>();
  const listAborter = useRef<AbortController>(undefined);
  // the provider and endpoint as saved, so picking the saved provider again brings its endpoint back
  const saved = useRef<{ provider?: string; endpoint?: string }>({});
  const [form] = useForm();

  useEffect(() => {
    const hintsAborter = new AbortController();
    void loadModelHints(hintsAborter.signal).then((hints) => {
      if (!hintsAborter.signal.aborted) {
        setModelHints(hints);
      }
    });
    return () => hintsAborter.abort();
  }, []);

  useEffect(() => {
    const toolsAborter = new AbortController();
    void loadMcpTools(toolsAborter.signal).then((state) => {
      if (!toolsAborter.signal.aborted) {
        setMcpTools(state);
      }
    });
    return () => toolsAborter.abort();
  }, []);

  useEffect(() => {
    aborter.current = new AbortController();
    void Promise.all([getSettings(keys.PREFIX), getSettings(pyxbotKeys.PREFIX)]).then(([llm, pyxbot]) => {
      const settings = { ...llm.data.data, ...pyxbot.data.data };
      keys.reType(settings);
      pyxbotKeys.reType(settings);
      // Older saved settings stored the provider's label instead of its key; normalize for the select.
      if (settings.LLM_PROVIDER) {
        settings.LLM_PROVIDER = llmProviderFormValue(settings.LLM_PROVIDER);
      }
      // Fall back to the old enabled flag until the new key is saved, so the checkbox matches reality.
      if (settings.PYXBOT_MCP_ENABLED == null || String(settings.PYXBOT_MCP_ENABLED) === '') {
        settings.PYXBOT_MCP_ENABLED = settings.LLM_MCP_ENABLED;
      }
      saved.current = { provider: settings.LLM_PROVIDER, endpoint: settings.LLM_ENDPOINT };
      setData(settings);
    }).finally(() => setIsLoading(false));
    return () => {
      aborter.current?.abort();
    };
  }, []);

  function saveCfg(values: SettingsItem) {
    const { llm, pyxbot } = settingsSaveByPrefix(values, pyxbotKeys.PREFIX);
    void Promise.all([
      Object.keys(llm).length ? saveSettings(llm) : null,
      Object.keys(pyxbot).length ? saveSettings(pyxbot) : null,
    ]).then(() => {
      saved.current = { provider: values.LLM_PROVIDER, endpoint: values.LLM_ENDPOINT };
      form.resetFields();
      setData(prev => ({ ...prev }));
      Log.success('Settings saved');
    });
  }

  const onFormChange: FormProps<SettingsItem>['onValuesChange'] = (changed, all) => {
    setData(all);
  };

  // Runs the same check the chat uses, so a pass here means the chat can actually use this model.
  async function test() {
    aborter.current?.abort();
    aborter.current = new AbortController();
    setPassed(undefined);
    const outcome = await checkChatModel(aborter.current.signal);
    if (outcome.kind === "passed") {
      // the test question then says the outcome of the whole test
      setPassed({ message: outcome.message, press: Date.now() });
    } else if (outcome.kind === "failed") {
      Log.error('AI test failed! ' + outcome.message);
    }
  }

  function onModelMenu(open: boolean) {
    const request = modelListRequestOf(data);
    if (!open || !request) {
      return;
    }
    const key = modelListKey(request);
    if (modelList?.key === key && modelList.outcome !== 'loading' && modelList.outcome.kind !== 'aborted') {
      return;
    }
    listAborter.current?.abort();
    listAborter.current = new AbortController();
    const signal = listAborter.current.signal;
    setModelList({ key, outcome: 'loading' });
    void loadModelList(request, signal).then((outcome) => {
      if (!signal.aborted) {
        setModelList({ key, outcome });
      }
    });
  }

  // Only the list of the provider, endpoint and key now in the form is offered.
  const listRequest = modelListRequestOf(data);
  const listed = listRequest && modelList?.key === modelListKey(listRequest) ? modelList.outcome : undefined;
  const modelMenu = listed && listed !== 'loading' && listed.kind === 'ok' ? modelOptions(listed.models) : [];
  const modelNote = listed && listed !== 'loading' && listed.kind === 'error' ? listed.message : undefined;

  // another provider's endpoint never fits, so a new pick always brings its own
  const onLlmProviderChange: SelectProps['onChange'] = (value) => {
    const url = endpointForProvider(value, saved.current);
    if (url !== undefined && url !== data.LLM_ENDPOINT) {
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
          options={PROVIDER_OPTIONS} />
      </Form.Item>

      <Form.Item label="Endpoint" name={keys.get('ENDPOINT')} rules={[{ required: !!data.LLM_ENABLED, whitespace: true }]}>
        <Input disabled={!data.LLM_ENABLED} />
      </Form.Item>

      <Form.Item label="API Key" name={keys.get('API_KEY')} rules={[{ required: !!data.LLM_ENABLED && data.LLM_PROVIDER !== OLLAMA && data.LLM_API_KEY !== null, whitespace: true }]}>
        <XmInputPassword disabled={!data.LLM_ENABLED} />
      </Form.Item>

      <Form.Item label="Model" name={keys.get('MODEL')} extra={modelNote} rules={[{ required: !!data.LLM_ENABLED, whitespace: true }]}>
        <AutoComplete disabled={!data.LLM_ENABLED} placeholder={modelPlaceholder(modelHints, data.LLM_PROVIDER)}
          options={modelMenu}
          onOpenChange={onModelMenu}
          showSearch={{ filterOption: (input, option) => modelFilter(input, String(option?.value ?? ''), modelMenu) }}
          notFoundContent={listed === 'loading' ? <Spin size="small" /> : null} />
      </Form.Item>

      <WorkspaceIdField provider={data.LLM_PROVIDER} disabled={!data.LLM_ENABLED} />

      {usesProjectId(data.LLM_PROVIDER) && <Form.Item label="Project ID" name={keys.get('PROJECT_ID')} extra={projectIdHelp(data.LLM_PROVIDER)}
        rules={[{ required: !!data.LLM_ENABLED && data.LLM_PROVIDER === WATSONX, whitespace: true }]}>
        <Input disabled={!data.LLM_ENABLED} />
      </Form.Item>}

    </Card>

    {passed && <Suspense fallback={<Spin size="small" />}>
      <TestQuestion key={passed.press} checkMessage={passed.message} />
    </Suspense>}

    <Card title="MCP" extra={<XmHelp href="https://xormon.com/AI.php#MCP" />}>
      <Form.Item name={pyxbotKeys.get('MCP_ENABLED')} valuePropName="checked" label="MCP enabled">
        <Checkbox />
      </Form.Item>

      <Form.Item label="Tools">
        {mcpTools.kind === 'loading' && <Spin size="small" />}
        {mcpTools.kind === 'unavailable' && <Typography.Text type="warning"><TextWithLinks text={mcpTools.message} /></Typography.Text>}
        {mcpTools.kind === 'listed' && <McpToolList tools={mcpTools.tools} />}
      </Form.Item>
    </Card>

    <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
      <XmAsyncButton title="Checks that the AI chat can use the saved model, and asks it one question about this XorMon" onClickAsync={test} disabled={form.isFieldsTouched() || form.getFieldsError().some((item) => item.errors.length > 0)}>Test</XmAsyncButton>
      <Button type="primary" htmlType="submit">Save</Button>
    </Space>

  </Form>;
};