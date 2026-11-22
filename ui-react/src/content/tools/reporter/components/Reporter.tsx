import { FC, useEffect, useMemo, useState } from 'react';
import { ReporterContext } from '../context/contextReporter';
import { ISavedReport } from '../interface/iReporterItemsModal';
import ReporterEdit from './ReporterEdit';
import ReporterMain from './ReporterMain/ReporterMain';

const Reporter: FC = () => {
  const [isOpenForm, setIsOpenForm] = useState(false);
  const [isEditForm, setIsEditForm] = useState(false);
  const [isGenerate, setIsGenerate] = useState(false);
  const [isSkeleton, setIsSkeleton] = useState(false);
  const [isLoadingReporterData, setIsLoadingReporterData] = useState(true);
  const [isLoadingEditReport, setIsLoadingEditReport] = useState(false);
  const [dataReports, setDataReports] = useState<ISavedReport[]>(null);
  const [dataReport, setDataReport] = useState<ISavedReport>(null);

  useEffect(() => {
    !isOpenForm && setIsLoadingReporterData(true);
  }, [isOpenForm]);

  const contextValues = useMemo(
    () => ({
      isOpenForm,
      setIsOpenForm,
      isEditForm,
      setIsEditForm,
      dataReports,
      setDataReports,
      dataReport,
      setDataReport,
      isSkeleton,
      setIsSkeleton,
      isGenerate,
      setIsGenerate,
      isLoadingReporterData,
      setIsLoadingReporterData,
      isLoadingEditReport,
      setIsLoadingEditReport,
    }),
    [
      dataReport,
      dataReports,
      isEditForm,
      isGenerate,
      isLoadingEditReport,
      isLoadingReporterData,
      isOpenForm,
      isSkeleton,
    ]
  );

  return (
    <ReporterContext.Provider value={contextValues}>
      {isOpenForm ? <ReporterEdit /> : <ReporterMain />}
    </ReporterContext.Provider>
  );
};

export default Reporter;
