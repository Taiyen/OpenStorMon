import { Interval, ReadWriteIntervals } from "@dto/heatmap.dto"
import { Tooltip, Typography } from "antd"
import { FC } from "react"
import "./HeatmapTierTableChildren.less"
const { Text } = Typography

interface Props {
  record: ReadWriteIntervals
}

interface PropsHeatmapTableChildrenDscr {
  el: Interval
}

const HeatmapTableChildrenDscr: FC<PropsHeatmapTableChildrenDscr> = ({ el }) => {
  return (
    <div className='xm-tiers-description-block-element'>
      <span>
        <Tooltip placement='right' title={el?.color} color={el?.color}>
          <div
            className='xm-tiers-table-bgcolor'
            style={{
              backgroundColor: `${el?.color}`,
            }}
          ></div>
        </Tooltip>
      </span>
      <Tooltip title={el?.limit}>
        <Text>{el?.limit > 999999999 ? `${el?.limit.toString().slice(0, 7)}...` : el?.limit}</Text>
      </Tooltip>
    </div>
  )
}

const HeatmapTableChildren: FC<Props> = ({ record }) => (
  <div className='xm-tiers-description'>
    <div className='xm-tiers-description-block'>
      <Text>Read Intervals</Text>
      {record.read_intervals.map((el, i) => (
        <HeatmapTableChildrenDscr el={el} key={i} />
      ))}
    </div>
    <div className='xm-tiers-description-block'>
      <Text>Write Intervals</Text>
      {record.write_intervals.map((el, i) => (
        <HeatmapTableChildrenDscr key={i} el={el} />
      ))}
    </div>
  </div>
)

export default HeatmapTableChildren
