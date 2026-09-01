import { ObjectHierarchyHelper, MorpheusArchNode } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { BaseProcessor } from './BaseProcessor';
import type { ArchItemInterface } from '@dto/architecture.dto';
import type { MorpheusServer, MorpheusCpuTimeCache } from '../Types';

export interface HostPerfResult {
  perf: Record<string, Record<string, Record<number, Record<string, number | null>>>>;
  newCpuTimes: MorpheusCpuTimeCache;
}

export class HostProcessor extends BaseProcessor {
  generateArchitecture(data: {
    hosts: MorpheusServer[];
    serverClusterMap: Map<number, number>;
    clusterIdToUuid: Map<number, string>;
    clusterIdToZoneUuid: Map<number, string>;
  }): MorpheusArchNode[] {
    const hId = this.hostcfgId;
    const { hosts, serverClusterMap, clusterIdToUuid, clusterIdToZoneUuid } = data;
    const nodes: MorpheusArchNode[] = [];
    for (const host of hosts) {
      const clusterNumId = serverClusterMap.get(host.id);
      if (clusterNumId === undefined) {
        this.logger.debug(`Host ${host.name} (${host.id}) has no cluster mapping, skipping`, 1);
        continue;
      }
      const clusterUuid = clusterIdToUuid.get(clusterNumId) ?? String(clusterNumId);
      const zoneUuid = clusterIdToZoneUuid.get(clusterNumId);
      if (!zoneUuid) {
        continue;
      }
      const cloudItemId = `${hId}_cloud_${zoneUuid}`;
      const clusterItemId = `${hId}_cluster_${clusterUuid}`;
      const cloudClustersFolder = `${cloudItemId}_clusters`;
      const hostsFolder = `${clusterItemId}_hosts`;
      const hostUuid = ObjectHierarchyHelper.entityId(host, String(host.id));
      const hostItemId = `${hId}_host_${hostUuid}`;
      const parents = [hId, cloudItemId, cloudClustersFolder, clusterItemId, hostsFolder];

      // Collect host interfaces for search indexing (item_ips + item_interfaces tables).
      // Per-interface object_items are created in NetworkProcessor; here we additionally
      // attach the addresses to the host item so that search returns the host directly.
      const hostInterfaces: ArchItemInterface[] = [];
      (host.interfaces ?? []).forEach((iface, idx) => {
        const mac = UtilityFunctions.normalizeMAC(iface?.macAddress);
        if (!mac) {
          return;
        }
        const ips = UtilityFunctions.collectValidIPs([iface?.ipAddress, iface?.publicIpAddress]);
        const ifaceKey = iface?.id != null ? `id_${String(iface.id)}` : (iface?.uuid ? `uuid_${iface.uuid}` : `idx_${idx}`);
        hostInterfaces.push({
          item_id: hostItemId,
          interface_name: iface?.name || iface?.displayName || `eth${idx}`,
          interface_item_id: `${hId}_host_interface_${hostItemId}_${ifaceKey}`,
          mac,
          ips,
        });
      });

      nodes.push(
        ObjectHierarchyHelper.createNode(
          hostItemId,
          host.name || host.hostname || hostUuid,
          'host',
          hostUuid,
          parents,
          hostInterfaces.length > 0 ? hostInterfaces : undefined
        )
      );
      const vmsFolderId = `${hostItemId}_vms`;
      nodes.push(
        ObjectHierarchyHelper.createNode(vmsFolderId, 'VMs', 'vms', vmsFolderId, [...parents, hostItemId])
      );
      const volumesFolderId = `${hostItemId}_volumes`;
      nodes.push(
        ObjectHierarchyHelper.createNode(volumesFolderId, 'Storage', 'volumes', volumesFolderId, [...parents, hostItemId])
      );
      const networksFolderId = `${hostItemId}_networks`;
      nodes.push(
        ObjectHierarchyHelper.createNode(networksFolderId, 'Networks', 'networks', networksFolderId, [...parents, hostItemId])
      );
    }
    return nodes;
  }

  generateConf(data: {
    hosts: MorpheusServer[];
    serverClusterMap?: Map<number, number>;
    clusterIdToName?: Map<number, string>;
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { hosts, serverClusterMap, clusterIdToName } = data;
    const result: Record<string, Record<string, string>> = {};
    for (const host of hosts) {
      const hostUuid = ObjectHierarchyHelper.entityId(host, String(host.id));
      const itemId = `${hId}_host_${hostUuid}`;
      const clusterId = serverClusterMap?.get(host.id);
      const clusterName = clusterId != null ? (clusterIdToName?.get(clusterId) ?? '') : '';

      // Aggregate all valid IPs / MACs across host interfaces for the property-based
      // search index fallback (saveItemProperties splits on ',' for ip_address /
      // mac_address). Falls back to externalIp / internalIp when no interfaces exist.
      const ifaces = host.interfaces ?? [];
      const allHostIps = UtilityFunctions.collectValidIPs([
        ...ifaces.flatMap(i => [i?.ipAddress, i?.publicIpAddress]),
        host.externalIp,
        host.internalIp,
      ]);
      const hostMacSet = new Set<string>();
      const allHostMacs: string[] = [];
      for (const i of ifaces) {
        const mac = UtilityFunctions.normalizeMAC(i?.macAddress);
        if (mac && !hostMacSet.has(mac)) {
          hostMacSet.add(mac);
          allHostMacs.push(mac);
        }
      }

      result[itemId] = {
        // Identity
        name: host.name || '',
        hostname: host.hostname || '',
        status: host.status || '',
        status_message: host.statusMessage || host.errorMessage || '',
        server_type: this.extractString(host.computeServerType),
        plan: this.extractString(host.plan),
        maintenance_mode:
          host.maintenanceMode != null ? String(host.maintenanceMode) : '',
        power_state: host.powerState || '',
        agent_installed:
          host.agentInstalled != null ? String(host.agentInstalled) : '',
        agent_version: host.agentVersion || '',
        // OS
        os_type: host.osType || '',
        platform: host.platform || '',
        platform_version: host.platformVersion || '',
        // Network -- comma-separated list of all valid host IPs / MACs for search index
        ip_address: allHostIps.length > 0
          ? allHostIps.join(',')
          : (UtilityFunctions.normalizeIP(host.externalIp ?? host.internalIp) ?? ''),
        mac_address: allHostMacs.join(','),
        external_ip: UtilityFunctions.normalizeIP(host.externalIp) ?? '',
        internal_ip: UtilityFunctions.normalizeIP(host.internalIp) ?? '',
        // Sizing
        max_cores: host.maxCores != null ? String(host.maxCores) : '',
        max_sockets: host.maxSockets != null ? String(host.maxSockets) : '',
        cores_per_socket: host.coresPerSocket != null ? String(host.coresPerSocket) : '',
        max_memory: host.maxMemory != null ? String(host.maxMemory) : '',
        max_storage: host.maxStorage != null ? String(host.maxStorage) : '',
        // Hardware
        vendor: host.hardwareProductVendor || '',
        hardware_model: host.hardwareProductName || '',
        cpu_model: host.hardwareCpuModel || '',
        cpu_frequency:
          host.hardwareCpuFrequency != null ? String(host.hardwareCpuFrequency) : '',
        // Boot security
        uefi: host.uefi != null ? String(host.uefi) : '',
        secure_boot: host.secureBoot != null ? String(host.secureBoot) : '',
        tpm: host.tpm != null ? String(host.tpm) : '',
        // Hierarchy / tenancy
        tenant_name: host.account?.name || '',
        owner_name: host.owner?.username || host.owner?.name || '',
        cloud_name: host.zone?.name || '',
        cluster_name: clusterName,
        // Lifecycle
        last_agent_update: this.formatTimestamp(host.lastAgentUpdate),
        status_date: this.formatTimestamp(host.statusDate),
        date_created: this.formatTimestamp(host.dateCreated),
        last_updated: this.formatTimestamp(host.lastUpdated),
      };
    }
    return result;
  }

  generatePerf(
    data: { hosts: MorpheusServer[] },
    timestamp: number,
    previousCpuTimes: MorpheusCpuTimeCache = {},
  ): HostPerfResult {
    const hId = this.hostcfgId;
    const { hosts } = data;
    const perfData: Record<string, Record<number, Record<string, number | null>>> = {};
    const newCpuTimes: MorpheusCpuTimeCache = {};
    for (const host of hosts) {
      if (!host.stats) {
        continue;
      }
      const s = host.stats;
      const hostUuid = ObjectHierarchyHelper.entityId(host, String(host.id));
      const itemId = `${hId}_host_${hostUuid}`;

      let cpuUserPercent: number | null = null;
      let cpuSystemPercent: number | null = null;
      let cpuIdlePercent: number | null = null;

      const curTotal = s.cpuTotalTime as number | undefined;
      const curUser = s.cpuUserTime as number | undefined;
      const curSystem = s.cpuSystemTime as number | undefined;
      const curIdle = s.cpuIdleTime as number | undefined;

      // Persist raw counters for the next fetch cycle. Only cache when agent is installed
      // -- hosts without agent keep counters pinned at 0/constant. If we cached pre-agent
      // values and agent later turned on, the first delta would span the whole uptime
      // since boot and produce one artificial spike sample.
      if (
        host.agentInstalled === true
        && curTotal != null
        && curUser != null
        && curSystem != null
        && curIdle != null
      ) {
        newCpuTimes[itemId] = {
          cpuUserTime: curUser,
          cpuSystemTime: curSystem,
          cpuIdleTime: curIdle,
          cpuTotalTime: curTotal,
        };
      }

      // Delta calculation -- only for hosts with agent (without agent idle/system are 0).
      // Counter reset (agent restart / host reboot) produces a negative delta on any of
      // the subcounters - skip the sample entirely in that case, otherwise the graph
      // reports absurd values (e.g. -153556.80 %).
      const prev = previousCpuTimes[itemId];
      if (
        host.agentInstalled === true
        && prev
        && curTotal != null
        && curUser != null
        && curSystem != null
        && curIdle != null
      ) {
        const dTotal = curTotal - prev.cpuTotalTime;
        const dUser = curUser - prev.cpuUserTime;
        const dSystem = curSystem - prev.cpuSystemTime;
        const dIdle = curIdle - prev.cpuIdleTime;
        if (dTotal > 0 && dUser >= 0 && dSystem >= 0 && dIdle >= 0) {
          cpuUserPercent = (dUser / dTotal) * 100;
          cpuSystemPercent = (dSystem / dTotal) * 100;
          cpuIdlePercent = (dIdle / dTotal) * 100;
        }
      }

      const usedMemory = s.usedMemory ?? null;
      const maxMemory = s.maxMemory ?? null;
      const memoryUsedPercent = usedMemory != null && maxMemory != null && maxMemory > 0
        ? (usedMemory / maxMemory) * 100
        : null;

      // Memory commit breakdown (Morpheus server.stats):
      // reservedMemory     -- sum of all VM memory commits on this host
      // hostReservedMemory -- hypervisor OS overhead (only on HVM/ESXi/KVM hosts)
      // Derived metrics power the stacked-area Reserved subtab.
      //
      // Only emit derived values when reservedMemory is present. Otherwise the whole
      // capacity model is unknown -- falling back to 0 produced a phantom "Free = max"
      // area that made the stacked chart overshoot the Total line.
      const reservedMemory = s.reservedMemory ?? null;
      const hostReservedMemory = s.hostReservedMemory ?? null;
      const hasMemoryReservationData = reservedMemory != null;
      const reservedMemoryUnused = hasMemoryReservationData && usedMemory != null
        ? Math.max(0, reservedMemory - usedMemory)
        : null;
      const memoryFreeUncommitted = hasMemoryReservationData && maxMemory != null
        ? Math.max(0, maxMemory - reservedMemory - (hostReservedMemory ?? 0))
        : null;
      // Committed = VM commits + hypervisor overhead -- answers "can I provision another VM?".
      const memoryCommittedPercent = hasMemoryReservationData && maxMemory != null && maxMemory > 0
        ? (reservedMemory + (hostReservedMemory ?? 0)) / maxMemory * 100
        : null;

      // Storage commit breakdown mirrors memory semantics (no per-host OS overhead counter).
      // Same null-guard rule applies.
      const usedStorage = s.usedStorage ?? null;
      const reservedStorage = s.reservedStorage ?? null;
      const maxStorage = s.maxStorage ?? null;
      // Physical free (maxStorage - usedStorage) -- Morpheus has no freeStorage counter,
      // but the Usage subtab needs it to mirror the "Used + Free = Total" stack from Memory.
      const storageFreePhysical = maxStorage != null && usedStorage != null
        ? Math.max(0, maxStorage - usedStorage)
        : null;
      // Physical usage percent -- mirror of memory_used_percent for capacity planning.
      const storageUsedPercent = usedStorage != null && maxStorage != null && maxStorage > 0
        ? (usedStorage / maxStorage) * 100
        : null;
      const hasStorageReservationData = reservedStorage != null;
      const reservedStorageUnused = hasStorageReservationData && usedStorage != null
        ? Math.max(0, reservedStorage - usedStorage)
        : null;
      const storageFree = hasStorageReservationData && maxStorage != null
        ? Math.max(0, maxStorage - reservedStorage)
        : null;
      const storageCommittedPercent = hasStorageReservationData && maxStorage != null && maxStorage > 0
        ? reservedStorage / maxStorage * 100
        : null;

      // Swap used % derived from used/free swap counters (total = used + free).
      // Require both counters non-null -- otherwise we would compute used/used = 100 %
      // when freeSwap is missing, which falsely reports full swap pressure.
      const usedSwap = s.usedSwap ?? null;
      const freeSwap = s.freeSwap ?? null;
      const swapUsedPercent = usedSwap != null && freeSwap != null && usedSwap + freeSwap > 0
        ? (usedSwap / (usedSwap + freeSwap)) * 100
        : null;

      // Absolute CPU load expressed in cores -- enables size-aware comparison across hosts
      // (e.g. 20% of 64 cores = 12.8 cores used > 80% of 4 cores = 3.2). Capped at maxCores
      // to guard against transient over-100 spikes in raw counters.
      const cpuPercent = HostProcessor.sanitizePercent(s.cpuUsage ?? null);
      const cpuCoresUsed = cpuPercent != null && host.maxCores != null
        ? Math.min(host.maxCores, (cpuPercent / 100) * host.maxCores)
        : null;

      perfData[itemId] = {
        [timestamp]: {
          cpu_usage_percent: cpuPercent,
          cpu_cores: host.maxCores ?? null,
          cpu_cores_used: cpuCoresUsed,
          cpu_idle_time: curIdle ?? null,
          cpu_system_time: curSystem ?? null,
          cpu_user_time: curUser ?? null,
          cpu_total_time: curTotal ?? null,
          cpu_user_percent: HostProcessor.sanitizePercent(cpuUserPercent),
          cpu_system_percent: HostProcessor.sanitizePercent(cpuSystemPercent),
          cpu_idle_percent: HostProcessor.sanitizePercent(cpuIdlePercent),
          memory_used: usedMemory,
          free_memory: s.freeMemory ?? null,
          memory_total: maxMemory,
          memory_used_percent: HostProcessor.sanitizePercent(memoryUsedPercent),
          cache_memory: s.cacheMemory ?? null,
          reserved_memory: reservedMemory,
          host_reserved_memory: hostReservedMemory,
          reserved_memory_unused: reservedMemoryUnused,
          memory_free_uncommitted: memoryFreeUncommitted,
          memory_committed_percent: HostProcessor.sanitizePercent(memoryCommittedPercent),
          used_swap: usedSwap,
          free_swap: freeSwap,
          swap_used_percent: HostProcessor.sanitizePercent(swapUsedPercent),
          capacity_used: usedStorage,
          capacity_total: maxStorage,
          storage_free_physical: storageFreePhysical,
          storage_used_percent: HostProcessor.sanitizePercent(storageUsedPercent),
          reserved_storage: reservedStorage,
          reserved_storage_unused: reservedStorageUnused,
          storage_free: storageFree,
          storage_committed_percent: HostProcessor.sanitizePercent(storageCommittedPercent),
          transmitted: s.netTxUsage ?? null,
          received: s.netRxUsage ?? null,
          // Morpheus server.stats does not expose a nominal bandwidth counter. The
          // column is kept as a placeholder for a future source (e.g. aggregating
          // networkInterfaces[].speed from cloud config) -- currently always null.
          network_bandwidth: null,
          read_iops: s.readIOPS ?? null,
          write_iops: s.writeIOPS ?? null,
          total_iops: s.totalIOPS ?? null,
        },
      };
    }
    return { perf: { host: perfData }, newCpuTimes };
  }

  generateHealthStatus(data: { hosts: MorpheusServer[] }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    return data.hosts.map(host => {
      const hs = StatusMapper.mapHostHealth({
        status: host.status,
        statusMessage: host.statusMessage,
        errorMessage: host.errorMessage,
        powerState: host.powerState,
        maintenanceMode: host.maintenanceMode === true || host.maintenanceMode === 'true',
        interfaces: host.interfaces,
      });
      const hostUuid = ObjectHierarchyHelper.entityId(host, String(host.id));
      return {
        item_id: `${hId}_host_${hostUuid}`,
        label: host.name || host.hostname || hostUuid,
        status: hs.status,
        data: hs.reason || '',
      };
    });
  }
}
