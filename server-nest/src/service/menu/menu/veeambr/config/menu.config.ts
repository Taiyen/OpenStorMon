/**
 * VeeamBR Menu Configuration
 *
 * Single source of truth for the entire menu structure.
 * Inspired by Commvault menu.config.v2.ts pattern.
 *
 * Adding a new job type or repository type only requires
 * updating this file (+ subsystems.ts for column/metric definitions).
 */

// ============================================================================
// INTERFACES
// ============================================================================

/**
 * Device page configuration
 * Supports both custom page handlers and generic page types (graph, item)
 */
export interface DevicePageConfig {
  key: string;           // URL segment (e.g., 'summary', 'configuration')
  label: string;         // Display name in menu
  type: 'graph' | 'item' | 'custom';  // Page type for factory routing
  handler?: string;      // Custom handler class name (only for type: 'custom')
}

/**
 * Job category configuration
 * Each job type appears as a sub-folder under Jobs
 */
export interface JobCategoryConfig {
  label: string;         // Display name (e.g., 'VM Backup')
  subsystem: string;     // Subsystem name matching subsystems.ts key
  aggregatePages: string[];  // Pages shown before items (e.g., ['totals'])
  itemTabs?: string[];   // Tabs for individual item page (views from subsystems.ts)
  timelineViews?: string[];  // Views for Job Timeline tabs (from subsystems.ts jobViews)
}

/**
 * Repository category configuration
 * Each repo type appears as a sub-folder under Repositories
 */
export interface RepositoryCategoryConfig {
  label: string;         // Display name (e.g., 'Backup Repository')
  subsystem: string;     // Subsystem name in object_items (repository, objectstorage, scaleoutrepository)
  aggregatePages: string[];  // Pages before items (e.g., ['capacity'])
  itemTabs?: string[];   // Tabs for individual item page
}

/**
 * Simple folder configuration
 * For folders that just list aggregate pages + individual items
 */
export interface SimpleFolderConfig {
  label: string;         // Display name
  subsystem: string;     // Subsystem name for items
  folderKey: string;     // URL path segment (e.g., 'proxies')
  aggregatePages: string[];  // Pages shown before items
  itemTabs?: string[];   // Tabs for individual item page
}

// ============================================================================
// DEVICE CONFIGURATION
// ============================================================================

export const deviceConfig = {
  subsystem: 'device',
  pages: [
    { key: 'totals', label: 'Totals', type: 'graph' },
    { key: 'summary', label: 'Summary', type: 'custom', handler: 'VeeamBRDeviceSummaryPage' },
    { key: 'configuration', label: 'Configuration', type: 'custom', handler: 'VeeamBRDeviceConfigurationPage' },
    { key: 'healthstatus', label: 'Health Status', type: 'custom', handler: 'VeeamBRDeviceHealthStatusPage' }
  ] as DevicePageConfig[]
};

// ============================================================================
// HEALTH STATUS CONFIGURATION (top-level)
// ============================================================================

export const healthConfig = {
  label: 'Health Status',
  handler: 'VeeamBRHealthStatusPage'
};

// ============================================================================
// DEVICE SUB-FOLDERS
// ============================================================================

/**
 * Sub-folders shown under each device.
 * Order here determines display order in the menu.
 */
export const deviceFolders = ['jobs', 'repositories'] as const;

/**
 * Labels for device sub-folders
 */
export const deviceFolderLabels: Record<string, string> = {
  jobs: 'Jobs',
  repositories: 'Repositories',
};

// ============================================================================
// JOBS CONFIGURATION
// ============================================================================

/**
 * Job categories - all job types available in VeeamBR.
 * Adding a new job type here + corresponding subsystem in subsystems.ts
 * is all that's needed to support a new job type.
 */
/**
 * Shared timeline views for all job categories.
 * Defines which subsystem views are used for Job Timeline tabs.
 */
const defaultJobTimelineViews = ['timeline_summary', 'session_performance', 'storage_retention'];

export const jobCategories: Record<string, JobCategoryConfig> = {
  vmbackup: {
    label: 'VM Backup',
    subsystem: 'vmbackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  agentbackup: {
    label: 'Agent Backup',
    subsystem: 'agentbackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  backupcopy: {
    label: 'Backup Copy',
    subsystem: 'backupcopy',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  cloudbackup: {
    label: 'Cloud Backup',
    subsystem: 'cloudbackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  vmreplica: {
    label: 'VM Replica',
    subsystem: 'vmreplica',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  filebackup: {
    label: 'File Backup',
    subsystem: 'filebackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  surebackup: {
    label: 'SureBackup',
    subsystem: 'surebackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  },
  entraidbackup: {
    label: 'Entra ID Backup',
    subsystem: 'entraidbackup',
    aggregatePages: ['totals'],
    itemTabs: ['overview'],
    timelineViews: defaultJobTimelineViews
  }
};

// ============================================================================
// REPOSITORIES CONFIGURATION
// ============================================================================

/**
 * Repository categories.
 * 'types' array determines which repository type strings belong to each category.
 * 'isFallback' on objectstorage means it also catches unknown types.
 */
export const repositoryCategories: Record<string, RepositoryCategoryConfig> = {
  backup: {
    label: 'Backup Repository',
    subsystem: 'repository',  // Local/network repositories
    aggregatePages: ['capacity'],
    itemTabs: ['overview', 'capacity']
  },
  objectstorage: {
    label: 'Object Storage Repository',
    subsystem: 'objectstorage',  // Cloud-based repositories (Azure, AWS, S3, etc.)
    aggregatePages: ['capacity'],
    itemTabs: ['overview', 'capacity']
  },
  scaleout: {
    label: 'Scale-Out Repository',
    subsystem: 'scaleoutrepository',  // Scale-out repositories
    aggregatePages: ['capacity'],  // Same as other repo types
    itemTabs: ['overview', 'tiers']
  }
};


// ============================================================================
// SEARCH / CMDB EXCLUDE
// ============================================================================

const managedServerSubsystemKey = 'managedserver' as const;

/** Search/CMDB exclude (veeambr/index.ts, Item.exclude). No real job subsystems. */
export const searchExcludedSubsystems = [
  managedServerSubsystemKey,
  'backup',
  'proxy',
  'jobs_id',
  'repositories_id',
  'proxies_id',
  'infrastructure_id',
  'backups_id',
  'backupjob',
  'hypervbackup',
  'nasbackup',
  'tapebackup',
  'objectstoragebackup',
] as const;


// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get all known subsystem names (for factory routing validation)
 */
export function getAllSubsystemNames(): string[] {
  return [
    deviceConfig.subsystem,
    managedServerSubsystemKey,
    ...Object.values(jobCategories).map(c => c.subsystem),
    ...Object.values(repositoryCategories).map(c => c.subsystem),
  ];
}
