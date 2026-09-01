/**
 * Commvault Menu Configuration V2
 *
 * Structure:
 * - Storage → MediaAgents (folder)
 *   - HealthStatus (page)
 *   - Capacity (page)
 *   - Items (folder) - auto-generated from database
 *     - MA01 (item page) - tabs defined by itemTabs
 *     - MA02 (same)
 */

export interface StorageCategoryConfig {
  label: string;
  subsystem: string;              // Subsystem name (e.g., 'mediaagent')
  aggregatePages?: string[];       // ['healthstatus', 'totals'] - auto-generated pages
  itemTabs?: string[];             // ['overview', 'properties', 'health'] - tabs for item page
  // If itemTabs not specified, uses all views from subsystem config
}

/**
 * Storage Categories Configuration
 *
 * aggregatePages: Automatically creates:
 *   - healthstatus: Shows table of all items (uses 'overview' view)
 *   - totals: Empty page with TODO
 *   - capacity: Shows capacity of the media agent
 *
 * itemTabs: For individual item page, creates tabs from these views
 *   (views must exist in subsystems.ts - if not, will be added later)
 */
export const storageCategories: Record<string, StorageCategoryConfig> = {
  // MediaAgents REMOVED - moved to root menu as aggregate-only category

  // Storage Pools REMOVED - moved to root menu as separate folder (like MediaAgents)
  // See storagePoolsConfig below
  // Update: Storage Pools are not showing in the menu anymore

  // Libraries - tabs: all views (configuration only, no graphs)
  libraries: {
    label: 'Libraries',
    subsystem: 'library',
    aggregatePages: ['healthstatus', 'configuration'],
    itemTabs: ['overview', 'capacity', 'performance', 'deduplication', 'mountpaths', 'activity', 'hardware', 'details']
  },

  // Disk Storages - tabs: properties, configuration, details
  diskstorages: {
    label: 'Disk Storages',
    subsystem: 'diskstorage',
    aggregatePages: ['healthstatus', 'capacity'],
    itemTabs: ['overview']
  },

  // Cloud Storages - tabs: properties, configuration, details
  cloudstorages: {
    label: 'Cloud Storages',
    subsystem: 'cloudstorage',
    aggregatePages: ['healthstatus', 'capacity'],
    itemTabs: ['properties', 'configuration', 'details']  // TODO: Create subsystem config
  },

  // HyperScale Storages - tabs: nodes (SPECIFIC), properties, configuration, details
  hyperscalestorages: {
    label: 'HyperScale Storages',
    subsystem: 'hyperscalestorage',
    aggregatePages: ['healthstatus', 'capacity'],
    itemTabs: ['nodes', 'properties', 'configuration', 'details']  // TODO: Create subsystem config, nodes tab needs special handling
  },

  // // Tape Storages - tabs: properties, details (DISABLED)
  // tapestorages: {
  //   label: 'Tape Storages',
  //   subsystem: 'tapestorage',
  //   aggregatePages: ['healthstatus', 'capacity'],
  //   itemTabs: ['properties', 'details']
  // },

  // Local Storages - tabs: capacity, usage, properties, configuration, details
  localstorages: {
    label: 'Local Storages',
    subsystem: 'localstorage',
    aggregatePages: ['healthstatus', 'capacity'],
    itemTabs: ['capacity', 'usage', 'properties', 'configuration', 'details']  // TODO: Create subsystem config
  }
};

/**
 * Simple Item Categories Configuration
 * For categories that only have items (no aggregate pages like HealthStatus/Totals)
 * Examples: Clients, Jobs
 */
export interface SimpleItemCategoryConfig {
  label: string;
  subsystem: string;              // Subsystem name (e.g., 'client', 'job')
  itemTabs: string[];             // Tabs for individual item pages
}

export const simpleItemCategories: Record<string, SimpleItemCategoryConfig> = {
  // Clients - tabs: overview, agents, instances, system, network, backup, security_sla
  // Note: agents and instances tabs are custom-implemented in CommvaultClientItemPage
  clients: {
    label: 'Clients',
    subsystem: 'client',
    itemTabs: ['overview', 'agents', 'instances', 'system', 'network', 'backup', 'security_sla']
  }
};

// ============================================================================
// JOBS CONFIGURATION - Job types (VM, SQL, Oracle, etc.)
// ============================================================================

/**
 * Job Category Configuration
 * Similar to StorageCategoryConfig but for job types
 */
export interface JobCategoryConfig {
  label: string;
  subsystem: string;              // Subsystem name (e.g., 'vmbackup', 'sqlbackup')
  aggregatePages?: string[];       // ['totals'] - auto-generated pages
  itemTabs?: string[];             // ['details'] - tabs for individual job
}

/**
 * Jobs Configuration
 * Based on APPLICATION_ID_MAP from JobEntity.ts
 * Structure: Jobs → [Totals, VM Backup → [Totals, Items], SQL Backup → [Totals, Items], ...]
 */
export const jobsCategories: Record<string, JobCategoryConfig> = {
  vmbackup: {
    label: 'VM Backup',
    subsystem: 'vmbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']  // Uses jobDetails view from subsystems.ts
  },
  sqlbackup: {
    label: 'SQL Backup',
    subsystem: 'sqlbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  oraclebackup: {
    label: 'Oracle Backup',
    subsystem: 'oraclebackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  filesystembackup: {
    label: 'File System Backup',
    subsystem: 'filesystembackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  exchangebackup: {
    label: 'Exchange Backup',
    subsystem: 'exchangebackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  mysqlbackup: {
    label: 'MySQL Backup',
    subsystem: 'mysqlbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  postgresqlbackup: {
    label: 'PostgreSQL Backup',
    subsystem: 'postgresqlbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  activedirectorybackup: {
    label: 'Active Directory Backup',
    subsystem: 'activedirectorybackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  sapbackup: {
    label: 'SAP Backup',
    subsystem: 'sapbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  microsoft365backup: {
    label: 'Microsoft 365 Backup',
    subsystem: 'microsoft365backup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  hypervbackup: {
    label: 'Hyper-V Backup',
    subsystem: 'hypervbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  sharepointbackup: {
    label: 'SharePoint Backup',
    subsystem: 'sharepointbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  },
  otherbackup: {
    label: 'Other',
    subsystem: 'otherbackup',
    aggregatePages: ['totals'],
    itemTabs: ['jobDetails']
  }
};

// ============================================================================
// MEDIA AGENTS CONFIGURATION (folder in root menu)
// ============================================================================

/**
 * Media Agents Configuration
 * Folder with one Configuration page showing table of all agents
 */
export const mediaAgentsConfig = {
  label: 'Media Agents',
  subsystem: 'mediaagent',
  pageKey: 'configuration',      // URL: /commvault/<device>/mediaagents-configuration
  pageType: 'healthstatus' as const  // Uses healthstatus aggregate page type
};

// ============================================================================
// STORAGE POOLS CONFIGURATION (folder in root menu)
// ============================================================================

/**
 * Storage Pools Configuration
 * Folder with Configuration and Capacity pages plus Items folder
 * Structure:
 *   Storage Pools (folder)
 *   ├── Configuration (page - table of all pools)
 *   ├── Capacity (page - aggregated capacity graphs)
 *   └── Items (folder)
 *       ├── Pool_1 (item page with tabs)
 *       └── Pool_2 (item page with tabs)
 */
export interface StoragePoolsConfig {
  label: string;
  subsystem: string;
  aggregatePages: string[];       // ['configuration', 'capacity']
  itemTabs: string[];             // Tabs for individual storage pool items
}

export const storagePoolsConfig: StoragePoolsConfig = {
  label: 'Storage Pools',
  subsystem: 'storagepool',
  aggregatePages: ['configuration', 'capacity'],
  itemTabs: ['overview', 'properties', 'configuration', 'dedup', 'details']
};

// ============================================================================
// DEVICE CONFIGURATION (custom handlers for specific pages)
// ============================================================================

/**
 * Device page configuration
 * Supports both custom handlers and standard views
 */
export interface DevicePageConfig {
  key: string;           // URL segment (e.g., 'summary', 'configuration')
  label: string;         // Display name
  handler?: string;      // Custom handler class name (optional)
  view?: string;         // Standard view from subsystem (if no custom handler)
}

/**
 * Device configuration
 * Uses custom handlers for Summary and HealthStatus, standard view for Configuration
 */
export const deviceConfig = {
  label: 'Device',
  subsystem: 'device',
  pages: [
    { key: 'summary', label: 'Summary', handler: 'CommvaultDevicesummaryPage' },
    { key: 'healthstatus', label: 'Health Status', handler: 'CommvaultDevicehealthstatusPage' },
    { key: 'configuration', label: 'Configuration', view: 'details' }
  ] as DevicePageConfig[]
};

// ============================================================================
// HEALTH STATUS CONFIGURATION (top-level)
// ============================================================================

/**
 * Top-level Health Status configuration (custom handler)
 */
export const healthConfig = {
  label: 'Health Status',
  subsystem: 'alert',
  handler: 'CommvaultHealthstatusPage'
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Check if a category has item pages (itemTabs defined)
 * @param categoryKey - Category key (e.g., 'libraries', 'mediaagents', 'vmbackup')
 * @returns true if category has item pages, false otherwise
 */
export function hasItemPages(categoryKey: string): boolean {
  // Check storage categories
  const storageCategory = storageCategories[categoryKey];
  if (storageCategory) {
    return !!(storageCategory.itemTabs && storageCategory.itemTabs.length > 0);
  }

  // Check simple item categories
  const simpleCategory = simpleItemCategories[categoryKey];
  if (simpleCategory) {
    return !!(simpleCategory.itemTabs && simpleCategory.itemTabs.length > 0);
  }

  // Check job categories
  const jobCategory = jobsCategories[categoryKey];
  if (jobCategory) {
    return !!(jobCategory.itemTabs && jobCategory.itemTabs.length > 0);
  }

  // // Check storage pools (special case)
  // if (categoryKey === 'storagepools') {
  //   return !!(storagePoolsConfig.itemTabs && storagePoolsConfig.itemTabs.length > 0);
  // }

  // Not found or no item pages
  return false;
}

/**
 * Pre-computed set of category keys that have item pages
 * For faster lookups in performance-critical code
 */
export const categoriesWithItemPages = new Set<string>(
  [
    // Storage categories with itemTabs
    ...Object.entries(storageCategories)
      .filter(([_, config]) => config.itemTabs && config.itemTabs.length > 0)
      .map(([key]) => key),

    // Simple item categories (all have itemTabs by definition)
    ...Object.keys(simpleItemCategories),

    // Job categories with itemTabs
    ...Object.entries(jobsCategories)
      .filter(([_, config]) => config.itemTabs && config.itemTabs.length > 0)
      .map(([key]) => key),

    // Storage pools
    'storagepools'
  ]
);

