import { ExporterValues } from '@const/exporter.constants';
import { Form } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'

interface Props {
  valuesPath: string[]
  isMetricsDisabled: string | true
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterValuesForm: FC<Props> = ({ valuesPath, isMetricsDisabled, setIsFormEdited }) => {
  const onMetric = () => {
    setIsFormEdited(true)
  }

  return (
    <Form.Item
      label='Exported values:'
      className='xm-exporter-form-label_checkbox'
      name={valuesPath}
    >
      <XmSelect
        disabled={!isMetricsDisabled}
        showSearch
        defaultValue={{ label: ExporterValues.all, value: "all" }}
        options={Object.entries(ExporterValues).map(([key, value]) => ({
          label: value,
          value: key,
        }))}
        onChange={onMetric}
      />
    </Form.Item>
  )
}

export default ExporterValuesForm
