import { InfoCircleOutlined } from "@ant-design/icons"
import { Form, InputNumber, Tooltip } from "antd"
import { NAMEPATH_ITEMS_FORM } from "../interface/constants"

const ReporterItemsMaxItemsForm = () => {
  return (
    <Form.Item label='Max table items' name={NAMEPATH_ITEMS_FORM.maxItems} initialValue={10}>
      <InputNumber
        min={0}
        addonAfter={
          <Tooltip title='Maximum number of items in the graph legend or a table. Default value is 10. Set to 0 for unlimited items.'>
            <InfoCircleOutlined />
          </Tooltip>
        }
      />
    </Form.Item>
  )
}

export default ReporterItemsMaxItemsForm
