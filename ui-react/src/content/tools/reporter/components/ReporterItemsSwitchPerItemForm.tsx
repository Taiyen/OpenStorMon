import { Form, FormInstance, Switch } from "antd"
import { FC } from "react"
import { NAMEPATH_ITEMS_FORM } from "../interface/constants"
import { IUpdateReportItem } from "../interface/iReporterItemsModal"

interface Props {
  formItems: FormInstance<IUpdateReportItem>
}

const ReporterItemsSwitchPerItemForm: FC<Props> = ({ formItems }) => {
  return (
    <Form.Item
      label='One table per item'
      name={NAMEPATH_ITEMS_FORM.tablePerItem}
      valuePropName="checked"
      tooltip="If enabled, each item will have its own table in the report "
    >
      <Switch size="small" />
    </Form.Item>
  )
}

export default ReporterItemsSwitchPerItemForm
