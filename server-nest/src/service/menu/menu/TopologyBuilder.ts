import { BOX_TYPE } from '@const/pageResponse.constants';
import { LEAF_TYPE, Mode, TMode } from '@const/topology.constants';
import {
  TopologyBox,
  TopologyConnectionWwn,
  TopologyConnection,
  TopologyGroup,
  TopologyItem,
  Layout,
  Layer
} from '@dto/pageResponse.dto';
import { Status } from '@dto/healthStatus.dto';
import { ACLCheck } from "../../acl/ACLCheck";
import { App } from "../../configuration/App";
import { TopologyItemBuilder } from './TopologyItemBuilder';
import { Request } from "express";


/**
 * Configuration interface for TopologyBuilder
 */
interface TopologyBuilderConfig {
  limit?: number;
  exclude?: TMode[];
  schema?: 'default' | 'template';
  layouts: Layout[];
}

export interface CustomLayout {
  label: string;
  excludeTypes: string[];
  default?: boolean;
}

/**
 * Topology validation error class
 */
export class TopologyValidationError extends Error {
  public readonly errors: string[];

  constructor(errors: string[]) {
    super(`Topology validation failed: ${errors.join(', ')}`);
    this.name = 'TopologyValidationError';
    this.errors = errors;
  }
}

/**
 * TopologyBuilder - Builder pattern for creating topologies with automatic validation
 *
 * Provides a clean and robust way to create TopologyBox objects with automatic
 * connection validation and consistency checks.
 *
 * @example
 * const topology = new TopologyBuilder()
 *   .setLimit(100)
 *   .addGroup('servers', 'server', serverItems)
 *   .addGroup('switches', 'switch', switchItems)
 *   .addConnection('server1', 'switch1', 'server', 'switch', 85.5, true)
 *   .setOrder([['server'], ['switch']])
 *   .build();
 */
export class TopologyBuilder {
  private request: Request; // ACL
  private itemIds: Set<string> = new Set(); // ACL
  private groups: Map<string, TopologyGroup> = new Map();
  private connections: TopologyConnectionWwn[] = [];
  private order: string[][] = [];
  private debug = false; // Set to true to enable debug logging
  private config: TopologyBuilderConfig = {
    limit: 100,
    exclude: [],
    schema: 'default',
    layouts: []
  };
  private customLayouts: CustomLayout[] = [];
  private defaultLayouts = {
    overview: true,
    all: true
  }


  /**
   * Sets the request for ACL purposes
   */
  setAcl(request: Request) {
    this.request = request;
    return this;
  }

  /**
   * Sets the maximum number of items for display without warning
   */
  setLimit(limit: number): this {
    this.config.limit = limit;
    return this;
  }

  /**
   * Sets modes to be excluded from UI
   */
  setExclude(exclude: TMode[]): this {
    this.config.exclude = exclude;
    return this;
  }

  /**
   * Sets the schema type for the topology
   */
  setSchema(schema: 'default' | 'template'): this {
    this.config.schema = schema;
    return this;
  }

  setLayouts(layouts: CustomLayout[], useDefaults: { overview: boolean, all: boolean; }): this {
    this.customLayouts = layouts;
    if (useDefaults?.overview !== undefined) {
      this.defaultLayouts.overview = useDefaults.overview;
    }
    if (useDefaults?.all !== undefined) {
      this.defaultLayouts.all = useDefaults.all;
    }
    return this;
  }

  /**
   * Adds a group to the topology
   *
   * @param label Group label
   * @param type Group type (from TOPOLOGY_ITEM_TYPE)
   * @param items Items in the group (TopologyItem or TopologyItemBuilder instances)
   */
  addGroup(label: string, type: string, items: Array<TopologyItem | TopologyItemBuilder>): this {
    // Convert builders to items
    const processedItems = items.map(item =>
      item instanceof TopologyItemBuilder ? item.build() : item
    );

    const group: TopologyGroup = {
      label,
      type,
      children: [...processedItems] // Create copy for immutability
    };

    this.groups.set(type, group);
    return this;
  }

  /**
   * Adds a connection between two nodes
   *
   * @param source Source node identifier — ID when isWwn=false (default), WWN when isWwn=true
   * @param destination Destination node identifier — ID when isWwn=false (default), WWN when isWwn=true
   * @param sourceType Source node type
   * @param destinationType Destination node type
   * @param percent Connection utilization percentage
   * @param isWwn When true, source/destination are WWNs that get resolved to IDs at build() time
   * @param text Optional descriptive text
   * @param hs Optional health status of the connection
   */
  addConnection(
    source: string,
    destination: string,
    sourceType: string,
    destinationType: string,
    percent?: number,
    isWwn: boolean = false,
    text: string = '',
    hs?: Status
  ): this {
    const connection: TopologyConnectionWwn = {
      sourceWwn: source,
      destinationWwn: destination,
      sourceType,
      destinationType,
      percent,
      text,
      isWwn,
      hs
    };

    this.connections.push(connection);
    return this;
  }

  /**
   * Adds multiple connections at once
   */
  addConnections(connections: TopologyConnectionWwn[]): this {
    this.connections.push(...connections);
    return this;
  }

  /**
   * Sets the display order of groups
   *
   * @param order Array of group type arrays defining the order
   */
  setOrder(order: string[][]): this {
    this.order = order.map(level => [...level]); // Deep copy
    return this;
  }

  /**
   * Checks if a node with the given WWN exists in any group
   */
  private nodeExists(wwn: string, id: string): boolean {
    for (const group of this.groups.values()) {
      if (this.findNodeInGroup(group, wwn, id)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Recursively searches for a node with the given WWN in children array
   */
  private findNodeInChildren(item: TopologyItem, wwn: string, id: string): TopologyItem | null {
    for (const childItem of item.children) {
      // Check directly at item level
      if (childItem.wwn === wwn || childItem.id === id) {
        return childItem;
      }

      // Recursive check in children
      if (childItem.children) {
        const found = this.findNodeInChildren(childItem, wwn, id);
        if (found) {
          return found;
        }
      }
    }

    return null;
  }

  /**
   * Recursively searches for a node with the given WWN in a group and its subgroups
   */
  private findNodeInGroup(group: TopologyGroup, wwn: string, id: string): TopologyItem | null {
    for (const item of group.children) {
      // Check directly at item level
      if (item.wwn === wwn || item.id === id) {
        return item;
      }

      // Recursive check in children
      if (item.children) {
        const found = this.findNodeInChildren(item, wwn, id);
        if (found) {
          return found;
        }
      }

      // Recursive check in groups
      if (item.groups) {
        for (const subGroup of item.groups) {
          const found = this.findNodeInGroup(subGroup, wwn, id);
          if (found) {
            return found;
          }
        }
      }
    }
    return null;
  }

  /**
   *  Performs ACL check and filters item IDs
   */
  private async ACLCheck(): Promise<void> {
    // find all item ids
    for (const group of this.groups.values()) {
      if (group.children) {
        group.children.forEach(item => {
          this.findInChildren(item, false);
        });
      }
    }

    // filter ids via ACL
    const filteredIds = await ACLCheck.filterItemsWithRequest(this.request, Array.from(this.itemIds));
    this.itemIds = new Set(filteredIds);

    // filter groups and their children
    for (const group of this.groups.values()) {
      if (group.children) {
        group.children = group.children.filter(item => {
          if (this.itemIds.has(item.id)) {
            return true;
          }
          this.findInChildren(item, true);
        });
      }
    }
  }

  /**
   * Recursively finds items in children and either adds their IDs or filters them based on the flag
   */
  private findInChildren(item: TopologyItem, filter = false): void {
    if (!this.itemIds.has(item.id)) {
      if (!filter) {
        this.itemIds.add(item.id);
      }
    }

    if (item.children) {
      if (filter) {
        item.children = item.children.filter(ci => this.itemIds.has(ci.id));
      }
      item.children.forEach(childItem => {
        this.findInChildren(childItem, filter);
      });
    }
  }

  /**
   * Validates all connections - checks if they have existing endpoints
   */
  private validateConnections(resolveWwn: boolean = true): string[] {
    const errors: string[] = [];

    for (const connection of this.connections) {
      const sourceExists = connection.isWwn && resolveWwn
        ? this.nodeExists(connection.sourceWwn, undefined)
        : this.nodeExists(undefined, connection.sourceWwn);
      const destinationExists = connection.isWwn && resolveWwn
        ? this.nodeExists(connection.destinationWwn, undefined)
        : this.nodeExists(undefined, connection.destinationWwn);

      if (!sourceExists) {
        errors.push(`Source node '${connection.sourceWwn}' not found in any group`);
      }

      if (!destinationExists) {
        errors.push(`Destination node '${connection.destinationWwn}' not found in any group`);
      }

      // Validate percentages
      if (connection.percent < 0 || connection.percent > 100) {
        errors.push(`Invalid percentage ${connection.percent} for connection ${connection.sourceWwn} -> ${connection.destinationWwn}`);
      }
    }

    return errors;
  }

  /**
   * Validates group order
   */
  private validateOrder(): string[] {
    const errors: string[] = [];
    const groupTypes = new Set(this.groups.keys());
    const orderTypes = new Set(this.order.flat());

    // Check if all types in order exist in groups
    for (const type of orderTypes) {
      if (!groupTypes.has(type)) {
        errors.push(`Order references non-existent group type: '${type}'`);
      }
    }

    // Warning if some groups are not in order
    for (const type of groupTypes) {
      if (!orderTypes.has(type)) {
        // Only warning, not error
        if (this.debug) {
          console.warn(`Group type '${type}' is not included in order definition`);
        }
      }
    }

    return errors;
  }

  /**
   * Recursively removes empty groups from items within a group
   */
  private removeEmptyGroups(group: TopologyGroup): void {
    for (const item of group.children) {
      if (item.groups) {
        for (const subGroup of item.groups) {
          this.removeEmptyGroups(subGroup);
        }
        item.groups = item.groups.filter(g => g.children && g.children.length > 0);
        if (item.groups.length === 0) {
          item.groups = undefined;
        }
      }
    }
  }

  /**
   * Filters connections - removes connections with non-existent endpoints
   */
  private filterValidConnections(resolveWwn: boolean = true): TopologyConnectionWwn[] {
    return this.connections.filter(connection => {
      const sourceExists = connection.isWwn && resolveWwn
        ? this.nodeExists(connection.sourceWwn, undefined)
        : this.nodeExists(undefined, connection.sourceWwn);
      const destinationExists = connection.isWwn && resolveWwn
        ? this.nodeExists(connection.destinationWwn, undefined)
        : this.nodeExists(undefined, connection.destinationWwn);
      return sourceExists && destinationExists;
    });
  }

  /**
   * Finds a node by its WWN across all groups
   */
  private findNodeByWwn(wwn: string): TopologyItem | null {
    for (const group of this.groups.values()) {
      const found = this.findNodeInGroup(group, wwn, undefined);
      if (found) return found;
    }
    return null;
  }

  /**
   * Resolves TopologyConnectionWwn to TopologyConnection:
   * - isWwn=true: looks up node by WWN → uses node.id as sourceId/destinationId
   * - isWwn=false: sourceWwn/destinationWwn already hold IDs, used directly
   */
  private resolveConnections(connections: TopologyConnectionWwn[], resolveWwn: boolean = true): TopologyConnection[] {
    const resolved: TopologyConnection[] = [];
    for (const conn of connections) {
      if (conn.isWwn && resolveWwn) {
        const sourceNode = this.findNodeByWwn(conn.sourceWwn);
        const destNode = this.findNodeByWwn(conn.destinationWwn);
        if (sourceNode && destNode) {
          resolved.push({
            sourceId: sourceNode.id,
            destinationId: destNode.id,
            sourceType: conn.sourceType,
            destinationType: conn.destinationType,
            percent: conn.percent,
            text: conn.text,
            isWwn: conn.isWwn,
            hs: conn.hs
          });
        }
      } else {
        resolved.push({
          sourceId: conn.sourceWwn,
          destinationId: conn.destinationWwn,
          sourceType: conn.sourceType,
          destinationType: conn.destinationType,
          percent: conn.percent,
          text: conn.text,
          isWwn: conn.isWwn,
          hs: conn.hs
        });
      }
    }
    return resolved;
  }

  /**
   * Gets topology statistics
   */
  getStats(): {
    groupCount: number;
    totalItems: number;
    connectionCount: number;
    validConnectionCount: number;
    invalidConnectionCount: number;
  } {
    const validConnections = this.filterValidConnections();

    let totalItems = 0;
    for (const group of this.groups.values()) {
      totalItems += this.countItemsInGroup(group);
    }

    return {
      groupCount: this.groups.size,
      totalItems,
      connectionCount: this.connections.length,
      validConnectionCount: validConnections.length,
      invalidConnectionCount: this.connections.length - validConnections.length
    };
  }

  /**
   * Recursively counts items in a group
   */
  private countItemsInGroup(group: TopologyGroup): number {
    let count = group.children.length;

    for (const item of group.children) {
      if (item.children) {
        count += item.children.length;
      }
      if (item.groups) {
        for (const subGroup of item.groups) {
          count += this.countItemsInGroup(subGroup);
        }
      }
    }

    return count;
  }

  /**
   * Creates TopologyBox with automatic validation
   *
   * @param strict If true, throws error on validation problems
   * @param autoFilter If true, automatically filters invalid connections
   * @param resolveWwn If false, skips WWN-to-ID resolution for connections (useful if IDs are already provided)
   */
  async build(strict: boolean = false, autoFilter: boolean = true, resolveWwn: boolean = true, removeEmptyGroups: boolean = true): Promise<TopologyBox> {
    // ACL filtering
    if (this.request) {
      await this.ACLCheck();
    }

    this.debug = await App.isDebug();

    // Recursively remove empty groups from the entire topology tree
    if (removeEmptyGroups) {
      for (const [type, group] of this.groups.entries()) {
        this.removeEmptyGroups(group);
        if (!group.children || group.children.length === 0) {
          this.groups.delete(type);
        }
      }
    }

    // Remove empty group types from order
    const existingTypes = new Set(this.groups.keys());
    this.order = this.order
      .map(level => level.filter(type => existingTypes.has(type)))
      .filter(level => level.length > 0);

    // Validation
    const connectionErrors = this.validateConnections(resolveWwn);
    const orderErrors = this.validateOrder();
    const allErrors = [...connectionErrors, ...orderErrors];

    if (strict && allErrors.length > 0) {
      throw new TopologyValidationError(allErrors);
    }

    // Log errors if not in strict mode
    if (!strict && allErrors.length > 0 && this.debug) {
      console.warn('TopologyBuilder validation warnings:', allErrors);
    }

    // Filter and resolve connections
    const filteredRaw = autoFilter ? this.filterValidConnections(resolveWwn) : this.connections;

    const finalConnections = this.resolveConnections(filteredRaw, resolveWwn);

    // Build layouts if not provided
    this.buildLayouts();

    // Create TopologyBox
    const topology: TopologyBox = {
      type: BOX_TYPE.TopologyBox,
      groups: Array.from(this.groups.values()),
      connections: finalConnections,
      limit: this.config.limit!,
      // exclude: this.config.exclude, @deprecated, use layouts instead
      schema: this.config.schema,
      layouts: this.config.layouts.length > 0 ? this.config.layouts : undefined
    };

    return topology;
  }

  /**
   * Builds layouts
   */
  buildLayouts(): void {
    const orderedTypes = this.order.flat();
    const sortGroups = (a: TopologyGroup, b: TopologyGroup) => {
      const ai = orderedTypes.indexOf(a.type);
      const bi = orderedTypes.indexOf(b.type);
      return (ai === -1 ? orderedTypes.length : ai) - (bi === -1 ? orderedTypes.length : bi);
    };
    const sortedGroups = [...this.groups.values()].sort(sortGroups);

    const checkNextLevel = (group: TopologyGroup, excludedTypes: string[] = []): Array<Layer | typeof LEAF_TYPE> => {
      if (group.children.some(item => item.groups)) {
        // check groups
        const childWithGroups = group.children.find(item => item.groups) as TopologyItem;
        if (childWithGroups.groups) {
          const layers: Layer[] = [];
          for (const childGroup of childWithGroups.groups) {
            if (excludedTypes.includes(childGroup.type)) {
              continue; // Skip excluded types
            }
            layers.push({
              type: childGroup.type,
              nest: checkNextLevel(childGroup, excludedTypes)
            });
          }
          if (layers.length > 0) {
            return layers;
          }
        }
      } else if (group.children.some(item => item.children)) {
        // check children
        const childWithChildren = group.children.find(item => item.children) as TopologyItem;
        if (childWithChildren.children?.length) {
          return [{
            type: LEAF_TYPE,
            nest: [
              LEAF_TYPE
            ]
          }];
        }
      }
      return [LEAF_TYPE];
    };

    // Build default "Overview" and "All connections" layouts if not provided and not excluded
    if (this.defaultLayouts.overview && (this.config.exclude?.length === 0 || !this.config.exclude?.includes(Mode.PARENT))) {
      let layers: Layer[] = [];
      for (const group of sortedGroups) {
        layers.push({
          type: group.type,
          nest: [
            LEAF_TYPE
          ]
        });
      }
      this.config.layouts.push({
        label: 'Overview',
        layout: layers
      });
    }

    for (const layout of this.customLayouts) {
      let layers: Layer[] = [];

      for (const group of sortedGroups) {
        if (layout.excludeTypes?.includes(group.type)) {
          continue; // Skip excluded types
        }

        layers.push({
          type: group.type,
          nest: checkNextLevel(group, layout.excludeTypes)
        });
      }

      this.config.layouts.push({
        label: layout.label,
        default: layout.default,
        layout: layers
      });
    }

    if (this.defaultLayouts.all && !this.config.exclude?.includes(Mode.CHILD)) {
      let layers: Layer[] = [];
      for (const group of sortedGroups) {
        layers.push({
          type: group.type,
          nest: checkNextLevel(group)
        });
      }
      this.config.layouts.push({
        label: 'All connections',
        layout: layers
      });
    }

    // Only one default layout – custom layout marked as default, otherwise Overview if present (always first), otherwise the first one in order
    const customDefault = this.config.layouts.findIndex(layout => layout.default);
    const defaultIndex = customDefault === -1 ? 0 : customDefault;
    this.config.layouts.forEach((layout, index) => {
      layout.default = index === defaultIndex;
    });
  }

  /**
   * Clears all data and returns builder to initial state
   */
  reset(): this {
    this.groups.clear();
    this.connections = [];
    this.order = [];
    this.config = {
      limit: 100,
      exclude: [],
      schema: 'default',
      layouts: []
    };
    return this;
  }

  /**
   * Creates a copy of the builder
   */
  clone(): TopologyBuilder {
    const clone = new TopologyBuilder();

    for (const [key, group] of this.groups.entries()) {
      clone.groups.set(key, {
        label: group.label,
        type: group.type,
        children: JSON.parse(JSON.stringify(group.children)) // Hluboká kopie
      });
    }

    clone.connections = JSON.parse(JSON.stringify(this.connections));

    clone.order = JSON.parse(JSON.stringify(this.order));

    // Copy config
    clone.config = { ...this.config };

    return clone;
  }
}

/**
 * Factory method for quick TopologyBuilder instance creation
 */
export function createTopologyBuilder(): TopologyBuilder {
  return new TopologyBuilder();
}

/**
 * Utility function for creating TopologyItem
 *
 * Note: For complex items with children/groups, consider using TopologyItemBuilder instead
 */
export function createTopologyItem(
  label: string,
  id: string,
  options: Partial<TopologyItem> = {}
): TopologyItem {
  return {
    label,
    id,
    wwn: options.wwn, // || id,
    url: options.url,
    childrenLabel: options.childrenLabel,
    children: options.children ? [...options.children] : undefined,
    groups: options.groups ? [...options.groups] : undefined
  };
}

/**
 * Utility function for creating a TopologyConnectionWwn
 */
export function createTopologyConnectionWwn(
  sourceWwn: string,
  destinationWwn: string,
  sourceType: string,
  destinationType: string,
  options: Partial<TopologyConnectionWwn> = {}
): TopologyConnectionWwn {
  return {
    sourceWwn,
    destinationWwn,
    sourceType,
    destinationType,
    percent: options.percent ?? 0,
    text: options.text ?? '',
    isWwn: options.isWwn ?? false
  };
}