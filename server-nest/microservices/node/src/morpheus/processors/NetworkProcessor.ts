import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusCluster, MorpheusNetwork, MorpheusServer, MorpheusZone } from '../Types';

export class NetworkProcessor extends BaseProcessor {
  private getLogicalNetworkItemId(hId: string, clusterUuid: string, netId: number): string {
    return `${hId}_network_${clusterUuid}_${String(netId)}`;
  }

  private getInterfaceItemId(hId: string, hostItemId: string, iface: MorpheusServer['interfaces'][number], index: number): string {
    const ifaceKey = iface?.id != null
      ? `id_${String(iface.id)}`
      : (iface?.uuid ? `uuid_${String(iface.uuid)}` : `idx_${String(index)}`);
    return `${hId}_host_interface_${hostItemId}_${ifaceKey}`;
  }

  private mapClusters(clusters: MorpheusCluster[]) {
    const byId = new Map<number, MorpheusCluster>();
    const byZoneId = new Map<number, MorpheusCluster[]>();
    const byName = new Map<string, MorpheusCluster>();
    for (const cluster of clusters) {
      byId.set(cluster.id, cluster);
      if (cluster.zone?.id != null) {
        const list = byZoneId.get(cluster.zone.id) ?? [];
        list.push(cluster);
        byZoneId.set(cluster.zone.id, list);
      }
      if (cluster.name) {
        byName.set(cluster.name, cluster);
      }
    }
    return { byId, byZoneId, byName };
  }

  private resolveClusterForNetwork(
    net: MorpheusNetwork,
    clusterIndex: ReturnType<NetworkProcessor['mapClusters']>
  ): MorpheusCluster | null {
    if (net.zonePool?.name) {
      const byName = clusterIndex.byName.get(net.zonePool.name);
      if (byName) {
        return byName;
      }
    }
    if (net.zone?.id != null) {
      const byZone = clusterIndex.byZoneId.get(net.zone.id) ?? [];
      if (byZone.length === 1) {
        return byZone[0];
      }
    }
    return null;
  }

  generateArchitecture(data: {
    networks: MorpheusNetwork[];
    clusters: MorpheusCluster[];
    zones: MorpheusZone[];
    servers: MorpheusServer[];
    serverClusterMap: Map<number, number>;
  }): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const { networks, clusters, servers, serverClusterMap, zones } = data;
    const clusterIndex = this.mapClusters(clusters);
    const zoneIdToUuid = ObjectHierarchyHelper.buildZoneIdToUuidMap(zones);
    const nodes: ReturnType<typeof ObjectHierarchyHelper.createNode>[] = [];
    const logicalKeys = new Set<string>();
    const interfaceKeys = new Set<string>();
    const createdNetworkFolders = new Set<string>();

    for (const net of networks) {
      const cluster = this.resolveClusterForNetwork(net, clusterIndex);
      if (!cluster) {
        continue;
      }
      const clusterUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const zoneUuid = cluster.zone?.id != null ? zoneIdToUuid.get(cluster.zone.id) : undefined;
      if (!zoneUuid) {
        continue;
      }
      const cloudItemId = `${hId}_cloud_${zoneUuid}`;
      const cloudClustersFolder = `${cloudItemId}_clusters`;
      const clusterItemId = `${hId}_cluster_${clusterUuid}`;
      const netParent = `${clusterItemId}_networks`;

      // Create the _networks folder node under the cluster (once per cluster)
      if (!createdNetworkFolders.has(netParent)) {
        createdNetworkFolders.add(netParent);
        nodes.push(
          ObjectHierarchyHelper.createNode(netParent, 'Networks', 'networks', netParent, [
            hId,
            cloudItemId,
            cloudClustersFolder,
            clusterItemId,
          ])
        );
      }

      const logicalKey = `${cluster.id}:${net.id}`;
      if (!logicalKeys.has(logicalKey)) {
        logicalKeys.add(logicalKey);
        const netItemId = this.getLogicalNetworkItemId(hId, clusterUuid, net.id);
        nodes.push(
          ObjectHierarchyHelper.createNode(netItemId, net.name || String(net.id), 'network', String(net.id), [
            hId,
            cloudItemId,
            cloudClustersFolder,
            clusterItemId,
            netParent,
          ])
        );
      }
    }

    for (const server of servers) {
      const clusterId = serverClusterMap.get(server.id);
      if (clusterId == null) {
        continue;
      }
      const cluster = clusterIndex.byId.get(clusterId);
      if (!cluster) {
        continue;
      }
      const clusterUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const zoneUuid = cluster.zone?.id != null ? zoneIdToUuid.get(cluster.zone.id) : undefined;
      if (!zoneUuid) {
        continue;
      }
      const cloudItemId = `${hId}_cloud_${zoneUuid}`;
      const cloudClustersFolder = `${cloudItemId}_clusters`;
      const clusterItemId = `${hId}_cluster_${clusterUuid}`;
      const hostUuid = ObjectHierarchyHelper.entityId(server, String(server.id));
      const hostItemId = `${hId}_host_${hostUuid}`;
      (server.interfaces ?? []).forEach((iface, index) => {
        const ifaceNodeKey = `${hostItemId}:${iface?.id ?? iface?.uuid ?? index}`;
        if (interfaceKeys.has(ifaceNodeKey)) {
          return;
        }
        interfaceKeys.add(ifaceNodeKey);
        const ifaceItemId = this.getInterfaceItemId(hId, hostItemId, iface, index);
        const interfaceLabel = iface?.name || iface?.displayName || iface?.network?.name || `interface-${String(index + 1)}`;
        nodes.push(
          ObjectHierarchyHelper.createNode(ifaceItemId, interfaceLabel, 'network', String(iface?.id ?? iface?.uuid ?? index), [
            hId,
            cloudItemId,
            cloudClustersFolder,
            clusterItemId,
            hostItemId,
            `${hostItemId}_networks`,
          ])
        );
      });
    }
    return nodes;
  }

  generateConf(data: {
    networks: MorpheusNetwork[];
    clusters: MorpheusCluster[];
    servers: MorpheusServer[];
    serverClusterMap: Map<number, number>;
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { networks, clusters, servers, serverClusterMap } = data;
    const clusterIndex = this.mapClusters(clusters);
    const result: Record<string, Record<string, string>> = {};
    for (const net of networks) {
      const cluster = this.resolveClusterForNetwork(net, clusterIndex);
      if (!cluster) {
        continue;
      }
      const clusterUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const itemId = this.getLogicalNetworkItemId(hId, clusterUuid, net.id);
      result[itemId] = {
        // Identity
        name: net.name || '',
        display_name: net.displayName || '',
        type: this.extractString(net.type),
        category: net.category || '',
        visibility: net.visibility || '',
        status: net.status || '',
        active: net.active != null ? String(net.active) : '',
        unique_id: net.uniqueId || '',
        internal_id: net.internalId || '',
        external_id: net.externalId || '',
        external_type: net.externalType || '',
        // IPv4
        cidr: net.cidr || '',
        netmask: net.netmask || '',
        gateway: net.gateway || '',
        subnet_address: net.subnetAddress || '',
        dns_primary: net.dnsPrimary || '',
        dns_secondary: net.dnsSecondary || '',
        dhcp_server: net.dhcpServer != null ? String(net.dhcpServer) : '',
        ipv4_enabled: net.ipv4Enabled != null ? String(net.ipv4Enabled) : '',
        // IPv6
        cidr_ipv6: net.cidrIPv6 || '',
        netmask_ipv6: net.netmaskIPv6 || '',
        gateway_ipv6: net.gatewayIPv6 || '',
        dns_primary_ipv6: net.dnsPrimaryIPv6 || '',
        dns_secondary_ipv6: net.dnsSecondaryIPv6 || '',
        dhcp_server_ipv6: net.dhcpServerIPv6 != null ? String(net.dhcpServerIPv6) : '',
        ipv6_enabled: net.ipv6Enabled != null ? String(net.ipv6Enabled) : '',
        // DHCP / mask
        dhcp_ip: net.dhcpIp || '',
        prefix_length: net.prefixLength || '',
        broadcast: net.broadcast || '',
        // Switching
        bridge_name: net.bridgeName || '',
        bridge_interface: net.bridgeInterface || '',
        interface_name: net.interfaceName || '',
        vswitch_name: net.vswitchName || '',
        vlan_id: net.vlanId != null ? String(net.vlanId) : '',
        switch_id: net.switchId || '',
        fabric_id: net.fabricId || '',
        // Pools / zoning
        pool_name: net.pool?.name || '',
        pool_ipv6_name: net.poolIPv6?.name || '',
        zone_pool: this.extractString(net.zonePool),
        cloud_name: net.zone?.name || '',
        availability_zone: net.availabilityZone || '',
        // Policy
        network_role: net.networkRole || '',
        network_proxy: net.networkProxy?.name || '',
        network_domain: net.networkDomain?.name || '',
        tftp_server: net.tftpServer || '',
        boot_file: net.bootFile || '',
        enable_admin: net.enableAdmin != null ? String(net.enableAdmin) : '',
        default_network: net.defaultNetwork != null ? String(net.defaultNetwork) : '',
        assign_public_ip: net.assignPublicIp != null ? String(net.assignPublicIp) : '',
        allow_static_override:
          net.allowStaticOverride != null ? String(net.allowStaticOverride) : '',
        appliance_url_proxy_bypass:
          net.applianceUrlProxyBypass != null ? String(net.applianceUrlProxyBypass) : '',
        // Counters
        tenant_count: String(net.tenants?.length ?? 0),
        subnet_count: String(net.subnets?.length ?? 0),
        // Tenancy
        tenant_name: net.account?.name || '',
        owner_name: net.owner?.username || net.owner?.name || '',
      };
    }

    for (const server of servers) {
      const clusterId = serverClusterMap.get(server.id);
      if (clusterId == null) {
        continue;
      }
      const cluster = clusterIndex.byId.get(clusterId);
      if (!cluster) {
        continue;
      }
      const hostUuid = ObjectHierarchyHelper.entityId(server, String(server.id));
      const hostItemId = `${hId}_host_${hostUuid}`;
      (server.interfaces ?? []).forEach((iface, index) => {
        const itemId = this.getInterfaceItemId(hId, hostItemId, iface, index);
        result[itemId] = {
          name: iface?.name || iface?.displayName || '',
          ip_address: iface?.ipAddress || '',
          mac_address: iface?.macAddress || '',
          public_ip_address: iface?.publicIpAddress || '',
          network_name: iface?.network?.name || '',
          network_id: iface?.network?.id != null ? String(iface.network.id) : '',
          type: this.extractString(iface?.type),
          primary_interface: String(iface?.primaryInterface ?? ''),
          active: String(iface?.active ?? ''),
        };
      });
    }
    return result;
  }

  generateHealthStatus(data: {
    networks: MorpheusNetwork[];
    clusters: MorpheusCluster[];
    servers: MorpheusServer[];
    serverClusterMap: Map<number, number>;
  }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    const { networks, clusters, servers, serverClusterMap } = data;
    const clusterIndex = this.mapClusters(clusters);
    const statuses: { item_id: string; label: string; status: string; data: string }[] = [];

    for (const net of networks) {
      const cluster = this.resolveClusterForNetwork(net, clusterIndex);
      if (!cluster) {
        continue;
      }
      const clusterUuid = ObjectHierarchyHelper.entityId(cluster, String(cluster.id));
      const hs = StatusMapper.mapNetworkHealth(net.status, net.active);
      statuses.push({
        item_id: this.getLogicalNetworkItemId(hId, clusterUuid, net.id),
        label: net.name || net.displayName || String(net.id),
        status: hs.status,
        data: hs.reason || '',
      });
    }

    for (const server of servers) {
      if (!ObjectHierarchyHelper.isHost(server, serverClusterMap)) {
        continue;
      }
      const hostUuid = ObjectHierarchyHelper.entityId(server, String(server.id));
      const hostItemId = `${hId}_host_${hostUuid}`;
      const hostLabel = server.name || server.hostname || hostUuid;
      (server.interfaces ?? []).forEach((iface, index) => {
        if (iface.active !== false) {
          return;
        }
        const ifaceLabel = iface.name || iface.displayName || iface.network?.name || `interface-${String(index + 1)}`;
        statuses.push({
          item_id: this.getInterfaceItemId(hId, hostItemId, iface, index),
          label: `${hostLabel} / ${ifaceLabel}`,
          status: iface.primaryInterface === true ? 'error' : 'warning',
          data: 'Network interface inactive',
        });
      });
    }

    return statuses;
  }
}
