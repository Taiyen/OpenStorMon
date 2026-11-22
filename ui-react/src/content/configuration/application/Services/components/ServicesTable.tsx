import { SettingOutlined } from "@ant-design/icons";
import { BackendService, ServicesResponseDTO } from "@dto/backendResponse.dto";
import { MicroserviceChangeStateResponseDTO } from "@dto/microserviceResponse.dto";
import { MicroserviceVariablesResponse } from "@dto/microserviceVariables.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { Switch, Tooltip } from "antd";
import { SwitchChangeEventHandler } from "antd/es/switch";
import axios, { AxiosError } from "axios";
import { FC, useContext, useEffect, useState } from "react";
import { FaCircle } from "react-icons/fa";
import { XmTableScope } from "src/component/table/XmTable";
import { XmTableEntry } from "src/component/table/tableTypes";
import { API_URL } from "src/data/Api";
import { useAbortController } from "src/hook/useAbortController";
import { useLatestGet } from "src/hook/useLatestRequest";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { ThemeUtil } from "src/util/ThemeUtil";
import { getApi } from "src/util/apiCalls";
import { ApplicationContext } from "../../context/ApplicationContext";

export const API_URL_MICROS = {
  VARIABLES: "/api/configuration/v1/microservices/variables",
} as const;

/** Formats a duration in seconds as a compact "Xd Yh" / "Xh Ym" / "Xm Ys" / "Xs" string. */
function formatDuration(totalSeconds: number, secondsDecimals = 0): string {
  const roundedSeconds = Math.round(totalSeconds);
  const days = Math.floor(roundedSeconds / 86400);
  const hours = Math.floor((roundedSeconds % 86400) / 3600);
  const minutes = Math.floor((roundedSeconds % 3600) / 60);
  const seconds = roundedSeconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${totalSeconds.toFixed(secondsDecimals)}s`;
}

export const ServicesTable: FC = () => {
  const {
    setOpenAdvancedModal,
    formAdvanced,
    setIsLoadingVariables,
    setMicroservice,
    setKeysOfValues,
    services,
    setServices,
    originalItemsRef
  } = useContext(ApplicationContext);

  const [tscope] = useState(() => new XmTableScope<BackendService>());
  const [loading, setLoading] = useState(true);
  const { signal } = useAbortController();
  const [requestVariables] = useLatestGet<MicroserviceVariablesResponse>();

  useEffect(() => {
    getApi<ServicesResponseDTO>("/api/info/services", signal)
      .then(
        (response) => {
          setServices(response.data.data.map((bs) => ({ ...bs, key: bs.microservice })));
        },
        (reason: AxiosError) => {
          if (axios.isCancel(reason)) return;
          Log.error("Failed to get services!", reason);
        }
      )
      .finally(() => setLoading(false));
  }, []);

  function switchState(record: BackendService & XmTableEntry): SwitchChangeEventHandler {
    return (checked, event) => {
      const service = record.microservice;
      if (checked) {
        axios
          .patch<MicroserviceChangeStateResponseDTO>(`${API_URL.MICROSERVICES}/${service}/start`)
          .then(
            (response) => {
              setServices(prev => tscope.updateRow({ ...response.data.data, key: record.key }, prev));
              Log.info(`Microservice ${service} started.`);
            },
            (error: AxiosError) => Log.error("Failed to start service: " + service, error)
          );
      } else {
        axios
          .patch<MicroserviceChangeStateResponseDTO>(`${API_URL.MICROSERVICES}/${service}/stop`)
          .then(
            (response) => {
              setServices(prev => tscope.updateRow({ ...response.data.data, key: record.key }, prev));
              Log.info(`Microservice ${service} stopped.`);
            },
            (error: AxiosError) => Log.error("Failed to stop service: " + service, error)
          );
      }
    };
  }

  const openModal = async (record: BackendService) => {
    const { microservice } = record;
    setMicroservice(microservice);
    setKeysOfValues([]);
    setOpenAdvancedModal(true);
    const variables = await requestVariables(API_URL_MICROS.VARIABLES + `?hw_type=${microservice}`, { setLoading: setIsLoadingVariables });
    if (!variables) return;
    const { microserviceVariables } = variables;
    const filtered = microserviceVariables.filter((v) => v.microservice_variables_id != null);
    originalItemsRef.current = new Map(filtered.map((v) => [v.microservice_variables_id, { key: v.key, value: v.value }]));
    formAdvanced.setFieldsValue({
      items: filtered,
    });
  };

  return (
    <tscope.XmTable
      dataSource={services}
      loading={loading}
      rowKey='microservice'
      pagination={false}
      fillHeight
    >
      <tscope.Col
        key='microservice'
        title='Name'
        dataIndex='label'
        minWidth='10em'
        noTooltip
        filter={{ field: ['label'] }}
        sorter={(a, b) => GLOB.naturalSort(a.label, b.label)}
        render={(label, record) => !record.debug ? <Tooltip title={label}>{label}</Tooltip> : <span>{label} <Tooltip title="Service is running in debug mode."><FaCircle size={"8"} className={`xm-hs`} style={{ color: `${ThemeUtil.getHsColors()["warning"]}`, marginLeft: "0.5em" }} /></Tooltip></span>}
      />
      <tscope.Col
        key='active'
        title='Active'
        dataIndex='active'
        width={50}
        filters={[
          { text: 'Active', value: true },
          { text: 'Inactive', value: false },
        ]}
        onFilter={(value, record) => record.active === value}
        render={(active, record) => (
          <div style={{ textAlign: "center" }}>
            <Switch size='small' checked={record.active} onChange={switchState(record)} />
          </div>
        )}
      ></tscope.Col>
      <tscope.Col
        key='cpuSeconds'
        title='CPU time'
        dataIndex='cpuSeconds'
        minWidth='6em'
        sorter={(a, b) => a.cpuSeconds - b.cpuSeconds}
        render={(value: number | null) => value == null ? "-" : formatDuration(value, 2)}
      />
      <tscope.Col
        key='memory'
        title='Memory'
        dataIndex='memory'
        minWidth='6em'
        sorter={(l, r) => l.memory - r.memory}
        render={(value: number | null) => value == null ? "-" : UnitUtil.formatSI(value, 2, true)}
      />
      <tscope.Col
        key='uptime'
        title='Uptime'
        dataIndex='uptime'
        minWidth='6em'
        sorter={(a, b) => a.uptime - b.uptime}
        render={(value: number | null) => value == null ? "-" : formatDuration(value)}
      />
      <tscope.Col
        title='Advanced'
        minWidth='6em'
        align='center'
        render={(_, record) => (
          <a onClick={() => openModal(record)}>
            <SettingOutlined style={{ fontSize: "14px" }} />
          </a>
        )}
      />
    </tscope.XmTable>
  );
};
