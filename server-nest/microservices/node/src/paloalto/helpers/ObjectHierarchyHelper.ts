import type { Architecture } from "@dto/architecture.dto";

export class ObjectHierarchyHelper {
  static sanitize(value: string): string {
    return String(value || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  static deviceItemId(hostcfgId: string): string {
    return `${hostcfgId}_device`;
  }

  static vsysItemId(hostcfgId: string, vsys: string): string {
    return `${hostcfgId}_vsys_${this.sanitize(vsys)}`;
  }

  static interfaceItemId(hostcfgId: string, vsys: string, name: string, kind: string): string {
    const prefix = kind === "aggregate" ? "portchannel" : kind === "vlan" ? "vlan" : kind === "tunnel" ? "tunnelintf" : "physical";
    return `${hostcfgId}_${prefix}_${this.sanitize(vsys)}_${this.sanitize(name)}`;
  }

  static haMemberItemId(hostcfgId: string, serial: string): string {
    return `${hostcfgId}_hamember_${this.sanitize(serial)}`;
  }

  static vpnTunnelItemId(hostcfgId: string, vsys: string, name: string): string {
    return `${hostcfgId}_vpntunnel_${this.sanitize(vsys)}_${this.sanitize(name)}`;
  }

  static zoneItemId(hostcfgId: string, vsys: string, name: string): string {
    return `${hostcfgId}_zone_${this.sanitize(vsys)}_${this.sanitize(name)}`;
  }

  static virtualRouterItemId(hostcfgId: string, vsys: string, name: string): string {
    return `${hostcfgId}_virtualrouter_${this.sanitize(vsys)}_${this.sanitize(name)}`;
  }

  static vpnPeerItemId(hostcfgId: string, vsys: string, tunnelName: string, peer: string): string {
    return `${hostcfgId}_vpnpeer_${this.sanitize(vsys)}_${this.sanitize(tunnelName)}_${this.sanitize(peer)}`;
  }

  static scopedItemId(hostcfgId: string, subsystem: string, scope: string, name: string): string {
    return `${hostcfgId}_${this.sanitize(subsystem)}_${this.sanitize(scope)}_${this.sanitize(name)}`;
  }

  static deviceChildItemId(hostcfgId: string, subsystem: string, name: string): string {
    return `${hostcfgId}_${this.sanitize(subsystem)}_${this.sanitize(name)}`;
  }

  static deviceNode(hostcfgId: string, label: string, serial: string): Architecture {
    return {
      item_id: this.deviceItemId(hostcfgId),
      label,
      hw_type: "paloalto",
      subsystem: "device",
      object_id: serial || this.deviceItemId(hostcfgId),
      parents: [],
      hostcfg_id: hostcfgId,
    } as Architecture;
  }
}
