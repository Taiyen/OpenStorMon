import { IMetric } from '@dto/architecture.dto'
import { Export } from '@dto/exporter.dto'
import { Form, FormInstance } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { RuleGroup } from 'src/component/selectItems/XmRuleList'

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup;
  }>
  metricPath: string[]
  metric: IMetric[]
  isMetricsDisabled: string | true
  isLoadingMetric: boolean
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterMetricForm: FC<Props> = ({ form, metricPath, metric, isMetricsDisabled, isLoadingMetric, setIsFormEdited }) => {
  const handleMetric = () => {
    setIsFormEdited(true)
    form.setFieldsValue({
      data: {
        metricFilter: undefined,
      },
    })
  }

  return (
    <Form.Item
      label='Metric:'
      className='xm-exporter-form-label_checkbox'
      name={metricPath}
      rules={[{ required: true, message: "Please select Metric!" }]}
    >
      <XmSelect
        mode='multiple'
        placeholder='Select Metric'
        allowClear
        disabled={!isMetricsDisabled}
        options={metric}
        loading={isLoadingMetric}
        onChange={handleMetric}
        fieldNames={{ value: 'metric' }}
        showSearch={{ optionFilterProp: 'longLabel' }}
      />
    </Form.Item>
  )
}

export default ExporterMetricForm
