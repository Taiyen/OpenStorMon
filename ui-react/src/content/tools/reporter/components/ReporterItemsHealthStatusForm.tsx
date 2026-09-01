import { STATUS } from "@const/healthStatus.constants";
import { Form, Input } from "antd"
import { XmSelect } from "src/component/select/XmSelect"
import { NAMEPATH_ITEMS_FORM } from "../interface/constants"

const options = Object.values(STATUS).map((status) => ({ label: status.charAt(0).toUpperCase() + status.slice(1), value: status }))

const ReporterItemsHealthStatusForm = () => {
  return (
    <>
      <Form.Item
        label='Statuses'
        name={NAMEPATH_ITEMS_FORM.healthStatusStatusesKey}
        rules={[{ required: true, message: "Please select Statuses!" }]}
      >
        <XmSelect
          placeholder='Select Statuses'
          mode='multiple'
          allowClear
          options={options}
          ignoreReadonly
        />
      </Form.Item>
      <Form.Item
        label="Ignore Reason"
        name={NAMEPATH_ITEMS_FORM.healthStatusReasonKey}
      >
        <Input
          type="text"
          placeholder="Enter ignore reason"
        >
        </Input>
      </Form.Item>
    </>
  )
}

export default ReporterItemsHealthStatusForm