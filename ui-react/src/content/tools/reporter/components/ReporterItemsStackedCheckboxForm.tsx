import { Checkbox, Form } from "antd"
import { NAMEPATH_ITEMS_FORM } from "../interface/constants"

const ReporterItemsStackedCheckboxForm = () => {
  return (
    <Form.Item label='Stacked' name={NAMEPATH_ITEMS_FORM.stacked} valuePropName='checked'>
      <Checkbox />
    </Form.Item>
  )
}

export default ReporterItemsStackedCheckboxForm
