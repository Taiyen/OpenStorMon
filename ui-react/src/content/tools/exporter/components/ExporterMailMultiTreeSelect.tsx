import { Form, TreeSelect } from 'antd'
import { FC, useContext } from 'react'
import { GLOB } from 'src/util/Glob'
import {
  ContextRecurrenceModalExporter,
  ExporterRecurrenceStateContext
} from '../context/ContextRecurrenceModalExporter'

import { Export } from '@dto/exporter.dto'
import { RuleGroup } from 'src/component/selectItems/XmRuleList'
import { DATE_DAY, DATE_MONTH } from '../helpers/ExporterDates'

interface Props {
  array: string[]
  typeOfInput: string
  value: (string | number)[]
  isDisableSelect: boolean
}

const ExporterMailMultiTreeSelect: FC<Props> = ({ array, typeOfInput, value, isDisableSelect }) => {

  const form = Form.useFormInstance<Export & { rule: RuleGroup }>()

  const { setDataRecurrence } = useContext<ExporterRecurrenceStateContext>(
    ContextRecurrenceModalExporter
  )

  const childrenData = array.map((e) => {
    if (typeOfInput === 'day') {
      return {
        title: e,
        value: DATE_DAY[e],
        key: DATE_DAY[e],
      }
    }
    if (typeOfInput === 'month') {
      return {
        title: e,
        value: DATE_MONTH[e],
        key: DATE_MONTH[e],
      }
    }
  })

  const treeData = [
    {
      title: 'All',
      value: 'All',
      key: 'All',
      children: [...childrenData],
    },
  ]

  const tProps = {
    treeData,
    treeCheckable: true,
    treeDefaultExpandAll: true,
    placeholder: 'Please select group',
    style: {
      width: '100%',
    },
  }

  const onChange = (newValue: (string & number)[]) => {
    if (typeOfInput === 'day') {
      form.setFieldValue(['recurrence', 'weekday'], newValue)
      setDataRecurrence((state) => ({
        ...state,
        weekday: newValue,
      }))

    }
    if (typeOfInput === 'month') {
      form.setFieldValue(['recurrence', 'month'], newValue)
      setDataRecurrence((state) => ({
        ...state,
        month: newValue,
      }))
    }
  }

  const { readonly } = GLOB.userInfo

  return (
    <TreeSelect
      className='xm-exporter-tree-select'
      disabled={readonly || isDisableSelect}
      value={value}
      {...tProps}
      onChange={onChange}
      allowClear
      virtual={false}
      treeNodeFilterProp='title'
    />
  )
}

export default ExporterMailMultiTreeSelect
