import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { Popconfirm } from 'antd';
import { FC, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { GLOB } from 'src/util/Glob';
import { ISavedReport } from '../../interface/iReporterItemsModal';
import './ReporterTable.less';

interface Props {
  dataReports: ISavedReport[];
  handleEdit: (isEdit: boolean, obj: ISavedReport) => void;
  cloneReport: (object: ISavedReport) => void;
  handleDeleteReport: (id: string) => void;
  spinLoader: boolean;
  onRunReport: (object: ISavedReport) => void;
}

const ReporterTable: FC<Props> = ({
  dataReports,
  handleEdit,
  cloneReport,
  handleDeleteReport,
  spinLoader,
  onRunReport,
}) => {
  const [gs] = useState(() => new GridScope<ISavedReport>());
  const { readonly } = GLOB.userInfo;
  const columns: ColProps<ISavedReport & IGridEntry>[] = [
    {
      title: 'Label',
      dataIndex: 'label',
      minWidth: 70,
      filter: {
        field: ['label'],
      },
      defaultSortOrder: 'ascend',
      sorter: (a, b) => a.label.localeCompare(b.label),
      render: (text, record) => {
        return (
          <a onClick={() => handleEdit(true, record)}>
            <p className='xm-reporter-table-label'>{text}</p>
          </a>
        );
      },
    },
    {
      title: 'Run',
      minWidth: 50,
      align: 'center',
      render: (_, record) => (
        <a>
          <PlayCircleOutlined data-testid="reporter-run" style={{ fontSize: '14px' }} onClick={() => onRunReport(record)} />
        </a>
      ),
    },
    {
      title: 'Copy',
      dataIndex: 'copy',
      minWidth: 50,
      align: 'center',
      render: (_, record) => readonly
        ? (<CopyOutlined style={{ fontSize: '14px' }} disabled />)
        : (
          <a>
            <CopyOutlined data-testid="reporter-copy" style={{ fontSize: '14px' }} onClick={() => cloneReport(record)} />
          </a>
        ),
    },
    {
      title: 'Edit',
      dataIndex: 'edit',
      minWidth: 50,
      align: 'center',
      render: (_, record) => readonly
        ? (<EditOutlined style={{ fontSize: '15px' }} disabled />)
        : (
          <a>
            <EditOutlined
              data-testid="reporter-edit"
              style={{ fontSize: '15px' }}
              onClick={() => {
                handleEdit(true, record);
              }}
            />
          </a>
        ),
    },
    {
      title: 'Delete',
      dataIndex: 'delete',
      minWidth: 50,
      align: 'center',
      render: (_, record) =>
        readonly
          ? (<DeleteOutlined style={{ fontSize: '14px' }} disabled />)
          : (dataReports.length >= 1 ? (
            <Popconfirm
              title={
                <>
                  Delete{' '}
                  <span style={{ fontWeight: 'bold' }}>
                    {record.label.length > 10
                      ? `${record.label.slice(0, 3)}...${record.label.slice(
                        record.label.length - 6,
                        record.label.length
                      )}`
                      : record.label}{' '}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: 'red' }} />}
              onConfirm={() => handleDeleteReport(record.report_id)}
            >
              <a>
                <DeleteOutlined data-testid="reporter-delete" style={{ fontSize: '14px' }} className='hover-danger' />
              </a>
            </Popconfirm>
          ) : null),
    },
    {
      title: 'Recurrence',
      dataIndex: ['recurrence', 'rrule'],
      minWidth: 100,
      filter: { field: ['recurrence', 'rrule'] },
      render: (text) => <p className='xm-reporter-table-recurrence'>{text}</p>,
    },
    {
      title: 'Sharing Group',
      dataIndex: ['group', 'name'],
      minWidth: 130,
      // align: 'center',
      filter: { field: ['group', 'name'] },
      sorter: (a, b) => (a.group?.name ?? '').localeCompare(b.group?.name ?? ''),
    },
    {
      title: 'Last Run',
      dataIndex: 'last_run_at',
      minWidth: 160,
      filter: { field: ['last_run_at'] },
      sorter: (a, b) => new Date(a.last_run_at).getTime() - new Date(b.last_run_at).getTime(),
    },
  ];

  return (
    <gs.Grid
      columns={columns}
      dataSource={dataReports}
      pagination={false}
      rowKey={(record) => record.report_id}
      topOffset={160}
      loading={spinLoader}
    />
  );
};

export default ReporterTable;
