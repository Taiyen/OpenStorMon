import { CopyOutlined, DeleteOutlined, EditOutlined, PlayCircleOutlined } from '@ant-design/icons';
import {
  AlertingIntegration,
  AlertingIntegrationDTO,
  AlertingIntegrationTestResponse,
  SaveAlertingIntegration,
} from '@dto/alerting.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { DateUtil } from "@dto/util/DateUtil";
import { Button, notification, Popconfirm, Tooltip, Typography } from 'antd';
import axios, { AxiosError } from 'axios';
import dayjs from 'dayjs';
import { FC, useContext, useEffect, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { API_URL } from 'src/data/Api';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from "src/util/Glob";
import { TextUtil } from 'src/util/TextUtil';
import { IntegrationsContext } from '../pages/Integrations';
import { ISaveAlertingIntegration } from './IntegrationsFormModal';

const { Text } = Typography;

const DATE_FORMAT = `${DateUtil.DATETIME_FORMAT}:ss`;

const IntegrationsTable: FC = () => {
  const {
    setIsModalOpen,
    getIntegrationsApi,
    dataIntegrations,
    isLoadingData,
    setIsLoadingData,
    setEditID,
    groupOptions,
  } = useContext(IntegrationsContext);

  const [api, contextHolder] = notification.useNotification();

  useEffect(() => {
    void getIntegrationsApi();
  }, [getIntegrationsApi]);

  const [gs] = useState(() => new GridScope<ISaveAlertingIntegration | AlertingIntegration>());

  const testIntegrationApi = async (id: string) => {
    setIsLoadingData(true);
    try {
      const response = await postApi<AlertingIntegrationTestResponse>(`${API_URL.ALERTING_INTEGRATIONS}${id}/test`);
      if (response.data.data.success === 'ok') {
        api.success({
          title: 'Test Integration',
          description: response.data.data.message,
          duration: 3,
          placement: "top"
        });
      } else if (response.data.data.success === 'warning') {
        api.warning({
          title: 'Test Integration Problem',
          description: response.data.data.message,
          duration: 5,
          placement: "top",
        });
      } else {
        api.error({
          title: 'Test Integration Failed',
          description: response.data.data.message,
          duration: 5,
          placement: "top",

        });
      }
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  const testAlertingIntegration = async (value: AlertingIntegration) => {
    const { alerting_integration_id } = value;
    await testIntegrationApi(alerting_integration_id);
  };

  const editIntegration = (values: AlertingIntegration | ISaveAlertingIntegration) => {
    setEditID(values.alerting_integration_id);
    setIsModalOpen(true);
  };

  const deleteIntegration = async (values: AlertingIntegration) => {
    const { alerting_integration_id } = values;
    const deleteIntegrationApi = async (id: string) => {
      setIsLoadingData(true);
      try {
        const response = await axios.delete<BasicResponseDTO>(
          `${API_URL.ALERTING_INTEGRATIONS}${id}`
        );
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      } finally {
        setIsLoadingData(false);
        void getIntegrationsApi();
      }
    };
    await deleteIntegrationApi(alerting_integration_id);
  };

  const cloneIntegration = async (values: AlertingIntegration) => {
    const { alerting_integration_id: clonedIntegrationId, label, ...rest } = values;
    void clonedIntegrationId;
    const cloneIntegrationApi = async () => {
      setIsLoadingData(true);
      try {
        const response = await postApi<AlertingIntegrationDTO, SaveAlertingIntegration>(
          `${API_URL.ALERTING_INTEGRATIONS}`,
          {
            label: label.includes('clone')
              ? label.replace(/clone .+$/, `clone ${dayjs().format(DATE_FORMAT)}`)
              : `${label} clone ${dayjs().format(DATE_FORMAT)}`,
            ...rest,
          }
        );
        Log.success(response.data.message);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
      } finally {
        setIsLoadingData(false);
        void getIntegrationsApi();
      }
    };
    await cloneIntegrationApi();
  };

  return (
    <>
      {contextHolder}
      <gs.Grid
        dataSource={dataIntegrations}
        loading={isLoadingData}
        rowKey='alerting_integration_id'
        topOffset={150}
      >
        <gs.Col title='Label'
          dataIndex='label'
          minWidth={150}
          filter={{ field: ['label'] }}
          sorter={(a, b) => GLOB.naturalSort(a?.label, b?.label)}
          defaultSortOrder="ascend"
        />
        <gs.Col
          title='Endpoint'
          dataIndex='url'
          minWidth={200}
          filter={{ field: ['url'] }}
          render={(text) => <Text>{TextUtil.trimEnd(text, 64)}</Text>}
        />
        <gs.Col
          title='Group Shared'
          minWidth={130}
          align='center'
          filter={{ field: ['group_id'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) =>
            TextUtil.matchFilter((groupOptions.find(o => o.value === record.group_id)?.label as string) ?? '', value.toString(), isCaseSensitive, isRegex)
          }
          render={(_, record) => (groupOptions.find(o => o.value === record.group_id)?.label as string) ?? '—'}
          sorter={(a, b) => GLOB.naturalSort(
            (groupOptions.find(o => o.value === a.group_id)?.label as string) ?? '',
            (groupOptions.find(o => o.value === b.group_id)?.label as string) ?? ''
          )}
        />
        <gs.Col
          title='Actions'
          key='actions'
          minWidth={70}
          align='center'
          render={(_, record: AlertingIntegration) => (
            <>
              <Button
                type='text'
                icon={
                  <Tooltip title='Clone integration'>
                    <CopyOutlined />
                  </Tooltip>
                }
                onClick={() => cloneIntegration(record)}
              />

              <Button
                type='text'
                icon={
                  <Tooltip title='Edit integration'>
                    <EditOutlined />
                  </Tooltip>
                }
                onClick={() => editIntegration(record)}
              />
              <Button
                type='text'
                icon={
                  <Tooltip title='Send test integration'>
                    <PlayCircleOutlined />
                  </Tooltip>
                }
                onClick={() => testAlertingIntegration(record)}
              />
              <Popconfirm
                title={`Delete integration ${record.label} ?`}
                onConfirm={() => deleteIntegration(record)}
              >
                <Button
                  type='text'
                  className='hover-danger'
                  icon={
                    <Tooltip title='Delete integration'>
                      <DeleteOutlined />
                    </Tooltip>
                  }
                />
              </Popconfirm>
            </>
          )}
        />
      </gs.Grid>
    </>
  );
};

export default IntegrationsTable;
