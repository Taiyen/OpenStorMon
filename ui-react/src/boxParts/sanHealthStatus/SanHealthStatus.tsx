import { STATUS } from '@const/healthStatus.constants';
import { PortHealthStatusBox } from '@dto/pageResponse.dto';
import { createContext, type JSX, useLayoutEffect, useState } from 'react';
import { XmBreadcrumb } from 'src/component/breadcrumb/XmBreadcrumb';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { resolveBoxComponents } from 'src/content/basePage/BoxPage';
import { ThemeUtil } from 'src/util/ThemeUtil';
import './SanHealthStatus.less';
import TypeStatus from './horizontal/TypeStatus';
import HealthStatusTable from './vertical/HealthStatusTable';

export interface Prop {
  device: string;
  key: string;
  val: string[];
}

export interface Filters {
  type: string;
  filter: Prop[];
}

interface ContextSanHS {
  tabActivSet: React.Dispatch<React.SetStateAction<string>>;
  filterSet: React.Dispatch<React.SetStateAction<Filters>>;
}

export const ContextSanHS = createContext<ContextSanHS>(undefined);

interface Props {
  box: PortHealthStatusBox;
  tabName: string;
  url: string;
}

const SanHealthStatus = ({ box, tabName, url }: Props) => {
  const [activTab, setActivTab] = useState("all");
  const [filters, setFilters] = useState<Filters>({ type: '', filter: [] });
  const [tabs, setTabs] = useState<Tab[]>([]);

  useLayoutEffect(() => {
    if (box.tabs) {
      setTabs([
        {
          label: "Status",
          key: "all",
          children: <>
            <XmBreadcrumb key='xmBC' />
            {box.hwTypes.map(type => <TypeStatus key={type.label} data={type} changeTab={() => setActivTab(type.label)} />)}
          </>
        },
        ...box.hwTypes.map(type => ({ label: type.label, key: type.label, children: <HealthStatusTable key={type.label} data={type} filters={filters.type === type.label ? filters.filter : []} /> })),
        ...box.tabs.map(tab => { return { label: tab.title, key: tab.title, children: resolveBoxComponents(tab.content, tab.title, url) }; })
      ]);
    } else {
      setTabs([
        {
          label: "Status",
          key: "all",
          children: <>
            <XmBreadcrumb key='xmBC' />
            {box.hwTypes.map(type => <TypeStatus key={type.label} data={type} changeTab={() => setActivTab(type.label)} />)}
          </>
        },
        ...box.hwTypes.map(type => ({ label: type.label, key: type.label, children: <HealthStatusTable key={type.label} data={type} filters={filters.type === type.label ? filters.filter : []} /> }))
      ]);
    }
  }, [filters]);

  interface Tab {
    label: string;
    key: string;
    children: JSX.Element | JSX.Element[];
  }

  const handleOnTab = (key: string) => {
    setFilters({ type: '', filter: [] });
    setActivTab(key);
  };

  return (
    <ContextSanHS.Provider value={{ tabActivSet: setActivTab, filterSet: setFilters }}>
      <XmTabsSticky
        activeKey={activTab}
        onTabClick={handleOnTab}
        items={tabs}
      />
    </ContextSanHS.Provider>
  );
};

export function getColor(color: string) {
  const COLOR_MAP = {
    'green': ThemeUtil.getHsColors()[STATUS.OK],
    'yellow': ThemeUtil.getHsColors()[STATUS.WARNING],
    'gray': ThemeUtil.getHsColors()[STATUS.UNDEFINED],
    'red': ThemeUtil.getHsColors()[STATUS.CRITICAL],
  } as const;

  if (!(color in COLOR_MAP))
    return color;

  return COLOR_MAP[color];
}

export default SanHealthStatus;