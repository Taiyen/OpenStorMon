import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Tier } from "@dto/heatmap.dto";
import { Button } from "antd";
import { AxiosError } from "axios";
import { FC, useContext, useEffect, useState } from "react";
import {
  createTierAPI,
  deleteTierAPI,
  getEditTierAPI,
  getTiersAPI,
} from "../../API/HeatmapTiersAPI";
import { DataTiers } from "../../HeatmapTierHome";
import HeatmapTierForms from "../../components/HeatmapTierForm/HeatmapTierForms";
import HeatmapTierTable from "../../components/HeatmapTierTable";
import { TITLES } from "../../interfaces/constants";
import "./HeatmapForm.less";

const HeatmapForm: FC = () => {
  const { dataTiers, setDataTiers } = useContext(DataTiers)

  const [isLoadingTier, setIsLoadingTier] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [dataEditTier, setDataEditTier] = useState<Tier>(null)

  const [isModalVisible, setIsModalVisible] = useState(false)
  const [titleModal, setTitleModal] = useState(null)
  const [currentId, setCurrentId] = useState("")

  const showModal = (title: string) => {
    setIsModalVisible(true)
    setTitleModal(title)
  }

  useEffect(() => {
    void upDateTiers()
  }, [])

  const upDateTiers = async () => {
    await getTiersAPI()
      .then((response) => {
        const { data } = response
        setDataTiers(data)
        setIsLoading(false)
      })
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>
        console.error(axiosError)
      })
  }

  const getEditTier = async (id: string) => {
    setIsLoadingTier(true)
    showModal(TITLES.EDIT)
    setCurrentId(id)
    await getEditTierAPI(id)
      .then((response) => {
        const { data } = response
        setDataEditTier(data)
        setIsLoadingTier(false)
      })
      .catch((error) => {
        setIsLoadingTier(false)
        const axiosError = error as AxiosError<BasicResponseDTO>
        console.error(axiosError)
      })
  }

  const copyLabel = (obj: Tier, dataTiers: Tier[]) => {
    let tmpData = { ...obj }
    delete tmpData.heatmap_tier_id
    const tmdStrObj = obj.label.slice(0, obj.label.indexOf("_copy_" + 6))
    const tmdStrObj1 =
      obj.label.includes("_copy_")
        ? obj.label.slice(0, obj.label.indexOf("_copy_"))
        : obj.label
    let tmpNum = 0
    dataTiers.forEach((e) => {
      const tmdStrE = e.label.slice(0, e.label.indexOf("_copy_" + 6))
      const tmdStrE1 =
        e.label.includes("_copy_") ? e.label.slice(0, e.label.indexOf("_copy_")) : e.label
      if (tmdStrObj === tmdStrE || tmdStrObj1 === tmdStrE1) {
        tmpNum++
      }
    })
    if (tmpNum > 1) {
      tmpData = { ...tmpData, label: tmdStrObj1 + "_copy_" + tmpNum }
    } else {
      tmpData = { ...tmpData, label: tmpData.label + "_copy_1" }
    }
    return tmpData
  }

  const cloneTier = async (obj: Tier) => {
    setIsLoading(true)
    await createTierAPI(copyLabel(obj, dataTiers)).catch((error) => {
      const axiosError = error as AxiosError<BasicResponseDTO>
      console.error(axiosError)
    })
    await upDateTiers()
  }

  const deleteTier = async (id: string) => {
    setIsLoading(true)
    await deleteTierAPI(id)
      .then(() => upDateTiers())
      .catch((error) => {
        const axiosError = error as AxiosError<BasicResponseDTO>
        console.error(axiosError)
      })
  }

  const clickCancelModal = () => {
    setIsModalVisible(false)
  }

  return (
    <div className='xm-heatmap-tiers-container'>
      <Button
        className='xm-heatmap-tiers-button'
        onClick={() => {
          showModal(TITLES.NEW)
          setDataEditTier(null)
        }}
      >
        {TITLES.NEW}
      </Button>
      <HeatmapTierTable
        dataTiers={dataTiers}
        isLoading={isLoading}
        getEditTier={getEditTier}
        deleteTier={deleteTier}
        cloneTier={cloneTier}
      />
      <HeatmapTierForms
        isModalVisible={isModalVisible}
        clickCancelModal={clickCancelModal}
        titleModal={titleModal}
        dataEditTier={dataEditTier}
        upDateTiers={upDateTiers}
        currentId={currentId}
        isLoadingTier={isLoadingTier}
        setIsLoading={setIsLoading}
        tierLabels={dataTiers.map((tier) => tier.label)}
      />
    </div>
  )
}

export default HeatmapForm
