import { MicroserviceVariableDTO } from "@dto/microserviceVariables.dto";
import { Form } from "antd";
import { TabsProps } from "antd";
import { useMemo, useRef, useState } from "react";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { XmWarningBadge } from "src/component/warningBadge/XmWarningBadge";
import { useHashTab } from "src/routing/tabHash";
import Grafana from "../dashboard/grafana/Grafana";
import "../device/HostCfg.less";
import { AIChatOptions } from "./AIChatOptions";
import Advanced from "./Advanced/Advanced";
import "./ApplicationCfg.less";
import { GlobalOptions } from "./GlobalOptions";
import HealthMonitor from "./HealthMonitor/HealthMonitor";
import { NetflowOptions } from "./NetflowOptions";
import { PasswordOptions } from "./PasswordOptions";
import SMTPoptions from "./SMTP/SMTP";
import Services from "./Services/Services";
import UploadCert from "./UploadCert/UploadCert";
import { ApplicationContext } from "./context/ApplicationContext";
import Jobs from "./jobs/Jobs";
export interface IFormService {
  items: MicroserviceVariableDTO[];
}

const items: TabsProps['items'] = [
  {
    key: "services",
    label: "Services",
    children: <Services />,
  },
  {
    key: "jobs",
    label: "Jobs",
    children: <Jobs />,
  },
  {
    key: "options",
    label: "Options",
    children: <GlobalOptions />,
  },
  {
    key: "password",
    label: "Password",
    children: <PasswordOptions />,
  },
  {
    key: "smtpOptions",
    label: "SMTP",
    children: <SMTPoptions />,
  },
  {
    key: "sslCert",
    label: <XmWarningBadge offset={[3, 0]} hostcfg={false} license={false} certificate={true}>SSL Cert</XmWarningBadge>,
    children: <UploadCert />,
  },
  {
    key: "advanced",
    label: "Advanced",
    children: <Advanced />,
  },
  {
    key: 'grafana',
    label: "Grafana",
    children: <Grafana />
  },
  {
    key: 'aiChat',
    label: "AI",
    children: <AIChatOptions />
  },
  {
    key: 'health',
    label: "Health Check",
    children: <HealthMonitor />
  },
  {
    key: 'netflow',
    label: "NetFlow",
    children: <NetflowOptions />
  },
];

export default function ApplicationCfg() {
  const [microservice, setMicroservice] = useState("");
  const [keysOfValues, setKeysOfValues] = useState<string[]>([]);
  const [openAdvancedModal, setOpenAdvancedModal] = useState(false);
  const [isLoadingVariables, setIsLoadingVariables] = useState(false);
  const [isBtnSave, setIsBtnSave] = useState(false);
  const [services, setServices] = useState([]);

  const { activeKey: tabValue, onChange: onChangeTab } = useHashTab(items.map(i => i.key), 'services');

  const [formAdvanced] = Form.useForm<IFormService>(null);
  const originalItemsRef = useRef<Map<string, { key: string; value: string; }>>(new Map());

  const valuesContext = useMemo(
    () => ({
      openAdvancedModal,
      setOpenAdvancedModal,
      tabValue,
      formAdvanced,
      isLoadingVariables,
      setIsLoadingVariables,
      isBtnSave,
      setIsBtnSave,
      microservice,
      setMicroservice,
      keysOfValues,
      setKeysOfValues,
      services,
      setServices,
      originalItemsRef
    }),
    [
      openAdvancedModal,
      setOpenAdvancedModal,
      tabValue,
      formAdvanced,
      isLoadingVariables,
      setIsLoadingVariables,
      isBtnSave,
      setIsBtnSave,
      microservice,
      setMicroservice,
      keysOfValues,
      setKeysOfValues,
      services,
      setServices
    ]
  );

  return (
    <ApplicationContext.Provider value={valuesContext}>
      <XmTabsSticky
        className='xm-app-cfg'
        activeKey={tabValue}
        onChange={onChangeTab}
        items={items}
      />
    </ApplicationContext.Provider>
  );
}
