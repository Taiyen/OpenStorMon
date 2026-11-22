import { DeviceGroup, DeviceGroupsResponseDTO } from "@dto/deviceGroupHwAlerting.dto";
import { UserDTO } from "@dto/usersResponse.dto";
import { Form, FormInstance } from "antd";
import { DefaultOptionType } from "antd/lib/select";
import axios from "axios";
import { Dispatch, FC, SetStateAction, createContext, useCallback, useContext, useMemo, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { useAbortController } from "src/hook/useAbortController";
import { GLOB } from "src/util/Glob";
import { getApi } from "src/util/apiCalls";
import { AlertingGlobalContext } from "../../Alerting";
import { IntegrationTarget, TargetOptionType, emailGroupToOption } from "../../AlertingTypes";
import { Expression } from "../interface/typesAPI";
import AlertingDscr from "./AlertingHWDscr";
import AlertingHWForm, { DeviceGroupHwAlertingFormBody } from "./AlertingHWForm/AlertingHWForm";
import AlertingHWModalTable from "./AlertingHWModalTable";
import AlertingGlobalTable from "./AlertingHWTable/AlertingHWTable";

interface IAlertingHWContext {
  form: FormInstance<DeviceGroupHwAlertingFormBody>;
  userInfo: Readonly<UserDTO>;
  emailOpts: TargetOptionType[];
  intgOpts: TargetOptionType[];
  groupOptions: DefaultOptionType[];
  isEdit: boolean;
  setIsEdit: Dispatch<SetStateAction<boolean>>;
  isModalOpen: boolean;
  setIsModalOpen: Dispatch<SetStateAction<boolean>>;
  dataDevices: DeviceGroup[];
  setDataDevices: Dispatch<SetStateAction<DeviceGroup[]>>;
  isLoadingData: boolean;
  setIsLoadingData: Dispatch<SetStateAction<boolean>>;
  getDataDevice: () => Promise<void>;
  editedValues: DeviceGroup;
  setEditedValues: Dispatch<SetStateAction<DeviceGroup>>;
  modalTableOpen: boolean;
  setModalTableOpen: Dispatch<SetStateAction<boolean>>;
  expressionData: Expression[];
  setExpressionData: Dispatch<SetStateAction<Expression[]>>;
}

export const AlertingHWContext = createContext<IAlertingHWContext>(null);

const AlertingHW: FC = () => {
  const emailGroups = useAppGlobStore(s => s.emailGroups);

  const { userInfo } = GLOB;

  const [form] = Form.useForm<DeviceGroupHwAlertingFormBody>();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTableOpen, setModalTableOpen] = useState(false);
  const [dataDevices, setDataDevices] = useState<DeviceGroup[]>([]);
  const [expressionData, setExpressionData] = useState<Expression[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isEdit, setIsEdit] = useState(false);
  const [editedValues, setEditedValues] = useState<DeviceGroup>(null);
  const optsContext = useContext(AlertingGlobalContext);
  const { signal } = useAbortController();

  const getDataDevice = useCallback(async () => {
    try {
      const response = await getApi<DeviceGroupsResponseDTO>(
        "/api/alerting/v1/hw/deviceGroups", signal
      );
      const { data } = response.data;
      setDataDevices(data.map(el => ({ ...el, key: el.device_group_id })));
    } catch (error) {
      if (axios.isCancel(error)) return;
      console.error(error);
    } finally {
      setIsLoadingData(false);
    }
  }, [signal]);

  const valueContext = useMemo(() => {
    const groupOptions = optsContext[0].groupOptions?.length
      ? optsContext[0].groupOptions
      : GLOB.userInfo.groups?.map(g => ({ label: g.name, value: g.group_id })) ?? [];

    const intgOpts = IntegrationTarget.toOptions({
      ...IntegrationTarget.fromSettings(optsContext[0].settingsAll),
      alerting_integrations: optsContext[0].customIntegrations.filter(ai => ai.body2 && Object.keys(ai.body2).length ? Object.keys(ai.body2).length : ai.body3 && Object.keys(ai.body3).length ? Object.keys(ai.body3).length : ai.body4 && Object.keys(ai.body4).length ? Object.keys(ai.body4).length : false),
      zabbix_integrations: optsContext[0].zabbixIntegrations
    });
    return {
      form, userInfo,
      emailOpts: emailGroups.map(emailGroupToOption),
      intgOpts,
      groupOptions,
      isEdit, setIsEdit,
      editedValues, setEditedValues,
      isModalOpen, setIsModalOpen,
      dataDevices,
      setDataDevices,
      isLoadingData, setIsLoadingData,
      getDataDevice,
      modalTableOpen, setModalTableOpen,
      expressionData, setExpressionData,
    };
  },
    [optsContext, form, userInfo, emailGroups, isEdit, editedValues, isModalOpen, dataDevices, isLoadingData, getDataDevice, modalTableOpen, expressionData]);

  return (
    <AlertingHWContext.Provider value={valueContext}>
      <AlertingGlobalTable />
      <AlertingHWForm />
      <AlertingHWModalTable />
      <AlertingDscr />
    </AlertingHWContext.Provider>
  );
};

export default AlertingHW;
