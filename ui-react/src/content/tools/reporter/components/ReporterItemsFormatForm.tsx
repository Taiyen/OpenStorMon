import { REPORT_ITEM_FORMAT, REPORT_ITEM_TYPE } from '@const/reportItem.constants';
import { Form, FormInstance } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { defaultRule } from 'src/component/selectItems/XmRule'
import { optionsArray } from '../helpers/functions'
import { FORMAT_ITEMS_LABEL, NAMEPATH_ITEMS_FORM } from '../interface/constants'
import { IUpdateReportItem } from '../interface/iReporterItemsModal'

const formatOptions = optionsArray(FORMAT_ITEMS_LABEL)

interface Props {
  formItems: FormInstance<IUpdateReportItem>
  setIsRange: Dispatch<SetStateAction<boolean>>
}

const ReporterItemsFormatForm: FC<Props> = ({ formItems, setIsRange }) => {
  const handleFormat = (e: string) => {
    if (e === REPORT_ITEM_FORMAT.predefined) {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.type, REPORT_ITEM_TYPE.overview)
    } else {
      formItems.setFieldValue(NAMEPATH_ITEMS_FORM.type, undefined)
    }

    formItems.setFieldsValue({
      class: undefined,
      custom_group_id: undefined,
      hw_type: undefined,
      subsystem: undefined,
      rule: defaultRule,
      data: {
        metrics: undefined,
        item_ids: undefined,
        interval: undefined,
        tablename: undefined,
        properties_key: undefined,
      },
    })

    setIsRange(false)
  }

  return (
    <Form.Item
      label='Format'
      name={NAMEPATH_ITEMS_FORM.format}
      rules={[{ required: true, message: 'Please select Format!' }]}
    >
      <XmSelect
        placeholder='Select format'
        allowClear
        onChange={handleFormat}
        options={formatOptions}
        ignoreReadonly
      />
    </Form.Item>
  )
}

export default ReporterItemsFormatForm
