import { LeftOutlined } from '@ant-design/icons';
import TabPane from 'antd/es/tabs/TabPane';
import { FC, useEffect, useMemo, useState } from 'react';
import { XmEmailGroups } from 'src/component/emailGroups/XmEmailGroups';
import XmTabsSticky from 'src/component/stickyTab/XmTabsSticky';
import { ReporterContext } from '../context/contextReporter';
import { showUnSaveModal } from '../helpers/functions';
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

  const handleTab = (key: string) => {
    if (key === '1') {
      if (isGenerate) {
        showUnSaveModal(setIsOpenForm, setIsGenerate, setDataReport);
      } else {
        setIsOpenForm(false);
        setDataReport(null);
        setIsGenerate(false);
      }
    }
  };

  return (
    <ReporterContext.Provider value={contextValues}>
      <XmTabsSticky defaultActiveKey='1' onTabClick={handleTab}>
        <TabPane
          tab={
            isOpenForm ? (
              <>
                <LeftOutlined />
                <span>Reports</span>
              </>
            ) : (
              'Reports'
            )
          }
          key='1'
        >
          {isOpenForm ? <ReporterEdit /> : <ReporterMain />}
        </TabPane>
        <TabPane tab='Email' key='2'>
          <div style={{ marginTop: 4 }}>
            <XmEmailGroups />
          </div>
        </TabPane>
        {/* <TabPane tab='Custom Reports' key='3'> Patrik predela
          <div style={{ marginTop: 4 }}>
            <CustomTask />
          </div>
        </TabPane> */}
      </XmTabsSticky>
    </ReporterContext.Provider>
  );
};

export default Reporter;
