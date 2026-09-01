import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Color } from '@const/color.constants';
import { In } from 'typeorm';
import { MorpheusTotalsBase, GraphTabDef } from './MorpheusTotalsBase';
import {
  DATASTORE_CONFIG_PROPERTIES,
  VOLUME_CONFIG_PROPERTIES,
  datastoreCapacityFreeGraph,
  datastoreCapacityUsedGraph,
  datastoreCapacityUsedPercentGraph,
} from './graphDefs';



/**
 * Storage Totals page for a single cluster.
 *
 * Cluster storage in Morpheus can be expressed two ways depending on the cloud type:
 *   - `volume` items: typical for non-shared / block-volume setups (e.g. VMware with per-VM disks
 *     surfaced at host level).
 *   - `datastore` items: typical for HVM/KVM and shared storage pools; datastores are attached to
 *     hosts through their `locations[]` (mounted datastores) and live under the host's `_volumes`
 *     folder in our object tree.
 *
 * We therefore query BOTH subsystems under the hosts' `_volumes` folders, which is the common parent
 * that VolumeProcessor and DatastoreProcessor use. If any datastores are found they drive the graph
 * (richer metrics: capacity_free/total); otherwise we fall back to volumes (capacity_used/total).
 *
 * Tab layout: Storage | Configuration.
 */
export class MorpheusClusterStorageTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'datastore'; }

  protected getTitlePrefix() { return 'Storage Totals'; }

  protected get configProperties() {
    return { label: 'Storage', properties: VOLUME_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const hostChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'host', parents: { parent: this.itemId } },
      relations: { parents: true },
    });
    const volumeFolders = hostChildren.map(h => `${h.item_id}_volumes`);
    if (volumeFolders.length === 0) {
      return [];
    }

    const [datastores, volumes] = await Promise.all([
      this.objectItemsRepository.find({
        where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'datastore', parents: { parent: In(volumeFolders) } },
        relations: { parents: true },
      }),
      this.objectItemsRepository.find({
        where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'volume', parents: { parent: In(volumeFolders) } },
        relations: { parents: true },
      }),
    ]);
    const datastoreIds = [...new Set(datastores.map(d => d.item_id))];
    const volumeIds = [...new Set(volumes.map(v => v.item_id))];
    if (datastoreIds.length === 0 && volumeIds.length === 0) {
      return [];
    }

    const tabs: Tab<Box>[] = [];

    if (datastoreIds.length > 0) {
      tabs.push(this.buildSubTabbedTab('Storage', [
        { title: 'Free', tabId: 'free', def: datastoreCapacityFreeGraph(), itemIds: datastoreIds },
        { title: 'Used', tabId: 'used', def: datastoreCapacityUsedGraph(), itemIds: datastoreIds },
        { title: 'Used %', tabId: 'used-pct', def: datastoreCapacityUsedPercentGraph(), itemIds: datastoreIds },
      ]));
    } else {
      // Volume fallback - volumes expose capacity_used rather than capacity_free, so the graph
      // shape differs enough to stay inline instead of going through a factory.
      const volumeGraph: GraphTabDef = {
        title: 'Storage',
        subsystem: 'volume',
        label: 'Volume',
        metrics: [
          { metric: 'capacity_used', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
          { metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
        ],
      };
      tabs.push(this.buildGraphTab(volumeGraph, volumeIds));
    }

    const configIds = datastoreIds.length > 0 ? datastoreIds : volumeIds;
    const configLabel = datastoreIds.length > 0 ? 'Datastore' : 'Volume';
    const configProps = datastoreIds.length > 0 ? DATASTORE_CONFIG_PROPERTIES : VOLUME_CONFIG_PROPERTIES;
    tabs.push(await this.buildConfigTab(configLabel, configIds, configProps));

    return tabs;
  }
}
