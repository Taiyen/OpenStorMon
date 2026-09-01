import { MicroserviceVariableDTO } from "@dto/microserviceVariables.dto";
import { Form } from "antd";
import { useMemo, useRef, useState } from "react";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { XmWarningBadge } from "src/component/warningBadge/XmWarningBadge";
import Grafana from "../dashboard/grafana/Grafana";
import "../device/HostCfg.less";
import { AIChatOptions } from "./AIChatOptions";
import Advanced from "./Advanced/Advanced";
import "./ApplicationCfg.less";
import { GlobalOptions } from "./GlobalOptions";
import HealthMonitor from "./HealthMonitor/HealthMonitor";
import { PasswordOptions } from "./PasswordOptions";
import SMTPoptions from "./SMTP/SMTP";
import Services from "./Services/Services";
import UploadCert from "./UploadCert/UploadCert";
import { ApplicationContext } from "./context/ApplicationContext";
import Jobs from "./jobs/Jobs";
export interface IFormService {
  items: MicroserviceVariableDTO[];
}

export default function ApplicationCfg() {
  const [tabValue, setTabValue] = useState("services");
  const [microservice, setMicroservice] = useState("");
  const [keysOfValues, setKeysOfValues] = useState<string[]>([]);
  const [openAdvancedModal, setOpenAdvancedModal] = useState(false);
  const [isLoadingVariables, setIsLoadingVariables] = useState(false);
  const [isBtnSave, setIsBtnSave] = useState(false);
  const [services, setServices] = useState([]);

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

  const onChangeTab = (key: string) => {
    setTabValue(key);
  };

  return (
    <ApplicationContext.Provider value={valuesContext}>
      <XmTabsSticky
        className='xm-app-cfg'
        onChange={onChangeTab}
        items={[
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
        ]}
      />
    </ApplicationContext.Provider>
  );
}
