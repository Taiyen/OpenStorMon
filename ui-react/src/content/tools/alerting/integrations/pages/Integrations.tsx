import { AlertingIntegration } from '@dto/alerting.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Form, FormInstance } from 'antd';
import { DefaultOptionType } from 'antd/lib/select';
import { AxiosError } from 'axios';
import {
  createContext,
  Dispatch,
  FC,
  SetStateAction,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { XmHelp } from 'src/component/help/XmHelp';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { AlertingGlobalContext } from '../../Alerting';
import { getAlertIntegrations } from '../../alertingService';
import FormModalIntegrations, {
  ISaveAlertingIntegration,
} from '../components/IntegrationsFormModal';
import TableIntegrations from '../components/IntegrationsTable';

interface IIntegrationsContext {
  form: FormInstance<ISaveAlertingIntegration>;
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  getIntegrationsApi: () => Promise<void>;
  dataIntegrations: ISaveAlertingIntegration[];
  setDataIntegrations: Dispatch<SetStateAction<AlertingIntegration[]>>;
  isLoadingData: boolean;
  setIsLoadingData: Dispatch<SetStateAction<boolean>>;
  editID: string;
  setEditID: Dispatch<SetStateAction<string>>;
  groupOptions: DefaultOptionType[];
}

export const IntegrationsContext = createContext<IIntegrationsContext>(null);

const Integrations: FC = () => {
  const [alertingCtx, setAlertingCtx] = useContext(AlertingGlobalContext);
  const dataIntegrations = alertingCtx.customIntegrations;
  const setDataIntegrations = useCallback((ints: AlertingIntegration[]) => setAlertingCtx(prev => ({ ...prev, customIntegrations: ints })), [setAlertingCtx]);
  const [form] = Form.useForm<AlertingIntegration>();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [editID, setEditID] = useState(null);

  const getIntegrationsApi = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const response = await getAlertIntegrations();
      const { data } = response.data;
      setDataIntegrations(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message ?? axiosError.message, axiosError);
    } finally {
      setIsLoadingData(false);
    }
  }, [setDataIntegrations]);

  const valueContext = useMemo(
    () => {
      const groupOptions = alertingCtx.groupOptions?.length
        ? alertingCtx.groupOptions
        : GLOB.userInfo.groups?.map(g => ({ label: g.name, value: g.group_id })) ?? [];

      return {
        form,
        isModalOpen,
        setIsModalOpen,
        getIntegrationsApi,
        dataIntegrations,
        setDataIntegrations,
        isLoadingData,
        setIsLoadingData,
        editID,
        setEditID,
        groupOptions,
      };
    },
    [form, isModalOpen, getIntegrationsApi, dataIntegrations, setDataIntegrations, isLoadingData, editID, alertingCtx.groupOptions]
  );

  return (
    <IntegrationsContext.Provider value={valueContext as IIntegrationsContext}>
      <div className='xm-alerting-table-block'>
        <div className='xm-alerting-buttons-header'>
          <Button
            onClick={() => {
              setEditID(null);
              setIsModalOpen(true);
            }}
          >
            New Integration
          </Button>
          <XmHelp href='https://xormon.com/alerting-integrations.php#builder' />
        </div>
        <TableIntegrations />
        <FormModalIntegrations />
      </div>
    </IntegrationsContext.Provider>
  );
};

export default Integrations;
