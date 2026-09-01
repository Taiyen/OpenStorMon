import type { ArchItemInterface } from '@dto/architecture.dto';
import type { ServiceLogger } from '../../ts-modules/ServiceLogger';

/**
 * ObjectItem hierarchy helpers for FortiGate. Centralizes item_id formatting
 * and the `parents` ancestor chain rule (root first, immediate parent last).
 *
 * Item id format: `${hostcfgId}_${subsystem}_${naturalKey}` where
 * `naturalKey` is sanitized to `[a-zA-Z0-9_-]`.
 */

export interface ArchitectureNode {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  object_id: string;
  parents: string[];
  hostcfg_id?: string;
  interfaces?: ArchItemInterface[];
}

const HW_TYPE = 'fortigate';

// FortiSwitches are surfaced by the same microservice but live under their
// own hw_type so the menu pipeline can treat each switch as a top-level
// device. ManagedSwitch processors pass this constant to createNode().
export const HW_TYPE_SWITCH = 'fortiswitch';

export class ObjectHierarchyHelper {
  private static logger: ServiceLogger | undefined;

  static setLogger(logger: ServiceLogger): void {
    this.logger = logger;
  }

  /**
   * Sanitize a free-form natural key into the alphanumeric/underscore/hyphen
   * range used by item_id.
   */
  static sanitizeKey(value: string | number | null | undefined, fallback = 'unknown'): string {
    const raw = String(value ?? '').trim();
    if (!raw) return fallback;
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_');
    return cleaned || fallback;
  }

  /** Build a `subsystem` natural-key segment from arbitrary string inputs. */
  static composeKey(...segments: Array<string | number | null | undefined>): string {
    return segments
      .filter(s => s !== null && s !== undefined && String(s).length > 0)
      .map(s => this.sanitizeKey(String(s)))
      .join('_');
  }

  static deviceItemId(hostcfgId: string): string {
    return `${hostcfgId}_device`;
  }

  static vdomItemId(hostcfgId: string, vdomName: string): string {
    return `${hostcfgId}_vdom_${this.sanitizeKey(vdomName, 'root')}`;
  }

  static interfaceItemId(hostcfgId: string, vdom: string | undefined, name: string): string {
    return `${hostcfgId}_interface_${this.composeKey(vdom || 'root', name)}`;
  }

  static vlanInterfaceItemId(hostcfgId: string, vdom: string | undefined, name: string): string {
    return `${hostcfgId}_vlan_${this.composeKey(vdom || 'root', name)}`;
  }

  static portChannelItemId(hostcfgId: string, vdom: string | undefined, name: string): string {
    return `${hostcfgId}_portchannel_${this.composeKey(vdom || 'root', name)}`;
  }

  static tunnelInterfaceItemId(hostcfgId: string, vdom: string | undefined, name: string): string {
    return `${hostcfgId}_tunnelintf_${this.composeKey(vdom || 'root', name)}`;
  }

  static vpnTunnelItemId(
    hostcfgId: string,
    vdom: string | undefined,
    name: string,
    p2serial?: number | string,
  ): string {
    return `${hostcfgId}_vpntunnel_${this.composeKey(vdom || 'root', name, p2serial)}`;
  }

  static sslVpnSessionItemId(
    hostcfgId: string,
    vdom: string | undefined,
    user: string,
    index?: number,
  ): string {
    return `${hostcfgId}_vpntunnel_ssl_${this.composeKey(vdom || 'root', user, index)}`;
  }

  static sdwanMemberItemId(
    hostcfgId: string,
    vdom: string | undefined,
    sla: string,
    iface: string,
  ): string {
    return `${hostcfgId}_sdwanmember_${this.composeKey(vdom || 'root', sla, iface)}`;
  }

  static linkMonitorItemId(
    hostcfgId: string,
    vdom: string | undefined,
    monitor: string,
    link: string,
  ): string {
    return `${hostcfgId}_linkmonitor_${this.composeKey(vdom || 'root', monitor, link)}`;
  }

  static bgpNeighborItemId(hostcfgId: string, vdom: string | undefined, neighborIp: string): string {
    return `${hostcfgId}_bgpneighbor_${this.composeKey(vdom || 'root', neighborIp)}`;
  }

  static ospfNeighborItemId(
    hostcfgId: string,
    vdom: string | undefined,
    neighborIp: string,
    routerId?: string,
  ): string {
    return `${hostcfgId}_ospfneighbor_${this.composeKey(vdom || 'root', neighborIp, routerId)}`;
  }

  static haMemberItemId(hostcfgId: string, serial: string): string {
    return `${hostcfgId}_hamember_${this.sanitizeKey(serial)}`;
  }

  static managedSwitchItemId(hostcfgId: string, serial: string): string {
    return `${hostcfgId}_managedswitch_${this.sanitizeKey(serial)}`;
  }

  static managedSwitchPortItemId(
    hostcfgId: string,
    switchSerial: string,
    portName: string,
  ): string {
    return `${hostcfgId}_managedswitchport_${this.composeKey(switchSerial, portName)}`;
  }

  static managedApItemId(hostcfgId: string, wtpId: string): string {
    return `${hostcfgId}_managedap_${this.sanitizeKey(wtpId)}`;
  }

  static sensorItemId(hostcfgId: string, sensorType: string, sensorName: string): string {
    return `${hostcfgId}_sensor_${this.composeKey(sensorType, sensorName)}`;
  }

  static cpuCoreItemId(hostcfgId: string, coreIndex: number): string {
    return `${hostcfgId}_cpucore_${this.sanitizeKey(coreIndex)}`;
  }

  /**
   * Standard ArchitectureNode factory; ensures all required fields are present.
   * Pass `hwType` to override the default 'fortigate' — managed-switch
   * processors emit nodes under hw_type 'fortiswitch'.
   */
  static createNode(
    itemId: string,
    label: string,
    subsystem: string,
    objectId: string,
    parents: string[],
    hwType: string = HW_TYPE,
    interfaces?: ArchItemInterface[],
  ): ArchitectureNode {
    const node: ArchitectureNode = {
      item_id: itemId,
      label,
      hw_type: hwType,
      subsystem,
      object_id: objectId,
      parents,
    };
    if (interfaces?.length) {
      node.interfaces = interfaces;
    }
    return node;
  }

  static logDebug(msg: string, level = 1): void {
    if (this.logger) {
      this.logger.debug(msg, level);
    }
  }
}
