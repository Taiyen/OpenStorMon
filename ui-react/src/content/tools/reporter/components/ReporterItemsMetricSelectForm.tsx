import { REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import { GroupedMetrics } from '@dto/architecture.dto';
import { Form, FormInstance } from 'antd';
import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { XmSelect } from 'src/component/select/XmSelect';
import { NAMEPATH_ITEMS_FORM } from '../interface/constants';
import { IMetricsConverted, IUpdateReportItem } from '../interface/iReporterItemsModal';

interface Props {
  optionsGroupedMetrics: GroupedMetrics
  isMetricDisabled: boolean
  optionsMetricsConverted: IMetricsConverted[]
  isLoadingMetrics: boolean
  formItems: FormInstance<IUpdateReportItem>
}

const ReporterItemsMetricSelectForm: FC<Props> = ({
  optionsGroupedMetrics,
  isMetricDisabled,
  optionsMetricsConverted,
  isLoadingMetrics,
  formItems,
}) => {
  const typeValue = Form.useWatch(NAMEPATH_ITEMS_FORM.type, formItems)
  const customGroupValue = Form.useWatch(NAMEPATH_ITEMS_FORM.custom_group_id, formItems)
  const metricsSortByMetricValue = Form.useWatch(
    NAMEPATH_ITEMS_FORM.metricsSortByMetric,
    formItems
  )
  const [activeGroup, setActiveGroup] = useState<string | null>(null)

  const getParentsLabelExportMetric = useCallback(
    (prefixLabel: string) => <span className='xm-item-option-detail'>{prefixLabel}</span>,
    []
  )

  const groupedOptions = useMemo(() => {
    const options = Object.entries(optionsGroupedMetrics).map(([groupLabel, metrics]) => ({
      label: groupLabel,
      options: metrics.map((metric) => ({
        disabled: activeGroup !== null && activeGroup !== groupLabel,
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
    return options;
  }, [optionsGroupedMetrics, activeGroup, getParentsLabelExportMetric]);

  const determineActiveGroup = useCallback(
    (selectedValues: string[]): string | null => {
      if (!selectedValues || selectedValues.length === 0) return null

      const firstSelectedMetric = selectedValues[0]
      for (const [groupLabel, metrics] of Object.entries(optionsGroupedMetrics)) {
        if (metrics.some((metric) => metric.metric === firstSelectedMetric)) {
          return groupLabel
        }
      }
      return null
    },
    [optionsGroupedMetrics]
  )

  const handleMetric = (value: string[]) => {
    setActiveGroup(determineActiveGroup(value))
    if (value.includes(metricsSortByMetricValue)) {//?.find((metric) => value.includes(metric))) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.sortBy, undefined)
    }
  }

  useEffect(() => {
    const currentSelectedMetrics = formItems.getFieldValue(NAMEPATH_ITEMS_FORM.metrics) || []
    setActiveGroup(determineActiveGroup(currentSelectedMetrics))
  }, [optionsGroupedMetrics, formItems, determineActiveGroup])

  const handleMetricSort = (_: string, option: IMetricsConverted[]) => {
    if (
      metricsSortByMetricValue?.length &&
      !option?.find((metric) => metricsSortByMetricValue?.includes(metric.metric))
    ) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.sortBy, undefined)
    }
  }

  return (
    <Form.Item
      label='Metric'
      name={NAMEPATH_ITEMS_FORM.metrics}
      rules={[{ required: true, message: 'Please select Metric!' }]}
    >
      {customGroupValue ||
        typeValue === REPORT_ITEM_TYPE.metric ||
        typeValue === REPORT_ITEM_TYPE.configuration ||
        typeValue === REPORT_ITEM_TYPE.top ? (
        <XmSelect
          placeholder='Select Metric'
          mode='multiple'
          options={optionsMetricsConverted}
          fieldNames={{ value: 'metric' }}
          loading={isLoadingMetrics}
          disabled={isMetricDisabled}
          onChange={handleMetricSort}
          allowClear
          showSearch={{ optionFilterProp: 'longLabel' }}
          ignoreReadonly
        />
      ) : (
        <XmSelect
          mode='multiple'
          placeholder='Select Metric'
          onChange={handleMetric}
          loading={isLoadingMetrics}
          disabled={isMetricDisabled}
          options={groupedOptions}
          allowClear
          showSearch={{ optionFilterProp: 'searchLabel' }}
          ignoreReadonly
        />
      )}
    </Form.Item>
  )
}

export default ReporterItemsMetricSelectForm
