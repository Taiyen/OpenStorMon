import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusCluster, MorpheusDataStore, MorpheusInstance, MorpheusServer } from '../Types';

export class ClusterProcessor extends BaseProcessor {
  generateArchitecture(data: {
    clusters: MorpheusCluster[];
    clusterIdToZoneUuid: Map<number, string>;
  }): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const { clusters, clusterIdToZoneUuid } = data;
    const nodes: ReturnType<typeof ObjectHierarchyHelper.createNode>[] = [];
    for (const cluster of clusters) {
      const cUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const clusterItemId = `${hId}_cluster_${cUuid}`;
      const zoneUuid = clusterIdToZoneUuid.get(cluster.id);
      if (!zoneUuid) {
        continue;
      }
      const cloudId = `${hId}_cloud_${zoneUuid}`;
      const parentFolder = `${cloudId}_clusters`;
      nodes.push(
        ObjectHierarchyHelper.createNode(clusterItemId, cluster.name || cUuid, 'cluster', cUuid, [
          hId,
          cloudId,
          parentFolder,
        ])
      );
      const subs = [
        { sid: '_hosts', label: 'Hosts', sub: 'hosts' as const },
        { sid: '_vms', label: 'VMs', sub: 'vms' as const },
      ];
      for (const s of subs) {
        const fid = `${clusterItemId}${s.sid}`;
        nodes.push(
          ObjectHierarchyHelper.createNode(fid, s.label, s.sub, fid, [hId, cloudId, parentFolder, clusterItemId])
        );
      }
    }
    return nodes;
  }

  generateConf(clusters: MorpheusCluster[]): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const result: Record<string, Record<string, string>> = {};
    for (const cluster of clusters) {
      const cUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const itemId = `${hId}_cluster_${cUuid}`;
      // type may be either a string (legacy) or an object with name/code; the code is more
      // stable across Morpheus versions, so emit it explicitly as cluster_type_code.
      const clusterTypeCode = typeof cluster.type === 'object' && cluster.type
        ? (cluster.type.code ?? '')
        : '';
      const cloudType = cluster.zone?.zoneType
        ? this.extractString(cluster.zone.zoneType)
        : '';
      result[itemId] = {
        name: cluster.name || '',
        type: this.extractString(cluster.type),
        cluster_type_code: clusterTypeCode,
        status: cluster.status || '',
        status_message: cluster.statusMessage || '',
        layout: this.extractString(cluster.layout),
        zone_name: cluster.zone?.name || '',
        cloud_type: cloudType,
        visibility: cluster.visibility || '',
        managed: cluster.managed != null ? String(cluster.managed) : '',
        provision_complete:
          cluster.provisionComplete != null ? String(cluster.provisionComplete) : '',
        inventory_level: cluster.inventoryLevel || '',
        tenant_name: cluster.account?.name || '',
        owner_name: cluster.owner?.username || cluster.owner?.name || '',
        created_by: cluster.createdBy?.username || cluster.createdBy?.name || '',
        servers_count: String(cluster.servers?.length ?? 0),
        last_sync: this.formatTimestamp(cluster.lastSync),
        last_updated: this.formatTimestamp(cluster.lastUpdated),
        date_created: this.formatTimestamp(cluster.dateCreated),
        description: cluster.description || '',
      };
    }
    return result;
  }

  /**
   * Aggregate datastore capacity per cluster via MorpheusDataStore.locations[].refId.
   * Shared datastores (NFS, iSCSI, Ceph) are counted ONCE per cluster even if multiple
   * hosts report them - avoids the 2-5x over-count that a sum of host.stats.maxStorage
   * would produce in enterprise shared-storage environments.
   *
   * Keyed by datastore.id (primitive) rather than object reference so that any future
   * merge/paginate path that produces two MorpheusDataStore objects for the same id
   * still dedups correctly.
   */
  private static buildDatastoresByCluster(
    dataStores: MorpheusDataStore[],
    serverClusterMap: Map<number, number>
  ): { byCluster: Map<number, Set<number>>; byId: Map<number, MorpheusDataStore> } {
    const byId = new Map<number, MorpheusDataStore>(dataStores.map(ds => [ds.id, ds]));
    const byCluster = new Map<number, Set<number>>();
    for (const ds of dataStores) {
      const bound = new Set<number>();
      for (const loc of ds.locations ?? []) {
        // Defensive: probe data only uses refType === 'ComputeServer', but if Morpheus
        // ever starts publishing other refType values (ComputeCluster, storage target)
        // their numeric refIds would collide with the server id space and wrongly bind
        // datastores to clusters. Filter explicitly.
        if (loc.refType !== 'ComputeServer') {
          continue;
        }
        const cid = loc.refId != null ? serverClusterMap.get(loc.refId) : undefined;
        if (cid !== undefined) {
          bound.add(cid);
        }
      }
      for (const cid of bound) {
        const set = byCluster.get(cid) ?? new Set<number>();
        set.add(ds.id);
        byCluster.set(cid, set);
      }
    }
    return { byCluster, byId };
  }

  /** Resolve Morpheus cluster numeric id for an instance (direct cluster ref or via host). */
  private static resolveInstanceClusterId(
    instance: MorpheusInstance,
    instanceHostMap: Map<number, number>,
    serverClusterMap: Map<number, number>
  ): number | undefined {
    if (instance.cluster?.id != null) {
      return instance.cluster.id;
    }
    const hostId = instanceHostMap.get(instance.id);
    if (hostId != null) {
      return serverClusterMap.get(hostId);
    }
    return undefined;
  }

  /** True when any VM container server reports powered on (same rule as host inventory). */
  private static isInstanceRunning(instance: MorpheusInstance): boolean {
    if (instance.containerDetails?.length) {
      return instance.containerDetails.some(cd => {
        const ps = (cd.server?.powerState ?? '').toLowerCase();
        return ps === 'on' || ps === 'poweredon';
      });
    }
    const status = (instance.status ?? '').toLowerCase();
    return status === 'running';
  }

  private static buildVmCountsByCluster(
    instances: MorpheusInstance[],
    instanceDetails: Map<number, MorpheusInstance>,
    instanceHostMap: Map<number, number>,
    serverClusterMap: Map<number, number>
  ): Map<number, { vmCount: number; runningVmCount: number }> {
    const vmsByCluster = new Map<number, { vmCount: number; runningVmCount: number }>();
    for (const inst of instances) {
      const merged = { ...inst, ...instanceDetails.get(inst.id) };
      const clusterId = ClusterProcessor.resolveInstanceClusterId(merged, instanceHostMap, serverClusterMap);
      if (clusterId === undefined) {
        continue;
      }
      const entry = vmsByCluster.get(clusterId) ?? { vmCount: 0, runningVmCount: 0 };
      entry.vmCount += 1;
      if (ClusterProcessor.isInstanceRunning(merged)) {
        entry.runningVmCount += 1;
      }
      vmsByCluster.set(clusterId, entry);
    }
    return vmsByCluster;
  }

  generatePerf(
    clusters: MorpheusCluster[],
    hosts: MorpheusServer[],
    serverClusterMap: Map<number, number>,
    dataStores: MorpheusDataStore[],
    instances: MorpheusInstance[],
    instanceDetails: Map<number, MorpheusInstance>,
    instanceHostMap: Map<number, number>,
    timestamp: number
  ): Record<string, Record<string, Record<number, Record<string, number | null>>>> {
    const hId = this.hostcfgId;

    const { byCluster: datastoreIdsByCluster, byId: dataStoreById } =
      ClusterProcessor.buildDatastoresByCluster(dataStores, serverClusterMap);

    const vmsByCluster = ClusterProcessor.buildVmCountsByCluster(
      instances,
      instanceDetails,
      instanceHostMap,
      serverClusterMap
    );

    // Group hosts by cluster for host_count / running_host_count inventory signals.
    const hostsByCluster = new Map<number, MorpheusServer[]>();
    for (const host of hosts) {
      const cid = serverClusterMap.get(host.id);
      if (cid === undefined) {
        continue;
      }
      const arr = hostsByCluster.get(cid) ?? [];
      arr.push(host);
      hostsByCluster.set(cid, arr);
    }

    const perfData: Record<string, Record<number, Record<string, number | null>>> = {};
    for (const cluster of clusters) {
      if (!cluster.workerStats) {
        continue;
      }
      const ws = cluster.workerStats;
      const cUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const itemId = `${hId}_cluster_${cUuid}`;

      // ---- Memory -----------------------------------------------------
      const usedMem = ws.usedMemory ?? null;
      const maxMem = ws.maxMemory ?? null;
      const reservedMem = ws.reservedMemory ?? null;
      const hostReservedMem = ws.hostReservedMemory ?? null;
      // Unified with HostProcessor: if reservedMemory is unknown we do not infer
      // commitment from hypervisor overhead alone - return null to signal "unknown"
      // rather than a half-truth.
      const committedMem = reservedMem != null
        ? reservedMem + (hostReservedMem ?? 0)
        : null;
      const memoryUsedPercent = usedMem != null && maxMem != null && maxMem > 0
        ? (usedMem / maxMem) * 100
        : null;
      const memoryCommittedPercent = committedMem != null && maxMem != null && maxMem > 0
        ? (committedMem / maxMem) * 100
        : null;
      // Capacity available to allocate to new VMs.
      const memoryFreeUncommitted = maxMem != null && committedMem != null
        ? Math.max(0, maxMem - committedMem)
        : null;
      // Reserved (committed) but not actively used - rightsizing signal.
      const reservedMemoryUnused = reservedMem != null && usedMem != null
        ? Math.max(0, reservedMem - usedMem)
        : null;

      // ---- Storage (aggregated from unique datastores) -----------------
      const dsIds = datastoreIdsByCluster.get(cluster.id);
      let capacityTotal: number | null = null;
      let capacityUsed: number | null = null;
      if (dsIds && dsIds.size > 0) {
        for (const dsId of dsIds) {
          const ds = dataStoreById.get(dsId);
          if (!ds) {
            continue;
          }
          if (ds.storageSize != null) {
            capacityTotal = (capacityTotal ?? 0) + ds.storageSize;
            if (ds.freeSpace != null) {
              capacityUsed = (capacityUsed ?? 0) + Math.max(0, ds.storageSize - ds.freeSpace);
            }
          }
        }
      }
      const capacityUsedPercent = capacityTotal != null && capacityTotal > 0 && capacityUsed != null
        ? Math.max(0, Math.min(100, (capacityUsed / capacityTotal) * 100))
        : null;

      // ---- Host inventory ---------------------------------------------
      const clusterHosts = hostsByCluster.get(cluster.id) ?? [];
      const hostCount = clusterHosts.length;
      // powerState values seen in probe data: 'on' / 'poweredOn' / 'off' / 'poweredOff'.
      // StatusMapper.mapPowerState treats {'on','poweredon'} as the running state.
      const runningHostCount = clusterHosts.filter(h => {
        const ps = (h.powerState ?? '').toLowerCase();
        return ps === 'on' || ps === 'poweredon';
      }).length;

      const vmCounts = vmsByCluster.get(cluster.id);
      const vmCount = vmCounts?.vmCount ?? 0;
      const runningVmCount = vmCounts?.runningVmCount ?? 0;

      // ---- CPU aggregation -------------------------------------------
      // cpu_cores      = sum of maxCores across cluster hosts -- total compute capacity.
      // cpu_cores_used = absolute load expressed in cores (cpu_usage_percent * sumCores).
      // Enables comparing clusters of different sizes on the same axis: a small cluster
      // at 80% can dwarf a huge cluster at 20% when measured in cores rather than ratio.
      let totalCores: number | null = null;
      for (const host of clusterHosts) {
        if (host.maxCores != null) {
          totalCores = (totalCores ?? 0) + host.maxCores;
        }
      }
      const cpuUsageAvgSanitized = ClusterProcessor.sanitizePercent(ws.cpuUsageAvg ?? null);
      const cpuCoresUsed = cpuUsageAvgSanitized != null && totalCores != null
        ? (cpuUsageAvgSanitized / 100) * totalCores
        : null;

      // ---- Network + IOPS rate aggregation ----------------------------
      // Rate metrics (byte/s, ops/s) sum cleanly across hosts - unlike CPU %,
      // where per-host sum would exceed 100%. The has* flags distinguish
      // "no host reported" (-> null) from "all hosts reported zero" (-> 0).
      // network_bandwidth intentionally not aggregated: Morpheus does not
      // publish it (see HostProcessor.ts note).
      let netTxSum = 0;
      let netRxSum = 0;
      let readIopsSum = 0;
      let writeIopsSum = 0;
      let totalIopsSum = 0;
      let hasNetwork = false;
      let hasIops = false;
      for (const host of clusterHosts) {
        const hs = host.stats;
        if (!hs) {
          continue;
        }
        if (hs.netTxUsage != null) {
          netTxSum += hs.netTxUsage;
          hasNetwork = true;
        }
        if (hs.netRxUsage != null) {
          netRxSum += hs.netRxUsage;
          hasNetwork = true;
        }
        if (hs.readIOPS != null) {
          readIopsSum += hs.readIOPS;
          hasIops = true;
        }
        if (hs.writeIOPS != null) {
          writeIopsSum += hs.writeIOPS;
          hasIops = true;
        }
        if (hs.totalIOPS != null) {
          totalIopsSum += hs.totalIOPS;
          hasIops = true;
        }
      }

      perfData[itemId] = {
        [timestamp]: {
          // CPU: cpu_usage_percent now carries ws.cpuUsageAvg (mean across hosts, 0-100%).
          // Legacy cpuUsage (SUM) is no longer written - cpu_usage_avg_percent stopped too
          // to avoid duplication with the new cpu_usage_percent.
          cpu_usage_percent: cpuUsageAvgSanitized,
          cpu_usage_peak_percent: ClusterProcessor.sanitizePercent(ws.cpuUsagePeak ?? null),
          cpu_cores: totalCores,
          cpu_cores_used: cpuCoresUsed,
          // used_cpu is always 0 in HVM/KVM clusters (Morpheus limitation); column kept for backwards
          // compatibility but no longer populated.
          host_count: hostCount,
          running_host_count: runningHostCount,
          vm_count: vmCount,
          running_vm_count: runningVmCount,
          memory_used_percent: ClusterProcessor.sanitizePercent(memoryUsedPercent),
          memory_committed_percent: ClusterProcessor.sanitizePercent(memoryCommittedPercent),
          memory_used: usedMem,
          memory_total: maxMem,
          reserved_memory: reservedMem,
          host_reserved_memory: hostReservedMem,
          reserved_memory_unused: reservedMemoryUnused,
          memory_free_uncommitted: memoryFreeUncommitted,
          capacity_used: capacityUsed,
          capacity_total: capacityTotal,
          capacity_used_percent: ClusterProcessor.sanitizePercent(capacityUsedPercent),
          transmitted: hasNetwork ? netTxSum : null,
          received: hasNetwork ? netRxSum : null,
          read_iops: hasIops ? readIopsSum : null,
          write_iops: hasIops ? writeIopsSum : null,
          total_iops: hasIops ? totalIopsSum : null,
        },
      };
    }
    return { cluster: perfData };
  }

  generateHealthStatus(clusters: MorpheusCluster[]): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    return clusters.map(cluster => {
      const hs = StatusMapper.mapClusterStatus(cluster.status, cluster.statusMessage);
      const cUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      return {
        item_id: `${hId}_cluster_${cUuid}`,
        label: cluster.name || cUuid,
        status: hs.status,
        data: hs.reason || '',
      };
    });
  }
}
