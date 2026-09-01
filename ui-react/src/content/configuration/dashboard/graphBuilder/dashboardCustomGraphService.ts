import {
  CreateDashboardCustomGraphDTO,
  DashboardCustomGraphPreviewDTO,
  DashboardCustomGraphResponseDTO,
} from '@dto/dashboard.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { API_URL } from 'src/data/Api';
import { deleteApi, getApi, postApi, putApi } from 'src/util/apiCalls';

export function listCustomGraphs(signal: AbortSignal) {
  return getApi<DashboardCustomGraphPreviewDTO>(API_URL.DASHBOARD_CUSTOM_GRAPHS, signal);
}

export function getCustomGraph(id: string, signal?: AbortSignal) {
  return getApi<DashboardCustomGraphResponseDTO>(`${API_URL.DASHBOARD_CUSTOM_GRAPH}/${id}`, signal);
}

export function createCustomGraph(data: CreateDashboardCustomGraphDTO) {
  return postApi<DashboardCustomGraphResponseDTO, CreateDashboardCustomGraphDTO>(API_URL.DASHBOARD_CUSTOM_GRAPH, data);
}

export function updateCustomGraph(id: string, data: CreateDashboardCustomGraphDTO) {
  return putApi<DashboardCustomGraphResponseDTO, CreateDashboardCustomGraphDTO>(`${API_URL.DASHBOARD_CUSTOM_GRAPH}/${id}`, data);
}

export function deleteCustomGraph(id: string) {
  return deleteApi<BasicResponseDTO>(`${API_URL.DASHBOARD_CUSTOM_GRAPH}/${id}`);
}
