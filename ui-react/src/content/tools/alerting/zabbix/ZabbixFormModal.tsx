
import { QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { SaveZabbixIntegration, ZabbixIntegration } from '@dto/zabbix.dto';
import { Button, Checkbox, Col, Form, Input, InputNumber, Modal, Popover, Row, Space } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useState } from 'react';
import { XmModal } from 'src/component/modal/XmModal';
import { XmSelect } from 'src/component/select/XmSelect';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { postZabbixIntegration, putZabbixIntegration } from '../alertingService';
import { ZabbixContext } from './Zabbix';

const formLayout = {
  labelCol: { span: 7 },
  wrapperCol: { span: 17 },
};

type ZabbixFormBody = ZabbixIntegration & { isUserGroup?: boolean; };

const ZabbixFormModal: FC = () => {
  const { Item } = Form;
  const {
    form,
    isModalOpen,
    setIsModalOpen,
    editID,
    setEditID,
    getZabbixIntegrationsApi,
    dataIntegrations,
    groupOptions,
  } = useContext(ZabbixContext);

  const [isLoadingForm, setIsLoadingForm] = useState(false);
  const isUserGroupValue = Form.useWatch('isUserGroup', form);

  const closeModal = () => {
    setIsModalOpen(false);
    setEditID(null);
    form.resetFields();
  };

  const onFinish = async (values: ZabbixFormBody) => {
    try {
      setIsLoadingForm(true);
      const { isUserGroup, group, ...rest } = values;
      const payload: SaveZabbixIntegration = {
        ...rest,
        group_id: isUserGroup ? group?.group_id : undefined,
      };
      const response = editID
        ? await putZabbixIntegration(editID, payload)
        : await postZabbixIntegration(payload);
      await getZabbixIntegrationsApi();
      Log.success(response.data.message);
      closeModal();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'Operation failed', axiosError);
    } finally {
      setIsLoadingForm(false);
    }
  };

  return (
    <Modal
      title={editID ? `Edit Zabbix integration ${form.getFieldValue('label')}` : 'Add new Zabbix integration'}
      open={isModalOpen}
      onOk={closeModal}
      onCancel={closeModal}
      footer={null}
      mask={XmModal.MASK_NOT_CLOSABLE}
      width={500}
      destroyOnHidden={true}
    >
      <Form
        {...formLayout}
        form={form}
        onFinish={onFinish}
        autoComplete='off'
        initialValues={{
          zabbix_port: 10051,
          send_ok_integrations: true,
          send_per_item_integrations: false,
        }}
        disabled={isLoadingForm}
      >
        <Item
          label='Label'
          name='label'
          rules={[
            { required: true, message: 'Label is required!' },
            GLOB.TitleCharactersValidatorRule,
            {
              validator: (_, value) => {
                if (!value) return Promise.resolve();
                const isDuplicate = dataIntegrations.some(
                  integration =>
                    integration.label.toLowerCase() === value.toLowerCase() &&
                    integration.zabbix_integration_id !== editID
                );
                return isDuplicate
                  ? Promise.reject(new Error('Label must be unique!'))
                  : Promise.resolve();
              },
            },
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
                    form.setFieldValue(['group', 'name'], (option as { label: string; }).label)
                  }
                />
              </Item>
            </Col>
          </Row>
        </Item>

        <Item
          label='Zabbix Server'
          name='zabbix_server'
          rules={[
            { required: true, message: 'Zabbix Server is required!' },
            {
              pattern: /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}|(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)$/,
              message: 'Enter valid IP address or hostname',
            },
          ]}
        >
          <Input placeholder='Zabbix Server IP or Hostname' allowClear />
        </Item>

        <Item
          label='Zabbix Port'
          name='zabbix_port'
          rules={[
            { required: true, message: 'Zabbix Port is required!' },
            { type: 'number', min: 1, max: 65535, message: 'Port must be between 1 and 65535' },
          ]}
        >
          <InputNumber style={{ width: '100%' }} placeholder='10051' min={1} max={65535} />
        </Item>

        <Item
          label='Zabbix Host'
          name='zabbix_host'
          rules={[
            { required: true, message: 'Zabbix Host is required!' },
            {
              pattern: /^[a-zA-Z0-9._-]+$/,
              message: 'Only letters, numbers, dots, underscores and dashes allowed',
            },
          ]}
        >
          <Input placeholder='Host name in Zabbix' maxLength={255} allowClear />
        </Item>

        <Item
          label='Zabbix Key'
          name='zabbix_key'
          rules={[{ required: true, message: 'Zabbix Key is required!' }]}
        >
          <Input placeholder='Item key in Zabbix' allowClear />
        </Item>

        <Item label='Custom Message' name='zabbix_msg'>
          <Input placeholder='Optional message included in payload as "msg"' maxLength={255} allowClear />
        </Item>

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
        >
          <Checkbox />
        </Item>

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
          <Checkbox />
        </Item>

        <Item wrapperCol={{ offset: 7, span: 17 }} style={{ marginBottom: 0 }}>
          <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              type='default'
              htmlType='button'
              onClick={closeModal}
            >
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
    </Modal>
  );
};

export default ZabbixFormModal;
