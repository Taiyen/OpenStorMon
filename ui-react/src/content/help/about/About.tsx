import { Button, Tooltip } from 'antd';
import { useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { showChangeLog } from 'src/content/releaseInfo/ChangeLog';
import './About.less';

export default function About() {
  const info = useAppGlobStore(s => s.info);
  const { backend, database } = info;
  const [gsVersion] = useState(() => new GridScope<{ prop: string, value: string; }>());
  const [gsDb] = useState(() => new GridScope<{ prop: string, value: string; }>());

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
      value: `${database.edition}/${database.version}`
    },
  ];

  if (backend?.appliance)
    dataVersions.push({ prop: 'Appliance', value: backend.appliance });

  return (
    <div className='xm-backend'>
      <h2>OpenStorMon</h2>
      <gsVersion.Grid
        key={'versions'}
        columns={columnsVersions}
        size="small"
        className="xm-info-table"
        renderProps={{ noTooltip: true }}
        rowKey={row => row.prop}
        dataSource={dataVersions}
      />
      <gsDb.Grid
        key={'db'}
        columns={columnsDb}
        size="small"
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
      <Button onClick={() => showChangeLog()}>Show release note</Button>
    </div>
  );
}

type ColPropsType = ColProps<{ prop: string, value: string; } & IGridEntry>;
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
