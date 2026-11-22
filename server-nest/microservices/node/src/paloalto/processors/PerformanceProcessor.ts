import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import type {
  PanOsConfigurationTrackingSnapshot,
  PanOsFetchedData,
  PanOsHaTrackingSnapshot,
  PanOsInterface,
  PanOsVpnTunnel,
} from '../Types';
import { BaseProcessor } from './BaseProcessor';
import type { PaloAltoPerformance } from './ProcessorTypes';

export class PerformanceProcessor extends BaseProcessor {
  process(
    data: PanOsFetchedData,
    haTracking: PanOsHaTrackingSnapshot,
    configurationTracking: PanOsConfigurationTrackingSnapshot
  ): PaloAltoPerformance {
    const performance: PaloAltoPerformance = {};
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const sessionPercent = data.sessions?.active !== undefined && data.sessions.maximum
      ? (data.sessions.active / data.sessions.maximum) * 100
      : undefined;
    const activeGlobalProtectTunnels = this.sum(data.globalProtect.map(item => item.activeTunnels));
    const maximumGlobalProtectTunnels = this.sum(data.globalProtect.map(item => item.maximumTunnels));
    const globalProtectCapacityKnown = data.globalProtect.length > 0
      && data.globalProtect.every(item => item.activeTunnels !== undefined && item.maximumTunnels !== undefined);
    const deviceMetrics: Record<string, number | undefined> = {
      management_cpu_usage: data.management?.cpuUsedPercent,
      memory_used_percent: data.management?.memoryUsedPercent,
      dataplane_cpu_usage: this.max(data.dataplanes.map(item => item.cpuLoadPercent)),
      packet_buffer_used_percent: this.max(data.dataplanes.map(item => item.packetBufferPercent)),
      sessions_total: data.sessions?.active,
      sessions_max: data.sessions?.maximum,
      sessions_used_percent: sessionPercent,
      sessions_tcp: data.sessions?.tcp,
      sessions_udp: data.sessions?.udp,
      sessions_icmp: data.sessions?.icmp,
      setup_rate: data.sessions?.cps,
      session_packet_rate: data.sessions?.packetRate,
      session_throughput_bits: data.sessions?.throughputKbps === undefined
        ? undefined
        : data.sessions.throughputKbps * 1_000,
      sessions_ssl_proxy: data.sessions?.sslProxy,
      sessions_decrypted: data.sessions?.sslDecrypt,
      app_content_age_days: this.contentAgeDays(data.systemInfo.appReleaseDate),
      threat_content_age_days: this.contentAgeDays(data.systemInfo.threatReleaseDate),
      ipsec_tunnels: data.vpnTunnels.length,
      ipsec_active_tunnels: data.vpnTunnels.filter(item => this.vpnIsUp(this.vpnOperationalState(item))).length,
      ike_active_tunnels: data.vpnTunnels.filter(item => this.vpnIsUp(item.ikeState || '')).length,
      routes_total: data.routing?.total,
      routes_active: data.routing?.active,
      routes_connected: data.routing?.connected,
      routes_static: data.routing?.static,
      routes_bgp: data.routing?.bgp,
      routes_ospf: data.routing?.ospf,
      nat_used_percent: this.max(data.natPools.map(item => item.usedPercent)),
      logging_disk_used_percent: data.logging?.diskUsedPercent,
      logging_rate: data.logging?.logsPerSecond,
      logging_queue_depth: data.logging?.queueDepth,
      logging_forwarding_latency_ms: data.logging?.forwardingLatencyMs,
      logging_traffic_rate: data.logging?.trafficLogsPerSecond,
      logging_threat_rate: data.logging?.threatLogsPerSecond,
      logging_system_rate: data.logging?.systemLogsPerSecond,
      logging_config_rate: data.logging?.configLogsPerSecond,
      globalprotect_active_tunnels: activeGlobalProtectTunnels,
      globalprotect_max_tunnels: maximumGlobalProtectTunnels,
      globalprotect_used_percent: globalProtectCapacityKnown && maximumGlobalProtectTunnels
        ? activeGlobalProtectTunnels! / maximumGlobalProtectTunnels * 100
        : undefined,
      configuration_changes_total: configurationTracking.changes,
      configuration_change_events: this.previousConfigurationTracking?.fingerprint
        && configurationTracking.fingerprint !== this.previousConfigurationTracking.fingerprint ? 1 : 0,
    };

    const trafficObservedAt = data.runtimeCollectedAt?.trafficHealth;
    deviceMetrics.packets_dropped = this.counters.rate(
      deviceId, 'trafficPacketsDropped', data.trafficHealth?.packetsDropped, trafficObservedAt
    );
    deviceMetrics.firewall_drops = this.counters.rate(
      deviceId, 'trafficFirewallDrops', data.trafficHealth?.firewallDrops, trafficObservedAt
    );
    deviceMetrics.flow_drops = this.counters.rate(
      deviceId, 'trafficFlowDrops', data.trafficHealth?.flowDrops, trafficObservedAt
    );
    deviceMetrics.resource_drops = this.counters.rate(
      deviceId, 'trafficResourceDrops', data.trafficHealth?.resourceDrops, trafficObservedAt
    );
    deviceMetrics.other_drops = this.counters.rate(
      deviceId, 'trafficOtherDrops', data.trafficHealth?.otherDrops, trafficObservedAt
    );
    const loggingObservedAt = data.runtimeCollectedAt?.logging;
    deviceMetrics.logging_forwarding_failures = this.counters.rate(
      deviceId, 'loggingForwardingFailures', data.logging?.forwardingFailures, loggingObservedAt
    );
    deviceMetrics.logging_dropped = this.counters.rate(
      deviceId, 'loggingDroppedLogs', data.logging?.droppedLogs, loggingObservedAt
    );
    const policies = this.policySummary(data);
    deviceMetrics.policy_rules_total = policies?.total;
    deviceMetrics.policy_rules_unused = policies?.unused;
    // Sum of all rule hit counters; a removed rule or a counter reset yields no rate for that run.
    deviceMetrics.policy_hit_rate = this.counters.rate(
      deviceId, 'policyHits', policies?.hits, data.runtimeCollectedAt?.policyStatistics
    );

    this.addInterfacePerformance(data, performance, deviceMetrics);
    this.addVpnPerformance(data, performance);
    this.addHaPerformance(data, performance, haTracking);
    this.addRoutingPerformance(data, performance);
    this.addDomainPerformance(data, performance);

    this.addPerf(performance, 'device', deviceId, deviceMetrics);
    return performance;
  }

  private addInterfacePerformance(
    data: PanOsFetchedData,
    performance: PaloAltoPerformance,
    deviceMetrics: Record<string, number | undefined>
  ): void {
    const countersByName = new Map(data.interfaceCounters.map(item => [item.name, item]));
    const deviceRollup: Record<string, number> = {};
    const interfaceMetrics: Array<{
      item: PanOsInterface;
      subsystem: string;
      metrics: Record<string, number | undefined>;
    }> = [];
    const rollupMetrics = [
      'bits_data_in', 'bits_data_out', 'data_in', 'data_out',
      'unicast_pkts_in', 'unicast_pkts_out',
      'error_in', 'error_out', 'discards_in', 'discards_out',
    ];
    for (const item of this.effectiveInterfaces(data)) {
      const current = countersByName.get(item.name);
      if (!current) continue;
      const metrics = this.interfaceMetrics(item, current);
      const subsystem = this.interfaceSubsystem(item.kind);
      this.addPerf(performance, subsystem, this.interfaceId(item), metrics);
      interfaceMetrics.push({ item, subsystem, metrics });
    }
    for (const item of this.canonicalInterfaceMetrics(interfaceMetrics, true)) {
      for (const key of rollupMetrics) {
        const value = item.metrics[key];
        if (value !== undefined) deviceRollup[key] = (deviceRollup[key] || 0) + value;
      }
    }
    const measuredVsys = [...new Set(interfaceMetrics.map(item => item.item.vsys))]
      .filter(vsys => Boolean(vsys) && vsys !== 'shared');
    for (const vsys of measuredVsys) {
      const rollup: Record<string, number> = {};
      const candidates = interfaceMetrics.filter(item => item.item.vsys === vsys);
      for (const item of this.canonicalInterfaceMetrics(candidates, false)) {
        for (const key of rollupMetrics) {
          const value = item.metrics[key];
          if (value !== undefined) rollup[key] = (rollup[key] || 0) + value;
        }
      }
      this.addPerf(performance, 'vsys', ObjectHierarchyHelper.vsysItemId(this.hostcfgId, vsys), rollup);
    }
    Object.assign(deviceMetrics, deviceRollup);
  }

  private addVpnPerformance(data: PanOsFetchedData, performance: PaloAltoPerformance): void {
    for (const vpn of data.vpnTunnels) {
      const id = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, vpn.vsys, vpn.name);
      const rxRate = this.vpnRate(id, vpn, 'rxBytes');
      const txRate = this.vpnRate(id, vpn, 'txBytes');
      const rxPacketRate = this.vpnRate(id, vpn, 'rxPackets');
      const txPacketRate = this.vpnRate(id, vpn, 'txPackets');
      this.addPerf(performance, 'vpntunnel', id, {
        ipsec_rx_bits: rxRate === undefined ? undefined : rxRate * 8,
        ipsec_tx_bits: txRate === undefined ? undefined : txRate * 8,
        ipsec_rx_packets: rxPacketRate,
        ipsec_tx_packets: txPacketRate,
        ipsec_rekeys: this.counters.rate(id, 'rekeys', vpn.rekeys),
        ipsec_errors: this.counters.rate(id, 'errors', vpn.errors),
        ipsec_drops: this.counters.rate(id, 'drops', vpn.drops),
      });
    }
  }

  private vpnRate(id: string, vpn: PanOsVpnTunnel, metric: 'rxBytes' | 'txBytes' | 'rxPackets' | 'txPackets'): number | undefined {
    if (vpn[metric] !== undefined) return this.counters.rate(id, metric, vpn[metric]);
    const samples = vpn.counterSamples || [];
    const tunnelSamples = samples.filter(sample => sample.source === 'tunnel');
    const selected = tunnelSamples.some(sample => sample[metric] !== undefined)
      ? tunnelSamples : samples.filter(sample => sample.source === 'ipsec');
    if (new Set(selected.map(sample => sample.name)).size !== selected.length) return undefined;
    const rates = selected.map(sample =>
      this.counters.rate(`${id}:${sample.source}:${sample.name}`, metric, sample[metric])
    );
    return rates.length && rates.every((rate): rate is number => rate !== undefined)
      ? rates.reduce((sum, rate) => sum + rate, 0) : undefined;
  }

  private addHaPerformance(
    data: PanOsFetchedData,
    performance: PaloAltoPerformance,
    haTracking: PanOsHaTrackingSnapshot
  ): void {
    for (const member of (data.ha?.members || []).filter(member => Boolean(member.serial))) {
      const id = ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, member.serial);
      const tracking = haTracking.members[member.serial];
      const previousTracking = this.previousHaTracking?.members[member.serial];
      const active = this.haMemberActiveValue(member.state);
      const previousActive = previousTracking ? this.haMemberActiveValue(previousTracking.state) : undefined;
      const roleChangeEvent = previousActive !== undefined && active !== undefined && previousActive !== active ? 1 : 0;
      const failoverEvent = member.role === 'local'
        && Boolean(this.previousHaTracking?.activeSerial)
        && Boolean(haTracking.activeSerial)
        && this.previousHaTracking!.activeSerial !== haTracking.activeSerial ? 1 : 0;
      const reachable = this.haMemberReachable(member.state);
      const synchronized = this.haMemberSynchronized(member.runningSync);
      const linkMetrics: Record<string, number | undefined> = {};
      let linksUp = 0;
      let linksKnown = 0;
      for (const link of data.haLinks) {
        const state = member.role === 'local' ? link.localState : link.peerState;
        const up = this.stateIsUnknown(state) ? undefined : this.stateOk(state) ? 1 : 0;
        if (up !== undefined) linksKnown += 1;
        if (up === 1) linksUp += 1;
        const metric = this.haLinkMetric(link.name);
        if (metric) linkMetrics[metric] = up;
      }
      const clusterMetrics = member.role === 'local' ? {
        ha_failovers_total: haTracking.failovers,
        ha_transitions_total: data.haPerformance?.transitions,
        ha_flaps_total: data.haPerformance?.flaps,
        ha_control_packets_in: this.counters.rate(
          id, 'haControlPacketsReceived', data.haPerformance?.controlPacketsReceived,
          data.runtimeCollectedAt?.haControlLink
        ),
        ha_control_packets_out: this.counters.rate(
          id, 'haControlPacketsSent', data.haPerformance?.controlPacketsSent,
          data.runtimeCollectedAt?.haControlLink
        ),
        ha_control_drops: this.counters.rate(
          id, 'haControlPacketsDropped', data.haPerformance?.controlPacketsDropped,
          data.runtimeCollectedAt?.haControlLink
        ),
        ha_control_errors: this.counters.rate(
          id, 'haControlErrors', data.haPerformance?.controlErrors,
          data.runtimeCollectedAt?.haControlLink
        ),
      } : {};
      const localReadinessMetrics = member.role === 'local' ? {
        ha_link_monitoring_up: data.haReadiness?.linkMonitoringState
          ? this.stateOk(data.haReadiness.linkMonitoringState) ? 1 : 0 : undefined,
        ha_path_monitoring_up: data.haReadiness?.pathMonitoringState
          ? this.stateOk(data.haReadiness.pathMonitoringState) ? 1 : 0 : undefined,
        ha_state_sync_up: data.haReadiness?.stateSynchronizationState
          ? this.stateOk(data.haReadiness.stateSynchronizationState) ? 1 : 0 : undefined,
        ha_sessions_synchronized: data.haReadiness?.sessionsSynchronized,
        ha_sessions_pending: data.haReadiness?.sessionsPending,
      } : {};
      this.addPerf(performance, 'hamember', id, {
        ha_role_active: active,
        ha_member_reachable: reachable === undefined ? undefined : reachable ? 1 : 0,
        ha_configuration_synchronized: synchronized === undefined ? undefined : synchronized ? 1 : 0,
        ...localReadinessMetrics,
        ha_role_changes_total: tracking?.roleChanges,
        ha_role_change_events: roleChangeEvent,
        ha_links_up: data.haLinks.length ? linksUp : undefined,
        ha_links_total: data.haLinks.length || undefined,
        ha_links_up_percent: data.haLinks.length && linksKnown === data.haLinks.length
          ? linksUp / data.haLinks.length * 100
          : undefined,
        ...linkMetrics,
        ...clusterMetrics,
        ...(member.role === 'local' ? { ha_failover_events: failoverEvent } : {}),
      });
    }
  }

  private addRoutingPerformance(data: PanOsFetchedData, performance: PaloAltoPerformance): void {
    for (const peer of data.routingPeers) {
      const id = ObjectHierarchyHelper.scopedItemId(
        this.hostcfgId, 'routingpeer', peer.vsys, `${peer.protocol}_${peer.virtualRouter}_${peer.name}`
      );
      const peerStateUnknown = this.stateIsUnknown(peer.state);
      const peerUp = this.routingPeerIsUp(peer.protocol, peer.state);
      const routingObservedAt = peer.protocol === 'bgp'
        ? data.runtimeCollectedAt?.bgpPeers ?? data.runtimeCollectedAt?.routingPeers
        : data.runtimeCollectedAt?.ospfPeers ?? data.runtimeCollectedAt?.routingPeers;
      this.addPerf(performance, 'routingpeer', id, {
        routing_peer_up: peerStateUnknown ? undefined : peerUp ? 1 : 0,
        routing_prefixes_received: peer.prefixesReceived,
        routing_prefixes_accepted: peer.prefixesAccepted,
        routing_prefixes_advertised: peer.prefixesAdvertised,
        routing_updates_in: this.counters.rate(id, 'updatesReceived', peer.updatesReceived, routingObservedAt),
        routing_updates_out: this.counters.rate(id, 'updatesSent', peer.updatesSent, routingObservedAt),
        routing_flaps_total: peer.flapCount,
        routing_flap_events: this.counters.delta(id, 'flapCount', peer.flapCount, routingObservedAt),
      });
    }
  }

  private addDomainPerformance(data: PanOsFetchedData, performance: PaloAltoPerformance): void {
    for (const pool of data.natPools) {
      this.addPerf(performance, 'natpool',
        ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'natpool', pool.vsys, pool.name), {
          nat_used: pool.used,
          nat_available: pool.available,
          nat_total: pool.used !== undefined && pool.available !== undefined ? pool.used + pool.available : undefined,
          nat_used_percent: pool.usedPercent,
        });
    }
    for (const gateway of data.globalProtect) {
      const id = ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'gpgateway', 'shared', gateway.gateway);
      this.addPerf(performance, 'gpgateway', id, {
        globalprotect_active_tunnels: gateway.activeTunnels,
        globalprotect_max_tunnels: gateway.maximumTunnels,
        globalprotect_used_percent: gateway.usedPercent,
        globalprotect_auth_failures: this.counters.rate(
          id, 'authenticationFailures', gateway.authenticationFailures, data.runtimeCollectedAt?.globalProtect
        ),
        globalprotect_current_users: gateway.currentUsers,
        globalprotect_connection_successes: this.counters.rate(
          id, 'successfulConnections', gateway.successfulConnections, data.runtimeCollectedAt?.globalProtect
        ),
        globalprotect_connection_failures: this.counters.rate(
          id, 'failedConnections', gateway.failedConnections, data.runtimeCollectedAt?.globalProtect
        ),
        globalprotect_logins: this.counters.rate(id, 'loginEvents', gateway.loginEvents, data.runtimeCollectedAt?.globalProtect),
        globalprotect_logouts: this.counters.rate(id, 'logoutEvents', gateway.logoutEvents, data.runtimeCollectedAt?.globalProtect),
        globalprotect_ipsec_tunnels: gateway.ipsecTunnels,
        globalprotect_ssl_tunnels: gateway.sslTunnels,
        globalprotect_tunnel_setup_ms: gateway.tunnelSetupMilliseconds,
      });
    }
    for (const sensor of this.sensorObjects(data)) {
      const category = this.sensorCategory(sensor);
      this.addPerf(performance, 'sensor',
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'sensor', sensor.name), {
          temperature: category === 'temperature' ? sensor.value : undefined,
          fan_speed: category === 'fan' ? sensor.value : undefined,
          voltage: category === 'voltage' || category === 'power' ? sensor.value : undefined,
        });
    }
    for (const dataplane of data.dataplanes) {
      this.addPerf(performance, 'dataplane',
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'dataplane', dataplane.name), {
          dataplane_cpu_usage: dataplane.cpuLoadPercent,
          packet_buffer_used_percent: dataplane.packetBufferPercent,
          packet_descriptor_used_percent: dataplane.packetDescriptorPercent,
          onchip_descriptor_used_percent: dataplane.onChipDescriptorPercent,
          flow_lookup_used_percent: dataplane.flowLookupPercent,
          flow_fastpath_used_percent: dataplane.flowFastpathPercent,
          flow_slowpath_used_percent: dataplane.flowSlowpathPercent,
        });
    }
  }
}
