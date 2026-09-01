import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import { MetricsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tooltip } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { Log } from 'src/service/log.service';
import { postApi } from 'src/util/apiCalls';
import { getItemsFormAPI } from '../api/ReporterAPI';
import { FormContext } from '../context/contextReporter';
import {
  returnCustomGroupLabelFromArray,
  returnHwTypeLabelFromArray,
  returnSubsystemLabelFromArray,
} from '../helpers/functions';
import { TYPE_ITEMS_LABEL } from '../interface/constants';
import {
  IUpdateReportItem,
  OptionsMetrics,
  OptionsSubsystem,
  ResponseOptions,
} from '../interface/iReporterItemsModal';

interface Props {
  obj: IUpdateReportItem;
}

const ReporterItemsContent: FC<Props> = ({
  obj: {
    format,
    type,
    class: classValue,
    hw_type,
    subsystem,
    custom_group_id,
    data = {} as IUpdateReportItem['data'],
  },
}) => {
  const { metrics, text, statuses } = data;
  const { optionsHWType, optionsCustomGroup, optionsClass, fetchSubsystems } = useContext(FormContext);

  const [metricsValue, setMetricsValue] = useState<string[]>([]);
  const [metricLabels, setMetricLabels] = useState<string[]>([]);

  const [optionsSubsystem, setOptionsSubsystem] = useState<OptionsSubsystem[]>([]);

  useEffect(() => {
    if (metrics && Array.isArray(metrics)) {
      setMetricsValue(metrics);
    }
  }, [metrics]);

  const getSubsystemOptions = async () => {
    if (!subsystem) return;
    const data = await fetchSubsystems(classValue, hw_type, type);
    setOptionsSubsystem(data);
  };

  useEffect(() => {
    void getSubsystemOptions();
  }, [subsystem]);

  useEffect(() => {
    if (metricsValue?.length) {
      setMetricLabels([]);
      void returnMetricLabelArray(classValue, hw_type, subsystem, metricsValue);
    }
    if (custom_group_id && metricsValue) {
      setMetricLabels([]);
      void returnMetricLabelArrayByCustomIds(custom_group_id, metricsValue);
    }
    if (
      format === REPORT_ITEM_FORMAT.graph &&
      classValue !== REPORT_ITEM_TYPE.custom_group &&
      type === REPORT_ITEM_TYPE.metric &&
      !hw_type &&
      subsystem &&
      metricsValue
    ) {
      setMetricLabels([]);
      void returnMetricLabelArrayBySubsystem();
    }
  }, [metricsValue, custom_group_id, metricsValue]);

  const returnMetricLabelArray = async (
    classValue: string,
    hw_type: string,
    subsystem: string,
    metricArray: string[]
  ) => {
    await postApi<MetricsResponseDTO>('/api/architecture/v1/metrics', {
      class: classValue,
      hw_type: hw_type,
      subsystem: subsystem,
      regex: ['.*'],
      parents: {},
    })
      .then((response) => {
        const { data } = response.data;
        setMetricLabels(
          data.filter(({ metric }) => metricArray.includes(metric)).map((obj) => obj.label)
        );
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      });
  };

  const returnMetricLabelArrayBySubsystem = async () => {
    try {
      const response = await postApi<MetricsResponseDTO>('/api/architecture/v1/metrics', {
        class: classValue,
        subsystem: subsystem,
        regex: ['.*'],
        parents: {},
      });
      const { data } = response.data;
      setMetricLabels(
        data.filter(({ metric }) => metricsValue.includes(metric)).map((obj) => obj.label)
      );
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(axiosError.response.data.message, axiosError);
    }
  };

  const returnMetricLabelArrayByCustomIds = async (
    customGroupValue: string,
    metricArray: string[]
  ) => {
    const customMetricsEndpoint = `/api/custom_group/v1/custom_groups/${customGroupValue}/metrics`;
    await getItemsFormAPI<ResponseOptions<OptionsMetrics>>(customMetricsEndpoint)
      .then((response) => {
        const { data } = response.data;
        setMetricLabels(
          data.filter(({ metric }) => metricArray.includes(metric)).map((obj) => obj.label)
        );
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>;
        console.error(axiosError);
        Log.error(axiosError.response.data.message, axiosError);
      });
  };

  return (
    <Tooltip
      title={[
        format === 'text' ? text : TYPE_ITEMS_LABEL[type],
        classValue ? optionsClass.find((obj) => obj?.class === classValue)?.label : null,
        custom_group_id ? returnCustomGroupLabelFromArray(optionsCustomGroup, custom_group_id) : null,
        hw_type && optionsHWType?.length > 0 ? returnHwTypeLabelFromArray(optionsHWType, hw_type) : null,
        subsystem && optionsSubsystem?.length > 0 ? returnSubsystemLabelFromArray(optionsSubsystem, subsystem) : null,
        ...(metricLabels?.length ? metricLabels : []),
        ...(type === REPORT_ITEM_TYPE.health_status && statuses?.length ? [`Statuses: ${statuses.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(', ')}`] : [])
      ].filter(Boolean).join(', ')}
    >
      <div className='xm-reporter-table-items-container'>
        <span className='xm-reporter-table-items-dscr'>{`${format === REPORT_ITEM_FORMAT.text
          ? text
          : TYPE_ITEMS_LABEL[type]
          }
          ${custom_group_id
            ? ', Custom Group, ' +
            returnCustomGroupLabelFromArray(optionsCustomGroup, custom_group_id)
            : ''
          }
          ${classValue ? ', ' + optionsClass.find((obj) => obj?.class === classValue)?.label : ''}
          ${hw_type && optionsHWType?.length > 0
            ? ', ' + returnHwTypeLabelFromArray(optionsHWType, hw_type)
            : ''
          }
          ${subsystem && optionsSubsystem?.length > 0
            ? ', ' + returnSubsystemLabelFromArray(optionsSubsystem, subsystem)
            : ''
          }
                ${metricLabels?.length ? ', ' + metricLabels.join(', ') : ''}
                ${type === REPORT_ITEM_TYPE.health_status && statuses?.length ? ', Statuses: ' + statuses.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(', ') : ''}
                `}</span>
      </div>
    </Tooltip>
  );
};

export default ReporterItemsContent;
