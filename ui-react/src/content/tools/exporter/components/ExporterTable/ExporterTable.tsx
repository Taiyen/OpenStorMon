import {
  ColumnWidthOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  InfoCircleOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
  RetweetOutlined,
} from "@ant-design/icons";
import { Export } from "@dto/exporter.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Popconfirm, Tooltip } from "antd";
import { FC, useState } from "react";
import { GridScope } from "src/component/grid/Grid";
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { GLOB } from "src/util/Glob";
import { InterfaceDataExport } from "../../interfaces/interfacesForm";
import "./ExporterTable.less";

interface Props {
  dataSourceHistory: InterfaceDataExport[];
  isLoading: boolean;
  handleRun: (record: InterfaceDataExport) => Promise<void>;
  showModalDuplicate: (record: InterfaceDataExport) => void;
  showModalEdit: (record: InterfaceDataExport) => void;
  // showModalCode: (record: InterfaceDataExport) => void
  deleteExport: (record: Export) => void;
}

const ExporterTable: FC<Props> = ({
  dataSourceHistory,
  isLoading,
  handleRun,
  showModalDuplicate,
  showModalEdit,
  deleteExport,
}) => {
  const [gs] = useState(() => new GridScope<InterfaceDataExport>());
  const { readonly } = GLOB.userInfo;
  const columns: ColProps<InterfaceDataExport & IGridEntry>[] = [
    {
      title: 'Export name',
      dataIndex: 'label',
      filter: { field: ['label'] },
      minWidth: 110,
      defaultSortOrder: 'ascend',
      render: (text) => <p className='xm-exporter-table-label'>{text}</p>,
      sorter: (a, b) => a.label.localeCompare(b.label),
    },
    {
      title: 'Export type',
      dataIndex: 'type',
      filter: { field: ["type"] },
      minWidth: 130,
      align: 'center',
      sorter: (a, b) => a.type.localeCompare(b.type),
    },
    {
      title: 'Format',
      dataIndex: 'format',
      filter: { field: ["type"] },
      minWidth: 100,
      align: 'center',
      sorter: (a, b) => a.format.localeCompare(b.format),
    },
    {
      title: 'Last run',
      dataIndex: 'last_run',
      filter: { field: ["last_run"] },
      minWidth: 160,
      sorter: (a, b) => a.last_run.localeCompare(b.last_run),
      render: (textDate: string) =>
        textDate === `hasn't run yet` ? `hasn't run yet` : DateUtil.getDateISO(textDate)
    },
    {
      title: 'Type',
      minWidth: 50,
      align: 'center',
      render: (_, record) => record?.recurrence === null ? (
        <Tooltip title='Time range'>
          <ColumnWidthOutlined className='xm-exporter-table-icon' />
        </Tooltip>
      ) : (
        <Tooltip title='Recurrent'>
          <RetweetOutlined className='xm-exporter-table-icon' />
        </Tooltip>
      )
    },
    {
      title: 'Run',
      dataIndex: 'run',
      minWidth: 50,
      align: 'center',
      render: (_, record) => (
        <a onClick={() => handleRun(record)}>
          <PlayCircleOutlined
            style={{ fontSize: "15px", color: record.spin ? "#848484" : "#3c6c84" }}
          />
        </a>
      )
    },
    {
      title: 'Copy',
      dataIndex: 'copy',
      minWidth: 50,
      align: 'center',
      render: (_, record) => readonly
        ? (<CopyOutlined className='xm-exporter-table-icon' disabled />)
        : (
          <a onClick={() => showModalDuplicate(record)}>
            <CopyOutlined className='xm-exporter-table-icon' />
          </a>
        )
    },
    {
      title: readonly ? 'View' : 'Edit',
      dataIndex: 'edit',
      minWidth: 50,
      align: 'center',
      render: (_, record) => (
        <a onClick={() => showModalEdit(record)}>
          {
            readonly
              ? (<InfoCircleOutlined style={{ fontSize: "15px" }} />)
              : (<EditOutlined style={{ fontSize: "15px" }} />)
          }
        </a>
      )
    },
    {
      title: 'Delete',
      dataIndex: 'delete',
      minWidth: 50,
      align: 'center',
      render: (_, record) =>
        readonly
          ? (<DeleteOutlined className='xm-exporter-table-icon' disabled />)
          : (dataSourceHistory.length >= 1 ? (
            <Popconfirm
              title={
                <>
                  Delete{' '}
                  <span style={{ fontWeight: "bold" }}>
                    {record.label.length > 10
                      ? `${record.label.slice(0, 3)}...${record.label.slice(
                        record.label.length - 6,
                        record.label.length
                      )}`
                      : record.label}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: "red" }} />}
              onConfirm={() => deleteExport(record)}
            >
              <a>
                <DeleteOutlined className='hover-danger xm-exporter-table-icon' />
              </a>
            </Popconfirm>
          ) : null)
    },
    // {
    //   title: 'Code',
    //   dataIndex: 'code',
    //   minWidth: 50,
    //   align: 'center',
    //   render: (_, record) => <a onClick={() => showModalCode(record)}>
    //   <CodeOutlined style={{ fontSize: '14px' }} />
    // </a>
    // },
  ];
  return (
    <gs.Grid
      dataSource={dataSourceHistory}
      columns={columns}
      rowKey={(record) => record.export_id}
      pagination={false}
      loading={isLoading}
      topOffset={181}
    />
  );
};

export default ExporterTable;
