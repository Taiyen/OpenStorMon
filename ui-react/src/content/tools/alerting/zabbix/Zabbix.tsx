import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { ZabbixIntegration } from '@dto/zabbix.dto';
import { Button, Form, FormInstance } from 'antd';
import { DefaultOptionType } from 'antd/lib/select';
import { AxiosError } from 'axios';
import { createContext, Dispatch, FC, SetStateAction, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { AlertingGlobalContext } from '../Alerting';
import { getZabbixIntegrations } from '../alertingService';
import ZabbixFormModal from './ZabbixFormModal';
import ZabbixTable from './ZabbixTable';

export type ZabbixFormBody = ZabbixIntegration & { isUserGroup?: boolean; };

interface IZabbixContext {
  form: FormInstance<ZabbixFormBody>;
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  getZabbixIntegrationsApi: () => Promise<void>;
  dataIntegrations: ZabbixIntegration[];
  setDataIntegrations: Dispatch<SetStateAction<ZabbixIntegration[]>>;
  isLoadingData: boolean;
  setIsLoadingData: Dispatch<SetStateAction<boolean>>;
  editID: string;
  setEditID: Dispatch<SetStateAction<string>>;
  groupOptions: DefaultOptionType[];
}

export const ZabbixContext = createContext<IZabbixContext>(null);

const Zabbix: FC = () => {
  const [alertingCtx, setGlobCtx] = useContext(AlertingGlobalContext);

  const [form] = Form.useForm<ZabbixFormBody>();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [dataIntegrations, setDataIntegrations] = useState<ZabbixIntegration[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [editID, setEditID] = useState(null);

  useEffect(() => {
    setGlobCtx(prev => ({ ...prev, zabbixIntegrations: dataIntegrations }));
  }, [dataIntegrations, setGlobCtx]);

  const getZabbixIntegrationsApi = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const response = await getZabbixIntegrations();
      const { data } = response.data;
      setDataIntegrations(data || []);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'Failed to fetch Zabbix integrations', axiosError);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  const valueContext = useMemo(
    () => {
      const groupOptions = alertingCtx.groupOptions?.length
        ? alertingCtx.groupOptions
        : GLOB.userInfo.groups?.map(g => ({ label: g.name, value: g.group_id })) ?? [];

      return {
        form,
        isModalOpen,
        setIsModalOpen,
        getZabbixIntegrationsApi,
        dataIntegrations,
        setDataIntegrations,
        isLoadingData,
        setIsLoadingData,
        editID,
        setEditID,
        groupOptions,
      };
    },
    [form, isModalOpen, getZabbixIntegrationsApi, dataIntegrations, isLoadingData, editID, alertingCtx.groupOptions]
  );

  return (
    <ZabbixContext.Provider value={valueContext}>
      <div className='xm-alerting-table-block'>
        <div className='xm-alerting-buttons-header'>
          <Button
            onClick={() => {
              setEditID(null);
              setIsModalOpen(true);
            }}
          >
            New Zabbix Integration
          </Button>
          <XmHelp href='https://xormon.com/alerting-integrations.php#zabbix' />
        </div>
        <ZabbixTable />
        <ZabbixFormModal />
      </div>
    </ZabbixContext.Provider>
  );
};

export default Zabbix;
