import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusVolume } from '../Types';

export class VolumeProcessor extends BaseProcessor {
  private getVolumeKey(vol: MorpheusVolume, clusterId: number): string {
    if (vol.uuid) {
      return `uuid_${String(vol.uuid)}`;
    }
    return `cluster_${clusterId}_id_${String(vol.id)}`;
  }

  private getVolumeItemId(hId: string, vol: MorpheusVolume, clusterId: number): string {
    return `${hId}_volume_${this.getVolumeKey(vol, clusterId)}`;
  }

  private getVolumeObjectId(vol: MorpheusVolume, clusterId: number): string {
    if (vol.uuid) {
      return String(vol.uuid);
    }
    return `${clusterId}_${String(vol.id)}`;
  }

  private getVolumeLookupKeys(vol: MorpheusVolume, clusterId: number): string[] {
    const keys = new Set<string>([this.getVolumeKey(vol, clusterId)]);
    if (vol.uuid) {
      keys.add(`uuid_${String(vol.uuid)}`);
    } else {
      keys.add(`cluster_${clusterId}_id_${String(vol.id)}`);
    }
    return [...keys];
  }

  generateArchitecture(data: {
    clusterVolumes: Map<number, MorpheusVolume[]>;
    clusterIdToUuid: Map<number, string>;
    clusterIdToZoneUuid: Map<number, string>;
    volumeHostItemMap?: Map<string, string[]>;
  }): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const { clusterVolumes, clusterIdToUuid, clusterIdToZoneUuid, volumeHostItemMap } = data;
    const totalVolumes = [...clusterVolumes.values()].reduce((acc, v) => acc + v.length, 0);
    this.logger.debug(
      `VolumeProcessor.generateArchitecture: ${clusterVolumes.size} clusters, ${totalVolumes} volumes`,
      1
    );
    const nodes: ReturnType<typeof ObjectHierarchyHelper.createNode>[] = [];
    for (const [clusterId, volumes] of clusterVolumes.entries()) {
      const zoneUuid = clusterIdToZoneUuid.get(clusterId);
      if (!zoneUuid) {
        this.logger.debug(
          `VolumeProcessor: skipping cluster ${clusterId} -- no zone UUID mapping (${volumes.length} volumes lost)`,
          0
        );
        continue;
      }
      const cloudItemId = `${hId}_cloud_${zoneUuid}`;
      // Cluster parent gives the Configuration page (and any other consumer) the cluster
      // column for volume rows. Fall back to the numeric id if the UUID map is missing.
      const clusterUuid = clusterIdToUuid.get(clusterId) ?? String(clusterId);
      const clusterItemId = `${hId}_cluster_${clusterUuid}`;
      for (const vol of volumes) {
        const volItemId = this.getVolumeItemId(hId, vol, clusterId);
        // Volumes are only under host _volumes folders (shown in Configuration tabs)
        const parents = [hId, cloudItemId, clusterItemId];
        const hostItemIds = new Set<string>();
        for (const key of this.getVolumeLookupKeys(vol, clusterId)) {
          for (const hostItemId of volumeHostItemMap?.get(key) ?? []) {
            hostItemIds.add(hostItemId);
          }
        }
        for (const hostItemId of hostItemIds) {
          parents.push(hostItemId, `${hostItemId}_volumes`);
        }
        nodes.push(
          ObjectHierarchyHelper.createNode(
            volItemId,
            vol.name || this.getVolumeObjectId(vol, clusterId),
            'volume',
            this.getVolumeObjectId(vol, clusterId),
            parents
          )
        );
      }
    }
    this.logger.debug(`VolumeProcessor.generateArchitecture: generated ${nodes.length} nodes`, 1);
    return nodes;
  }

  generateConf(data: {
    clusterVolumes: Map<number, MorpheusVolume[]>;
    clusterIdToUuid: Map<number, string>;
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { clusterVolumes } = data;
    const result: Record<string, Record<string, string>> = {};
    for (const [clusterId, volumes] of clusterVolumes.entries()) {
      for (const vol of volumes) {
        const itemId = this.getVolumeItemId(hId, vol, clusterId);
        result[itemId] = {
          // Identity
          name: vol.name || '',
          display_name: vol.displayName || '',
          volume_name: vol.volumeName || '',
          volume_type: this.extractString(vol.volumeType),
          type: this.extractString(vol.type),
          category: vol.category || '',
          uuid: vol.uuid || '',
          external_id: vol.externalId || '',
          unit_number: vol.unitNumber != null ? String(vol.unitNumber) : '',
          wwn: vol.wwn || '',
          fiber_wwn: vol.fiberWwn || '',
          // State
          status: vol.status || '',
          status_message: vol.statusMessage || '',
          active: vol.active != null ? String(vol.active) : '',
          online: vol.online != null ? String(vol.online) : '',
          read_only: vol.readOnly != null ? String(vol.readOnly) : '',
          removable: vol.removable != null ? String(vol.removable) : '',
          is_multi_attach: vol.isMultiAttach != null ? String(vol.isMultiAttach) : '',
          root_volume: vol.rootVolume != null ? String(vol.rootVolume) : '',
          resizeable: vol.resizeable != null ? String(vol.resizeable) : '',
          // Sizing / IO
          max_storage: vol.maxStorage != null ? String(vol.maxStorage) : '',
          used_storage: vol.usedStorage != null ? String(vol.usedStorage) : '',
          configurable_iops: vol.configurableIOPS != null ? String(vol.configurableIOPS) : '',
          max_iops: vol.maxIOPS != null ? String(vol.maxIOPS) : '',
          // Source / profile
          source: vol.source || '',
          source_id: vol.sourceId != null ? String(vol.sourceId) : '',
          storage_profile: vol.storageProfile?.name || '',
          storage_server: vol.storageServer?.name || '',
          disk_type: vol.diskType || '',
          disk_mode: vol.diskMode || '',
          device_name: vol.deviceName || '',
          mount_path: vol.volumePath || vol.mountPath || vol.mountPoint || '',
          // Kubernetes
          namespace: vol.namespace || '',
          claim_name: vol.claimName || '',
          // Hierarchy / tenancy
          ref_type: vol.refType || '',
          ref_id: vol.refId != null ? String(vol.refId) : '',
          zone_name: vol.zone?.name || '',
          pool_name: vol.poolName || (vol.poolId != null ? String(vol.poolId) : ''),
          datastore_name: vol.datastore?.name || '',
          tenant_name: vol.account?.name || '',
          owner_name: vol.owner?.username || vol.owner?.name || '',
        };
      }
    }
    return result;
  }

  generatePerf(
    data: { clusterVolumes: Map<number, MorpheusVolume[]> },
    timestamp: number
  ): Record<string, Record<string, Record<number, Record<string, number | null>>>> {
    const hId = this.hostcfgId;
    const { clusterVolumes } = data;
    const perfData: Record<string, Record<number, Record<string, number | null>>> = {};
    for (const [clusterId, volumes] of clusterVolumes.entries()) {
      for (const vol of volumes) {
        const itemId = this.getVolumeItemId(hId, vol, clusterId);
        perfData[itemId] = {
          [timestamp]: {
            capacity_used: vol.usedStorage ?? null,
            capacity_total: vol.maxStorage ?? null,
          },
        };
      }
    }
    return { volume: perfData };
  }

  generateHealthStatus(data: {
    clusterVolumes: Map<number, MorpheusVolume[]>;
  }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    const statuses: { item_id: string; label: string; status: string; data: string }[] = [];
    for (const [clusterId, volumes] of data.clusterVolumes.entries()) {
      for (const vol of volumes) {
        const itemId = this.getVolumeItemId(hId, vol, clusterId);
        const objectId = this.getVolumeObjectId(vol, clusterId);
        const mapped = StatusMapper.mapEntityStatus(vol.status);
        statuses.push({
          item_id: itemId,
          label: vol.name || objectId,
          status: mapped,
          data: mapped === 'ok' ? '' : (vol.status ? `Volume: ${vol.status}` : 'Unknown'),
        });
      }
    }
    return statuses;
  }
}
