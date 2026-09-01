import { CommvaultPage } from '../../base/CommvaultPage';
import { Tab, Box, TableBox } from '@xormon/common/pageResponse.dto';
import { TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Table, ITableColumn } from '../../../Table';
import { URL } from '../../../URL';
import { determineStatusFromString, sortByStatus, HealthStatus } from '../../helpers/CommvaultHealthStatusHelper';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { StatusType } from '@xormon/entity/healthStatus.entity';

/**
 * Global Health Status Page - displays Health Status for ALL devices
 * Shows device health status in a formatted table
 */
export class CommvaultHealthstatusPage extends CommvaultPage {
  protected async getPageTitle(): Promise<string> {
    return 'Health Status - All Devices';
  }

  protected async renderContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    // Create device health status table
    const deviceHealthTable = await this.createDeviceHealthStatusTable();

    tabs.push({
      title: 'Overview',
      content: [deviceHealthTable]
    });

    return tabs;
  }

  /**
   * Create health status table for all devices
   * Displays: Device Name, Status, Last Update, Status Reason
   * Uses health_status table instead of item_properties
   */
  private async createDeviceHealthStatusTable(): Promise<TableBox> {
    // Load all devices
    const devices = await this.repository.findBySubsystem('device', '');

    // Prepare device health status data
    const deviceHealthData: Array<{
      item_id: string;
      label: string;
      status: string;
      normalizedStatus: HealthStatus;
      statusReason: string;
      lastUpdate: number | null;
    }> = [];

    // Load health status for all devices from health_status table
    if (devices.length > 0) {
      const deviceIds = devices.map(d => d.item_id);

      // Get health status records from health_status table
      const healthStatusMap = await this.repository.getHealthStatusForItems(deviceIds, StatusType.HEALTH);

      for (const device of devices) {
        const healthStatus = healthStatusMap[device.item_id];

        // Get status from health_status table
        const status = healthStatus?.status || 'unknown';
        const normalizedStatus = determineStatusFromString(status);

        // Get status reason/description from data field (JSON string)
        let statusReason = 'N/A';
        if (healthStatus?.data) {
          try {
            // Parse JSON data if available
            const parsedData = JSON.parse(healthStatus.data);
            statusReason = parsedData.message || parsedData.reason || parsedData.description || healthStatus.data;
          } catch {
            // If not JSON, use as is
            statusReason = healthStatus.data;
          }
        }

        // Get last update timestamp from updatedAt field
        const lastUpdate = healthStatus?.updatedAt
          ? new Date(healthStatus.updatedAt).getTime() / 1000
          : null;

        deviceHealthData.push({
          item_id: device.item_id,
          label: device.label || device.item_id,
          status: status,
          normalizedStatus: normalizedStatus,
          statusReason: statusReason,
          lastUpdate: lastUpdate
        });
      }
    }

    // Sort by status (error first, then warning, ok, unknown)
    sortByStatus(deviceHealthData);

    // Create table
    const table = new Table();
    table
      .addHeader({ value: 'Device Name', property: 'device_name', trim: true })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Last Update', property: 'last_update', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Status Reason', property: 'status_reason', trim: true });

    // Add rows
    for (const device of deviceHealthData) {
      const row: ITableColumn[] = [];

      // Device Name with URL to device healthstatus page
      const deviceUrl = URL.generate(this.hwType, 'device-healthstatus', device.item_id);

      row.push({
        order: 0,
        value: device.label,
        url: deviceUrl ? [deviceUrl] : undefined
      });

      // Status with background color
      row.push({
        order: 1,
        value: device.status,
        bgStatus: device.normalizedStatus as any
      });

      // Last Update (timestamp)
      row.push({
        order: 2,
        value: device.lastUpdate,
        number: true
      });

      // Status Reason
      row.push({
        order: 3,
        value: device.statusReason || 'N/A'
      });

      table.addRow(row);
    }

    return table.generateBox();
  }
}

