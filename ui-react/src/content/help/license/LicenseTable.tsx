import { Limit } from "@dto/backendResponse.dto";
import { useState } from "react";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { GLOB } from "src/util/Glob";

interface Props {
  data: Limit[];
}

type Row = Limit & { timeStamp: number; };
const Table = ({ data }: Props) => {
  const [tscope] = useState(() => new XmTableScope<Row>());

  return <tscope.XmTable
    className='xm-class-table xm-table-limits'
    dataSource={data.map(r => ({ ...r, timeStamp: new Date(r.expiration).getTime() }))}
    columns={columns}
    pagination={false}
    rowClassName={({ limit, actual, expired }) => limit > -1 && actual > limit || expired ? 'xm-limit-exceeded' : 'xm-limit-ok'}
    rowKey={el => el.technology}
  />;
};

const columns: ColProps<Row & XmTableEntry>[] = [
  {
    key: "technology",
    title: "Technology",
    dataIndex: "label",
    minWidth: "10em",
    filter: { field: ["label"] },
    sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
    render: (value: string) => (value === "*" ? "Unlimited" : value)
  },
  {
    key: "expiration",
    title: "Expiration date",
    minWidth: "10em",
    dataIndex: "expiration",
    sorter: (a, b) => a.timeStamp - b.timeStamp
  },
  {
    key: "limit",
    title: "Limit",
    dataIndex: "limit",
    minWidth: "6em",
    render: (_, { limit, subsystem }) => limit < 0 ? 'Unlimited' : `${limit} ${subsystem}`,
    sorter: a => a.actual > a.limit ? -1 : 1
  },
  {
    key: "used",
    title: "Used",
    dataIndex: "actual",
    minWidth: "4em",
    sorter: (a, b) => a.actual - b.actual
  },
  {
    key: "api",
    title: "Public API",
    dataIndex: "publicAPI",
    minWidth: "7em",
    sorter: value => value ? -1 : 1,
    render: value => value ? 'Yes' : 'No'
  },
  {
    key: "type",
    title: "Type",
    dataIndex: "type",
    minWidth: "4em",
    sorter: licensed => licensed ? -1 : 1,
    render: (_, { licensed }) => licensed ? 'Licensed' : 'Free'
  },
];

export default Table;