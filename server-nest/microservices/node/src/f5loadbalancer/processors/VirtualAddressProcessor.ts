import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import {
  BaseProcessor,
  type ArchitectureNode,
  type ConfigurationLayer,
  type ProcessorHealthOutput,
} from './BaseProcessor';
import type { F5FetchedData } from '../Types';

/**
 * LTM virtual address (shared VIP IP, port-less) processor, fed by
 * `GET /mgmt/tm/ltm/virtual-address` via F5Collector. Config-only subsystem -
 * no stats endpoint exists for this object, so `generatePerformance` is left
 * at the BaseProcessor default (no metrics).
 */
export class VirtualAddressProcessor extends BaseProcessor {
  static readonly SUBSYSTEM = 'virtualaddress';

  override generateArchitecture(data: F5FetchedData): ArchitectureNode[] {
    const deviceId = ObjectHierarchyHelper.deviceItemId(this.hostcfgId);
    return data.virtualAddresses.map(va =>
      ObjectHierarchyHelper.createNode(
        ObjectHierarchyHelper.virtualAddressItemId(this.hostcfgId, va.fullPath),
        ObjectHierarchyHelper.displayName(va.fullPath),
        VirtualAddressProcessor.SUBSYSTEM,
        va.fullPath,
        [deviceId],
      ),
    );
  }

  override generateConfiguration(data: F5FetchedData): ConfigurationLayer {
    const out: ConfigurationLayer = {};
    for (const va of data.virtualAddresses) {
      const id = ObjectHierarchyHelper.virtualAddressItemId(this.hostcfgId, va.fullPath);
      out[id] = {
        full_path: va.fullPath,
        address: this.str(va.address),
        mask: this.str(va.mask),
        arp: this.str(va.arp),
        icmp_echo: this.str(va.icmpEcho),
        route_advertisement: this.str(va.routeAdvertisement),
        floating: this.str(va.floating),
        connection_limit: this.str(va.connectionLimit),
        traffic_group: this.str(va.trafficGroup),
        enabled: this.boolStr(va.enabled),
        auto_delete: this.boolStr(va.autoDelete),
      };
    }
    return out;
  }

  override generateHealthStatus(data: F5FetchedData): ProcessorHealthOutput {
    const out: ProcessorHealthOutput = { statuses: [], data: {} };
    for (const va of data.virtualAddresses) {
      const id = ObjectHierarchyHelper.virtualAddressItemId(this.hostcfgId, va.fullPath);
      // Disabled = intentionally taken out of service: ok, like nodes / pools / virtual servers.
      const status = 'ok';
      const reason = va.enabled === false ? 'Disabled' : '';
      out.statuses.push({ item_id: id, label: ObjectHierarchyHelper.displayName(va.fullPath), status, data: reason });
      // Category = device Health Status page tab (F5loadbalancerHealthstatusPage).
      out.data[id] = this.hsEntryWithItems(ObjectHierarchyHelper.displayName(va.fullPath), [
        { category: 'virtualaddress', key: 'state', label: 'State', status, reason },
      ], reason);
    }
    return out;
  }
}
