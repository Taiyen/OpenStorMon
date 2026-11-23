import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { GetReportResponseDTO, SaveReportResponseDTO } from '@dto/report.dto';
import { DateUtil } from '@dto/util/DateUtil';
import axios, { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { useAppGlobStore } from 'src/appGlobalStore';
import { saveBlobToFile } from 'src/component/apiDownloader/XmApiDownloader';
import { XmButton } from 'src/component/button/XmButton';
import { XmHelp } from 'src/component/help/XmHelp';
import { useAvailableWidth } from 'src/component/table/useAvailableWidth';
import { useAbortController } from 'src/hook/useAbortController';
import { useLatestGet } from 'src/hook/useLatestRequest';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { Log } from '../../../../../service/log.service';
import { deleteReportAPI, getPDFbyAPI, getReportsAPI } from '../../api/ReporterAPI';
import { ReporterContext } from '../../context/contextReporter';
import { ISavedReport } from '../../interface/iReporterItemsModal';
import ReporterTable from '../ReporterTable/ReporterTable';
import './ReporterMain.less';

const ReporterMain: FC = () => {
  const {
    dataReports,
    setDataReports,
    setDataReport,
    setIsOpenForm,
    setIsEditForm,
    setIsSkeleton,
    setIsGenerate,
  } = useContext(ReporterContext);

  const info = useAppGlobStore(s => s.info);

  const [isLoadingTableReporter, setIsLoadingTableReporter] = useState(true);
  const [wrapperRef, availWidth] = useAvailableWidth<HTMLDivElement>();
  const { signal: reportsSignal } = useAbortController();
  const [requestReport] = useLatestGet<GetReportResponseDTO>();

  useEffect(() => {
    void getAllReports();
  }, []);

  const getAllReports = async () => {
    setIsLoadingTableReporter(true);
    try {
      const response = await getReportsAPI({ signal: reportsSignal });
      const { data } = response.data;
      setDataReports(
        data.map((obj) => ({
          ...obj,
          group: {
            ...obj.group,
            name: GLOB.userInfo.groups?.find((g) => g.group_id === obj?.group_id)?.name,
          },
          created_at: DateUtil.getDateISO(obj.created_at),
          updated_at: DateUtil.getDateISO(obj.updated_at),
          last_run_at: obj.last_run_at ? DateUtil.getDateISO(obj.last_run_at) : "",
        }))
      );
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingTableReporter(false);
    }
  };

  const onRunReport = async (object: ISavedReport) => {
    setIsLoadingTableReporter(true);
    try {
      const responsePdf = await getPDFbyAPI(object.report_id, {
        responseType: 'blob',
      });
      void saveBlobToFile(responsePdf.data, `${object.label}.pdf`);
      setDataReports((prev) => prev.map((item) => item.report_id === object.report_id ? { ...item, last_run_at: DateUtil.getDateISO(new Date()) } : item));
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingTableReporter(false);
    }
  };

  const cloneReport = (object: ISavedReport) => {
    const { report_id } = object;
    const cloneReportFuncApi = async () => {
      try {
        await postApi<SaveReportResponseDTO>(`/api/reporter/v1/clone/${report_id}`);
        await getAllReports?.();
        Log.success('Report copied successfully!');
      } catch (error) {
        if (axios.isCancel(error)) return;
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      }
    };
    void cloneReportFuncApi();
  };

  const handleEdit = async (isEdit: boolean, obj?: ISavedReport) => {
    if (obj?.report_id) {
      const { report_id } = obj;
      setIsGenerate(false);
      const report = await requestReport(`/api/reporter/v1/reports/${report_id}`, { setLoading: setIsSkeleton });
      if (!report) return;
      setDataReport(report);
    } else {
      setIsGenerate(true);
    }
    setIsOpenForm(true);
    setIsEditForm(isEdit);
  };

  const handleDeleteReport = async (id: string) => {
    setIsLoadingTableReporter(true);
    try {
      await deleteReportAPI(id);
      await getAllReports();
      Log.success('Report deleted successfully!');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingTableReporter(false);
    }
  };

  return (
    <div ref={wrapperRef}>
      <div style={{ position: 'relative', width: 'min-content', maxWidth: '100%' }}>
        <XmButton onClick={() => handleEdit(false)} style={{ margin: '4px 0', width: 131 }}>
          Create New Report
        </XmButton>
        <XmHelp
          href='https://xormon.com/reporter.php'
          style={{
            top: 7,
            right: 0,
            position: 'absolute',
          }}
        />
        <ReporterTable
          spinLoader={isLoadingTableReporter}
          dataReports={dataReports}
          handleEdit={handleEdit}
          cloneReport={cloneReport}
          handleDeleteReport={handleDeleteReport}
          onRunReport={onRunReport}
          parentWidth={availWidth}
        />
        {info.backend.free && (
          <div className='xm-license-limit'>
            Free Edition limitation is 1 report, check limits of the{' '}
            <a href='https://xormon.com/support-ng.php' target='_blank'>
              Free edition
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReporterMain;
