/**
 * Tape Topology Factory
 *
 * Factory class for business logic and data retrieval for Tape topologies
 * Integrates with existing ORM patterns and database entities
 */

import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { Request } from 'express';
import { In } from 'typeorm';
import {
  TapeDrive,
  TapePort,
  TapeLogicalLibrary,
  TapePortType,
  TapeWwnConnection,
  TapeLogicalLibraryConnection,
  TapeLibraryHierarchy,
  TapeLibraryInfo,
  TapeTopologyType
} from '../types/TapeTopologyTypes';
import { StorageMapping } from '@entity/storageMapping.entity';
import { URL } from '../../URL';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { vendorsTape } from '@const/vendors.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';

/**
 * Factory for creating tape topology data structures
 *
 * ARCHITECTURE NOTES:
 * - TS4500: SAN topology (FC-attached drives via SAN switches) - Drives <-> Ports topology
 * - TS4300: SAS Direct Attach (point-to-point, L-Port configuration) - LogicalLibraries <-> Drives topology
 *
 * Both use WWN identification from storage_mappings for robust topology connections:
 * - SAS drives (TS4300) still have WWN for identification despite direct attach
 * - LogicalLibraries use WWN from storage_mappings for consistent topology approach
 */
export class TapeTopologyFactory {

  /**
   * Create complete tape library hierarchy for topology building
   */
  static async createHierarchy(
    itemId: string,
    vendor: string,
    hwType: HwTypeKey,
    request?: Request
  ): Promise<TapeLibraryHierarchy> {

    // Get library information
    const libraries = await this.getLibraryInfo(itemId, vendor, hwType, request);
    //console.log(`[TapeTopologyFactory] libraries:`, JSON.stringify(libraries.slice(0, 10), null, 2));
    //console.log(`[TapeTopologyFactory] ${hwType}: Libraries`);
    //console.log(`[TapeTopologyFactory] itemId:`, itemId);

    // Get drives for this library
    const drives = await this.getDrives(itemId, vendor, hwType, request);

    // Detect topology type based on hardware
    const topologyType = this.detectTopologyType(hwType);
    //console.log(`[TapeTopologyFactory] ${hwType}: Detected topology type: ${topologyType}`);
    //console.log(`[TapeTopologyFactory] Detected topology type: ${topologyType} for ${hwType}`);

    if (topologyType === TapeTopologyType.LOGICAL_LIBRARIES_DRIVES) {
      // TS4300: LogicalLibraries <-> Drives topology
      const logicalLibraries = await this.getLogicalLibraries(itemId, vendor, hwType, request);
      const connections = await this.getLogicalLibraryConnections(logicalLibraries, drives);

      //console.log(`[TapeTopologyFactory] logicalLibraries:`, JSON.stringify(logicalLibraries.slice(0, 10), null, 2));
      //console.log(`[TapeTopologyFactory] logicalLibrary connections:`, JSON.stringify(connections.slice(0, 10), null, 2));

      return {
        libraries,
        drives,
        logicalLibraries,
        connections
      };
    } else {
      // TS4500: Drives <-> Ports (SAN topology)
      //const libraries = await this.getLibraryInfo(itemId, vendor, hwType, request);
      //console.log(`[TapeTopologyFactory] libraries:`, JSON.stringify(libraries.slice(0, 10), null, 2));

      const ports = await this.getPorts(itemId, vendor, hwType, request);
      const connections = await this.getWwnConnections(drives, ports);

      //console.log(`[TapeTopologyFactory] ${hwType}: Drives <-> Ports (SAN topology)`);
      return {
        libraries,
        drives,
        ports,
        connections
      };
    }
  }

  /**
   * Get tape library information
   */
  private static async getLibraryInfo(
    itemId: string,
    vendor: string,
    hwType: HwTypeKey,
    request?: Request
  ): Promise<TapeLibraryInfo[]> {

    const whereClause: any = {
      hw_type: hwType,
      subsystem: 'library'
    };

    if (itemId) {
      whereClause.item_id = itemId;
    }

    const libraries = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: whereClause,
        relations: {
          children: {
            _child: true
          }
        }
      });

    // Filter by ACL if request provided
    const filteredLibraries = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, libraries, hwType)
      : libraries;

    return filteredLibraries.map(lib => ({
      item_id: lib.item_id,
      label: lib.label,
      vendor: vendor,
      hwType: hwType,
      serialNumber: lib.alias || 'Unknown', // Use alias as best available
      model: 'Unknown', // Not available in base ObjectItem - would need properties
      status: 'Unknown', // Would need to get from health_status relation
      totalDrives: lib.children?.filter(c => c._child.subsystem === 'drive')?.length || 0,
      totalPorts: 0, // Will be calculated later
      url: new URL().generateFromObject(lib)
    }));
  }

  /**
   * Get tape drives for the library
   * Uses storage_mappings for WWN identification for both TS4300 and TS4500
   * - TS4500 (SAN): FC-attached drives via SAN switches - WWN for SAN topology
   * - TS4300 (SAS): SAS direct attach drives - WWN for LogicalLibrary topology
   */
  private static async getDrives(
    libraryItemId: string,
    vendor: string,
    hwType: HwTypeKey,
    request?: Request
  ): Promise<TapeDrive[]> {

    const drives = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: hwType,
          subsystem: 'drive',
          ...(libraryItemId && {
            parents: {
              parent: libraryItemId
            }
          })
        },
        relations: {
          parents: {
            _parent: true
          },
          properties: false, // Load properties for serial number, location, etc.
          mappings: true    // Load storage mappings for WWN (both TS4300 and TS4500)
        }
      });

    // Filter by ACL if request provided
    const filteredDrives = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, drives, hwType)
      : drives;

    // Convert to TapeDrive format
    const tapeDrives: TapeDrive[] = [];

    for (const drive of filteredDrives) {
      // Get WWN from storage_mappings when available.
      // TS4300: LogicalLibraries <-> Drives topology - node name (target=false) of FC drives with derived WWPN,
      //         otherwise the node name stored as target=true
      // TS4500: Drives <-> Ports (SAN topology) (target=false)
      const driveMapping = hwType === HwTypeKey.IBMTS4300
        ? drive.mappings?.find((mapping) => mapping.target === false) ?? drive.mappings?.find((mapping) => mapping.target === true)
        : drive.mappings?.find((mapping) => mapping.target === false);
      const wwn = driveMapping?.wwn;

      tapeDrives.push({
        item_id: drive.item_id,
        label: drive.label,
        wwn,  // Optional WWN metadata from storage_mappings
        vendor: vendor,
        url: new URL().generateFromObject(drive)
      });
    }

    return tapeDrives;
  }

  /**
 * Get SAN ports for specific library that might connect to tape drives
 * Connections will be determined later by storage_mappings table
 */
  private static async getPorts(
    libraryItemId: string,
    vendor: string,
    hwType: HwTypeKey,
    request?: Request
  ): Promise<TapePort[]> {

    // Get all port types that might connect to tape drives
    const portSubsystems = ['fcport', 'sasport', 'port', 'feport'];

    const ports = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: In(portSubsystems),
          hw_type: hwType, // Only get ports from same hardware type as the drives
          ...(libraryItemId && {
            parents: {
              parent: libraryItemId
            }
          })
        },
        relations: {
          parents: {
            _parent: true
          },
          properties: true, // Load properties for status, speed, etc.
          mappings: true    // Load storage mappings for WWN (same as other topologies)
        }
      });



    // Filter by ACL if request provided
    const filteredPorts = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, ports)
      : ports;

    // Convert to TapePort format (WWN is optional metadata)
    const tapePorts: TapePort[] = [];

    // Print the first 10 filtered ports
    //console.log(`[TapeTopologyFactory] filteredPorts:`, JSON.stringify(filteredPorts.slice(0, 10), null, 2));

    for (const port of filteredPorts) {
      // Extract properties from the properties relation
      const properties = port.properties || [];
      const propertiesMap = new Map(properties.map(p => [p.property_name, p.property_value]));

      // Get WWN from mappings when available (same pattern as other topologies)
      const portMapping = port.mappings?.find((mapping) => mapping.target === true);

      tapePorts.push({
        item_id: port.item_id,
        label: port.label,
        wwpn: portMapping?.wwn,  // Optional WWN metadata from storage_mappings
        portType: this.mapSubsystemToPortType(port.subsystem),
        vendor: vendor,
        url: new URL().generateFromObject(port),
        logicalLibraryId: port.parents?.[0]?.parent || '' // todo: from properties?
      });
    }

    return tapePorts;
  }

  /**
 * Universal generic method to get WWN-based connections between any source and target objects
 * Supports both ItemRelation-based and property-based connection discovery
 * Works with different WWN field types (wwn vs wwpn)
 */
  private static async getWwnConnectionsGeneric<
    TSource extends { item_id: string;[key: string]: any },
    TTarget extends { item_id: string;[key: string]: any }
  >(
    sources: TSource[],
    targets: TTarget[],
    sourceTarget: boolean = false,  // false for sources, true for targets
    targetTarget: boolean = true,   // true for targets, false for sources
  ): Promise<Array<{
    sourceId: string;
    targetId: string;
    sourceNodeWwn?: string;
    targetNodeWwn?: string;
    connectionType: string;
    quality: number;
    isWwn: boolean;
  }>> {

    const connections: Array<{
      sourceId: string;
      targetId: string;
      sourceNodeWwn?: string;
      targetNodeWwn?: string;
      connectionType: string;
      quality: number;
      isWwn: boolean;
    }> = [];

    try {
      const sourceItemIds = sources.map(s => s.item_id);
      const targetItemIds = targets.map(t => t.item_id);
      const allItemIds = [...sourceItemIds, ...targetItemIds];

      if (allItemIds.length > 0) {
        // Get all storage mappings
        const allMappings = await getDataSource()
          .getRepository(StorageMapping)
          .find({
            where: { item_id: In(allItemIds) }
          });

        // Method 1: Find connections through ItemRelation table
        const itemRelations = await getDataSource()
          .getRepository(ItemRelation)
          .find({
            where: [
              { parent: In(sourceItemIds), child: In(targetItemIds) },
              { child: In(sourceItemIds), parent: In(targetItemIds) }
            ]
          });

        // console.log(`[TapeTopologyFactory] Found ${itemRelations.length} ItemRelations`);

        // Create connections from relations
        for (const relation of itemRelations) {
          const isSourceParent = sourceItemIds.includes(relation.parent);
          const sourceId = isSourceParent ? relation.parent : relation.child;
          const targetId = isSourceParent ? relation.child : relation.parent;

          // Get WWN mappings using target boolean logic
          const sourceMapping = allMappings.find(m => m.item_id === sourceId && m.target === sourceTarget);
          const targetMapping = allMappings.find(m => m.item_id === targetId && m.target === targetTarget);

          const sourceNodeWwn = sourceMapping?.wwn;
          const targetNodeWwn = targetMapping?.wwn;
          const isWwn = Boolean(sourceNodeWwn && targetNodeWwn);

          connections.push({
            sourceId: sourceId,
            targetId: targetId,
            sourceNodeWwn,
            targetNodeWwn,
            connectionType: 'primary',
            quality: 0, // Tape FC ports cannot disturb transfer speed, so quality is 0
            isWwn
          });
        }
      }
    } catch (error) {
      // console.warn('Failed to get WWN connections:', error.message);
    }

    // console.log(`[TapeTopologyFactory] Created ${connections.length} generic connections`);
    return connections;
  }

  /**
   * Get WWN connections between drives and ports (TS4500 SAN topology)
   * Uses universal generic WWN connection method
   */
  private static async getWwnConnections(
    drives: TapeDrive[],
    ports: TapePort[]
  ): Promise<TapeWwnConnection[]> {

    const genericConnections = await this.getWwnConnectionsGeneric(
      drives,
      ports,
      false,  // drives are source (target=false)
      true   // ports are target (target=true)
    );

    // Convert to TapeWwnConnection format
    return genericConnections.map(conn => ({
      driveId: conn.sourceId,
      portId: conn.targetId,
      driveWwn: conn.sourceNodeWwn,
      portWwpn: conn.targetNodeWwn,
      connectionType: 'primary' as const,
      quality: conn.quality,
      isWwn: conn.isWwn
    }));
  }

  /**
   * Map database subsystem to TapePortType enum
   */
  private static mapSubsystemToPortType(subsystem: string): TapePortType {
    switch (subsystem) {
      case 'fcport':
        return TapePortType.FC;
      case 'sasport':
        return TapePortType.SAS;
      case 'feport':
        return TapePortType.FE;
      case 'port':
      default:
        return TapePortType.GENERIC;
    }
  }

  /**
   * Detect topology type based on hardware type
   */
  private static detectTopologyType(hwType: HwTypeKey): TapeTopologyType {
    if (hwType === HwTypeKey.IBMTS4300) {
      return TapeTopologyType.LOGICAL_LIBRARIES_DRIVES;
    } else {
      return TapeTopologyType.SAN_DRIVES_PORTS;
    }
  }

  /**
   * Get logical libraries for TS4300 topology
   * Uses WWN identification from storage_mappings for robust topology connections
   */
  private static async getLogicalLibraries(
    libraryItemId: string,
    vendor: string,
    hwType: HwTypeKey,
    request?: Request
  ): Promise<TapeLogicalLibrary[]> {

    const logicalLibraries = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: hwType,
          subsystem: 'logicallibrary',
          ...(libraryItemId && {
            parents: {
              parent: libraryItemId
            }
          })
        },
        relations: {
          parents: {
            _parent: true
          },
          properties: true,  // Load properties for logicalLibraryNumber, etc.
          mappings: true     // Load storage mappings for WWN identification
        }
      });

    // Filter by ACL if request provided
    const filteredLogicalLibraries = request
      ? await ACLCheck.filterObjectItemsWithRequest(request, logicalLibraries, hwType)
      : logicalLibraries;

    // Convert to TapeLogicalLibrary format
    const tapeLogicalLibraries: TapeLogicalLibrary[] = [];

    for (const lib of filteredLogicalLibraries) {

      // // console.log(`[TapeTopologyFactory] lib:`, JSON.stringify(lib, null, 2));

      // Extract properties from the properties relation
      const properties = lib.properties || [];
      const propertiesMap = new Map(properties.map(p => [p.property_name, p.property_value]));

      // console.log(`[TapeTopologyFactory] propertiesMap:`, JSON.stringify(propertiesMap, null, 2));

      // Get WWN metadata from storage_mappings when available.
      // LogicalLibraries are source (target=false), drives are target (target=true)
      const libMapping = lib.mappings?.find((mapping) => mapping.target === false);
      const wwn = libMapping?.wwn;

      tapeLogicalLibraries.push({
        item_id: lib.item_id,
        label: lib.label,
        wwn,  // Optional WWN metadata from storage_mappings
        logicalLibraryNumber: propertiesMap.get('logicalLibraryNumber') || propertiesMap.get('LogicalLibraryNumber'),
        logicalLibraryName: propertiesMap.get('logicalLibraryName') || lib.label,
        vendor: this.getVendorFromHwType(hwType),
        url: new URL().generateFromObject(lib)
      });
    }

    return tapeLogicalLibraries;
  }

  /**
 * Get connections between logical libraries and drives for TS4300
 * Uses universal generic WWN connection method with property-based fallback for SAS direct attach
 */
  private static async getLogicalLibraryConnections(
    logicalLibraries: TapeLogicalLibrary[],
    drives: TapeDrive[]
  ): Promise<TapeLogicalLibraryConnection[]> {

    // Use universal generic WWN connection method with property-based fallback enabled
    const genericConnections = await this.getWwnConnectionsGeneric(
      logicalLibraries,
      drives,
      false,  // LogicalLibraries are source (target=false)
      true   // Drives are target (target=true)
    );

    // Drive WWN must be the same as on the drive items (getDrives), otherwise WWN based connections don't match
    const driveWwns = new Map(drives.map(drive => [drive.item_id, drive.wwn]));

    // Convert to TapeLogicalLibraryConnection format
    return genericConnections.map(conn => {
      const driveWwn = driveWwns.get(conn.targetId) ?? conn.targetNodeWwn;
      return {
        logicalLibraryId: conn.sourceId,
        driveId: conn.targetId,
        logicalLibraryWwn: conn.sourceNodeWwn,
        driveWwn,
        connectionType: 'assigned' as const,
        quality: conn.quality,
        isWwn: Boolean(conn.sourceNodeWwn && driveWwn)
      };
    });
  }

  /**
   * Get vendor from hardware type
   */
  static getVendorFromHwType(hwType: string): string {
    /*
      IBM: {
    label: 'IBM',
    helpUrl: 'https://xormon.com/install-tape.php#IBMTS4XXX',
    devices: {
      TS4300: { label: 'TS4300 Tape Library', hwType: HwTypeKey.IBMTS4300 },
      TS4500: { label: 'TS4500 Tape Library', hwType: HwTypeKey.IBMTS4500 }
    }
  },*/

    for (const vendor of Object.values(vendorsTape)) {
      if (Object.values(vendor.devices).some(device => device.hwType === hwType)) {
        return vendor.label;
      }
    }
    return 'Unknown';


    // if (hwType.toLowerCase().includes('ibm')) {
    //   return TapeVendor.IBM;
    // } else if (hwType.toLowerCase().includes('quantum')) {
    //   return TapeVendor.QUANTUM;
    // }

    // // Default to IBM for unknown types
    // return TapeVendor.IBM;
  }

  /**
   * Validate hardware type is supported
   */
  static isSupportedHwType(hwType: string): boolean {
    return Object.values(HwTypeKey).includes(hwType as HwTypeKey);
  }
}