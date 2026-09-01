import { EXPORT_TYPE } from '@const/exporter.constants';
import {
  HwTypeKeysResponseDTO,
  IMetric,
  ItemGroupConfigurationRequest,
  ItemGroupMetricRequest,
  MetricsResponseDTO,
  PropsResponseDTO,
} from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CustomGroup } from '@dto/customGroup.dto';
import { Export, ExportTimeseriesRequestDTO, Recurrence, SaveExport } from '@dto/exporter.dto';
import { UnitUtil } from '@dto/util/UnitUtil';
import { Card, Checkbox, Divider, Form, Spin } from 'antd';
import { CheckboxChangeEvent } from 'antd/es/checkbox';
import { NamePath } from "antd/es/form/interface";
import axios, { AxiosError } from 'axios';
import dayjs, { Dayjs } from "dayjs";
import { Dispatch, FC, SetStateAction, useEffect, useRef, useState } from 'react';
import { RRule } from 'rrule';
import XmRule, { defaultRule } from 'src/component/selectItems/XmRule';
import { EnableItemId, RuleGroup } from 'src/component/selectItems/XmRuleList';
import { API_URL } from 'src/data/Api';
import { postApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import XmPreviewRuleForm from '../../../../component/previewRuleForm/XmPreviewRuleForm';
import { usePrompt } from '../../../../hook/usePrompt';
import { Log } from '../../../../service/log.service';
import { showUnSaveModal } from '../../reporter/helpers/functions';
import { ContextRecurrenceModalExporter } from '../context/ContextRecurrenceModalExporter';
import { createPostAPI, editExporterAPI, getExportsAPI } from '../helpers/ExporterAPI';
import {
  ClassesArray,
  DataType,
  HwTypesArray,
  IExporterDetailResponseDTO,
  InterfaceDataExport,
  IntervalArray,
  IProperties,
  MyIMetric,
  RRuleData,
  SubsystemsArray,
} from '../interfaces/interfacesForm';
import '../style/ExporterForm.less';
import ExporterButtonsForm from './ExporterButtonsForm';
import ExporterClassForm from './ExporterClassForm';
import ExporterCustomGroupForm from './ExporterCustomGroupForm';
import ExporterFilterAllValue from './ExporterFilterAllValue';
import ExporterFilterValueForm from './ExporterFilterValueForm';
import ExporterFormatForm from './ExporterFormatForm';
import ExporterGranularityForm from './ExporterGranularityForm';
import ExporterHwTypeForm from './ExporterHwTypeForm';
import ExporterIntervalForm from './ExporterIntervalForm';
import ExporterMetricForm from './ExporterMetricForm';
import ExporterMetricSelectForm from './ExporterMetricSelectForm';
import ExporterNameForm from './ExporterNameForm';
import ExporterOperatorForm from './ExporterOperatorForm';
import ExporterPropertiesForm from './ExporterPropertiesForm';
import ExporterRangeForm from './ExporterRangeForm';
import ExporterRecurrence from './ExporterRecurrence';
import ExporterRecurrenceBtnForm from './ExporterRecurrenceBtnForm';
import ExporterRecurrenceForm from './ExporterRecurrenceForm';
import ExporterSaveModuleForm from './ExporterSaveModuleForm';
import ExporterSubsystemForm from './ExporterSubsystemForm';
import ExporterTypeForm from './ExporterTypeForm';
import ExporterValuesForm from './ExporterValuesForm';

interface Props {
  upDateExports: () => void;
  dataSourceHistory: InterfaceDataExport[];
  setIsCreatingNewExporter: Dispatch<SetStateAction<boolean>>;
  isEditForm: boolean;
  setIsEditForm: Dispatch<SetStateAction<boolean>>;
  currentId: string;
  isFormEdited: boolean;
  setIsFormEdited: Dispatch<SetStateAction<boolean>>;
  currentLabel: string;
  isDuplicate: boolean;
}

type MyISaveExport = {
  data: { start: number | [Dayjs, Dayjs]; };
  rule: RuleGroup;
  recurrence?: Recurrence & { hour: number; };
} & Export;

type IMyRuleGroup = {
  item_ids: string[];
  parents: {
    item_ids: string[];
  };
  exclude: {
    item_ids: string[];
  };
  recurrence?: Recurrence;
} & RuleGroup;

const RANGE_OPTIONS = {
  daily: [
    { label: 'Yesterday', value: true },
    { label: 'Last 24 hours', value: false },
  ],
  weekly: [
    { label: 'Previous week', value: true },
    { label: 'Last 7 days', value: false },
  ],
  monthly: [
    { label: 'Previous month', value: true },
    { label: 'Last 31 days', value: false },
  ],
  yearly: [
    { label: 'Previous year', value: true },
    { label: 'Last 365 days', value: false },
  ],
};

const ExporterForm: FC<Props> = (props) => {
  const {
    upDateExports,
    dataSourceHistory,
    setIsCreatingNewExporter,
    isEditForm,
    setIsEditForm,
    currentId,
    isFormEdited,
    setIsFormEdited,
    currentLabel,
    isDuplicate,
  } = props;

  const updDataRecurrence = (
    setIsRecurrence: Dispatch<SetStateAction<boolean>>,
    data: Export,
    rrulesData: RRuleData,
    setRrulesData: Dispatch<SetStateAction<RRuleData>>,
    setDataRecurrence: Dispatch<SetStateAction<Recurrence>>
  ) => {
    setIsRecurrence(true);
    const freqDay = RRule[data.recurrence.freq.toUpperCase()];
    const newRrulesData = { ...rrulesData };
    setRrulesData({
      ...newRrulesData,
      freq: freqDay,
      dtstart: new Date(Date.now()),
      tzid: data.recurrence.tzid,
      byweekday: data.recurrence.weekday?.map((day) => RRule[day.toUpperCase()]),
      bymonth: data.recurrence.month,
      bymonthday: data.recurrence.month_day,
      byyearday: data.recurrence.year_day,
      byweekno: data.recurrence.week_number,
      byhour: Array.isArray(data.recurrence.hour)
        ? data.recurrence.hour
        : data.recurrence.hour !== undefined && data.recurrence.hour !== null
          ? [data.recurrence.hour]
          : undefined,
    });
    setDataRecurrence((state) => ({
      ...state,
      freq: data.recurrence.freq,
      ...data.recurrence,
    }));

    if ('weekday' in data.recurrence) {
      setDataRecurrence((state) => ({
        ...state,
        weekday: data.recurrence.weekday,
      }));
    }
    if ('month' in data.recurrence) {
      setDataRecurrence((state) => ({
        ...state,
        month: data.recurrence.month,
      }));
    }
  };

  const [form] = Form.useForm<Export & { rule: RuleGroup; }>();
  usePrompt({ message: 'All changes will be lost.' }, isFormEdited);

  const [hwTypeValueFromDevice, setHwTypeValueFromDevice] = useState<string>(null);

  //Form paths`
  const metricPath: NamePath<Export> = ['data', 'metric'];
  const valuesPath = ['data', 'values'];
  const propertiesPath = ['data', 'properties'];
  const granularityPath = ['data', 'granularity'];

  //Form Listeners Values
  const labelValue = Form.useWatch<string>('label', form);
  const formatValue = Form.useWatch<string>('format', form);
  const typeValue = Form.useWatch('type', form);
  const classValue = Form.useWatch<string>('class', form);
  const customGroupValue = Form.useWatch<string>('custom_group_id', form);
  const hwTypeValueFromHWT = Form.useWatch<string>('hw_type', form);
  const subsystemValue = Form.useWatch<string>('subsystem', form);
  const metricValue = Form.useWatch<string[]>(metricPath, form);
  const ruleValues = Form.useWatch<RuleGroup>('rule', form);
  const ruleIt = Form.useWatch<EnableItemId[]>(['rule', 'items'], form);
  const metricValueFromFilter = Form.useWatch<string>(['data', 'metricFilter', 'metric'], form);
  const isMetricAnyValue = Form.useWatch<boolean>(['data', 'metricFilter', 'any'], form);
  const valueFromFilter = Form.useWatch<number>(['data', 'metricFilter', 'value'], form);
  const valuesType = Form.useWatch<string>(valuesPath, form);
  const dateRange = Form.useWatch<Dayjs[]>(['data', 'start'], form);
  const granularityValue = Form.useWatch<string>(granularityPath, form);

  const [ruleItems, setRuleItems] = useState<EnableItemId[]>(ruleIt);
  const [metric, setMetric] = useState([]);
  const [metricValuesForConvert, setMetricValuesForConvert] = useState<IMetric>(null);
  const [optionsProperties, setOptionsProperties] = useState<IProperties[]>(null);
  const [isLoadingProperties, setIsLoadingProperties] = useState(true);

  const first = useRef(false);

  if (ruleItems !== ruleIt) {
    setRuleItems(ruleIt);
    if (ruleItems && ruleIt?.length && metric?.length) {
      form.setFieldValue(metricPath, []);
    }
  }

  const formItemLayout = {
    labelCol: { span: 7, offset: 1 },
    wrapperCol: { span: 18, offset: 0 },
  };

  const [classes, setClasses] = useState<ClassesArray[]>([]);
  const [hwTypes, setHwTypes] = useState<HwTypesArray[]>([]);
  const [customGroups, setCustomGroups] = useState<CustomGroup[]>([]);
  const [subsystems, setSubsystems] = useState<SubsystemsArray[]>([]);
  const [limit5minIntervals, setLimit5minIntervals] = useState<string[]>([]);
  const [metricFilterOptions, setMetricFilterOptions] = useState<MyIMetric[]>([]);

  const [isFilter, setIsFilter] = useState<boolean>(false);
  const [isRecurrence, setIsRecurrence] = useState<boolean>(false);
  const [rangeValues, setRangeValues] = useState<IntervalArray[]>([]);
  const [sendToMail, setSendToMail] = useState<boolean>(false);
  const [isSkeleton, setIsSkeleton] = useState<boolean>(true);
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [isLoadingHwType, setIsLoadingHwType] = useState(false);
  const [isLoadingSubsystem, setIsLoadingSubsystem] = useState(false);
  const [isLoadingMetric, setIsLoadingMetric] = useState(false);
  const [isRecurrentDisabled, setIsRecurrentDisabled] = useState(false);

  const isHwTypeInvisible =
    classValue === 'storage' || classValue === 'san' || classValue === 'custom_groups';
  const hwTypeValue: string = isHwTypeInvisible ? hwTypeValueFromDevice : hwTypeValueFromHWT;
  const isDataPickerVisible = !isRecurrence && typeValue === EXPORT_TYPE.timeseries;
  // && (!!currentId.length || !isEditForm) && typeValue === EXPORT_TYPE.timeseries
  const isSubsystemDisabled = !(isHwTypeInvisible || hwTypeValueFromHWT?.length);
  const isItems = classValue !== 'custom_groups';
  const isRuleVisible = (!isEditForm || (isEditForm && subsystemValue?.length > 0)) && isItems;
  const isMetricsDisabled =
    (isItems &&
      (Boolean(ruleValues?.regex?.length) ||
        Boolean(ruleValues?.items?.length) ||
        !!ruleValues?.tags?.length)) ||
    (subsystemValue && !isItems) ||
    customGroupValue;
  const isProperties = typeValue === EXPORT_TYPE.configuration;
  const isMappingConfig =
    typeValue === EXPORT_TYPE.configuration || typeValue === EXPORT_TYPE.mapping;
  const isPropertiesDisabled =
    isItems &&
    (Boolean(ruleValues?.regex?.length) ||
      Boolean(ruleValues?.items?.length) ||
      !!ruleValues?.tags?.length);
  const isTimeseries = typeValue === EXPORT_TYPE.timeseries;

  //RrulesState -> ExporterMail
  const [rrulesData, setRrulesData] = useState<RRuleData>({
    dtstart: new Date(Date.now() + 86400000),
    count: 99,
    interval: 1,
  });

  const [isModalRecurrence, setIsModalRecurrence] = useState<boolean>(false);
  const [isDisableSelect, setIsDisableSelect] = useState<boolean>(false);
  const [dataTableRecurrence, setDataTableRecurrence] = useState<DataType[]>([]);
  const [intervalText, setIntervalText] = useState<string>('');

  //useContext state -> ExporterMail
  const [dataRecurrence, setDataRecurrence] = useState<Recurrence>({
    freq: null,
    weekday: [],
    month: [],
    setpos: null,
    year_day: null,
    week_number: null,
    hour: [],
    tzid: GLOB.userInfo.timezone,
  });

  useEffect(() => {
    setMetricFilterOptions(metric?.filter((obj: MyIMetric) => metricValue?.includes(obj.metric)));
  }, [metric, metricValue]);

  useEffect(() => {
    if (!isRecurrence) {
      form.setFieldValue(['data', 'interval'], undefined);
      setIntervalText('');
    }
  }, [isRecurrence]);

  useEffect(() => {
    const getMetrics = async (data: ItemGroupMetricRequest) => {
      setIsLoadingMetric(true);
      await postApi<MetricsResponseDTO, ItemGroupMetricRequest>(
        '/api/architecture/v1/metrics?type=exporter',
        data
      )
        .then((response) => {
          const metricsData = response.data.data;
          setMetric(metricsData.map(metricToOptionExporter));
        })
        .catch((error) => {
          const axiosError = error as AxiosError<BasicResponseDTO>;
          console.error(axiosError);
          Log.error(axiosError.response.data.message, axiosError);
        })
        .finally(() => setIsLoadingMetric(false));
    };

    async function getProperties() {
      setIsLoadingProperties(true);
      try {
        if (isProperties && ruleValues) {
          const tmpRules: ItemGroupMetricRequest = {
            class: classValue,
            hw_type: hwTypeValue,
            subsystem: subsystemValue,
            item_ids: ruleValues.items?.map((obj) => obj.item_id),
            regex: ruleValues.regex,
            tags: ruleValues.tags?.map((obj) => obj.tag_id),
            parents: {
              intersection: ruleValues.parents?.intersection,
              item_ids: ruleValues.parents?.items?.map((obj) => obj.item_id),
              regex: ruleValues.parents?.regex,
              tags: ruleValues.parents?.tags?.map((obj) => ({
                tag_id: obj.tag_id,
                subsystem: obj.subsystem,
              })),
            },
            exclude: ruleValues.exclude
              ? {
                ...ruleValues.exclude,
                item_ids: ruleValues.exclude.items?.map((it) => it.item_id),
                tags: ruleValues.exclude.tags?.map((t) => t.tag_id),
              }
              : undefined,
          };
          const propertiesResponse = await postApi<PropsResponseDTO, ItemGroupConfigurationRequest>(
            '/api/configuration/v1/props',
            tmpRules
          );
          const { data } = propertiesResponse.data;
          setOptionsProperties(data);
        }
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingProperties(false);
      }
    }

    if (
      isItems &&
      (ruleValues?.items?.length || ruleValues?.regex?.length || ruleValues?.tags?.length)
    ) {
      const tmpRules: ItemGroupMetricRequest = {
        class: classValue,
        hw_type: hwTypeValue,
        subsystem: subsystemValue,
        item_ids: ruleValues?.items?.map((obj) => obj.item_id),
        regex: ruleValues?.regex,
        tags: ruleValues?.tags?.map((obj) => obj.tag_id),
        parents: {
          intersection: ruleValues?.parents?.intersection,
          item_ids: ruleValues?.parents?.items?.map((obj) => obj.item_id),
          regex: ruleValues?.parents?.regex,
          tags: ruleValues?.parents?.tags?.map((obj) => ({
            tag_id: obj.tag_id,
            subsystem: obj.subsystem,
          })),
        },
        exclude: ruleValues.exclude
          ? {
            ...ruleValues.exclude,
            item_ids: ruleValues.exclude.items?.map((it) => it.item_id),
            tags: ruleValues.exclude.tags?.map((t) => t.tag_id),
          }
          : undefined,
      };
      if (isTimeseries) {
        void getMetrics(tmpRules);
      }
      if (isProperties) {
        void getProperties();
      }
    }
  }, [ruleValues, isProperties, isTimeseries]);

  useEffect(() => {
    metricFilterOptions?.length > 1
      ? setMetricValuesForConvert(
        metricFilterOptions.find((obj) => obj.metric === metricValueFromFilter)
      )
      : setMetricValuesForConvert(metricFilterOptions[0]);
    if (!valueFromFilter) return;
    form.setFieldValue(
      ['data', 'metricFilter', 'value'],
      UnitUtil.convertSI(
        valueFromFilter,
        metricValuesForConvert?.defaultPrefix,
        metricValuesForConvert?.unit,
        false
      )
    );
  }, [metricFilterOptions, metricValueFromFilter, isFilter, metricValuesForConvert]);

  useEffect(() => {
    !isEditForm && setIsSkeleton(false);
  }, [isEditForm]);

  useEffect(() => {
    if (currentId) {
      void getDuplicateExportFunction(currentId);
      first.current = true;
    }
  }, [currentId]);

  useEffect(() => {
    if (!isFilter) {
      setMetricValuesForConvert(null);
      form.setFieldsValue({
        data: {
          metricFilter: {
            value: undefined,
            metric: undefined,
            operator: undefined,
          },
        },
      });
    }
  }, [isFilter]);

  useEffect(() => {
    setRangeValues(RANGE_OPTIONS[dataRecurrence.freq]);
  }, [dataRecurrence.freq]);

  const metricToOptionExporter = (item: MyIMetric) => ({
    ...item,
    label: (
      <div>
        {item.label}
        {getParentsLabelExportMetric(
          item?.defaultPrefix ? item?.defaultPrefix + item?.shortcut : item?.shortcut
        )}
      </div>
    ),
  });

  const getParentsLabelExportMetric = (prefixLabel: string) => (
    <span className='xm-item-option-detail'>{prefixLabel}</span>
  );

  const handleSubmit = async (values: MyISaveExport) => {
    const tmpRules: IMyRuleGroup = {
      ...ruleValues,
      item_ids: ruleValues?.items?.filter((obj) => !obj.disabled).map((obj) => obj.item_id),
      parents: {
        intersection: ruleValues?.parents?.intersection,
        regex: ruleValues?.parents?.regex,
        tags: ruleValues?.parents?.tags,
        item_ids: ruleValues?.parents?.items?.map((obj) => obj.item_id),
      },
      exclude: ruleValues?.exclude
        ? {
          ...ruleValues.exclude,
          item_ids: ruleValues.exclude.items?.map((it) => it.item_id),
        }
        : undefined,
    };

    let newObj: SaveExport = {
      ...values,
      ...tmpRules,
      exclude: tmpRules.exclude && {
        ...tmpRules.exclude,
        item_ids: tmpRules.exclude.items?.map((item) => item.item_id),
        tags: tmpRules.exclude.tags?.map((item) => item.tag_id),
      },
      tags: ruleValues?.tags?.map((t) => t.tag_id),
    };

    delete (newObj as any).items;
    delete (newObj as any).rule;

    if (newObj?.class) {
      newObj = {
        ...newObj,
        class: newObj.class === 'custom_groups' ? null : newObj.class,
      };
    }
    if (!isFilter) {
      delete newObj?.data?.['metricFilter'];
    }

    if (newObj.type !== EXPORT_TYPE.mapping) {
      if (
        newObj?.data &&
        Object.hasOwn(newObj?.data, 'start') &&
        Object.hasOwn(newObj?.data, 'end')
      ) {
        const startT = new Date(values.data.start[0] as Date).getTime() / 1000;
        const endT = new Date(values.data.start[1] as Date).getTime() / 1000;
        newObj = {
          ...newObj,
          data: {
            ...newObj.data,
            start: startT,
            end: endT,
          },
        };
      }

      if (
        metricValuesForConvert &&
        isFilter &&
        valueFromFilter &&
        metricValuesForConvert?.defaultPrefix &&
        metricValuesForConvert?.unit
      ) {
        newObj = {
          ...newObj,
          data: {
            ...newObj.data,
            metricFilter: {
              ...(newObj.data as ExportTimeseriesRequestDTO).metricFilter,
              value: UnitUtil.convertSI(
                valueFromFilter,
                metricValuesForConvert.defaultPrefix,
                metricValuesForConvert.unit,
                true
              ),
            },
          },
        };
      }

      if (newObj?.data['metricFilter'] && Object.keys(newObj.data['metricFilter']).length === 0) {
        delete (newObj.data as ExportTimeseriesRequestDTO).metricFilter;
      }
    }

    if (isRecurrence) {
      newObj = {
        ...newObj,
        data: { ...newObj.data, hw_type: hwTypeValue },
        recurrence: { ...newObj.recurrence, ...dataRecurrence, ...values?.recurrence },
      };
    }



    setIsSkeleton(true);

    if (Object.keys(newObj.recurrence).length === 0) {
      newObj.recurrence = null;
    } else {
      let isOk = false;
      for (const key in newObj.recurrence) {
        if (newObj.recurrence[key]) {
          isOk = true;
          break;
        }
      }
      if (!isOk) {
        newObj.recurrence = null;
      }
    }

    try {
      await form.validateFields();
      if (isEditForm && !isDuplicate) {
        await editExporterAPI(currentId, newObj);
        Log.success(`Export ${newObj.label} edited successfully!`);
      } else {
        await createPostAPI(API_URL.EXPORTER, newObj);

        if (isRecurrence) {
          Log.success(`Export ${newObj.label} with Recurrent created successfully!`);
        } else {
          Log.success(`Export ${newObj.label} with Time Range created successfully!`);
        }
      }
    } catch (error) {
      if (axios.isCancel(error)) return;
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsSkeleton(false);
      setIsFormEdited(false);
      upDateExports();
      setIsCreatingNewExporter(false);
      onReset();
    }
  };

  const getDuplicateExportFunction = async (id: string) => {
    try {
      setIsSkeleton(true);
      const response = await axios.get<IExporterDetailResponseDTO>(
        `${API_URL.EXPORTER}/${id}/detail`
      );
      const { data } = response.data;

      const tmpRules: RuleGroup = {
        regex: data.regex,
        tags: data.tags,
        items: data?.items?.map((objItem) => ({
          ...objItem,
          disabled: false,
        })),
        parents: data?.parents
          ? {
            ...data.parents,
          }
          : null,
        exclude: data.exclude,
      };

      const tmpObjData = {
        ...data,
        rule: tmpRules,
      };
      const isNotHwType =
        data?.class === 'storage' ||
        data?.class === 'san' ||
        data?.class === 'custom_groups' ||
        data?.type === EXPORT_TYPE.mapping;
      if (isNotHwType) {
        delete tmpObjData.hw_type;
      }

      if (Object.hasOwn(data?.data, 'start') && Object.hasOwn(data?.data, 'end')) {
        const startEndDates: [Dayjs, Dayjs] = [
          dayjs((data.data as ExportTimeseriesRequestDTO).start * 1000),
          dayjs((data.data as ExportTimeseriesRequestDTO).end * 1000),
        ];
        tmpObjData.data = {
          ...data.data,
          start: startEndDates as unknown as ExportTimeseriesRequestDTO['start'],
          end: (data.data as ExportTimeseriesRequestDTO).end * 1000,
        };
      }

      form.setFieldsValue(tmpObjData);

      if (
        (data?.data as ExportTimeseriesRequestDTO)?.metricFilter?.value ||
        (data?.data as ExportTimeseriesRequestDTO)?.metricFilter?.any
      ) {
        setIsFilter(true);
      }
      if (data?.recurrence?.mail?.length) {
        setSendToMail(true);
      }
      if (data?.recurrence?.freq?.length) {
        setIsRecurrentDisabled(true);
        updDataRecurrence(setIsRecurrence, data, rrulesData, setRrulesData, setDataRecurrence);
      }
      setHwTypeValueFromDevice(data?.data.hw_type);
      await getDataOptions(data).then(() => setIsSkeleton(false));
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsSkeleton(false);
    }
  };

  const getDataOptions = async (dataExport: Export) => {
    const { class: classVal, hw_type, type, custom_group_id } = dataExport;

    const fetchHwTypes = async () => {
      const response = await getExportsAPI<HwTypesArray[]>(
        `/api/architecture/v1/hw_types?active=true&type=${type}&class=${classVal}`
      );
      const hwTypesData = response.data;
      setHwTypes(hwTypesData);
    };

    const fetchClasses = async () => {
      const response = await getExportsAPI<ClassesArray[]>(`/api/architecture/v1/classes?active=true`);
      const classesData = response.data;
      setClasses([{ label: 'Custom Group', class: 'custom_groups' }, ...classesData]);
    };

    const fetchCustomGroups = async () => {
      const response = await getExportsAPI<CustomGroup[]>(API_URL.CUSTOM_GROUPS);
      const customGroupData = response.data;
      setCustomGroups(customGroupData);
      form.setFieldValue('class', 'custom_groups');
    };

    const fetchCustomGroupMetrics = async () => {
      const response = await getExportsAPI<IMetric[]>(
        `/api/custom_group/v1/custom_groups/${custom_group_id}/metrics`
      );
      const metricsData = response.data;
      setMetric(metricsData.map(metricToOptionExporter));
    };

    const fetchSubsystems = async () => {
      const typeValue =
        form.getFieldValue('type') === EXPORT_TYPE.configuration
          ? 'configuration'
          : form.getFieldValue('type') === EXPORT_TYPE.mapping
            ? 'mapping'
            : 'timeseries';
      const url =
        classVal === 'storage' || classVal === 'san'
          ? `/api/architecture/v1/subsystems?class=${classVal}&active=true&type=${typeValue}&tool=exporter`
          : `/api/architecture/v1/hw_types/${hw_type}/subsystems?type=${type}&tool=exporter`;

      const response = await getExportsAPI<SubsystemsArray[]>(url);
      const subsystemsData = response.data;
      setSubsystems(subsystemsData);
    };

    const fetch5MinIntervals = async () => {
      const hw_types = await axios.get<HwTypeKeysResponseDTO>(`${API_URL.ARCHITECTURE}/intervals/5min`);
      setLimit5minIntervals(hw_types.data.data);
    };

    try {
      if (type?.length && classVal?.length) {
        await fetchHwTypes();
      }
      await fetchClasses();

      if (classVal === null) {
        await fetchCustomGroups();
        await fetchCustomGroupMetrics();
      } else {
        await fetchSubsystems();
      }
      await fetch5MinIntervals();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  const handleBtnBack = () => {
    if (isFormEdited) {
      showUnSaveModal(setIsCreatingNewExporter, setIsFormEdited);
    } else {
      onReset();
      setIsCreatingNewExporter(false);
      setIsEditForm(false);
    }
  };

  const onReset = () => {
    form.resetFields();
    setIsFilter(false);
    setIsRecurrence(false);
    setSendToMail(false);
    setIntervalText('');
    setIsFormEdited(false);
    form.setFieldValue('rule', defaultRule);
  };

  const handleRecurrence = (e: CheckboxChangeEvent) => {
    const { checked } = e.target;
    setIsRecurrence(checked);
    setIsModalRecurrence(checked);
    setIsFormEdited(true);
    form.setFieldValue('recurrence', checked);
    setDataRecurrence({
      freq: null,
      weekday: [],
      month: [],
      setpos: null,
      month_day: null,
      year_day: null,
      week_number: null,
      tzid: GLOB.userInfo.timezone,
    });
    setSendToMail(false);
  };

  // const containerRef = useRuleEvent(form, metricPath, propertiesPath)

  const { readonly } = GLOB.userInfo;

  return (
    <Spin spinning={isSkeleton} style={{ width: 500 }}>
      <Form
        form={form}
        initialValues={{ rule: defaultRule }}
        onFinish={handleSubmit}
        // onFinishFailed={handleFinishFailed}
        // onValuesChange={handleValuesChange}
        layout='horizontal'
        autoComplete='off'
        className='xm-exporter-form'
        {...formItemLayout}
      >
        <Card className='xm-exporter-card'>
          <ExporterNameForm
            currentLabel={currentLabel}
            dataSourceHistory={dataSourceHistory}
            setIsFormEdited={setIsFormEdited}
          />
          <ExporterFormatForm labelValue={labelValue} setIsFormEdited={setIsFormEdited} />
          <ExporterTypeForm
            form={form}
            formatValue={formatValue}
            setClasses={setClasses}
            setIsFilter={setIsFilter}
            setIsFormEdited={setIsFormEdited}
            setIsLoadingClasses={setIsLoadingClasses}
            setSubsystems={setSubsystems}
            setLimit5minIntervals={setLimit5minIntervals}
          />
          <ExporterClassForm
            form={form}
            classes={classes}
            typeValue={typeValue}
            isLoadingClasses={isLoadingClasses}
            setCustomGroups={setCustomGroups}
            setHwTypes={setHwTypes}
            setIsFilter={setIsFilter}
            setIsFormEdited={setIsFormEdited}
            setIsLoadingDevices={setIsLoadingDevices}
            setIsLoadingHwType={setIsLoadingHwType}
            setSubsystems={setSubsystems}
          />
          {classValue === 'custom_groups' && (
            <ExporterCustomGroupForm
              classes={classes}
              customGroups={customGroups}
              form={form}
              isLoadingDevices={isLoadingDevices}
              metricToOptionExporter={metricToOptionExporter}
              setIsFormEdited={setIsFormEdited}
              setIsLoadingMetric={setIsLoadingMetric}
              setMetric={setMetric}
            />
          )}
          {!isHwTypeInvisible && (
            <ExporterHwTypeForm
              form={form}
              typeValue={typeValue}
              classValue={classValue}
              hwTypes={hwTypes}
              isLoadingHwType={isLoadingHwType}
              setIsFormEdited={setIsFormEdited}
              setIsFilter={setIsFilter}
              setIsLoadingSubsystem={setIsLoadingSubsystem}
              setSubsystems={setSubsystems}
            />
          )}
          {classValue !== 'custom_groups' && (
            <ExporterSubsystemForm
              form={form}
              isSubsystemDisabled={isSubsystemDisabled}
              isLoadingSubsystem={isLoadingSubsystem}
              subsystems={subsystems}
            />
          )}
        </Card>
        {isRuleVisible && (
          <Card className='xm-exporter-card-notop-styles'>
            <Divider className='xm-exporter-divider' titlePlacement='left'>
              <span className='xm-exporter-divider-title'>Items</span>
            </Divider>
            {isRuleVisible && (
              <>
                <XmRule
                  cls={classValue}
                  hw_type={hwTypeValueFromHWT}
                  subsystem={subsystemValue}
                  mountPoint={['rule']}
                />
                <XmPreviewRuleForm />
              </>
            )}
          </Card>
        )}
        {!(typeValue === EXPORT_TYPE.mapping || typeValue === EXPORT_TYPE.configuration) && (
          <>
            <Card className='xm-exporter-card-notop'>
              <Divider className='xm-exporter-divider' titlePlacement='left'>
                <span className='xm-exporter-divider-title'>Metrics:&nbsp;&nbsp;</span>
              </Divider>
              <ExporterMetricForm
                form={form}
                metricPath={metricPath}
                metric={metric}
                isMetricsDisabled={isMetricsDisabled}
                isLoadingMetric={isLoadingMetric}
                setIsFormEdited={setIsFormEdited}
              />
            </Card>
            <Card className='xm-exporter-card-notop'>
              <Divider className='xm-exporter-divider' titlePlacement='left'>
                <span className='xm-exporter-divider-title'>
                  Filter:&nbsp;&nbsp;
                  <Checkbox
                    onChange={(e) => {
                      setIsFormEdited(true);
                      setIsFilter(e.target.checked);
                    }}
                    checked={isFilter}
                    disabled={readonly || !metricValue?.length}
                  />
                </span>
              </Divider>
              <ExporterMetricSelectForm
                form={form}
                metric={metric}
                metricValue={metricValue}
                isFilter={isFilter}
                metricFilterOptions={metricFilterOptions}
              />
              <ExporterOperatorForm isFilter={isFilter} setIsFormEdited={setIsFormEdited} />
              <ExporterFilterValueForm isFilter={isFilter} setIsFormEdited={setIsFormEdited} />
              <ExporterFilterAllValue
                isFilter={isFilter}
                isMetricAnyValue={isMetricAnyValue}
                setIsFormEdited={setIsFormEdited}
              />
            </Card>
            <Card className='xm-exporter-card-notop'>
              <Divider className='xm-exporter-divider' titlePlacement='left'>
                <span className='xm-exporter-divider-title'>Values:&nbsp;&nbsp;</span>
              </Divider>
              <ExporterValuesForm
                valuesPath={valuesPath}
                isMetricsDisabled={isMetricsDisabled}
                setIsFormEdited={setIsFormEdited}
              />
              {(valuesType === 'all' || !valuesType) && (
                <ExporterGranularityForm
                  granularityPath={granularityPath}
                  isMetricsDisabled={isMetricsDisabled}
                  setIsFormEdited={setIsFormEdited}
                  granularityValue={granularityValue}
                  dateRange={dateRange}
                  form={form}
                  dataRecurrence={dataRecurrence}
                  is5minOnly={classValue === 'storage' || classValue === 'san' || classValue === 'custom_groups' || limit5minIntervals?.includes(hwTypeValue)}
                />
              )}
            </Card>
            <Card className='xm-exporter-card-range-notop'>
              <Divider className='xm-exporter-divider' titlePlacement='left'>
                <ExporterRecurrenceForm
                  isRecurrence={isRecurrence}
                  handleRecurrence={handleRecurrence}
                />
              </Divider>

              <ExporterRecurrenceBtnForm
                isRecurrence={isRecurrence}
                intervalText={intervalText}
                setIsFormEdited={setIsFormEdited}
                setIsModalRecurrence={setIsModalRecurrence}
              />
              <ExporterIntervalForm
                isRecurrence={isRecurrence}
                rangeValues={rangeValues}
                setIsFormEdited={setIsFormEdited}
              />
              <ContextRecurrenceModalExporter.Provider
                value={{ dataRecurrence, setDataRecurrence }}
              >
                {isRecurrence && (
                  <ExporterRecurrence
                    setIsRecurrence={setIsRecurrence}
                    rrulesData={rrulesData}
                    setRrulesData={setRrulesData}
                    isDisableSelect={isDisableSelect}
                    setIsDisableSelect={setIsDisableSelect}
                    dataTableRecurrence={dataTableRecurrence}
                    isModalRecurrence={isModalRecurrence}
                    setIsModalRecurrence={setIsModalRecurrence}
                    intervalText={intervalText}
                    setIntervalText={setIntervalText}
                    setDataTableRecurrence={setDataTableRecurrence}
                    isRecurrentDisabled={isRecurrentDisabled}
                  />
                )}
              </ContextRecurrenceModalExporter.Provider>

              <ExporterSaveModuleForm
                form={form}
                sendToMail={sendToMail}
                setIsFormEdited={setIsFormEdited}
                setSendToMail={setSendToMail}
                isRecurrence={isRecurrence}
              />
            </Card>
          </>
        )}
        {isProperties && (
          <Card className='xm-exporter-card-notop'>
            <ExporterPropertiesForm
              isLoadingProperties={isLoadingProperties}
              isPropertiesDisabled={isPropertiesDisabled}
              optionsProperties={optionsProperties}
              propertiesPath={propertiesPath}
            />
          </Card>
        )}
        {isDataPickerVisible && (
          <Card className='xm-exporter-card-notop'>
            <ExporterRangeForm setIsFormEdited={setIsFormEdited} />
          </Card>
        )}
        {isMappingConfig && (
          <Card className='xm-exporter-card-range-notop'>
            <Divider className='xm-exporter-divider' titlePlacement='left'>
              <ExporterRecurrenceForm
                isRecurrence={isRecurrence}
                handleRecurrence={handleRecurrence}
              />
            </Divider>
            <ExporterRecurrenceBtnForm
              isRecurrence={isRecurrence}
              intervalText={intervalText}
              setIsFormEdited={setIsFormEdited}
              setIsModalRecurrence={setIsModalRecurrence}
            />
            <ContextRecurrenceModalExporter.Provider value={{ dataRecurrence, setDataRecurrence }}>
              {isRecurrence && (
                <ExporterRecurrence
                  setIsRecurrence={setIsRecurrence}
                  rrulesData={rrulesData}
                  setRrulesData={setRrulesData}
                  isDisableSelect={isDisableSelect}
                  setIsDisableSelect={setIsDisableSelect}
                  dataTableRecurrence={dataTableRecurrence}
                  isModalRecurrence={isModalRecurrence}
                  setIsModalRecurrence={setIsModalRecurrence}
                  intervalText={intervalText}
                  setIntervalText={setIntervalText}
                  setDataTableRecurrence={setDataTableRecurrence}
                  isRecurrentDisabled={isRecurrentDisabled}
                />
              )}
            </ContextRecurrenceModalExporter.Provider>

            <ExporterSaveModuleForm
              form={form}
              sendToMail={sendToMail}
              setIsFormEdited={setIsFormEdited}
              setSendToMail={setSendToMail}
              isRecurrence={isRecurrence}
            />
          </Card>
        )}
        <ExporterButtonsForm
          isEditForm={isEditForm}
          onReset={onReset}
          handleBtnBack={handleBtnBack}
        />
      </Form>
    </Spin>
  );
};

export default ExporterForm;
