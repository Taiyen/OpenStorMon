import { IMetric } from '@dto/architecture.dto'
import { Export } from '@dto/exporter.dto'
import { Form, FormInstance, Typography } from 'antd'
import { FC } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { RuleGroup } from 'src/component/selectItems/XmRuleList'
import { GLOB } from 'src/util/Glob'
import { MyIMetric } from '../interfaces/interfacesForm'

const { Text } = Typography

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup
  }>
  metric: IMetric[]
  metricValue: string[]
  isFilter: boolean
  metricFilterOptions: MyIMetric[]
}

const ExporterMetricSelectForm: FC<Props> = ({ form, metric, metricValue, isFilter, metricFilterOptions }) => {

  const findMetricLabel = (array: IMetric[], value: string[]): string => {
    if (value?.length) {
      const newArray = array?.filter((el) => el?.metric === value[0])
      if (newArray.length) {
        return newArray["0"].label
      }
    }
  }

  const { readonly } = GLOB.userInfo

  return (
    <>
      {metricValue?.length > 1 ? (
        <Form.Item
          label='Metric'
          name={["data", "metricFilter", "metric"]}
          rules={[{ required: isFilter ? true : false, message: "Please select Metric!" }]}
          className=' xm-exporter-form-metric'
        >
          <XmSelect
            options={metricFilterOptions}
            fieldNames={{ value: "metric" }}
            disabled={!isFilter}
            onChange={() =>
              form.setFieldValue(["data", "metricFilter", "value"], undefined)
            }
            placeholder='Select a metric to filter'
          />
        </Form.Item>
      ) : (
        <Form.Item className=' xm-exporter-form-metric' label='Metric'>
          <Text disabled={readonly || !isFilter || metricValue?.length > 1} style={{ margin: 0 }}>
            {metricValue?.length > 1 ? "" : findMetricLabel(metric, metricValue)}
          </Text>
        </Form.Item>
      )}
    </>
  )
}

export default ExporterMetricSelectForm
