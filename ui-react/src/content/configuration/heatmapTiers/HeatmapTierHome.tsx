import { Tier } from "@dto/heatmap.dto"
import { createContext, Dispatch, FC, SetStateAction, useState } from "react"
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky"
import HeatmapForm from "./pages/HeatmapForm/HeatmapForm"
import { HeatmapTiers } from "./pages/HeatmapTiers/HeatmapTiers"

interface iDataTiers {
  dataTiers: Tier[]
  setDataTiers: Dispatch<SetStateAction<Tier[]>>
}

export const DataTiers = createContext<iDataTiers>(null)

const HeatmapTierHome: FC = () => {
  const [dataTiers, setDataTiers] = useState<Tier[]>([])

  return (
    <DataTiers.Provider value={{ dataTiers, setDataTiers }}>
      <XmTabsSticky
        defaultActiveKey='pools'
        items={[
          {
            key: "pools",
            label: "Pools",
            children: <HeatmapTiers />,
          },
          {
            key: "tiers",
            label: "Tiers",
            children: <HeatmapForm />,
          },
        ]}
      />
    </DataTiers.Provider>
  )
}

export default HeatmapTierHome
