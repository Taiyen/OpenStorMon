import { Box, Tab } from '@xormon/common/pageResponse.dto';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ConfigurationDetection } from '@xormon/service/configuration/ConfigurationDetection';
import { ConfigurationTable, ParentColumnSpec } from '../../../ConfigurationTable';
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

// Manager column = the Morpheus appliance (XorMon device entity) the row belongs to. Mirrors the
// "Manager" column added to MorpheusHealthStatusPage so users can immediately see which appliance
// each cluster/host/VM/etc. came from when several Morpheus instances are configured.
const MANAGER: ParentColumnSpec = { subsystem: 'device', label: 'Manager' };

type TabDef = {
  title: string;
  subsystem: string;
  label: string;
  properties: string[];
  parents?: ParentColumnSpec[];
  // Used to split a single subsystem into multiple tabs (Volumes vs VM Volumes,
  // Networks vs Interfaces) where item_id pattern distinguishes the type.
  itemIdFilter?: (id: string) => boolean;
};

const TAB_DEFS: Record<string, TabDef> = {
  // Appliance has no Manager column - the row IS the manager.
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
    parents: [MANAGER, 'cloud'],
  },
  host: {
    title: 'Host',
    subsystem: 'host',
    label: 'Host',
    properties: HOST_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster'],
  },
  vm: {
    title: 'VM',
    subsystem: 'vm',
    label: 'VM',
    properties: VM_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster', 'host'],
  },
  datastore: {
    title: 'Datastore',
    subsystem: 'datastore',
    label: 'Datastore',
    properties: DATASTORE_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster'],
  },
  cloud: {
    title: 'Cloud',
    subsystem: 'cloud',
    label: 'Cloud',
    properties: CLOUD_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER],
  },
  volume: {
    title: 'Volumes',
    subsystem: 'volume',
    label: 'Volume',
    properties: VOLUME_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster'],
    itemIdFilter: id => id.includes('_volume_') && !id.includes('_vm_volume_'),
  },
  'vm-volume': {
    title: 'VM Volumes',
    subsystem: 'volume',
    label: 'VM Volume',
    properties: VM_VOLUME_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster', 'vm'],
    itemIdFilter: id => id.includes('_vm_volume_'),
  },
  network: {
    title: 'Networks',
    subsystem: 'network',
    label: 'Network',
    properties: NETWORK_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster'],
    itemIdFilter: id => id.includes('_network_') && !id.includes('_host_interface_'),
  },
  interface: {
    title: 'Interfaces',
    subsystem: 'network',
    label: 'Interface',
    properties: INTERFACE_FULL_CONFIG_PROPERTIES,
    parents: [MANAGER, 'cloud', 'cluster', 'host'],
    itemIdFilter: id => id.includes('_host_interface_'),
  },
};

/**
 * Top-level Morpheus (HPE VME) Configuration page.
 *
 * Renders eleven tabs - ten lazy ConfigurationTable tabs (Appliance, Cluster, Host, VM,
 * Datastore, Cloud, Volumes, VM Volumes, Networks, Interfaces) plus an eager CFG Changes
 * tab. The 'volume' and 'network' subsystems contain mixed item_id patterns; itemIdFilter
 * narrows each tab to one logical type.
 *
 * Lazy tabs are populated on demand by getTab(name) which dispatches via TAB_DEFS, runs an
 * ObjectItem.findBy(subsystem) query, optionally filters by item_id pattern, then renders a
 * ConfigurationTable using the *_FULL_CONFIG_PROPERTIES column lists from graphDefs.ts.
 */
export class MorpheusConfigurationPage extends MorpheusPage {
  withItemId = false;

  protected async getPageTitle(): Promise<string> {
    return 'Configuration';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = Object.entries(TAB_DEFS).map(([key, def]) => ({
      title: def.title,
      content: [],
      lazyContent: createLazyContentURL(HwTypeKey.MORPHEUS, 'configuration', key),
    }));
    // CFG Changes is eager - payload is just a marker box; frontend pulls the actual change
    // rows from item_property_change via a dedicated REST call.
    tabs.push({
      title: 'CFG Changes',
      content: [ConfigurationDetection.genConfigurationChangesBox(HwTypeKey.MORPHEUS)],
    });
    return tabs;
  }

  async getTab(tab: string): Promise<Tab> {
    const cfg = TAB_DEFS[tab];
    if (!cfg) {
      return Promise.reject(`Unknown tab ${tab}`);
    }
    const items = await this.objectItemsRepository.findBy({
      hw_type: HwTypeKey.MORPHEUS,
      subsystem: cfg.subsystem,
    });
    const ids = items
      .map(i => i.item_id)
      .filter(id => !cfg.itemIdFilter || cfg.itemIdFilter(id));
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
