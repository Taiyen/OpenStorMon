import { BackendService } from '@dto/backendResponse.dto';
import { MicroservicesChangeStateResponseDTO } from "@dto/microserviceResponse.dto";
import { Empty, Tabs } from 'antd';
import { useEffect, useState } from 'react';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';
import JobsTable from './JobsTable';

const Jobs = () => {
  const [refresh, setRefresh] = useState<Record<string, boolean>>({});
  const [tabs, , loading] = useGetApiData<BackendService[], MicroservicesChangeStateResponseDTO>(API_URL.MICROSERVICES, "Get microservice list failed", [], []);
  const [tabsPrev, setTabsPrev] = useState<BackendService[]>();
  const [active, setActive] = useState('');

  if (tabs.length && tabs !== tabsPrev) {
    setTabsPrev(tabs);
    setActive(tabs.find(t => !(NO_TAB_MICROSERVICES as readonly string[]).includes(t?.microservice))?.microservice);
  }

  useEffect(() => {
    const timer: number = window.setTimeout(() => {
      setRefresh(prev => {
        if (Object.hasOwn(refresh, active))
          return { ...prev, [active]: !prev[active] };

        return { ...prev, [active]: true };
      });
    }, 300000); //refresh after 5min

    return () => clearTimeout(timer);
  }, [refresh]);

  const handleChange = (microservice: string) => {
    setActive(microservice);
    setRefresh(prev => ({ ...prev, [microservice]: !prev[microservice] }));
  };

  if (loading)
    return <XmSpinner />;

  const filterTabs = tabs.filter(tab => !(NO_TAB_MICROSERVICES as readonly string[]).includes(tab.microservice));
  if (!filterTabs.length)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />;

  return (
    <Tabs onChange={handleChange}
      items={filterTabs.map((tab) => {
        return {
          key: tab.microservice,
          label: tab.label ? tab.label : tab.microservice,
          className: 'job-tab',
          children:
            <JobsTable
              active={tab.microservice === active ? true : false}
              microservice={tab.microservice}
              refresh={Object.hasOwn(refresh, active) ? refresh[tab.microservice] : false}
            />
        };
      })}
    />
  );
};

const NO_TAB_MICROSERVICES = ['linux'] as const;
export default Jobs;
