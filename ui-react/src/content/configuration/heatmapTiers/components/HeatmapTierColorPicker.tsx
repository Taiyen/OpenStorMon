import { Interval, Tier } from "@dto/heatmap.dto";
import { FormInstance } from "antd";
import { NamePath } from "antd/es/form/interface";
import { FC, useEffect, useState } from "react";
import XmColorPicker from "src/component/colorPicker/XmColorPicker";
import { randomColor } from "../helpers/functions";
import { COLORS } from "../interfaces/constants";

interface Props {
  form: FormInstance<Tier>
  id: number
  position: string
  isModalVisible: boolean
}

const HeatmapTierColorPicker: FC<Props> = (props) => {
  const { form, id, position, isModalVisible } = props

  const randomGeneratedColor = isModalVisible && randomColor(id)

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

  const handleChange = (hex: string) => {
    setColorPicker(hex)
    form.setFieldValue([position, id, 'color'] as NamePath, hex)
  }

  return (
    <XmColorPicker value={colorPicker || undefined} mode="presets" colors={COLORS} onChange={handleChange} />
  )
}

export default HeatmapTierColorPicker
