/**
 * Cloudian HyperStore – menu definition. Tree is device -> cluster -> datacenter ->
 * node -> drive; a cluster's buckets go through Bucket -> Group -> <group>. Deeper
 * than what the generic Stor menu derives from Storage.ts, so the structure lives
 * here and Storage.ts keeps only the metric declarations.
 *
 * MenuHandler resolves classes by name ("cluster-item" -> CloudianClusteritemFolder,
 * "node-cpu" -> CloudianNodecpuPage), so every link emitted here needs a matching
 * class or it falls back to a generic Stor page without tabs.
 */

import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { Box, ChartType, FourGraphBox, GraphBaseParent, Metric, MetricAggregate, Page, Tab, TextBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { StorCapacityPage, StorConfigurationPage, StorDeviceFolder, StorDevicePage, StorHealthstatusPage, StorRootFolder } from "./Stor";
import { CapacityTableBuilder } from "./CapacityTableBuilder";
import { Storage } from "@xormon/service/metrics/class/Storage";
import { Table } from "./Table";
import { In } from "typeorm";
import { Status } from "@dto/healthStatus.dto";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { BOX_TYPE, CHART_TYPE, METRIC_AGGREGATE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { STATUS } from "@const/healthStatus.constants";
import { UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";
import { ClassKey } from "@xormon/common/constants/class.constants";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";

/** Which subsystem folders an item of `parent` offers. Menu shape only. */
const CHILD_SUBSYSTEMS: Record<string, string[]> = {
  device: ['cluster'],
  cluster: ['datacenter', 'bucket'],
  datacenter: ['node'],
  node: ['drive'],
  group: ['user'],
  user: ['bucket'],
};

/**
 * Subsystem folders that live inside another subsystem's folder rather than
 * under an item. Keyed by `<parent subsystem>:<subsystem>`, because the same
 * subsystem can be wrapped at one level and a direct child at another: the
 * cluster's Group and User folders both sit inside its Bucket folder, while a
 * group's User folder and a user's Bucket folder hang off the item directly.
 * Used when expanding the breadcrumb, which has to open the wrapper first - a
 * missed wrapper leaves the tree without a node for the page being opened, and
 * the frontend then appends it instead of merging it.
 */
const FOLDER_WRAPPER: Record<string, string> = {
  'cluster:group': 'bucket',
  'cluster:user': 'bucket',
};

/**
 * Nesting parent in the ARCHITECTURE, not in the menu. A bucket has both its cluster
 * and its group as parents, so the breadcrumb cannot just take the first non-device
 * one – it takes the one named here.
 */
const PARENT_SUBSYSTEM: Record<string, string> = {
  cluster: 'device',
  datacenter: 'cluster',
  node: 'datacenter',
  drive: 'node',
  group: 'cluster',
  user: 'group',
  bucket: 'user',
};

/** Menu label per subsystem. */
const SUBSYSTEM_LABELS: Record<string, string> = {
  cluster: 'Cluster',
  datacenter: 'Datacenter',
  node: 'Node',
  drive: 'Drive',
  group: 'Group',
  user: 'User',
  bucket: 'Bucket',
};

// ============================================================================
// FOLDERS
// ============================================================================

class CloudianFolder {
  hwType: string = HwTypeKey.CLOUDIAN;
  children?: Array<MenuItem>;
  itemId: string;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);
  itemRelationsRepository = getDataSource().getRepository(ItemRelation);

  constructor(itemId?: string) {
    if (itemId !== null && itemId !== undefined) {
      this.itemId = itemId.toString();
    }
  }

  /** Tab links of one subsystem, e.g. node -> node-cpu, node-memory, ... */
  protected makeTabLinks(subsystem: string, tabs: { key: string; label: string }[]): MenuLink[] {
    return tabs.map(({ key, label }) => new MenuLink(
      label,
      `${this.hwType}/${subsystem}-${key}?item_id=${this.itemId}`,
      `${subsystem}-${key}`,
      this.itemId,
    ));
  }

  /** Direct children of this.itemId in the given subsystem, label-sorted. */
  protected async findChildren(subsystem: string): Promise<ObjectItem[]> {
    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem,
        parents: { parent: this.itemId },
      },
      relations: { parents: true },
    });

    return items.sort((a, b) => (a.label ?? '').localeCompare(b.label ?? '', undefined, { numeric: true, sensitivity: 'base' }));
  }

  /** Folder entries for the subsystems nesting under `parentSubsystem`. */
  async makeSubsystemFolders(parentSubsystem: string): Promise<MenuItem[]> {
    return this.makeFolders(CHILD_SUBSYSTEMS[parentSubsystem] ?? []);
  }

  /** Folder entry per subsystem, skipping the ones with nothing under this item. */
  protected async makeFolders(subsystems: string[]): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];

    for (const subsystem of subsystems) {
      // Only offer the folder when something actually lives in it.
      const exists = await this.objectItemsRepository.findOne({
        where: {
          hw_type: this.hwType,
          subsystem,
          parents: { parent: this.itemId },
        },
        relations: { parents: true },
      });
      if (!exists) continue;

      menuItems.push(new MenuFolder(
        SUBSYSTEM_LABELS[subsystem] ?? subsystem,
        `${this.hwType}/${subsystem}?ids=${this.itemId}`,
        this.hwType,
        subsystem,
        this.itemId,
      ));
    }

    return menuItems;
  }
}

/**
 * Device menu. Page links (Total / Configuration / Capacity / Health Status) come
 * from the generic folder; the tree levels below are appended here, because its
 * subsystem scan finds nothing – Storage.ts declares no totals/single for cloudian.
 */
export class CloudianDeviceFolder extends StorDeviceFolder {
  constructor(itemId: string, _request?: Request, _group_id?: string) {
    super(HwTypeKey.CLOUDIAN, 'device', itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems = await super.getChildren();

    const folder = new CloudianFolder(this.itemId);
    menuItems.push(...await folder.makeSubsystemFolders('device'));

    this.children = menuItems;
    return menuItems;
  }
}

/**
 * Aggregated folder of one subsystem: the roll-up tabs across all items, then
 * one entry per item.
 */
class CloudianSubsystemFolder extends CloudianFolder {
  constructor(
    itemId: string,
    protected subsystem: string,
    protected tabs: { key: string; label: string }[],
    protected nested: boolean,
    /** Subsystems the items are reached through instead of being listed here. */
    protected splitBy?: string[],
  ) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = this.makeTabLinks(this.subsystem, this.tabs);

    if (this.splitBy) {
      menuItems.push(...await this.makeFolders(this.splitBy));
      this.children = menuItems;
      return menuItems;
    }

    const items = await this.findChildren(this.subsystem);

    if (this.nested) {
      // Items have children of their own, so each becomes a folder and sits
      // directly under the subsystem — same as Exagrid's server level.
      for (const item of items) {
        menuItems.push(new MenuFolder(
          item.label,
          `${this.hwType}/${this.subsystem}-item?ids=${item.item_id}`,
          this.hwType,
          `${this.subsystem}-item`,
          item.item_id,
        ));
      }
    } else if (items.length > 0) {
      // Leaf items would otherwise sit at the same level as the tabs, so they
      // are grouped under an "Items" folder — the convention used by Exagrid,
      // Ibmtsm, Netbackup, Mainframe and Ddnintelliflash.
      menuItems.push(new MenuFolder(
        'Items',
        `${this.hwType}/${this.subsystem}-items?ids=${this.itemId}`,
        this.hwType,
        `${this.subsystem}-items`,
        this.itemId,
        CloudianPage.itemsFolderClass(this.subsystem),
      ));
    }

    this.children = menuItems;
    return menuItems;
  }
}

/** Flat list of one subsystem's items, shown inside the "Items" folder. */
class CloudianItemsFolder extends CloudianFolder {
  constructor(itemId: string, protected subsystem: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const items = await this.findChildren(this.subsystem);
    const menuItems: MenuItem[] = items.map(item => new MenuLink(
      item.label,
      `${this.hwType}/${this.subsystem}?item_id=${item.item_id}`,
      this.subsystem,
      item.item_id,
    ));

    this.children = menuItems;
    return menuItems;
  }
}

export class CloudianDriveitemsFolder extends CloudianItemsFolder {
  constructor(itemId: string) { super(itemId, 'drive'); }
}

export class CloudianBucketitemsFolder extends CloudianItemsFolder {
  constructor(itemId: string) { super(itemId, 'bucket'); }
}

/** One item that has children: its own Totals page plus the nested subsystems. */
class CloudianItemFolder extends CloudianFolder {
  constructor(itemId: string, protected subsystem: string) {
    super(itemId);
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [
      new MenuLink('Total', `${this.hwType}/${this.subsystem}?item_id=${this.itemId}`, this.subsystem, this.itemId, true),
    ];
    menuItems.push(...await this.makeSubsystemFolders(this.subsystem));

    this.children = menuItems;
    return menuItems;
  }
}

/**
 * Order measured over the 311 subsystems of Storage.ts: io/ops first (213 of 220),
 * then cpu, data, network, latency, capacity late and errors last. The closest
 * host-like analogues all run cpu, memory, network with errors at the end.
 */
const HOST_TABS = [
  { label: 'CPU', key: 'cpu' },
  { label: 'Memory', key: 'memory' },
  { label: 'Network', key: 'network' },
  { label: 'S3', key: 's3' },
  { label: 'Capacity', key: 'capacity' },
  { label: 'Error', key: 'errors' },
];

const DRIVE_TABS = [
  { label: 'IO', key: 'io' },
  { label: 'Data', key: 'data' },
  { label: 'Latency', key: 'latency' },
  { label: 'Busy', key: 'busy' },
  { label: 'Capacity', key: 'capacity' },
];

// Workload, then capacity, then errors last - the order the host levels use.
const BUCKET_TABS = [
  { label: 'S3', key: 's3' },
  { label: 'Capacity', key: 'capacity' },
  { label: 'Error', key: 'errors' },
];

const GROUP_TABS = [
  { label: 'S3', key: 's3' },
  { label: 'Capacity', key: 'capacity' },
  { label: 'Error', key: 'errors' },
];

const USER_TABS = [
  { label: 'S3', key: 's3' },
  { label: 'Capacity', key: 'capacity' },
  { label: 'Error', key: 'errors' },
];

/**
 * Delete backlogs and the object-size profile are reported per cluster, not per
 * node, so these two tabs exist on the cluster level only.
 */
const CLUSTER_TABS = [
  ...HOST_TABS,
  { label: 'Delete Queues', key: 'queues' },
  { label: 'Object Size', key: 'objectsize' },
];

export class CloudianClusterFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'cluster', CLUSTER_TABS, true); }
}

export class CloudianClusteritemFolder extends CloudianItemFolder {
  constructor(itemId: string) { super(itemId, 'cluster'); }
}

export class CloudianDatacenterFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'datacenter', HOST_TABS, true); }
}

export class CloudianDatacenteritemFolder extends CloudianItemFolder {
  constructor(itemId: string) { super(itemId, 'datacenter'); }
}

export class CloudianNodeFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'node', HOST_TABS, true); }
}

export class CloudianNodeitemFolder extends CloudianItemFolder {
  constructor(itemId: string) { super(itemId, 'node'); }
}

export class CloudianDriveFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'drive', DRIVE_TABS, false); }
}

/**
 * Bucket folder, scoped by whatever it hangs under: over a cluster it covers every
 * bucket and lists none of them directly, handing the split to a Group folder (the
 * owner hierarchy) and a User folder (every user of the cluster, flat); over a user
 * it lists only that user's buckets. The tabs aggregate the children in `?ids=`, so
 * the level decides the scope and no branching is needed. MenuHandler resolves folder
 * classes by name, so the level is read off the parent item rather than passed in.
 */
export class CloudianBucketFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'bucket', BUCKET_TABS, false); }

  async getChildren(): Promise<MenuItem[]> {
    const parent = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    this.splitBy = parent?.subsystem === 'cluster' ? ['group', 'user'] : undefined;
    return super.getChildren();
  }
}

export class CloudianGroupFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'group', GROUP_TABS, true); }
}

/** One group: its own totals plus a User folder scoped to the users it holds. */
export class CloudianGroupitemFolder extends CloudianItemFolder {
  constructor(itemId: string) { super(itemId, 'group'); }
}

/**
 * User folder, scoped by whatever it hangs under: over a group it is the drill-down
 * list of that group's users, over a cluster the comparison view across every group.
 *
 * The cluster-level one deliberately lists no items. Its tabs already draw one line
 * per user of the whole cluster, which is the comparison the view exists for, and
 * listing the users here as well would give each of them two homes in the tree. The
 * frontend merges the menu into a single tree and cannot hold one item twice, so the
 * second copy ends up stranded at the root. An empty split is what suppresses the
 * list: makeFolders([]) adds nothing, leaving just the tab links.
 */
export class CloudianUserFolder extends CloudianSubsystemFolder {
  constructor(itemId: string) { super(itemId, 'user', USER_TABS, true); }

  async getChildren(): Promise<MenuItem[]> {
    const parent = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    this.splitBy = parent?.subsystem === 'cluster' ? [] : undefined;
    return super.getChildren();
  }
}

/** One user: its own totals plus a Bucket folder scoped to the buckets it owns. */
export class CloudianUseritemFolder extends CloudianItemFolder {
  constructor(itemId: string) { super(itemId, 'user'); }
}

// ============================================================================
// PAGES
// ============================================================================

/**
 * Metric wrapper, same shape as the other menu files: graph parameters go to getGraph
 * positionally. `minY` is the one addition – percentage graphs want the axis pinned to
 * the full 0..100 range so a few percent of spread does not read as dramatic.
 */
class CloudianMetrics extends Metric {
  constructor(subsystem: string, metric: string) {
    super();
    this.metric = metric;
    const definition = MetricsWrapper.getMetric(ClassKey.STORAGE, HwTypeKey.CLOUDIAN, subsystem, metric);
    if (definition) {
      Object.assign(this, definition);
    }
  }

  getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string, aggregate?: MetricAggregate, minY?: number[]) {
    this.type = type;
    this.stacked = stacked || false;
    this.order = order || 0;
    // Only override when a colour is actually passed – otherwise keep the one from
    // the metric registry, which is where capacity red/green/black, memory
    // red/green/cyan/blue and Color.metric.read/write already come from.
    if (color) this.color = color;
    this.aggregate = aggregate || undefined;
    this.minY = minY || undefined;

    return this;
  }
}

/** One graph line: the metric name followed by getGraph's arguments. */
type GraphParams = [metric: string, ...graph: Parameters<CloudianMetrics['getGraph']>];

/** A tab holding one or more graph lines of the page's subsystem. */
type TabSpec = [title: string, graphs: GraphParams[]];

/** Tabs of a spec list. Module level because the device pages extend Stor, not CloudianPage. */
function graphTabs(specs: TabSpec[], uuids: string[], aggregated: boolean, subsystem: string, parent?: GraphBaseParent): Tab[] {
  return specs.map(([title, graphs]) => ({
    title,
    content: [
      {
        uuids,
        type: BOX_TYPE.FourGraphBox,
        aggregated,
        parent,
        metrics: graphs.map(([metric, ...graph]) => new CloudianMetrics(subsystem, metric).getGraph(...graph)),
      } as FourGraphBox,
    ],
  }));
}

/** item_ids of `subsystem` below `rootId`, walked one level at a time along PARENT_SUBSYSTEM. */
async function descendantItemIds(subsystem: string, rootId: string, rootSubsystem: string): Promise<string[]> {
  const repository = getDataSource().getRepository(ObjectItem);

  const path: string[] = [];
  for (let s = subsystem; s && s !== rootSubsystem && path.length < 10; s = PARENT_SUBSYSTEM[s]) {
    path.unshift(s);
  }

  let ids = [rootId];
  for (const level of path) {
    const items = await repository.find({
      where: { hw_type: HwTypeKey.CLOUDIAN, subsystem: level, parents: { parent: In(ids) } },
      relations: { parents: true },
    });
    ids = items.map((i) => i.item_id);
    if (ids.length === 0) return [];
  }

  return ids;
}


class CloudianPage {
  hwType: string = HwTypeKey.CLOUDIAN;
  page: Page;
  subsystem: string;

  /** Tabs to render; set by the concrete page classes. */
  tabSpecs: TabSpec[] = [];
  pageTitle: string;

  objectItemsRepository = getDataSource().getRepository(ObjectItem);

  constructor(public itemId: string, public request?: Request) { }

  /**
   * Owning level to name alongside each line. Adds "(<parent>)" to the legend and a
   * sortable, linked column to the table under the graph - see GraphPlotUtil and
   * GraphTable. Only has an effect on a roll-up (the table hides it when the graph
   * compares metrics rather than items), so single-item pages leave it unset.
   */
  graphParent: GraphBaseParent | undefined;

  buildTabs(uuids: string[], aggregated: boolean): Tab[] {
    return this.makeTabs(this.tabSpecs, uuids, aggregated, this.subsystem, this.graphParent);
  }

  /** Tabs for the given specs, drawn over `uuids` whose metrics live on `subsystem`.
   *  Public because the page classes are produced by a factory (TS4094). */
  makeTabs(specs: TabSpec[], uuids: string[], aggregated: boolean, subsystem: string, parent?: GraphBaseParent): Tab[] {
    return graphTabs(specs, uuids, aggregated, subsystem, parent);
  }

  /** See descendantItemIds. Lets a roll-up page add a tab over a DEEPER level. */
  async descendantIds(subsystem: string, rootId: string, rootSubsystem: string): Promise<string[]> {
    return descendantItemIds(subsystem, rootId, rootSubsystem);
  }

  /**
   * Breadcrumb: expands exactly the folders leading to the item. Driven by
   * CHILD_SUBSYSTEMS, so a new level needs no change here.
   */
  async buildPath(anchorId: string, openSubsystem?: string): Promise<MenuItem[]> {
    const root = new StorRootFolder(this.hwType);
    const menuItems = await root.getChildren();

    const chain = await this.parentChain(anchorId);
    const device = chain.find(i => i.subsystem === 'device');
    if (!device) {
      return menuItems;
    }

    for (const menuItem of menuItems) {
      if (menuItem.subsystem !== 'device' || menuItem.itemId !== device.item_id) {
        continue;
      }

      const deviceFolder = new CloudianDeviceFolder(device.item_id);
      menuItem.children = await deviceFolder.getChildren();
      const expanded = await this.expand(menuItem.children, chain, 1);
      // Anchored on the device the chain is one entry long and expand does nothing,
      // so the level to open into is the device folder itself.
      const anchorLevel = chain.length === 1 ? menuItem.children : expanded;

      // A roll-up page's own tab links live in the subsystem folder UNDER the anchor,
      // one level deeper than the parent chain reaches - the chain ends at the anchor
      // item, the links hang off it. Without this the frontend gets a tree with no node
      // for the page it is on and reports "Cannot find item in merged tree".
      if (openSubsystem && anchorLevel) {
        await this.openSubsystemFolder(anchorLevel, openSubsystem, anchorId, chain[chain.length - 1].subsystem);
      }
      break;
    }

    return menuItems;
  }

  /** Open `subsystem`'s folder inside `level`, through its wrapper when it has one. */
  async openSubsystemFolder(level: MenuItem[], subsystem: string, parentId: string, parentSubsystem: string): Promise<void> {
    let target = level;

    const wrapper = FOLDER_WRAPPER[`${parentSubsystem}:${subsystem}`];
    if (wrapper) {
      const holder = target.find(s => s.subsystem === wrapper);
      const wrapperFolder = CloudianPage.subsystemFolder(wrapper, parentId);
      if (!holder || !wrapperFolder) return;
      holder.children = await wrapperFolder.getChildren();
      target = holder.children;
    }

    const holder = target.find(s => s.subsystem === subsystem);
    const folder = CloudianPage.subsystemFolder(subsystem, parentId);
    if (!holder || !folder) return;
    holder.children = await folder.getChildren();
  }

  /** Item chain from device down to `itemId`, inclusive. */
  async parentChain(itemId: string): Promise<ObjectItem[]> {
    const chain: ObjectItem[] = [];
    let current = await this.objectItemsRepository.findOne({
      where: { item_id: itemId },
      relations: { parents: { _parent: true } },
    });

    // Guard against a malformed parent chain looping back on itself.
    const seen = new Set<string>();
    while (current && !seen.has(current.item_id)) {
      seen.add(current.item_id);
      chain.unshift(current);
      if (current.subsystem === 'device') break;

      // Nesting parent = the one whose subsystem PARENT_SUBSYSTEM names. Picking
      // "the first one that is not the device" would break for buckets, which
      // carry their cluster as well as their group.
      const parents = current.parents ?? [];
      const wanted = PARENT_SUBSYSTEM[current.subsystem];
      const nesting = parents.map(p => p._parent).find(p => p && p.subsystem === wanted);
      const deviceParent = parents.map(p => p._parent).find(p => p && p.subsystem === 'device');
      const next = nesting ?? deviceParent;
      if (!next) break;

      current = await this.objectItemsRepository.findOne({
        where: { item_id: next.item_id },
        relations: { parents: { _parent: true } },
      });
    }

    return chain;
  }

  /**
   * Expand `siblings` towards chain[depth], recursing one level at a time. Returns the
   * children of the anchor's own item folder, which is where a roll-up page's tab
   * links hang; undefined when the anchor has no item folder.
   */
  async expand(siblings: MenuItem[], chain: ObjectItem[], depth: number): Promise<MenuItem[] | undefined> {
    if (depth >= chain.length) return undefined;

    const target = chain[depth];
    const parentId = chain[depth - 1].item_id;
    const isLast = depth === chain.length - 1;

    // The subsystem folder can itself sit inside another one (Group lives in the
    // cluster's Bucket folder), so open the wrapper before looking for it.
    let level = siblings;
    const wrapper = FOLDER_WRAPPER[`${chain[depth - 1].subsystem}:${target.subsystem}`];
    if (wrapper) {
      const holder = level.find(s => s.subsystem === wrapper);
      const wrapperFolder = CloudianPage.subsystemFolder(wrapper, parentId);
      if (!holder || !wrapperFolder) return undefined;
      holder.children = await wrapperFolder.getChildren();
      level = holder.children;
    }

    const holder = level.find(s => s.subsystem === target.subsystem);
    if (!holder) return undefined;

    const folder = CloudianPage.subsystemFolder(target.subsystem, parentId);
    if (!folder) return undefined;
    holder.children = await folder.getChildren();

    if (isLast) {
      await this.expandItems(holder.children, target, parentId);
      return this.openItemFolder(holder.children, target);
    }

    // The next level hangs off the item folder, not the subsystem folder.
    const children = await this.openItemFolder(holder.children, target);
    return children ? this.expand(children, chain, depth + 1) : undefined;
  }

  /** Open the `<subsystem>-item` folder of `target` inside `level`. */
  async openItemFolder(level: MenuItem[], target: ObjectItem): Promise<MenuItem[] | undefined> {
    const node = level.find(c => c.itemId === target.item_id && c.subsystem === `${target.subsystem}-item`);
    const itemFolder = CloudianPage.itemFolder(target.subsystem, target.item_id);
    if (!node || !itemFolder) return undefined;

    node.children = await itemFolder.getChildren();
    return node.children;
  }

  /** Open the "Items" folder of `level` that holds `target`. */
  async expandItems(level: MenuItem[], target: ObjectItem, parentId: string): Promise<void> {
    const itemsFolder = CloudianPage.itemsFolder(target.subsystem, parentId);
    if (!itemsFolder) return;

    for (const child of level) {
      if (child.subsystem !== `${target.subsystem}-items`) continue;
      child.children = await itemsFolder.getChildren();
      return;
    }
  }

  static subsystemFolder(subsystem: string, parentId: string): CloudianSubsystemFolder | undefined {
    switch (subsystem) {
      case 'cluster': return new CloudianClusterFolder(parentId);
      case 'datacenter': return new CloudianDatacenterFolder(parentId);
      case 'node': return new CloudianNodeFolder(parentId);
      case 'drive': return new CloudianDriveFolder(parentId);
      case 'bucket': return new CloudianBucketFolder(parentId);
      case 'group': return new CloudianGroupFolder(parentId);
      case 'user': return new CloudianUserFolder(parentId);
      default: return undefined;
    }
  }

  /** Constructor of the "Items" folder, handed to MenuFolder as `_new`. */
  static itemsFolderClass(subsystem: string) {
    switch (subsystem) {
      case 'drive': return CloudianDriveitemsFolder;
      case 'bucket': return CloudianBucketitemsFolder;
      default: return undefined;
    }
  }

  static itemsFolder(subsystem: string, parentId: string): CloudianItemsFolder | undefined {
    const cls = CloudianPage.itemsFolderClass(subsystem);
    return cls ? new cls(parentId) : undefined;
  }

  static itemFolder(subsystem: string, itemId: string): CloudianItemFolder | undefined {
    switch (subsystem) {
      case 'cluster': return new CloudianClusteritemFolder(itemId);
      case 'datacenter': return new CloudianDatacenteritemFolder(itemId);
      case 'node': return new CloudianNodeitemFolder(itemId);
      case 'group': return new CloudianGroupitemFolder(itemId);
      case 'user': return new CloudianUseritemFolder(itemId);
      default: return undefined;
    }
  }
}

/**
 * Roll-up page: the tabs aggregate every item of `subsystem` under this.itemId.
 * this.itemId is the PARENT here (that is what `?ids=` carries).
 */
class CloudianAggregatePage extends CloudianPage {
  /**
   * Extra tabs over a level BELOW this page's own. A cluster roll-up compares
   * clusters; this compares the nodes inside them, the question you ask next.
   */
  descendantTabs: { subsystem: string; tabs: TabSpec[] } | undefined;

  async getPage(): Promise<Page> {
    const items = await this.objectItemsRepository.find({
      where: {
        hw_type: this.hwType,
        subsystem: this.subsystem,
        parents: { parent: this.itemId },
      },
      relations: { parents: true },
    });

    const tabs = this.buildTabs(items.map(i => i.item_id), true);

    if (this.descendantTabs) {
      // this.itemId is the PARENT on a roll-up page, so the walk starts one level
      // above the subsystem being rolled up.
      const ids = await this.descendantIds(this.descendantTabs.subsystem, this.itemId, PARENT_SUBSYSTEM[this.subsystem]);
      if (ids.length > 0) {
        tabs.push(...this.makeTabs(this.descendantTabs.tabs, ids, true, this.descendantTabs.subsystem));
      }
    }

    this.page = new Page(this.pageTitle, tabs);
    return this.page;
  }

  async getPath(): Promise<MenuItem[]> {
    return this.buildPath(this.itemId, this.subsystem);
  }
}

/** Single-item page: this.itemId is the item itself. */
class CloudianSingleItemPage extends CloudianPage {
  async getPage(): Promise<Page> {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    this.page = new Page(item?.label ?? this.pageTitle, this.buildTabs([this.itemId], false));
    return this.page;
  }

  async getPath(): Promise<MenuItem[]> {
    return this.buildPath(this.itemId);
  }
}

/**
 * Every S3 graph of a bucket – or of a group, cluster, datacenter or node, whose
 * metrics carry the same keys – on one page.
 */
const BUCKET_S3_TABS: TabSpec[] = [
  // Requests first, the way scalityring orders the same group: the broadest number
  // (every HTTP request, health probes and 404s included) and then the operations
  // inside it. The two do not add up – see the comment in the collector's s3Row.
  ['Requests', [['request_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS', [['s3_ops_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  // Read and write get a tab each rather than one R/W pair: a pair must collapse the
  // items – three clusters would draw six lines – and the question here is WHICH
  // cluster. The R/W pair belongs on the device page, which has a single item.
  ['OPS Read', [['s3_read_ops', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS Write', [['s3_write_ops', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Data', [['s3_total', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Retrieve', [['s3_retrieved', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Ingest', [['s3_ingested', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  // Latency stays split into three single-metric tabs rather than one R/W pair:
  // per item it shows WHICH cluster (or bucket) is slow, which a collapsed pair
  // could not. The device page has one item, so there the pair is the better view.
  ['Latency', [['s3_resp_t', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Latency Read', [['s3_resp_t_r', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Latency Write', [['s3_resp_t_w', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
];

// --- Tab definitions, shared by cluster / datacenter / node -----------------
//
// Roll-up tabs draw ONE LINE PER ITEM (the `items` aggregate), so a datacenter's CPU
// tab compares its nodes in one graph. Volumes are stacked areas whose height is the
// total; ratios are lines with minY so the axis spans the full percentage. Only a tab
// combining several different metrics collapses the items, via `sum`.

const PCT = [100];

const CPU_TABS: TabSpec[] = [
  ['CPU %', [['cpu_busy', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
];

/**
 * Per-mode breakdown, on the node subsystem only – that is where "application,
 * kernel or disks?" can be acted on. cpu_other is nice+irq+softirq and cpu_idle
 * closes the stack, so the six bands total exactly 100% and need no busy line.
 *
 * Colours are explicit because the registry gives cpu_user, cpu_system, cpu_wait,
 * cpu_steal AND cpu_other the same one, rendering the stack as a solid blue block.
 * Taken from Color.linux.metric.cpu, which Solaris and Linux already use; `other`
 * has no entry there and gets grey as the catch-all.
 */
const CPU_MODE_GRAPHS: GraphParams[] = [
  ['cpu_user', CHART_TYPE.area, true, 0, Color.linux.metric.cpu.usr, METRIC_AGGREGATE.sum],
  ['cpu_system', CHART_TYPE.area, true, 1, Color.linux.metric.cpu.sys, METRIC_AGGREGATE.sum],
  ['cpu_wait', CHART_TYPE.area, true, 2, Color.linux.metric.cpu.wait, METRIC_AGGREGATE.sum],
  ['cpu_steal', CHART_TYPE.area, true, 3, Color.linux.metric.cpu.steal, METRIC_AGGREGATE.sum],
  ['cpu_other', CHART_TYPE.area, true, 4, Color.palette.gray, METRIC_AGGREGATE.sum],
  // Idle closes the stack at 100%, which is what makes the headroom readable. No
  // cpu_busy line on top: with idle present it would only trace the boundary
  // between the coloured bands and the green one. Solaris draws it the same way.
  ['cpu_idle', CHART_TYPE.area, true, 5, Color.linux.metric.cpu.idle, METRIC_AGGREGATE.sum],
];


const MEMORY_TABS: TabSpec[] = [
  ['Memory', [['memory_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.sum], ['memory_cached', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.sum], ['memory_buffer', CHART_TYPE.area, true, 2, undefined, METRIC_AGGREGATE.sum], ['memory_free', CHART_TYPE.area, true, 3, undefined, METRIC_AGGREGATE.sum], ['memory_total', CHART_TYPE.line, false, 4, Color.palette.black, METRIC_AGGREGATE.sum]]],
  ['Used %', [['memory_used_percent', CHART_TYPE.line, false, 0, Color.palette.redDark, METRIC_AGGREGATE.items, PCT]]],
];

/** used + free stacked with total as a line — the GPFS `sum_metadata_capacity` shape. */
const METADATA_GRAPHS: GraphParams[] = [
  ['metadata_capacity_used', CHART_TYPE.area, true, 0, Color.palette.red, METRIC_AGGREGATE.sum],
  ['metadata_capacity_free', CHART_TYPE.area, true, 1, Color.palette.green, METRIC_AGGREGATE.sum],
  ['metadata_capacity_total', CHART_TYPE.line, false, 2, Color.palette.black, METRIC_AGGREGATE.sum],
];

const HOST_CAPACITY_TABS: TabSpec[] = [
  // used + system + free = total, so the total line sits flush on the stack.
  // "System" is Cloudian's own name for the stop-write reserve, which is why it is
  // stored under capacity_reserved, a key added to the metric registry
  // because capacity_reserved is labelled "Used" and would collide.
  ['Capacity', [
    ['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.sum],
    ['capacity_reserved', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.sum],
    ['capacity_free', CHART_TYPE.area, true, 2, undefined, METRIC_AGGREGATE.sum],
    ['capacity_total', CHART_TYPE.line, false, 3, undefined, METRIC_AGGREGATE.sum],
  ]],
  ['Used', [['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used %', [['capacity_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
  // Object metadata sits on the Cassandra filesystems and fills independently of
  // the data disks. Same composition GPFS uses for its metadata capacity: used and
  // free stacked, total as a line on top. Named after the family, the way the
  // shared tab registry names every qualified capacity group (Metadata Capacity,
  // Logical Capacity, System Capacity).
  ['Metadata Capacity', METADATA_GRAPHS],
  ['Metadata Used %', [['metadata_capacity_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
];


const NETWORK_TABS: TabSpec[] = [
  ['Sum', [['network_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Total', [
    ['network_rx', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.sum],
    ['network_tx', CHART_TYPE.line, false, 1, Color.metric.write, METRIC_AGGREGATE.sum],
  ]],
  ['In', [['network_rx', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Out', [['network_tx', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  // Back-end = internal replication / repair / rebalance. Front-end vs back-end
  // answers whether a busy node is serving users or healing the cluster.
  ['Sum BE', [['network_rate_b', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Total BE', [
    ['network_rx_b', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.sum],
    ['network_tx_b', CHART_TYPE.line, false, 1, Color.metric.write, METRIC_AGGREGATE.sum],
  ]],
  ['In BE', [['network_rx_b', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Out BE', [['network_tx_b', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

/** HTTP outcome per host: which node is returning errors. */
const ERROR_TABS: TabSpec[] = [
  // Same shape the shared error group uses: Sum is the one combined metric drawn
  // per item, Total is the 4xx/5xx composition. Identical roles to the network
  // page's Sum and Total.
  ['Sum', [['request_error_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Total', [
    ['error_code_4xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.sum],
    ['error_code_5xx', CHART_TYPE.line, false, 1, undefined, METRIC_AGGREGATE.sum],
  ]],
  ['4xx', [['error_code_4xx', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['5xx', [['error_code_5xx', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

/**
 * Tabs of a single host-like item (cluster, datacenter, node). One item means one
 * line per metric, so composites need no aggregate at all.
 */
const HOST_ITEM_TABS: TabSpec[] = [
  ['CPU %', [['cpu_busy', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
  ['Memory', [['memory_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items], ['memory_cached', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.items], ['memory_buffer', CHART_TYPE.area, true, 2, undefined, METRIC_AGGREGATE.items], ['memory_free', CHART_TYPE.area, true, 3, undefined, METRIC_AGGREGATE.items], ['memory_total', CHART_TYPE.line, false, 4, Color.palette.black, METRIC_AGGREGATE.items]]],
  ['Memory Used %', [['memory_used_percent', CHART_TYPE.line, false, 0, Color.palette.redDark, METRIC_AGGREGATE.items, PCT]]],
  ['Capacity', [
    ['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items],
    ['capacity_reserved', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.items],
    ['capacity_free', CHART_TYPE.area, true, 2, undefined, METRIC_AGGREGATE.items],
    ['capacity_total', CHART_TYPE.line, false, 3, undefined, METRIC_AGGREGATE.items],
  ]],
  ['Capacity Used %', [['capacity_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
  ['Network', [
    ['network_rx', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items],
    ['network_tx', CHART_TYPE.line, false, 1, Color.metric.write, METRIC_AGGREGATE.items],
  ]],
  ['Network BE', [
    ['network_rx_b', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items],
    ['network_tx_b', CHART_TYPE.line, false, 1, Color.metric.write, METRIC_AGGREGATE.items],
  ]],
  ['Error', [
    ['error_code_4xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items],
    ['error_code_5xx', CHART_TYPE.line, false, 1, undefined, METRIC_AGGREGATE.items],
  ]],
];

/**
 * Tabs comparing the individual NODES below a roll-up level. Only ratios and one
 * throughput line – the point is to spot the node that is out of line, which a
 * stack would hide.
 */
const NODE_CPU_TAB: TabSpec[] = [['Nodes', [['cpu_busy', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]]];
const NODE_MEMORY_TAB: TabSpec[] = [['Nodes', [['memory_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]]];
const NODE_NETWORK_TAB: TabSpec[] = [['Nodes', [['network_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]]];

/** The roll-up pages plus the item page of a host-like subsystem. */
function hostPages(subsystem: string, label: string) {
  const aggregate = (title: string, tabs: TabSpec[], descendantTabs?: TabSpec[]) =>
    class extends CloudianAggregatePage {
      constructor(itemId: string, request?: Request) {
        super(itemId, request);
        this.subsystem = subsystem;
        this.pageTitle = `${label} ${title}`;
        this.tabSpecs = tabs;
        // Only above the node level – on the node's own pages the roll-up tabs
        // already draw one line per node.
        if (descendantTabs && subsystem !== 'node') {
          this.descendantTabs = { subsystem: 'node', tabs: descendantTabs };
        }
      }
    };

  return {
    cpu: aggregate('CPU', CPU_TABS, NODE_CPU_TAB),
    memory: aggregate('Memory', MEMORY_TABS, NODE_MEMORY_TAB),
    capacity: aggregate('Capacity', HOST_CAPACITY_TABS),
    network: aggregate('Network', NETWORK_TABS, NODE_NETWORK_TAB),
    // Same tabs as the buckets: the metric keys are identical, only the subsystem
    // the registry is asked about differs.
    s3: aggregate('S3', BUCKET_S3_TABS),
    errors: aggregate('Error', ERROR_TABS),
    item: class extends CloudianSingleItemPage {
      constructor(itemId: string, request?: Request) {
        super(itemId, request);
        this.subsystem = subsystem;
        this.pageTitle = label;
        // Own values first, then the breakdown across the level below. Tabs whose
        // source has no items are dropped in buildTabs, so a node without drives
        // simply shows fewer tabs.
        //
        // CPU Detail goes right behind the cpu_busy tab, not at the end. Matched on
        // the metric, not the title: renaming the tab to 'CPU %' once stranded it
        // silently, because a flatMap that matches nothing does not fail.
        this.tabSpecs = subsystem === 'node'
          ? HOST_ITEM_TABS.flatMap((tab): TabSpec[] =>
            tab[1].some(([metric]) => metric === 'cpu_busy') ? [tab, ['CPU Detail', CPU_MODE_GRAPHS]] : [tab])
          : HOST_ITEM_TABS;
      }
    },
  };
}

/** Delete backlogs: one line per cluster, both queues side by side. */
const QUEUE_TABS: TabSpec[] = [
  ['Total', [
    ['delete_queue_batch', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.sum],
    ['delete_queue_consistent', CHART_TYPE.line, false, 1, undefined, METRIC_AGGREGATE.sum],
  ]],
  ['Batch', [['delete_queue_batch', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Consistent', [['delete_queue_consistent', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

/**
 * Object size: a stacked band per size range, so the height is the write requests in
 * the interval and the composition is the profile. Counts WRITE REQUESTS (putObject +
 * uploadPart), not stored objects – a multipart upload lands in its part-size band.
 */
const OBJECT_SIZE_TABS: TabSpec[] = [
  ['Distribution', [
    ['object_size_20k', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.sum],
    ['object_size_100k', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.sum],
    ['object_size_256k', CHART_TYPE.area, true, 2, undefined, METRIC_AGGREGATE.sum],
    ['object_size_512k', CHART_TYPE.area, true, 3, undefined, METRIC_AGGREGATE.sum],
    ['object_size_1m', CHART_TYPE.area, true, 4, undefined, METRIC_AGGREGATE.sum],
    ['object_size_2m', CHART_TYPE.area, true, 5, undefined, METRIC_AGGREGATE.sum],
    ['object_size_4m', CHART_TYPE.area, true, 6, undefined, METRIC_AGGREGATE.sum],
    ['object_size_8m', CHART_TYPE.area, true, 7, undefined, METRIC_AGGREGATE.sum],
    ['object_size_8m_plus', CHART_TYPE.area, true, 8, undefined, METRIC_AGGREGATE.sum],
  ]],
];

function clusterAggregate(title: string, tabs: TabSpec[]) {
  return class extends CloudianAggregatePage {
    constructor(itemId: string, request?: Request) {
      super(itemId, request);
      this.subsystem = 'cluster';
      this.pageTitle = `Cluster ${title}`;
      this.tabSpecs = tabs;
    }
  };
}

export class CloudianClusterqueuesPage extends clusterAggregate('Delete Queues', QUEUE_TABS) { }
export class CloudianClusterobjectsizePage extends clusterAggregate('Object Size', OBJECT_SIZE_TABS) { }

const clusterPages = hostPages('cluster', 'Cluster');
export class CloudianClustercpuPage extends clusterPages.cpu { }
export class CloudianClustermemoryPage extends clusterPages.memory { }
export class CloudianClustercapacityPage extends clusterPages.capacity { }
export class CloudianClusternetworkPage extends clusterPages.network { }
export class CloudianClusters3Page extends clusterPages.s3 { }
export class CloudianClustererrorsPage extends clusterPages.errors { }
export class CloudianClusterPage extends clusterPages.item { }

const datacenterPages = hostPages('datacenter', 'Datacenter');
export class CloudianDatacentercpuPage extends datacenterPages.cpu { }
export class CloudianDatacentermemoryPage extends datacenterPages.memory { }
export class CloudianDatacentercapacityPage extends datacenterPages.capacity { }
export class CloudianDatacenternetworkPage extends datacenterPages.network { }
export class CloudianDatacenters3Page extends datacenterPages.s3 { }
export class CloudianDatacentererrorsPage extends datacenterPages.errors { }
export class CloudianDatacenterPage extends datacenterPages.item { }

const nodePages = hostPages('node', 'Node');
export class CloudianNodecpuPage extends nodePages.cpu { }
export class CloudianNodememoryPage extends nodePages.memory { }
export class CloudianNodecapacityPage extends nodePages.capacity { }
export class CloudianNodenetworkPage extends nodePages.network { }
export class CloudianNodes3Page extends nodePages.s3 { }
export class CloudianNodeerrorsPage extends nodePages.errors { }
export class CloudianNodePage extends nodePages.item { }

// --- Drive ------------------------------------------------------------------

// Sum / Total / Read / Write, the shape the shared totals.io group uses: Sum is
// the one combined metric drawn per drive, Total the read+write composition. No
// "IO" prefix on Read and Write - that belongs on single pages, where an IO Read
// tab would otherwise sit next to a data Read tab.
const DRIVE_IO_TABS: TabSpec[] = [
  ['Sum', [['io_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Total', [
    ['read_io', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.sum],
    ['write_io', CHART_TYPE.line, false, 1, Color.metric.write, METRIC_AGGREGATE.sum],
  ]],
  ['Read', [['read_io', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Write', [['write_io', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

const DRIVE_DATA_TABS: TabSpec[] = [
  ['Sum', [['data_rate', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Total', [
    ['read', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.sum],
    ['write', CHART_TYPE.line, false, 1, undefined, METRIC_AGGREGATE.sum],
  ]],
  ['Read', [['read', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Write', [['write', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

// Latency per drive in one graph is the point of this tab — a slow disk stands
// out immediately, which an average across drives would hide.
const DRIVE_LATENCY_TABS: TabSpec[] = [
  // 'Average', not 'Total': the shared registry labels a combined latency that
  // way 60 times over and never 'Total', and resp_t really is an average here -
  // read and write weighted by their operation mix.
  ['Average', [['resp_t', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Read', [['resp_t_r', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Write', [['resp_t_w', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
];

const DRIVE_BUSY_TABS: TabSpec[] = [
  ['Busy', [['disk_busy', CHART_TYPE.line, false, 0, Color.palette.redDark, METRIC_AGGREGATE.items, PCT]]],
  ['Queue', [['disk_queue', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
];

// One metric per tab, the way every single page in Storage.ts is built (measured
// on eseries.drive: IO / IO Read / IO Write / Data / Read / Write / Latency /
// Latency Read / Latency Write). The IO family carries the prefix because a bare
// Read would otherwise clash with the data one; latency is unambiguous.
const DRIVE_ITEM_TABS: TabSpec[] = [
  ['IO', [['io_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['IO Read', [['read_io', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['IO Write', [['write_io', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Data', [['data_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Read', [['read', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Write', [['write', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Latency', [['resp_t', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Latency Read', [['resp_t_r', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Latency Write', [['resp_t_w', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Busy', [['disk_busy', CHART_TYPE.line, false, 0, Color.palette.redDark, METRIC_AGGREGATE.items, PCT]]],
  ['Queue', [['disk_queue', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Capacity', [
    ['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items],
    ['capacity_free', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.items],
    ['capacity_total', CHART_TYPE.line, false, 2, undefined, METRIC_AGGREGATE.items],
  ]],
  ['Capacity Used %', [['capacity_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
];

function driveAggregate(title: string, tabs: TabSpec[]) {
  return class extends CloudianAggregatePage {
    constructor(itemId: string, request?: Request) {
      super(itemId, request);
      this.subsystem = 'drive';
      this.pageTitle = `Drive ${title}`;
      this.tabSpecs = tabs;
    }
  };
}

export class CloudianDriveioPage extends driveAggregate('IO', DRIVE_IO_TABS) { }
export class CloudianDrivedataPage extends driveAggregate('Data', DRIVE_DATA_TABS) { }
export class CloudianDrivelatencyPage extends driveAggregate('Latency', DRIVE_LATENCY_TABS) { }
export class CloudianDrivebusyPage extends driveAggregate('Busy', DRIVE_BUSY_TABS) { }
// Same order and naming as the host capacity page. No stop-write reserve here –
// drive figures come straight from the filesystem, so used + free equals total.
const DRIVE_CAPACITY_TABS: TabSpec[] = [
  ['Capacity', [
    ['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.sum],
    ['capacity_free', CHART_TYPE.area, true, 1, undefined, METRIC_AGGREGATE.sum],
    ['capacity_total', CHART_TYPE.line, false, 2, undefined, METRIC_AGGREGATE.sum],
  ]],
  ['Used', [['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used %', [['capacity_used_percent', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items, PCT]]],
];

export class CloudianDrivecapacityPage extends driveAggregate('Capacity', DRIVE_CAPACITY_TABS) { }

export class CloudianDrivePage extends CloudianSingleItemPage {
  constructor(itemId: string, request?: Request) {
    super(itemId, request);
    this.subsystem = 'drive';
    this.pageTitle = 'Drive';
    this.tabSpecs = DRIVE_ITEM_TABS;
  }
}

// --- Bucket -----------------------------------------------------------------


const BUCKET_CAPACITY_TABS: TabSpec[] = [
  ['Used', [['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used Raw', [['raw_capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Objects', [['object_total', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

// One metric per tab, the shape every single page in Storage.ts uses. The tab
// titles match the bucket's own S3 and Capacity roll-up pages, so the same graph
// is called the same thing whether you look at one bucket or at all of them.
const BUCKET_ITEM_TABS: TabSpec[] = [
  ['Requests', [['request_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS', [['s3_ops_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS Read', [['s3_read_ops', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['OPS Write', [['s3_write_ops', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Data', [['s3_total', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Retrieve', [['s3_retrieved', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Ingest', [['s3_ingested', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Latency', [['s3_resp_t', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Latency Read', [['s3_resp_t_r', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Latency Write', [['s3_resp_t_w', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Error', [['request_error_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['4xx', [['error_code_4xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['5xx', [['error_code_5xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used', [['capacity_used', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used Raw', [['raw_capacity_used', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Objects', [['object_total', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
];

function bucketAggregate(title: string, tabs: TabSpec[]) {
  return class extends CloudianAggregatePage {
    constructor(itemId: string, request?: Request) {
      super(itemId, request);
      this.subsystem = 'bucket';
      this.pageTitle = `Bucket ${title}`;
      this.tabSpecs = tabs;
    }
  };
}

export class CloudianBuckets3Page extends bucketAggregate('S3', BUCKET_S3_TABS) { }
export class CloudianBucketcapacityPage extends bucketAggregate('Capacity', BUCKET_CAPACITY_TABS) { }
export class CloudianBucketerrorsPage extends bucketAggregate('Error', ERROR_TABS) { }

export class CloudianBucketPage extends CloudianSingleItemPage {
  constructor(itemId: string, request?: Request) {
    super(itemId, request);
    this.subsystem = 'bucket';
    this.pageTitle = 'Bucket';
    this.tabSpecs = BUCKET_ITEM_TABS;
  }
}

// --- Device Total -----------------------------------------------------------

/**
 * S3 workload of the whole device, in the shape the generic device page uses for block
 * storage: each metric then its R/W split, in the order OPS, data, latency. One item
 * here, so a pair collapses nothing – unlike the roll-up pages, which split them.
 */
const DEVICE_S3_TABS: TabSpec[] = [
  ['S3 Requests', [['request_rate', CHART_TYPE.line, false, 0]]],
  ['S3 OPS', [['s3_ops_rate', CHART_TYPE.line, false, 0]]],
  ['S3 OPS R/W', [
    ['s3_read_ops', CHART_TYPE.line, false, 0, Color.metric.read],
    ['s3_write_ops', CHART_TYPE.line, false, 1, Color.metric.write],
  ]],
  ['S3 Data', [['s3_total', CHART_TYPE.line, false, 0]]],
  ['S3 Data R/W', [
    ['s3_retrieved', CHART_TYPE.line, false, 0, Color.metric.read],
    ['s3_ingested', CHART_TYPE.line, false, 1, Color.metric.write],
  ]],
  ['S3 Latency', [['s3_resp_t', CHART_TYPE.line, false, 0]]],
  ['S3 Latency R/W', [
    ['s3_resp_t_r', CHART_TYPE.line, false, 0, Color.metric.read],
    ['s3_resp_t_w', CHART_TYPE.line, false, 1, Color.metric.write],
  ]],
];

/** Object data. Replaces the generic Capacity tab, which knows only used + free. */
const DEVICE_CAPACITY_TABS: TabSpec[] = [
  ['Capacity', [
    ['capacity_used', CHART_TYPE.area, true, 0],
    ['capacity_reserved', CHART_TYPE.area, true, 1],
    ['capacity_free', CHART_TYPE.area, true, 2],
    ['capacity_total', CHART_TYPE.line, false, 3],
  ]],
];

/** Object metadata: the Cassandra filesystems, which fill independently of the data disks. */
const DEVICE_METADATA_TABS: TabSpec[] = [
  ['Metadata Capacity', [
    ['metadata_capacity_used', CHART_TYPE.area, true, 0, Color.palette.red],
    ['metadata_capacity_free', CHART_TYPE.area, true, 1, Color.palette.green],
    ['metadata_capacity_total', CHART_TYPE.line, false, 2, Color.palette.black],
  ]],
];

/**
 * Breadcrumb for the pages hanging off the DEVICE. They extend Stor, so they cannot
 * inherit buildPath - and Stor's own builds the device's children without
 * CloudianDeviceFolder, leaving the tree with no Cluster folder. Only visible on a
 * refresh: clicking through the menu never asks for a path.
 */
function devicePath(itemId: string): Promise<MenuItem[]> {
  return new CloudianPage(itemId).buildPath(itemId);
}

/** Exists only for the path above; the generic page renders Configuration fine. */
export class CloudianConfigurationPage extends StorConfigurationPage {
  async getPath(): Promise<MenuItem[]> {
    return devicePath(this.itemId);
  }
}

/**
 * Device Total page: the generic tabs plus Cloudian's own S3 and metadata graphs.
 * The generic page derives its tabs from the COLUMN NAMES of metrics_cloudian_device,
 * so Capacity and `Capacity used %` appear by themselves. The latter is kept as it
 * comes, including its `Used %` legend; Capacity is dropped for the version below,
 * which also has reserved and total.
 */
export class CloudianDevicePage extends StorDevicePage {
  async getPath(): Promise<MenuItem[]> {
    return devicePath(this.itemId);
  }

  async getPage(): Promise<Page> {
    const page = await super.getPage();

    const generic = page.tabs ?? [];
    const uuids = [this.itemId];
    const keep = (title: string) => generic.filter((tab) => tab.title === title);

    page.tabs = [
      ...keep('Summary'),
      ...graphTabs(DEVICE_S3_TABS, uuids, false, 'device'),
      ...graphTabs(DEVICE_CAPACITY_TABS, uuids, false, 'device'),
      ...keep('Capacity used %'),
      ...graphTabs(DEVICE_METADATA_TABS, uuids, false, 'device'),
      this.metadataPercentTab(),
    ];

    return page;
  }

  /**
   * Written out rather than taken from the registry for one reason: the legend has
   * to read `Used %`, the way the generic `Capacity used %` tab next to it does.
   * The registry label would say `Metadata Used`, which the tab title says already.
   */
  private metadataPercentTab(): Tab {
    return {
      title: 'Metadata used %',
      content: [
        {
          type: BOX_TYPE.FourGraphBox,
          metrics: [
            {
              ...Storage.metrics.metadata_capacity_used_percent,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              label: 'Used %',
            },
          ],
          uuids: [this.itemId],
          aggregated: false,
        } as FourGraphBox,
      ],
    };
  }
}

// --- Capacity ---------------------------------------------------------------

/** One row of the `filesystems` device property written by the collector. */
interface FilesystemRow {
  cluster: string;
  node: string;
  mountpoint: string;
  capacity_total: number;
  capacity_free?: number;
  capacity_used?: number;
  capacity_used_percent?: number;
}

/**
 * Device Capacity page: one capacity table per tree level.
 *
 * super() is deliberately not called: the generic page's only tab lists POOLS, which
 * Cloudian has none of, and the builder has no early return on an empty item list,
 * so it would add an empty `Pool Capacity` tab. Storages without pools list their own
 * levels instead (see HcpCapacityPage).
 *
 * Filesystem closes the page and is the one table NOT built from metrics but from the
 * `filesystems` item property, so it has no history and no growth or prediction. It
 * also covers the Cassandra mounts, which node capacity excludes - hence higher
 * totals than the Node tab.
 */
export class CloudianCapacityPage extends StorCapacityPage {
  async getPath(): Promise<MenuItem[]> {
    return devicePath(this.itemId);
  }

  title: string = 'Capacity';

  async getPage(): Promise<Page> {
    const device = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
      hw_type: HwTypeKey.CLOUDIAN,
      subsystem: 'device',
    });

    const tabs: Tab[] = [
      ...await this.capacityTab('Device', 'device', device ? [device.item_id] : [], true),
      ...await this.levelTab('Cluster', 'cluster'),
      ...await this.levelTab('Node', 'node'),
      ...await this.levelTab('Drive', 'drive'),
    ];

    const boxes = await this.filesystemBoxes();
    if (boxes.length > 0) {
      tabs.push({ title: 'Filesystem', content: boxes });
    }

    this.page = new Page(this.title, tabs);
    return this.page;
  }

  /** Capacity table over the items of one level, dropped when the level is empty. */
  private async levelTab(label: string, subsystem: string): Promise<Tab[]> {
    const itemIds = await descendantItemIds(subsystem, this.itemId, 'device');
    return this.capacityTab(label, subsystem, itemIds, false);
  }

  /**
   * One capacity table. Only the device is predicted – a forecast per cluster, node
   * and disk would ask the analyzer for hundreds of series nobody reads, and the
   * growth column already shows the trend. Without a prediction the table is built on
   * its own, because generateContentWithPredictions would otherwise append its
   * "analyzer not active" note, true only because we never asked.
   */
  private async capacityTab(label: string, subsystem: string, itemIds: string[], predict: boolean): Promise<Tab[]> {
    if (itemIds.length === 0) return [];

    const builder = new CapacityTableBuilder(`cloudian-${subsystem}`, subsystem, this.request)
      .setItemLabel(label)
      .addItems(itemIds)
      .addDefaultMetrics()
      .addGrowth()
      .addUsed()
      .addTotal();

    if (!predict) {
      return [{ title: label, content: [await builder.generateBox()] }];
    }

    return [{ title: label, content: await builder.addPrediction().generateContentWithPredictions() }];
  }

  private async filesystemBoxes(): Promise<Box[]> {
    const properties = await this.itemPropertiesRepository.find({
      where: { item_id: this.itemId, property_name: 'filesystems' },
    });

    const rows: FilesystemRow[] = [];
    for (const property of properties) {
      try {
        const parsed = JSON.parse(property.property_value);
        if (Array.isArray(parsed?.filesystems)) rows.push(...parsed.filesystems);
      } catch {
        // Written by an older collector version – skip rather than fail the page.
      }
    }
    if (rows.length === 0) return [];

    // Bytes need a prefix and a decimal count, otherwise the table prints the raw
    // figure with a [B] header – the same shape Storage.ts uses for the
    // capacity_total configuration field, only gibi rather than tebi because these
    // are per-mountpoint numbers.
    const bytes = { unit: UNIT.bytes, number: true, prefix: UNIT_PREFIX.gibi, decimal: 2 };
    const table = new Table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'Mountpoint' })
      .addHeader({ value: 'Size', ...bytes })
      .addHeader({ value: 'Used', ...bytes })
      .addHeader({ value: 'Available', ...bytes })
      .addHeader({ value: 'Used %', unit: UNIT.percent, number: true, decimal: 2 });

    for (const row of rows) {
      table.addRow([
        { order: 0, value: row.cluster },
        { order: 1, value: row.node },
        { order: 2, value: row.mountpoint },
        { order: 3, value: row.capacity_total },
        { order: 4, value: row.capacity_used ?? '' },
        { order: 5, value: row.capacity_free ?? '' },
        { order: 6, value: row.capacity_used_percent ?? '' },
      ]);
    }

    const heading: TextBox = { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: 'Filesystem' };
    return [heading, table.generateBox()];
  }
}

// --- Health Status ----------------------------------------------------------

/** The `health_status_data` item property, one array per component kind. */
interface HealthStatusData {
  nodes?: { cluster: string; datacenter: string; node: string; status: Status }[];
  services?: { cluster: string; datacenter: string; node: string; service: string; status: Status; procs: number | null }[];
}

/**
 * Device Health Status page: the platform's own tab with the node and service tables
 * appended under the global status box. Services are not tree items, so their state
 * lives in the `health_status_data` item property rather than in health_status, where
 * only the rolled-up severity sits. `healthStatus` on the Status column renders the
 * coloured dot.
 */
export class CloudianHealthstatusPage extends StorHealthstatusPage {
  async getPath(): Promise<MenuItem[]> {
    return devicePath(this.itemId);
  }

  async getPage(): Promise<Page> {
    const page = await super.getPage();

    const detail = await this.healthStatusData();
    const boxes = [...this.nodesBoxes(detail), ...this.servicesBoxes(detail)];

    // Straight under the global status box, in the same tab – this is the detail
    // behind the device's status, not a separate subject.
    if (boxes.length > 0 && page.tabs?.length > 0) {
      page.tabs[0].content.push(...boxes);
    }

    return page;
  }

  /** The `health_status_data` property written by the collector. */
  private async healthStatusData(): Promise<HealthStatusData> {
    const properties = await this.itemPropertiesRepository.find({
      where: { item_id: this.itemId, property_name: 'health_status_data' },
    });

    const data: HealthStatusData = {};
    for (const property of properties) {
      try {
        const parsed = JSON.parse(property.property_value);
        if (Array.isArray(parsed?.nodes)) data.nodes = [...(data.nodes ?? []), ...parsed.nodes];
        if (Array.isArray(parsed?.services)) data.services = [...(data.services ?? []), ...parsed.services];
      } catch {
        // A property written by an older collector version – skip it rather than
        // failing the whole page.
      }
    }
    return data;
  }

  /** Per-node state, the level health_status itself no longer carries. */
  private nodesBoxes(data: HealthStatusData): Box[] {
    const rows = data.nodes ?? [];
    if (rows.length === 0) return [];

    // No Reason column: which service is down is the Services table's job, and the
    // one reason worth a sentence is the device's own, in the status box above.
    const table = new Table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Datacenter' })
      .addHeader({ value: 'Node' })
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus });

    const sorted = [...rows].sort((a, b) =>
      a.cluster.localeCompare(b.cluster) || a.node.localeCompare(b.node));

    for (const row of sorted) {
      const status: Status = Object.values(STATUS).includes(row.status) ? row.status : STATUS.UNDEFINED;
      table.addRow([
        { order: 0, value: row.cluster },
        { order: 1, value: row.datacenter },
        { order: 2, value: row.node },
        { order: 3, value: status, bgStatus: status },
      ]);
    }

    return [CloudianHealthstatusPage.heading('Nodes'), table.generateBox()];
  }

  private servicesBoxes(data: HealthStatusData): Box[] {
    const rows = data.services ?? [];
    if (rows.length === 0) return [];

    // One line per cluster and service: the stored rows are per node, and a
    // service is only healthy when it runs on every node of the cluster.
    // Three states, not two: a service the exporter never reported is UNKNOWN, not
    // down. Down wins over unknown, because a confirmed outage outranks a gap.
    const byService = new Map<string, { cluster: string; service: string; down: string[]; unknown: string[] }>();
    for (const row of rows) {
      const key = `${row.cluster}/${row.service}`;
      const entry = byService.get(key) ?? { cluster: row.cluster, service: row.service, down: [], unknown: [] };
      if (row.status === STATUS.CRITICAL) entry.down.push(row.node);
      else if (row.status !== STATUS.OK) entry.unknown.push(row.node);
      byService.set(key, entry);
    }

    const table = new Table()
      .addHeader({ value: 'Cluster' })
      .addHeader({ value: 'Service' })
      .addHeader({ value: 'Status', styleClass: TABLE_STYLE_CLASS.healthStatus });

    const sorted = [...byService.values()].sort((a, b) =>
      a.cluster.localeCompare(b.cluster) || a.service.localeCompare(b.service));

    for (const entry of sorted) {
      const status: Status = entry.down.length > 0 ? STATUS.CRITICAL
        : entry.unknown.length > 0 ? STATUS.UNKNOWN
          : STATUS.OK;
      // Which node it was would otherwise be lost in the roll-up.
      const tooltip = entry.down.length > 0 ? `down on ${entry.down.join(', ')}`
        : entry.unknown.length > 0 ? `no data on ${entry.unknown.join(', ')}`
          : undefined;
      table.addRow([
        { order: 0, value: entry.cluster },
        { order: 1, value: entry.service },
        { order: 2, value: status, bgStatus: status, ...(tooltip && { tooltip }) },
      ]);
    }

    return [CloudianHealthstatusPage.heading('Services'), table.generateBox()];
  }

  private static heading(text: string): TextBox {
    return { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text };
  }
}

// --- Group ------------------------------------------------------------------
//
// The S3 workload of a group is the sum of its buckets, so the OPS / Data /
// Latency tabs are the bucket ones – same metric keys, one line per group.

// Same three tabs as the buckets. capacity_used here is Cloudian's per-group
// counter rather than the sum of the group's buckets - see the collector for why.
const GROUP_CAPACITY_TABS: TabSpec[] = [
  ['Used', [['capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used Raw', [['raw_capacity_used', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Objects', [['object_total', CHART_TYPE.area, true, 0, undefined, METRIC_AGGREGATE.items]]],
];

// Same shape as the bucket item page, plus the group's own accounting figure.
const GROUP_ITEM_TABS: TabSpec[] = [
  ['Requests', [['request_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS', [['s3_ops_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['OPS Read', [['s3_read_ops', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['OPS Write', [['s3_write_ops', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Data', [['s3_total', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Retrieve', [['s3_retrieved', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Ingest', [['s3_ingested', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Latency', [['s3_resp_t', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Latency Read', [['s3_resp_t_r', CHART_TYPE.line, false, 0, Color.metric.read, METRIC_AGGREGATE.items]]],
  ['Latency Write', [['s3_resp_t_w', CHART_TYPE.line, false, 0, Color.metric.write, METRIC_AGGREGATE.items]]],
  ['Error', [['request_error_rate', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['4xx', [['error_code_4xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['5xx', [['error_code_5xx', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used', [['capacity_used', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Used Raw', [['raw_capacity_used', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
  ['Objects', [['object_total', CHART_TYPE.line, false, 0, undefined, METRIC_AGGREGATE.items]]],
];

function groupAggregate(title: string, tabs: TabSpec[]) {
  return class extends CloudianAggregatePage {
    constructor(itemId: string, request?: Request) {
      super(itemId, request);
      this.subsystem = 'group';
      this.pageTitle = `Group ${title}`;
      this.tabSpecs = tabs;
    }
  };
}

export class CloudianGroupcapacityPage extends groupAggregate('Capacity', GROUP_CAPACITY_TABS) { }
export class CloudianGroups3Page extends groupAggregate('S3', BUCKET_S3_TABS) { }
export class CloudianGrouperrorsPage extends groupAggregate('Error', ERROR_TABS) { }

export class CloudianGroupPage extends CloudianSingleItemPage {
  constructor(itemId: string, request?: Request) {
    super(itemId, request);
    this.subsystem = 'group';
    this.pageTitle = 'Group';
    this.tabSpecs = GROUP_ITEM_TABS;
  }
}

// ----------------------------------------------------------------------------
// USER
// ----------------------------------------------------------------------------
// A user is the same kind of owner as a group, one level down, so it reuses the
// group's tabs throughout - same 16 metric keys, one line per user.
//
// Three things worth knowing when reading these graphs, none of them introduced
// by this level:
//
// 1. "Used Raw" stays empty wherever Cloudian's usage-reporting job is off:
//    admin_system_rawbucketbytecount then reads 0 for every bucket, and the owner
//    levels sum it from there. The same gap shows on the group and bucket pages.
//
// 2. A cluster's Requests figure is higher than the sum of its users'. The host
//    levels count every HTTP request (hs_http_requests_total, traffic not scoped
//    to a bucket included), the owner levels count the requests Cloudian attributes
//    to a user. The difference is that unattributed traffic. This mismatch already
//    existed between the cluster and the buckets.
//
// 3. Requests and OPS are not meant to add up anywhere: Requests is every HTTP
//    request, OPS is GET + PUT, the only operations Cloudian times. Both counts
//    include failures, so a cluster serving many 404s shows high OPS and little
//    data transferred.

function userAggregate(title: string, tabs: TabSpec[]) {
  return class extends CloudianAggregatePage {
    constructor(itemId: string, request?: Request) {
      super(itemId, request);
      this.subsystem = 'user';
      this.pageTitle = `User ${title}`;
      this.tabSpecs = tabs;
    }

    /**
     * Name the owning group alongside each line, but only on the cluster-level view -
     * that is where the users being compared come from different groups. Under a single
     * group every row would repeat the same value. Decided off the parent item, the same
     * way CloudianBucketFolder and CloudianUserFolder pick their scope.
     */
    async getPage(): Promise<Page> {
      const parent = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
      if (parent?.subsystem === 'cluster') {
        this.graphParent = { label: 'Group', subsystem: 'group' };
      }
      return super.getPage();
    }
  };
}

export class CloudianUsercapacityPage extends userAggregate('Capacity', GROUP_CAPACITY_TABS) { }
export class CloudianUsers3Page extends userAggregate('S3', BUCKET_S3_TABS) { }
export class CloudianUsererrorsPage extends userAggregate('Error', ERROR_TABS) { }

export class CloudianUserPage extends CloudianSingleItemPage {
  constructor(itemId: string, request?: Request) {
    super(itemId, request);
    this.subsystem = 'user';
    this.pageTitle = 'User';
    this.tabSpecs = GROUP_ITEM_TABS;
  }
}
