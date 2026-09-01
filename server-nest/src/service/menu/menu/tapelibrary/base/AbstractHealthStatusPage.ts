import { TapeLibrarySectionPage } from './TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../constants/types';
import { TapeLibraryRepository } from '../repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box, TextBox, HsTableBox } from '@xormon/common/pageResponse.dto';
import { BOX_TYPE, TEXT_STYLE_CLASS, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { Table } from '@xormon/service/menu/menu/Table';
import { STATUS } from '@xormon/common/constants/healthStatus.constants';
import { Status } from '@xormon/common/healthStatus.dto';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '@xormon/service/menu/menu/URL';
import { HealthStatusTimelineBoxFactory } from "../../HealthStatusTimelineBuilder";
import { StatusType } from "@xormon/entity/healthStatus.entity";

interface DeviceWithHealthStatus {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  healthStatus?: any;
  lastUpdate?: number;
  statusReason?: string;
}

/**
 * Abstract base class for health status pages
 * Provides common functionality for displaying health status information
 */
export abstract class AbstractHealthStatusPage extends TapeLibrarySectionPage {
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.HEALTH_STATUS, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Get the hardware type for this health status page
   */
  protected abstract getHwType(): string;

  /**
   * Get the page title with branding
   */
  protected async getPageTitle(): Promise<string> {
    return this.createBrandedTitle('Health Status');
  }

  /**
   * Create branded title with hardware type
   */
  protected createBrandedTitle(suffix: string): string {
    const hwType = this.getHwType();
    return `${hwType} ${suffix}`;
  }

  /**
   * Load health status data for a specific item
   */
  protected async loadHealthStatusData(itemId: string): Promise<any> {
    try {
      const properties = await this.repository.getPropertiesForItem(itemId);
      const healthStatusData = properties['health_status_data'];

      if (healthStatusData) {
        return JSON.parse(healthStatusData);
      }

      return null;
    } catch (error) {
      console.error(`[AbstractHealthStatusPage] Error loading health status data for ${itemId}:`, error);
      return null;
    }
  }

  /**
   * Get status reason from health data
   */
  protected getStatusReason(healthData: any): string {
    if (!healthData) return 'No data';

    if (healthData.overallStatus === 'ok') {
      return 'All components operational';
    }

    if (healthData.overallStatus === 'warning') {
      if (healthData.recentCriticalEvents > 0) {
        return `${healthData.recentCriticalEvents} recent critical event(s)`;
      }
      return 'Warning status detected';
    }

    if (healthData.overallStatus === 'error' || healthData.overallStatus === 'critical') {
      return 'Critical component status detected';
    }

    return 'Status unknown';
  }

  /**
   * Normalize status values to standard format
   */
  protected normalizeStatus(status: string): Status {
    if (!status) return STATUS.UNKNOWN;

    const statusLower = status.toLowerCase();

    if (statusLower === 'ok' || statusLower === 'good' || statusLower === 'healthy') {
      return STATUS.OK;
    }

    if (statusLower === 'warning' || statusLower === 'warn') {
      return STATUS.WARNING;
    }

    if (statusLower === 'error' || statusLower === 'critical' || statusLower === 'failed') {
      return STATUS.CRITICAL;
    }

    return STATUS.UNKNOWN;
  }

  /**
   * Create error tab for handling errors
   */
  protected createErrorTab(error: any): Tab<Box> {
    const errorBox: TextBox = {
      type: BOX_TYPE.TextBox,
      text: `Error loading health status: ${error.message}`,
      styleClass: TEXT_STYLE_CLASS.h2
    };

    return {
      title: 'Error',
      content: [errorBox]
    };
  }

  /**
   * Create no data tab
   */
  protected createNoDataTab(message: string): Tab<Box> {
    const noDataBox: TextBox = {
      type: BOX_TYPE.TextBox,
      text: message,
      styleClass: TEXT_STYLE_CLASS.h2
    };

    return {
      title: 'No Data',
      content: [noDataBox]
    };
  }

  /**
   * Create standard table with common configuration
   */
  protected createStandardTable(label: string): Table {
    const table = new Table();
    table.setLabel(label);
    return table;
  }

  /**
   * Add no data row to table
   */
  protected addNoDataRow(table: Table, columnCount: number, message: string): void {
    const rowData = [];
    for (let i = 0; i < columnCount; i++) {
      rowData.push({
        order: i,
        value: i === 0 ? message : 'N/A'
      });
    }
    table.addRow(rowData);
  }

  /**
   * Create table row data with common structure
   */
  protected createTableRowData(label: string, value: string): any[] {
    return [
      { order: 0, value: label },
      { order: 1, value: value }
    ];
  }

  /**
   * Get all devices of specific hardware type and load their health status
   */
  protected async getAllDevicesWithHealthStatus(): Promise<DeviceWithHealthStatus[]> {
    const hwType = this.getHwType();
    //console.log(`[AbstractHealthStatusPage] Getting health status for all ${hwType} devices`);

    // Get all devices of this type
    const devices = await this.repository.findBySubsystem('device', '', hwType);
    //console.log(`[AbstractHealthStatusPage] Found ${devices.length} ${hwType} devices`);

    const devicesWithHealth: DeviceWithHealthStatus[] = [];

    // Load health status for each device
    for (const device of devices) {
      const deviceWithHealth: DeviceWithHealthStatus = {
        item_id: device.item_id,
        label: device.label,
        hw_type: device.hw_type,
        subsystem: device.subsystem
      };

      try {
        // Try to load health status data
        const healthData = await this.loadHealthStatusData(device.item_id);
        if (healthData) {
          deviceWithHealth.healthStatus = healthData.overallStatus || 'unknown';
          deviceWithHealth.lastUpdate = healthData.lastUpdate || healthData.timestamp || Date.now() / 1000;
          deviceWithHealth.statusReason = this.getStatusReason(healthData);
        } else {
          deviceWithHealth.healthStatus = 'unknown';
          deviceWithHealth.statusReason = 'No health data available';
        }
      } catch (error) {
        console.error(`[AbstractHealthStatusPage] Error loading health data for device ${device.item_id}:`, error);
        deviceWithHealth.healthStatus = 'error';
        deviceWithHealth.statusReason = 'Error loading health data';
      }

      devicesWithHealth.push(deviceWithHealth);
    }

    return devicesWithHealth;
  }

  /**
   * Create devices health status table
   * Can be overridden by subclasses for custom behavior
   */
  protected async createDevicesHealthStatusTable(devices: DeviceWithHealthStatus[]): Promise<Box[]> {
    const boxes: Box[] = [];

    // Add title
    const titleBox: TextBox = {
      type: BOX_TYPE.TextBox,
      text: `Devices Health Status`,
      styleClass: TEXT_STYLE_CLASS.h3
    };
    boxes.push(titleBox);

    // Create devices table
    const table = new Table();

    // Check if we have mixed hardware types (for overview pages)
    const hasMixedHwTypes = this.hasMixedHardwareTypes(devices);

    if (hasMixedHwTypes) {
      // Add Hardware Type column for mixed HW types
      table
        .addHeader({ value: 'Device', property: 'device' })
        .addHeader({ value: 'Hardware Type', property: 'hwType' })
        .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'Status Reason', property: 'statusReason' });
    } else {
      // Standard layout for single HW type
      table
        .addHeader({ value: 'Device', property: 'device' })
        .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
        .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
        .addHeader({ value: 'Status Reason', property: 'statusReason' });
    }

    if (devices.length === 0) {
      const noDevicesMessage = hasMixedHwTypes ? 'No devices found' : `No ${this.getHwType().toUpperCase()} devices found`;
      const columnCount = hasMixedHwTypes ? 5 : 4;

      const rowData = [];
      for (let i = 0; i < columnCount; i++) {
        rowData.push({
          order: i,
          value: i === 0 ? noDevicesMessage : (i === columnCount - 1 ? 'No devices configured' : 'N/A')
        });
      }
      table.addRow(rowData);
    } else {
      for (const device of devices) {
        const statusValue = this.normalizeStatus(device.healthStatus);

        // Use device's specific hwType for URL generation
        const deviceUrl = URL.generate(device.hw_type, 'device-health-status', device.item_id, undefined, undefined, this.group_id);

        if (hasMixedHwTypes) {
          // Row with Hardware Type column
          table.addRow([
            {
              order: 0,
              value: device.label,
              url: deviceUrl
            },
            {
              order: 1,
              value: this.getHwTypeLabel(device.hw_type)
            },
            {
              order: 2,
              value: statusValue,
              bgStatus: statusValue
            },
            {
              order: 3,
              value: device.lastUpdate || null
            },
            {
              order: 4,
              value: device.statusReason || 'N/A'
            }
          ]);
        } else {
          // Standard row without Hardware Type column
          table.addRow([
            {
              order: 0,
              value: device.label,
              url: deviceUrl
            },
            {
              order: 1,
              value: statusValue,
              bgStatus: statusValue
            },
            {
              order: 2,
              value: device.lastUpdate || null
            },
            {
              order: 3,
              value: device.statusReason || 'N/A'
            }
          ]);
        }
      }
    }

    const hsTableBox: HsTableBox = {
      ...table.generateBox(),
      type: BOX_TYPE.HsTableBox,
      stateTimelineBox: await HealthStatusTimelineBoxFactory.createForItemIds(devices.map(d => d.item_id), [StatusType.HEALTH], undefined, undefined, undefined, undefined, undefined, undefined, this.request?.headers?.['x-timezone'] as string)
    };
    boxes.push(hsTableBox);
    return boxes;
  }

  /**
   * Check if devices have mixed hardware types
   */
  protected hasMixedHardwareTypes(devices: DeviceWithHealthStatus[]): boolean {
    if (devices.length <= 1) return false;

    const firstHwType = devices[0]?.hw_type;
    return devices.some(device => device.hw_type !== firstHwType);
  }

  /**
   * Get human-readable hardware type label
   * Can be overridden by subclasses for custom labels
   */
  protected getHwTypeLabel(hwType: string): string {
    // Default implementation - subclasses can override
    return hwType.toUpperCase();
  }
}