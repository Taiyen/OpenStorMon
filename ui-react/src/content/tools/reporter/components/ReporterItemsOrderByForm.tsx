import { REPORT_ITEM_TYPE, ReportItemType } from "@const/reportItem.constants";
import { Form, Radio } from "antd"
import { FC } from "react"
import { NAMEPATH_ITEMS_FORM, orderByOptions, orderByOptionsForTop } from "../interface/constants"

interface Props {
  typeValue: ReportItemType
}

const ReporterItemsOrderByForm: FC<Props> = ({ typeValue }) => {
  return (
    <Form.Item
      label={typeValue === REPORT_ITEM_TYPE.metric ? "Value" : "Order By"}
      name={NAMEPATH_ITEMS_FORM.orderBy}
      rules={[
        {
          required: true,
          message: `Please select ${typeValue === REPORT_ITEM_TYPE.metric ? "Value" : "Order By"
            }!`,
        },
      ]}
      initialValue={"avg"}
    >
      <Radio.Group
        options={
          typeValue === REPORT_ITEM_TYPE.metric ? orderByOptionsForTop : orderByOptions
        }
        optionType='button'
        buttonStyle='solid'
      />
    </Form.Item>
  )
}

export default ReporterItemsOrderByForm