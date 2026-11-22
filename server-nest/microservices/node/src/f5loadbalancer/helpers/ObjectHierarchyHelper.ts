
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';

/**
 * ObjectItem hierarchy helpers for F5. Centralizes item_id formatting.
 *
 * Item id: `${hostcfgId}_device` for the device, otherwise the full MD5 of
 * `${hostcfgId}|${subsystem}|${key}` (Perl create_hash_key_long style). `key` is
 * the object's partition path (fullPath, e.g. "/Tenant1/App1/pool_web") for LTM
 * objects and VLANs - names repeat across partitions - or the interface / trunk
 * name / CPU index. Hashing the raw key avoids sanitizing collisions
 * ("web.app" vs "web_app") and keeps long AS3 paths short.
 */

export interface ArchitectureNode {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  object_id: string;
  parents: string[];
  hostcfg_id?: string;
}

const HW_TYPE = 'f5loadbalancer';

export class ObjectHierarchyHelper {
  private static hashId(hostcfgId: string, subsystem: string, key: string | number): string {
    return UtilityFunctions.createHashKeyLong(`${hostcfgId}|${subsystem}|${key}`);
  }

  /** Display label of a partition path: bare name in /Common, the full path elsewhere. */
  static displayName(fullPath: string): string {
    const match = fullPath.match(/^\/Common\/([^/]+)$/);
    return match ? match[1] : fullPath;
  }

  /** Cross-reference value (pool, node, destination) as a partition path - bare names are in /Common. */
  static toFullPath(value: string): string {
    return value.startsWith('/') ? value : `/Common/${value}`;
  }

  /**
   * Virtual server destination without the port: "/Common/10.1.1.1:80" -> "/Common/10.1.1.1",
   * IPv6 uses "." before the port ("/Common/2001:db8::1.80" -> "/Common/2001:db8::1").
   */
  static destinationWithoutPort(destination: string): string {
    const slash = destination.lastIndexOf('/');
    const last = destination.slice(slash + 1);
    const separator = (last.match(/:/g) || []).length > 1 ? '.' : ':';
    const cut = last.lastIndexOf(separator);
    return cut > 0 ? destination.slice(0, slash + 1 + cut) : destination;
  }

  static deviceItemId(hostcfgId: string): string {
    return `${hostcfgId}_device`;
  }

  static nodeItemId(hostcfgId: string, fullPath: string): string {
    return this.hashId(hostcfgId, 'node', fullPath);
  }

  static poolItemId(hostcfgId: string, fullPath: string): string {
    return this.hashId(hostcfgId, 'pool', fullPath);
  }

  /** A member's address:port repeats across pools, so the pool path is part of the key. */
  static poolMemberItemId(hostcfgId: string, poolFullPath: string, memberFullPath: string): string {
    return this.hashId(hostcfgId, 'poolmember', `${poolFullPath}|${memberFullPath}`);
  }

  static virtualServerItemId(hostcfgId: string, fullPath: string): string {
    return this.hashId(hostcfgId, 'virtualserver', fullPath);
  }

  static virtualAddressItemId(hostcfgId: string, fullPath: string): string {
    return this.hashId(hostcfgId, 'virtualaddress', fullPath);
  }

  static vlanItemId(hostcfgId: string, fullPath: string): string {
    return this.hashId(hostcfgId, 'vlan', fullPath);
  }

  static physicalItemId(hostcfgId: string, name: string): string {
    return this.hashId(hostcfgId, 'physical', name);
  }

  static portchannelItemId(hostcfgId: string, name: string): string {
    return this.hashId(hostcfgId, 'portchannel', name);
  }

  static cpuCoreItemId(hostcfgId: string, index: number): string {
    return this.hashId(hostcfgId, 'cpucore', index);
  }

  /** Standard ArchitectureNode factory; ensures all required fields are present. */
  static createNode(
    itemId: string,
    label: string,
    subsystem: string,
    objectId: string,
    parents: string[],
  ): ArchitectureNode {
    return {
      item_id: itemId,
      label,
      hw_type: HW_TYPE,
      subsystem,
      object_id: objectId,
      parents,
    };
  }
}
