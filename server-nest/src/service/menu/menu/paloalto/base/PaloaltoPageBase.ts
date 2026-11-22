import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { Page, Tab, TextBox } from '@dto/pageResponse.dto';
import { StatusType } from '@entity/healthStatus.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { Lan } from '@xormon/service/metrics/Classes';
import { ConfigurationTable, ParentColumnSpec } from '../../ConfigurationTable';
import { HealthStatus } from '../../HealthStatus';
import { LanSimplePage } from '../../Lan';

export type PaloaltoSection = {
  subsystem: string;
  title: string;
  itemLabel: string;
  parentSubsystems?: ParentColumnSpec[];
};

export const PALOALTO_SECTIONS: PaloaltoSection[] = [
  { subsystem: 'device', title: 'System', itemLabel: 'Firewall' },
  {
    subsystem: 'vsys',
    title: 'VSYS',
    itemLabel: 'Virtual System',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }],
  },
  {
    subsystem: 'physical',
    title: 'Ethernet',
    itemLabel: 'Ethernet Interface',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'],
  },
  {
    subsystem: 'portchannel',
    title: 'Aggregate Ethernet',
    itemLabel: 'Aggregate Interface',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'],
  },
  {
    subsystem: 'vlan',
    title: 'VLAN',
    itemLabel: 'VLAN Interface',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'],
  },
  {
    subsystem: 'tunnel',
    title: 'Tunnel',
    itemLabel: 'Tunnel Interface',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'],
  },
  {
    subsystem: 'vpntunnel',
    title: 'VPN',
    itemLabel: 'VPN Tunnel',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'],
  },
  {
    subsystem: 'hamember',
    title: 'HA',
    itemLabel: 'HA Member',
    parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }],
  },
  { subsystem: 'routingpeer', title: 'Routing Peers', itemLabel: 'Routing Peer', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'] },
  { subsystem: 'natpool', title: 'NAT Pools', itemLabel: 'NAT Pool', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'] },
  { subsystem: 'gpgateway', title: 'GlobalProtect', itemLabel: 'Gateway', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }] },
  { subsystem: 'sensor', title: 'Sensors', itemLabel: 'Sensor', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }] },
  { subsystem: 'dataplane', title: 'Processing Units', itemLabel: 'Processing Unit', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }] },
  { subsystem: 'license', title: 'Licenses', itemLabel: 'License', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }] },
  { subsystem: 'certificate', title: 'Certificates', itemLabel: 'Certificate', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }] },
  { subsystem: 'policy', title: 'Policies', itemLabel: 'Policy', parentSubsystems: [{ subsystem: 'device', label: 'Firewall' }, 'vsys'] },
];

export abstract class PaloaltoBasePage extends LanSimplePage {
  protected groupedDomainTabs(
    tabsBySubsystem: Map<string, Tab>,
    prefix: string,
  ): Tab[] {
    const groups: Array<{ title: string; subsystems: string[]; keepSubTabs?: boolean }> = [
      { title: 'System', subsystems: ['device'] },
      { title: 'Network', subsystems: ['vsys', 'physical', 'portchannel', 'vlan', 'tunnel', 'routingpeer', 'natpool'] },
      { title: 'VPN', subsystems: ['vpntunnel', 'gpgateway'] },
      { title: 'HA', subsystems: ['hamember'] },
      { title: 'Security', subsystems: ['policy'] },
      { title: 'Platform', subsystems: prefix === 'configuration' ? ['sensor', 'dataplane'] : ['sensor', 'dataplane', 'license', 'certificate'] },
      ...(prefix === 'configuration'
        ? [{ title: 'Assets', subsystems: ['license', 'certificate'], keepSubTabs: true }]
        : []),
    ];

    return groups.flatMap(group => {
      const domainTabs = group.subsystems
        .map(subsystem => tabsBySubsystem.get(subsystem))
        .filter((tab): tab is Tab => Boolean(tab));
      if (!domainTabs.length) return [];
      if (domainTabs.length === 1 && !group.keepSubTabs) {
        return [{
          ...domainTabs[0],
          title: group.title,
          tabId: `paloalto-${prefix}-${group.title.toLowerCase()}`,
        }];
      }
      return [{
        title: group.title,
        tabId: `paloalto-${prefix}-${group.title.toLowerCase()}`,
        content: [],
        subTabs: domainTabs.map(tab => ({
          title: tab.title,
          tabId: tab.tabId,
          content: tab.content,
        })),
      }];
    });
  }

  protected propertyMap(item: ObjectItem): Record<string, string> {
    return Object.fromEntries(
      (item.properties || []).map(property => [property.property_name, property.property_value || ''])
    );
  }

  protected async loadScope(subsystem?: string): Promise<ObjectItem[]> {
    if (!this.itemId) {
      return this.objectItemsRepository.find({
        where: {
          hw_type: HwTypeKey.PALOALTO,
          subsystem,
        },
        order: { label: 'ASC' },
      });
    }

    const selected = await this.objectItemsRepository.findOneBy({
      item_id: this.itemId,
      hw_type: HwTypeKey.PALOALTO,
    });
    if (!selected) {
      return [];
    }

    if (selected.subsystem !== 'device') {
      return !subsystem || selected.subsystem === subsystem ? [selected] : [];
    }

    const relations = await this.itemRelationsRepository.find({
      relations: { _child: true },
      where: {
        parent: selected.item_id,
        _child: {
          hw_type: HwTypeKey.PALOALTO,
          subsystem,
        },
      },
    });
    const children = relations.map(relation => relation._child).filter((item): item is ObjectItem => Boolean(item));

    const items = !subsystem || subsystem === 'device' ? [selected, ...children] : children;
    const uniqueItems = new Map<string, ObjectItem>();
    for (const item of items) {
      uniqueItems.set(item.item_id, item);
    }
    return Array.from(uniqueItems.values()).sort((a, b) =>
      a.label.localeCompare(b.label, undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }

  protected configurationKeys(subsystem: string): string[] {
    const technology = Lan.technology[HwTypeKey.PALOALTO] as any;
    return Object.keys(technology?.subsystems?.[subsystem]?.configuration ?? {});
  }

  protected async configurationTab(section: PaloaltoSection, items: ObjectItem[]): Promise<Tab | undefined> {
    if (!items.length) {
      return undefined;
    }

    // When VSYS is shown as a linked parent, omit the duplicate configuration property.
    // Policy names are already shown in the item column.
    const policy = section.subsystem === 'policy';
    const hasVsysParent = section.parentSubsystems?.some(parent =>
      (typeof parent === 'string' ? parent : parent.subsystem) === 'vsys'
    );
    const table = new ConfigurationTable(
      items.map(item => item.item_id),
      this.configurationKeys(section.subsystem).filter(key =>
        !(hasVsysParent && key === 'vsys') && !(policy && key === 'name')
      ),
      section.parentSubsystems
    )
      .setAcl(this.request)
      .setGroup(this.group_id);
    table.setItemLabel(section.itemLabel);
    table.setFilterEmpty();
    if (policy) table.disableItemUrl();

    return {
      title: section.title,
      tabId: `paloalto-configuration-${section.subsystem}`,
      content: [await table.generate()],
    };
  }

  protected async healthTab(section: PaloaltoSection, items: ObjectItem[]): Promise<Tab | undefined> {
    if (!items.length) {
      return undefined;
    }

    const table = await new HealthStatus().setAcl(this.request).getStatusByIds(
      items.map(item => item.item_id),
      section.itemLabel,
      [StatusType.HEALTH, StatusType.DATA]
    );

    return {
      title: section.title,
      tabId: `paloalto-health-${section.subsystem}`,
      content: [table],
    };
  }

  protected emptyPage(title: string, text: string): Page {
    return new Page(title, [
      {
        title: 'Overview',
        tabId: 'paloalto-empty',
        content: [
          {
            type: BOX_TYPE.TextBox,
            styleClass: TEXT_STYLE_CLASS.h3,
            text,
          } as TextBox,
        ],
      },
    ]);
  }
}
