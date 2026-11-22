import { BasicResponseDTO } from "@dto/basicResponse.dto"
import { ExporterDetailResponseDTO, ExporterHistoryResponseDTO, SaveExport } from "@dto/exporter.dto"
import axios, { AxiosRequestConfig } from "axios"
import { API_URL } from "src/data/Api"
import { postApi, putApi } from "src/util/apiCalls"


export interface ExportsResponse<T> extends BasicResponseDTO {
  data: T
}

export const getExportsAPI = async<T>(api: string, config?: AxiosRequestConfig) => {
  const response = await axios.get<ExportsResponse<T>>(api, config)
  return response.data
}

export const createPostAPI = async (
  api: string,
  data: SaveExport,
  config?: AxiosRequestConfig
) => {
  try {
    const response = await postApi<ExporterDetailResponseDTO, SaveExport>(api, data, config)
    return response.data
  } catch (error) {
    throw error
  }
}

export const repeatExporterAPI = async (id: string, config?: AxiosRequestConfig) => {
  try {
    const response = await axios.get<Blob>(`${API_URL.EXPORTER}/${id}`, config)
    return response
  } catch (error) {
    throw error
  }
}

export const deleteExportAPI = async (
  id: string
) => {
  try {
    const response = await axios.delete<ExporterHistoryResponseDTO>(`${API_URL.EXPORTER}/${id}`)
    return response
  } catch (error) {
    throw error
  }
}

export const editExporterAPI = async (id: string, data: SaveExport) => {
  try {
    const response = await putApi<BasicResponseDTO, SaveExport>(`${API_URL.EXPORTER}/${id}`, data)
    return response
  } catch (error) {
    throw error
  }
}
