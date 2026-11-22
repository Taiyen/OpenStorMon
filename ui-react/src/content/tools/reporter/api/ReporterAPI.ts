import {
  ClassesResponseDTO,
  HwTypesResponseDTO,
  SubsystemsResponseDTO,
} from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { CustomGroupsResponseDTO } from '@dto/customGroup.dto';
import {
  GetReportResponseDTO,
  GetReportsResponseDTO,
  NewReport,
  SaveReportResponseDTO,
  UpdateReport,
} from '@dto/report.dto';
import { DevicesResponseDTO } from '@dto/storageGroups.dto';
import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import { postApi, putApi } from 'src/util/apiCalls';
import { REPORTS_API } from '../interface/constants';

export const getReportsAPI = async (config?: AxiosRequestConfig) => {
  const response = await axios.get<GetReportsResponseDTO>(REPORTS_API.URL, config)
  return response
}

export const getReportCustomGroupAPI = async () => {
  const response = await axios.get<CustomGroupsResponseDTO>(REPORTS_API.CUSTOM_GROUP)
  return response
}

export const getReportByIdAPI = async (id: string) => {
  const response = await axios.get<GetReportResponseDTO>(`${REPORTS_API.URL}/${id}`)
  return response
}

export const createReportAPI = async (data: NewReport) => {
  const response = await postApi<GetReportResponseDTO, NewReport>(REPORTS_API.URL, data)
  return response
}

export const editReportAPI = async (id: string, data: UpdateReport) => {
  const response = await putApi<SaveReportResponseDTO, UpdateReport>(
    REPORTS_API.URL + `/${id}`,
    data
  )
  return response
}

export const deleteReportAPI = async (id: string) => {
  const response = await axios.delete<BasicResponseDTO>(`${REPORTS_API.URL}/${id}`)
  return response
}

export const getItemsFormAPI = async <T>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> => {
  const response = await axios.get<T>(url, config)
  return response
}

export const getPDFbyAPI = async (id: string, config?: AxiosRequestConfig) => {
  const response = await axios.post<Blob>(`/api/reporter/v1/reports/${id}/generate`, undefined, config)
  return response
}

export const getOptionsClassAPI = async () => {
  const response = await axios.get<ClassesResponseDTO>('/api/architecture/v1/classes?active=true')
  return response
}

export const getOptionsDeviceAPI = async () => {
  const response = await axios.get<DevicesResponseDTO>(
    '/api/architecture/v1/items?subsystem=device'
  )
  return response
}

export const getOptionsHWTypeAPI = async (url: string) => {
  const response = await axios.get<HwTypesResponseDTO>(url)
  return response
}

export const getOptionsSubsystemAPI = async (url: string) => {
  const response = await axios.get<SubsystemsResponseDTO>(url)
  return response
}

export const deleteReportHistoryAPI = async (idHistoryItem: string) => {
  const response = await axios.delete(REPORTS_API.FILES + idHistoryItem)
  return response
}

export const getDownloadItemHistoryAPI = async (id: string, config?: AxiosRequestConfig) => {
  const response = await axios.get<Blob>(REPORTS_API.FILES + `${id}/download`, config)
  return response
}
