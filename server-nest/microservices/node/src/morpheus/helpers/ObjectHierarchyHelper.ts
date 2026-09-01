import type { ServiceLogger } from '../../ts-modules/ServiceLogger';
import type { ArchItemInterface } from '@dto/architecture.dto';
import type { MorpheusCluster, MorpheusInstance, MorpheusServer } from '../Types';

export interface MorpheusArchNode {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  object_id: string;
  parents: string[];
  hostcfg_id?: string;
  interfaces?: ArchItemInterface[];
}

export class ObjectHierarchyHelper {
  private static logger: ServiceLogger;

  static setLogger(logger: ServiceLogger): void {
    this.logger = logger;
  }

  /** Stable id segment for URLs / item_id (prefer API uuid). */
  static entityId(obj: { uuid?: string; id?: number | string }, fallback = ''): string {
    if (obj?.uuid) {
      return String(obj.uuid);
    }
    if (obj?.id !== undefined && obj?.id !== null) {
      return String(obj.id);
    }
    return fallback;
  }

  static buildClusterIdToUuidMap(clusters: MorpheusCluster[]): Map<number, string> {
    const map = new Map<number, string>();
    for (const c of clusters) {
      map.set(c.id, this.entityId(c, String(c.id)));
    }
    return map;
  }

  static buildZoneIdToUuidMap(zones: Array<{ id: number; uuid?: string }>): Map<number, string> {
    const map = new Map<number, string>();
    for (const zone of zones) {
      map.set(zone.id, this.entityId(zone, String(zone.id)));
    }
    return map;
  }

  static buildClusterIdToZoneUuidMap(
    clusters: MorpheusCluster[],
    zoneIdToUuid: Map<number, string>
  ): Map<number, string> {
    const map = new Map<number, string>();
    for (const cluster of clusters) {
      const zoneId = cluster.zone?.id;
      if (zoneId == null) {
        continue;
      }
      const zoneUuid = zoneIdToUuid.get(zoneId);
      if (zoneUuid) {
        map.set(cluster.id, zoneUuid);
      }
    }
    return map;
  }

  /** server.id -> cluster numeric id (from cluster.servers[]). */
  static buildServerClusterMap(clusters: MorpheusCluster[]): Map<number, number> {
    const map = new Map<number, number>();
    for (const cluster of clusters) {
      if (cluster.servers) {
        for (const srv of cluster.servers) {
          map.set(srv.id, cluster.id);
        }
      }
    }
    return map;
  }

  static buildInstanceHostMap(
    instances: MorpheusInstance[],
    servers: MorpheusServer[]
  ): Map<number, number> {
    const map = new Map<number, number>();
    for (const inst of instances) {
      let hostId: number | undefined;
      if (inst.config?.kvmHostId) {
        hostId = inst.config.kvmHostId;
      } else if (inst.servers?.length) {
        const firstServer = inst.servers[0];
        const vmServerId = typeof firstServer === 'number' ? firstServer : firstServer.id;
        const vmServer = servers.find(s => s.id === vmServerId);
        if (vmServer?.parentServer?.id) {
          hostId = vmServer.parentServer.id;
        }
      }
      if (hostId !== undefined) {
        map.set(inst.id, hostId);
      }
    }
    return map;
  }

  static isHost(server: MorpheusServer, serverClusterMap: Map<number, number>): boolean {
    return serverClusterMap.has(server.id);
  }

  static createNode(
    itemId: string,
    label: string,
    subsystem: string,
    objectId: string,
    parents: string[],
    interfaces?: ArchItemInterface[]
  ): MorpheusArchNode {
    const node: MorpheusArchNode = {
      item_id: itemId,
      label,
      hw_type: 'morpheus',
      subsystem,
      object_id: objectId,
      parents,
    };
    if (interfaces && interfaces.length > 0) {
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
