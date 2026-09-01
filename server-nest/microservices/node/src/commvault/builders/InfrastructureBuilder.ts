/**
 * Infrastructure Builder
 * Creates static menu structure (root, categories, folders)
 * Must be built BEFORE entity nodes to ensure parent references are valid
 */

import { ArchitectureNode } from '../base/ArchitectureInterfaces';
import { getJobTypeFromApplicationId, APPLICATION_ID_MAP } from '../handlers/entities/JobEntity';

export class InfrastructureBuilder {
  constructor(
    private readonly hostcfgId: string,
    private readonly hostalias: string,
    private readonly hwType: string
  ) { }

  /**
   * Build complete infrastructure
   * Returns only root, categories, and sub-categories
   * Totals, Items, HealthStatus are handled in UI menu, not in architecture
   *
   * Note: Job sub-categories (sqlbackup, vmbackup, etc.) are NOT created here
   * because they would have the same subsystem as individual jobs.
   * Menu folders detect job categories dynamically based on existing jobs.
   */
  buildInfrastructure(): ArchitectureNode[] {
    const nodes: ArchitectureNode[] = [];

    // Level 0: Root
    nodes.push(this.buildRootNode());

    // Level 1: Main categories
    nodes.push(...this.buildMainCategories());

    // Level 2: Sub-categories only (no totals/items/healthstatus)
    nodes.push(...this.buildStorageSubCategories());
    // NOTE: Job sub-categories are NOT created - see comment above

    // Special: Virtual node for jobtimeline subsystem (for Gantt diagram metrics)
    // This node is NOT displayed in menu but is required for Metrics system
    // to know which table to use for jobtimeline data
    nodes.push(this.buildJobTimelineVirtualNode());

    return nodes;
  }

  /**
   * Build root node
   */
  private buildRootNode(): ArchitectureNode {
    return {
      item_id: this.hostcfgId,
      label: this.hostalias,
      object_id: this.hostcfgId,
      hw_type: this.hwType,
      subsystem: 'device',
      parents: []
    };
  }

  /**
   * Build main categories (level 1)
   */
  private buildMainCategories(): ArchitectureNode[] {
    const categories = [
      { id: 'clients', label: 'Clients' },
      { id: 'storage', label: 'Storage' },
      { id: 'jobs', label: 'Jobs' }
    ];

    return categories.map(cat => ({
      item_id: `${this.hostcfgId}_${cat.id}`,
      label: cat.label,
      hw_type: this.hwType,
      subsystem: cat.id, // Use category name as subsystem (clients, storage, jobs)
      parents: [this.hostcfgId]
    }));
  }

  /**
   * Build Storage sub-categories only
   */
  private buildStorageSubCategories(): ArchitectureNode[] {
    const baseId = `${this.hostcfgId}_storage`;

    return [
      {
        item_id: `${baseId}_mediaagents`,
        label: 'MediaAgents',
        hw_type: this.hwType,
        subsystem: 'mediaagents',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_storagepools`,
        label: 'Storage Pools',
        hw_type: this.hwType,
        subsystem: 'storagepools',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_libraries`,
        label: 'Libraries',
        hw_type: this.hwType,
        subsystem: 'libraries',
        parents: [this.hostcfgId, baseId]
      },
      // New OpenAPI3 storage categories
      {
        item_id: `${baseId}_diskstorages`,
        label: 'Disk Storages',
        hw_type: this.hwType,
        subsystem: 'diskstorages',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_cloudstorages`,
        label: 'Cloud Storages',
        hw_type: this.hwType,
        subsystem: 'cloudstorages',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_hyperscalestorages`,
        label: 'HyperScale Storages',
        hw_type: this.hwType,
        subsystem: 'hyperscalestorages',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_tapestorages`,
        label: 'Tape Storages',
        hw_type: this.hwType,
        subsystem: 'tapestorages',
        parents: [this.hostcfgId, baseId]
      },
      {
        item_id: `${baseId}_localstorages`,
        label: 'Local Storages',
        hw_type: this.hwType,
        subsystem: 'localstorages',
        parents: [this.hostcfgId, baseId]
      }
    ];
  }

  /**
   * Build virtual node for jobtimeline subsystem
   * This is a special hidden node that exists ONLY for Metrics system
   * to know which table to use for jobtimeline data (metrics_commvault_jobtimeline)
   *
   * The node is NOT displayed in menu (no UI implementation)
   * Individual jobs use subsystems like 'vmbackup', 'sqlbackup', etc.
   * but timeline data for ALL jobs is stored in one common 'jobtimeline' table
   */
  private buildJobTimelineVirtualNode(): ArchitectureNode {
    return {
      item_id: `${this.hostcfgId}_jobtimeline_virtual`,
      label: 'Job Timeline (Virtual)',
      hw_type: this.hwType,
      subsystem: 'jobtimeline',
      parents: [this.hostcfgId]
    };
  }

  /**
   * REMOVED: Build Jobs sub-categories
   *
   * Job sub-categories (sqlbackup, vmbackup, etc.) are NOT created in architecture
   * because they would have the same subsystem as individual jobs, causing conflicts.
   *
   * Instead, menu folders (CommvaultJobsFolder) detect job categories dynamically:
   * - Query jobs by subsystem (e.g., 'sqlbackup')
   * - If jobs exist, display the category
   *
   * This approach:
   * - Avoids subsystem conflicts
   * - Automatically hides empty categories
   * - Simplifies architecture management
   */
  // private buildJobsSubCategories(): ArchitectureNode[] {
  //   // Method removed - see comment above
  // }
}

