import { Page, Tab } from '@dto/pageResponse.dto';
import { StatusType } from '@entity/healthStatus.entity';
import { HealthStatusTimeLineTabFactory } from '../../HealthStatusTimelineBuilder';
import { PaloaltoBasePage, PALOALTO_SECTIONS } from '../base/PaloaltoPageBase';

export class PaloaltoConfigurationPage extends PaloaltoBasePage {
  async getPage(): Promise<Page> {
    const items = await this.loadScope();
    const tabsBySubsystem = new Map<string, Tab>();

    for (const section of PALOALTO_SECTIONS) {
      const tab = await this.configurationTab(
        section,
        items.filter(item => item.subsystem === section.subsystem)
      );
      if (tab) tabsBySubsystem.set(section.subsystem, tab);
    }

    const tabs = this.groupedDomainTabs(tabsBySubsystem, 'configuration');

    this.page = tabs.length
      ? new Page('Configuration', tabs)
      : this.emptyPage('Configuration', 'No Palo Alto configuration objects were found.');
    return this.page;
  }
}

export class PaloaltoHealthstatusPage extends PaloaltoBasePage {
  async getPage(): Promise<Page> {
    const items = await this.loadScope();
    const tabsBySubsystem = new Map<string, Tab>();

    for (const section of PALOALTO_SECTIONS) {
      const tab = await this.healthTab(
        section,
        items.filter(item => item.subsystem === section.subsystem)
      );
      if (tab) tabsBySubsystem.set(section.subsystem, tab);
    }

    const tabs = this.groupedDomainTabs(tabsBySubsystem, 'health');

    if (items.length) {
      const range = this.customStartEnd;
      const itemIds = items.map(item => item.item_id);
      const deviceIds = items.filter(item => item.subsystem === 'device').map(item => item.item_id);
      const historyTabs = [
        await HealthStatusTimeLineTabFactory.createForSingleType(
          itemIds,
          StatusType.HEALTH,
          'Health',
          range?.start,
          range?.end,
          undefined,
          true,
          false,
          range?.timezone
        ),
        await HealthStatusTimeLineTabFactory.createForSingleType(
          itemIds,
          StatusType.DATA,
          'Data',
          range?.start,
          range?.end,
          undefined,
          true,
          false,
          range?.timezone
        ),
      ];
      if (deviceIds.length) {
        historyTabs.push(
          await HealthStatusTimeLineTabFactory.createForSingleType(
            deviceIds,
            StatusType.CONNECTION,
            'Connection',
            range?.start,
            range?.end,
            undefined,
            true,
            false,
            range?.timezone
          )
        );
      }
      tabs.push({
        title: 'History',
        tabId: 'paloalto-health-history',
        content: [],
        subTabs: historyTabs,
      });
    }

    this.page = tabs.length
      ? new Page('Health Status', tabs)
      : this.emptyPage('Health Status', 'No Palo Alto health-status objects were found.');
    return this.page;
  }
}
