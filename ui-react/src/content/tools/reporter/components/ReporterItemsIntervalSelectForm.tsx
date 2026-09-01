import { Form } from 'antd'
import { FC } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { optionsArray } from '../helpers/functions'
import { NAMEPATH_ITEMS_FORM, RANGE_ITEMS_LABEL } from '../interface/constants'

const rangeOptions = optionsArray(RANGE_ITEMS_LABEL)
interface Props {
  isRangeDisabled: boolean
}

const ReporterItemsIntervalSelectForm: FC<Props> = ({ isRangeDisabled }) => {
  return (
    <Form.Item
      label='Interval'
      name={NAMEPATH_ITEMS_FORM.interval}
      rules={[{ required: true, message: 'Please select Interval!' }]}
    >
      <XmSelect
        disabled={isRangeDisabled}
        placeholder='Select Interval'
        allowClear
        options={rangeOptions}
        ignoreReadonly
      />
    </Form.Item>
  )
}

export default ReporterItemsIntervalSelectForm
