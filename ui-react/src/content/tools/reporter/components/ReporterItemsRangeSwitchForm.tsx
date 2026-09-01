import { CalendarOutlined } from "@ant-design/icons"
import { Form, Switch } from "antd"
import { Dispatch, FC, SetStateAction } from "react"

interface Props {
  isRange: boolean
  setIsRange: Dispatch<SetStateAction<boolean>>
}

const ReporterItemsRangeSwitchForm: FC<Props> = ({ isRange, setIsRange }) => {
  return (
    <Form.Item label='Range'>
      <Switch
        checked={isRange}
        onChange={(checked) => setIsRange(checked)}
        checkedChildren={<CalendarOutlined />}
        unCheckedChildren={<CalendarOutlined />}
      />
    </Form.Item>
  )
}

export default ReporterItemsRangeSwitchForm
