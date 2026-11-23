import { FullReportItem } from '@dto/reportItem.dto';
import { Form, FormInstance, Tooltip } from 'antd';
import { NamePath } from "antd/es/form/interface";
import { FC, useEffect, useState } from 'react';
import XmColorPicker from 'src/component/colorPicker/XmColorPicker';
import './ReporterColorPicker.less';

interface Props {
  form: FormInstance<FullReportItem>
  pathKey: string
}

const ReporterColorPicker: FC<Props> = ({ form, pathKey }) => {
  const [colorPicker, setColorPicker] = useState('')
  const colorPick = Form.useWatch<string>(['data', 'style', pathKey], form)

  useEffect(() => {
    setColorPicker(!colorPick && pathKey === 'color' ? '#000' : colorPick)
  }, [colorPick, pathKey])

  const handleChange = (hex: string) => {
    setColorPicker(hex)
    form.setFieldValue(['data', 'style', pathKey] as NamePath, hex)
  }

  return (
    <Tooltip title={colorPicker}>
      <span className={pathKey === 'color' ? 'xm-reporter-cp-inline' : undefined}>
        <XmColorPicker value={colorPicker || undefined} onChange={handleChange} />
      </span>
    </Tooltip>
  )
}

export default ReporterColorPicker
