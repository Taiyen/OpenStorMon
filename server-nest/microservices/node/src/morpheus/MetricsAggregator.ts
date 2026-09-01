import type { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ObjectHierarchyHelper } from './helpers/ObjectHierarchyHelper';
import { ApplianceProcessor } from './processors/ApplianceProcessor';
import { ClusterProcessor } from './processors/ClusterProcessor';
import { CloudProcessor } from './processors/CloudProcessor';
import { HostProcessor } from './processors/HostProcessor';
import { VmProcessor } from './processors/VmProcessor';
import { VolumeProcessor } from './processors/VolumeProcessor';
import { NetworkProcessor } from './processors/NetworkProcessor';
import { DatastoreProcessor } from './processors/DatastoreProcessor';
import { StatusMapper } from './helpers/StatusMapper';
import type { MorpheusFetchedData, MorpheusCpuTimeCache, MorpheusVolume } from './Types';

export class MetricsAggregator {
  private readonly applianceProcessor: ApplianceProcessor;
  private readonly clusterProcessor: ClusterProcessor;
  private readonly hostProcessor: HostProcessor;
  private readonly vmProcessor: VmProcessor;
  private readonly cloudProcessor: CloudProcessor;
  private readonly volumeProcessor: VolumeProcessor;
  private readonly datastoreProcessor: DatastoreProcessor;
  private readonly networkProcessor: NetworkProcessor;

  constructor(
    private readonly hostcfgId: string,
    alias: string,
    private readonly logger: ServiceLogger
  ) {
    ObjectHierarchyHelper.setLogger(logger);
    this.applianceProcessor = new ApplianceProcessor(hostcfgId, logger, alias);
    this.clusterProcessor = new ClusterProcessor(hostcfgId, logger);
    this.hostProcessor = new HostProcessor(hostcfgId, logger);
    this.vmProcessor = new VmProcessor(hostcfgId, logger);
    this.cloudProcessor = new CloudProcessor(hostcfgId, logger);
    this.volumeProcessor = new VolumeProcessor(hostcfgId, logger);
    this.datastoreProcessor = new DatastoreProcessor(hostcfgId, logger);
    this.networkProcessor = new NetworkProcessor(hostcfgId, logger);
  }

  private static getVolumeKey(volume: MorpheusVolume, clusterId: number): string {
    if (volume.uuid) {
      return `uuid_${String(volume.uuid)}`;
    }
    return `cluster_${clusterId}_id_${String(volume.id)}`;
  }

  private buildVolumeHostItemMap(data: {
    servers: MorpheusFetchedData['servers'];
    serverClusterMap: Map<number, number>;
  }): Map<string, string[]> {
    const map = new Map<string, Set<string>>();
    const hostIdToItemId = new Map<number, string>();
    for (const server of data.servers) {
      if (!ObjectHierarchyHelper.isHost(server, data.serverClusterMap)) {
        continue;
      }
      const hostUuid = ObjectHierarchyHelper.entityId(server, String(server.id));
      hostIdToItemId.set(server.id, `${this.hostcfgId}_host_${hostUuid}`);
    }

    for (const server of data.servers) {
      const hostItemId = hostIdToItemId.get(server.id);
      if (!hostItemId) {
        continue;
      }
      const hostClusterId = data.serverClusterMap.get(server.id) ?? server.id;
      for (const volume of server.volumes ?? []) {
        const candidateKeys = new Set<string>([MetricsAggregator.getVolumeKey(volume, hostClusterId)]);
        for (const key of candidateKeys) {
          const knownHosts = map.get(key) ?? new Set<string>();
          knownHosts.add(hostItemId);
          map.set(key, knownHosts);
        }
      }
    }
    const normalized = new Map<string, string[]>();
    for (const [volumeKey, hostItemIds] of map.entries()) {
      normalized.set(volumeKey, [...hostItemIds]);
    }
    this.logger.debug(
      `Volume-host map generated: ${normalized.size} volume keys, ${[...normalized.values()].reduce((acc, v) => acc + v.length, 0)} links`,
      1
    );
    return normalized;
  }

  /** Map server numeric ID -> host item_id (for DatastoreProcessor locations binding). */
  private buildServerIdToHostItemId(data: {
    servers: MorpheusFetchedData['servers'];
    serverClusterMap: Map<number, number>;
  }): Map<number, string> {
    const map = new Map<number, string>();
    for (const server of data.servers) {
      if (!ObjectHierarchyHelper.isHost(server, data.serverClusterMap)) {
        continue;
      }
      const hostUuid = ObjectHierarchyHelper.entityId(server, String(server.id));
      map.set(server.id, `${this.hostcfgId}_host_${hostUuid}`);
    }
    return map;
  }

  generateArchitecture(data: MorpheusFetchedData) {
    const { clusters, servers, instances } = data;
    const serverClusterMap = ObjectHierarchyHelper.buildServerClusterMap(clusters);
    const zoneIdToUuid = ObjectHierarchyHelper.buildZoneIdToUuidMap(data.zones);
    const clusterIdToUuid = ObjectHierarchyHelper.buildClusterIdToUuidMap(clusters);
    const clusterIdToZoneUuid = ObjectHierarchyHelper.buildClusterIdToZoneUuidMap(clusters, zoneIdToUuid);
    const instanceHostMap = ObjectHierarchyHelper.buildInstanceHostMap(instances, servers);
    const hosts = servers.filter(s => ObjectHierarchyHelper.isHost(s, serverClusterMap));
    const volumeHostItemMap = this.buildVolumeHostItemMap({ servers, serverClusterMap });
    const serverIdToHostItemId = this.buildServerIdToHostItemId({ servers, serverClusterMap });

    const volumeNodes = this.volumeProcessor.generateArchitecture({
      clusterVolumes: data.clusterVolumes,
      clusterIdToUuid,
      clusterIdToZoneUuid,
      volumeHostItemMap,
    });
    this.logger.debug(
      `Volume architecture: ${volumeNodes.length} nodes from ${data.clusterVolumes.size} clusters`,
      1
    );

    const architecture = [
      ...this.applianceProcessor.generateArchitecture(data),
      ...this.cloudProcessor.generateArchitecture({ zones: data.zones }),
      ...this.clusterProcessor.generateArchitecture({ clusters, clusterIdToZoneUuid }),
      ...this.hostProcessor.generateArchitecture({ hosts, serverClusterMap, clusterIdToUuid, clusterIdToZoneUuid }),
      ...this.vmProcessor.generateArchitecture({
        instances,
        instanceDetails: data.instanceDetails,
        instanceHostMap,
        servers,
        serverClusterMap,
        clusterIdToUuid,
        clusterIdToZoneUuid,
        zoneIdToUuid,
      }),
      ...volumeNodes,
      ...this.datastoreProcessor.generateArchitecture({
        dataStores: data.dataStores,
        zoneIdToUuid,
        serverIdToHostItemId,
        serverClusterMap,
        clusterIdToUuid,
      }),
      ...this.networkProcessor.generateArchitecture({
        networks: data.networks,
        clusters,
        zones: data.zones,
        servers,
        serverClusterMap,
      }),
    ];
    for (const node of architecture) {
      node.hostcfg_id = this.hostcfgId;
    }
    this.logger.debug(`Architecture generated: ${architecture.length} nodes`, 1);
    return architecture;
  }

  generateConf(data: MorpheusFetchedData): Record<string, Record<string, string>> {
    const { clusters, servers, instances } = data;
    const serverClusterMap = ObjectHierarchyHelper.buildServerClusterMap(clusters);
    const clusterIdToUuid = ObjectHierarchyHelper.buildClusterIdToUuidMap(clusters);
    const clusterIdToName = new Map<number, string>(
      clusters.map(c => [c.id, c.name || ''] as [number, string])
    );
    const instanceHostMap = ObjectHierarchyHelper.buildInstanceHostMap(instances, servers);
    const hosts = servers.filter(s => ObjectHierarchyHelper.isHost(s, serverClusterMap));
    const conf: Record<string, Record<string, string>> = {};
    const merge = (partial: Record<string, Record<string, string>>) => {
      for (const [key, val] of Object.entries(partial)) {
        if (!conf[key]) {
          conf[key] = {};
        }
        Object.assign(conf[key], val);
      }
    };
    merge(this.applianceProcessor.generateConf(data));
    merge(this.clusterProcessor.generateConf(clusters));
    merge(this.hostProcessor.generateConf({ hosts, serverClusterMap, clusterIdToName }));
    merge(this.vmProcessor.generateConf({ instances, instanceDetails: data.instanceDetails, instanceHostMap, servers }));
    merge(
      this.cloudProcessor.generateConf({
        zones: data.zones,
        zoneResourcePools: data.zoneResourcePools,
      })
    );
    merge(this.volumeProcessor.generateConf({ clusterVolumes: data.clusterVolumes, clusterIdToUuid }));
    merge(this.datastoreProcessor.generateConf({ dataStores: data.dataStores }));
    merge(
      this.networkProcessor.generateConf({
        networks: data.networks,
        clusters,
        servers,
        serverClusterMap,
      })
    );
    this.logger.debug(`Configuration generated: ${Object.keys(conf).length} items`, 1);
    return conf;
  }

  generatePerf(data: MorpheusFetchedData, previousCpuTimes: MorpheusCpuTimeCache = {}) {
    const timestamp = Math.floor(Date.now() / 1000);
    const { clusters, servers, instances } = data;
    const serverClusterMap = ObjectHierarchyHelper.buildServerClusterMap(clusters);
    const hosts = servers.filter(s => ObjectHierarchyHelper.isHost(s, serverClusterMap));
    const perf: Record<string, Record<string, Record<number, Record<string, number | null>>>> = {};
    const merge = (partial: Record<string, Record<string, Record<number, Record<string, number | null>>>>) => {
      for (const [subsystem, items] of Object.entries(partial)) {
        if (!perf[subsystem]) {
          perf[subsystem] = {};
        }
        Object.assign(perf[subsystem], items);
      }
    };
    merge(this.applianceProcessor.generatePerf(data, timestamp));
    const instanceHostMap = ObjectHierarchyHelper.buildInstanceHostMap(instances, servers);
    merge(this.clusterProcessor.generatePerf(
      clusters,
      hosts,
      serverClusterMap,
      data.dataStores,
      instances,
      data.instanceDetails,
      instanceHostMap,
      timestamp
    ));
    const hostResult = this.hostProcessor.generatePerf({ hosts }, timestamp, previousCpuTimes);
    merge(hostResult.perf);
    merge(
      this.vmProcessor.generatePerf(
        { instances, instanceDetails: data.instanceDetails, servers, instanceStats: data.instanceStats },
        timestamp
      )
    );
    merge(this.volumeProcessor.generatePerf({ clusterVolumes: data.clusterVolumes }, timestamp));
    merge(this.datastoreProcessor.generatePerf({ dataStores: data.dataStores }, timestamp));
    this.logger.debug(`Performance generated: ${Object.keys(perf).length} subsystems`, 1);
    return { morpheus: perf, newCpuTimes: hostResult.newCpuTimes };
  }

  getHealthStatus(data: MorpheusFetchedData) {
    const { clusters, servers, instances } = data;
    const serverClusterMap = ObjectHierarchyHelper.buildServerClusterMap(clusters);
    const hosts = servers.filter(s => ObjectHierarchyHelper.isHost(s, serverClusterMap));
    const statuses: { item_id: string; label: string; status: string; data?: string; type?: string }[] = [];
    statuses.push(...this.applianceProcessor.generateHealthStatus(data));
    statuses.push(...this.clusterProcessor.generateHealthStatus(clusters));
    statuses.push(...this.hostProcessor.generateHealthStatus({ hosts }));
    statuses.push(...this.vmProcessor.generateHealthStatus({ instances, instanceDetails: data.instanceDetails, servers }));
    statuses.push(
      ...this.cloudProcessor.generateHealthStatus({
        zones: data.zones,
      })
    );
    statuses.push(...this.volumeProcessor.generateHealthStatus({ clusterVolumes: data.clusterVolumes }));
    statuses.push(...this.datastoreProcessor.generateHealthStatus({ dataStores: data.dataStores }));
    statuses.push(
      ...this.networkProcessor.generateHealthStatus({
        networks: data.networks,
        clusters,
        servers,
        serverClusterMap,
      })
    );

    const deviceIdx = statuses.findIndex(s => s.item_id === this.hostcfgId);
    if (deviceIdx >= 0) {
      statuses[deviceIdx] = StatusMapper.mergeDeviceHealth(
        {
          item_id: statuses[deviceIdx].item_id,
          label: statuses[deviceIdx].label ?? '',
          status: statuses[deviceIdx].status,
          data: statuses[deviceIdx].data ?? '',
        },
        statuses.map(s => ({
          item_id: s.item_id,
          label: s.label,
          status: s.status,
          data: s.data ?? '',
        })),
        this.hostcfgId,
      );
    }

    const hsData: Record<string, { label: string; type: string; status: string; data: string }> = {};
    for (const s of statuses) {
      hsData[s.item_id] = {
        label: s.label,
        type: 'health',
        status: s.status,
        data: s.data || '',
      };
    }
    this.logger.debug(`Health status generated: ${statuses.length} entries`, 1);
    return { statuses, data: hsData };
  }
}
