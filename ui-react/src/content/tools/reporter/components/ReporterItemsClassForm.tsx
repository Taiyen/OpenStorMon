import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE, ReportItemType } from "@const/reportItem.constants";
import { Class } from "@dto/architecture.dto";
import { Form, FormInstance } from "antd"
import { FC } from "react"
import { XmSelect } from "src/component/select/XmSelect"
import { defaultRule } from "src/component/selectItems/XmRule"
import { NAMEPATH_ITEMS_FORM, OPTIONS_CLASS } from "../interface/constants"
import { IUpdateReportItem } from "../interface/iReporterItemsModal"

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  typeValue: ReportItemType
  formatValue: string
  optionsClass: Class[]
}

const ReporterItemsClassForm: FC<Props> = ({ formItems, formatValue, typeValue, optionsClass }) => {

  const isClassDisabled = !typeValue?.length

  const handleClasses = () => {
    formItems.setFieldsValue({
      hw_type: undefined,
      subsystem: undefined,
      custom_group_id: undefined,
      rule: defaultRule,
      data: {
        metrics: undefined,
        item_ids: undefined,
        interval: undefined,
        properties_key: undefined,
        tablename: undefined,
        custom_table: undefined,
        sort_by: undefined,
      }
    })
  }
  return (
    <Form.Item
      label='Device class'
      name={NAMEPATH_ITEMS_FORM.class}
      rules={[{ required: true, message: "Please select Class!" }]}
    >
      <XmSelect
        placeholder='Select class'
        allowClear
        onChange={handleClasses}
        disabled={isClassDisabled}
        ignoreReadonly
        options={
          typeValue === REPORT_ITEM_TYPE.top || typeValue === REPORT_ITEM_TYPE.metric || formatValue === REPORT_ITEM_FORMAT.graph
            ? [
              { label: "Custom Group", class: OPTIONS_CLASS.custom_group },
              ...optionsClass,
            ]
            : typeValue === REPORT_ITEM_TYPE.mapping
              ? optionsClass.filter((obj) => obj.class === OPTIONS_CLASS.storage)
              : typeValue === REPORT_ITEM_TYPE.overview
                ? optionsClass.filter(
                  (obj) => obj.class === OPTIONS_CLASS.virtualization || obj.class === OPTIONS_CLASS.storage
                )
                : optionsClass
        }
        fieldNames={{ value: NAMEPATH_ITEMS_FORM.class }}
      />
    </Form.Item>
  )
}

export default ReporterItemsClassForm
