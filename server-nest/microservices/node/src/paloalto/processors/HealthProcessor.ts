import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import type { PanOsFetchedData } from '../Types';
import { BaseProcessor } from './BaseProcessor';
import type { PaloAltoConfiguration, PaloAltoHealthRow, PaloAltoStatus } from './ProcessorTypes';

export class HealthProcessor extends BaseProcessor {
  process(data: PanOsFetchedData): { rows: PaloAltoHealthRow[]; configuration: PaloAltoConfiguration } {
    const rows: PaloAltoHealthRow[] = [];
    const configuration: PaloAltoConfiguration = {};
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const interfaces = this.effectiveInterfaces(data);
    const disabledVpn = new Set(this.currentIpsecConfigurations(data)
      .filter(item => item.disabled === true).map(item => `${item.vsys}:${item.name}`));
    const sessionPercent = data.sessions?.active !== undefined && data.sessions.maximum
      ? (data.sessions.active / data.sessions.maximum) * 100
      : undefined;
    const dataplaneCpu = this.max(data.dataplanes.map(item => item.cpuLoadPercent));
    const buffer = this.max(data.dataplanes.map(item => item.packetBufferPercent));
    const appContentAge = this.contentAgeDays(data.systemInfo.appReleaseDate);
    const threatContentAge = this.contentAgeDays(data.systemInfo.threatReleaseDate);
    const deviceProblems: string[] = [];
    let deviceStatus: PaloAltoStatus = 'ok';

    for (const [label, value, warning, error] of [
      ['management CPU', data.management?.cpuUsedPercent, 80, 95],
      ['management memory', data.management?.memoryUsedPercent, 85, 95],
      ['dataplane CPU', dataplaneCpu, 80, 95],
      ['packet buffer', buffer, 80, 95],
      ['sessions', sessionPercent, 80, 95],
    ] as Array<[string, number | undefined, number, number]>) {
      if (value === undefined) continue;
      if (value >= error) {
        deviceStatus = 'error';
        deviceProblems.push(`${label} ${value.toFixed(1)}%`);
      } else if (value >= warning && deviceStatus !== 'error') {
        deviceStatus = 'warning';
        deviceProblems.push(`${label} ${value.toFixed(1)}%`);
      }
    }
    for (const [label, age] of [
      ['Applications content', appContentAge],
      ['Threat content', threatContentAge],
    ] as Array<[string, number | undefined]>) {
      if (age === undefined || age < 30) continue;
      if (age >= 90) deviceStatus = 'error';
      else if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`${label} is ${Math.floor(age)} days old`);
    }

    const certificateStatus = String(data.systemInfo.deviceCertificateStatus || '').trim();
    if (certificateStatus && !['valid', 'success', 'installed'].includes(certificateStatus.toLowerCase())) {
      if (['expired', 'invalid', 'revoked'].includes(certificateStatus.toLowerCase())) deviceStatus = 'error';
      else if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`device certificate ${certificateStatus}`);
    }
    for (const license of data.licenses) {
      const days = this.daysUntil(license.expiresAt);
      const explicitFailure = Boolean(license.status) && !this.stateOk(license.status);
      if (explicitFailure || (days !== undefined && days < 0)) {
        deviceStatus = 'error';
        deviceProblems.push(`license ${license.name} ${license.status || 'expired'}`);
      } else if (days !== undefined && days <= 30) {
        if (deviceStatus === 'ok') deviceStatus = 'warning';
        deviceProblems.push(`license ${license.name} expires in ${Math.ceil(days)} days`);
      }
    }
    for (const certificate of data.certificates) {
      const days = this.daysUntil(certificate.expiresAt);
      const explicitFailure = Boolean(certificate.status) && !this.stateOk(certificate.status);
      if (explicitFailure || (days !== undefined && days < 0)) {
        deviceStatus = 'error';
        deviceProblems.push(`certificate ${certificate.name} ${certificate.status || 'expired'}`);
      } else if (days !== undefined && days <= 30) {
        if (deviceStatus === 'ok') deviceStatus = 'warning';
        deviceProblems.push(`certificate ${certificate.name} expires in ${Math.ceil(days)} days`);
      }
    }
    const failedSensors = data.hardware.filter(sensor => Boolean(sensor.status) && !this.stateOk(sensor.status));
    if (failedSensors.length) {
      deviceStatus = 'error';
      deviceProblems.push(`${failedSensors.length} hardware sensor${failedSensors.length === 1 ? '' : 's'} unhealthy`);
    }
    const natUtilization = this.max(data.natPools.map(pool => pool.usedPercent));
    if (natUtilization !== undefined && natUtilization >= 80) {
      if (natUtilization >= 95) deviceStatus = 'error';
      else if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`NAT pool utilization ${natUtilization.toFixed(1)}%`);
    }
    if (data.logging?.diskUsedPercent !== undefined && data.logging.diskUsedPercent >= 80) {
      if (data.logging.diskUsedPercent >= 95) deviceStatus = 'error';
      else if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`log disk ${data.logging.diskUsedPercent.toFixed(1)}%`);
    }
    if (data.logging?.forwardingStatus && !this.stateOk(data.logging.forwardingStatus)) {
      if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`log forwarding ${data.logging.forwardingStatus}`);
    }
    const failedHaLinks = data.haLinks.filter(link => !this.stateOk(link.localState) || !this.stateOk(link.peerState));
    if (failedHaLinks.length) {
      deviceStatus = 'error';
      deviceProblems.push(`HA link ${failedHaLinks.map(link => link.name).join(', ')} down`);
    }
    for (const [label, value] of [
      ['HA link monitoring', data.haReadiness?.linkMonitoringState],
      ['HA path monitoring', data.haReadiness?.pathMonitoringState],
      ['HA state synchronization', data.haReadiness?.stateSynchronizationState],
    ] as Array<[string, string | undefined]>) {
      if (!value || this.stateOk(value) || this.stateIsUnknown(value)) continue;
      deviceStatus = 'error';
      deviceProblems.push(`${label} ${value}`);
    }
    const globalProtectUtilization = this.max(data.globalProtect.map(item => item.usedPercent));
    if (globalProtectUtilization !== undefined && globalProtectUtilization >= 80) {
      if (globalProtectUtilization >= 95) deviceStatus = 'error';
      else if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`GlobalProtect utilization ${globalProtectUtilization.toFixed(1)}%`);
    }
    const failedHaMembers = (data.ha?.members || []).filter(member => !this.haMemberOk(member));
    if (failedHaMembers.length) {
      deviceStatus = 'error';
      deviceProblems.push(`HA ${failedHaMembers.map(member => `${member.role} ${member.state || 'unknown'}`).join(', ')}`);
    }
    const failedVpn = data.vpnTunnels.filter(item => {
      const state = this.vpnOperationalState(item);
      return !disabledVpn.has(`${item.vsys}:${item.name}`) && !this.vpnIsUp(state) && !this.stateIsUnknown(state);
    });
    if (failedVpn.length) {
      if (deviceStatus === 'ok') deviceStatus = 'warning';
      deviceProblems.push(`${failedVpn.length} IPsec tunnel${failedVpn.length === 1 ? '' : 's'} down`);
    }
    this.addHealth(rows, configuration, deviceId, this.hostalias, deviceStatus, deviceProblems.join(', '));

    for (const vsys of this.vsysNames(data, interfaces)) {
      this.addHealth(rows, configuration, ObjectHierarchyHelper.vsysItemId(this.hostcfgId, vsys), vsys, 'ok', '');
    }
    for (const item of interfaces) {
      const status: PaloAltoStatus = this.stateIsUnknown(item.state)
        ? 'unknown'
        : item.state.toLowerCase() === 'up' ? 'ok' : 'error';
      this.addHealth(rows, configuration, this.interfaceId(item), item.name, status,
        item.stateReason || (status === 'ok' ? '' : `Interface is ${item.state || 'unknown'}`));
    }
    for (const vpn of data.vpnTunnels) {
      const operationalState = this.vpnOperationalState(vpn);
      const disabled = disabledVpn.has(`${vpn.vsys}:${vpn.name}`) && !this.vpnIsUp(operationalState);
      const status: PaloAltoStatus = disabled || this.stateIsUnknown(operationalState)
        ? 'unknown'
        : this.vpnIsUp(operationalState) ? 'ok' : 'error';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, vpn.vsys, vpn.name),
        vpn.name, status, disabled ? 'IPsec tunnel is administratively disabled'
          : status === 'ok' ? '' : `IPsec tunnel is ${operationalState || 'unknown'}`);
    }
    for (const member of (data.ha?.members || []).filter(member => Boolean(member.serial))) {
      const stateUnknown = this.stateIsUnknown(member.state);
      const syncUnknown = this.stateIsUnknown(member.runningSync);
      const status: PaloAltoStatus = stateUnknown || syncUnknown ? 'unknown' : this.haMemberOk(member) ? 'ok' : 'error';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, member.serial),
        `${member.role} ${member.serial}`, status,
        status === 'ok' ? '' : `HA member state ${member.state || 'unknown'}, sync ${member.runningSync || 'unknown'}`);
    }
    for (const peer of data.routingPeers) {
      const id = ObjectHierarchyHelper.scopedItemId(
        this.hostcfgId, 'routingpeer', peer.vsys, `${peer.protocol}_${peer.virtualRouter}_${peer.name}`
      );
      const up = this.routingPeerIsUp(peer.protocol, peer.state);
      const unknown = this.stateIsUnknown(peer.state);
      this.addHealth(rows, configuration, id, `${peer.protocol.toUpperCase()} ${peer.name}`,
        unknown ? 'unknown' : up ? 'ok' : 'error',
        up ? '' : `${peer.protocol.toUpperCase()} peer is ${peer.state || 'unknown'}`);
    }
    for (const pool of data.natPools) {
      const status: PaloAltoStatus = pool.usedPercent === undefined
        ? 'unknown'
        : pool.usedPercent >= 95 ? 'error' : pool.usedPercent >= 80 ? 'warning' : 'ok';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'natpool', pool.vsys, pool.name),
        pool.name, status,
        status === 'ok' ? '' : pool.usedPercent === undefined
          ? 'NAT pool utilization is unknown'
          : `NAT pool utilization ${pool.usedPercent.toFixed(1)}%`);
    }
    for (const gateway of data.globalProtect) {
      const status: PaloAltoStatus = gateway.usedPercent === undefined
        ? 'unknown'
        : gateway.usedPercent >= 95 ? 'error' : gateway.usedPercent >= 80 ? 'warning' : 'ok';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'gpgateway', 'shared', gateway.gateway),
        gateway.gateway, status,
        status === 'ok' ? '' : gateway.usedPercent === undefined
          ? 'GlobalProtect utilization is unknown'
          : `GlobalProtect utilization ${gateway.usedPercent.toFixed(1)}%`);
    }
    for (const sensor of this.sensorObjects(data)) {
      const status: PaloAltoStatus = this.stateIsUnknown(sensor.status)
        ? 'unknown'
        : this.stateOk(sensor.status) ? 'ok' : 'error';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'sensor', sensor.name),
        sensor.name, status, status === 'ok' ? '' : `Hardware sensor is ${sensor.status || 'unknown'}`);
    }
    for (const dataplane of data.dataplanes) {
      const maximum = this.max([dataplane.cpuLoadPercent, dataplane.packetBufferPercent]);
      const status: PaloAltoStatus = maximum === undefined
        ? 'unknown'
        : maximum >= 95 ? 'error' : maximum >= 80 ? 'warning' : 'ok';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'dataplane', dataplane.name),
        dataplane.name, status,
        status === 'ok' ? '' : maximum === undefined
          ? 'Dataplane load is unknown'
          : `Dataplane utilization ${maximum.toFixed(1)}%`);
    }
    for (const license of data.licenses) {
      const days = this.daysUntil(license.expiresAt);
      const status: PaloAltoStatus = !this.stateOk(license.status) || (days !== undefined && days < 0)
        ? 'error'
        : days !== undefined && days <= 30 ? 'warning' : 'ok';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'license', license.name),
        license.name, status,
        status === 'ok' ? '' : days === undefined
          ? `License is ${license.status}`
          : `License expires in ${Math.ceil(days)} days`);
    }
    for (const certificate of data.certificates) {
      const days = this.daysUntil(certificate.expiresAt);
      const status: PaloAltoStatus = !this.stateOk(certificate.status) || (days !== undefined && days < 0)
        ? 'error'
        : days !== undefined && days <= 30 ? 'warning' : 'ok';
      this.addHealth(rows, configuration,
        ObjectHierarchyHelper.deviceChildItemId(this.hostcfgId, 'certificate', certificate.name),
        certificate.name, status,
        status === 'ok' ? '' : days === undefined
          ? `Certificate is ${certificate.status}`
          : `Certificate expires in ${Math.ceil(days)} days`);
    }
    // Policies carry no health: rule-hit-count reports usage only (unused rules are in Configuration).
    return { rows, configuration };
  }
}
