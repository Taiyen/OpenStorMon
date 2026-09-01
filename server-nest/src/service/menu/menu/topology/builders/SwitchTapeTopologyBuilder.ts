/**
 * Switch-Tape Topology Builder
 *
 * Implements Builder Pattern for constructing SAN Switch → Tape Library topologies
 * with validation system and robust error handling
 */

import { TopologyBox, TopologyGroup, TopologyItem } from '@xormon/common/pageResponse.dto';
import { TOPOLOGY_ITEM_TYPE } from '@xormon/common/constants/pageResponse.constants';
import {
  SanSwitch,
  SanPort,
  TapeDevice,
  TapeDevicePort,
  SwitchTapeConnection,
  SwitchTapeHierarchy,
  SwitchTapeBuilderConfig,
  SwitchTapeBuildResult,
  ValidationLevel,
  ValidationResult
} from '../types/SwitchTapeTopologyTypes';
import { URL } from '../../URL';
import { createTopologyBuilder } from '../../TopologyBuilder';

/**
 * Main Switch-Tape Topology Builder class
 * Implements fluent Builder Pattern with method chaining
 *
 * TOPOLOGY ARCHITECTURE:
 * - SAN Switches: Fibre Channel switches with ports
 * - Tape Devices: IBM TS4500 libraries with FC-attached ports/drives
 * - Connections: WWN-based mapping via storage_mappings table
 * - Layout: SAN Switches (left) <-> Tape Libraries (right)
 */
export class SwitchTapeTopologyBuilder {
  private switches: SanSwitch[] = [];
  private sanPorts: SanPort[] = [];
  private tapeDevices: TapeDevice[] = [];
  private tapePorts: TapeDevicePort[] = [];
  private connections: SwitchTapeConnection[] = [];
  private config: SwitchTapeBuilderConfig;

  constructor(config: SwitchTapeBuilderConfig = {}) {
    this.config = {
      limit: 100,
      ...config
    };
  }

  /**
   * Add SAN switches to the topology
   */
  withSwitches(switches: SanSwitch[]): SwitchTapeTopologyBuilder {
    this.switches = [...switches];
    return this;
  }

  /**
   * Add SAN ports to the topology
   */
  withSanPorts(sanPorts: SanPort[]): SwitchTapeTopologyBuilder {
    this.sanPorts = [...sanPorts];
    return this;
  }

  /**
   * Add tape devices to the topology
   */
  withTapeDevices(tapeDevices: TapeDevice[]): SwitchTapeTopologyBuilder {
    this.tapeDevices = [...tapeDevices];
    return this;
  }

  /**
   * Add tape ports to the topology
   */
  withTapePorts(tapePorts: TapeDevicePort[]): SwitchTapeTopologyBuilder {
    this.tapePorts = [...tapePorts];
    return this;
  }

  /**
   * Add connections between SAN ports and tape ports
   */
  withConnections(connections: SwitchTapeConnection[]): SwitchTapeTopologyBuilder {
    this.connections = [...connections];
    return this;
  }

  /**
   * Build the complete topology with validation
   */
  async build(): Promise<SwitchTapeBuildResult> {
    const startTime = Date.now();

    try {
      // Run validation
      const validations = this.validateInputs();
      const { canBuild, errors } = this.processValidations(validations);

      if (!canBuild) {
        return {
          topology: await this.createEmptyTopology(),
          connections: [],
          warnings: [],
          errors,
          buildTimeMs: Date.now() - startTime,
          switchCount: 0,
          tapeDeviceCount: 0,
          connectionCount: 0
        };
      }

      // Build topology
      const topology = await this.buildTopology();

      return {
        topology,
        connections: this.connections,
        warnings: [], // TODO: Add warnings from validation
        errors: [],
        buildTimeMs: Date.now() - startTime,
        switchCount: this.switches.length,
        tapeDeviceCount: this.tapeDevices.length,
        connectionCount: this.connections.length
      };

    } catch (error) {
      return {
        topology: await this.createEmptyTopology(),
        connections: [],
        warnings: [],
        errors: [`Build failed: ${error.message}`],
        buildTimeMs: Date.now() - startTime,
        switchCount: 0,
        tapeDeviceCount: 0,
        connectionCount: 0
      };
    }
  }

  /**
   * Build the main topology structure
   *
   * Uses the shared TopologyBuilder helper so that WWN-based connections
   * are automatically resolved to the matching child `id` via findNodeByWwn.
   * The FE topology processor (buildGroupDeviceLookup) indexes children by
   * `ch.id` only, so sourceId/destinationId in the final TopologyConnection
   * must be node IDs - not raw WWNs.
   */
  private async buildTopology(): Promise<TopologyBox> {
    const switchGroups = this.createSwitchGroups();
    const tapeGroups = this.createTapeGroups();

    const topologyBuilder = createTopologyBuilder()
      .setLimit(this.config.limit || 100)
      .setSchema(this.config.schema || 'default');

    for (const group of switchGroups) {
      topologyBuilder.addGroup(group.label, group.type, group.children);
    }
    for (const group of tapeGroups) {
      topologyBuilder.addGroup(group.label, group.type, group.children);
    }

    // Pass WWNs with isWwn=true; TopologyBuilder.resolveConnections
    // will look up node.id by WWN for both source and destination.
    const limit = this.config.limit || 100;
    const connectionsToAdd = this.connections.slice(0, limit);
    for (const conn of connectionsToAdd) {
      topologyBuilder.addConnection(
        conn.sanPortWwn,
        conn.tapePortWwn,
        TOPOLOGY_ITEM_TYPE.san,
        TOPOLOGY_ITEM_TYPE.tape,
        this.calculateConnectionPercent(conn),
        true,
        this.generateConnectionText(conn)
      );
    }

    topologyBuilder.setOrder([
      [TOPOLOGY_ITEM_TYPE.san],
      [TOPOLOGY_ITEM_TYPE.tape]
    ]);

    return await topologyBuilder.build();
  }

  /**
   * Create SAN switch topology groups
   */
  private createSwitchGroups(): TopologyGroup[] {
    // Group switches by type/vendor if needed, or create single group
    const switchItems: TopologyItem[] = this.switches
      .filter(sw => this.hasConnectedPorts(sw))
      .map(sw => this.createSwitchItem(sw))
      .filter(item => item.children && item.children.length > 0); // Filter out items without children

    if (switchItems.length === 0) return [];

    return [{
      label: 'SAN Switches',
      type: TOPOLOGY_ITEM_TYPE.san,
      children: switchItems
    }];
  }

  /**
   * Create tape device topology groups
   */
  private createTapeGroups(): TopologyGroup[] {
    // Group tape devices, potentially by vendor/type
    const tapeItems: TopologyItem[] = this.tapeDevices
      .filter(dev => this.hasConnectedTapePorts(dev))
      .map(dev => this.createTapeDeviceItem(dev))
      .filter(item => item.children && item.children.length > 0); // Filter out items without children

    if (tapeItems.length === 0) return [];

    return [{
      label: 'Tape Libraries',
      type: TOPOLOGY_ITEM_TYPE.tape,
      children: tapeItems
    }];
  }

  /**
   * Create switch topology item with connected ports as children
   */
  private createSwitchItem(sw: SanSwitch): TopologyItem {
    const connectedPorts = this.sanPorts.filter(p =>
      p.switchId === sw.item_id && this.isPortConnected(p)
    );

    const children: TopologyItem[] = connectedPorts.map(port => ({
      label: port.label,
      id: port.item_id,
      wwn: port.wwn,
      url: port.url || this.generateSanPortUrl(port)
    }));

    const switchItem: TopologyItem = {
      label: sw.label,
      id: sw.item_id,
      url: sw.url || this.generateSwitchUrl(sw)
    };

    // Only add children and childrenLabel if there are actual children
    if (children.length > 0) {
      switchItem.children = children;
      switchItem.childrenLabel = 'Port';
    }

    return switchItem;
  }

  /**
   * Create tape device topology item with connected ports as children
   */
  private createTapeDeviceItem(dev: TapeDevice): TopologyItem {
    const connectedPorts = this.tapePorts.filter(p =>
      p.deviceId === dev.item_id && this.isTapePortConnected(p)
    );

    const children: TopologyItem[] = connectedPorts.map(port => ({
      label: port.label,
      id: port.item_id,
      wwn: port.wwn,
      url: port.url || this.generateTapePortUrl(port)
    }));

    const tapeDeviceItem: TopologyItem = {
      label: dev.label,
      id: dev.item_id,
      url: dev.url || this.generateTapeDeviceUrl(dev)
    };

    // Only add children and childrenLabel if there are actual children
    if (children.length > 0) {
      tapeDeviceItem.children = children;
      tapeDeviceItem.childrenLabel = connectedPorts[0]?.subsystem === 'drive' ? 'Drive' : 'Port';
    }

    return tapeDeviceItem;
  }

  /**
   * Calculate connection utilization percentage
   * Simplified - no heatmaps for switch-tape topology
   */
  private calculateConnectionPercent(conn: SwitchTapeConnection): number {
    return 0; // Always 0 - no performance data needed for switch-tape
  }

  /**
   * Generate connection text/label
   */
  private generateConnectionText(conn: SwitchTapeConnection): string {
    if (conn.connectionType === 'backup') return 'Backup';
    if (conn.connectionType === 'shared') return 'Shared';
    return '';
  }

  /**
   * Check if switch has connected ports
   */
  private hasConnectedPorts(sw: SanSwitch): boolean {
    return this.sanPorts.some(p => p.switchId === sw.item_id && this.isPortConnected(p));
  }

  /**
   * Check if tape device has connected ports
   */
  private hasConnectedTapePorts(dev: TapeDevice): boolean {
    return this.tapePorts.some(p => p.deviceId === dev.item_id && this.isTapePortConnected(p));
  }

  /**
   * Check if SAN port is connected
   */
  private isPortConnected(port: SanPort): boolean {
    return this.connections.some(c => c.sanPortWwn === port.wwn);
  }

  /**
   * Check if tape port is connected
   */
  private isTapePortConnected(port: TapeDevicePort): boolean {
    return this.connections.some(c => c.tapePortWwn === port.wwn);
  }

  /**
   * Generate URLs for different device types
   */
  private generateSwitchUrl(sw: SanSwitch): string {
    try {
      return URL.generate(sw.hwType, 'device', sw.item_id);
    } catch (error) {
      return `/device/${sw.hwType}/device-overview?item_id=${sw.item_id}`;
    }
  }

  private generateSanPortUrl(port: SanPort): string {
    try {
      const portTypePath = port.portType === 'fcport' ? 'fcport' : 'port';
      return URL.generate('san', portTypePath, port.item_id);
    } catch (error) {
      return `/device/san/port?item_id=${port.item_id}`;
    }
  }

  private generateTapeDeviceUrl(dev: TapeDevice): string {
    try {
      return URL.generate(dev.hwType, 'device', dev.item_id);
    } catch (error) {
      return `/device/${dev.hwType}/device-overview?item_id=${dev.item_id}`;
    }
  }

  private generateTapePortUrl(port: TapeDevicePort): string {
    try {
      const portTypePath = port.portType === 'drive' ? 'drive' : 'port';
      return URL.generate('tape', portTypePath, port.item_id);
    } catch (error) {
      return `/device/tape/port?item_id=${port.item_id}`;
    }
  }

  /**
   * Validate inputs
   */
  private validateInputs(): ValidationResult[] {
    const validations: ValidationResult[] = [];

    // Check for basic data
    if (this.switches.length === 0) {
      validations.push({
        level: ValidationLevel.HARD,
        message: 'No SAN switches found',
        passed: false,
        field: 'switches'
      });
    }

    if (this.tapeDevices.length === 0) {
      validations.push({
        level: ValidationLevel.HARD,
        message: 'No tape devices found',
        passed: false,
        field: 'tapeDevices'
      });
    }

    if (this.connections.length === 0) {
      validations.push({
        level: ValidationLevel.SOFT,
        message: 'No connections found between SAN and tape devices',
        passed: false,
        field: 'connections'
      });
    }

    return validations;
  }

  /**
   * Process validation results
   */
  private processValidations(validations: ValidationResult[]): { canBuild: boolean; errors: string[] } {
    const hardErrors = validations
      .filter(v => v.level === ValidationLevel.HARD && !v.passed)
      .map(v => v.message);

    return {
      canBuild: hardErrors.length === 0,
      errors: hardErrors
    };
  }

  /**
   * Create empty topology for error cases
   */
  private async createEmptyTopology(): Promise<TopologyBox> {
    return createTopologyBuilder()
      .setLimit(this.config.limit || 100)
      .setSchema(this.config.schema || 'default')
      .build();
  }

  /**
   * Static factory method for building
   */
  static async buildFor(
    hierarchy: SwitchTapeHierarchy,
    config: SwitchTapeBuilderConfig = {}
  ): Promise<SwitchTapeBuildResult> {
    const builder = new SwitchTapeTopologyBuilder(config)
      .withSwitches(hierarchy.switches)
      .withSanPorts(hierarchy.sanPorts)
      .withTapeDevices(hierarchy.tapeDevices)
      .withTapePorts(hierarchy.tapePorts)
      .withConnections(hierarchy.connections);

    return await builder.build();
  }
}