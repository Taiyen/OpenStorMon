import { Class, IHwTypeBase, Subsystem } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { UpdateReport } from '@dto/report.dto';
import { Device } from '@dto/storageGroups.dto';
import { Card, Col, Form, Row } from 'antd';
import { AxiosError } from 'axios';
import { FC, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toFormValues } from 'src/component/recurrence/recurrenceValues';
import { RecurrenceValues } from 'src/component/recurrence/types';
import { Log } from 'src/service/log.service';
import { REPORT_ITEM_TYPE } from "../../../../common/constants/reportItem.constants";
import {
  getItemsFormAPI,
  getOptionsClassAPI,
  getOptionsDeviceAPI,
  getOptionsHWTypeAPI,
  getOptionsSubsystemAPI,
  getReportCustomGroupAPI,
} from "../api/ReporterAPI";
import ReportForm from "../components/ReporterForm/ReporterForm";
import ReporterHistory from "../components/ReporterHistoryTable/ReporterHistoryTable";
import ReporterItems from "../components/ReporterItems";
import { FormContext, iFormContext, ReporterContext } from "../context/contextReporter";
import { FullReportItemWithID, ISavedReport, OptionsSubsystem, ResponseOptions } from "../interface/iReporterItemsModal";

const ReporterEdit: FC = () => {
  const { dataReport, isEditForm, setIsLoadingReporterData } =
    useContext(ReporterContext);

  const [formReporter] = Form.useForm<ISavedReport>();
  const [formRecurrence] = Form.useForm<RecurrenceValues>();
  const [isFormValidate, setIsFormValidate] = useState(false);
  const [dataItems, setDataItems] = useState<FullReportItemWithID[]>([]);
  const [dataSaveReport, setDataSaveReport] = useState<UpdateReport>(null);
  const [deletedItemsId, setDeletedItemsId] = useState<string[]>([]);
  const [isNewItem, setIsNewItem] = useState(false);

  //OPTIONS STATE
  const [optionsClass, setOptionsClass] = useState<Class[]>([]);
  const [optionsCustomGroup, setOptionsCustomGroup] = useState<CustomGroup[]>([]);
  const [optionsDevice, setOptionsDevice] = useState<Device[]>([]);
  const [optionsHWType, setOptionsHWType] = useState<IHwTypeBase[]>([]);
  const [optionsSubsystem, setOptionsSubsystem] = useState<Subsystem[]>([]);

  const subsystemCache = useRef<Map<string, Promise<Subsystem[]>>>(new Map()).current;

  const fetchSubsystems = useCallback((classValue: string, hw_type: string, type: string) => {
    const key = `${classValue}_${hw_type}_${type}`;

    if (subsystemCache.has(key)) {
      return subsystemCache.get(key);
    }

    const typeParam = type === REPORT_ITEM_TYPE.top ? 'timeseries' : type;
    const URL =
      classValue === 'storage' || classValue === 'san'
        ? `/api/architecture/v1/subsystems?class=${classValue}&type=${typeParam}&active=true`
        : `/api/architecture/v1/hw_types/${hw_type}/subsystems?type=${typeParam}`;

    const promise = getItemsFormAPI<ResponseOptions<OptionsSubsystem>>(URL)
      .then((res) => res.data.data)
      .catch((err) => {
        const axiosError = err as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
        subsystemCache.delete(key); // remove from cache on error
        return [] as Subsystem[]; // Return empty array on error
      });

    subsystemCache.set(key, promise);
    return promise;
  }, [subsystemCache]);

  const handleChangeDataItemsSaveReport: iFormContext['handleChangeDataItemsSaveReport'] = (dataItems) => {
    const tmpDataItems = dataItems?.map((object) => {
      const { id, ...rest } = object;
      const tmpArr = {
        ...rest,
        tags: rest?.tags?.map(obj => obj.tag_id),
      };
      return tmpArr;
    });

    setDataSaveReport(state => ({
      ...state,
      report_items: tmpDataItems,
      recurrence: state?.recurrence?.freq ? { ...state.recurrence } : null,
    }));
  };

  const contextValues = useMemo<iFormContext>(
    () => ({
      formReporter,
      formRecurrence,
      dataSaveReport,
      isFormValidate,
      dataItems,
      deletedItemsId,
      optionsClass,
      optionsDevice,
      optionsHWType,
      optionsSubsystem,
      optionsCustomGroup,
      setIsFormValidate,
      setDataItems,
      setDeletedItemsId,
      setDataSaveReport,
      handleChangeDataItemsSaveReport,
      isNewItem,
      setIsNewItem,
      fetchSubsystems
    }),
    [
      formReporter,
      formRecurrence,
      dataSaveReport,
      isFormValidate,
      dataItems,
      deletedItemsId,
      optionsClass,
      optionsDevice,
      optionsHWType,
      optionsSubsystem,
      optionsCustomGroup,
      isNewItem,
      fetchSubsystems
    ]
  );

  useEffect(() => {
    setIsLoadingReporterData(true);

    const handleFetchOptions = async () => {
      try {
        const [
          optionsClassResponse,
          optionsCustomGroupResponse,
          optionsDeviceResponse,
          optionsHWTypeResponse,
          optionsSubsystemResponse
        ] = await Promise.all([
          getOptionsClassAPI(),
          getReportCustomGroupAPI(),
          getOptionsDeviceAPI(),
          getOptionsHWTypeAPI('/api/architecture/v1/hw_types'),
          getOptionsSubsystemAPI('/api/architecture/v1/subsystems?class=storage&active=true')
        ]);

        setOptionsClass(optionsClassResponse.data.data);
        setOptionsCustomGroup(optionsCustomGroupResponse.data.data);
        setOptionsDevice(optionsDeviceResponse.data.data);
        setOptionsHWType(optionsHWTypeResponse.data.data);
        setOptionsSubsystem(optionsSubsystemResponse.data.data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingReporterData(false);
      }
    };

    void handleFetchOptions();

    if (dataReport) {
      formReporter.setFieldsValue(dataReport);
      formRecurrence.setFieldsValue(toFormValues(dataReport.recurrence));
    }
  }, []);

  return (
    <FormContext.Provider value={contextValues}>
      <Row gutter={[4, 4]} style={{ marginTop: 6 }}>
        <Col style={{ width: '544px', flexShrink: 0 }} >
          <Card >
            <ReportForm />
          </Card>
          {isEditForm && (
            <Card style={{ marginTop: '4px' }}>
              <ReporterHistory />
            </Card>
          )}
        </Col>
        <Col span={12}>
          <Card style={{ width: '540px' }}>
            <ReporterItems />
          </Card>
        </Col>
      </Row>
    </FormContext.Provider>
  );
};

export default ReporterEdit;
