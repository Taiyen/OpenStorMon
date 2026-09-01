import { REPORT_ITEM_TYPE } from "@const/reportItem.constants";
import { Property } from "@dto/architecture.dto";
import { Form } from "antd";
import { FormInstance } from "antd/lib";
import { FC } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { NAMEPATH_ITEMS_FORM } from "../interface/constants";
import { IUpdateReportItem } from "../interface/iReporterItemsModal";

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  optionsCustomTablesProperties: Property[]
  customTablesValue: string
  isLoadingCustomTablesProperties: boolean
}

const ReporterItemsCustomTablesPropertiesForm: FC<Props> = ({ formItems, optionsCustomTablesProperties, customTablesValue, isLoadingCustomTablesProperties }) => {
  const typeValue: string = Form.useWatch(NAMEPATH_ITEMS_FORM.type, formItems)
  const metricValue = Form.useWatch(NAMEPATH_ITEMS_FORM.metricsSortByMetric, formItems)
  const isCustomTablesPropertiesDisabled = isLoadingCustomTablesProperties || !customTablesValue
  const handleCustomTablesPropertiesChange = (values: string[]) => {
    if (
      typeValue === REPORT_ITEM_TYPE.custom_table &&
      metricValue?.length > 0 &&
      !values?.find((value) => metricValue?.includes(value))
    ) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.sortBy, undefined)
    }
  }
  return (
    <Form.Item
      label='Properties'
      name={NAMEPATH_ITEMS_FORM.propertiesKey}
      rules={[{ required: true, message: "Please select Properties!" }]}
    >
      <XmSelect
        placeholder='Select Properties'
        mode='multiple'
        fieldNames={{ value: "property_name" }}
        allowClear
        options={optionsCustomTablesProperties}
        disabled={isCustomTablesPropertiesDisabled}
        ignoreReadonly
        loading={isLoadingCustomTablesProperties}
        onChange={handleCustomTablesPropertiesChange}
      />
    </Form.Item>
  )
}

export default ReporterItemsCustomTablesPropertiesForm
