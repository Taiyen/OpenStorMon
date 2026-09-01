import { Form } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'

interface Props {
  labelValue: string
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}
const options = [
  { value: 'csv', label: 'CSV' },
  { value: 'xlsx', label: 'XLSX' },
  { value: 'json', label: 'JSON' }
]
const ExporterFormatForm: FC<Props> = ({ labelValue, setIsFormEdited }) => {

  return (
    <Form.Item
      label='Format'
      name='format'
      rules={[{ required: true, message: "Please select Format!" }]}
    >
      <XmSelect
        placeholder='Select format'
        allowClear
        disabled={!labelValue?.length}
        onChange={() => {
          setIsFormEdited(true)
        }}
        options={options}
      />
    </Form.Item >
  )
}

export default ExporterFormatForm
