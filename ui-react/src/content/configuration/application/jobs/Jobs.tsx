import { BackendService } from '@dto/backendResponse.dto';
import { MicroservicesChangeStateResponseDTO } from "@dto/microserviceResponse.dto";
import { Empty } from 'antd';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';
import JobsTable from './JobsTable';

const Jobs = () => {
  const [tabs, , loading] = useGetApiData<BackendService[], MicroservicesChangeStateResponseDTO>(API_URL.MICROSERVICES, "Get microservice list failed", [], []);

  if (loading)
    return <XmSpinner />;

  const filterTabs = tabs.filter(tab => !(NO_TAB_MICROSERVICES as readonly string[]).includes(tab.microservice));
  if (!filterTabs.length)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />;

  return (
    <XmTabsSticky destroyOnHidden
      items={filterTabs.map((tab) => ({
        key: tab.microservice,
        label: tab.label ? tab.label : tab.microservice,
        className: 'job-tab',
        children: <JobsTable microservice={tab.microservice} />
      }))}
    />
  );
};

const NO_TAB_MICROSERVICES = ['linux'] as const;

export default Jobs;
