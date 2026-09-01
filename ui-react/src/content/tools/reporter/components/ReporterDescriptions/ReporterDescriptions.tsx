import { REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import {
  Class,
  CustomTableResponseDTO,
  CustomTablesConfigurationRequest,
  ItemGroupConfigurationRequest,
  ItemGroupMetricRequest,
  MetricsResponseDTO,
  PropsResponseDTO,
} from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Device } from '@dto/storageGroups.dto';
import { DateUtil } from '@dto/util/DateUtil';
import { Descriptions, Spin, Tooltip } from 'antd';
import { AxiosError, AxiosResponse } from 'axios';
import { FC, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { getItemsFormAPI, getReportCustomGroupAPI } from '../../api/ReporterAPI';
import { FormContext } from '../../context/contextReporter';
import { returnHwTypeLabelFromArray, returnSubsystemLabelFromArray } from '../../helpers/functions';
import {
  FORMAT_ITEMS_LABEL,
  RANGE_ITEMS_LABEL,
  REPORTS_API,
  TYPE_ITEMS_LABEL,
  orderByOptionsForTop,
} from '../../interface/constants';
import { DataItemsDscr, IValue, OptionsSubsystem } from '../../interface/iReporterItemsModal';
import './ReporterDescriptions.less';

interface Props {
  objectDscr: DataItemsDscr;
}

const croppingString = (str: string) =>
  str?.length > 55 ? str.substring(0, 25) + ' ... ' + str.substring(str.length - 25) : str;

const logApiError = (error: unknown) => {
  const axiosError = error as AxiosError<BasicResponseDTO>;
  console.error(axiosError);
  Log.error(axiosError.response?.data?.message ?? 'Request failed', axiosError);
};

const returnLabelFromArray = (array: IValue[], str: string) =>
  str && array.find((element) => element.value === str)?.label;

const returnClassLabelFromArray = (array: Class[], str: string) =>
  str &&
  [{ label: 'Custom Group', class: REPORT_ITEM_TYPE.custom_group }, ...array].find(
    (element) => element.class === str
  )?.label;

const returnDeviceLabelFromArray = (array: Device[], str: string) =>
  str && array.find((element) => element.item_id === str)?.label;

const DescriptionContainer: FC<{ label: string; children: ReactNode; }> = ({ label, children }) => (
  <Descriptions.Item label={label}>
    <div className='xm-reporter-table-items-container'>
      <span className='xm-reporter-table-items-dscr'>{children}</span>
    </div>
  </Descriptions.Item>
);

// Not an antd <Table>: under antd6 scroll.y collapses the width-less column, rendering empty.
const ScrollValueList: FC<{ values: string[]; }> = ({ values }) => (
  <div className='xm-reporter-table-items-scroll'>
    {values.map((value, index) => (
      <div key={index} className='xm-reporter-table-items-container'>
        <Tooltip title={value}>
          <span className='xm-reporter-table-items-dscr'>{croppingString(value)}</span>
        </Tooltip>
      </div>
    ))}
  </div>
);

const ReporterDescriptions: FC<Props> = ({
  objectDscr: {
    format,
    type,
    hw_type,
    subsystem,
    custom_group_id,
    parents,
    items,
    item_ids,
    regex,
    tags,
    class: classProp,
    data: {
      parent,
      metrics,
      order_by,
      properties_key,
      interval,
      text,
      time_range,
      maxItems,
      tablename,
      statuses,
      ignore_reason,
    },
  },
}) => {
  const { optionsClass, optionsDevice, optionsHWType, fetchSubsystems } = useContext(FormContext);

  const [isLoading, setIsLoading] = useState(false);
  const [optionsSubsystem, setOptionsSubsystem] = useState<OptionsSubsystem[]>([]);
  const [metricsLabels, setMetricsLabels] = useState<string[]>([]);
  const [customGroupLabel, setCustomGroupLabel] = useState<string>();
  const [tablenameLabel, setTablenameLabel] = useState<string>();
  const [propertiesLabel, setPropertiesLabel] = useState<string[]>([]);

  const pending = useRef(0);
  const beginLoad = useCallback(() => {
    pending.current += 1;
    setIsLoading(true);
  }, []);
  const finishLoad = useCallback(() => {
    pending.current = Math.max(0, pending.current - 1);
    if (!pending.current) setIsLoading(false);
  }, []);

  useEffect(() => {
    const getSubsystemOptions = async () => {
      beginLoad();
      try {
        setOptionsSubsystem(await fetchSubsystems(classProp, hw_type, type));
      } finally {
        finishLoad();
      }
    };
    void getSubsystemOptions();
  }, [classProp, hw_type, type, fetchSubsystems, beginLoad, finishLoad]);

  useEffect(() => {
    if (!metrics) return;
    const getMetricOptions = async () => {
      beginLoad();
      const tmpArray: string[] = [];
      try {
        let response: AxiosResponse<MetricsResponseDTO, unknown>;
        if (hw_type) {
          response = await getItemsFormAPI<MetricsResponseDTO>(
            `${REPORTS_API.HW_TYPES}/${hw_type}/subsystems/${subsystem}/metrics`
          );
        } else if (custom_group_id) {
          response = await getItemsFormAPI<MetricsResponseDTO>(
            `/api/custom_group/v1/custom_groups/${custom_group_id}/metrics`
          );
        } else {
          response = await postApi<MetricsResponseDTO>('/api/architecture/v1/metrics', {
            class: classProp,
            subsystem: subsystem,
            regex: ['.*'],
            parents: {},
          });
        }
        if (typeof metrics === 'string') {
          const matched = response.data.data.find((iterator) => iterator.metric === metrics);
          if (matched) {
            tmpArray.push(
              ...(matched.longLabel?.length > 0 ? matched.longLabel : matched.label).split('  ')
            );
          }
        } else {
          for (const iterator of response.data.data) {
            if (metrics.includes(iterator.metric)) {
              tmpArray.push(iterator.longLabel?.length > 0 ? iterator.longLabel : iterator.label);
            }
          }
        }
        setMetricsLabels(
          tmpArray.length ? tmpArray : typeof metrics === 'string' ? [metrics] : [...metrics]
        );
      } catch (error) {
        logApiError(error);
      } finally {
        finishLoad();
      }
    };
    void getMetricOptions();
  }, [metrics, hw_type, subsystem, custom_group_id, classProp, beginLoad, finishLoad]);

  useEffect(() => {
    if (!custom_group_id) return;
    const getReportCustomGroup = async () => {
      beginLoad();
      try {
        const { data } = (await getReportCustomGroupAPI()).data;
        setCustomGroupLabel(data.find((obj) => obj.custom_group_id === custom_group_id)?.label);
      } catch (error) {
        logApiError(error);
      } finally {
        finishLoad();
      }
    };
    void getReportCustomGroup();
  }, [custom_group_id, beginLoad, finishLoad]);

  useEffect(() => {
    if (!tablename) return;
    const getTablename = async () => {
      beginLoad();
      try {
        const response = await postApi<CustomTableResponseDTO, CustomTablesConfigurationRequest>(
          '/api/configuration/v1/customtables',
          { class: classProp, hw_type: hw_type, subsystem: subsystem }
        );
        setTablenameLabel(response.data.data.find((obj) => obj.table === tablename)?.label);
      } catch (error) {
        logApiError(error);
      } finally {
        finishLoad();
      }
    };
    void getTablename();
  }, [tablename, classProp, hw_type, subsystem, beginLoad, finishLoad]);

  useEffect(() => {
    if (!properties_key) return;
    const getPropertiesOptions = async () => {
      beginLoad();
      try {
        let response: AxiosResponse<PropsResponseDTO, unknown>;
        if (type === REPORT_ITEM_TYPE.custom_table) {
          response = await postApi<
            PropsResponseDTO,
            { class: string; hw_type: string; subsystem: string; }
          >(`/api/configuration/v1/customtables/${tablename}/properties`, {
            class: classProp,
            hw_type: hw_type,
            subsystem: subsystem,
          });
        } else {
          const tmpRules: ItemGroupMetricRequest = {
            class: classProp,
            hw_type: hw_type,
            subsystem: subsystem,
            item_ids: item_ids,
            regex: regex,
            tags: tags?.map((obj) => obj.tag_id),
            parents: parents,
          };
          response = await postApi<PropsResponseDTO, ItemGroupConfigurationRequest>(
            '/api/configuration/v1/props',
            tmpRules
          );
        }
        setPropertiesLabel(
          response.data.data
            .filter((obj) => properties_key.includes(obj.property_name))
            .map((obj) => obj.label)
        );
      } catch (error) {
        logApiError(error);
      } finally {
        finishLoad();
      }
    };
    void getPropertiesOptions();
  }, [properties_key, type, tablename, classProp, hw_type, subsystem, item_ids, regex, tags, parents, beginLoad, finishLoad]);

  return (
    <Spin spinning={isLoading}>
      <Descriptions className='xm-reporter-items-descr' column={1} size='small' bordered>
        <DescriptionContainer label='Format'>{FORMAT_ITEMS_LABEL[format]}</DescriptionContainer>
        {!text && (
          <DescriptionContainer label='Type'>{TYPE_ITEMS_LABEL[type]}</DescriptionContainer>
        )}
        {classProp && (
          <DescriptionContainer label='Device class'>
            {returnClassLabelFromArray(optionsClass, classProp)}
          </DescriptionContainer>
        )}
        {parent && (
          <DescriptionContainer label='Device'>
            {returnDeviceLabelFromArray(optionsDevice, parent)}
          </DescriptionContainer>
        )}
        {customGroupLabel && (
          <DescriptionContainer label='Custom group'>{customGroupLabel}</DescriptionContainer>
        )}
        {hw_type && (
          <DescriptionContainer label='HW type'>
            {returnHwTypeLabelFromArray(optionsHWType, hw_type)}
          </DescriptionContainer>
        )}
        {subsystem && (
          <DescriptionContainer label='Subsystem'>
            {returnSubsystemLabelFromArray(optionsSubsystem, subsystem)}
          </DescriptionContainer>
        )}
        {metrics?.length && type !== REPORT_ITEM_TYPE.health_status && (
          <Descriptions.Item label={`Metric (${metrics.length})`}>
            {metricsLabels.length > 0 && <ScrollValueList values={metricsLabels} />}
          </Descriptions.Item>
        )}
        {order_by && (
          <DescriptionContainer label={type === REPORT_ITEM_TYPE.metric ? 'Value' : 'Order by'}>
            {returnLabelFromArray(orderByOptionsForTop, order_by)}
          </DescriptionContainer>
        )}
        {parents?.regex?.length > 0 && (
          <Descriptions.Item label={`Regex Parents (${parents.regex.length})`}>
            <ScrollValueList
              values={parents.regex.map((str) => `${str.subsystem}:  " ${str.regex} "`)}
            />
          </Descriptions.Item>
        )}
        {parents?.items?.length > 0 && (
          <Descriptions.Item label={`Parents (${parents.items.length})`}>
            <ScrollValueList values={parents.items.map((str) => str.label)} />
          </Descriptions.Item>
        )}
        {!items?.length && regex?.length && (
          <DescriptionContainer label='Regex Items'>{regex.join(' / ')}</DescriptionContainer>
        )}
        {items?.length > 0 && (
          <Descriptions.Item label={`Items (${items.length})`}>
            <ScrollValueList values={items.map((el) => el?.label ?? el?.item_id ?? '')} />
          </Descriptions.Item>
        )}
        {type === REPORT_ITEM_TYPE.custom_table && tablenameLabel && (
          <Descriptions.Item label='Table name'>{tablenameLabel}</Descriptions.Item>
        )}
        {properties_key && type !== REPORT_ITEM_TYPE.health_status && (
          <Descriptions.Item label={`Properties (${properties_key.length})`}>
            <ScrollValueList values={propertiesLabel} />
          </Descriptions.Item>
        )}
        {interval && type !== REPORT_ITEM_TYPE.health_status && (
          <DescriptionContainer label='Interval'>{RANGE_ITEMS_LABEL[interval]}</DescriptionContainer>
        )}
        {text && type !== REPORT_ITEM_TYPE.health_status && (
          <Descriptions.Item label='Text'>
            <div className='xm-reporter-table-items-container'>
              <Tooltip title={text}>
                <span className='xm-reporter-table-items-dscr'>{text}</span>
              </Tooltip>
            </div>
          </Descriptions.Item>
        )}
        {time_range && (
          <DescriptionContainer label='Range'>{`${DateUtil.getDateISO(
            time_range.date_from
          )} - ${DateUtil.getDateISO(time_range.date_to)}`}</DescriptionContainer>
        )}
        {maxItems !== undefined && (
          <DescriptionContainer label='Max Items'>
            {maxItems === 0 ? 'unlimited' : maxItems}
          </DescriptionContainer>
        )}
        {type === REPORT_ITEM_TYPE.health_status && statuses && (
          <DescriptionContainer label='Statuses'>
            {Array.isArray(statuses)
              ? statuses.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(', ')
              : statuses}
          </DescriptionContainer>
        )}
        {type === REPORT_ITEM_TYPE.health_status && ignore_reason && (
          <DescriptionContainer label='Ignore Reason'>{ignore_reason}</DescriptionContainer>
        )}
      </Descriptions>
    </Spin>
  );
};
export default ReporterDescriptions;
