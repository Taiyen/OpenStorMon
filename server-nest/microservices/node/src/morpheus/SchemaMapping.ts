import { RequestMethod } from '@xormon/request/request.builder';
import type { MorpheusSchemaMapping } from './Types';

export const morpheusSchemaMapping: MorpheusSchemaMapping = {
  health: {
    url: '/api/health',
    method: RequestMethod.GET,
    paginated: false,
    rootKey: 'health',
  },
  instanceStats: {
    url: '/api/instances/stats',
    method: RequestMethod.GET,
    paginated: false,
    rootKey: 'instanceStats',
  },
  zones: {
    url: '/api/zones',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'zones',
  },
  zoneResourcePools: {
    url: '/api/zones/{zoneId}/resource-pools',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'resourcePools',
    parentParam: 'zoneId',
  },
  clusters: {
    url: '/api/clusters',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'clusters',
  },
  servers: {
    url: '/api/servers',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'servers',
  },
  serverDetail: {
    url: '/api/servers/{serverId}',
    method: RequestMethod.GET,
    paginated: false,
    rootKey: 'server',
    parentParam: 'serverId',
  },
  instances: {
    url: '/api/instances',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'instances',
  },
  instanceDetail: {
    url: '/api/instances/{instanceId}',
    method: RequestMethod.GET,
    paginated: false,
    rootKey: 'instance',
    parentParam: 'instanceId',
  },
  networks: {
    url: '/api/networks',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'networks',
  },
  clusterVolumes: {
    url: '/api/clusters/{clusterId}/volumes',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'volumes',
    parentParam: 'clusterId',
  },
  dataStores: {
    url: '/api/data-stores',
    method: RequestMethod.GET,
    paginated: true,
    rootKey: 'datastores',
  },
};
