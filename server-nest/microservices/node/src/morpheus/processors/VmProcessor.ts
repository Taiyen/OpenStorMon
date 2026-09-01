import { ObjectHierarchyHelper, MorpheusArchNode } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { BaseProcessor } from './BaseProcessor';
import type { ArchItemInterface } from '@dto/architecture.dto';
import type {
  MorpheusInstance,
  MorpheusInstanceStat,
  MorpheusInstanceSummaryStat,
  MorpheusServer,
} from '../Types';

export class VmProcessor extends BaseProcessor {
  private getServerId(serverRef: number | { id: number }): number {
    return typeof serverRef === 'number' ? serverRef : serverRef.id;
  }

  private resolveCloudUuid(
    instance: MorpheusInstance,
    zoneIdToUuid: Map<number, string>,
    clusterIdToZoneUuid: Map<number, string>
  ): string | null {
    // cloud.id is the numeric zone ID -- resolve it via zoneIdToUuid to match
    // the UUID-based item_id created by CloudProcessor.
    if (instance.cloud?.id != null) {
      return zoneIdToUuid.get(instance.cloud.id) ?? String(instance.cloud.id);
    }
    if (instance.cluster?.id != null) {
      return clusterIdToZoneUuid.get(instance.cluster.id) ?? null;
    }
    return null;
  }

  private getServerRefs(instance: MorpheusInstance): number[] {
    if (!instance.servers || instance.servers.length === 0) {
      return [];
    }
    return instance.servers.map(s => this.getServerId(s));
  }

  private getContainerServerStats(
    instance: MorpheusInstance,
    serverId: number
  ): Record<string, number | undefined> | undefined {
    const match = instance.containerDetails?.find(detail => detail.server?.id === serverId);
    return match?.server?.stats;
  }

  /** Container-level stats with userCpuUsage, systemCpuUsage, cacheMemory, IOPS etc. */
  private getContainerStats(
    instance: MorpheusInstance,
    serverId: number
  ): NonNullable<NonNullable<MorpheusInstance['containerDetails']>[number]['stats']> | undefined {
    const match = instance.containerDetails?.find(detail => detail.server?.id === serverId);
    return match?.stats ?? undefined;
  }

  generateArchitecture(data: {
    instances: MorpheusInstance[];
    instanceDetails: Map<number, MorpheusInstance>;
    instanceHostMap: Map<number, number>;
    servers: MorpheusServer[];
    serverClusterMap: Map<number, number>;
    clusterIdToUuid: Map<number, string>;
    clusterIdToZoneUuid: Map<number, string>;
    zoneIdToUuid: Map<number, string>;
  }): MorpheusArchNode[] {
    const hId = this.hostcfgId;
    const { instances, instanceDetails, instanceHostMap, servers, serverClusterMap, clusterIdToUuid, clusterIdToZoneUuid, zoneIdToUuid } = data;
    const nodesById = new Map<string, MorpheusArchNode>();

    const upsertNode = (
      itemId: string,
      label: string,
      subsystem: string,
      objectId: string,
      parents: string[],
      interfaces?: ArchItemInterface[]
    ) => {
      const existing = nodesById.get(itemId);
      if (!existing) {
        nodesById.set(itemId, ObjectHierarchyHelper.createNode(itemId, label, subsystem, objectId, [...new Set(parents)], interfaces));
        return;
      }
      existing.parents = [...new Set([...existing.parents, ...parents])];
      // Merge interfaces by (item_id, mac); first occurrence wins
      if (interfaces && interfaces.length > 0) {
        const merged: ArchItemInterface[] = existing.interfaces ? [...existing.interfaces] : [];
        const seen = new Set(merged.map(i => `${i.item_id}:${i.mac}`));
        for (const intf of interfaces) {
          const key = `${intf.item_id}:${intf.mac}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(intf);
          }
        }
        existing.interfaces = merged;
      }
    };

    for (const inst of instances) {
      const detail = instanceDetails.get(inst.id);
      const merged = { ...inst, ...detail };
      const cloudUuid = this.resolveCloudUuid(merged, zoneIdToUuid, clusterIdToZoneUuid);
      if (!cloudUuid) {
        continue;
      }
      const cloudItemId = `${hId}_cloud_${cloudUuid}`;
      const cloudInstancesFolder = `${cloudItemId}_instances`;
      const cloudClustersFolder = `${cloudItemId}_clusters`;

      const instanceUuid = ObjectHierarchyHelper.entityId(merged, String(merged.id));
      const instanceItemId = `${hId}_instance_${instanceUuid}`;
      const instanceVmsFolder = `${instanceItemId}_vms`;
      upsertNode(instanceItemId, merged.name || instanceUuid, 'instance', instanceUuid, [hId, cloudItemId, cloudInstancesFolder]);
      upsertNode(instanceVmsFolder, 'VMs', 'vms', instanceVmsFolder, [hId, cloudItemId, cloudInstancesFolder, instanceItemId]);

      const serverRefs = this.getServerRefs(merged);
      if (serverRefs.length === 0) {
        const fallbackVmUuid = instanceUuid;
        const fallbackVmItemId = `${hId}_vm_${fallbackVmUuid}`;
        upsertNode(fallbackVmItemId, merged.name || fallbackVmUuid, 'vm', fallbackVmUuid, [
          hId,
          cloudItemId,
          cloudInstancesFolder,
          instanceItemId,
          instanceVmsFolder,
        ]);
        continue;
      }

      for (const serverId of serverRefs) {
        const server = servers.find(s => s.id === serverId);
        const vmUuid = ObjectHierarchyHelper.entityId(server ?? { id: serverId }, String(serverId));
        const vmItemId = `${hId}_vm_${vmUuid}`;
        const vmParents = [hId, cloudItemId, cloudInstancesFolder, instanceItemId, instanceVmsFolder];

        // VM servers are not in cluster.servers[] -- fall back to parentServer mapping or instance.cluster
        const clusterNumId =
          serverClusterMap.get(serverId)
          ?? (server?.parentServer?.id != null ? serverClusterMap.get(server.parentServer.id) : undefined)
          ?? merged.cluster?.id;
        // Resolve clusterItemId once so it can be reused for the VM, its volumes and interfaces;
        // the Configuration page renders a Cluster column for vm/vm_volume/vm_interface rows.
        let clusterItemId: string | undefined;
        if (clusterNumId != null) {
          const clusterUuid = clusterIdToUuid.get(clusterNumId) ?? String(clusterNumId);
          clusterItemId = `${hId}_cluster_${clusterUuid}`;
          const clusterVmsFolder = `${clusterItemId}_vms`;
          vmParents.push(cloudClustersFolder, clusterItemId, clusterVmsFolder);

          // Keep host->VM binding for host detail page tabs (VM CPU, VM Mem, VMs)
          const hostNumId = server?.parentServer?.id ?? instanceHostMap.get(merged.id);
          if (hostNumId != null) {
            const host = servers.find(s => s.id === hostNumId);
            if (host) {
              const hostUuid = ObjectHierarchyHelper.entityId(host, String(host.id));
              const hostItemId = `${hId}_host_${hostUuid}`;
              vmParents.push(`${clusterItemId}_hosts`, hostItemId, `${hostItemId}_vms`);
            }
          }
        }
        // VM-level volumes and interfaces from containerDetails
        const containerServer = merged.containerDetails?.find(cd => cd.server?.id === serverId)?.server;

        // Collect all VM interfaces for search indexing (item_ips + item_interfaces tables).
        // Without this the server-side saveItemInterfaces step is skipped and search by
        // IP/MAC cannot return the VM.
        const rawIfaces = containerServer?.interfaces ?? server?.interfaces ?? [];
        const archInterfaces: ArchItemInterface[] = [];
        rawIfaces.forEach((iface, idx) => {
          const mac = UtilityFunctions.normalizeMAC(iface?.macAddress);
          const ips = UtilityFunctions.collectValidIPs([iface?.ipAddress, iface?.publicIpAddress]);
          if (!mac && ips.length === 0) {
            return;
          }
          const ifaceKey = iface?.id != null ? String(iface.id) : (iface?.uuid || String(idx));
          archInterfaces.push({
            item_id: vmItemId,
            interface_name: iface?.name || iface?.network?.name || `eth${idx}`,
            interface_item_id: `${hId}_vm_interface_${vmUuid}_${ifaceKey}`,
            mac: mac ?? '',
            ips,
          });
        });
        const archInterfacesWithMac = archInterfaces.filter(i => i.mac);

        upsertNode(
          vmItemId,
          server?.name || merged.name || vmUuid,
          'vm',
          vmUuid,
          vmParents,
          archInterfacesWithMac.length > 0 ? archInterfacesWithMac : undefined
        );

        if (containerServer?.volumes) {
          for (const vol of containerServer.volumes) {
            const volUuid = vol.uuid ? String(vol.uuid) : `${serverId}_${vol.id}`;
            const volItemId = `${hId}_vm_volume_${volUuid}`;
            const volParents = [hId, cloudItemId, vmItemId];
            if (clusterItemId) volParents.push(clusterItemId);
            upsertNode(volItemId, vol.name || volUuid, 'volume', volUuid, volParents);
          }
        }
        if (containerServer?.interfaces) {
          for (const iface of containerServer.interfaces) {
            const ifaceKey = iface?.id != null ? String(iface.id) : (iface?.uuid || '0');
            const ifaceItemId = `${hId}_vm_interface_${vmUuid}_${ifaceKey}`;
            const ifaceLabel = iface?.name || iface?.network?.name || `interface-${ifaceKey}`;
            upsertNode(ifaceItemId, ifaceLabel, 'network', ifaceKey, [hId, cloudItemId, vmItemId]);
          }
        }
      }
    }
    return [...nodesById.values()];
  }

  generateConf(data: {
    instances: MorpheusInstance[];
    instanceDetails: Map<number, MorpheusInstance>;
    instanceHostMap: Map<number, number>;
    servers: MorpheusServer[];
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { instances, instanceDetails, instanceHostMap, servers } = data;
    const result: Record<string, Record<string, string>> = {};
    for (const inst of instances) {
      const detail = instanceDetails.get(inst.id);
      const merged = { ...inst, ...detail };
      const instanceUuid = ObjectHierarchyHelper.entityId(merged, String(merged.id));
      const instanceItemId = `${hId}_instance_${instanceUuid}`;
      const hostNumId = instanceHostMap.get(merged.id);
      const host = hostNumId !== undefined ? servers.find(s => s.id === hostNumId) : undefined;
      result[instanceItemId] = {
        name: merged.name || '',
        display_name: merged.displayName || '',
        tenant_name: merged.tenant?.name || '',
        environment: merged.environment || '',
        layout_name: this.extractString(merged.layout),
        provision_type_code:
          typeof merged.layout === 'object' && merged.layout
            ? merged.layout.provisionTypeCode || ''
            : '',
        connection_ip: merged.connectionInfo?.[0]?.ip || '',
        connection_port: merged.connectionInfo?.[0]?.port != null ? String(merged.connectionInfo[0].port) : '',
        resource_pool_id: merged.config?.resourcePoolId || '',
        status: merged.status || '',
        plan: this.extractString(merged.plan),
        group_name: merged.group?.name || '',
        cloud_name: merged.cloud?.name || '',
        cluster_name: merged.cluster?.name || '',
        host_name: host?.name || host?.hostname || '',
        max_cores: String(merged.maxCores ?? ''),
        max_memory: String(merged.maxMemory ?? ''),
        last_updated: this.formatTimestamp(merged.lastUpdated),
      };

      const serverRefs = this.getServerRefs(merged);
      if (serverRefs.length === 0) {
        const vmItemId = `${hId}_vm_${instanceUuid}`;
        result[vmItemId] = { ...result[instanceItemId] };
        continue;
      }
      for (const serverId of serverRefs) {
        const server = servers.find(s => s.id === serverId);
        const vmUuid = ObjectHierarchyHelper.entityId(server ?? { id: serverId }, String(serverId));
        const vmItemId = `${hId}_vm_${vmUuid}`;
        // Per-VM enrichment uses containerDetails[].server which carries the canonical
        // VM-level fields (separate from the instance wrapper). Fall back through:
        //   containerServer -> top-level server -> merged instance.
        const containerServer = merged.containerDetails?.find(cd => cd.server?.id === serverId)?.server;
        const cs = containerServer ?? {};
        const parentHost = server?.parentServer?.id != null
          ? servers.find(s => s.id === server.parentServer?.id)
          : undefined;
        const hostNameForVm = parentHost?.name || parentHost?.hostname
          || host?.name || host?.hostname || '';
        // First MAC / IP from interfaces (containerServer.interfaces preferred, then server.interfaces).
        const ifaces = cs.interfaces ?? server?.interfaces ?? [];
        const primaryIface = ifaces.find(i => i?.primaryInterface) ?? ifaces[0];
        // Aggregate all valid IPs and MACs across interfaces so that the property-based
        // fallback in ConfigurationService.saveItemProperties also indexes secondary
        // addresses (it does split(',') on ip_address / mac_address values).
        const allIps = UtilityFunctions.collectValidIPs(
          ifaces.flatMap(i => [i?.ipAddress, i?.publicIpAddress])
        );
        const macSet = new Set<string>();
        const allMacs: string[] = [];
        for (const i of ifaces) {
          const mac = UtilityFunctions.normalizeMAC(i?.macAddress);
          if (mac && !macSet.has(mac)) {
            macSet.add(mac);
            allMacs.push(mac);
          }
        }
        const vmName = cs.name || server?.name || merged.name || '';
        const vmDisplayName = cs.displayName || server?.displayName || merged.displayName || '';
        const vmHostname = cs.hostname || server?.hostname || '';
        const vmStatus = cs.status || server?.status || merged.status || '';
        const vmStatusMsg = cs.statusMessage || cs.errorMessage
          || server?.statusMessage || server?.errorMessage
          || merged.statusMessage || merged.errorMessage || '';
        const vmPowerState = cs.powerState || server?.powerState || '';
        const vmAgentInstalled = cs.agentInstalled ?? server?.agentInstalled;
        const vmAgentVersion = cs.agentVersion || server?.agentVersion || '';
        const vmOsType = cs.osType || server?.osType || '';
        const vmPlatform = cs.platform || server?.platform || '';
        const vmPlatformVersion = cs.platformVersion || server?.platformVersion || '';
        const vmMaxCores = cs.maxCores ?? server?.maxCores ?? merged.maxCores;
        const vmCoresPerSocket = cs.coresPerSocket ?? server?.coresPerSocket;
        const vmMaxMemory = cs.maxMemory ?? server?.maxMemory ?? merged.maxMemory;
        const vmMaxStorage = cs.maxStorage ?? server?.maxStorage;
        const vmDateCreated = cs.dateCreated || server?.dateCreated || '';
        const vmLastUpdated = cs.lastUpdated || server?.lastUpdated || merged.lastUpdated || '';
        const vmTenantName = cs.account?.name || server?.account?.name || merged.tenant?.name || '';
        const vmOwnerName = cs.owner?.username || cs.owner?.name
          || server?.owner?.username || server?.owner?.name || '';
        const vmExternalId = cs.externalId || server?.externalId || '';
        const vmUuidVal = cs.uuid || server?.uuid || '';
        result[vmItemId] = {
          ...result[instanceItemId],
          // Identity (override instance-level fallbacks with VM-specific values)
          name: vmName,
          display_name: vmDisplayName,
          instance_name: merged.name || '',
          instance_type: this.extractString(merged.instanceType),
          uuid: vmUuidVal,
          external_id: vmExternalId,
          hostname: vmHostname,
          // Status / power
          status: vmStatus,
          status_message: vmStatusMsg,
          power_state: vmPowerState,
          // Network -- comma-separated list of all valid addresses (saveItemProperties
          // splits on ',' to populate item_ips / item_interfaces). Falls back to
          // connection info when interfaces are missing.
          ip_address: allIps.length > 0
            ? allIps.join(',')
            : (UtilityFunctions.normalizeIP(merged.connectionInfo?.[0]?.ip) ?? ''),
          internal_ip: UtilityFunctions.normalizeIP(primaryIface?.ipAddress) ?? '',
          mac_address: allMacs.join(','),
          // Agent
          agent_installed: vmAgentInstalled != null ? String(vmAgentInstalled) : '',
          agent_version: vmAgentVersion,
          tools_status: cs.guestAgentStatus || '',
          // OS
          os_type: vmOsType,
          platform: vmPlatform,
          platform_version: vmPlatformVersion,
          // Sizing
          max_cores: vmMaxCores != null ? String(vmMaxCores) : '',
          cores_per_socket: vmCoresPerSocket != null ? String(vmCoresPerSocket) : '',
          max_memory: vmMaxMemory != null ? String(vmMaxMemory) : '',
          max_storage: vmMaxStorage != null ? String(vmMaxStorage) : '',
          // Tenancy / hierarchy override
          tenant_name: vmTenantName,
          owner_name: vmOwnerName,
          host_name: hostNameForVm,
          // Lifecycle
          date_created: this.formatTimestamp(vmDateCreated),
          last_updated: this.formatTimestamp(vmLastUpdated),
        };

        // VM-level volumes and interfaces from containerDetails
        if (containerServer?.volumes) {
          for (const vol of containerServer.volumes) {
            const volUuid = vol.uuid ? String(vol.uuid) : `${serverId}_${vol.id}`;
            const volItemId = `${hId}_vm_volume_${volUuid}`;
            result[volItemId] = {
              name: vol.name || '',
              type: this.extractString(vol.type),
              status: vol.status || '',
              pool_name: vol.poolName || '',
              datastore_name: vol.datastore?.name || '',
              mount_path: vol.volumePath || vol.mountPath || vol.mountPoint || '',
              zone_name: vol.zone?.name || '',
            };
          }
        }
        if (containerServer?.interfaces) {
          for (const iface of containerServer.interfaces) {
            const ifaceKey = iface?.id != null ? String(iface.id) : (iface?.uuid || '0');
            const ifaceItemId = `${hId}_vm_interface_${vmUuid}_${ifaceKey}`;
            result[ifaceItemId] = {
              name: iface?.name || '',
              network_name: iface?.network?.name || '',
              type: this.extractString(iface?.type),
              ip_address: iface?.ipAddress || '',
              mac_address: iface?.macAddress || '',
              primary_interface: String(iface?.primaryInterface ?? ''),
              active: String(iface?.active ?? ''),
            };
          }
        }
      }
    }
    return result;
  }

  generatePerf(
    data: {
      instances: MorpheusInstance[];
      instanceDetails: Map<number, MorpheusInstance>;
      servers: MorpheusServer[];
      instanceStats: Record<string, MorpheusInstanceStat> | MorpheusInstanceSummaryStat | null;
    },
    timestamp: number
  ): Record<string, Record<string, Record<number, Record<string, number | null>>>> {
    const hId = this.hostcfgId;
    const { instances, instanceDetails, servers, instanceStats } = data;
    const perfData: Record<string, Record<number, Record<string, number | null>>> = {};
    for (const inst of instances) {
      const detail = instanceDetails.get(inst.id);
      const merged = { ...inst, ...detail };
      const bulkStat =
        instanceStats && this.isPerInstanceMap(instanceStats)
          ? instanceStats[String(merged.id)]
          : undefined;
      const stat = merged.stats || bulkStat;
      const serverRefs = this.getServerRefs(merged);
      const resolvedServerRefs = serverRefs.length > 0 ? serverRefs : [merged.id];
      for (const serverId of resolvedServerRefs) {
        const server = servers.find(s => s.id === serverId);
        const containerServerStats = this.getContainerServerStats(merged, serverId);
        const containerStats = this.getContainerStats(merged, serverId);
        const serverStats = server?.stats ?? containerServerStats;
        if (!stat && !serverStats && !containerStats) {
          continue;
        }
        const vmUuid = ObjectHierarchyHelper.entityId(server ?? merged, String(serverId));
        const itemId = `${hId}_vm_${vmUuid}`;
        const usedMem = (serverStats?.usedMemory as number | undefined) ?? stat?.usedMemory ?? null;
        const maxMem = (serverStats?.maxMemory as number | undefined) ?? stat?.maxMemory ?? null;
        const memoryUsedPercent = usedMem != null && maxMem != null && maxMem > 0
          ? (usedMem / maxMem) * 100
          : null;
        // Absolute CPU load in cores -- complements the relative percentage so VMs of
        // different sizes can be compared on the same scale (1% of 32 vCPUs > 50% of 1 vCPU).
        const vmCpuPercent = VmProcessor.sanitizePercent(
          (serverStats?.cpuUsage as number | undefined) ?? stat?.usedCpu ?? stat?.cpuUsage ?? null
        );
        const vmMaxCores = merged.maxCores ?? null;
        const vmCpuCoresUsed = vmCpuPercent != null && vmMaxCores != null
          ? Math.min(vmMaxCores, (vmCpuPercent / 100) * vmMaxCores)
          : null;
        const capacityUsed = (serverStats?.usedStorage as number | undefined) ?? stat?.usedStorage ?? null;
        const capacityTotal = (serverStats?.maxStorage as number | undefined) ?? stat?.maxStorage ?? null;
        const capacityUsedPercent = capacityTotal != null && capacityTotal > 0 && capacityUsed != null
          ? Math.max(0, Math.min(100, (capacityUsed / capacityTotal) * 100))
          : null;
        perfData[itemId] = {
          [timestamp]: {
            cpu_usage_percent: vmCpuPercent,
            cpu_usage_avg_percent: VmProcessor.sanitizePercent(stat?.cpuUsageAvg ?? null),
            cpu_user_percent: VmProcessor.sanitizePercent(containerStats?.userCpuUsage ?? null),
            cpu_system_percent: VmProcessor.sanitizePercent(containerStats?.systemCpuUsage ?? null),
            cpu_cores: vmMaxCores,
            cpu_cores_used: vmCpuCoresUsed,
            memory_used_percent: VmProcessor.sanitizePercent(memoryUsedPercent),
            memory_used: usedMem,
            free_memory: (serverStats?.freeMemory as number | undefined) ?? null,
            memory_total: maxMem,
            cache_memory: containerStats?.cacheMemory ?? (serverStats?.cacheMemory as number | undefined) ?? null,
            capacity_used: capacityUsed,
            capacity_total: capacityTotal,
            capacity_used_percent: VmProcessor.sanitizePercent(capacityUsedPercent),
            transmitted: (serverStats?.netTxUsage as number | undefined) ?? null,
            received: (serverStats?.netRxUsage as number | undefined) ?? null,
            read_iops: containerStats?.readIOPS ?? null,
            write_iops: containerStats?.writeIOPS ?? null,
            total_iops: containerStats?.totalIOPS ?? null,
          },
        };
      }
    }
    return { vm: perfData };
  }

  private isPerInstanceMap(
    value: Record<string, MorpheusInstanceStat> | MorpheusInstanceSummaryStat
  ): value is Record<string, MorpheusInstanceStat> {
    return !('running' in value || 'total' in value || 'cpuUsageAverage' in value);
  }

  generateHealthStatus(data: {
    instances: MorpheusInstance[];
    instanceDetails: Map<number, MorpheusInstance>;
    servers: MorpheusServer[];
  }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    const statuses: { item_id: string; label: string; status: string; data: string }[] = [];
    for (const inst of data.instances) {
      const detail = data.instanceDetails.get(inst.id);
      const merged = { ...inst, ...detail };
      const hs = StatusMapper.mapInstanceStatus(merged.status, merged.statusMessage, merged.errorMessage);
      const serverRefs = this.getServerRefs(merged);
      const resolvedServerRefs = serverRefs.length > 0 ? serverRefs : [merged.id];
      for (const serverId of resolvedServerRefs) {
        const server = data.servers.find(s => s.id === serverId);
        const vmUuid = ObjectHierarchyHelper.entityId(server ?? merged, String(serverId));
        statuses.push({
          item_id: `${hId}_vm_${vmUuid}`,
          label: server?.name || merged.name || vmUuid,
          status: hs.status,
          data: hs.reason || '',
        });
      }
    }
    return statuses;
  }
}
