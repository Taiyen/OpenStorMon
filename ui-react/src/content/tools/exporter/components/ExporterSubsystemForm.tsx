import { Export } from '@dto/exporter.dto'
import { Form, FormInstance } from 'antd'
import { FC } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { defaultRule } from 'src/component/selectItems/XmRule'
import { RuleGroup } from 'src/component/selectItems/XmRuleList'
import { SubsystemsArray } from '../interfaces/interfacesForm'

interface Props {
  form: FormInstance<Export & {
    rule: RuleGroup
  }>
  isSubsystemDisabled: boolean
  isLoadingSubsystem: boolean
  subsystems: SubsystemsArray[]
}

const ExporterSubsystemForm: FC<Props> = ({ form, isSubsystemDisabled, isLoadingSubsystem, subsystems }) => {
  const handleSubsystem = () => {
    form.setFieldsValue({
      data: {
        metric: undefined,
        uuids: undefined,
        metricFilter: undefined,
        properties: undefined,
      },
      rule: defaultRule,
    })
  }

  return (
    <Form.Item
      label='Subsystem'
      name='subsystem'
      rules={[{ required: true, message: "Please select Subsystem!" }]}
    >
      <XmSelect
        placeholder='Select Subsystem'
        allowClear
        onChange={handleSubsystem}
        disabled={isSubsystemDisabled}
        showSearch
        loading={isLoadingSubsystem}
        options={subsystems.map((obj) => ({ label: obj.label, value: obj.subsystem }))}
      />
    </Form.Item>
  )
}

export default ExporterSubsystemForm
