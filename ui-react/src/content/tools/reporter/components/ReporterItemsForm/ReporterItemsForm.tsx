import {
  REPORT_ITEM_FORMAT,
  REPORT_ITEM_TYPE,
  ReportItemFormat,
  ReportItemType,
} from '@const/reportItem.constants';
import {
  CustomTableDefinition,
  CustomTableResponseDTO,
  CustomTablesConfigurationRequest,
  GroupedMetrics,
  GroupedMetricsResponseDTO,
  IMetric,
  Item,
  ItemGroupConfigurationRequest,
  ItemGroupMetricRequest,
  ItemsResponseDTO,
  MetricsResponseDTO,
  Property,
  PropsResponseDTO,
} from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Form } from 'antd';
import axios, { AxiosError } from 'axios';
import dayjs, { Dayjs } from "dayjs";
import {
  Dispatch,
  FC,
  SetStateAction,
  useContext,
  useEffect,
  useState
} from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { defaultRule } from 'src/component/selectItems/XmRule';
import { EnableItemId, RuleGroup } from 'src/component/selectItems/XmRuleList';
import { postApi } from 'src/util/apiCalls';
import { Log } from '../../../../../service/log.service';
import { UnitHelper, UnitOption } from "../../../../../util/UnitHelper";
import { getItemsFormAPI } from '../../api/ReporterAPI';
import { FormContext, ReporterContext } from '../../context/contextReporter';
import {
  NAMEPATH_ITEMS_FORM,
  OPTIONS_CLASS,
  REPORTS_API,
  styleKeys,
} from '../../interface/constants';
import {
  IMetricsConverted,
  IStyleValue,
  IUpdateReportItem,
  OptionsHwtypes,
  OptionsSubsystem,
  ResponseOptions,
  StyleValue,
} from '../../interface/iReporterItemsModal';
import ReporterItemsButtonsForm from '../ReporterItemsButtonsForm';
import ReporterItemsClassForm from '../ReporterItemsClassForm';
import ReporterItemsCustomGroupForm from '../ReporterItemsCustomGroupForm';
import ReporterItemsCustomTablesForm from '../ReporterItemsCustomTablesForm';
import ReporterItemsCustomTablesPropertiesForm from '../ReporterItemsCustomTablesPropertiesForm';
import ReporterItemsFormatForm from '../ReporterItemsFormatForm';
import ReporterItemsHealthStatusForm from '../ReporterItemsHealthStatusForm';
import ReporterItemsHwTypeForm from '../ReporterItemsHwTypeForm';
import ReporterItemsIntervalSelectForm from '../ReporterItemsIntervalSelectForm';
import ReporterItemsMaxItemsForm from '../ReporterItemsMaxItemsForm';
import ReporterItemsMetricSelectForm from '../ReporterItemsMetricSelectForm';
import ReporterItemsMetricSortForm from '../ReporterItemsMetricSortForm';
import ReporterItemsOrderByForm from '../ReporterItemsOrderByForm';
import ReporterItemsPropertiesForm from '../ReporterItemsPropertiesForm';
import ReporterItemsPropertiesSortForm from '../ReporterItemsPropertiesSortForm';
import ReporterItemsRangeDatePickerForm from '../ReporterItemsRangeDatePickerForm';
import ReporterItemsRangeSwitchForm from '../ReporterItemsRangeSwitchForm';
import ReporterItemsRuleForm from '../ReporterItemsRuleForm';
import ReporterItemsStackedCheckboxForm from '../ReporterItemsStackedCheckboxForm';
import ReporterItemsSubsystemForm from '../ReporterItemsSubsystemForm';
import ReporterItemsSwitchPerItemForm from '../ReporterItemsSwitchPerItemForm';
import ReporterItemsTextForm from '../ReporterItemsTextForm';
import ReporterItemsTypeForm from '../ReporterItemsTypeForm';
import './ReporterItemsForm.less';

const formItemLayout = {
  labelCol: { span: 8 },
  wrapperCol: { span: 15 },
};

interface Props {
  isModalItems: boolean;
  setIsModalItems: Dispatch<SetStateAction<boolean>>;
  dataItem: IUpdateReportItem;
  setDataItem: Dispatch<SetStateAction<IUpdateReportItem>>;
  isNewItem: boolean;
  setIsNewItem: Dispatch<SetStateAction<boolean>>;
}

const ReporterItemsForm: FC<Props> = ({
  isModalItems,
  setIsModalItems,
  dataItem,
  setDataItem,
  isNewItem,
  setIsNewItem,
}) => {
  const { setDataItems, optionsClass, optionsCustomGroup, handleChangeDataItemsSaveReport } =
    useContext(FormContext);
  const { setIsGenerate } = useContext(ReporterContext);

  const [formItems] = Form.useForm<IUpdateReportItem>();

  //Form Listeners Values
  const formatValue = Form.useWatch<ReportItemFormat>(NAMEPATH_ITEMS_FORM.format, formItems);
  const typeValue = Form.useWatch<ReportItemType>(NAMEPATH_ITEMS_FORM.type, formItems);
  const customGroupValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.custom_group_id, formItems);
  const classValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.class, formItems);
  const hwTypeValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.hw_type, formItems);
  const subsystemValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.subsystem, formItems);
  const customTableValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.custom_table, formItems);
  const metricValue = Form.useWatch<string[]>(NAMEPATH_ITEMS_FORM.metrics, formItems);
  const customTablesValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.custom_table, formItems);
  const decorationValue = Form.useWatch<string>(NAMEPATH_ITEMS_FORM.decoration, formItems);
  const ruleValues = Form.useWatch<RuleGroup>(NAMEPATH_ITEMS_FORM.rule, formItems);
  const ruleItem = Form.useWatch<EnableItemId[]>(NAMEPATH_ITEMS_FORM.ruleItems, formItems);
  const ruleRegex = Form.useWatch<string[]>(NAMEPATH_ITEMS_FORM.ruleRegex, formItems);
  const ruleTags = Form.useWatch<string[]>(NAMEPATH_ITEMS_FORM.ruleTags, formItems);

  //STATES OPTIONS
  const [optionsHwtypes, setOptionsHwtypes] = useState<OptionsHwtypes[]>([]);
  const [optionsSubsystem, setOptionsSubsystem] = useState<OptionsSubsystem[]>([]);
  const [itemsOptions, setItemsOptions] = useState<Item[]>();
  const [optionsMetrics, setOptionsMetrics] = useState<IMetric[]>([]);
  const [optionsGroupedMetrics, setOptionsGroupedMetrics] = useState<GroupedMetrics>({});
  const [optionsMetricsConverted, setOptionsMetricsConverted] = useState<IMetricsConverted[]>([]);

  const [optionsCustomTables, setOptionsCustomTables] = useState<CustomTableDefinition[]>([]);
  const [optionsProperties, setOptionsProperties] = useState<UnitOption<Property>[]>([]);
  const [optionsCustomTablesProperties, setOptionsCustomTablesProperties] = useState<Property[]>([]);

  //STATES FONT STYLES
  const [styleValue, setStyleValue] = useState<IStyleValue>({
    fontStyle: 'simple',
    isSimpleStyles: false,
    isCustomStyles: false,
    isBold: false,
    isItalic: false,
    isUnderline: false,
  });

  const [isRange, setIsRange] = useState(false);

  const boldWatch = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.styleBold);
  const italicWatch = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.styleItalics);
  const underlineWatch = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.styleUnderline);

  //STATES LOADERS
  const [isLoadingHWtype, setIsLoadingHWtype] = useState(false);
  const [isLoadingSubsystem, setIsLoadingSubsystem] = useState(false);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
  const [isLoadingProperties, setIsLoadingProperties] = useState(false);
  const [isLoadingCustomTablesData, setIsLoadingCustomTablesData] = useState(false);
  const [isLoadingCustomTablesProperties, setIsLoadingCustomTablesProperties] = useState(false);

  const isHwTypeInvisible =
    classValue === OPTIONS_CLASS.storage ||
    classValue === OPTIONS_CLASS.san ||
    classValue === OPTIONS_CLASS.custom_group;
  const isSubsystemDisabled = !(isHwTypeInvisible || hwTypeValue?.length);
  const isMetricVisible =
    typeValue === REPORT_ITEM_TYPE.metric ||
    typeValue === REPORT_ITEM_TYPE.multi_metric ||
    typeValue === REPORT_ITEM_TYPE.top ||
    typeValue === REPORT_ITEM_TYPE.custom_group;
  const isStackedVisible =
    (formatValue === REPORT_ITEM_FORMAT.graph &&
      (typeValue === REPORT_ITEM_TYPE.metric || typeValue === REPORT_ITEM_TYPE.multi_metric)) ||
    typeValue === REPORT_ITEM_TYPE.custom_group;
  const isRangeOrderVisible =
    formatValue === REPORT_ITEM_FORMAT.table &&
    (typeValue === REPORT_ITEM_TYPE.top ||
      typeValue === REPORT_ITEM_TYPE.metric ||
      typeValue === REPORT_ITEM_TYPE.multi_metric);
  const isRangeVisible =
    (((typeValue === REPORT_ITEM_TYPE.top ||
      typeValue === REPORT_ITEM_TYPE.custom_group ||
      formatValue === REPORT_ITEM_FORMAT.predefined ||
      (formatValue === REPORT_ITEM_FORMAT.graph &&
        (typeValue === REPORT_ITEM_TYPE.metric || typeValue === REPORT_ITEM_TYPE.multi_metric))) &&
      formatValue !== REPORT_ITEM_FORMAT.text) ||
      (formatValue === REPORT_ITEM_FORMAT.table &&
        (typeValue === REPORT_ITEM_TYPE.metric || typeValue === REPORT_ITEM_TYPE.multi_metric))) &&
    !(formatValue === REPORT_ITEM_FORMAT.predefined && typeValue === REPORT_ITEM_TYPE.health_status);
  const isPropertiesVisible =
    formatValue === REPORT_ITEM_FORMAT.table && typeValue === REPORT_ITEM_TYPE.configuration;
  const isPropertiesDisabled =
    Boolean(ruleValues?.regex?.length) ||
    Boolean(ruleValues?.items?.length) ||
    Boolean(ruleValues?.tags?.length);
  const isMetricDisabled =
    isLoadingMetrics ||
    !(ruleItem?.length || ruleRegex?.length || ruleTags?.length || customGroupValue?.length);
  const isRangeDisabled =
    !metricValue?.length && !ruleRegex?.length && !ruleItem?.length && !ruleTags?.length;
  const isSubsystemVisible = classValue !== OPTIONS_CLASS.custom_group;
  const isCustomGroupVisible = classValue === OPTIONS_CLASS.custom_group || !!customGroupValue;
  const isHealthStatusVisible =
    typeValue === REPORT_ITEM_TYPE.health_status &&
    (formatValue === REPORT_ITEM_FORMAT.table || formatValue === REPORT_ITEM_FORMAT.predefined);
  const isPredefinedHealthStatus =
    formatValue === REPORT_ITEM_FORMAT.predefined && typeValue === REPORT_ITEM_TYPE.health_status;
  const isMaxItemsVisible =
    formatValue === REPORT_ITEM_FORMAT.graph || typeValue === REPORT_ITEM_TYPE.overview || typeValue === REPORT_ITEM_TYPE.top;

  useEffect(() => {
    const metricToOptionExporter = (item: IMetric) => ({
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
    setOptionsMetricsConverted(optionsMetrics.map(metricToOptionExporter));
  }, [optionsMetrics]);

  useEffect(() => {
    loadFromRule();
  }, [ruleValues]);

  useEffect(() => {
    let tmpValue: boolean;
    if (typeof boldWatch !== 'boolean') {
      tmpValue = undefined;
    } else {
      tmpValue = !!boldWatch;
    }
    setStyleValue((prevStat) => ({ ...prevStat, isBold: tmpValue }));
  }, [boldWatch]);

  useEffect(() => {
    let tmpValue: boolean;
    if (typeof italicWatch !== 'boolean') {
      tmpValue = undefined;
    } else {
      tmpValue = !!italicWatch;
    }
    setStyleValue((prevStat) => ({ ...prevStat, isItalic: tmpValue }));
  }, [italicWatch]);

  useEffect(() => {
    if (!dataItem?.data) return;

    if (Object.hasOwn(dataItem.data, 'interval')) {
      setIsRange(false);
      return;
    }

    if (Object.hasOwn(dataItem.data, 'time_range')) {
      setIsRange(true);
    }
  }, [dataItem?.data]);

  useEffect(() => {
    let tmpValue: boolean;
    if (typeof underlineWatch !== 'boolean') {
      tmpValue = undefined;
    } else {
      tmpValue = !!underlineWatch;
    }
    setStyleValue((prevStat) => ({ ...prevStat, isUnderline: tmpValue }));
  }, [underlineWatch]);

  useEffect(() => {
    const { fontStyle } = styleValue;
    if (fontStyle === 'simple') {
      setStyleValue((prevStat) => ({
        ...prevStat,
        isCustomStyles: false,
        isSimpleStyles: true,
      }));
    } else if (
      fontStyle === 'h1' ||
      fontStyle === 'h2' ||
      fontStyle === 'h3' ||
      fontStyle === 'h4'
    ) {
      setStyleValue((prevStat) => ({
        ...prevStat,
        isCustomStyles: false,
        isSimpleStyles: false,
      }));
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.style, fontStyle);
    } else if (fontStyle === 'custom') {
      setStyleValue((prevStat) => ({
        ...prevStat,
        isCustomStyles: true,
        isSimpleStyles: false,
      }));
    }
  }, [styleValue.fontStyle, dataItem, isModalItems]);

  useEffect(() => {
    if (dataItem) {
      const tmpRules = {
        items: dataItem?.items,
        regex: dataItem?.regex,
        tags: dataItem?.tags,
        parents: dataItem?.parents,
        exclude: dataItem?.exclude,
      };
      const tmpDataItem: IUpdateReportItem = { ...dataItem };

      if (dataItem?.data) {
        if (dataItem.data?.time_range) {
          const arrayDate: [Dayjs, Dayjs] = [
            dayjs(tmpDataItem?.data?.time_range['date_from']),
            dayjs(tmpDataItem?.data?.time_range['date_to']),
          ];
          formItems.setFieldsValue({
            ...tmpDataItem,
            data: {
              ...tmpDataItem.data,
              time_range: arrayDate,
            },
            rule: tmpRules,
          });
        } else {
          formItems.setFieldsValue({
            ...dataItem,
            rule: tmpRules,
          });
        }

        if ('style' in dataItem.data) {
          const { style } = dataItem.data;

          if (['h1', 'h2', 'h3', 'h4'].includes(style as StyleValue)) {
            setStyleValue((prevStat) => ({
              ...prevStat,
              fontStyle: style as StyleValue,
            }));
            return;
          }
          if (styleKeys.some((key) => key in style)) {
            setStyleValue((prevStat) => ({ ...prevStat, fontStyle: 'custom' }));
            return;
          } else {
            setStyleValue((prevStat) => ({ ...prevStat, fontStyle: 'simple' }));
          }
        } else {
          setStyleValue((prevStat) => ({ ...prevStat, fontStyle: 'simple' }));
        }
      } else {
        formItems.setFieldsValue({
          ...dataItem,
          rule: tmpRules,
        });
      }
    }
  }, [dataItem]);

  // Loading Subsystem options
  const setTypeValueForSubsystem = () => {
    if (formatValue === REPORT_ITEM_FORMAT.graph) {
      return 'performance';
    }
    if (formatValue === REPORT_ITEM_FORMAT.table) {
      if (typeValue === REPORT_ITEM_TYPE.metric) {
        return 'performance';
      }
      if (typeValue === REPORT_ITEM_TYPE.custom_table) {
        return 'customTable';
      }
      if (typeValue === REPORT_ITEM_TYPE.health_status) {
        return 'healthStatus';
      }
      if (typeValue === REPORT_ITEM_TYPE.top) {
        return 'timeseries';
      }
    }
    if (formatValue === REPORT_ITEM_FORMAT.predefined) {
      return 'overview';
    }
    return typeValue;
  };

  useEffect(() => {
    async function fetchSubsystemOptions() {
      setIsLoadingSubsystem(true);
      try {
        const type = setTypeValueForSubsystem();
        const URL =
          classValue === OPTIONS_CLASS.storage || classValue === OPTIONS_CLASS.san
            ? `/api/architecture/v1/subsystems?class=${classValue}&type=${type}&active=true&tool=reporter`
            : `/api/architecture/v1/hw_types/${hwTypeValue}/subsystems?type=${type}&tool=reporter`;
        const response = await getItemsFormAPI<ResponseOptions<OptionsSubsystem>>(URL);
        setOptionsSubsystem(response.data.data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingSubsystem(false);
      }
    }

    if (
      ((classValue === OPTIONS_CLASS.storage || classValue === OPTIONS_CLASS.san) &&
        typeValue &&
        classValue) ||
      (hwTypeValue && typeValue)
    ) {
      void fetchSubsystemOptions();
    }
  }, [typeValue, classValue, hwTypeValue]);

  // Loading HW Types options
  useEffect(() => {
    async function fetchHwtypesOptions() {
      setIsLoadingHWtype(true);
      try {
        const response = await getItemsFormAPI<ResponseOptions<OptionsHwtypes>>(
          `${REPORTS_API.HW_TYPES}?active=true&class=${classValue}&type=${typeValue}`
        );
        setOptionsHwtypes(response.data.data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingHWtype(false);
      }
    }

    if (
      typeValue &&
      classValue &&
      classValue !== OPTIONS_CLASS.storage &&
      classValue !== OPTIONS_CLASS.san &&
      classValue !== OPTIONS_CLASS.custom_group
    ) {
      void fetchHwtypesOptions();
    }
  }, [typeValue, classValue]);

  // Set class for custom_group
  useEffect(() => {
    if (dataItem?.custom_group_id && (classValue === null || classValue === undefined)) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.class, OPTIONS_CLASS.custom_group);
    }
  }, [dataItem?.custom_group_id, classValue, formItems]);

  useEffect(() => {
    async function fetchCustomTableOptions() {
      setIsLoadingCustomTablesData(true);
      try {
        const response = await postApi<CustomTableResponseDTO, CustomTablesConfigurationRequest>(
          '/api/configuration/v1/customtables',
          { class: classValue, hw_type: hwTypeValue, subsystem: subsystemValue }
        );
        const { data } = response.data;
        setOptionsCustomTables(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingCustomTablesData(false);
      }
    }
    if (typeValue === REPORT_ITEM_TYPE.custom_table && subsystemValue) {
      void fetchCustomTableOptions();
    }
  }, [subsystemValue, classValue, hwTypeValue, typeValue]);

  useEffect(() => {
    async function fetchCustomTablePropertiesOptions() {
      setIsLoadingCustomTablesProperties(true);
      try {
        const response = await postApi<PropsResponseDTO, CustomTablesConfigurationRequest>(
          `/api/configuration/v1/customtables/${customTableValue}/properties`,
          { class: classValue, hw_type: hwTypeValue, subsystem: subsystemValue }
        );
        const { data } = response.data;
        setOptionsCustomTablesProperties(data);
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingCustomTablesProperties(false);
      }
    }
    if (typeValue === REPORT_ITEM_TYPE.custom_table && customTableValue) {
      void fetchCustomTablePropertiesOptions();
    }
  }, [customTableValue, classValue, hwTypeValue, subsystemValue, typeValue]);

  useEffect(() => {
    async function fetchMetricPropertiesOptions() {
      try {
        if (isPropertiesVisible && (ruleItem || ruleRegex || ruleTags)) {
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
              tags: ruleValues?.parents?.tags,
            },
            exclude: ruleValues.exclude
              ? {
                ...ruleValues.exclude,
                item_ids: ruleValues.exclude.items?.map((it) => it.item_id),
                tags: ruleValues.exclude.tags?.map((t) => t.tag_id),
              }
              : undefined,
          };
          setIsLoadingProperties(true);
          const propertiesResponse = await postApi<PropsResponseDTO, ItemGroupConfigurationRequest>(
            '/api/configuration/v1/props?type=reporter',
            tmpRules
          );
          const { data } = propertiesResponse.data;
          const mapped = data.map(UnitHelper.property2option);
          setOptionsProperties(mapped);
        }

        if (customGroupValue) {
          setIsLoadingMetrics(true);
          const customMetricsEndpoint = `/api/custom_group/v1/custom_groups/${customGroupValue}/metrics`;
          const customMetricsResponse = await getItemsFormAPI<MetricsResponseDTO>(
            customMetricsEndpoint
          );
          const customMetricsData = customMetricsResponse.data.data;
          setOptionsMetrics(customMetricsData);
        }
      } catch (error) {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingMetrics(false);
        setIsLoadingProperties(false);
      }
    }

    if (isPropertiesVisible || customGroupValue) {
      void fetchMetricPropertiesOptions();
    }

    if (ruleItem) {
      const getItemOptions = async () => {
        try {
          const response = await axios.get<ItemsResponseDTO>(
            `/api/architecture/v1/items?class=${classValue}&subsystem=${subsystemValue}&withDeleted=true`
          );
          setItemsOptions(response.data.data);
        } catch (error) {
          const axiosError = error as AxiosError<BasicResponseDTO>;
          console.error(axiosError);
          Log.error(axiosError.response.data.message, axiosError);
        }
      };

      if (classValue && subsystemValue) {
        void getItemOptions();
      }
    }
  }, [isPropertiesVisible, customGroupValue, ruleValues]);

  function loadFromRule() {
    if (ruleValues === undefined) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.rule, defaultRule);
      return;
    }
    const getMetrics = async (data: ItemGroupMetricRequest) => {
      try {
        if (typeValue === REPORT_ITEM_TYPE.multi_metric) {
          setIsLoadingMetrics(true);
          const response = await postApi<GroupedMetricsResponseDTO, ItemGroupMetricRequest>(
            '/api/architecture/v1/grouped_metrics?type=reporter',
            data
          );
          const { data: groupedMetrics } = response.data;
          setOptionsGroupedMetrics(groupedMetrics);
        }
        if (typeValue === REPORT_ITEM_TYPE.metric || typeValue === REPORT_ITEM_TYPE.configuration || typeValue === REPORT_ITEM_TYPE.top) {
          setIsLoadingMetrics(true);
          const response = await postApi<MetricsResponseDTO, ItemGroupMetricRequest>(
            '/api/architecture/v1/metrics?type=reporter',
            data
          );
          const { data: metricsData } = response.data;
          setOptionsMetrics(metricsData);
        }
      } catch (error) {
        setOptionsGroupedMetrics({});
        setOptionsMetrics([]);
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      } finally {
        setIsLoadingMetrics(false);
      }
    };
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
        tags: ruleValues?.parents?.tags,
      },
      exclude: ruleValues.exclude
        ? {
          ...ruleValues.exclude,
          item_ids: ruleValues.exclude.items?.map((it) => it.item_id),
          tags: ruleValues.exclude.tags?.map((t) => t.tag_id),
        }
        : undefined,
    };
    if (ruleValues?.items?.length || ruleValues?.regex?.length || ruleValues?.tags?.length) {
      void getMetrics(tmpRules);
    }
  }

  const prepareReportItem = (
    rule: IUpdateReportItem['rule'],
    tmpRest: Omit<IUpdateReportItem, 'rule'>
  ): IUpdateReportItem => {
    const ruleItemsId = rule?.items?.map((obj) => obj.item_id);

    return {
      ...tmpRest,
      item_ids: rule?.items?.filter((obj) => !obj.disabled).map((obj) => obj.item_id),
      items: rule?.items
        ? itemsOptions.filter((obj) => ruleItemsId.includes(obj.item_id))
        : undefined,
      parents: rule?.parents
        ? {
          intersection: rule.parents.intersection,
          item_ids: rule.parents.items?.map(obj => obj.item_id),
          items: rule.parents.items,
          regex: rule.parents.regex,
          tags: rule.parents.tags,
        }
        : null,
      regex: rule?.regex,
      tags: rule?.tags as any,
      exclude: rule?.exclude as any,
    };
  };

  const handleOk = () => {
    setIsModalItems(false);
    setDataItem(null);
    setIsNewItem(false);
    setStyleValue((prevStat) => ({
      ...prevStat,
      fontStyle: 'simple',
      isCustomStyles: false,
    }));
    setIsRange(false);
    formItems.setFieldsValue({
      format: undefined,
      type: undefined,
      custom_group_id: undefined,
      class: undefined,
      hw_type: undefined,
      subsystem: undefined,
      rule: defaultRule,
      data: undefined,
    });
    formItems.resetFields();
  };
  const onFinish = (values: IUpdateReportItem) => {
    const { rule, ...rest } = values;
    let tmpRest = { ...rest };

    if (rest?.data?.time_range) {
      tmpRest = {
        ...tmpRest,
        data: {
          ...tmpRest.data,
          time_range: {
            date_from: tmpRest.data.time_range[0],
            date_to: tmpRest.data.time_range[1],
          },
        },
      };
    }

    if (Object.hasOwn(tmpRest, NAMEPATH_ITEMS_FORM.custom_group_id)) {
      delete tmpRest.class;
    }

    if (isNewItem) {
      setDataItems((state) => {
        const newItem: IUpdateReportItem = {
          ...prepareReportItem(rule, tmpRest),
          id: Date.now() + Math.random() + '',
          item_index: !state?.length ? 0 : state.length,
        };
        const tmp = [...state, newItem];

        handleChangeDataItemsSaveReport(tmp);
        return tmp;
      });
      handleOk();
      setIsGenerate(true);
      return;
    }

    setDataItems((state) => {
      const tmp = state.map((obj, indx) => {
        if (obj.id !== dataItem?.id) return obj;
        return {
          ...prepareReportItem(rule, tmpRest),
          id: dataItem.id,
          item_index: !state?.length ? 0 : indx,
        };
      });

      handleChangeDataItemsSaveReport(tmp);
      return tmp;
    });

    handleOk();
    setIsGenerate(true);
  };

  const handleValuesChange = (changedValues: IUpdateReportItem) => {
    const isRuleChanged = Object.prototype.hasOwnProperty.call(changedValues, 'rule');
    if (isRuleChanged) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.metrics, undefined);
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.propertiesKey, undefined);
    }
  };

  return (
    <XmModal
      title='Reporter items selection'
      open={isModalItems}
      onOk={() => formItems.submit()}
      onCancel={handleOk}
      footer={null}
      style={{ width: '444px' }}
      mask={XmModal.MASK_NOT_CLOSABLE}
    >
      <Form
        form={formItems}
        onFinish={onFinish}
        onValuesChange={handleValuesChange}
        layout='horizontal'
        autoComplete='off'
        {...formItemLayout}
      >
        <ReporterItemsFormatForm formItems={formItems} setIsRange={setIsRange} />
        {formatValue !== REPORT_ITEM_FORMAT.text && (
          <ReporterItemsTypeForm formatValue={formatValue} formItems={formItems} />
        )}
        {formatValue !== REPORT_ITEM_FORMAT.text && !isPredefinedHealthStatus && (
          <>
            <ReporterItemsClassForm
              formItems={formItems}
              optionsClass={optionsClass}
              formatValue={formatValue}
              typeValue={typeValue}
            />
            {!isHwTypeInvisible && (
              <ReporterItemsHwTypeForm
                classValue={classValue}
                formItems={formItems}
                isLoadingHWtype={isLoadingHWtype}
                optionsHwtypes={optionsHwtypes}
                typeValue={typeValue}
              />
            )}
          </>
        )}
        {formatValue !== REPORT_ITEM_FORMAT.text && !isPredefinedHealthStatus && (
          <>
            {isSubsystemVisible && (
              <ReporterItemsSubsystemForm
                classValue={classValue}
                formItems={formItems}
                hwTypeValue={hwTypeValue}
                isLoadingSubsystem={isLoadingSubsystem}
                isSubsystemDisabled={isSubsystemDisabled}
                optionsSubsystem={optionsSubsystem}
                typeValue={typeValue}
              />
            )}
            {isCustomGroupVisible && (
              <ReporterItemsCustomGroupForm
                formItems={formItems}
                optionsCustomGroup={optionsCustomGroup}
              />
            )}
            {classValue !== OPTIONS_CLASS.custom_group && (
              <ReporterItemsRuleForm classValue={classValue} formItems={formItems} />
            )}
            {isMetricVisible && (
              <>
                <ReporterItemsMetricSelectForm
                  optionsGroupedMetrics={optionsGroupedMetrics}
                  isMetricDisabled={isMetricDisabled}
                  isLoadingMetrics={isLoadingMetrics}
                  optionsMetricsConverted={optionsMetricsConverted}
                  formItems={formItems}
                />
                {typeValue !== REPORT_ITEM_TYPE.top && formatValue !== REPORT_ITEM_FORMAT.graph && (
                  <ReporterItemsMetricSortForm
                    optionsGroupedMetrics={optionsGroupedMetrics}
                    optionsMetricsConverted={optionsMetricsConverted}
                    isLoadingMetrics={isLoadingMetrics}
                    formItems={formItems}
                  />
                )}
              </>
            )}
            {isPropertiesVisible && (
              <>
                <ReporterItemsSwitchPerItemForm formItems={formItems} />
                <ReporterItemsPropertiesForm
                  formItems={formItems}
                  isLoadingProperties={isLoadingProperties}
                  isPropertiesDisabled={isPropertiesDisabled}
                  optionsProperties={optionsProperties}
                />
                <ReporterItemsPropertiesSortForm
                  optionsProperties={optionsProperties}
                  formItems={formItems}
                  isLoadingProperties={isLoadingProperties}
                />
              </>
            )}
          </>
        )}
        {typeValue === REPORT_ITEM_TYPE.custom_table && (
          <>
            <ReporterItemsCustomTablesForm
              subsystemValue={subsystemValue}
              formItems={formItems}
              optionsCustomTables={optionsCustomTables}
              isLoadingCustomTablesData={isLoadingCustomTablesData}
            />
            <ReporterItemsCustomTablesPropertiesForm
              formItems={formItems}
              customTablesValue={customTablesValue}
              optionsCustomTablesProperties={optionsCustomTablesProperties}
              isLoadingCustomTablesProperties={isLoadingCustomTablesProperties}
            />
            <ReporterItemsPropertiesSortForm
              optionsProperties={optionsCustomTablesProperties}
              formItems={formItems}
              isLoadingProperties={isLoadingProperties}
            />
          </>
        )}
        {isHealthStatusVisible && <ReporterItemsHealthStatusForm></ReporterItemsHealthStatusForm>}
        {isRangeOrderVisible && <ReporterItemsOrderByForm typeValue={typeValue} />}
        {isRangeVisible && (
          <ReporterItemsRangeSwitchForm isRange={isRange} setIsRange={setIsRange} />
        )}
        {isRangeVisible && !isRange && (
          <ReporterItemsIntervalSelectForm isRangeDisabled={isRangeDisabled} />
        )}
        {isRangeVisible && isRange && (
          <ReporterItemsRangeDatePickerForm isRangeDisabled={isRangeDisabled} />
        )}
        {formatValue === REPORT_ITEM_FORMAT.text && (
          <ReporterItemsTextForm
            dataItem={dataItem}
            decorationValue={decorationValue}
            formItems={formItems}
            styleValue={styleValue}
            setStyleValue={setStyleValue}
          />
        )}
        {isStackedVisible && <ReporterItemsStackedCheckboxForm />}
        {isMaxItemsVisible && <ReporterItemsMaxItemsForm />}
        <ReporterItemsButtonsForm handleOk={handleOk} />
      </Form>
    </XmModal>
  );
};

export default ReporterItemsForm;
