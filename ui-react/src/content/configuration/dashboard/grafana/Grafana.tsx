import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { SettingsItem, SettingsResponseDTO } from '@dto/settings.dto';
import { UsersResponseDTO } from '@dto/usersResponse.dto';
import { Button, Card, Form, Input, InputNumber, Space, Spin, Switch } from 'antd';
import axios, { AxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { useAbortController } from 'src/hook/useAbortController';
import { Log } from 'src/service/log.service';
import { getApi, putApi } from 'src/util/apiCalls';
import { XmInputPassword } from "../../../../component/inputPassword/XmInputPassword";

type GrafanaSettingsApi = Pick<
  SettingsItem,
  'GRAFANA_HOST' | 'GRAFANA_PORT' | 'GRAFANA_TOKEN' | 'GRAFANA_SYNC' | 'GRAFANA_FOLDER' | 'GRAFANA_PROTOCOL' | 'GRAFANA_USER_ID'
>;

interface GrafanaSettings extends Omit<GrafanaSettingsApi, 'GRAFANA_SYNC'> {
  GRAFANA_FOLDER: string;
  GRAFANA_SYNC: boolean;
}

interface BasicUser {
  username: string;
  user_id: string;
}

const Grafana = () => {
  const [formGrafana] = Form.useForm<GrafanaSettings>();
  const [isGrafanaToken, setIsGrafanaToken] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isDisabled, setIsDisabled] = useState(true);
  const [userList, setUserList] = useState<BasicUser[]>([]);
  const { signal } = useAbortController();

  const sync = Form.useWatch('GRAFANA_SYNC', formGrafana);

  useEffect(() => {
    const getGrafana = async () => {
      try {
        setIsLoadingData(true);
        const response = await getApi<SettingsResponseDTO>('/api/configuration/v1/settings', signal);
        const { data } = response.data;
        const { GRAFANA_HOST, GRAFANA_PORT, GRAFANA_SYNC, GRAFANA_FOLDER, GRAFANA_PROTOCOL } = data;
        GRAFANA_HOST?.length && GRAFANA_PORT?.length && setIsGrafanaToken(true);
        formGrafana.setFieldsValue({
          GRAFANA_HOST,
          GRAFANA_PORT,
          GRAFANA_FOLDER,
          GRAFANA_PROTOCOL: GRAFANA_PROTOCOL || 'http',
          GRAFANA_SYNC: GRAFANA_SYNC === 'true' ? true : false,
          GRAFANA_USER_ID: data.GRAFANA_USER_ID
        });
        await fetchUsers();
      } catch (error) {
        if (axios.isCancel(error)) return;
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingData(false);
      }
    };
    void getGrafana();
  }, [formGrafana]);

  const fetchUsers = async () => {
    try {
      const response = await getApi<UsersResponseDTO>('/api/users/v1/users', signal);
      const { data } = response.data;
      setUserList(data.map((user) => ({ username: user.username, user_id: user.user_id.toString() })).sort((a, b) => a.username.localeCompare(b.username)));
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  const validateServer = (_, value: string) => {
    const urlRegex =
      /[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)?/gi;
    if (value && !urlRegex.test(value)) {
      return Promise.reject(new Error('Please input Server Address!'));
    }
    return Promise.resolve();
  };

  const onSubmitGrafan = async (values: GrafanaSettings) => {
    try {
      setIsLoadingData(true);
      const dataToSubmit: GrafanaSettingsApi = {
        ...values,
        GRAFANA_SYNC: String(values.GRAFANA_SYNC),
      };
      values.GRAFANA_TOKEN?.length === 0 && delete dataToSubmit.GRAFANA_TOKEN;
      await putApi<BasicResponseDTO, GrafanaSettingsApi>(
        '/api/configuration/v1/settings',
        dataToSubmit
      );
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      formGrafana.setFieldValue('GRAFANA_TOKEN', '');
      setIsGrafanaToken(true);
      setIsLoadingData(false);
      setIsDisabled(true);
    }
  };

  const onResync = async () => {
    try {
      setIsLoadingData(true);
      await putApi<BasicResponseDTO, GrafanaSettingsApi>(
        '/api/configuration/v1/settings',
        {
          GRAFANA_SYNC: 'true'
        }
      );
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  const onTestConfig = async () => {
    try {
      setIsLoadingData(true);
      const response = await getApi<BasicResponseDTO>('/api/dashboard/v1/grafana/test', signal);
      Log.success(response.data.message);
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  const onValuesChange = () => {
    setIsDisabled(false);
  };

  const onReset = async () => {
    try {
      setIsLoadingData(true);
      await putApi<BasicResponseDTO, GrafanaSettingsApi>('/api/configuration/v1/settings', {
        GRAFANA_HOST: '',
        GRAFANA_PORT: '',
        GRAFANA_TOKEN: '',
        GRAFANA_FOLDER: '',
        GRAFANA_PROTOCOL: 'http',
        GRAFANA_SYNC: 'false',
        GRAFANA_USER_ID: ''
      });
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      formGrafana.resetFields();
      setIsGrafanaToken(false);
      setIsLoadingData(false);
    }
  };

  return (
    <Form
      form={formGrafana}
      onFinish={onSubmitGrafan}
      onValuesChange={onValuesChange}
      layout='horizontal'
      autoComplete='off'
      initialValues={{ disabled: false }}
      size='small'
      labelCol={{ span: 9 }}
      wrapperCol={{ span: 14 }}
    >
      <Card style={{ width: 495 }}>
        <Spin description='Loading...' spinning={isLoadingData}>
          <Card style={{ width: 470 }} title="Configuration">
            <Form.Item
              name='GRAFANA_HOST'
              label='Server address'
              rules={[
                { required: true, message: 'Please input host!' },
                { validator: validateServer },
              ]}
              style={{ marginTop: 16 }}
            >
              <Input placeholder='e.g., 11.22.333.44' allowClear maxLength={255} />
            </Form.Item>
            <Form.Item
              name='GRAFANA_PORT'
              label='Port'
              rules={[{ required: true, message: 'Please input port!' }]}
            >
              <InputNumber stringMode min={0} max={65535} placeholder='3000' />
            </Form.Item>
            <Form.Item
              name='GRAFANA_TOKEN'
              label='Token'
              rules={[{ required: !isGrafanaToken, message: 'Please input Token!' }]}
            >
              <XmInputPassword
                textarea
                autoSize
                title="Grafana Token"
                placeholder={isGrafanaToken
                  ? 'A Grafana API token is saved. Enter a new one to replace it (optional).'
                  : 'Enter your Grafana API token here'}
              />
            </Form.Item>
            <Form.Item
              name='GRAFANA_PROTOCOL'
              label='Protocol'
              rules={[{ required: true, message: 'Please select', enum: ['http', 'https'] }]}
            >
              <XmSelect
                placeholder='Select a protocol'
                defaultValue={'http'}
                options={[
                  { label: 'HTTP', value: 'http' },
                  { label: 'HTTPS', value: 'https' },
                ]}
                ignoreReadonly
              />
            </Form.Item>
          </Card>
          <Card style={{ width: 470 }} title="Synchronization">
            <Form.Item
              name='GRAFANA_FOLDER'
              label='Root Folder'
              style={{ marginTop: 16 }}
            >
              <Input allowClear maxLength={255} />
            </Form.Item>
            <Form.Item
              name='GRAFANA_USER_ID'
              label='Sync User'
              rules={[{ required: sync === true, message: 'Please select user' }]}
            >
              <XmSelect
                placeholder='Select sync user'
                options={userList.map((user) => ({
                  label: user.username,
                  value: user.user_id,
                }))}
                ignoreReadonly
              />
            </Form.Item>
            <Form.Item name='GRAFANA_SYNC' label='Dashboard synchronization' valuePropName='checked'>
              <Switch />
            </Form.Item>
          </Card>
          <Form.Item style={{ textAlign: 'right', marginTop: "1rem" }} wrapperCol={{ span: 24 }}>
            <Space size='small'>
              <Button size='middle' onClick={onReset}>
                Clear
              </Button>
              <Button size='middle' disabled={!sync} onClick={onResync}>
                ReSync Dashboards
              </Button>
              <Button onClick={onTestConfig} disabled={!isDisabled} size='middle'>
                Test configuration
              </Button>
              <Button
                type='primary'
                size='middle'
                htmlType='submit'
                loading={isLoadingData}
                disabled={isDisabled}
              >
                Save configuration
              </Button>
            </Space>
          </Form.Item>
        </Spin>
        <a href="https://xormon.com/grafana.php" target="_blank">Upstream XorMon to Grafana documentation</a>
      </Card>
    </Form>
  );
};

export default Grafana;
