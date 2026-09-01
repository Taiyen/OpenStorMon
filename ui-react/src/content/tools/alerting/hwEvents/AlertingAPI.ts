import { BasicResponseDTO } from "@dto/basicResponse.dto"
import axios from "axios"

export const getTestMailAlerting = async (): Promise<BasicResponseDTO> => {
  try {
    const response = await axios.get<BasicResponseDTO>(`/api/alerting/v1/hw/test`)
    return response.data
  } catch (error) {
    console.error(error)
    throw error
  }
}

