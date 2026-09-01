import { QuestionCircleOutlined } from '@ant-design/icons';
import {
  AlertingIntegration,
  AlertingIntegrationDTO,
  SaveAlertingIntegration,
} from '@dto/alerting.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Checkbox, Col, Form, Input, Popover, Row, Space, Tabs, Typography } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { postApi, putApi } from 'src/util/apiCalls';
import { IntegrationsContext } from '../pages/Integrations';
import HeaderTableIntegrations from './IntegrationsHeaderTable';
import JsonEditorIntegrations from './IntegrationsJsonEditor';

const { Text } = Typography;
export interface ISaveAlertingIntegration extends Omit<AlertingIntegration, 'body' | 'body2' | 'body3' | 'body4'> {
  body?: string | object;
  body2?: string | object;
  body3?: string | object;
  body4?: string | object;
  isUserGroup?: boolean;
  group?: { group_id: number; name: string };
  headersList?: { key: string; value: string }[];
}

type TabKey = 'alert' | 'event' | 'event_mirror' | 'event_snapshot';

const bodyPlaceholders = {
  alert: [
    '{SUBSYSTEM}', '{TIME}', '{AUTHOR}', '{ALERT_NAME}', '{METRIC}', '{LIMIT}', '{LEVEL}', '{ITEMS}', "breakline",
    '{ITEMS_WITH_VALUES}', '{ITEMS_WITH_PARENTS}', '{ITEM_IDS}', '{VALUES}', '{PARENTS}', '{ITEMS_WITH_TAGS}', '{MORE_INFO}'
  ],
  event: [
    '{STATUS}', '{TIME}', '{DEVICE}', '{REASON}', '{HW_TYPE}', '{CLASS}', '{TAGS}', '{DESCRIPTION}'
  ],
  event_mirror: [
    '{STATUS}', '{TIME}', '{REASON}', '{SYSTEM}', '{REMOTE_SYSTEM}', '{SOURCE_VOL}', '{TARGET_VOL}', '{HW_TYPE}', '{CLASS}'
  ],
  event_snapshot: [
    '{STATUS}', '{TIME}', '{SNAPSHOT_NAME}', '{SYSTEM}', '{START_TIME}', '{PROGRESS}', '{HW_TYPE}', '{CLASS}'
  ]
};

interface TabProps {
  key: TabKey;
  label: string;
  forceRender?: boolean;
  children: React.ReactNode;
}

const formLayout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 17 },
};

const urlRegex = new RegExp(
  /^https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)$/i
);

const methodOptions = [
  {
    value: 'GET',
    label: 'GET',
  },
  {
    value: 'POST',
    label: 'POST',
  },
  {
    value: 'PUT',
    label: 'PUT',
  },
  {
    value: 'PATCH',
    label: 'PATCH',
  },
  {
    value: 'DELETE',
    label: 'DELETE',
  },
];

const emptyJson = '{\n  \n}';

const IntegrationsFormModal: FC = () => {
  const { Item } = Form;
  const {
    form,
    isModalOpen,
    setIsModalOpen,
    editID,
    setEditID,
    getIntegrationsApi,
    dataIntegrations,
    groupOptions,
  } = useContext(IntegrationsContext);

  const [currentTab, setCurrentTab] = useState<TabKey>('alert');
  const [isLoadingForm, setIsLoadingForm] = useState(false);
  const isUserGroupValue = Form.useWatch('isUserGroup', form);

  useEffect(() => {
    if (!isModalOpen) return;
    setCurrentTab('alert');
    if (editID) {
      const integration = (dataIntegrations as AlertingIntegration[]).find(i => i.alerting_integration_id === editID);
      if (integration) {
        const { headers } = integration;
        const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
        form.setFieldsValue({
          ...integration,
          body: isObj(integration.body) && Object.keys(integration.body).length ? JSON.stringify(integration.body, null, 2) : emptyJson,
          body2: isObj(integration.body2) && Object.keys(integration.body2).length ? JSON.stringify(integration.body2, null, 2) : emptyJson,
          body3: isObj(integration.body3) && Object.keys(integration.body3).length ? JSON.stringify(integration.body3, null, 2) : emptyJson,
          body4: isObj(integration.body4) && Object.keys(integration.body4).length ? JSON.stringify(integration.body4, null, 2) : emptyJson,
          headersList: isObj(headers) ? Object.entries(headers as Record<string, string>).map(([key, value]) => ({ key, value })) : [],
          isUserGroup: !!integration.group_id,
          group: integration.group_id
            ? { group_id: integration.group_id, name: groupOptions.find(o => o.value === integration.group_id)?.label as string }
            : null,
        });
      }
    } else {
      form.setFieldsValue({
        body: emptyJson,
        body2: emptyJson,
        body3: emptyJson,
        body4: emptyJson,
      });
    }
  }, [isModalOpen, editID, form, dataIntegrations, groupOptions]);

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const handleAfterClose = () => {
    setEditID(null);
    form.resetFields();
  };

  const parseBody = (body: string | object | undefined) =>
    body ? JSON.parse(body as string) : {};

  const onFinish = async (values: ISaveAlertingIntegration) => {
    const { isUserGroup, group, headersList, ...rest } = values;
    const tmpValues: SaveAlertingIntegration = {
      ...rest,
      body: parseBody(rest.body),
      body2: parseBody(rest.body2),
      body3: parseBody(rest.body3),
      body4: parseBody(rest.body4),
      headers: Object.fromEntries(
        (headersList ?? [])
          .filter(h => h?.key && h?.value)
          .map(h => [h.key.trim(), h.value.trim()])
      ),
      group_id: isUserGroup ? group?.group_id : undefined,
    };
    try {
      setIsLoadingForm(true);
      const response = editID
        ? await putApi<AlertingIntegrationDTO, SaveAlertingIntegration>(
          `${API_URL.ALERTING_INTEGRATIONS}${editID}`,
          tmpValues
        )
        : await postApi<AlertingIntegrationDTO, SaveAlertingIntegration>(
          `${API_URL.ALERTING_INTEGRATIONS}`,
          tmpValues
        );
      await getIntegrationsApi();
      Log.success(response.data.message);
      closeModal();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingForm(false);
    }
  };

  const tabData: TabProps[] = [
    {
      key: "alert",
      label: "Alert",
      forceRender: true,
      children: (
        <>
          <Item
            label={
              <>
                Send alert per item&nbsp;
                <Popover
                  content={"This setting will make alerting send an integration for each selected item separately.(VM, Pool, Volume etc.)"}
                  trigger="hover"
                >
                  <Button type="text" size="small" icon={<QuestionCircleOutlined />} style={{ padding: 0, cursor: "help" }} />
                </Popover>
              </>
            }
            name="send_per_item_integrations"
            valuePropName="checked"
            style={{ marginBottom: 5 }}
          >
            <Checkbox />
          </Item>
          <JsonEditorIntegrations label="Body" path="body" />
        </>
      ),
    },
    {
      key: "event",
      label: "HW Event",
      forceRender: true,
      children: (
        <>
          <Item
            label={
              <>
                Send OK status&nbsp;
                <Popover content={"Send information when the status changes back to OK."} trigger="hover">
                  <Button type="text" size="small" icon={<QuestionCircleOutlined />} style={{ padding: 0, cursor: "help" }} />
                </Popover>
              </>
            }
            name="send_ok_integrations"
            valuePropName="checked"
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked />
          </Item>
          <JsonEditorIntegrations label="Body" path="body2" />
        </>
      ),
    },
    {
      key: "event_mirror",
      label: "HW Event Mirror",
      forceRender: true,
      children: (
        <>
          <Item
            label={
              <>
                Send OK status&nbsp;
                <Popover content={"Send information when the status changes back to OK."} trigger="hover">
                  <Button type="text" size="small" icon={<QuestionCircleOutlined />} style={{ padding: 0, cursor: "help" }} />
                </Popover>
              </>
            }
            name="send_ok_integrations"
            valuePropName="checked"
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked />
          </Item>
          <JsonEditorIntegrations label="Body" path="body3" />
        </>
      ),
    },
    {
      key: "event_snapshot",
      label: "HW Event Snapshot",
      forceRender: true,
      children: (
        <>
          <Item
            label={
              <>
                Send OK status&nbsp;
                <Popover content={"Send information when the status changes back to OK."} trigger="hover">
                  <Button type="text" size="small" icon={<QuestionCircleOutlined />} style={{ padding: 0, cursor: "help" }} />
                </Popover>
              </>
            }
            name="send_ok_integrations"
            valuePropName="checked"
            style={{ marginBottom: 5 }}
          >
            <Checkbox defaultChecked />
          </Item>
          <JsonEditorIntegrations label="Body" path="body4" />
        </>
      ),
    },
  ];

  return (
    <XmModal
      title={editID ? `Edit integration ${form.getFieldValue('label')}` : 'Add new integration'}
      open={isModalOpen}
      onOk={() => form.submit()}
      onCancel={closeModal}
      afterClose={handleAfterClose}
      footer={null}
      mask={XmModal.MASK_NOT_CLOSABLE}
      width={677}
      destroyOnHidden={true}
    >
      <Form
        {...formLayout}
        form={form}
        onFinish={onFinish}
        autoComplete='off'
        initialValues={{
          method: 'POST',
        }}
        disabled={isLoadingForm}
      >
        <Item
          label='Label'
          name='label'
          rules={[
            { required: true, message: 'Label is required!' },
            GLOB.TitleCharactersValidatorRule,
          ]}
        >
          <Input placeholder='Label of integration' maxLength={70} allowClear />
        </Item>
        <Item label='Group alert'>
          <Row gutter={8} align='middle' wrap={false}>
            <Col flex='none'>
              <Item name='isUserGroup' valuePropName='checked' noStyle>
                <Checkbox
                  onChange={e => {
                    if (!e.target.checked) form.setFieldValue(['group'], null);
                  }}
                />
              </Item>
            </Col>
            <Col flex='auto'>
              <Item
                name={['group', 'group_id']}
                dependencies={['isUserGroup']}
                noStyle
                rules={[
                  ({ getFieldValue }) => ({
                    required: !!getFieldValue('isUserGroup'),
                    message: 'User group is required',
                  }),
                ]}
              >
                <XmSelect
                  className='w-100'
                  options={groupOptions}
                  disabled={!isUserGroupValue}
                  allowClear
                  ignoreReadonly
                  placeholder='Select one of your user groups'
                  onSelect={(_value, option) =>
                    form.setFieldValue(['group', 'name'], (option as { label: string }).label)
                  }
                />
              </Item>
            </Col>
          </Row>
        </Item>
        <Item
          label='Method'
          name='method'
          rules={[
            { required: true, message: 'Please select Method!' },
            GLOB.TitleCharactersValidatorRule,
          ]}
        >
          <XmSelect options={methodOptions} ignoreReadonly placeholder='Method for integration' allowClear />
        </Item>
        <Item
          label='URL'
          name='url'
          rules={[
            {
              required: true,
              message: 'Please input your website URL!',
            },
            {
              pattern: urlRegex,
              message: 'Please enter a valid URL! URL must start with http:// or https://',
            },
          ]}
        >
          <Input placeholder='Enter URL or paste text' allowClear />
        </Item>
        <Item label='Headers'>
          <HeaderTableIntegrations />
        </Item>
        <Tabs
          items={tabData}
          defaultActiveKey={currentTab}
          onChange={(key: TabKey) => setCurrentTab(key)}
        />
        <div
          style={{
            marginBottom: 20,
            display: 'flex',
            marginLeft: 22,
            // justifyContent: 'center',
          }}
        >
          <Text>
            You can use the following placeholders:
            {bodyPlaceholders[currentTab].join(', ').split('breakline,').map((item, index) => (
              <>
                <br />
                <Text code key={index}>{item}</Text>
              </>
            ))}
          </Text>
        </div>
        <Item labelCol={{ span: 0 }} wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <Space size={10} style={{ float: 'right' }}>
            <Button htmlType='button' onClick={closeModal}>
              Cancel
            </Button>
            <Button
              type='primary'
              htmlType='submit'
              title='Changes will be persisted after save'
              loading={isLoadingForm}
            >
              {editID ? 'Update' : 'Add'}
            </Button>
          </Space>
        </Item>
      </Form>
    </XmModal>
  );
};

export default IntegrationsFormModal;
