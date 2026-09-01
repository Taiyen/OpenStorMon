import { Form } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import {
  FaEquals,
  FaGreaterThan,
  FaGreaterThanEqual,
  FaLessThan,
  FaLessThanEqual,
} from 'react-icons/fa6'
import { XmSelect } from 'src/component/select/XmSelect'

interface Props {
  isFilter: boolean
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterOperatorForm: FC<Props> = ({ isFilter, setIsFormEdited }) => {

  return (
    <Form.Item
      label='Operator'
      name={['data', 'metricFilter', 'operator']}
      rules={[{ required: isFilter ? true : false, message: 'Please select Operator!' }]}
    >
      <XmSelect
        placeholder='Select Operator'
        allowClear
        disabled={!isFilter}
        onChange={() => {
          setIsFormEdited(true)
        }}
        options={[
          { value: 'lt', label: <FaLessThan /> },
          { value: 'le', label: <FaLessThanEqual /> },
          { value: 'gt', label: <FaGreaterThan /> },
          { value: 'ge', label: <FaGreaterThanEqual /> },
          { value: 'eq', label: <FaEquals /> },
        ]}
      />
    </Form.Item>
  )
}

export default ExporterOperatorForm
