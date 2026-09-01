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
 * Device Health Status page - shows health status of device and its components
 * Displays sections: Overview, Backup Proxies, Repositories, Alarms
 */
export class VeeamBRDeviceHealthStatusPage extends VeeamBRPage {
  protected async getPageTitle(): Promise<string> {
    const deviceInfo = await this.repository.getDeviceInfo(this.getDeviceId());
    return `${deviceInfo?.label || 'Veeam B&R'} - Health Status`;
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const deviceId = this.getDeviceId();
    const healthStatuses = await this.repository.getDeviceHealthStatusesWithDetails(deviceId);

    if (healthStatuses.length === 0) {
      const textBox = new TextBox();
      textBox.text = 'No health status data available';
      return [{
        title: 'Health Status',
        content: [textBox]
      }];
    }

    // Categorize health status items by type
    const categorized = this.categorizeHealthStatuses(healthStatuses);

    const boxes: Box[] = [];

    // Section 1: Overview - device overall health
    const overviewBox = await this.renderOverviewSection(categorized.device, deviceId);
    if (overviewBox) {
      boxes.push(this.createSectionTitle('Overview'));
      boxes.push(overviewBox);
    }

    // Section 2: Backup Proxies
    const proxiesBox = this.renderProxiesSection(categorized.proxies);
    if (proxiesBox) {
      boxes.push(this.createSectionTitle('Backup Proxies'));
      boxes.push(proxiesBox);
    }

    // Section 3: Repositories
    const reposBox = this.renderRepositoriesSection(categorized.repositories);
    if (reposBox) {
      boxes.push(this.createSectionTitle('Repositories'));
      boxes.push(reposBox);
    }

    // Section 4: Managed Servers
    const serversBox = this.renderManagedServersSection(categorized.managedServers);
    if (serversBox) {
      boxes.push(this.createSectionTitle('Managed Servers'));
      boxes.push(serversBox);
    }

    // Section 5: Alarms (if available)
    // Note: Alarms might not be in health status data, show only if present
    // For now we skip this section as alarms are not in the JSON data

    return [{
      title: 'Health Status',
      content: boxes
    }];
  }

  /**
   * Categorize health status items by component type (subsystem)
   */
  private categorizeHealthStatuses(healthStatuses: HealthStatusWithDetails[]): {
    device: HealthStatusWithDetails[];
    proxies: HealthStatusWithDetails[];
    repositories: HealthStatusWithDetails[];
    managedServers: HealthStatusWithDetails[];
  } {
    const result = {
      device: [] as HealthStatusWithDetails[],
      proxies: [] as HealthStatusWithDetails[],
      repositories: [] as HealthStatusWithDetails[],
      managedServers: [] as HealthStatusWithDetails[]
    };

    for (const hs of healthStatuses) {
      const subsystem = hs.subsystem || '';

      if (subsystem === 'device') {
        result.device.push(hs);
      } else if (subsystem === 'proxy') {
        result.proxies.push(hs);
      } else if (subsystem === 'repository' || subsystem === 'scaleoutrepository' || subsystem === 'objectstorage') {
        result.repositories.push(hs);
      } else if (subsystem === 'managedserver') {
        result.managedServers.push(hs);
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
   * Render Overview section - device overall health status
   */
  private async renderOverviewSection(deviceHealthItems: HealthStatusWithDetails[], deviceId: string): Promise<TableBox | null> {
    const table = new Table();

    table
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Status reason', property: 'data' });

    // If we have device health data
    if (deviceHealthItems.length > 0) {
      for (const item of deviceHealthItems) {
        const statusValue = StatusHelper.getStatus(item.status);
        const lastUpdate = item.updatedAt ? new Date(item.updatedAt).getTime() / 1000 : null;

        table.addRow([
          { order: 0, value: statusValue, bgStatus: statusValue as any },
          { order: 1, value: lastUpdate },
          { order: 2, value: statusValue === 'ok' ? '' : (item.data || '') }
        ]);
      }
    } else {
      // Fallback - try to get device info
      const deviceInfo = await this.repository.getDeviceInfo(deviceId);
      if (deviceInfo) {
        table.addRow([
          { order: 0, value: 'ok', bgStatus: 'ok' as any },
          { order: 1, value: null },
          { order: 2, value: '' }
        ]);
      } else {
        return null;
      }
    }

    return table.generateBox();
  }

  /**
   * Render Backup Proxies section
   */
  private renderProxiesSection(proxies: HealthStatusWithDetails[]): TableBox | null {
    if (proxies.length === 0) return null;

    const table = new Table();

    table
      .addHeader({ value: 'Name', property: 'name' })
      .addHeader({ value: 'State', property: 'state', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Details', property: 'details' });

    for (const proxy of proxies) {
      const statusValue = StatusHelper.getStatus(proxy.status);
      const details = this.parseDetailsFromData(proxy.data);

      // Proxy subsystem has no metrics/page (disabled in allSubsystems), so the
      // name is plain text - same as the global Health Status page.
      table.addRow([
        { order: 0, value: proxy.name || proxy.label || 'N/A' },
        { order: 1, value: statusValue, bgStatus: statusValue as any },
        { order: 2, value: details }
      ]);
    }

    return table.generateBox();
  }

  /**
   * Render Repositories section
   */
  private renderRepositoriesSection(repositories: HealthStatusWithDetails[]): TableBox | null {
    if (repositories.length === 0) return null;

    const table = new Table();

    table
      .addHeader({ value: 'Repository Name', property: 'name' })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Details', property: 'details' });

    for (const repo of repositories) {
      const statusValue = StatusHelper.getStatus(repo.status);
      const details = this.parseDetailsFromData(repo.data);

      const repoUrl = URL.generate(HWTYPE, repo.subsystem, repo.item_id);

      table.addRow([
        { order: 0, value: repo.name || repo.label || 'N/A', url: repoUrl },
        { order: 1, value: statusValue, bgStatus: statusValue as any },
        { order: 2, value: details }
      ]);
    }

    return table.generateBox();
  }

  /**
   * Render Managed Servers section
   */
  private renderManagedServersSection(servers: HealthStatusWithDetails[]): TableBox | null {
    if (servers.length === 0) return null;

    const table = new Table();

    table
      .addHeader({ value: 'Server Name', property: 'name' })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Details', property: 'details' });

    for (const server of servers) {
      const statusValue = StatusHelper.getStatus(server.status);
      const details = this.parseDetailsFromData(server.data);

      table.addRow([
        { order: 0, value: server.name || server.label || 'N/A' },
        { order: 1, value: statusValue, bgStatus: statusValue as any },
        { order: 2, value: details }
      ]);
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
