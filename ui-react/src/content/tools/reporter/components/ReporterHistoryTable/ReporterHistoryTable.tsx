import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { SavedReportFile } from '@dto/reportFile.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Divider, Popconfirm } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useState } from 'react';
import { saveBlobToFile } from 'src/component/apiDownloader/XmApiDownloader';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import {
  deleteReportHistoryAPI,
  getDownloadItemHistoryAPI,
  getReportByIdAPI,
} from '../../api/ReporterAPI';
import { ReporterContext } from '../../context/contextReporter';
import './ReporterHistoryTable.less';

const ReporterHistoryTable: FC = () => {
  const { dataReport, setDataReport } = useContext(ReporterContext);
  const [tscope] = useState(() => new XmTableScope<SavedReportFile>());

  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  const { readonly } = GLOB.userInfo;

  const deleteHistory = async (obj: SavedReportFile) => {
    const { report_id, report_file_id } = obj;
    setIsHistoryLoading(true);
    try {
      await deleteReportHistoryAPI(report_file_id);
      const responseReport = await getReportByIdAPI(report_id);
      const { data } = responseReport.data;
      setDataReport(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const onItemHistory = async (obj: SavedReportFile) => {
    setIsHistoryLoading(true);
    const { report_file_id, file_name } = obj;
    try {
      const responsePdf = await getDownloadItemHistoryAPI(report_file_id, {
        responseType: 'blob',
      });
      void saveBlobToFile(responsePdf.data, `${file_name}.pdf`);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const columns: ColProps<SavedReportFile & XmTableEntry>[] = [
    {
      width: 260,
      className: 'xm-col',
      title: 'Filename',
      dataIndex: 'file_name',
      sorter: (a, b) => a.file_name.localeCompare(b.file_name),
      filter: {
        field: ['file_name'],
      },
      render: (_, record) => (
        <a onClick={() => onItemHistory(record)}>
          <p className='xm-reporter-table-label'>{record.file_name}</p>
        </a>
      ),
    },
    {
      minWidth: 150,
      className: 'xm-col',
      title: 'Generated',
      dataIndex: 'created_at',
      filter: { field: ['created_at'] },
      sorter: (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      render: (textDate: Date) => DateUtil.getDateISO(textDate),
    },
    {
      minWidth: 50,
      title: 'Delete',
      dataIndex: 'delete',
      align: 'center',
      render: (_, record) =>
        readonly
          ? (<DeleteOutlined style={{ fontSize: '14px' }} disabled />)
          : (dataReport?.report_files.length >= 1 ? (
            <Popconfirm
              title={
                <>
                  Delete{' '}
                  <span style={{ fontWeight: 'bold' }}>
                    {record.file_name.length > 10
                      ? `${record.file_name.slice(0, 3)}...${record.file_name.slice(
                        record.file_name.length - 6,
                        record.file_name.length
                      )}`
                      : record.file_name}{' '}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: 'red' }} />}
              onConfirm={() => deleteHistory(record)}
            >
              <a>
                <DeleteOutlined style={{ fontSize: '14px' }} className='hover-danger' />
              </a>
            </Popconfirm>
          ) : null),
    },
  ];

  return (
    <>
      <Divider titlePlacement='left' plain style={{ marginTop: 0, marginBottom: 4 }}>
        History
      </Divider>
      <tscope.XmTable
        stretch
        columns={columns}
        dataSource={dataReport?.report_files}
        pagination={dataReport?.report_files?.length < 10 ? false : { position: ['bottomCenter'] }}
        rowKey={(record) => record.report_file_id}
        loading={isHistoryLoading}
      />
    </>
  );
};

export default ReporterHistoryTable;
