import type { Architecture } from '@dto/architecture.dto';
import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import type { PanOsFetchedData } from '../Types';
import { BaseProcessor } from './BaseProcessor';

export class ArchitectureProcessor extends BaseProcessor {
  process(data: PanOsFetchedData): Architecture[] {
    const nodes: Architecture[] = [
      ObjectHierarchyHelper.deviceNode(this.hostcfgId, this.hostalias || data.systemInfo.hostname, data.systemInfo.serial),
    ];
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    const interfaces = this.effectiveInterfaces(data);
    for (const vsys of this.vsysNames(data, interfaces)) {
      nodes.push({
        item_id: ObjectHierarchyHelper.vsysItemId(this.hostcfgId, vsys), label: vsys,
        hw_type: 'paloalto', subsystem: 'vsys', object_id: vsys,
        parents: [deviceId], hostcfg_id: this.hostcfgId,
      } as Architecture);
    }

    const interfaceByName = new Map(interfaces.map(item => [`${item.vsys}:${item.name}`, item]));
    for (const item of [...interfaces].sort((a, b) => a.name.localeCompare(b.name))) {
      const vsysId = ObjectHierarchyHelper.vsysItemId(this.hostcfgId, item.vsys);
      const parents = [deviceId, vsysId];
      if (item.kind === 'vlan') {
        const configuredParent = data.inventory?.interfaces.find(config => config.vsys === item.vsys && config.name === item.name)?.parentInterface;
        const parentName = configuredParent || (item.name.includes('.') ? item.name.split('.')[0] : '');
        const parent = interfaceByName.get(`${item.vsys}:${parentName}`);
        if (parent) parents.push(ObjectHierarchyHelper.interfaceItemId(this.hostcfgId, parent.vsys, parent.name, parent.kind));
      }
      nodes.push({
        item_id: this.interfaceId(item), label: item.name, hw_type: 'paloalto',
        subsystem: this.interfaceSubsystem(item.kind), object_id: `${item.vsys}:${item.name}`,
        parents, hostcfg_id: this.hostcfgId,
        interfaces: item.mac || item.ip ? [{
          item_id: this.interfaceId(item), interface_name: item.name,
          mac: item.mac, ips: item.ip ? [item.ip] : [],
        }] : undefined,
      } as Architecture);
    }

    for (const vpn of data.vpnTunnels) {
      const vsysId = ObjectHierarchyHelper.vsysItemId(this.hostcfgId, vpn.vsys);
      const parents = [deviceId, vsysId];
      const tunnelInterface = interfaceByName.get(`${vpn.vsys}:${vpn.tunnelInterface}`);
      if (tunnelInterface) parents.push(this.interfaceId(tunnelInterface));
      const vpnId = ObjectHierarchyHelper.vpnTunnelItemId(this.hostcfgId, vpn.vsys, vpn.name);
      nodes.push({
        item_id: vpnId, label: vpn.name, hw_type: 'paloalto', subsystem: 'vpntunnel',
        object_id: `${vpn.vsys}:${vpn.name}`, parents, hostcfg_id: this.hostcfgId,
      } as Architecture);
      if (vpn.peer) nodes.push({
        item_id: ObjectHierarchyHelper.vpnPeerItemId(this.hostcfgId, vpn.vsys, vpn.name, vpn.peer),
        label: vpn.peer, hw_type: 'paloalto', subsystem: 'vpnpeer',
        object_id: `${vpn.vsys}:${vpn.name}:${vpn.peer}`,
        parents: [deviceId, vsysId, vpnId], hostcfg_id: this.hostcfgId,
      } as Architecture);
    }

    for (const zone of data.inventory?.zones || []) nodes.push({
      item_id: ObjectHierarchyHelper.zoneItemId(this.hostcfgId, zone.vsys, zone.name),
      label: zone.name, hw_type: 'paloalto', subsystem: 'zone',
      object_id: `${zone.vsys}:${zone.name}`,
      parents: [deviceId, ObjectHierarchyHelper.vsysItemId(this.hostcfgId, zone.vsys)], hostcfg_id: this.hostcfgId,
    } as Architecture);
    for (const router of data.inventory?.virtualRouters || []) nodes.push({
      item_id: ObjectHierarchyHelper.virtualRouterItemId(this.hostcfgId, router.vsys, router.name),
      label: router.name, hw_type: 'paloalto', subsystem: 'virtualrouter',
      object_id: `${router.vsys}:${router.name}`,
      parents: [deviceId, ObjectHierarchyHelper.vsysItemId(this.hostcfgId, router.vsys)], hostcfg_id: this.hostcfgId,
    } as Architecture);
    for (const member of (data.ha?.members || []).filter(member => Boolean(member.serial))) nodes.push({
      item_id: ObjectHierarchyHelper.haMemberItemId(this.hostcfgId, member.serial),
      label: `${member.role === 'local' ? 'Local' : 'Peer'} ${member.serial}`,
      hw_type: 'paloalto', subsystem: 'hamember', object_id: member.serial,
      parents: [deviceId], hostcfg_id: this.hostcfgId,
    } as Architecture);
    for (const peer of data.routingPeers) {
      const vsysId = ObjectHierarchyHelper.vsysItemId(this.hostcfgId, peer.vsys);
      const routerId = ObjectHierarchyHelper.virtualRouterItemId(this.hostcfgId, peer.vsys, peer.virtualRouter);
      const routerExists = (data.inventory?.virtualRouters || []).some(router => router.vsys === peer.vsys && router.name === peer.virtualRouter);
      nodes.push({
        item_id: ObjectHierarchyHelper.scopedItemId(this.hostcfgId, 'routingpeer', peer.vsys, `${peer.protocol}_${peer.virtualRouter}_${peer.name}`),
        label: `${peer.protocol.toUpperCase()} ${peer.name}`, hw_type: 'paloalto', subsystem: 'routingpeer',
        object_id: `${peer.protocol}:${peer.vsys}:${peer.virtualRouter}:${peer.name}`,
        parents: routerExists ? [deviceId, vsysId, routerId] : [deviceId, vsysId], hostcfg_id: this.hostcfgId,
      } as Architecture);
    }
    for (const pool of data.natPools) nodes.push(this.scopedNode('natpool', pool.vsys, pool.name, deviceId));
    for (const gateway of data.globalProtect) nodes.push(this.scopedNode('gpgateway', 'shared', gateway.gateway, deviceId));
    for (const sensor of this.sensorObjects(data)) nodes.push(this.deviceChildNode('sensor', sensor.name, deviceId));
    for (const dataplane of data.dataplanes) nodes.push(this.deviceChildNode('dataplane', dataplane.name, deviceId));
    for (const license of data.licenses) nodes.push(this.deviceChildNode('license', license.name, deviceId));
    for (const certificate of data.certificates) nodes.push(this.deviceChildNode('certificate', certificate.name, deviceId));
    for (const policy of data.policyStatistics) nodes.push(this.scopedNode('policy', policy.vsys, `${policy.rulebase}_${policy.name}`, deviceId, policy.name));
    return nodes;
  }
}
