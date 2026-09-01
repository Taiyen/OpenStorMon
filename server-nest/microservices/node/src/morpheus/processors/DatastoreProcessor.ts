import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusDataStore } from '../Types';

export class DatastoreProcessor extends BaseProcessor {
  private getItemId(hId: string, ds: MorpheusDataStore): string {
    return `${hId}_datastore_${String(ds.id)}`;
  }

  generateArchitecture(data: {
    dataStores: MorpheusDataStore[];
    zoneIdToUuid: Map<number, string>;
    serverIdToHostItemId?: Map<number, string>;
    serverClusterMap?: Map<number, number>;
    clusterIdToUuid?: Map<number, string>;
  }): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const { dataStores, zoneIdToUuid, serverIdToHostItemId, serverClusterMap, clusterIdToUuid } = data;
    this.logger.debug(
      `DatastoreProcessor.generateArchitecture: ${dataStores.length} datastores`,
      1
    );
    const nodes: ReturnType<typeof ObjectHierarchyHelper.createNode>[] = [];

    for (const ds of dataStores) {
      const zoneId = ds.zone?.id;
      if (zoneId == null) {
        this.logger.debug(
          `DatastoreProcessor: skipping datastore ${ds.id} (${ds.name || '?'}) -- no zone.id`,
          0
        );
        continue;
      }
      const zoneUuid = zoneIdToUuid.get(zoneId);
      if (!zoneUuid) {
        this.logger.debug(
          `DatastoreProcessor: skipping datastore ${ds.id} -- zone ${zoneId} not in zoneIdToUuid map`,
          0
        );
        continue;
      }

      const cloudItemId = `${hId}_cloud_${zoneUuid}`;
      const storageFolder = `${cloudItemId}_storage`;
      const dsItemId = this.getItemId(hId, ds);
      const parents = [hId, cloudItemId, storageFolder];
      const clusterItemIdsAdded = new Set<string>();

      // Bind datastore to hosts that have it mounted (locations[]) and to their clusters.
      // Cluster linkage is needed so the legend's "Cluster" column resolves a parent for
      // graphs on cloud-level Storage Totals (MorpheusClustersStorageTotalsPage).
      if (ds.locations?.length) {
        for (const loc of ds.locations) {
          const refId = loc.refId ?? loc.id;
          const hostItemId = serverIdToHostItemId?.get(refId);
          if (hostItemId) {
            parents.push(hostItemId, `${hostItemId}_volumes`);
          }
          const clusterNumId = serverClusterMap?.get(refId);
          if (clusterNumId != null) {
            const clusterUuid = clusterIdToUuid?.get(clusterNumId);
            if (clusterUuid) {
              const clusterItemId = `${hId}_cluster_${clusterUuid}`;
              if (!clusterItemIdsAdded.has(clusterItemId)) {
                parents.push(clusterItemId);
                clusterItemIdsAdded.add(clusterItemId);
              }
            }
          }
        }
      }

      nodes.push(
        ObjectHierarchyHelper.createNode(
          dsItemId,
          ds.name || `Datastore ${String(ds.id)}`,
          'datastore',
          String(ds.id),
          parents
        )
      );
    }

    this.logger.debug(`DatastoreProcessor.generateArchitecture: generated ${nodes.length} nodes`, 1);
    return nodes;
  }

  generateConf(data: {
    dataStores: MorpheusDataStore[];
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const result: Record<string, Record<string, string>> = {};

    for (const ds of data.dataStores) {
      const itemId = this.getItemId(hId, ds);
      // Compute used = total - free so the Configuration table can show used capacity
      // even when only storageSize and freeSpace come from the API.
      const total = ds.storageSize ?? null;
      const free = ds.freeSpace ?? null;
      const used = total != null && free != null ? Math.max(0, total - free) : null;
      result[itemId] = {
        // Identity / type (type = human-readable name, type_code = libvirt/Morpheus code)
        name: ds.name || '',
        type: ds.datastoreType?.name || '',
        type_code: ds.datastoreType?.code || '',
        // State / flags
        status: ds.status || '',
        status_message: ds.statusMessage || '',
        online: ds.online != null ? String(ds.online) : '',
        active: ds.active != null ? String(ds.active) : '',
        allow_provision: ds.allowProvision != null ? String(ds.allowProvision) : '',
        allow_read: ds.allowRead != null ? String(ds.allowRead) : '',
        allow_write: ds.allowWrite != null ? String(ds.allowWrite) : '',
        visibility: ds.visibility || '',
        default_store: ds.defaultStore != null ? String(ds.defaultStore) : '',
        drs_enabled: ds.drsEnabled != null ? String(ds.drsEnabled) : '',
        // Capacity (raw bytes; ConfigurationTable formatters handle units)
        storage_size: total != null ? String(total) : '',
        free_space: free != null ? String(free) : '',
        used_space: used != null ? String(used) : '',
        // Identifiers
        external_id: ds.externalId || '',
        external_path: ds.externalPath || '',
        unique_id: ds.uniqueId || '',
        ref_type: ds.refType || '',
        ref_id: ds.refId != null ? String(ds.refId) : '',
        locations_count: String(ds.locations?.length ?? 0),
        // Hierarchy
        zone_name: ds.zone?.name || '',
      };
    }

    return result;
  }

  generatePerf(
    data: { dataStores: MorpheusDataStore[] },
    timestamp: number
  ): Record<string, Record<string, Record<number, Record<string, number | null>>>> {
    const hId = this.hostcfgId;
    const perfData: Record<string, Record<number, Record<string, number | null>>> = {};

    for (const ds of data.dataStores) {
      const itemId = this.getItemId(hId, ds);
      const total = ds.storageSize ?? null;
      const free = ds.freeSpace ?? null;
      // Derive used = total - free so graphs can display a conventional "Used" area;
      // Morpheus datastore API only exposes storageSize + freeSpace directly.
      const used = total != null && free != null ? Math.max(0, total - free) : null;
      // Used % is clamped to [0, 100]. Defensive against Morpheus API inconsistencies
      // (freeSpace briefly > storageSize during datastore reconfiguration) and total<=0.
      const usedPercent = total != null && total > 0 && used != null
        ? Math.max(0, Math.min(100, (used / total) * 100))
        : null;
      perfData[itemId] = {
        [timestamp]: {
          capacity_total: total,
          capacity_free: free,
          capacity_used: used,
          capacity_used_percent: usedPercent,
        },
      };
    }

    return { datastore: perfData };
  }

  generateHealthStatus(data: {
    dataStores: MorpheusDataStore[];
  }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    const statuses: { item_id: string; label: string; status: string; data: string }[] = [];

    for (const ds of data.dataStores) {
      const itemId = this.getItemId(hId, ds);
      const label = ds.name || `Datastore ${String(ds.id)}`;

      // Combine online + status + active into health
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let reason = '';

      if (ds.online === false) {
        status = 'error';
        reason = 'Datastore offline';
      } else if (ds.active === false) {
        status = 'warning';
        reason = 'Datastore inactive';
      } else if (ds.status) {
        status = StatusMapper.mapEntityStatus(ds.status);
        if (status === 'ok') {
          reason = '';
        } else {
          reason = `Status: ${ds.status}`;
        }
      } else if (ds.online === true) {
        status = 'ok';
        reason = '';
      }

      statuses.push({
        item_id: itemId,
        label,
        status,
        data: reason,
      });
    }

    return statuses;
  }
}
