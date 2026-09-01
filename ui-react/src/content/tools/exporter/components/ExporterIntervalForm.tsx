import { Form } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { IntervalArray } from '../interfaces/interfacesForm'


interface Props {
  isRecurrence: boolean
  rangeValues: IntervalArray[]
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterIntervalForm: FC<Props> = ({ setIsFormEdited, isRecurrence, rangeValues }) => {
  return (
    <Form.Item
      label='Range'
      name={["data", "interval"]}
      style={{ marginBottom: 6 }}

      wrapperCol={{ span: 16 }}
      rules={[
        { required: !!isRecurrence, message: "Please choose Range!" },
      ]}
    >
      <XmSelect
        placeholder='Please choose Range'
        options={rangeValues}
        onChange={() => setIsFormEdited(true)}
        disabled={!isRecurrence}
        ignoreReadonly
      />
    </Form.Item>
  )
}

export default ExporterIntervalForm
