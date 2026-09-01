
import { DeleteOutlined, EditOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { ZabbixIntegration } from '@dto/zabbix.dto';
import { Button, notification, Popconfirm, Tooltip, Typography } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { Log } from 'src/service/log.service';
import { deleteZabbixIntegration } from '../alertingService';
import { ZabbixContext } from './Zabbix';

import { API_URL } from "src/data/Api";
import { postApi } from "src/util/apiCalls";
import { GLOB } from 'src/util/Glob';
import { TextUtil } from 'src/util/TextUtil';

const { Text } = Typography;

const ZabbixTable: FC = () => {
  const {
    form,
    setIsModalOpen,
    getZabbixIntegrationsApi,
    dataIntegrations,
    isLoadingData,
    setIsLoadingData,
    setEditID,
    groupOptions,
  } = useContext(ZabbixContext);

  const [api, contextHolder] = notification.useNotification();


  useEffect(() => {
    void getZabbixIntegrationsApi();
  }, [getZabbixIntegrationsApi]);

  const [gs] = useState(() => new GridScope<ZabbixIntegration>());

  const editIntegration = (values: ZabbixIntegration) => {
    setIsModalOpen(true);
    setEditID(values.zabbix_integration_id);
    form.setFieldsValue({
      ...values,
      isUserGroup: !!values.group_id,
      group: values.group_id
        ? { group_id: values.group_id, name: groupOptions.find(o => o.value === values.group_id)?.label as string }
        : null,
    } as ZabbixIntegration);
  };

  const handleDelete = async (values: ZabbixIntegration) => {
    const { zabbix_integration_id } = values;
    setIsLoadingData(true);
    try {
      const response = await deleteZabbixIntegration(zabbix_integration_id);
      Log.success(response.data.message);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || "Delete failed", axiosError);
    } finally {
      setIsLoadingData(false);
      void getZabbixIntegrationsApi();
    }
  };

  const testIntegrationApi = async (id: string) => {
    setIsLoadingData(true);
    try {
      const response = await postApi<BasicResponseDTO>(`${API_URL.ZABBIX_INTEGRATION}/${id}/test`);
      if (response.data.data.statusCode === 200) {
        api.success({
          title: 'Test Integration',
          description: response.data.data.message,
          duration: 3,
          placement: "top"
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
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  };

  return (
    <>
      {contextHolder}
      <gs.Grid
        dataSource={dataIntegrations}
        loading={isLoadingData}
        rowKey='zabbix_integration_id'
        topOffset={150}
      >
        <gs.Col
          title='Label'
          dataIndex='label'
          minWidth={150}
          filter={{ field: ['label'] }}
          sorter={(a, b) => GLOB.naturalSort(a.label, b.label)}
        />

        <gs.Col
          title='Zabbix Server'
          minWidth={150}
          filter={{ field: ['zabbix_server'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) =>
            TextUtil.matchFilter(record.zabbix_server + ':' + record.zabbix_port, value.toString(), isCaseSensitive, isRegex)
          }
          sorter={(a, b) => GLOB.naturalSort(a.zabbix_server, b.zabbix_server)}
          render={(_, record: ZabbixIntegration) => <Text>{record.zabbix_server}:{record.zabbix_port}</Text>}
        />

        <gs.Col
          title='Zabbix Host'
          dataIndex='zabbix_host'
          minWidth={150}
          filter={{ field: ['zabbix_host'] }}
          sorter={(a, b) => GLOB.naturalSort(a.zabbix_host, b.zabbix_host)}
        />
        <gs.Col
          title='Zabbix Key'
          dataIndex='zabbix_key'
          minWidth={150}
          filter={{ field: ['zabbix_key'] }}
          sorter={(a, b) => GLOB.naturalSort(a.zabbix_key, b.zabbix_key)}
        />
        <gs.Col
          title='Group Shared'
          minWidth={130}
          align='center'
          filter={{ field: ['group_id'] }}
          onFilter={(value, record, isCaseSensitive, isRegex) =>
            TextUtil.matchFilter((groupOptions.find(o => o.value === record.group_id)?.label as string) ?? '', value.toString(), isCaseSensitive, isRegex)
          }
          render={(_, record: ZabbixIntegration) => (groupOptions.find(o => o.value === record.group_id)?.label as string) ?? '—'}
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
          render={(_, record: ZabbixIntegration) => (
            <>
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
                onClick={() => testIntegrationApi(record.zabbix_integration_id)}
              />
              <Popconfirm
                title={`Delete integration ${record.label} ?`}
                onConfirm={() => handleDelete(record)}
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

export default ZabbixTable;
