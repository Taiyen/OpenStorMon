import { ObjectHierarchyHelper } from '../helpers/ObjectHierarchyHelper';
import { StatusMapper } from '../helpers/StatusMapper';
import { BaseProcessor } from './BaseProcessor';
import type { MorpheusResourcePool, MorpheusZone } from '../Types';

export class CloudProcessor extends BaseProcessor {
  generateArchitecture(data: { zones: MorpheusZone[] }): ReturnType<typeof ObjectHierarchyHelper.createNode>[] {
    const hId = this.hostcfgId;
    const { zones } = data;
    const nodes: ReturnType<typeof ObjectHierarchyHelper.createNode>[] = [];
    for (const zone of zones) {
      const zUuid = ObjectHierarchyHelper.entityId(zone, String(zone.id));
      const cloudId = `${hId}_cloud_${zUuid}`;
      nodes.push(ObjectHierarchyHelper.createNode(cloudId, zone.name || zUuid, 'cloud', zUuid, [hId]));
      nodes.push(
        ObjectHierarchyHelper.createNode(`${cloudId}_instances`, 'Instances', 'instances', `${cloudId}_instances`, [
          hId,
          cloudId,
        ])
      );
      nodes.push(
        ObjectHierarchyHelper.createNode(`${cloudId}_clusters`, 'Clusters', 'clusters', `${cloudId}_clusters`, [
          hId,
          cloudId,
        ])
      );
      nodes.push(
        ObjectHierarchyHelper.createNode(`${cloudId}_storage`, 'Storage', 'storage', `${cloudId}_storage`, [
          hId,
          cloudId,
        ])
      );
    }
    return nodes;
  }

  generateConf(data: {
    zones: MorpheusZone[];
    zoneResourcePools: Map<number, MorpheusResourcePool[]>;
  }): Record<string, Record<string, string>> {
    const hId = this.hostcfgId;
    const { zones, zoneResourcePools } = data;
    const result: Record<string, Record<string, string>> = {};
    for (const zone of zones) {
      const zUuid = ObjectHierarchyHelper.entityId(zone, String(zone.id));
      const itemId = `${hId}_cloud_${zUuid}`;
      result[itemId] = {
        // Identity
        name: zone.name || '',
        code: zone.code || '',
        zone_type: this.extractString(zone.zoneType),
        enabled: String(zone.enabled ?? ''),
        region_code: zone.regionCode || '',
        visibility: zone.visibility || '',
        location: zone.location || '',
        domain_name: zone.domain?.name || '',
        uuid: zone.uuid || '',
        external_id: zone.externalId || '',
        // Counters
        server_count_all: String(zone.stats?.serverCounts?.all ?? ''),
        server_count_host: String(zone.stats?.serverCounts?.host ?? ''),
        server_count_hypervisor: String(zone.stats?.serverCounts?.hypervisor ?? ''),
        server_count_vm: String(zone.stats?.serverCounts?.vm ?? ''),
        server_count_baremetal: String(zone.stats?.serverCounts?.baremetal ?? ''),
        server_count_container_host: String(zone.stats?.serverCounts?.containerHost ?? ''),
        server_count_unmanaged: String(zone.stats?.serverCounts?.unmanaged ?? ''),
        // Lifecycle / sync
        status: zone.status || '',
        status_message: zone.statusMessage || '',
        status_date: this.formatTimestamp(zone.statusDate),
        last_sync: this.formatTimestamp(zone.lastSync),
        last_sync_duration: zone.lastSyncDuration != null ? String(zone.lastSyncDuration) : '',
        next_run_date: this.formatTimestamp(zone.nextRunDate),
        // Costing
        cost_status: zone.costStatus || '',
        cost_status_date: this.formatTimestamp(zone.costStatusDate),
        cost_last_sync: this.formatTimestamp(zone.costLastSync),
        costing_mode: zone.costingMode || '',
        // Policy
        inventory_level: zone.inventoryLevel || '',
        agent_mode: zone.agentMode || '',
        security_mode: zone.securityMode || '',
        auto_recover_power_state:
          zone.autoRecoverPowerState != null ? String(zone.autoRecoverPowerState) : '',
        scale_priority: zone.scalePriority != null ? String(zone.scalePriority) : '',
        // Tenancy
        tenant_name: zone.account?.name || '',
        owner_name: zone.owner?.username || zone.owner?.name || '',
        // Timestamps
        date_created: this.formatTimestamp(zone.dateCreated),
        last_updated: this.formatTimestamp(zone.lastUpdated),
      };
      const pools = zoneResourcePools.get(zone.id) || [];
      for (const pool of pools) {
        const pUuid = ObjectHierarchyHelper.entityId(pool, String(pool.id));
        const rpItemId = `${hId}_resourcepool_${pUuid}`;
        result[rpItemId] = {
          name: pool.name || '',
          type: pool.type || '',
          status: pool.status || '',
          active: String(pool.active ?? ''),
          default_pool: String(pool.defaultPool ?? ''),
        };
      }
    }
    return result;
  }

  generateHealthStatus(data: { zones: MorpheusZone[] }): { item_id: string; label: string; status: string; data: string }[] {
    const hId = this.hostcfgId;
    return data.zones.map(zone => {
      const hs = StatusMapper.mapZoneStatus(zone.status, zone.statusMessage);
      const zUuid = ObjectHierarchyHelper.entityId(zone, String(zone.id));
      return {
        item_id: `${hId}_cloud_${zUuid}`,
        label: zone.name || zUuid,
        status: hs.status,
        data: hs.reason || '',
      };
    });
  }
}
