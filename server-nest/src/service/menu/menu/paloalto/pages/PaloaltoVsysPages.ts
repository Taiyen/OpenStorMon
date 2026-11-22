import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { Page, FourGraphBox, SubTab, Tab } from '@dto/pageResponse.dto';
import { StatusType } from '@entity/healthStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Lan } from '@xormon/service/metrics/Classes';
import { HealthStatus } from '../../HealthStatus';
import { Table } from '../../Table';
import { URL } from '../../URL';
import { In } from 'typeorm';
import { PaloaltoInventoryPage } from './PaloaltoInventoryPages';
import { PALOALTO_SECTIONS } from '../base/PaloaltoPageBase';

export class PaloaltoVsysPage extends PaloaltoInventoryPage {
  protected readonly section = PALOALTO_SECTIONS.find(section => section.subsystem === 'vsys')!;
  protected readonly sectionTitle?: string;

  private trafficGraph(): FourGraphBox | undefined {
    const definition = (Lan.technology[HwTypeKey.PALOALTO] as any)?.subsystems?.vsys?.single?.bits_data;
    if (!definition?.metrics?.length) return undefined;
    return {
      type: BOX_TYPE.FourGraphBox,
      graphLabel: 'Interface Data [b/s]',
      metrics: definition.metrics,
      uuids: [this.itemId],
      aggregated: false,
      skipNull: true,
    } as FourGraphBox;
  }

  private operationalSummaryTable(interfaces: ObjectItem[], vpnTunnels: ObjectItem[]): ReturnType<Table['generateBox']> {
    const interfaceUp = interfaces.filter(item =>
      (this.propertyMap(item).operational_status || '').toLowerCase() === 'up'
    ).length;
    const vpnUp = vpnTunnels.filter(item => {
      const status = (this.propertyMap(item).tunnel_status || '').toLowerCase();
      return status === 'up' || status === 'active' || status === 'established';
    }).length;
    const table = new Table()
      .addHeader({ value: 'Object type' })
      .addHeader({ value: 'Total', number: true })
      .addHeader({ value: 'Up', number: true })
      .addHeader({ value: 'Down / other', number: true });
    table.addRow([
      { order: 0, value: 'Interfaces' },
      { order: 1, value: interfaces.length },
      { order: 2, value: interfaceUp },
      { order: 3, value: interfaces.length - interfaceUp },
    ]);
    table.addRow([
      { order: 0, value: 'VPN tunnels' },
      { order: 1, value: vpnTunnels.length },
      { order: 2, value: vpnUp },
      { order: 3, value: vpnTunnels.length - vpnUp },
    ]);
    table.setStretch();
    return table.generateBox();
  }

  private assignmentSummaryTable(interfaces: ObjectItem[]): ReturnType<Table['generateBox']> {
    const zones = new Set(interfaces.map(item => this.propertyMap(item).zone).filter(Boolean));
    const virtualRouters = new Set(interfaces.map(item => this.propertyMap(item).virtual_router).filter(Boolean));
    const assignedZones = interfaces.filter(item => Boolean(this.propertyMap(item).zone)).length;
    const assignedRouters = interfaces.filter(item => Boolean(this.propertyMap(item).virtual_router)).length;

    const table = new Table()
      .addHeader({ value: 'Configuration' })
      .addHeader({ value: 'Objects', number: true })
      .addHeader({ value: 'Assigned interfaces', number: true })
      .addHeader({ value: 'Unassigned interfaces', number: true });
    table.addRow([
      { order: 0, value: 'Zones' },
      { order: 1, value: zones.size },
      { order: 2, value: assignedZones },
      { order: 3, value: interfaces.length - assignedZones },
    ]);
    table.addRow([
      { order: 0, value: 'Virtual routers' },
      { order: 1, value: virtualRouters.size },
      { order: 2, value: assignedRouters },
      { order: 3, value: interfaces.length - assignedRouters },
    ]);
    table.setStretch();
    return table.generateBox();
  }

  private assignmentTable(
    items: ObjectItem[],
    property: 'zone' | 'virtual_router',
    label: string,
  ): ReturnType<Table['generateBox']> {
    const assignments = new Map<string, ObjectItem[]>();
    for (const item of items) {
      const value = this.propertyMap(item)[property];
      if (!value) continue;
      const assigned = assignments.get(value) || [];
      assigned.push(item);
      assignments.set(value, assigned);
    }

    const table = new Table()
      .addHeader({ value: label })
      .addHeader({ value: 'Interfaces', newLines: true })
      .addHeader({ value: 'Total', number: true })
      .addHeader({ value: 'Up', number: true })
      .addHeader({ value: 'Down / other', number: true });
    for (const [name, assigned] of [...assignments.entries()].sort((a, b) =>
      a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' })
    )) {
      const sorted = [...assigned].sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
      );
      const up = sorted.filter(item =>
        (this.propertyMap(item).operational_status || '').toLowerCase() === 'up'
      ).length;
      table.addRow([
        { order: 0, value: name },
        {
          order: 1,
          value: sorted.map(item => item.label),
          url: sorted.map(item => URL.generate(item.hw_type, item.subsystem, item.item_id, undefined, undefined, this.group_id)),
        },
        { order: 2, value: sorted.length },
        { order: 3, value: up },
        { order: 4, value: sorted.length - up },
      ]);
    }
    table.setStretch();
    return table.generateBox();
  }

  async getPage(): Promise<Page> {
    if (!this.itemId) return super.getPage();

    const vsysItems = await this.loadScope('vsys');
    if (!vsysItems.length) {
      this.page = this.emptyPage('Virtual System', 'No Palo Alto virtual system was found.');
      return this.page;
    }

    const interfaceSubsystems = ['physical', 'portchannel', 'vlan', 'tunnel'];
    const wants = (title: string): boolean => !this.sectionTitle || this.sectionTitle === title;
    const childSubsystems = ['Overview', 'Configuration'].includes(this.sectionTitle || '')
      ? [...interfaceSubsystems, 'vpntunnel']
      : ['Interfaces', 'Zones', 'Virtual Routers'].includes(this.sectionTitle)
        ? interfaceSubsystems
        : this.sectionTitle === 'VPN'
          ? ['vpntunnel']
          : undefined;
    let children: ObjectItem[] = [];
    if (this.sectionTitle !== 'Data') {
      children = await this.objectItemsRepository.find({
        where: {
          hw_type: HwTypeKey.PALOALTO,
          parents: { parent: this.itemId },
          ...(childSubsystems ? { subsystem: In(childSubsystems) } : {}),
        },
        relations: {
          properties: true,
          ...(wants('Health Status') ? { health_status: true } : {}),
        },
        order: { label: 'ASC' },
      });
      if (this.request) children = await ACLCheck.filterObjectItemsWithRequest(this.request, children);
    }

    const interfaces = children.filter(item => interfaceSubsystems.includes(item.subsystem));
    const vpnTunnels = children.filter(item => item.subsystem === 'vpntunnel');
    const tabs: Tab[] = [];
    if (this.sectionTitle === 'Overview') {
      tabs.push({
        title: 'Configuration',
        tabId: 'paloalto-vsys-summary-configuration',
        content: [this.operationalSummaryTable(interfaces, vpnTunnels), this.assignmentSummaryTable(interfaces)],
      });
    }

    if (wants('Configuration')) {
      const configuration = await this.configurationTab(this.section, vsysItems);
      tabs.push({
        title: 'Configuration',
        tabId: 'paloalto-vsys-configuration',
        content: [
          ...(configuration?.content || []),
          this.operationalSummaryTable(interfaces, vpnTunnels),
          this.assignmentSummaryTable(interfaces),
        ],
      });
    }

    if (wants('Data') || this.sectionTitle === 'Overview') {
      const trafficGraph = this.trafficGraph();
      if (trafficGraph) tabs.push({
        title: 'Data',
        tabId: 'paloalto-vsys-data',
        content: [trafficGraph],
      });
    }

    if (wants('Interfaces')) {
      const interfaceTabs: SubTab[] = [];
      for (const subsystem of interfaceSubsystems) {
        const section = PALOALTO_SECTIONS.find(candidate => candidate.subsystem === subsystem)!;
        const tab = await this.configurationTab(section, interfaces.filter(item => item.subsystem === subsystem));
        if (tab) {
          interfaceTabs.push({
            ...tab,
            title: section.title,
          });
        }
      }
      if (interfaceTabs.length) {
        tabs.push({
          title: 'Interfaces',
          tabId: 'paloalto-vsys-interfaces',
          content: [],
          subTabs: interfaceTabs,
        });
      }
    }

    if (wants('VPN') && vpnTunnels.length) {
      const vpnSection = PALOALTO_SECTIONS.find(candidate => candidate.subsystem === 'vpntunnel')!;
      const vpnConfiguration = await this.configurationTab(vpnSection, vpnTunnels);
      const vpnHealth = await this.healthTab(vpnSection, vpnTunnels);
      tabs.push({
        title: 'VPN',
        tabId: 'paloalto-vsys-vpn',
        content: [],
        subTabs: [
          ...(vpnConfiguration ? [{ ...vpnConfiguration, title: 'Configuration' }] : []),
          ...(vpnHealth ? [{ ...vpnHealth, title: 'Health Status' }] : []),
        ],
      });
    }

    const hasZones = wants('Zones') && interfaces.some(item => Boolean(this.propertyMap(item).zone));
    const hasVirtualRouters = wants('Virtual Routers') && interfaces.some(item => Boolean(this.propertyMap(item).virtual_router));
    if (hasZones) {
      tabs.push({
        title: 'Zones',
        tabId: 'paloalto-vsys-zones',
        content: [this.assignmentTable(interfaces, 'zone', 'Security Zone')],
      });
    }
    if (hasVirtualRouters) {
      tabs.push({
        title: 'Virtual Routers',
        tabId: 'paloalto-vsys-virtual-routers',
        content: [this.assignmentTable(interfaces, 'virtual_router', 'Virtual Router')],
      });
    }

    if (wants('Health Status')) {
      const healthItems = [...vsysItems, ...children];
      tabs.push({
        title: 'Health Status',
        tabId: 'paloalto-vsys-health',
        content: [await new HealthStatus().setAcl(this.request).getStatusByIds(
          healthItems.map(item => item.item_id),
          'Object',
          [StatusType.HEALTH, StatusType.DATA],
          { header: 'Type', cell: subsystem => Lan.technology[HwTypeKey.PALOALTO]?.subsystems?.[subsystem]?.label || subsystem },
        )],
      });
    }

    this.page = new Page(vsysItems[0].label, tabs);
    return this.page;
  }
}
