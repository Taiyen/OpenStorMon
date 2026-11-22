/**
 * Tape Topology Builder
 *
 * Implements Builder Pattern for constructing Tape Library topologies
 * with validation system and robust error handling
 */

import { TopologyBox, TopologyConnection, TopologyGroup, TopologyItem } from '@dto/pageResponse.dto';
import { TOPOLOGY_ITEM_TYPE, BOX_TYPE } from '@const/pageResponse.constants';
import {
  TapeDrive,
  TapePort,
  TapeLogicalLibrary,
  TapePortType,
  TapeWwnConnection,
  TapeLogicalLibraryConnection,
  TapeLibraryHierarchy,
  TapeTopologyBuilderConfig,
  TapeTopologyBuildResult,
  TapeTopologyItem,
  TapeTopologyGroup,
  TapeTopologyType,
  ValidationLevel
} from '../types/TapeTopologyTypes';
import { TapeValidationOrchestrator } from '../types/TapeValidation';
import { URL } from '../../URL';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Mode } from '@const/topology.constants';
import { TopologyBuilder, createTopologyBuilder } from '../../TopologyBuilder';

/**
 * Main Tape Topology Builder class
 * Implements fluent Builder Pattern with method chaining
 *
 * TOPOLOGY ARCHITECTURES:
 * - TS4500: SAN topology (FC-attached drives via SAN switches) - Drives <-> Ports using WWN
 * - TS4300: SAS Direct Attach (point-to-point, L-Port configuration) - LogicalLibraries <-> Drives using WWN
 *
 * Both architectures use WWN identification from storage_mappings.
 */
export class TapeTopologyBuilder {
  private drives: TapeDrive[] = [];
  private ports: TapePort[] = [];
  private logicalLibraries: TapeLogicalLibrary[] = [];
  private connections: TapeWwnConnection[] | TapeLogicalLibraryConnection[] = [];
  private config: TapeTopologyBuilderConfig;
  private validator: TapeValidationOrchestrator;

  constructor(config: TapeTopologyBuilderConfig) {
    this.config = {
      ...config
    };
    this.validator = new TapeValidationOrchestrator();
  }

  /**
   * Add tape drives to the topology
   */
  withDrives(drives: TapeDrive[]): TapeTopologyBuilder {
    this.drives = [...drives];
    return this;
  }

  /**
   * Add SAN ports to the topology
   */
  withPorts(ports: TapePort[]): TapeTopologyBuilder {
    this.ports = [...ports];
    return this;
  }

  /**
   * Add logical libraries to the topology (for TS4300)
   */
  withLogicalLibraries(logicalLibraries: TapeLogicalLibrary[]): TapeTopologyBuilder {
    this.logicalLibraries = [...logicalLibraries];
    return this;
  }

  /**
   * Add WWN connections between drives and ports (for TS4500)
   */
  withConnections(connections: TapeWwnConnection[]): TapeTopologyBuilder {
    this.connections = [...connections];
    return this;
  }

  /**
   * Add connections between logical libraries and drives (for TS4300)
   */
  withLogicalLibraryConnections(connections: TapeLogicalLibraryConnection[]): TapeTopologyBuilder {
    this.connections = [...connections];
    return this;
  }

  /**
   * Build the complete topology with validation
   */
  async build(): Promise<TapeTopologyBuildResult> {
    const startTime = Date.now();

    try {
      // Run validation - only validate WWN connections for now, LogicalLibrary connections don't need WWN validation
      const connectionsForValidation = Array.isArray(this.connections) && this.connections.length > 0 && 'portWwpn' in this.connections[0]
        ? this.connections as TapeWwnConnection[]
        : [];

      const validations = this.validator.validateAll({
        drives: this.drives,
        ports: this.ports,
        connections: connectionsForValidation,
        vendor: this.config.vendor,
        hwType: this.config.hwType,
      });

      const summary = this.validator.getSummary(validations);

      // Check for hard failures
      if (!summary.canBuild) {
        const hardErrors = validations
          .filter(v => v.level === ValidationLevel.HARD && !v.passed)
          .map(v => v.message);

        return {
          topology: this.createEmptyTopology(),
          validations,
          warnings: [],
          errors: hardErrors,
          buildTimeMs: Date.now() - startTime
        };
      }

      // Build topology
      const topology = await this.buildTopology();


      return {
        topology,
        validations,
        warnings: [], // TODO add warnings
        errors: [],
        buildTimeMs: Date.now() - startTime
      };

    } catch (error) {
      return {
        topology: this.createEmptyTopology(),
        validations: [],
        warnings: [],
        errors: [`Build failed: ${error.message}`],
        buildTimeMs: Date.now() - startTime
      };
    }
  }

  /**
   * Build the main topology structure
   */
  private async buildTopology(): Promise<TopologyBox> {
    // Auto-detect topology type if not specified
    const topologyType = this.detectTopologyType();

    //console.log(`[TapeTopologyBuilder] Building ${topologyType} topology for ${this.config.hwType}`);

    if (topologyType === TapeTopologyType.LOGICAL_LIBRARIES_DRIVES) {
      return this.buildLogicalLibraryTopology();
    } else {
      return this.buildSanTopology();
    }
  }

  /**
   * Detect topology type based on available data and hardware type
   */
  private detectTopologyType(): TapeTopologyType {
    // Use explicit config if set
    if (this.config.topologyType) {
      return this.config.topologyType;
    }

    // Auto-detect based on hardware type and available data
    if (this.config.hwType === HwTypeKey.IBMTS4300 || this.logicalLibraries.length > 0) {
      return TapeTopologyType.LOGICAL_LIBRARIES_DRIVES;
    } else {
      return TapeTopologyType.SAN_DRIVES_PORTS;
    }
  }

  /**
   * Build SAN topology (TS4500: Drives <-> Ports)
   */
  private async buildSanTopology(): Promise<TopologyBox> {
    // Create topology groups
    const driveGroup = this.createDriveGroup();
    const portGroups = this.createPortGroups();

    // Create connections
    const topologyConnections = this.createTopologyConnectionWwns();

    // Determine display order
    const order = this.createDisplayOrder(driveGroup, portGroups);

    const topologyBuilder = createTopologyBuilder()
      .addGroup(driveGroup.label, driveGroup.type, driveGroup.children);

    for (const portGroup of portGroups) {
      topologyBuilder.addGroup(portGroup.label, portGroup.type, portGroup.children);
    }

    for (const conn of topologyConnections) {
      topologyBuilder.addConnection(
        conn.source,
        conn.destination,
        conn.sourceType,
        conn.destinationType,
        conn.percent,
        conn.isWwn,
        conn.text
      );
    }

    topologyBuilder.setOrder(order);
    this.dropRedundantOverview(topologyBuilder);

    return await topologyBuilder.build();
  }

  /**
   * Build Logical Library topology (TS4300: LogicalLibraries ↔ Drives)
   */
  private async buildLogicalLibraryTopology(): Promise<TopologyBox> {
    // Create topology groups
    const logicalLibraryGroup = this.createLogicalLibraryGroup();
    const driveGroup = this.createDriveGroup();

    // Create connections
    const topologyConnections = this.createLogicalLibraryTopologyConnectionWwns();

    // Determine display order
    const order = this.createLogicalLibraryDisplayOrder(logicalLibraryGroup, driveGroup);

    const topologyBuilder = createTopologyBuilder()
      .addGroup(logicalLibraryGroup.label, logicalLibraryGroup.type, logicalLibraryGroup.children)
      .addGroup(driveGroup.label, driveGroup.type, driveGroup.children);

    for (const conn of topologyConnections) {
      topologyBuilder.addConnection(
        conn.source,
        conn.destination,
        conn.sourceType,
        conn.destinationType,
        conn.percent,
        conn.isWwn,
        conn.text
      );
    }

    topologyBuilder.setOrder(order);
    this.dropRedundantOverview(topologyBuilder);

    return await topologyBuilder.build();
  }

  /**
   * Drive, port and logical-library items have no nested children, so Overview
   * and All connections render the same layers. Keep All connections.
   */
  private dropRedundantOverview(topologyBuilder: TopologyBuilder): void {
    topologyBuilder.setExclude([Mode.PARENT]);
  }

  /**
   * Create simple test topology with 1 drive + 1 port + 1 connection
   */
  private createTestTopology(): TopologyBox {
    //console.log(`[TapeTopology] createTestTopology() called - creating test data`);

    // Create test drive
    const testDrive: TopologyItem = {
      label: '*** UPDATED TEST DRIVE ***',
      id: 'test_drive_001',
      wwn: '5005076044252615',
      url: '/test/drive/001',
      childrenLabel: "Drive Port",
      children: [{
        label: '*** UPDATED TEST DRIVE ***',
        id: 'test_drive_001',
        wwn: '5005076044252615',
        url: '/test/drive/001'
      }]
    };

    // Create test port
    const testPort: TopologyItem = {
      label: 'Test FC Port 1',
      id: 'test_port_001',
      wwn: '50050760446526FE',
      url: '/test/port/001',
      childrenLabel: "Port",
      children: [{
        label: 'Test FC Port 1',
        id: 'test_port_001',
        wwn: '50050760446526FE',
        url: '/test/port/001'
      }]
    };

    // Create groups
    const driveGroup: TopologyGroup = {
      label: 'Tape Drives',
      type: TOPOLOGY_ITEM_TYPE['tape-drive'],
      children: [testDrive]
    };

    const portGroup: TopologyGroup = {
      label: 'FC Ports',
      type: TOPOLOGY_ITEM_TYPE['tape-port'],
      children: [testPort]
    };

    // Create test connection
    const testConnection: TopologyConnection = {
      sourceId: '5005076044252615',      // Drive WWN
      destinationId: '50050760446526FE', // Port WWN
      sourceType: TOPOLOGY_ITEM_TYPE['tape-drive'],
      destinationType: TOPOLOGY_ITEM_TYPE['tape-port'],
      percent: 0,
      text: '',
      isWwn: false
    };

    return {
      type: BOX_TYPE.TopologyBox,
      groups: [driveGroup, portGroup],
      connections: [testConnection],
      layouts: [
        {
          label: 'All connections',
          default: true,
          layout: [
            {
              type: 'tape-drive',
              nest: ['child']
            },
            {
              type: 'tape-port',
              nest: ['child']
            }
          ]
        }
      ],
      limit: 100,
      schema: 'default'
    };
  }

  /**
   * Create drives topology group (standard TopologyGroup format)
   */
  private createDriveGroup(): TopologyGroup {
    const driveItems: TopologyItem[] = this.drives.map(drive => {
      const driveItem: TopologyItem = {
        label: drive.label,
        id: drive.item_id,
        url: drive.url || this.generateDriveUrl(drive)
      };
      if (drive.wwn) {
        driveItem.wwn = drive.wwn;
      }

      return driveItem;
    });

    return {
      label: 'Tape Drives',
      type: TOPOLOGY_ITEM_TYPE['tape-drive'],
      children: driveItems
    };
  }

  /**
   * Create port topology groups (standard TopologyGroup format)
   */
  private createPortGroups(): TopologyGroup[] {
    const portsByType = this.groupPortsByType();
    const groups: TopologyGroup[] = [];

    for (const [portType, ports] of portsByType.entries()) {
      const sanConnections = this.connections as TapeWwnConnection[];
      const portsToInclude = ports.filter(port => sanConnections.some(c => c.portId === port.item_id));

      if (portsToInclude.length === 0) continue;

      const portItems: TopologyItem[] = portsToInclude.map(port => {
        const portItem: TopologyItem = {
          label: port.label,
          id: port.item_id,
          url: port.url || this.generatePortUrl(port)
        };
        if (port.wwpn) {
          portItem.wwn = port.wwpn;
        }
        return portItem;
      });

      groups.push({
        label: this.getPortGroupLabel(portType),
        type: TOPOLOGY_ITEM_TYPE['tape-port'],
        children: portItems
      });
    }

    return groups;
  }

  /**
   * Group ports by their type
   */
  private groupPortsByType(): Map<TapePortType, TapePort[]> {
    const groups = new Map<TapePortType, TapePort[]>();

    for (const port of this.ports) {
      if (!groups.has(port.portType)) {
        groups.set(port.portType, []);
      }
      groups.get(port.portType)!.push(port);
    }

    return groups;
  }

  /**
   * Create topology connections using standard SAN approach
   * Tape drives are SAN devices, so use standard SAN topology pattern
   */
  private createTopologyConnectionWwns(): Array<{
    source: string;
    destination: string;
    sourceType: string;
    destinationType: string;
    percent: number;
    text: string;
    isWwn: boolean;
  }> {
    const sanConnections = this.connections as TapeWwnConnection[];
    return sanConnections.map(conn => {
      const useWwn = Boolean(conn.isWwn && conn.driveWwn && conn.portWwpn);
      return {
        source: useWwn ? conn.driveWwn! : conn.driveId,
        destination: useWwn ? conn.portWwpn! : conn.portId,
        sourceType: TOPOLOGY_ITEM_TYPE['tape-drive'],
        destinationType: TOPOLOGY_ITEM_TYPE['tape-port'],
        percent: Math.round(conn.quality || 0),
        text: '',
        isWwn: useWwn
      };
    });
  }
  /**
   * Create display order for topology layout
   */
  private createDisplayOrder(driveGroup: TopologyGroup, portGroups: TopologyGroup[]): string[][] {
    const order: string[][] = [];

    // First row: Drives
    order.push([driveGroup.type]);

    // Second row: All port groups
    if (portGroups.length > 0) {
      order.push(portGroups.map(g => g.type));
    }

    return order;
  }

  /**
   * Generate URL for drive detail page
   */
  private generateDriveUrl(drive: TapeDrive): string {
    try {
      return URL.generate(this.config.hwType, 'drive', drive.item_id);
    } catch (error) {
      return `/device/${this.config.hwType}/drive?item_id=${drive.item_id}`;
    }
  }

  /**
   * Generate URL for port detail page
   */
  private generatePortUrl(port: TapePort): string {
    try {
      const portTypePath = port.portType === TapePortType.FC ? 'fcport' :
        port.portType === TapePortType.SAS ? 'sasport' : 'port';
      return URL.generate(this.config.hwType, portTypePath, port.item_id);
      // return `/device/${this.config.hwType}/${portTypePath}?item_id=${port.item_id}`;
      //https://10.22.111.156/tape/ibmts4500/fcports-configuration?item_id=00d40a2a-b250-457b-8df6-6f4efc97158f_hp0bonsatl128a0-N0
      //https://10.22.111.156/tape/ibmts4500/sasports-configuration?item_id=00d40a2a-b250-457b-8df6-6f4efc97158f_hp0bonsatl128a0-N0
    } catch (error) {
      return `/device/${this.config.hwType}/port?item_id=${port.item_id}`;
    }
  }

  /**
   * Get human-readable label for port group
   */
  private getPortGroupLabel(portType: TapePortType): string {
    switch (portType) {
      case TapePortType.FC:
        return 'FC Ports';
      case TapePortType.SAS:
        return 'SAS Ports';
      case TapePortType.FE:
        return 'Frontend Ports';
      case TapePortType.GENERIC:
      default:
        return 'SAN Ports';
    }
  }

  /**
   * Create empty topology for error cases
   */
  private createEmptyTopology(): TopologyBox {
    return {
      type: BOX_TYPE.TopologyBox,
      groups: [],
      connections: [],
      layouts: [
        {
          label: 'All connections',
          default: true,
          layout: []
        }
      ],
      limit: 100,
      schema: 'default'
    };
  }

  /**
   * Create logical library topology group (TS4300)
   * Uses WWN identification for robust topology connections
   */
  private createLogicalLibraryGroup(): TopologyGroup {
    const logicalLibraryItems: TopologyItem[] = this.logicalLibraries.map(lib => {
      const libItem: TopologyItem = {
        label: lib.label,
        id: lib.item_id,
        url: lib.url || this.generateLogicalLibraryUrl(lib)
      };
      if (lib.wwn) {
        libItem.wwn = lib.wwn;
      }
      return libItem;
    });

    return {
      label: 'Logical Libraries',
      type: TOPOLOGY_ITEM_TYPE['tape-library'],  // Use existing tape-library type
      children: logicalLibraryItems
    };
  }

  /**
 * Create topology connections for LogicalLibrary topology (TS4300)
 * Uses WWN-based connections for robust topology identification
 */
  private createLogicalLibraryTopologyConnectionWwns(): Array<{
    source: string;
    destination: string;
    sourceType: string;
    destinationType: string;
    percent?: number;
    text: string;
    isWwn: boolean;
  }> {
    const logicalConnections = this.connections as TapeLogicalLibraryConnection[];

    return logicalConnections.map(conn => {
      const useWwn = Boolean(conn.isWwn && conn.logicalLibraryWwn && conn.driveWwn);
      return {
        source: useWwn ? conn.logicalLibraryWwn! : conn.logicalLibraryId,
        destination: useWwn ? conn.driveWwn! : conn.driveId,
        sourceType: TOPOLOGY_ITEM_TYPE['tape-library'],
        destinationType: TOPOLOGY_ITEM_TYPE['tape-drive'],
        text: '',
        isWwn: useWwn
      };
    });
  }

  /**
   * Create display order for LogicalLibrary topology layout
   */
  private createLogicalLibraryDisplayOrder(logicalLibraryGroup: TopologyGroup, driveGroup: TopologyGroup): string[][] {
    return [
      [logicalLibraryGroup.type],  // First row: Logical Libraries
      [driveGroup.type]            // Second row: Drives
    ];
  }

  /**
   * Generate URL for logical library detail page
   */
  private generateLogicalLibraryUrl(lib: TapeLogicalLibrary): string {
    try {
      return URL.generate(this.config.hwType, 'logical-library-configuration', lib.item_id);
    } catch (error) {
      return `/device/${this.config.hwType}/logical-library-configuration?item_id=${lib.item_id}`;
    }
  }

  /**
   * Static factory method
   */
  static async buildFor(
    vendor: string,
    hwType: HwTypeKey,
    hierarchy: TapeLibraryHierarchy
  ): Promise<TapeTopologyBuildResult> {
    const config: TapeTopologyBuilderConfig = {
      vendor,
      hwType
    };

    const builder = new TapeTopologyBuilder(config)
      .withDrives(hierarchy.drives);

    // Add logical libraries and connections for library topology (TS4300)
    if (hwType === HwTypeKey.IBMTS4300) {
      // TS4300: LogicalLibraries <-> Drives topology
      if (hierarchy.logicalLibraries?.length > 0) {
        builder.withLogicalLibraries(hierarchy.logicalLibraries);
      }
      if (hierarchy.connections?.length > 0) {
        builder.withLogicalLibraryConnections(hierarchy.connections as TapeLogicalLibraryConnection[]);
      }
    } else {
      // TS4500: Drives <-> Ports topology
      if (hierarchy.ports?.length > 0) {
        builder.withPorts(hierarchy.ports);
      }
      if (hierarchy.connections?.length > 0) {
        builder.withConnections(hierarchy.connections as TapeWwnConnection[]);
      }
    }

    return await builder.build();
  }
}