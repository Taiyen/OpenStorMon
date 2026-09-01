import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { ConfigurationTable } from '../../../ConfigurationTable';
import { createLazyContentURL } from '../../../MenuDefinitions';
import { MorpheusPage } from '../../base/MorpheusPage';
import {
  APPLIANCE_FULL_CONFIG_PROPERTIES,
  CLOUD_FULL_CONFIG_PROPERTIES,
  CLUSTER_FULL_CONFIG_PROPERTIES,
  DATASTORE_FULL_CONFIG_PROPERTIES,
  HOST_FULL_CONFIG_PROPERTIES,
  INTERFACE_FULL_CONFIG_PROPERTIES,
  NETWORK_FULL_CONFIG_PROPERTIES,
  VM_FULL_CONFIG_PROPERTIES,
  VM_VOLUME_FULL_CONFIG_PROPERTIES,
  VOLUME_FULL_CONFIG_PROPERTIES,
} from '../totals/graphDefs';

type TabDef = {
  title: string;
  subsystem: string;
  label: string;
  properties: string[];
  parents?: string[];
  // Used to split a single subsystem into multiple tabs (Volumes vs VM Volumes,
  // Networks vs Interfaces) where item_id pattern distinguishes the type.
  itemIdFilter?: (id: string) => boolean;
};

// Mirror of the top-level MorpheusConfigurationPage TAB_DEFS, but without the Manager parent
// column - on a device-scoped page every row already belongs to this manager so the column
// would be a constant.
const TAB_DEFS: Record<string, TabDef> = {
  appliance: {
    title: 'Appliance',
    subsystem: 'device',
    label: 'Appliance',
    properties: APPLIANCE_FULL_CONFIG_PROPERTIES,
  },
  cluster: {
    title: 'Cluster',
    subsystem: 'cluster',
    label: 'Cluster',
    properties: CLUSTER_FULL_CONFIG_PROPERTIES,
    parents: ['cloud'],
  },
  host: {
    title: 'Host',
    subsystem: 'host',
    label: 'Host',
    properties: HOST_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster'],
  },
  vm: {
    title: 'VM',
    subsystem: 'vm',
    label: 'VM',
    properties: VM_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster', 'host'],
  },
  datastore: {
    title: 'Datastore',
    subsystem: 'datastore',
    label: 'Datastore',
    properties: DATASTORE_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster'],
  },
  cloud: {
    title: 'Cloud',
    subsystem: 'cloud',
    label: 'Cloud',
    properties: CLOUD_FULL_CONFIG_PROPERTIES,
  },
  volume: {
    title: 'Volumes',
    subsystem: 'volume',
    label: 'Volume',
    properties: VOLUME_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster'],
    itemIdFilter: id => id.includes('_volume_') && !id.includes('_vm_volume_'),
  },
  'vm-volume': {
    title: 'VM Volumes',
    subsystem: 'volume',
    label: 'VM Volume',
    properties: VM_VOLUME_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster', 'vm'],
    itemIdFilter: id => id.includes('_vm_volume_'),
  },
  network: {
    title: 'Networks',
    subsystem: 'network',
    label: 'Network',
    properties: NETWORK_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster'],
    itemIdFilter: id => id.includes('_network_') && !id.includes('_host_interface_'),
  },
  interface: {
    title: 'Interfaces',
    subsystem: 'network',
    label: 'Interface',
    properties: INTERFACE_FULL_CONFIG_PROPERTIES,
    parents: ['cloud', 'cluster', 'host'],
    itemIdFilter: id => id.includes('_host_interface_'),
  },
};

/**
 * Device-scoped Morpheus Configuration page (sibling of Appliance / Health Status).
 *
 * Same eleven-tab layout as the top-level MorpheusConfigurationPage, but every tab is filtered
 * to only contain rows that belong to this Morpheus manager (parents.parent = this.itemId).
 *
 * The Appliance tab uses `item_id === this.itemId` (single-row table for the manager itself)
 * because the device entity does not list itself among parents.
 *
 * CFG Changes is filtered through `itemIds` so the changes list shows only entries owned by
 * this device and its descendants. The collected set spans all subsystems in one query rather
 * than per-tab, so the tab is built eagerly while the data tables remain lazy.
 */
export class MorpheusDeviceConfigurationPage extends MorpheusPage {
  protected async getPageTitle(): Promise<string> {
    return 'Configuration';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = Object.entries(TAB_DEFS).map(([key, def]) => ({
      title: def.title,
      content: [],
      lazyContent: createLazyContentURL(HwTypeKey.MORPHEUS, 'device-configuration', key, this.itemId),
    }));
    // Collect every item_id that has this device among its parents so CFG Changes can be
    // narrowed down to changes owned by this manager. The device's own item_id is included
    // explicitly because the manager is not a child of itself.
    const ownedItems = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.MORPHEUS, parents: { parent: this.itemId } },
      select: { item_id: true },
    });
    const itemIds = [this.itemId, ...ownedItems.map(i => i.item_id)];
    tabs.push({
      title: 'CFG Changes',
      content: [ConfigurationDetection.genConfigurationChangesBox(HwTypeKey.MORPHEUS, undefined, itemIds)],
    });
    return tabs;
  }

  async getTab(tab: string): Promise<Tab> {
    const cfg = TAB_DEFS[tab];
    if (!cfg) {
      return Promise.reject(`Unknown tab ${tab}`);
    }
    let ids: string[];
    if (cfg.subsystem === 'device') {
      // Appliance tab: the row IS this manager; the device entity has no self-parent so we
      // address it directly by item_id.
      ids = [this.itemId];
    } else {
      // Two-step query (mirrors HealthStatus.getStatusByParametersWithParents): first pick
      // candidate item_ids restricted to this device via the parents relation, then
      // ConfigurationTable re-loads them with the full parents relation for the parent columns.
      const items = await this.objectItemsRepository.find({
        where: {
          hw_type: HwTypeKey.MORPHEUS,
          subsystem: cfg.subsystem,
          parents: { parent: this.itemId },
        },
        select: { item_id: true },
      });
      ids = items
        .map(i => i.item_id)
        .filter(id => !cfg.itemIdFilter || cfg.itemIdFilter(id));
    }
    const table = new ConfigurationTable(ids, cfg.properties, cfg.parents);
    table.setItemLabel(cfg.label);
    table.setAcl(this.request);
    table.setFilterEmpty();
    return {
      title: cfg.title,
      content: [await table.generate()],
    };
  }
}
