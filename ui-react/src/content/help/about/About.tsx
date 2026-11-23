import { UpgradeHistoryItem, UpgradeHistoryResponseDTO } from '@dto/upgrade.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Button, Tooltip } from 'antd';
import { useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { showChangeLog } from 'src/content/releaseInfo/ChangeLog';
import { API_URL } from 'src/data/Api';
import useGetApiData from 'src/hook/useGetApiData';
import './About.less';

export default function About() {
  const info = useAppGlobStore(s => s.info);
  const { backend, database } = info;
  const [tscopeVersion] = useState(() => new XmTableScope<{ prop: string, value: string; }>());
  const [tscopeDb] = useState(() => new XmTableScope<{ prop: string, value: string; }>());
  const [upgradeHistory] = useGetApiData<UpgradeHistoryItem[], UpgradeHistoryResponseDTO>(
    API_URL.UPGRADE_HISTORY,
    'Failed to get upgrade history',
    [],
    [],
    true,
    false
  );
  const lastUpgrade = upgradeHistory.find(item => item.current);

  const dataVersions = [
    {
      prop: 'OpenStorMon',
      value: `${backend.docker ? 'docker/' : ''}${backend.version}`,
    },
    {
      prop: 'Node.js',
      value: backend.node_version,
    },
    {
      prop: 'Frontend',
      value: import.meta.env.VITE_VERSION,
    },
    {
      prop: 'Database',
      value: `${database.version}`
    },
  ];

  if (backend?.appliance)
    dataVersions.push({ prop: 'Appliance', value: backend.appliance });

  return (
    <div className='xm-backend'>
      <h2>OpenStorMon</h2>
      <tscopeVersion.XmTable
        key={'versions'}
        columns={columnsVersions}
        className="xm-info-table"
        renderProps={{ noTooltip: true }}
        rowKey={row => row.prop}
        dataSource={dataVersions}
      />
      <tscopeDb.XmTable
        key={'db'}
        columns={columnsDb}
        className="xm-info-table"
        renderProps={{ noTooltip: true }}
        rowKey={row => row.prop}
        dataSource={[
          {
            prop: 'Server',
            value: database.server,
          },
          {
            prop: 'Port',
            value: database.port.toString(),
          },
          {
            prop: 'Name',
            value: database.database,
          },
        ]}
      />
      {lastUpgrade?.installed && <p>Last upgrade: {DateUtil.getShortDateWithTime(lastUpgrade.installed)}</p>}
      <Button onClick={() => showChangeLog()}>Show release note</Button>
    </div>
  );
}

type ColPropsType = ColProps<{ prop: string, value: string; } & XmTableEntry>;
const makeColumnsDefinition = (title: string, children: ColPropsType[]): ColPropsType[] => {
  return [{
    title,
    children
  }];
};

const MAX_NUMBER_OF_SUBS = 3; // based of type Devices
const MIN_COL_WIDTH = 5; // no particular reason for this value
function calcColumnWidth(numOfSubs: number) {
  const width = MIN_COL_WIDTH * MAX_NUMBER_OF_SUBS / numOfSubs;
  return width || MIN_COL_WIDTH;
}

const columnsDb: ColPropsType[] = makeColumnsDefinition("Database", [
  {
    dataIndex: 'prop',
    minWidth: '13em',
  },
  {
    dataIndex: 'value',
    minWidth: `${calcColumnWidth(1)}em`,
  },
]);

const columnsVersions: ColPropsType[] = makeColumnsDefinition("Versions", [
  {
    dataIndex: 'prop',
    minWidth: '13em',
  },
  {
    dataIndex: 'value',
    minWidth: `${calcColumnWidth(1)}em`,
    render: (text, { prop }) => {
      return prop == 'Frontend' ? <Tooltip title={'Built on ' + import.meta.env.VITE_BUILD_DATE}>{text}</Tooltip> : text;
    },
  }
]);
