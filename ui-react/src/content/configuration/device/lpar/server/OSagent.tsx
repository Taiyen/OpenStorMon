import { DeleteOutlined } from '@ant-design/icons';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { AgentStatus, AgentStatusDTO } from '@dto/osAgent.dto';
import { Export, Page, PageResponseDTO, TableBase, TableCell } from '@dto/pageResponse.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { baseTable, redirectGroup } from '@parts/table/Table';
import "@parts/table/table.less";
import { KTC } from '@parts/table/utils';
import { Tab } from '@rc-component/tabs/es/interface';
import { Button, Popconfirm } from 'antd';
import axios, { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { XmBreadcrumb } from 'src/component/breadcrumb/XmBreadcrumb';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, GridProps, IGridEntry } from "src/component/grid/gridTypes";
import { XmHelp } from 'src/component/help/XmHelp';
import { XmSpinner } from 'src/component/spinner/XmSpinner';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import XmTableUtil from 'src/component/tableUtil/XmTableUtil';
import { API_URL } from 'src/data/Api';
import { Const } from 'src/data/Const';
import { RoutePath } from 'src/data/Routes';
import useGetApiData from 'src/hook/useGetApiData';
import { Log } from 'src/service/log.service';
import { deleteApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';


interface OSagentProps {
  name: string;
  url: string;
}

type OSagentType = 'all' | 'ibmi' | 'linux-gpu';
interface OSstatusProps extends OSagentProps {
  os_type: OSagentType;
}

const OsAgentDevice: FC<OSagentProps> = props => {
  return <div style={{ margin: '0 1em' }}>
    <h3>{props.name} configuration <XmHelp href={props.url} /></h3>
    <p>This is an OS agent-based solution; no configuration is required in OpenStorMon.</p>
    <p>Make sure the "os_agent" service is running (Settings -&gt; Application -&gt;
      <Link to={RoutePath.SETTINGS + RoutePath.CONFIGURATION + RoutePath.SET_BACKEND}> Services</Link>).</p>
  </div>;
};

const mapExportValues = (data: KTC[], columns: ColProps<KTC & IGridEntry>[]) => {
  return data.map((item: KTC) => {
    if (item.data && item.data.length > 0) {
      return item.data.map((data: TableCell, i) => {
        const joined = data.value.join(", ");
        if (columns[i].unit === "timestamp" && joined) {
          return DateUtil.getDateISO(parseInt(joined) * 1000);
        }
        return joined;
      });
    }
    return [];
  });
};

function getRowId(row: KTC) {
  return getTcId(row.data);
}

function getTcId(data: TableCell[]) {
  return data[0].url[0];
}

const DELETE_ALL_IDX = -1;

const OsAgentTabIndexes: Record<OSagentType, number> = {
  all: 0,
  ibmi: 1,
  'linux-gpu': 2
};

const OSStatus: FC<OSstatusProps> = props => {

  const [gs] = useState(() => new GridScope<KTC>());
  const [data, setData, isLoading] = useGetApiData<Page, PageResponseDTO>(
    API_URL.OS_AGENT,
    `Failed to get OS Status data!`,
    [],
  );
  const [deletesInProgress, setDeletesInProgress] = useState<number[]>([]);
  const [divNode, setDivNode] = useState<HTMLDivElement>();

  const tabIndex = OsAgentTabIndexes[props.os_type]; //I know, not a great way of doing it, it will do for now

  const [filteredDS, setFilteredDS] = useState<KTC[]>(null);

  const { readonly } = GLOB.userInfo;

  const [dataOs, , isLoadingOs] = useGetApiData<AgentStatus[], AgentStatusDTO>(
    `/api/configuration/v1/os_agent`,
    `Failed to get OS Agents data!`,
    [],
  );

  const [useReset, setUseReset] = useState(false);
  const [key, setKey] = useState<string>(Math.random().toString());

  const [exportData, setExportData] = useState<Export>({
    ...Const.DEFAULT_EXPORT,
    body: {
      headers: [],
      values: []
    }
  });

  const resetFilters = (key: string) => {
    setKey(key);
    setFilteredDS(dataSource);
    setUseReset(false);
  };

  useEffect(() => {
    if (filteredDS) {
      const values = mapExportValues(filteredDS, columnsGrid);
      const headers = columns.map(c => c.items[0].label);
      setExportData({
        ...Const.DEFAULT_EXPORT,
        body: {
          headers,
          values
        }
      });
    }
  }, [filteredDS]);

  if (isLoading || isLoadingOs)
    return <XmSpinner />;

  const box = data?.tabs[tabIndex]?.content[0] as TableBoxOsAgent;
  const [columns, dataSource] = baseTable(box);
  if (filteredDS === null) setFilteredDS(dataSource);
  const columnsGrid = columns.map(redirectGroup({ pivot: false, ref: undefined, fixedCols: 0 }, [], box.orientation));

  const handleDelete = (url: string, indx: number) => () => {
    const { uuid, server } = dataOs.find(item => item.url === url);
    setDeletesInProgress(prev => [indx, ...prev]);
    axios.delete(`/api/configuration/v1/object_item/${uuid}`).then(() => {
      setData(prev => {
        const rows = (prev.tabs[0].content[0] as TableBoxOsAgent).rows.filter(row => row.every((remove) => remove.url && !remove.url.includes(url)));
        return {
          ...prev, tabs: [{
            ...prev.tabs[0],
            content: [{
              ...prev.tabs[0].content[0],
              rows
            }]
          }]
        };
      });
      setFilteredDS(prev => prev.filter(k => getRowId(k) !== url));
    },
      (reason: AxiosError) => Log.error(`Failed to remove OS Agent '${server}'`, reason)
    ).finally(() => setDeletesInProgress(prev => prev.filter(i => i !== indx)));
  };

  const deleteFiltered = () => {
    setDeletesInProgress(prev => [...prev, DELETE_ALL_IDX]);
    const uuids = filteredDS.map(k => {
      const url = getRowId(k);
      return dataOs.find(as => as.url === url)?.uuid;
    });
    deleteApi<BasicResponseDTO, string[]>(API_URL.CONFIGURATION + '/object_items', { data: uuids }).then(() => {
      setData(prev => {
        const rows = (prev.tabs[0].content[0] as TableBoxOsAgent).rows.filter(row => {
          const rowId = getTcId(row);
          return !filteredDS?.some(k => getRowId(k) === rowId);
        });
        return {
          ...prev, tabs: [{
            ...prev.tabs[0],
            content: [{
              ...prev.tabs[0].content[0],
              rows
            }]
          }]
        };
      });
      setFilteredDS([]);
    }, reason => Log.error(`Failed to remove ${filteredDS?.length} OS Agents`, reason))
      .finally(() => setDeletesInProgress(prev => prev.filter(i => i !== DELETE_ALL_IDX)));
  };

  columnsGrid.push({
    key: 'actions',
    minWidth: '3em',
    align: 'center',
    plainRender: true,
    title: <Popconfirm disabled={readonly || !!deletesInProgress.length} onConfirm={deleteFiltered}
      title={<span>Delete <strong>all</strong> {filteredDS?.length} currently filtered agents?</span>}>
      {deletesInProgress.includes(DELETE_ALL_IDX) ?
        <XmSpinner className='xm-delete-loading' style={{ top: '0%', left: '0%' }} size='small'>
          <Button size='small' type='text' className='text-warning hover-danger' disabled={true} title='Delete currently displayed agent configurations'>
            <DeleteOutlined />
          </Button>
        </XmSpinner>
        : <Button size='small' type='text' className='text-warning hover-danger' title='Delete currently displayed agent configurations'
          disabled={readonly || !!deletesInProgress.length}>
          <DeleteOutlined />
        </Button>
      }
    </Popconfirm>,
    render: (_, row, indx) => (
      <Popconfirm disabled={readonly || deletesInProgress.includes(DELETE_ALL_IDX)} title={<span>Delete <b>{`${row.data[0].value?.join()}`}</b>?</span>}
        onConfirm={handleDelete(getRowId(row), indx)}>
        {deletesInProgress.includes(indx) ?
          <XmSpinner className='xm-delete-loading' style={{ top: '0%', left: '0%' }} size='small' >
            <Button size='small' type='text' className='hover-danger' disabled={true} title='Delete agent configuration'>
              <DeleteOutlined />
            </Button>
          </XmSpinner>
          : <Button size='small' type='text' className='hover-danger' title='Delete agent configuration'
            disabled={readonly || deletesInProgress.includes(DELETE_ALL_IDX)}>
            <DeleteOutlined />
          </Button>
        }
      </Popconfirm>
    )
  });

  const onChange: GridProps<KTC>['onChange'] = (pagination, filters, sorter, extra) => {
    if (filters) {
      for (const key in filters) {
        if (filters[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }
    setFilteredDS(extra.currentDataSource);
  };

  return (
    <div ref={r => setDivNode(r)}>
      <XmBreadcrumb key='xmBC' />
      <div className='text-center'>
        {divNode &&
          <div className='xm-table-flex-col'>
            <XmTableUtil
              useReset={true}
              useExport={true}
              exportableTypes={{ PDF: false }}
              export={exportData}
              setTableKey={resetFilters}
              size={"medium"}
              activeReset={useReset}
            />
            <gs.Grid
              key={key}
              dataSource={dataSource}
              //rowKey='os-status'
              pagination={false}
              columns={columnsGrid}
              //TODO: x scroll with table fit styles
              // scroll={{ x: true, y: DomUtil.closestScrollable(divNode).clientHeight - 75 }}
              topOffset={180}
              onChange={onChange}
            />
          </div>
        }
        <br />
        {props.os_type === 'ibmi' && <OsAgentDevice name={props.name} url={props.url} />}
        {props.os_type === 'linux-gpu' && <OsAgentDevice name={props.name} url={props.url} />}
      </div>
    </div>
  );
};

const tabs: Tab[] = [
  {
    key: 'osAgent',
    label: 'Status',
    className: 'xm-base-tab',
    children: <OSStatus os_type='all' name='' url='' />
  },
  {
    key: 'linux',
    label: 'Linux',
    className: 'xm-base-tab',
    children: <OsAgentDevice name='Linux' url='https://xormon.com/install-agent.php' />
  },
  {
    key: 'linux-gpu',
    label: 'Linux GPU',
    className: 'xm-base-tab',
    children: <OSStatus os_type='linux-gpu' name='Linux GPU OS agent' url='https://xormon.com/install-agent.php#AIX-Linux-XorMon-NVIDIA' />
  },
  // {
  //   key: 'aix',
  //   label: 'AIX',
  //   className: 'xm-base-tab',
  //   children: <OsAgentDevice name='AIX' url='https://xormon.com/install-agent.php' />
  // },
  {
    key: 'windows',
    label: 'Windows / Hyper-V',
    className: 'xm-base-tab',
    children: <OsAgentDevice name='Windows / Hyper-V' url='https://xormon.com/Microsoft-Windows-Hyper-V-monitoring.php' />
  },
  {
    key: 'solaris',
    label: 'Solaris',
    className: 'xm-base-tab',
    children: <OsAgentDevice name='Solaris CDOM/LDOM/zone' url='https://xormon.com/install-agent.php#Solaris' />
  },
  {
    key: 'ibmi',
    label: 'IBM i',
    className: 'xm-base-tab',
    children: <OSStatus os_type='ibmi' name='IBM i OS agent' url='https://xormon.com/IBM-i-monitoring-installation.php' />
  },
];

const OSagent: FC = () => {
  return <div className='xm-base-page'>
    <XmTabsSticky
      className="xm-base-tabs" items={tabs} />
  </div>;
};

type TableBoxOsAgent = TableBase & { type: typeof BOX_TYPE.TableBox; };

export default OSagent;
