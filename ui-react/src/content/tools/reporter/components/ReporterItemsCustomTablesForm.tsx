import { CustomTableDefinition } from '@dto/architecture.dto'
import { Form, FormInstance } from 'antd'
import { FC } from 'react'
import { XmSelect } from 'src/component/select/XmSelect'
import { NAMEPATH_ITEMS_FORM } from '../interface/constants'
import { IUpdateReportItem } from '../interface/iReporterItemsModal'

interface Props {
  optionsCustomTables: CustomTableDefinition[]
  subsystemValue: string
  formItems: FormInstance<IUpdateReportItem>
  isLoadingCustomTablesData: boolean
}

const ReporterItemsCustomTablesForm: FC<Props> = ({
  subsystemValue,
  optionsCustomTables,
  formItems,
  isLoadingCustomTablesData,
}) => {
  const handleCustomTablesChange = () => {
    formItems.setFieldValue(NAMEPATH_ITEMS_FORM.propertiesKey, undefined)
    formItems.setFieldValue(NAMEPATH_ITEMS_FORM.sortBy, undefined)
  }
  return (
    <Form.Item
      label='Table name'
      name={NAMEPATH_ITEMS_FORM.custom_table}
      rules={[{ required: true, message: 'Please select Table name!' }]}
    >
      <XmSelect
        placeholder='Select Table name'
        fieldNames={{ value: 'table' }}
        options={optionsCustomTables}
        loading={isLoadingCustomTablesData}
        disabled={isLoadingCustomTablesData || !subsystemValue}
        onChange={handleCustomTablesChange}
        allowClear
        ignoreReadonly
      />
    </Form.Item>
  )
}

export default ReporterItemsCustomTablesForm
