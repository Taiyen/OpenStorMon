import { FullReportItem } from '@dto/reportItem.dto';
import { Form, FormInstance, Tooltip } from 'antd';
import { NamePath } from "antd/es/form/interface";
import { CSSProperties, FC, useEffect, useState } from 'react';
import { SketchPicker } from 'react-color';
import reactCSS from 'reactcss';
import { Color } from 'src/content/configuration/heatmapTiers/interfaces/iColorPicker';
import './ReporterItemsForm/ReporterItemsForm.less';

interface Props {
  form: FormInstance<FullReportItem>
  pathKey: string
}
interface StylesPicker {
  color: {
    width: string
    height: string
    borderRadius: string
    background: string
  }
  swatch: {
    padding: string
    background: string
    borderRadius: string
    boxShadow: string
    display: string
    cursor: string
    marginTop: string
    marginBottom: string
  }
  popover: CSSProperties
  cover: CSSProperties
}

const ReporterColorPicker: FC<Props> = ({ form, pathKey }) => {
  const [displayColorPicker, setDisplayColorPicker] = useState(false)
  const [colorPicker, setColorPicker] = useState('')
  const colorPick = Form.useWatch<string>(['data', 'style', pathKey], form)

  useEffect(() => {
    setColorPicker(!colorPick && pathKey === 'color' ? '#000' : colorPick)
  }, [colorPick, pathKey])

  const handleClick = () => {
    setDisplayColorPicker(!displayColorPicker)
  }

  const handleChange = (color: Color) => {
    setColorPicker(color.hex)
    form.setFieldValue(['data', 'style', pathKey] as NamePath, color.hex)
  }

  const stylesPicker: StylesPicker = reactCSS({
    default: {
      color: {
        width: '36px',
        height: '14px',
        borderRadius: '2px',
        background: colorPicker,
      },
      swatch: {
        padding: '2px',
        background: '#fff',
        borderRadius: '1px',
        boxShadow: '0 0 0 1px rgba(0,0,0,.1   )',
        display: 'inline-block',
        cursor: 'pointer',
        marginTop: '3px',
        marginBottom: '-3px',
      },
      popover: {
        position: 'absolute',
        zIndex: '2',
      },
      cover: {
        position: 'fixed',
        top: '0px',
        right: '0px',
        bottom: '0px',
        left: '0px',
      },
    },
  })

  const stylesPicker2: StylesPicker = reactCSS({
    default: {
      color: {
        width: '22px',
        height: '22px',
        borderRadius: '2px',
        background: colorPicker,
      },
      swatch: {
        padding: '2px',
        background: '#fff',
        borderRadius: '1px',
        boxShadow: '0 0 0 1px rgba(0,0,0,.1   )',
        display: 'inline-block',
        cursor: 'pointer',
        marginTop: '0px',
        marginBottom: '-9px',
      },
      popover: {
        position: 'absolute',
        zIndex: '2',
      },
      cover: {
        position: 'fixed',
        top: '0px',
        right: '0px',
        bottom: '0px',
        left: '0px',
      },
    },
  })

  return (
    <Tooltip title={colorPicker}>
      <div style={pathKey === 'color' ? { display: 'inline-block' } : { display: 'block', width: 40 }}>
        <div style={pathKey === 'color' ? stylesPicker2.swatch : stylesPicker.swatch} onClick={handleClick}>
          <div style={pathKey === 'color' ? stylesPicker2.color : stylesPicker.color} />
        </div>
        {displayColorPicker ? (
          <div style={stylesPicker.popover}>
            <div style={stylesPicker.cover} onClick={handleClick} />
            <SketchPicker color={colorPicker} onChange={handleChange} disableAlpha={true} />
          </div>
        ) : null}
      </div>
    </Tooltip>
  )
}

export default ReporterColorPicker
