import { RequestMethod } from '@xormon/request/request.builder';
import type { F5SchemaMapping } from './Types';

/**
 * Registry of every REST endpoint id this microservice knows about.
 * Single source of truth for path + method, mirroring FortigateEndpoints.ts.
 * Add more operation ids here as more subsystems are collected.
 */
export const F5Endpoints: F5SchemaMapping = {
  version: { url: '/mgmt/tm/sys/version', method: RequestMethod.GET },
  nodeList: { url: '/mgmt/tm/ltm/node', method: RequestMethod.GET },
  nodeStats: { url: '/mgmt/tm/ltm/node/stats', method: RequestMethod.GET },
  poolList: { url: '/mgmt/tm/ltm/pool', method: RequestMethod.GET },
  poolStats: { url: '/mgmt/tm/ltm/pool/stats', method: RequestMethod.GET },
  cpu: { url: '/mgmt/tm/sys/cpu', method: RequestMethod.GET },
  memory: { url: '/mgmt/tm/sys/memory', method: RequestMethod.GET },
  // Device performance as a real BIG-IP serves it (same requests as F5 Telemetry Streaming).
  performanceConnections: { url: '/mgmt/tm/sys/performance/connections/stats?options=detail', method: RequestMethod.GET },
  performanceThroughput: { url: '/mgmt/tm/sys/performance/throughput/stats?options=detail', method: RequestMethod.GET },
  // Fallback when the requests above answer 404 - the F5 simulator only serves these, in its own shape.
  performanceAllStatsLegacy: { url: '/mgmt/tm/sys/performance/all-stats', method: RequestMethod.GET },
  performanceThroughputLegacy: { url: '/mgmt/tm/sys/performance/throughput', method: RequestMethod.GET },
  cmDevice: { url: '/mgmt/tm/cm/device', method: RequestMethod.GET },
  syncStatus: { url: '/mgmt/tm/cm/sync-status', method: RequestMethod.GET },
  virtualServerList: { url: '/mgmt/tm/ltm/virtual', method: RequestMethod.GET },
  virtualServerStats: { url: '/mgmt/tm/ltm/virtual/stats', method: RequestMethod.GET },
  virtualAddressList: { url: '/mgmt/tm/ltm/virtual-address', method: RequestMethod.GET },
  interfaceList: { url: '/mgmt/tm/net/interface', method: RequestMethod.GET },
  interfaceStats: { url: '/mgmt/tm/net/interface/stats', method: RequestMethod.GET },
  trunkList: { url: '/mgmt/tm/net/trunk', method: RequestMethod.GET },
  trunkStats: { url: '/mgmt/tm/net/trunk/stats', method: RequestMethod.GET },
  vlanList: { url: '/mgmt/tm/net/vlan', method: RequestMethod.GET },
  vlanStats: { url: '/mgmt/tm/net/vlan/stats', method: RequestMethod.GET },
  selfList: { url: '/mgmt/tm/net/self', method: RequestMethod.GET },
};
