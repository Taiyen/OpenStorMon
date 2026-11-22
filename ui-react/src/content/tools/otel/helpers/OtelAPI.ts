import { IMetric, ItemGroupMetricRequest, MetricsResponseDTO, Property, PropsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import {
  CreateOtelDestinationDTO,
  OtelDestinationDetail,
  OtelExportSelection,
  OtelGranularity,
  OtelPlatformPreset,
  OtelTestDestinationDTO,
  OtelTestResponseDTO,
  OtelVolumeEstimate,
} from '@dto/otel.dto';
import axios from 'axios';
import { API_URL } from 'src/data/Api';
import { deleteApi, postApi, putApi } from 'src/util/apiCalls';

interface OtelResponse<T> extends BasicResponseDTO {
  data: T;
}

export const getOtelPlatforms = async () => {
  const response = await axios.get<OtelResponse<OtelPlatformPreset[]>>(API_URL.OTEL_PLATFORMS);
  return response.data.data;
};

export const getOtelLicensedTechnologies = async () => {
  const response = await axios.get<OtelResponse<string[]>>(API_URL.OTEL_LICENSED);
  return response.data.data ?? [];
};

export const getOtelDestinations = async () => {
  const response = await axios.get<OtelResponse<OtelDestinationDetail[]>>(API_URL.OTEL_DESTINATIONS);
  return response.data.data;
};

export const getOtelDestination = async (id: string) => {
  const response = await axios.get<OtelResponse<OtelDestinationDetail>>(`${API_URL.OTEL_DESTINATIONS}/${id}`);
  return response.data.data;
};

export const getOtelGranularities = async (cls: string, subsystem: string, hwType?: string) => {
  const query = hwType ? `?hw_type=${encodeURIComponent(hwType)}` : '';
  const response = await axios.get<OtelResponse<OtelGranularity[]>>(
    `${API_URL.OTEL_GRANULARITIES}/${encodeURIComponent(cls)}/${encodeURIComponent(subsystem)}${query}`
  );
  return response.data.data ?? [];
};

export const getOtelMetrics = async (request: ItemGroupMetricRequest): Promise<IMetric[]> => {
  const response = await postApi<MetricsResponseDTO, ItemGroupMetricRequest>(
    `${API_URL.ARCHITECTURE}/metrics?type=exporter`,
    request
  );
  return response.data.data ?? [];
};

export const getOtelProperties = async (request: ItemGroupMetricRequest): Promise<Property[]> => {
  const response = await postApi<PropsResponseDTO, ItemGroupMetricRequest>(
    `${API_URL.CONFIGURATION}/props?type=exporter`,
    request
  );
  return response.data.data ?? [];
};

export const createOtelDestination = async (data: CreateOtelDestinationDTO) => {
  const response = await postApi<OtelResponse<OtelDestinationDetail>, CreateOtelDestinationDTO>(
    API_URL.OTEL_DESTINATIONS,
    data
  );
  return response.data;
};

export const updateOtelDestination = async (id: string, data: CreateOtelDestinationDTO) => {
  const response = await putApi<OtelResponse<OtelDestinationDetail>, CreateOtelDestinationDTO>(
    `${API_URL.OTEL_DESTINATIONS}/${id}`,
    data
  );
  return response.data;
};

export const setOtelDestinationEnabled = async (id: string, enabled: boolean) => {
  const response = await putApi<OtelResponse<OtelDestinationDetail>, { enabled: boolean; }>(
    `${API_URL.OTEL_DESTINATIONS}/${id}/enabled`,
    { enabled }
  );
  return response.data;
};

export const deleteOtelDestination = async (id: string) => {
  const response = await deleteApi<BasicResponseDTO>(`${API_URL.OTEL_DESTINATIONS}/${id}`);
  return response.data;
};

export const testOtelDestination = async (data: OtelTestDestinationDTO, signal?: AbortSignal) => {
  const response = await axios.post<OtelTestResponseDTO>(`${API_URL.OTEL_DESTINATIONS}/test`, data, { signal });
  return response.data.data ?? [];
};

export const estimateOtelVolume = async (selection: OtelExportSelection) => {
  const response = await postApi<OtelResponse<OtelVolumeEstimate>, OtelExportSelection>(
    API_URL.OTEL_ESTIMATE,
    selection
  );
  return response.data.data;
};
