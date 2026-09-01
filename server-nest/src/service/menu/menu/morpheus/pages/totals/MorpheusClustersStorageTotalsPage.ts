import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { MorpheusTotalsBase } from './MorpheusTotalsBase';
import {
  DATASTORE_CONFIG_PROPERTIES,
  ParentRef,
  datastoreCapacityFreeGraph,
  datastoreCapacityUsedGraph,
  datastoreCapacityUsedPercentGraph,
} from './graphDefs';

/**
 * Storage Totals page across all datastores of a cloud (accessed from the Clusters folder,
 * or directly under Cloud after the 2026-04 menu reorg).
 *
 * Datastores declare `parent: 'cluster'` in technology config, so the legend can show the
 * owning cluster alongside the datastore. DatastoreProcessor pushes the cluster item_id(s)
 * resolved from `ds.locations[].refId` into the datastore's parents.
 *
 * Tab layout: Storage | Configuration.
 */
export class MorpheusClustersStorageTotalsPage extends MorpheusTotalsBase {
  protected get childSubsystem() { return 'datastore'; }

  protected getTitlePrefix() { return 'Storage Totals'; }

  protected get configProperties() {
    return { label: 'Datastore', properties: DATASTORE_CONFIG_PROPERTIES };
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const cloudId = this.itemId.endsWith('_clusters')
      ? this.itemId.slice(0, -'_clusters'.length)
      : this.itemId;

    const datastoreChildren = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, subsystem: 'datastore', parents: { parent: `${cloudId}_storage` } },
      relations: { parents: true },
    });
    const datastoreIds = datastoreChildren.map(c => c.item_id);
    if (datastoreIds.length === 0) {
      return [];
    }

    const parent: ParentRef = { label: 'Cluster', subsystem: 'cluster' };

    const tabs: Tab<Box>[] = [
      this.buildSubTabbedTab('Storage', [
        { title: 'Free', tabId: 'free', def: datastoreCapacityFreeGraph(parent), itemIds: datastoreIds },
        { title: 'Used', tabId: 'used', def: datastoreCapacityUsedGraph(parent), itemIds: datastoreIds },
        { title: 'Used %', tabId: 'used-pct', def: datastoreCapacityUsedPercentGraph(parent), itemIds: datastoreIds },
      ]),
    ];
    const conf = this.configProperties;
    tabs.push(await this.buildConfigTab(conf.label, datastoreIds, conf.properties));
    return tabs;
  }
}
