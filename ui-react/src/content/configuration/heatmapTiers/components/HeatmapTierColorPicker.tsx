import { Interval, Tier } from "@dto/heatmap.dto";
import { FormInstance } from "antd";
import { NamePath } from "antd/es/form/interface";
import { CSSProperties, FC, useEffect, useState } from "react";
import { CompactPicker } from "react-color";
import { randomColor } from "../helpers/functions";
import { COLORS } from "../interfaces/constants";
import { Color } from "../interfaces/iColorPicker";
import "./HeatmapTierColorPicker.less";

interface Props {
  form: FormInstance<Tier>
  id: number
  position: string
  isModalVisible: boolean
}

const HeatmapTierColorPicker: FC<Props> = (props) => {
  const { form, id, position, isModalVisible } = props

  const randomGeneratedColor = isModalVisible && randomColor(id)

  const [displayColorPicker, setDisplayColorPicker] = useState(false)
  const [colorPicker, setColorPicker] = useState(randomGeneratedColor)

  useEffect(() => {
    const intervals: Interval[] = form.getFieldValue(position as NamePath);
    if (intervals?.[id]) {
      setColorPicker(intervals[id].color);
      return
    }
    if (intervals && !intervals[id]) {
      form.setFieldValue([position, id, 'color'] as NamePath, colorPicker)
    }
  }, [id, position])

  const handleClick = () => {
    setDisplayColorPicker(!displayColorPicker)
  }

  const handleChange = (color: Color) => {
    setColorPicker(color.hex)
    form.setFieldValue([position, id, 'color'] as NamePath, color.hex)
  }

  const handleClose = () => {
    setDisplayColorPicker(false)
  }

  const styles = {
    color: {
      width: "22px",
      height: "22px",
      borderRadius: "2px",
      background: colorPicker,
    },
    swatch: {
      padding: "2px",
      background: "#fff",
      borderRadius: "1px",
      boxShadow: "0 0 0 1px rgba(0,0,0,.1   )",
      display: "inline-block",
      cursor: "pointer",
    },
    popover: {
      position: "absolute",
      zIndex: "2",
    } as CSSProperties,
    cover: {
      position: "fixed",
      top: "0px",
      right: "0px",
      bottom: "0px",
      left: "0px",
    } as CSSProperties,
  };

  return (
    <>
      <div style={styles.swatch} onClick={handleClick}>
        <div style={styles.color} />
      </div>
      {displayColorPicker ? (
        <div style={styles.popover}>
          <div style={styles.cover} onClick={handleClose} />
          <CompactPicker className="xm-compact-picker" color={colorPicker} colors={COLORS} onChange={handleChange} />
        </div>
      ) : null}
    </>
  )
}

export default HeatmapTierColorPicker
