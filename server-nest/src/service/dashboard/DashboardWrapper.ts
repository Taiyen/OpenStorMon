import { ChartType, FourGraphBox, GraphInterval, Metric, MetricAggregate, Page, Tab } from '../../common/pageResponse.dto';
import { DashboardItem } from '../../entity/dashboardItem.entity';
import { DashboardGraph as DashboardGraphType, DashboardTable } from '../../common/dashboard.dto';
import { CustomGroupWrapper } from '../../service/custom_group/CustomGroupWrapper';
import { ClassKey } from '../../common/constants/class.constants';
import { getDataSource } from '../../config/dataSource';
import { StorageGroup } from '../../entity/storageGroup.entity';
import { StorTotalPage } from '../menu/menu/Stor';
import { Request } from 'express';
import { MenuHandler } from '../menu/MenuHandler';
import { ObjectItem } from '../../entity/objectItem.entity';
import { Architecture } from '../architecture/Architecture';
import { License } from '@xormon/config/License';
import { AgentMapping } from '@entity/agentMapping.entity';
import { CustomGroup } from '@entity/customGroup.entity';
import { IChangeDashboardTab } from '@xormon/config/DatabaseHelper';
import { mergeAgentTabs } from '../menu/menu/Linux';
import { findRootSubsystem, rootSubsystems } from "../metrics/Definitions";
import { HwType } from "../../entity/hwType.entity";
import { DashboardCustomGraph } from "../../entity/dashboardCustomGraph.entity";
import { ItemGroupWrapper } from "../custom_group/ItemGroupWrapper";
import { DashboardPageItem } from "../../entity/dashboardPageItem.entity";
import { BOX_TYPE } from "../../common/constants/pageResponse.constants";
import { Subsystem } from "../../entity/subsystem.entity";

export interface DashboardGraphContent extends FourGraphBox {
  graphLabel: string;
}

export class DashboardWrapper {

  static async parseUrl(url: string): Promise<string> {
    if (url.includes('custom_group')) {
      if (url.split('/')[6]) {
        const customGroup = await getDataSource().getRepository(CustomGroup).findOneBy({
          custom_group_id: url.split('/')[6],
        })
        return customGroup
          ? customGroup.hw_type ?? customGroup.class
          : null;
      }
    } else if (url.includes('sgroup') && !url.includes('resgroup')) {
      return 'storage'
    } else {
      const { type, itemId, hwType } = this.parsePageUrl(url);
      return hwType ?? null;
    }
    return null;
  }

  static async getAlertTable(
    dashboardItem: DashboardItem,
    request: Request
  ) {
    return {
      width: dashboardItem.width,
      height: dashboardItem.height,
      x: dashboardItem.x,
      y: dashboardItem.y,
      dashboard_item_id: dashboardItem.dashboard_item_id,
      label: "Alerts",
      type: 'alerting_table'
    } as DashboardTable | null;
  }

  static async getTable(
    dashboardItem: DashboardItem,
    request: Request
  ): Promise<DashboardTable | null> {

    const dashboardTable = await getDataSource().getRepository(DashboardPageItem).findOneBy({
      dashboard_item_id: dashboardItem.dashboard_item_id,
    });

    if (!dashboardTable) {
      return null;
    }

    const { type, itemId, hwType } = this.parsePageUrl(dashboardTable.url);
    const findTabResult = await this.findTab(dashboardTable.url, dashboardTable.tab, request, dashboardTable.subtab, dashboardTable.tabId);

    if (!findTabResult) {
      return null;
    }

    const [page, tab, agentMapping] = findTabResult;

    if (!page || !tab) {
      return null;
    }

    let title = page.title + ': ' + tab.title;
    if (itemId) {
      const item = await getDataSource()
        .getRepository(ObjectItem)
        .findOne({
          where: {
            item_id: itemId,
          },
        });
      if (item) {
        title = `${item.label} : ${page.title} : ${tab.title}`;
      }
    }

    return {
      width: dashboardItem.width,
      height: dashboardItem.height,
      x: dashboardItem.x,
      y: dashboardItem.y,
      dashboard_item_id: dashboardItem.dashboard_item_id,
      url: dashboardTable.url,
      label: title,
      tab: dashboardTable.tab,
      subtab: dashboardTable.subtab,
      tabId: dashboardTable.tabId,
      id: dashboardTable.id,
      type: 'capacity_table'
    } as DashboardTable | null;
  }

  static async getCustomGraph(
    dashboardItem: DashboardItem,
    request: Request
  ): Promise<[Partial<DashboardGraphType> | null, boolean]> {
    const customDashboardGraph = await getDataSource().getRepository(DashboardCustomGraph).findOne({
      where: {
        dashboard_item_id: dashboardItem.dashboard_item_id,
      }, relations: {
        _metrics: true,
      }
    });
    if (!customDashboardGraph) {
      return [null, false];
    }

    const items = await ItemGroupWrapper.getItems(customDashboardGraph.item_group_id, 'dashboard_graph', true);
    const igMetrics = await ItemGroupWrapper.getMetrics(customDashboardGraph.item_group_id, undefined, items);

    const metrics: Metric[] = [];
    for (const metric of customDashboardGraph._metrics) {
      const metricInfo = igMetrics.find(m => m.metric === metric.metric);
      if (metricInfo) {
        metrics.push({
          ...metricInfo,
          metric: metric.metric,
          stacked: metric.stacked,
          type: metric.type as ChartType,
          order: metric.order,
          aggregate: metric.aggregation as MetricAggregate,
          color: metric.color
        });
      }
    }

    // root subsystem
    const [_class, hwType, subsystem] = await ItemGroupWrapper.getTechnology(customDashboardGraph.item_group_id, 'dashboard_graph');
    const rootSubsystem = findRootSubsystem(_class, hwType);
    let rootSubsystemDefinition: Subsystem | null = null;
    if (subsystem !== rootSubsystem) {
      rootSubsystemDefinition = rootSubsystem ? await getDataSource().getRepository(Subsystem).findOneBy({
        subsystem: rootSubsystem,
        hw_type: hwType
      }) : null;
    }

    return [{
      uuids: items.map(i => i.item_id),
      graphLabel: customDashboardGraph.label,
      //type: 'custom_graph',
      type: customDashboardGraph.per_item ? 'custom_graph_per_item' : 'custom_graph',
      metrics: metrics,
      width: dashboardItem.width,
      height: dashboardItem.height,
      x: dashboardItem.x,
      y: dashboardItem.y,
      url: dashboardItem.options?.url,
      dashboard_item_id: dashboardItem.dashboard_item_id,
      parent: rootSubsystemDefinition ? {
        label: rootSubsystemDefinition.label,
        subsystem: rootSubsystemDefinition.subsystem,
      } : undefined,
      interval: customDashboardGraph.interval as GraphInterval,
      labels: customDashboardGraph.per_item ? items.map(i => i.label) : undefined
    }, customDashboardGraph.per_item];
  }

  static async getGraph(
    dashboardItem: Partial<DashboardItem>,
    request: Request,
    full: boolean = false,
    checkLicense: boolean = true,
    dashboardGraph?: Partial<DashboardPageItem> | null
  ): Promise<Partial<DashboardGraphType> | null> {

    dashboardGraph = !dashboardGraph ? await getDataSource().getRepository(DashboardPageItem).findOneBy({
      dashboard_item_id: dashboardItem.dashboard_item_id,
    }) : dashboardGraph;

    if (!dashboardGraph) {
      return null;
    }

    if (dashboardGraph?.url?.includes('custom_group')) {
      const url = dashboardGraph.url.split('/');

      const customGroupId = url[6];
      const customGroupData = await this.findInCustomGroup(customGroupId, dashboardGraph.tab, checkLicense, dashboardGraph.tabId);
      if (!customGroupData) {
        return null;
      }

      if (!full) {
        return customGroupData;
      } else {
        return {
          ...customGroupData,
          width: dashboardItem.width,
          height: dashboardItem.height,
          interval: dashboardGraph.interval,
          url: dashboardGraph.url,
          x: dashboardItem.x,
          y: dashboardItem.y,
          dashboard_item_id: dashboardGraph.dashboard_item_id,
          tab: dashboardGraph.tab,
          type: 'graph'
        };
      }

    } else if (dashboardGraph.url.includes('sgroup') && !dashboardGraph.url.includes('resgroup')) {
      const url = dashboardGraph.url.split('?item_id=');
      const itemId = url[1];

      // TODO tabId support for storage groups
      const storageGroupData = await this.findInStorageGroup(itemId, dashboardGraph.tab, request);
      if (!storageGroupData) {
        return null;
      }

      if (!full) {
        return storageGroupData;
      } else {
        return {
          ...storageGroupData,
          width: dashboardItem.width,
          height: dashboardItem.height,
          interval: dashboardGraph.interval,
          url: dashboardGraph.url,
          x: dashboardItem.x,
          y: dashboardItem.y,
          dashboard_item_id: dashboardGraph.dashboard_item_id,
          tab: dashboardGraph.tab,
          type: 'graph'
        };
      }

    } else {

      const pageData = await this.findGraphInPage(dashboardGraph.url, dashboardGraph.tab, request, dashboardGraph.interval, dashboardGraph.subtab, dashboardGraph.tabId);
      if (!pageData) {
        return null;
      }

      if (!full) {
        return pageData;
      } else {
        return {
          ...pageData,
          width: dashboardItem.width,
          height: dashboardItem.height,
          interval: dashboardGraph.interval,
          url: dashboardGraph.url,
          x: dashboardItem.x,
          y: dashboardItem.y,
          dashboard_item_id: dashboardGraph.dashboard_item_id,
          tab: dashboardGraph.tab,
          subtab: dashboardGraph.subtab ?? undefined,
          tabId: dashboardGraph.tabId ?? undefined,
          type: 'graph'
        };
      }
    }
  }

  private static async findInCustomGroup(customGroupId: string, tabLabel: string, checkLicense: boolean = true, tabId?: string): Promise<Partial<DashboardGraphType>> {
    const customGroup = await CustomGroupWrapper.getCustomGroup(customGroupId);

    if (!customGroup) {
      return null;
    }

    const customGroupInfo = await CustomGroupWrapper.getInfoAndParent(customGroup);

    let isFree: boolean = false;
    let licensedTechnologies: string[] = undefined;
    if (checkLicense) {
      isFree = true;
      if (customGroupInfo.isClassDefined && customGroup.class == 'virtualization') {
        // virtualization cross-platform
        licensedTechnologies = await License.getTechnologies();
      } else {
        isFree = customGroupInfo.isClassDefined
          ? !(await License.checkTechnology(customGroup.class))
          : !(await License.checkTechnology(customGroup.hw_type));
      }
    }

    let metrics = await CustomGroupWrapper.getMetrics(customGroup.custom_group_id);

    for (const metric of metrics) {
      if (metric.label === tabLabel || `cg-${metric.metric}` === tabId) {
        let items = await CustomGroupWrapper.getItems(
          customGroupId,
          customGroup.class == ClassKey.VIRTUALIZATION && !customGroup.hw_type
        );
        const tab = await CustomGroupWrapper.genTab(
          items,
          metric,
          customGroupInfo.parentType || undefined,
          customGroupInfo.subsystemLabel,
          isFree,
          undefined,
          undefined,
          licensedTechnologies,
          undefined, // let genTab auto-detect overrideInterval
          customGroup.hw_type,
          customGroup.subsystem
        );

        return {
          ...(tab.content[0] as FourGraphBox),
          graphLabel: 'Custom group : ' + customGroup.label + ' : ' + metric.label,
          type: 'graph'
        };
      }
    }

    if (!tabId && this.TAB_MIGRATED[customGroup.hw_type]?.[customGroup.subsystem]?.find((tab) => (tab.tab === tabLabel && !tab.subTab))) {
      // Tab has been migrated
      const newTabId = this.TAB_MIGRATED[customGroup.hw_type][customGroup.subsystem].find((tab) => (tab.tab === tabLabel && !tab.subTab)).newTabId;
      return await this.findInCustomGroup(customGroupId, tabLabel, checkLicense, newTabId);
    }
  }

  private static async findInStorageGroup(storageGroupId: string, tabLabel: string, request: Request): Promise<Partial<DashboardGraphType>> {
    const sgroup = await getDataSource().getRepository(StorageGroup).findOneBy({
      storage_group_id: storageGroupId,
    });

    if (!sgroup) {
      return null;
    }

    const sgroupPage = await new StorTotalPage(storageGroupId, request).getPage();
    const tab = sgroupPage.tabs.find((tab) => tab.title === tabLabel);
    if (!tab) {
      return null;
    }

    return {
      ...(tab.content.find((con) => con.type === 'FourGraphBox') as FourGraphBox),
      type: 'graph',
      graphLabel: 'Storage Group : ' + sgroup.label + ' : ' + tabLabel,
    };
  }

  private static async findTab(url: string, tabLabel: string, request: Request, subTabLabel?: string, tabId?: string): Promise<[Page, Tab, AgentMapping]> {
    const { type, itemId, hwType } = this.parsePageUrl(url);

    const menuHandler = new MenuHandler(hwType, request);

    let page: Page;
    try {
      page = await menuHandler.getPage(type, itemId);
    } catch (e) {
      console.error('[DashboardWrapper] Error getting page', e);
      return null;
    }

    if (!page || !page.tabs || page.tabs.length === 0) {
      return null;
    }

    // check mapped agent tabs
    const agentMapping = itemId ? await getDataSource().getRepository(AgentMapping).findOneBy({
      item_id: itemId
    }) : null;
    if (agentMapping) {
      try {
        const linuxMenuHandler = new MenuHandler('linux', request);
        const linuxPage = await linuxMenuHandler.getPage('server', agentMapping.agent_id);
        if (linuxPage && linuxPage.tabs.length) {
          page.tabs = mergeAgentTabs(page.tabs, linuxPage.tabs);
        }
      } catch (e) {
        console.error('[DashboardWrapper] Error merging agent tabs', e);
      }
    }

    let tab: Tab;
    for (let tabIndex in page.tabs) {
      if (tabId) {
        if (page.tabs[tabIndex].tabId === tabId) {
          tab = page.tabs[tabIndex];
          break;
        }
        const subTab = page.tabs[tabIndex].subTabs?.find((subTab) => subTab.tabId === tabId);
        if (subTab) {
          tab = subTab;
          tab.title = `${page.tabs[tabIndex].title} : ${tab.title}`;
          break;
        }
      } else {
        if (page.tabs[tabIndex].title === tabLabel) {
          if (!subTabLabel && !page.tabs[tabIndex].subTabs) {
            tab = page.tabs[tabIndex];
            break;
          } else if (subTabLabel) {
            const subTab = page.tabs[tabIndex].subTabs?.find((subTab) => subTab.title === subTabLabel);
            if (subTab) {
              tab = subTab;
              tab.title = `${page.tabs[tabIndex].title} : ${tab.title}`;
              break;
            }
          }
        }
      }
    }

    return [page, tab, agentMapping];
  }

  private static async findRootParent(item: ObjectItem): Promise<ObjectItem> {
    if (!item.parents || item.parents.length === 0) {
      return null;
    }
    const rootParent = item.parents.find(rel => rel._parent?.subsystem === 'device' || rel._parent?.subsystem === rootSubsystems[item.hw_type]);
    return rootParent ? rootParent._parent : null;
  }

  private static prettyName(name: string, itemLabel?: string): string {
    return name.replace(itemLabel, "").replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase()); // capitalize first letter of each word
  }

  private static async handleGraphLabel(type: string, itemId: string, hwType: string, pageTitle: string, tabTitle: string, subTabLabel: string, interval: GraphInterval): Promise<string> {
    let label = pageTitle + ': ' + tabTitle + ' - ' + interval;

    if (!itemId && hwType) {
      if (['storage', 'san', 'lan'].includes(hwType)) {
        label = hwType.charAt(0).toUpperCase() + hwType.slice(1) + ' : ' + label;
      } else {
        const hwTypeEntity = await getDataSource().getRepository(HwType).findOneBy([
          { hw_type: hwType }
        ]);
        if (hwTypeEntity) {
          label = hwTypeEntity.label + ' : ' + label;
        }
      }
    }

    if (itemId) {
      const item = await getDataSource()
        .getRepository(ObjectItem)
        .findOne({
          where: {
            item_id: itemId,
          },
          relations: {
            hw_type_entity: true,
            parents: {
              _parent: true,
            },
          },
        });
      if (!item) {
        return;
      }

      const rootParent = await this.findRootParent(item);
      let preLabel: string;
      if (rootParent) {
        preLabel = rootParent.label;
      } else if (item.hw_type_entity.class === 'storage') {
        preLabel = "Storage";
      }
      label = `${preLabel ? preLabel + ' : ' : ''}${item.label} : ${pageTitle ? this.prettyName(pageTitle, item.label) + " : " : ''}${subTabLabel ? this.prettyName(subTabLabel) : this.prettyName(tabTitle)} - ${interval}`;
    }

    return label;
  }

  private static async findGraphInPage(url: string, tabLabel: string, request: Request, interval: GraphInterval, subTabLabel?: string, tabId?: string): Promise<Partial<DashboardGraphType>> {
    const { type, itemId, hwType } = this.parsePageUrl(url);
    const found = await this.findTab(url, tabLabel, request, subTabLabel, tabId);
    if (!found) {
      console.error('[DashboardWrapper] Page ' + url[6] + ' no tab found');
      return null;
    }
    const [page, tab, agentMapping] = found;

    if (tab) {
      let box: FourGraphBox = tab.content?.find((box) => box.type === 'FourGraphBox') as FourGraphBox;

      if (!box) {
        console.error('[DashboardWrapper] Page ' + url[6] + ' no graph found');
        return null;
      }

      return {
        ...box,
        type: 'graph',
        graphLabel: await this.handleGraphLabel(type, itemId, hwType, page.title, tab.title, subTabLabel, interval)
      };

    } else {
      // check if tab has been migrated
      if (!tabId) {
        const cTypes = [
          { hwType: hwType, type: type },
          { hwType: 'linux', type: 'server', check: true }
        ]
        for (const cType of cTypes) {
          if (cType.check && !agentMapping) {
            continue; // skip if agent mapping is not present
          }

          const migratedTabs = [...(this.TAB_MIGRATED[cType.hwType]?.[cType.type] ?? []), ...(this.TAB_MOVED[cType.hwType]?.[cType.type] ?? [])];
          if (!tabId && migratedTabs.find((tab) => (tab.tab === tabLabel && !tab.subTab) || (tab.tab === tabLabel && tab.subTab === subTabLabel))) {
            const newTabId = migratedTabs.find((tab) => (tab.tab === tabLabel && !tab.subTab))?.newTabId;
            if (newTabId) {
              return await this.findGraphInPage(url, tabLabel, request, interval, subTabLabel, newTabId);
            }
          }
        }
      }

      console.error('[DashboardWrapper] Page ' + url[6] + ' no tab found');
      return null;
    }
  }

  public static parsePageUrl(pageUrl: string): { type: string, itemId: string, hwType: string } {
    let itemId: string, hwType: string, type: string;

    let start = 0;
    const url = pageUrl.split('/');
    if (url[0] === '') {
      start = 1;
    }
    hwType = url[4 + start];
    if (url[5 + start].includes('?item_id=')) {
      const item_split = url[5 + start].split('?item_id=');
      itemId = item_split[1];
      type = item_split[0];
    } else {
      type = url[5 + start];
    }

    return {
      type,
      itemId,
      hwType
    }
  }

  public static TAB_MIGRATED: { [hwType: string]: { [subsystem: string]: IChangeDashboardTab[] } } = {
    vmware: {
      vm: [
        { tab: 'CPU', newTabId: 'cpu-cores' },
        { tab: 'CPU %', newTabId: 'cpu-percent' },
        { tab: 'CPU Hz', newTabId: 'cpu-hz' },
        { tab: 'Memory', newTabId: 'memory' },
        { tab: 'Disk', newTabId: 'disk' },
        { tab: 'IO', newTabId: 'datastore-io' },
        { tab: 'LAN', newTabId: 'lan' },
        { tab: 'Swap', newTabId: 'swap' },
        { tab: 'Comp', newTabId: 'comp' },
        { tab: 'CPU Ready', newTabId: 'cpu-ready' },
        { tab: 'CPU Co-Stop', newTabId: 'cpu-co-stop' },
        { tab: 'CPU Co-Stop %', newTabId: 'cpu-co-stop-percent' },
        { tab: 'vMotion', newTabId: 'vmotion' },
        { tab: 'Space Provisioned', newTabId: 'space-provisioned' },
        { tab: 'Space Used', newTabId: 'space-used' },
        { tab: 'Snapshots Size', newTabId: 'snapshots-size' }
      ],
      datastore: [
        { tab: 'Space', newTabId: 'capacity' },
        { tab: 'Used Space %', newTabId: 'capacity-used-percent' },
      ]
    },
    power: {
      vm: [
        { tab: 'CPU', newTabId: 'cpu-cores' },
        { tab: 'CPU Peak', newTabId: 'cpu-cores-peak' },
        { tab: 'CPU %', newTabId: 'cpu-percent' },
        { tab: 'LPM', newTabId: 'lpm' }
      ]
    },
    linux: {
      server: [
        { tab: 'CPU Core', newTabId: 'os-cpu-cores' },
        { tab: 'CPU OS', newTabId: 'os-cpu' },
        { tab: 'CPU Queue', newTabId: 'os-cpu-queue' },
        { tab: 'Memory OS', newTabId: 'os-memory' },
        { tab: 'Job', subTab: 'CPU %', newTabId: 'os-job-cpu' },
        { tab: 'Job', subTab: 'CPU', newTabId: 'os-job-cpu' },
        { tab: 'Job', subTab: 'Memory', newTabId: 'os-job-memory' },
        { tab: 'Paging 1', newTabId: 'os-paging1' },
        { tab: 'Paging 2', newTabId: 'os-paging2' },
        { tab: 'IO', newTabId: 'os-disk-io' },
        { tab: 'Data', newTabId: 'os-disk-data' },
        { tab: 'Latency', newTabId: 'os-disk-latency' },
        { tab: 'SAN', newTabId: 'os-san' },
        { tab: 'SAN Frames', newTabId: 'os-san-frames' },
        { tab: 'SAN Latency', newTabId: 'os-san-latency' },
        { tab: 'SAN Error', newTabId: 'os-san-error' },
        { tab: 'SAN Power', newTabId: 'os-san-power' },
        { tab: 'LAN', newTabId: 'os-lan' },
        { tab: 'LAN Error', newTabId: 'os-lan-error' },
        { tab: 'SEA', newTabId: 'os-sea' },
        { tab: 'AME', newTabId: 'os-ame' },
        { tab: 'WLM-CPU', newTabId: 'os-wlm-cpu' },
        { tab: 'WLM-MEM', newTabId: 'os-wlm-mem' },
        { tab: 'WLM-DKIO', newTabId: 'os-wlm-dkio' },
        { tab: 'FS', subTab: 'Total', newTabId: 'os-fs-total' },
        { tab: 'FS', subTab: 'Used', newTabId: 'os-fs-used' },
        { tab: 'FS', subTab: 'Available', newTabId: 'os-fs-available' },
        { tab: 'FS', subTab: 'Usage %', newTabId: 'os-fs-usage' }
      ]
    }
  }

  /**
   * Tabs moved under a parent tab as subtabs: dashboard items saved before the move keep the
   * old tab label and are redirected to the subtab by tabId at runtime only. Kept apart from
   * TAB_MIGRATED, which the 1.9 migration ChangePowerVmwareLinuxTabs replays on upgrade and
   * which rewrites Grafana panels without checking their page URL - generic labels like
   * 'Capacity' would get a swiz tabId on panels of other hw_types.
   */
  public static TAB_MOVED: { [hwType: string]: { [subsystem: string]: IChangeDashboardTab[] } } = {
    swiz: {
      // Totals capacity tabs grouped into Capacity / Data Reduction subtabs, see StorDevicetotalPage
      device: [
        { tab: 'Capacity', newTabId: 'storage-device-capacity-total' },
        { tab: 'Capacity used %', newTabId: 'storage-device-capacity-used-percent' },
        { tab: 'Logical Capacity', newTabId: 'storage-device-capacity-logical' },
        { tab: 'Logical Used %', newTabId: 'storage-device-capacity-logical-used-percent' },
        { tab: 'Logical Provisioned', newTabId: 'storage-device-capacity-logical-provisioned' },
        { tab: 'Logical Overprovisioned', newTabId: 'storage-device-capacity-logical-overprovisioned' },
        { tab: 'Capacity Overallocation', newTabId: 'storage-device-capacity-overallocation' },
        { tab: 'SW Compression Ratio', newTabId: 'storage-device-data_reduction-sw-compression-ratio' },
        { tab: 'SW Compression Savings', newTabId: 'storage-device-data_reduction-sw-compression-saving' },
        { tab: 'HW Compression Ratio', newTabId: 'storage-device-data_reduction-hw-compression-ratio' },
        { tab: 'HW Compression Savings', newTabId: 'storage-device-data_reduction-hw-compression-saving' },
        { tab: 'Deduplication', newTabId: 'storage-device-data_reduction-dedupe-ratio' },
        { tab: 'Deduplication %', newTabId: 'storage-device-data_reduction-dedupe-saving-percent' },
        { tab: 'Thin Provisioning', newTabId: 'storage-device-data_reduction-thin-saving' },
        { tab: 'Total Savings', newTabId: 'storage-device-data_reduction-total-saving' },
      ]
    }
  }
}
