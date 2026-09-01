import { REPORT_ITEM_TYPE, ReportItemType } from "@const/reportItem.constants";
import { Form, FormInstance } from "antd"
import { FC } from "react"
import { XmSelect } from "src/component/select/XmSelect"
import { defaultRule } from "src/component/selectItems/XmRule"
import { NAMEPATH_ITEMS_FORM, OPTIONS_CLASS, OPTIONS_HWTYPE, OPTIONS_SUBSYSTEM } from "../interface/constants"
import { IUpdateReportItem, OptionsSubsystem } from "../interface/iReporterItemsModal"

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  classValue: string
  hwTypeValue: string
  isLoadingSubsystem: boolean
  isSubsystemDisabled: boolean
  typeValue: ReportItemType
  optionsSubsystem: OptionsSubsystem[]
}

const ReporterItemsSubsystemForm: FC<Props> = ({ formItems, classValue, typeValue, optionsSubsystem, hwTypeValue, isLoadingSubsystem, isSubsystemDisabled }) => {
  const handleSubsystem = () => {
    formItems.setFieldsValue({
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
      label='Subsystem'
      name={NAMEPATH_ITEMS_FORM.subsystem}
      rules={[{ required: true, message: "Please select Subsystem!" }]}
    >
      <XmSelect
        placeholder='Select Subsystem'
        options={
          typeValue === REPORT_ITEM_TYPE.overview && classValue === OPTIONS_CLASS.storage
            ? optionsSubsystem.filter((obj) => obj.subsystem === OPTIONS_SUBSYSTEM.device)
            : typeValue === REPORT_ITEM_TYPE.overview && hwTypeValue === OPTIONS_HWTYPE.vmware
              ? optionsSubsystem.filter((obj) => obj.subsystem === OPTIONS_SUBSYSTEM.cluster)
              : typeValue === REPORT_ITEM_TYPE.overview && hwTypeValue === OPTIONS_HWTYPE.nutanix
                ? optionsSubsystem.filter((obj) => obj.subsystem === OPTIONS_SUBSYSTEM.host)
                : typeValue === REPORT_ITEM_TYPE.overview && hwTypeValue === OPTIONS_HWTYPE.proxmox
                  ? optionsSubsystem.filter((obj) => obj.subsystem === OPTIONS_SUBSYSTEM.node)
                  : typeValue === REPORT_ITEM_TYPE.overview && hwTypeValue === OPTIONS_HWTYPE.power
                    ? optionsSubsystem.filter(
                      (obj) => obj.subsystem === OPTIONS_SUBSYSTEM.lpar || obj.subsystem === OPTIONS_SUBSYSTEM.server
                    )
                    : optionsSubsystem
        }
        fieldNames={{ value: NAMEPATH_ITEMS_FORM.subsystem }}
        onChange={handleSubsystem}
        loading={isLoadingSubsystem}
        disabled={isSubsystemDisabled}
        allowClear
        ignoreReadonly
      />
    </Form.Item>
  )
}

export default ReporterItemsSubsystemForm
