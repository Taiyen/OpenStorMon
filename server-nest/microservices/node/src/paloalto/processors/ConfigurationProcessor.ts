import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import type {
  PanOsConfigurationTrackingSnapshot,
  PanOsFetchedData,
  PanOsHaTrackingSnapshot,
} from '../Types';
import { BaseProcessor } from './BaseProcessor';
import type { PaloAltoConfiguration } from './ProcessorTypes';

export class ConfigurationProcessor extends BaseProcessor {
  process(
    data: PanOsFetchedData,
    configurationTracking: PanOsConfigurationTrackingSnapshot,
    haTracking: PanOsHaTrackingSnapshot
  ): PaloAltoConfiguration {
    const info = data.systemInfo;
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const interfaces = this.effectiveInterfaces(data);
    const uptime = this.formatUptime(info.uptime);
    const physicalPorts = interfaces.filter(item => item.kind === 'physical').length;
    const activeVpn = data.vpnTunnels.filter(item => this.vpnIsUp(this.vpnOperationalState(item))).length;
    const policies = this.policySummary(data);
    const appContentAge = this.contentAgeDays(info.appReleaseDate);
    const threatContentAge = this.contentAgeDays(info.threatReleaseDate);
    const result: PaloAltoConfiguration = {
      [deviceId]: {
        hostname: info.hostname,
        device_name: info.deviceName,
        model: info.model,
        family: info.family,
        serial: info.serial,
        firmware_version: info.swVersion,
        version: info.swVersion,
        app_version: info.appVersion,
        app_release_date: info.appReleaseDate || '',
        app_content_age_days: this.textNumber(appContentAge === undefined ? undefined : Math.floor(appContentAge)),
        threat_version: info.threatVersion,
        threat_release_date: info.threatReleaseDate || '',
        threat_content_age_days: this.textNumber(threatContentAge === undefined ? undefined : Math.floor(threatContentAge)),
        antivirus_version: info.avVersion || '',
        antivirus_release_date: info.avReleaseDate || '',
        wildfire_version: info.wildfireVersion || '',
        wildfire_release_date: info.wildfireReleaseDate || '',
        url_filtering_version: info.urlFilteringVersion || '',
        globalprotect_client_version: info.globalProtectClientVersion || '',
        device_certificate_status: info.deviceCertificateStatus || '',
        advanced_routing: info.advancedRouting || '',
        platform_family: info.platformFamily || '',
        vm_license: info.vmLicense || '',
        vm_capacity_tier: info.vmCapacityTier || '',
        vm_cores: info.vmCores || '',
        vm_memory: info.vmMemory || '',
        ip_address: info.ipAddress,
        netmask: info.netmask,
        default_gateway: info.defaultGateway,
        mac_address: info.macAddress,
        uptime,
        up_time: uptime,
        multi_vsys: info.multiVsys,
        operational_mode: info.operationalMode,
        ha_mode: data.ha?.mode || '',
        ha_group_id: data.ha?.groupId || '',
        total_interfaces: String(interfaces.length),
        total_ports: String(physicalPorts),
        total_vsys: String(this.vsysNames(data, interfaces).length),
        total_zones: String(data.inventory?.zones.length || 0),
        total_virtual_routers: String(data.inventory?.virtualRouters.length || 0),
        total_ipsec_tunnels: String(data.vpnTunnels.length),
        active_ipsec_tunnels: String(activeVpn),
        rest_api_version: data.inventory?.restVersion || '',
        rest_inventory_collected_at: data.inventory?.collectedAt
          ? String(Math.floor(data.inventory.collectedAt))
          : '',
        detected_inventory_changes: String(configurationTracking.changes),
        last_detected_inventory_change: configurationTracking.lastChangeAt
          ? String(Math.floor(configurationTracking.lastChangeAt))
          : '',
        licenses: String(data.licenses.length),
        license_names: data.licenses.map(item => item.name).join(', '),
        certificates: String(data.certificates.length),
        certificate_names: data.certificates.map(item => item.name).join(', '),
        hardware_sensors: String(data.hardware.length),
        hardware_faults: data.hardware.filter(item => !this.stateOk(item.status)).map(item => item.name).join(', '),
        routes_total: this.textNumber(data.routing?.total),
        routes_active: this.textNumber(data.routing?.active),
        routes_connected: this.textNumber(data.routing?.connected),
        routes_static: this.textNumber(data.routing?.static),
        routes_bgp: this.textNumber(data.routing?.bgp),
        routes_ospf: this.textNumber(data.routing?.ospf),
        nat_pools: String(data.natPools.length),
        policy_rules: this.textNumber(policies?.total),
        policy_rules_unused: this.textNumber(policies?.unused),
        logging_forwarding_status: data.logging?.forwardingStatus || '',
        ha_links: data.haLinks.map(item => `${item.name}: ${item.localState}/${item.peerState}`).join(', '),
        ha_link_monitoring: data.haReadiness?.linkMonitoringState || '',
        ha_path_monitoring: data.haReadiness?.pathMonitoringState || '',
        ha_state_synchronization: data.haReadiness?.stateSynchronizationState || '',
        globalprotect_gateways: String(data.globalProtect.length),
        globalprotect_gateway_names: data.globalProtect.map(item => item.gateway).join(', '),
      },
    };

    for (const vsys of this.vsysNames(data, interfaces)) {
      const config = data.inventory?.vsys.find(item => item.name === vsys);
      result[ObjectHierarchyHelper.vsysItemId(this.hostcfgId, vsys)] = {
        name: vsys,
        display_name: config?.displayName || '',
        imported_interfaces: (config?.importedInterfaces || []).join(', '),
      };
    }
    for (const item of interfaces) {
      const inventory = data.inventory?.interfaces.find(config => config.vsys === item.vsys && config.name === item.name);
      const configuredLinkState = inventory?.configuredLinkState || '';
      result[this.interfaceId(item)] = {
        vsys: item.vsys,
        zone: item.zone || this.zoneForInterface(data, item.vsys, item.name),
        virtual_router: this.virtualRouterForInterface(data, item.vsys, item.name),
        type: this.interfaceTypeLabel(inventory, item.kind),
        vlan_tag: this.textNumber(inventory?.vlanTag),
        subinterface_id: inventory?.subinterfaceId || '',
        operational_status: item.state,
        working_state: item.state.toLowerCase() === 'up' ? 'used' : 'unused',
        admin_status: configuredLinkState || item.state,
        configured_link_state: configuredLinkState,
        speed: item.speedMbps === undefined ? '' : String(item.speedMbps),
        duplex: item.duplex,
        mac_address: item.mac,
        ip_address: item.ip || (inventory?.ipAddresses || []).join(', '),
        ipv6_address: (inventory?.ipv6Addresses || []).join(', '),
        ipv4_assignment: inventory?.ipv4Assignment || '',
        mtu: inventory?.mtu === undefined ? '' : String(inventory.mtu),
        comment: inventory?.comment || '',
        parent_interface: inventory?.parentInterface || '',
        aggregate_group: inventory?.aggregateGroup || '',
        netflow_profile: inventory?.netflowProfile || '',
        management_profile: inventory?.managementProfile || '',
        sdwan_enabled: inventory?.sdwanEnabled === undefined ? '' : inventory.sdwanEnabled ? 'yes' : 'no',
      };
    }
    for (const vpn of data.vpnTunnels) {
      const config = data.inventory?.ipsecTunnels.find(item => item.vsys === vpn.vsys && item.name === vpn.name);
      const gateway = data.inventory?.ikeGateways.find(item => config?.ikeGateways.includes(item.name));
      result[ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, vpn.vsys, vpn.name)] = {
        vsys: vpn.vsys,
        name: vpn.name,
        tunnel_status: this.vpnOperationalState(vpn),
        ike_status: vpn.ikeState || '',
        ipsec_status: vpn.ipsecState || '',
        tunnel_interface: vpn.tunnelInterface || config?.tunnelInterface || '',
        remote_gateway: vpn.peer,
        encapsulation: vpn.encapsulation,
        ike_gateway: (config?.ikeGateways || []).join(', '),
        ike_version: gateway?.protocolVersion || '',
        local_interface: gateway?.localInterface || '',
        sa_uptime: this.formatDuration(vpn.uptimeSeconds),
        last_success: vpn.lastEstablishedAt || '',
        time_since_last_success: this.formatDuration(this.ageSeconds(vpn.lastEstablishedAt)),
      };
      if (vpn.peer) {
        result[ObjectHierarchyHelper.vpnPeerItemId(this.hostcfgId, vpn.vsys, vpn.name, vpn.peer)] = {
          vsys: vpn.vsys,
          tunnel: vpn.name,
          remote_gateway: vpn.peer,
        };
      }
    }
    for (const zone of data.inventory?.zones || []) {
      result[ObjectHierarchyHelper.zoneItemId(this.hostcfgId, zone.vsys, zone.name)] = {
        vsys: zone.vsys,
        name: zone.name,
        interfaces: zone.interfaces.join(', '),
      };
    }
    for (const router of data.inventory?.virtualRouters || []) {
      result[ObjectHierarchyHelper.virtualRouterItemId(this.hostcfgId, router.vsys, router.name)] = {
        vsys: router.vsys,
        name: router.name,
        interfaces: router.interfaces.join(', '),
      };
    }
    for (const member of (data.ha?.members || []).filter(member => Boolean(member.serial))) {
      const tracking = haTracking.members[member.serial];
      const unavailableSeconds = tracking?.unavailableSince === undefined
        ? undefined
        : Math.max(0, this.timestamp - tracking.unavailableSince);
      result[ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, member.serial)] = {
        role: member.role,
        serial: member.serial,
        state: member.state,
        running_sync: member.runningSync,
        ha_links: data.haLinks
          .map(link => `${link.name}: ${member.role === 'local' ? link.localState : link.peerState}`)
          .join(', '),
        link_monitoring: data.haReadiness?.linkMonitoringState || '',
        path_monitoring: data.haReadiness?.pathMonitoringState || '',
        state_synchronization: data.haReadiness?.stateSynchronizationState || '',
        role_changes: this.textNumber(tracking?.roleChanges),
        peer_unavailable_since: member.role === 'peer' && tracking?.unavailableSince
          ? new Date(tracking.unavailableSince * 1000).toISOString()
          : '',
        peer_unavailable_for: member.role === 'peer' ? this.formatDuration(unavailableSeconds) : '',
        failovers: member.role === 'local' ? String(haTracking.failovers) : '',
        last_failover: member.role === 'local' && haTracking.lastFailoverAt
          ? new Date(haTracking.lastFailoverAt * 1000).toISOString()
          : '',
        time_since_last_failover: member.role === 'local' && haTracking.lastFailoverAt
          ? this.formatDuration(this.timestamp - haTracking.lastFailoverAt)
          : '',
      };
    }
    for (const peer of data.routingPeers) {
      result[ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'routingpeer', peer.vsys, `${peer.protocol}_${peer.virtualRouter}_${peer.name}`)] = {
        protocol: peer.protocol.toUpperCase(),
        name: peer.name,
        vsys: peer.vsys,
        virtual_router: peer.virtualRouter,
        peer_address: peer.peerAddress,
        router_id: peer.routerId,
        remote_as: this.textNumber(peer.remoteAs),
        state: peer.state,
        session_uptime: this.routingPeerIsUp(peer.protocol, peer.state)
          ? this.formatDuration(peer.establishedSeconds)
          : '',
      };
    }
    for (const pool of data.natPools) {
      result[ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'natpool', pool.vsys, pool.name)] = {
        name: pool.name,
        vsys: pool.vsys,
        used: this.textNumber(pool.used),
        available: this.textNumber(pool.available),
      };
    }
    for (const gateway of data.globalProtect) {
      result[ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'gpgateway', 'shared', gateway.gateway)] = {
        name: gateway.gateway,
        client_versions: gateway.clientVersions || '',
      };
    }
    for (const sensor of this.sensorObjects(data)) {
      result[ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'sensor', sensor.name)] = {
        name: sensor.name,
        type: sensor.type,
        sensor_type: this.sensorCategory(sensor),
        status: sensor.status,
        unit: sensor.unit,
      };
    }
    for (const dataplane of data.dataplanes) {
      result[ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'dataplane', dataplane.name)] = {
        name: dataplane.name,
        slot: dataplane.slot,
      };
    }
    for (const license of data.licenses) {
      result[ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'license', license.name)] = {
        name: license.name,
        feature: license.feature,
        expires_at: license.expiresAt,
        status: license.status,
      };
    }
    for (const certificate of data.certificates) {
      result[ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'certificate', certificate.name)] = {
        name: certificate.name,
        subject: certificate.subject,
        expires_at: certificate.expiresAt,
        status: certificate.status,
      };
    }
    for (const policy of data.policyStatistics) {
      result[ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'policy', policy.vsys, `${policy.rulebase}_${policy.name}`)] = {
        name: policy.name,
        vsys: policy.vsys,
        rulebase: policy.rulebase,
        hit_count: this.textNumber(policy.hitCount),
        state: policy.hitCount === undefined ? '' : policy.hitCount === 0 ? 'Unused' : 'Used',
        last_hit: this.policyTime(policy.lastHitAt),
        days_since_last_hit: policy.lastHitAt
          ? this.textNumber(Math.floor(Math.max(0, this.timestamp - policy.lastHitAt) / 86400))
          : '',
        first_hit: this.policyTime(policy.firstHitAt),
        created: this.policyTime(policy.createdAt),
        modified: this.policyTime(policy.modifiedAt),
        last_reset: this.policyTime(policy.lastResetAt),
      };
    }
    return result;
  }

  /** `rule-hit-count` timestamp as `YYYY-MM-DD HH:MM:SS UTC` (sorts as text); 0 = never. */
  private policyTime(epoch?: number): string {
    if (epoch === undefined) return '';
    if (epoch <= 0) return 'never';
    return `${new Date(epoch * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
  }
}
