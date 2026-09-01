import { AbstractHealthStatusPage } from '../base/AbstractHealthStatusPage';
import { Tab, Box, Page, TextBox, HsTableBox } from '@xormon/common/pageResponse.dto';
import { Request } from 'express';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { vendorsTape } from '@xormon/common/constants/vendors.constants';
import { getDataSource } from '@xormon/config/dataSource';
import { HostCfg } from '@xormon/entity/hostcfg.entity';
import { HostcfgRelation } from '@xormon/entity/hostcfgRelation.entity';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { Table } from '@xormon/service/menu/menu/Table';
import { BOX_TYPE, TEXT_STYLE_CLASS, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { URL } from '@xormon/service/menu/menu/URL';
import { Tape } from '@xormon/service/metrics/class/Tape';
import { HealthStatusTimelineBoxFactory } from "../../HealthStatusTimelineBuilder";
import { StatusType } from "@xormon/entity/healthStatus.entity";
import { getTapeGroupDeviceItemIds } from "../utils/tapeGroupId";
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { In } from 'typeorm';

/**
 * Tape Health Status Page
 * Displays health status information for all tape library devices
 * from all supported hardware types (TS2900, TS4300, TS4500, QuantumScalar)
 */
export class TapeHealthstatusPage extends AbstractHealthStatusPage {
  public readonly hwType: string = 'tape'; // Required by TapeLibraryPage

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get hardware type - for Tape overview, we don't specify a single HW type
   */
  protected getHwType(): string {
    return 'Tape'; // Generic tape type for overview
  }

  /**
   * Main getPage method required by menu controller
   */
  async getPage(): Promise<Page> {
    const tabs = await this.getContent();

    return {
      title: 'Tape Libraries Health Status',
      tabs: tabs
    };
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Load health status data from all tape devices (all HW types)
      const allTapeDevices = await this.loadAllTapeDevicesWithHealthStatus();

      if (allTapeDevices && allTapeDevices.length > 0) {
        const healthStatusBoxes = await this.createDevicesHealthStatusTable(allTapeDevices);
        tabs.push({
          title: 'Tape Libraries Health Status',
          content: healthStatusBoxes
        });
      } else {
        tabs.push(this.createNoDataTab('No tape library devices found'));
      }

    } catch (error) {
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  /**
   * Get device type label from hostcfg data
   * Maps device key (e.g., "HPE__HPEESLG3") to human-readable label (e.g., "HPE ESL G3 Tape Library")
   */
  private getDeviceTypeLabel(deviceKey: string): string {
    if (!deviceKey || typeof deviceKey !== 'string') {
      return 'Unknown';
    }

    // Split device key by "__" (e.g., "HPE__HPEESLG3" -> ["HPE", "HPEESLG3"])
    const parts = deviceKey.split('__');
    if (parts.length !== 2) {
      return deviceKey; // Return original if format is unexpected
    }

    const [vendorKey, deviceModel] = parts;

    // Find vendor in vendorsTape
    const vendor = vendorsTape[vendorKey];
    if (!vendor) {
      return deviceKey; // Vendor not found
    }

    // Find device model
    const device = vendor.devices[deviceModel];
    if (!device) {
      return `${vendor.label} ${deviceModel}`; // Return vendor + model if device not found
    }

    // Return full label: "Vendor Device"
    return `${vendor.label} ${device.label}`;
  }

  /**
   * Load all tape devices from all hardware types with their health status
   * Override the parent method to load from multiple HW types
   */
  private async loadAllTapeDevicesWithHealthStatus(): Promise<any[]> {
    const allDevices: any[] = [];
    // Get supported hw types dynamically from Tape technology config
    const tapeHwTypes = Tape.supportedHwTypes;

    // When a group context is present, restrict to that group's devices.
    const groupItemIds = await getTapeGroupDeviceItemIds(this.group_id, this.request);
    if (groupItemIds && groupItemIds.length === 0) {
      return [];
    }

    // Load devices from each tape hardware type
    for (const hwType of tapeHwTypes) {
      try {
        // Load devices with their hostcfg relations
        let devicesWithRelations = await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: hwType,
              subsystem: 'device',
              ...(groupItemIds ? { item_id: In(groupItemIds) } : {})
            },
            relations: {
              hostcfg_relations: {
                _hostcfg: true
              }
            }
          });

        // Apply ACL: only keep devices the requesting user is allowed to see.
        // Without this every user with Tape class access saw the full fleet.
        if (this.request) {
          devicesWithRelations = await ACLCheck.filterObjectItemsWithRequest(this.request, devicesWithRelations);
        }

        //console.log(`[TapeHealthstatusPage] Found ${devicesWithRelations.length} devices for ${hwType}`);

        // Load health status for each device
        for (const device of devicesWithRelations) {
          const deviceWithHealth: any = {
            item_id: device.item_id,
            label: device.label,
            hw_type: device.hw_type,
            subsystem: device.subsystem
          };

          // Get device type from hostcfg data via relations
          let deviceType = 'Unknown';
          if (device.hostcfg_relations && device.hostcfg_relations.length > 0) {
            const hostcfg = device.hostcfg_relations[0]._hostcfg;
            if (hostcfg && hostcfg.data && hostcfg.data.device) {
              deviceType = this.getDeviceTypeLabel(hostcfg.data.device);
              //  console.log(`[TapeHealthstatusPage] Device ${device.label} -> ${hostcfg.data.device} -> ${deviceType}`);
            }
          }
          deviceWithHealth.deviceType = deviceType;

          try {
            // Try to load health status data using parent method
            const healthData = await this.loadHealthStatusData(device.item_id);

            if (healthData) {
              deviceWithHealth.healthStatus = healthData.overallStatus || 'unknown';
              deviceWithHealth.lastUpdate = healthData.lastUpdate || healthData.timestamp || Date.now() / 1000;
              deviceWithHealth.statusReason = this.getStatusReason(healthData);
            } else {
              // Try to get basic status from device properties
              const properties = await this.repository.getPropertiesForItems([device.item_id]);
              const deviceProps = properties[device.item_id] || {};

              deviceWithHealth.healthStatus = deviceProps.status || deviceProps.health_status || 'unknown';
              deviceWithHealth.lastUpdate = deviceProps.last_update || deviceProps.timestamp || Date.now() / 1000;
              deviceWithHealth.statusReason = 'Basic status from device properties';
            }
          } catch (error) {

            deviceWithHealth.healthStatus = 'error';
            deviceWithHealth.statusReason = 'Error loading health data';
          }

          allDevices.push(deviceWithHealth);
        }
      } catch (error) {
        console.error(`[TapeHealthstatusPage] Error loading devices for hwType ${hwType}:`, error);
      }
    }

    // console.log(`[TapeHealthstatusPage] Total devices loaded: ${allDevices.length}`);
    return allDevices.sort((a, b) => a.label.localeCompare(b.label));
  }

  /**
   * Override getHwTypeLabel to provide human-readable hardware type labels for tape devices
   */
  protected getHwTypeLabel(hwType: string): string {
    switch (hwType) {
      case HwTypeKey.IBMTS4300:
        return 'IBM TS4300';
      case HwTypeKey.IBMTS4500:
        return 'IBM TS4500';
      case HwTypeKey.QUANTUMSCALAR:
        return 'Quantum Scalar';
      default:
        return hwType.toUpperCase();
    }
  }

  /**
   * Override createDevicesHealthStatusTable to add "Type" column
   */
  protected async createDevicesHealthStatusTable(devices: any[]): Promise<Box[]> {
    const boxes: Box[] = [];

    // Add title
    const titleBox: TextBox = {
      type: BOX_TYPE.TextBox,
      text: 'Devices Health Status',
      styleClass: TEXT_STYLE_CLASS.h3
    };
    boxes.push(titleBox);

    // Create devices table
    const table = new Table();

    // Add headers including the new "Type" column
    table
      .addHeader({ value: 'Device', property: 'device' })
      .addHeader({ value: 'Type', property: 'type' })
      .addHeader({ value: 'Hardware Type', property: 'hwType' })
      .addHeader({ value: 'Status', property: 'status', styleClass: TABLE_STYLE_CLASS.healthStatus })
      .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Status Reason', property: 'statusReason' });

    if (devices.length === 0) {
      const columnCount = 6;
      const rowData = [];
      for (let i = 0; i < columnCount; i++) {
        rowData.push({
          order: i,
          value: i === 0 ? 'No tape library devices found' : (i === columnCount - 1 ? 'No devices configured' : 'N/A')
        });
      }
      table.addRow(rowData);
    } else {
      for (const device of devices) {
        const statusValue = this.normalizeStatus(device.healthStatus);

        // Use device's specific hwType for URL generation
        const deviceUrl = URL.generate(device.hw_type, 'device-health-status', device.item_id, undefined, undefined, this.group_id);

        // Row with Type column
        table.addRow([
          {
            order: 0,
            value: device.label,
            url: deviceUrl
          },
          {
            order: 1,
            value: device.deviceType || 'Unknown'
          },
          {
            order: 2,
            value: this.getHwTypeLabel(device.hw_type)
          },
          {
            order: 3,
            value: statusValue,
            bgStatus: statusValue
          },
          {
            order: 4,
            value: device.lastUpdate || null
          },
          {
            order: 5,
            value: device.statusReason || 'N/A'
          }
        ]);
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

}
