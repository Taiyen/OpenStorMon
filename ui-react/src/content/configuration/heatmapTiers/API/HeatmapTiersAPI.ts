import { Tier, TierBase, TierResponseDTO, TiersResponseDTO } from "@dto/heatmap.dto"
import axios, { AxiosResponse } from "axios"
import { postApi, putApi } from "src/util/apiCalls"
import { TIERS_API_URL } from "../interfaces/constants"

export const getTiersAPI = async (): Promise<TiersResponseDTO> => {
  try {
    const response = await axios.get<TiersResponseDTO>(TIERS_API_URL.TIERS_API)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const createTierAPI = async (data: TierBase): Promise<AxiosResponse<TierResponseDTO>> => {
  try {
    const response = await postApi<TierResponseDTO, TierBase>(TIERS_API_URL.TIERS_API, data)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const deleteTierAPI = async (id: string): Promise<TiersResponseDTO> => {
  try {
    const response = await axios.delete<TiersResponseDTO>(`${TIERS_API_URL.TIERS_API}/${id}`)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const getEditTierAPI = async (id: string): Promise<TierResponseDTO> => {
  try {
    const response = await axios.get<TierResponseDTO>(`${TIERS_API_URL.TIERS_API}/${id}`)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const putEditTierAPI = async (
  id: string,
  data: Tier
): Promise<AxiosResponse<TierResponseDTO>> => {
  try {
    const response = await putApi<TierResponseDTO, TierBase>(
      `${TIERS_API_URL.TIERS_API}/${id}`,
      data
    )
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
