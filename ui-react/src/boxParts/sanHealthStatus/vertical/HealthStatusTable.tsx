import { PORT_STATUS_TYPE, PortHealthStatusHwType, PortHealthStatusPort, PortStatusType } from '@dto/pageResponse.dto';
import { Button } from 'antd';
import { useState } from 'react';
import { Link } from "react-router-dom";
import { XmBreadcrumb } from 'src/component/breadcrumb/XmBreadcrumb';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { GLOB } from 'src/util/Glob';
import { GridScope } from '../../../component/grid/Grid';
import { getColor, Prop } from '../SanHealthStatus';
import DrawerLegend from '../drawer/DrawerLegend';
import './HealthStatusTable.less';

interface Props {
  data: PortHealthStatusHwType;
  filters: Prop[];
}

interface Port extends PortHealthStatusPort {
  hwType: string;
}

const HealthStatusTable = ({ data, filters }: Props) => {
  const [gs] = useState(() => new GridScope<Port>());
  const [open, setOpen] = useState(false);
  const showDrawer = () => setOpen(true);
  const [ports] = useState<Port[]>(() => {
    const ports: Port[] = [];
    data.devices.forEach(device => {
      device.ports.forEach((port, i) => {
        ports.push({ hwType: device.label, ...port });
      });
    });

    return ports.sort((a, b) => GLOB.naturalSort(a.label, b.label));
  });

  const allowedTypes: Partial<Record<PortStatusType, string[]>> = {};
  data.devices.forEach(device => {
    device.ports.forEach(port => {
      PORT_STATUS_TYPE.forEach(type => {
        if (port[type] && !allowedTypes[type]?.includes(port[type]))
          allowedTypes[type] ? allowedTypes[type].push(port[type]) : allowedTypes[type] = [port[type]];
      });
    });
  });

  const portState = (text: string, color: string) =>
    <div className='port-hs-state' style={{ backgroundColor: getColor(color) }} key={color + '-' + text.length}>{text}</div>;

  const defFilterValues = (key: string): string[] => {
    for (const type of filters) {
      if (key === type.key)
        return type.val;
    }

    return [];
  };

  const columns: ColProps<Port & IGridEntry>[] = [
    {
      key: "hwType",
      title: "HW Type",
      dataIndex: "hwType",
      minWidth: "8em",
      sorter: (a, b) => GLOB.naturalSort(a.hwType, b.hwType),
      // filter: { field: ['hwType'] },
      filters: ports.map(port => port.hwType).filter((element, index) => (ports.map(port => port.hwType).indexOf(element) === index)).map(hwType => ({ text: hwType, value: hwType })),
      onFilter: (value: string, record) => record.hwType === value,
      defaultFilteredValue: filters.length ? [filters[0].hwType] : []
    },
    {
      key: "port",
      title: "Port",
      minWidth: "5em",
      dataIndex: "label",
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      filter: { field: ['label'] },
      render: (val, record) => <Link to={GLOB.menuService.getRouteLink(record.url)}>{record.label}</Link>
    }
  ];

  if (ports.length && ports[0].adminStatus)
    columns.push({
      key: "adminStatus",
      title: "Admin Status",
      dataIndex: "adminStatus",
      minWidth: "9em",
      render: (val, record) => portState(record.adminStatus, record.adminStatusColor),
      filters: ports.map(port => port.adminStatus).filter((element, index) => (ports.map(port => port.adminStatus).indexOf(element) === index)).map(adminStatus => ({ text: adminStatus, value: adminStatus })),
      onFilter: (value: string, record) => record.adminStatus === value,
      defaultFilteredValue: defFilterValues("adminStatus")
    });
  else
    columns.push({
      key: "physicalStatus",
      title: "Physical Status",
      dataIndex: "physicalStatus",
      minWidth: "10em",
      render: (val, record) => portState(record.physicalStatus, record.physicalStatusColor),
      filters: ports.map(port => port.physicalStatus).filter((element, index) => (ports.map(port => port.physicalStatus).indexOf(element) === index)).map(physicalStatus => ({ text: physicalStatus, value: physicalStatus })),
      onFilter: (value: string, record) => record.physicalStatus === value,
      defaultFilteredValue: defFilterValues("physicalStatus")
    });

  columns.push({
    key: "operationalStatus",
    className: "midle-cell-state",
    title: "Operational Status",
    dataIndex: "operationalStatus",
    minWidth: "12em",
    render: (val, record) => portState(record.operationalStatus, record.operationalStatusColor),
    filters: ports.map(port => port.operationalStatus).filter((element, index) => (ports.map(port => port.operationalStatus).indexOf(element) === index)).map(operationalStatus => ({ text: operationalStatus, value: operationalStatus })),
    onFilter: (value: string, record) => record.operationalStatus === value,
    defaultFilteredValue: defFilterValues("operationalStatus")
  });

  if (ports.length && ports[0].operationalStatusReason)
    columns.push({
      key: "operationalStatusReason",
      title: "Operational Status Reason",
      dataIndex: "operationalStatusReason",
      minWidth: "15em",
      render: (val, record) => portState(record.operationalStatusReason, record.operationalStatusReasonColor),
      filters: ports.map(port => port.operationalStatusReason).filter((element, index) => (ports.map(port => port.operationalStatusReason).indexOf(element) === index)).map(operationalStatusReason => ({ text: operationalStatusReason, value: operationalStatusReason, className: "testik" })),
      onFilter: (value: string, record) => record.operationalStatusReason === value,
      defaultFilteredValue: defFilterValues("operationalStatusReason")
    });

  const uniqueKey = (rec: Port) => (rec.hwType + "-" + rec.label);

  return <>
    <XmBreadcrumb key='xmBC' />
    <div className='san-hs-type-container' key='san-hs-table'>
      <Button onClick={showDrawer} key='san-hs-legend-btn'>status legend</Button>
      <gs.Grid
        className='xm-table-part'
        columns={columns}
        dataSource={ports}
        showSorterTooltip={false}
        rowKey={uniqueKey}
        topOffset={190}
      />
      <DrawerLegend data={data.legends} open={open} setOpen={setOpen} title={data.label} allowedTypes={allowedTypes} />
    </div>
  </>;
};

export default HealthStatusTable;
