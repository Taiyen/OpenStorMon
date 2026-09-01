import { VeeamBRPage } from '../../base/VeeamBRPage';
import { Box, Tab, TextBox, TableBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TABLE_STYLE_CLASS, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { Table } from '../../../Table';
import { URL } from '../../../URL';
import { StatusHelper } from '../../helpers/StatusHelper';
import { HealthStatusWithDetails } from '../../repositories/VeeamBRRepository';

const HWTYPE = 'veeambr';

/**
 * Health status item with device context for global view
 */
interface HealthStatusWithDevice extends HealthStatusWithDetails {
  deviceLabel: string;
  deviceId: string;
  serverLabel: string;
}

/**
 * Global Health Status page - shows health status for all devices
 * Displays sections: Overview, Backup Proxies, Repositories, Alarms
 * Each section includes Device and Server columns for multi-device view
 * Does NOT show Jobs and Backups per user requirement
 */
export class VeeamBRHealthStatusPage extends VeeamBRPage {
  withItemId: boolean = false;

  protected async getPageTitle(): Promise<string> {
    return 'Veeam B&R - Health Status';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    // Get all devices
    const devices = await this.repository.findBySubsystem('device', '');

    if (devices.length === 0) {
      const textBox = new TextBox();
      textBox.text = 'No devices found';
      return [{
        title: 'Health Status',
        content: [textBox]
      }];
    }

    // Collect health status for all devices with device context
    const allHealthData: HealthStatusWithDevice[] = [];

    for (const device of devices) {
      const healthStatuses = await this.repository.getDeviceHealthStatusesWithDetails(device.item_id);

      for (const hs of healthStatuses) {
        allHealthData.push({
          ...hs,
          deviceLabel: device.label || device.item_id,
          deviceId: device.item_id,
          serverLabel: device.label || device.item_id
        });
      }
    }

    // Categorize all health status items by type
    const categorized = this.categorizeHealthStatuses(allHealthData);

    const boxes: Box[] = [];

    // Section 1: Overview - all devices overall health
    const overviewBox = this.renderOverviewSection(categorized.device, devices.length > 1);
    if (overviewBox) {
      boxes.push(this.createSectionTitle('Overview'));
      boxes.push(overviewBox);
    }

    // Section 2: Backup Proxies - all proxies from all devices
    const proxiesBox = this.renderProxiesSection(categorized.proxies, devices.length > 1);
    if (proxiesBox) {
      boxes.push(this.createSectionTitle('Backup Proxies'));
      boxes.push(proxiesBox);
    }

    // Section 3: Repositories - all repositories from all devices
    const reposBox = this.renderRepositoriesSection(categorized.repositories, devices.length > 1);
    if (reposBox) {
      boxes.push(this.createSectionTitle('Repositories'));
      boxes.push(reposBox);
    }

    // Section 4: Alarms (if available in future)
    // Note: Alarms are not currently in health status JSON data

    return [{
      title: 'All',
      content: boxes
    }];
  }

  /**
   * Categorize health status items by component type (subsystem)
   */
  private categorizeHealthStatuses(healthStatuses: HealthStatusWithDevice[]): {
    device: HealthStatusWithDevice[];
    proxies: HealthStatusWithDevice[];
    repositories: HealthStatusWithDevice[];
  } {
    const result = {
      device: [] as HealthStatusWithDevice[],
      proxies: [] as HealthStatusWithDevice[],
      repositories: [] as HealthStatusWithDevice[]
    };

    for (const hs of healthStatuses) {
      const subsystem = hs.subsystem || '';

      if (subsystem === 'device') {
        result.device.push(hs);
      } else if (subsystem === 'proxy') {
        result.proxies.push(hs);
      } else if (subsystem === 'repository' || subsystem === 'scaleoutrepository' || subsystem === 'objectstorage') {
        result.repositories.push(hs);
      }
      // Skip jobs and backups per user requirement
    }

    return result;
  }

  /**
   * Create section title text box
   */
  private createSectionTitle(title: string): TextBox {
    return {
      type: BOX_TYPE.TextBox,
      text: title,
      styleClass: TEXT_STYLE_CLASS.h3
    };
  }

  /**
   * Render Overview section - all devices overall health
   */
  private renderOverviewSection(deviceHealthItems: HealthStatusWithDevice[], includeDeviceColumn: boolean): TableBox | null {
    if (deviceHealthItems.length === 0) return null;

    const table = new Table();

    if (includeDeviceColumn) {
      table.addHeader({ value: 'Device', property: 'device' });
    }

    table
      .addHeader({ value: 'Server', property: 'server' })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Status reason', property: 'data' });

    for (const item of deviceHealthItems) {
      const statusValue = StatusHelper.getStatus(item.status);
      const lastUpdate = item.updatedAt ? new Date(item.updatedAt).getTime() / 1000 : null;

      const row: any[] = [];
      let order = 0;

      if (includeDeviceColumn) {
        row.push({ order: order++, value: item.deviceLabel });
      }

      row.push(
        { order: order++, value: item.serverLabel, url: URL.generate(HWTYPE, 'device-healthstatus', item.deviceId) },
        { order: order++, value: statusValue, bgStatus: statusValue as any },
        { order: order++, value: lastUpdate },
        { order: order++, value: statusValue === 'ok' ? '' : item.data }
      );

      table.addRow(row);
    }

    return table.generateBox();
  }

  /**
   * Render Backup Proxies section
   */
  private renderProxiesSection(proxies: HealthStatusWithDevice[], includeDeviceColumn: boolean): TableBox | null {
    if (proxies.length === 0) return null;

    const table = new Table();

    if (includeDeviceColumn) {
      table.addHeader({ value: 'Device', property: 'device' });
    }

    table
      .addHeader({ value: 'Server', property: 'server' })
      .addHeader({ value: 'Name', property: 'name' })
      .addHeader({ value: 'State', property: 'state', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Details', property: 'details' });

    for (const proxy of proxies) {
      const statusValue = StatusHelper.getStatus(proxy.status);
      const details = this.parseDetailsFromData(proxy.data);

      const row: any[] = [];
      let order = 0;

      if (includeDeviceColumn) {
        row.push({ order: order++, value: proxy.deviceLabel });
      }

      row.push(
        { order: order++, value: proxy.serverLabel, url: URL.generate(HWTYPE, 'device-healthstatus', proxy.deviceId) },
        { order: order++, value: proxy.name || proxy.label || 'N/A' },
        { order: order++, value: statusValue, bgStatus: statusValue as any },
        { order: order++, value: details }
      );

      table.addRow(row);
    }

    return table.generateBox();
  }

  /**
   * Render Repositories section
   */
  private renderRepositoriesSection(repositories: HealthStatusWithDevice[], includeDeviceColumn: boolean): TableBox | null {
    if (repositories.length === 0) return null;

    const table = new Table();

    if (includeDeviceColumn) {
      table.addHeader({ value: 'Device', property: 'device' });
    }

    table
      .addHeader({ value: 'Server', property: 'server' })
      .addHeader({ value: 'Repository Name', property: 'name' })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Details', property: 'details' });

    for (const repo of repositories) {
      const statusValue = StatusHelper.getStatus(repo.status);
      const details = this.parseDetailsFromData(repo.data);

      const repoUrl = URL.generate(HWTYPE, repo.subsystem, repo.item_id);

      const row: any[] = [];
      let order = 0;

      if (includeDeviceColumn) {
        row.push({ order: order++, value: repo.deviceLabel });
      }

      row.push(
        { order: order++, value: repo.serverLabel, url: URL.generate(HWTYPE, 'device-healthstatus', repo.deviceId) },
        { order: order++, value: repo.name || repo.label || 'N/A', url: repoUrl },
        { order: order++, value: statusValue, bgStatus: statusValue as any },
        { order: order++, value: details }
      );

      table.addRow(row);
    }

    return table.generateBox();
  }

  /**
   * Parse details from health status data field
   * Data format: "Name: details..." - extract the part after colon
   * @param data - Data string from health status
   * @returns Details text (part after colon)
   */
  private parseDetailsFromData(data: string): string {
    if (!data) return '';

    const colonIndex = data.indexOf(':');
    if (colonIndex > 0 && colonIndex < data.length - 1) {
      return data.substring(colonIndex + 1).trim();
    }

    return data;
  }
}
