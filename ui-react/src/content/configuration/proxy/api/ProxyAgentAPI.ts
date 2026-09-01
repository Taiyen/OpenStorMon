import { HostCfgsResponseDTO } from "@dto/hostCfgResponse.dto"
import { ProxySyncResponse } from "@dto/proxy.dto"
import {
  SaveTargetDestination,
  TargetDestinationResponseDTO,
  TargetDestinationsResponseDTO,
} from "@dto/targetDestination.dto"
import { TokenRequestDTO, TokenRequestWithURLDTO } from "@dto/tokenRequest.dto"
import { TokenResponseMetricsPort } from "@dto/tokenResponse.dto"
import axios from "axios"
import { postApi, putApi } from "src/util/apiCalls"

enum PROXY_AGENT {
  URLS = "/api/configuration/v1/destinations",
  URL = "/api/configuration/v1/destination",
  SYNC_TABLE = "/api/configuration/v1/proxy/table",
  HOST_CFG = "/api/configuration/v1/hostcfg",
  PROXY_TOKEN = "/api/configuration/v1/destination/token",
  PROXY_TOKEN_REMOTE = "/api/token/v1/generate/proxy"
}

export const getDataDestinationsAPI = async () => {
  try {
    const response = await axios.get<TargetDestinationsResponseDTO>(PROXY_AGENT.URLS)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}

export const postProxyToken = async (data: TokenRequestDTO, url: string) => {
  try {
    const baseUrl = url.split("/dashboard")[0];
    const response = await postApi<TokenResponseMetricsPort, TokenRequestWithURLDTO>(
      PROXY_AGENT.PROXY_TOKEN,
      {
        ...data,
        url: baseUrl + PROXY_AGENT.PROXY_TOKEN_REMOTE
      }
    );
    return response;
  } catch (error) {
    console.error(error);
    throw error;
  }
}

export const proxySyncTable = async () => {
  try {
    const response = await axios.get<ProxySyncResponse>(PROXY_AGENT.SYNC_TABLE)
    return response
  }
  catch (error) {
    console.error(error)
    throw error
  }

}

export const getHostCfgAPI = async () => {
  try {
    const response = await axios.get<HostCfgsResponseDTO>(PROXY_AGENT.HOST_CFG)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const postDataDestinationsAPI = async (data: SaveTargetDestination) => {
  try {
    const response = await postApi<TargetDestinationResponseDTO, SaveTargetDestination>(
      PROXY_AGENT.URLS,
      data
    )
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const putDataDestinationsAPI = async (id: string, data: SaveTargetDestination) => {
  try {
    const response = await putApi<TargetDestinationResponseDTO, SaveTargetDestination>(
      PROXY_AGENT.URL + `/${id}`,
      data
    )
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
export const deleteDataDestinationsAPI = async (id: string) => {
  try {
    const response = await axios.delete(PROXY_AGENT.URL + `/${id}`)
    return response
  } catch (error) {
    console.error(error)
    throw error
  }
}
