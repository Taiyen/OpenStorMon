import { HwTypeKey } from '@const/hwTypeKey.constants';
import { BOX_TYPE } from '@const/pageResponse.constants';
import { FourGraphBox, Page, Tab } from '@dto/pageResponse.dto';
import { Lan } from '@xormon/service/metrics/Classes';
import { PaloaltoBasePage, PALOALTO_SECTIONS } from '../base/PaloaltoPageBase';

export class PaloaltoHamemberPage extends PaloaltoBasePage {
  async getPage(): Promise<Page> {
    let members = await this.loadScope(this.section.subsystem);
    const title = members.length === 1 ? members[0].label : 'HA';
    if (!members.length) {
      this.page = this.emptyPage(title, 'No Palo Alto HA members were found.');
      return this.page;
    }

    const isMemberDetail = members.length === 1 && members[0].item_id === this.itemId;
    if (isMemberDetail) {
      const memberWithProperties = await this.objectItemsRepository.findOne({
        where: {
          item_id: members[0].item_id,
          hw_type: HwTypeKey.PALOALTO,
          subsystem: this.section.subsystem,
        },
        relations: { properties: true },
      });
      if (memberWithProperties) members = [memberWithProperties];
    }
    const isPeerDetail = isMemberDetail
      && this.propertyMap(members[0]).role.toLowerCase() === 'peer';

    const definitions = (Lan.technology[HwTypeKey.PALOALTO]?.subsystems?.hamember?.single || {}) as Record<string, any>;
    const graph = (metrics: any[]): FourGraphBox => ({
      type: BOX_TYPE.FourGraphBox,
      metrics,
      uuids: members.map(member => member.item_id),
      aggregated: false,
      skipNull: true,
    } as FourGraphBox);

    const tabs: Tab[] = [];
    for (const [key, sourceDefinition] of Object.entries(definitions)) {
      // Readiness and control-link counters exist only on the local member.
      if (isPeerDetail && (key === 'readiness' || key === 'control')) continue;
      const definition = isPeerDetail && key === 'failover'
        ? {
            ...sourceDefinition,
            subTabs: sourceDefinition.subTabs
              ?.map((subTab: any) => ({
                ...subTab,
                metrics: subTab.metrics.filter((metric: any) =>
                  metric.metric === 'ha_role_change_events'
                  || metric.metric === 'ha_role_changes_total'
                ),
              }))
              .filter((subTab: any) => subTab.metrics.length),
          }
        : sourceDefinition;
      if (definition.subTabs?.length) {
        tabs.push({
          title: definition.label || key,
          tabId: `paloalto-ha-${key}`,
          content: [],
          subTabs: definition.subTabs.map((subTab: any) => ({
            title: subTab.label,
            tabId: subTab.tabId || `paloalto-ha-${key}-${subTab.label}`,
            content: [graph(subTab.metrics)],
          })),
        });
      } else if (definition.metrics?.length) {
        tabs.push({
          title: definition.label || key,
          tabId: `paloalto-ha-${key}`,
          content: [graph(definition.metrics)],
        });
      }
    }
    this.page = tabs.length
      ? new Page(title, tabs)
      : this.emptyPage(title, 'No Palo Alto HA performance metrics were found.');
    return this.page;
  }

  private readonly section = PALOALTO_SECTIONS.find(section => section.subsystem === 'hamember')!;
}
