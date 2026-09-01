import { REPORT_ITEM_TYPE, ReportItemType } from '@const/reportItem.constants';
import { Form, FormInstance } from 'antd'
import { FC } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { defaultRule } from 'src/component/selectItems/XmRule'
import { NAMEPATH_ITEMS_FORM, OPTIONS_HWTYPE } from '../interface/constants'
import { IUpdateReportItem, OptionsHwtypes } from '../interface/iReporterItemsModal'

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  typeValue: ReportItemType
  optionsHwtypes: OptionsHwtypes[]
  isLoadingHWtype: boolean
  classValue: string
}

const ReporterItemsHwTypeForm: FC<Props> = ({ formItems, typeValue, optionsHwtypes, isLoadingHWtype, classValue }) => {

  const isHwtypeDisabled = !classValue?.length || isLoadingHWtype

  const handleHwType = () => {
    formItems.setFieldsValue({
      subsystem: undefined,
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
      label='HW type'
      name={NAMEPATH_ITEMS_FORM.hw_type}
      rules={[{ required: true, message: "Please select HW type!" }]}
    >
      <XmSelect
        placeholder='Select HW type'
        options={
          typeValue === REPORT_ITEM_TYPE.overview
            ? optionsHwtypes.filter(
              (obj) =>
                obj.hw_type === OPTIONS_HWTYPE.power ||
                obj.hw_type === OPTIONS_HWTYPE.proxmox ||
                obj.hw_type === OPTIONS_HWTYPE.vmware ||
                obj.hw_type === OPTIONS_HWTYPE.nutanix
            )
            : optionsHwtypes
        }
        fieldNames={{ value: NAMEPATH_ITEMS_FORM.hw_type }}
        onChange={handleHwType}
        loading={isLoadingHWtype}
        disabled={isHwtypeDisabled}
        ignoreReadonly
        allowClear
      />
    </Form.Item>
  )
}

export default ReporterItemsHwTypeForm
