/**
 * Switch-Tape Topology Factory
 *
 * Factory class for business logic and data retrieval for SAN Switch → Tape topology
 * Integrates with existing ORM patterns and database entities
 */

import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { Request } from 'express';
import { In } from 'typeorm';
import {
  SanSwitch,
  SanPort,
  TapeDevice,
  TapeDevicePort,
  SwitchTapeConnection,
  SwitchTapeHierarchy,
  SwitchTapeBuilderConfig,
  SanPortType,
  TapePortType
} from '../types/SwitchTapeTopologyTypes';
import { StorageMapping } from '@entity/storageMapping.entity';
import { URL } from '../../URL';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TapeSubsystem } from '@xormon/service/menu/menu/topology/types/TapeTopologyTypes';
import { vendorsSan } from '@const/vendors.constants';
import { Tape as TapeConfig } from '@xormon/service/metrics/class/Tape';

/**
 * Factory for creating switch-tape topology data structures
 *
 * ARCHITECTURE NOTES:
 * - SAN Switches: FC switches that connect to tape libraries
 * - Tape Devices: IBM TS4500 libraries with FC-attached drives/ports
 * - Connections: WWN-based mapping via storage_mappings table
 */
export class SwitchTapeTopologyFactory {

  /**
   * Create complete switch-tape hierarchy for topology building
   */
  static async createHierarchy(
    config: SwitchTapeBuilderConfig,
    request?: Request
  ): Promise<SwitchTapeHierarchy> {

    //console.log(`[SwitchTapeFactory] Creating hierarchy with config:`, config);

    // Get SAN switches first
    const switches = await this.getSanSwitches(request);
    //console.log(`[SwitchTapeFactory] Found ${switches.length} SAN switches`);
    //console.log(`[SwitchTapeFactory] SAN switches:`, JSON.stringify(switches, null, 2));

    // Get SAN ports from these switches
    const sanPorts = await this.getSanPorts(switches, request);
    //console.log(`[SwitchTapeFactory] Found ${sanPorts.length} SAN ports`);
    //console.log(`[SwitchTapeFactory] SAN ports:`, JSON.stringify(sanPorts, null, 2));

    // Get tape devices (filtered by config if specified)
    const tapeDevices = await this.getTapeDevices(config, request);
    //console.log(`[SwitchTapeFactory] Found ${tapeDevices.length} tape devices`);
    //console.log(`[SwitchTapeFactory] Tape devices:`, JSON.stringify(tapeDevices, null, 2));

    // Get tape ports from these devices
    const tapePorts = await this.getTapePorts(tapeDevices, request);
    //console.log(`[SwitchTapeFactory] Found ${tapePorts.length} tape ports`);
    //console.log(`[SwitchTapeFactory] Tape ports:`, JSON.stringify(tapePorts, null, 2));

    // Create connections between SAN ports and tape ports
    const connections = await this.getConnections(sanPorts, tapePorts, config);
    //console.log(`[SwitchTapeFactory] Created ${connections.length} connections`);
    //console.log(`[SwitchTapeFactory] Connections:`, JSON.stringify(connections, null, 2));

    return {
      switches,
      sanPorts,
      tapeDevices,
      tapePorts,
      connections
    };
  }

  /**
   * Get SAN switches that might connect to tape devices
   */
  private static async getSanSwitches(request?: Request): Promise<SanSwitch[]> {
    const switches = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: In([HwTypeKey.SANBRCD, HwTypeKey.SANNAV, HwTypeKey.SANCISCO]),
          subsystem: 'device'
        },
        relations: {
          children: {
            _child: {
              mappings: true
            }
          }
        }
      });

    // Filter by ACL if request provided
    const filteredSwitches = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, switches)
      : switches;

    return filteredSwitches
      .map(sw => ({
        item_id: sw.item_id,
        label: sw.label,
        vendor: this.extractVendorFromHwType(sw.hw_type),
        hwType: sw.hw_type,
        url: new URL().generateFromObject(sw)
      }));
  }

  /**
   * Get SAN ports from switches that have connections to tape devices
   */
  private static async getSanPorts(switches: SanSwitch[], request?: Request): Promise<SanPort[]> {
    const switchIds = switches.map(s => s.item_id);

    if (switchIds.length === 0) return [];

    const ports = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          parents: {
            parent: In(switchIds)
          },
          subsystem: In([SanPortType.GENERIC, SanPortType.FC, SanPortType.FE, SanPortType.SAN])
        },
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      });

    // Filter by ACL if request provided
    const filteredPorts = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, ports)
      : ports;

    const sanPorts: SanPort[] = [];

    for (const port of filteredPorts) {
      // Get port's own WWN (target=false)
      //console.log(`[SwitchTapeFactory] Port ${port.item_id} mappings:`, JSON.stringify(port.mappings?.slice(0, 10), null, 2));
      const ownWwn = port.mappings?.find(m => m.target === false);
      if (!ownWwn?.wwn) {
        //console.warn(`SAN Port ${port.item_id} has no own WWN, skipping`);
        continue;
      }

      // Check if this port has any target connections (target=true)
      const hasTargetConnections = port.mappings?.some(m => m.target === true);
      if (!hasTargetConnections) {
        continue; // Skip ports without target connections
      }

      const parentSwitch = port.parents?.[0]?._parent;
      if (!parentSwitch) continue;

      sanPorts.push({
        item_id: port.item_id,
        label: port.label,
        wwn: ownWwn.wwn,
        switchId: parentSwitch.item_id,
        portType: this.mapSubsystemToSanPortType(port.subsystem),
        url: new URL().generateFromObject(port)
      });
    }

    return sanPorts;
  }

  /**
   * Get tape devices (libraries) that might connect to SAN
   */
  private static async getTapeDevices(
    config: SwitchTapeBuilderConfig,
    request?: Request
  ): Promise<TapeDevice[]> {
    //console.log(`[SwitchTapeFactory] Getting tape devices with config:`, config);
    const whereClause: any = {
      hw_type: config.hwType ? config.hwType : In(TapeConfig.supportedHwTypes),
      //subsystem: In([TapeSubsystem.LIBRARY, TapeSubsystem.DEVICE])
      subsystem: In([TapeSubsystem.DEVICE])
    };

    if (config.itemId) {
      whereClause.item_id = config.itemId;
    }

    const devices = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: whereClause,
        relations: {
          children: {
            _child: {
              mappings: true
            }
          }
        }
      });

    // Filter by ACL if request provided
    const filteredDevices = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, devices)
      : devices;

    return filteredDevices
      .map(dev => ({
        item_id: dev.item_id,
        label: dev.label,
        hwType: dev.hw_type,
        vendor: this.extractVendorFromHwType(dev.hw_type),
        url: new URL().generateFromObject(dev)
      }));
  }

  /**
   * Get tape ports and drives from tape devices that connect to SAN
   */
  private static async getTapePorts(tapeDevices: TapeDevice[], request?: Request): Promise<TapeDevicePort[]> {
    const deviceIds = tapeDevices.map(d => d.item_id);

    if (deviceIds.length === 0) return [];

    const ports = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          parents: {
            parent: In(deviceIds)
          },
          // Include drives as they can connect to SAN (TS4300 has no port items, its FC drives carry the WWPN themselves).
          // Drives that store their WWN only as target=false (TS4500, TS3500, Quantum) are skipped below.
          subsystem: In([TapePortType.GENERIC, TapePortType.FC, TapePortType.FE, TapePortType.SAS, TapePortType.DRIVE])
        },
        relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      });

    // Filter by ACL if request provided
    const filteredPorts = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, ports)
      : ports;

    const tapePorts: TapeDevicePort[] = [];

    for (const port of filteredPorts) {
      // Get port's WWN - tape ports store their own WWN as target=true (not target=false like SAN ports)
      const portWwn = port.mappings?.find(m => m.target === true);
      if (!portWwn?.wwn) {
        //console.warn(`Tape Port ${port.item_id} has no WWN, skipping`);
        continue;
      }

      const parentDevice = port.parents?.[0]?._parent;
      if (!parentDevice) continue;

      tapePorts.push({
        item_id: port.item_id,
        label: port.label,
        wwn: portWwn.wwn,
        deviceId: parentDevice.item_id,
        portType: this.mapSubsystemToTapePortType(port.subsystem),
        subsystem: port.subsystem,
        url: new URL().generateFromObject(port)
      });
    }

    return tapePorts;
  }

  /**
   * Create connections between SAN ports and tape ports using storage_mappings
   */
  private static async getConnections(
    sanPorts: SanPort[],
    tapePorts: TapeDevicePort[],
    config: SwitchTapeBuilderConfig
  ): Promise<SwitchTapeConnection[]> {

    const connections: SwitchTapeConnection[] = [];

    // Get all SAN port IDs
    const sanPortIds = sanPorts.map(p => p.item_id);
    if (sanPortIds.length === 0) return [];

    // Get all target=true mappings for SAN ports (these point to tape port WWNs)
    const allMappings = await getDataSource()
      .getRepository(StorageMapping)
      .find({
        where: {
          item_id: In(sanPortIds),
          target: true  // SAN port's target=true points to tape port WWN
        }
      });

    //console.log(`[SwitchTapeFactory] Found ${allMappings.length} target mappings for SAN ports`);

    // Create connections: for each SAN port's target mapping, find the matching tape port
    for (const mapping of allMappings) {
      const sanPort = sanPorts.find(p => p.item_id === mapping.item_id);
      if (!sanPort) continue;

      // mapping.wwn is the tape port's WWN
      const tapePort = tapePorts.find(tp => tp.wwn === mapping.wwn);
      if (!tapePort) continue;

      connections.push({
        sanPortWwn: sanPort.wwn,
        tapePortWwn: tapePort.wwn,
        sanPortId: sanPort.item_id,
        tapePortId: tapePort.item_id,
        connectionType: 'primary'
      });
    }

    return connections;
  }

  /**
   * Extract vendor from hardware type
   */
  private static extractVendorFromHwType(hwType: string): string {
    const vendor = Object.values(vendorsSan).flatMap(v => Object.values(v.devices)).find(v => v.hwType === hwType);
    // console.log(`[SwitchTapeFactory] Vendor from hwType ${hwType}:`, vendor);
    if (vendor) return vendor.label;

    return 'Unknown';

    // if (hwType.toLowerCase().includes('ibm')) return 'IBM';
    // if (hwType.toLowerCase().includes('cisco')) return 'Cisco';
    // if (hwType.toLowerCase().includes('brocade')) return 'Brocade';
    // return 'Unknown';
  }

  /**
   * Map subsystem to SAN port type
   */
  private static mapSubsystemToSanPortType(subsystem: string): SanPortType {
    switch (subsystem) {
      case 'fcport': return SanPortType.FC;
      case 'feport': return SanPortType.FE;
      case 'sanport': return SanPortType.SAN;
      case 'port':
      default: return SanPortType.GENERIC;
    }
  }

  /**
   * Map subsystem to tape port type
   */
  private static mapSubsystemToTapePortType(subsystem: string): TapePortType {
    switch (subsystem) {
      case 'fcport': return TapePortType.FC;
      case 'sasport': return TapePortType.SAS;
      case 'feport': return TapePortType.FE;
      case 'drive': return TapePortType.DRIVE;
      case 'port':
      default: return TapePortType.GENERIC;
    }
  }
}