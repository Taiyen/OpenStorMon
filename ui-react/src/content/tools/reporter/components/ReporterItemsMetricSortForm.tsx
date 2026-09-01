import { REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import { GroupedMetrics } from '@dto/architecture.dto';
import { Form, FormInstance } from 'antd';
import { FC, useMemo } from 'react';
import { NAMEPATH_ITEMS_FORM } from '../interface/constants';
import { IMetricsConverted, IUpdateReportItem } from '../interface/iReporterItemsModal';
import ReporterItemsSortForm from './ReporterItemsSortForm';

interface Props {
  optionsGroupedMetrics: GroupedMetrics;
  optionsMetricsConverted: IMetricsConverted[];
  isLoadingMetrics: boolean;
  formItems: FormInstance<IUpdateReportItem>;
}

const ReporterItemsMetricSortForm: FC<Props> = ({
  optionsGroupedMetrics,
  optionsMetricsConverted,
  isLoadingMetrics,
  formItems,
}) => {
  const typeValue = Form.useWatch(NAMEPATH_ITEMS_FORM.type, formItems);
  const customGroupValue = Form.useWatch(NAMEPATH_ITEMS_FORM.custom_group_id, formItems);
  const metricsValue = Form.useWatch(NAMEPATH_ITEMS_FORM.metrics, formItems);

  const getParentsLabelExportMetric = (prefixLabel: string) => (
    <span className='xm-item-option-detail'>{prefixLabel}</span>
  );

  const isFlatMetrics =
    customGroupValue ||
    typeValue === REPORT_ITEM_TYPE.metric ||
    typeValue === REPORT_ITEM_TYPE.configuration;

  const finalOptions = useMemo(() => {
    if (isFlatMetrics) {
      return optionsMetricsConverted?.filter((item) => metricsValue?.includes(item.metric)) || [];
    }
    return Object.entries(optionsGroupedMetrics || {})
      .map(([groupLabel, metrics]) => ({
        label: groupLabel,
        options: metrics
          .filter((metric) => metricsValue?.includes(metric.metric))
          .map((metric) => ({
            searchLabel: metric.longLabel,
            label: (
              <div>
                {metric.longLabel || metric.label}
                {getParentsLabelExportMetric(
                  metric?.defaultPrefix ? metric?.defaultPrefix + metric?.shortcut : metric?.shortcut
                )}
              </div>
            ),
            value: metric.metric,
          })),
      }))
      .filter((group) => group.options.length > 0);
  }, [optionsMetricsConverted, optionsGroupedMetrics, metricsValue, isFlatMetrics]);

  return (
    <ReporterItemsSortForm
      formItems={formItems}
      options={finalOptions}
      isLoading={isLoadingMetrics}
      disabled={!metricsValue?.length}
      placeholder='Select Metric'
      fieldNames={isFlatMetrics ? { value: 'metric' } : undefined}
      optionFilterProp={isFlatMetrics ? 'longLabel' : 'searchLabel'}
      requiredMessage='Please select a metric to sort by'
    />
  );
};

export default ReporterItemsMetricSortForm;
