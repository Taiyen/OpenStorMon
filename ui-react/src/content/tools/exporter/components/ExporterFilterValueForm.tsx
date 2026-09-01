import { Form, InputNumber } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { GLOB } from 'src/util/Glob'


interface Props {
  isFilter: boolean
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterFilterValueForm: FC<Props> = ({ isFilter, setIsFormEdited }) => {
  const {readonly} = GLOB.userInfo
  return (
    <Form.Item
      label='Value'
      name={["data", "metricFilter", "value"]}
      rules={[
        { required: !!isFilter, message: "Please input Value number!" },
      ]}
    >
      <InputNumber
        placeholder='Enter Value'
        min={0}
        step={0.1}
        stringMode
        style={{ width: "100%" }}
        disabled={readonly || !isFilter}
        onChange={() => setIsFormEdited(true)}
      />
    </Form.Item>
  )
}

export default ExporterFilterValueForm
