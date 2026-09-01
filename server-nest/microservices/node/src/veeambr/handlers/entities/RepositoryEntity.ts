/**
 * Repository Entity for VeeamBR
 * Represents a backup repository from Veeam B&R API
 */

import { mapRepositoryOnlineToHealth, calculateUsedPercent as calcUsedPercent } from '../../helpers/StatusMapper';

export interface RepositoryEntity {
  id: string;
  name: string;
  type?: string;              // RepositoryType enum value
  description?: string;

  // Host info
  hostId?: string;
  hostName?: string;
  path?: string;

  // Capacity (from /repositories/states)
  capacityGB?: number;
  freeGB?: number;            // Renamed from freeSpaceGB to match Swagger
  usedSpaceGB?: number;
  usedPercent?: number;

  // Configuration
  maxConcurrentTasks?: number;
  maxArchiveTasksCount?: number;

  // Status (from RepositoryStateModel)
  isOnline?: boolean;
  isOutOfDate?: boolean;

  // Original API data
  originalData?: any;
}

/**
 * Scale-Out Repository Entity
 */
export interface ScaleOutRepositoryEntity {
  id: string;
  name: string;
  description?: string;

  // Performance tier extents
  performanceExtents?: Array<{
    id?: string;
    name?: string;
    repositoryId?: string;
  }>;

  // Capacity tier
  capacityExtentEnabled?: boolean;
  capacityExtentOffloadType?: string;

  // Archive tier
  archiveExtentEnabled?: boolean;

  // Aggregated capacity
  totalCapacityGB?: number;
  totalUsedGB?: number;
  totalFreeGB?: number;

  // Original API data
  originalData?: any;
}

/**
 * Get health status from repository online status
 */
export function getRepositoryHealthStatus(isOnline: boolean | undefined): 'ok' | 'warning' | 'error' | 'unknown' {
  return mapRepositoryOnlineToHealth(isOnline);
}

/**
 * Calculate used percentage
 * @deprecated Use calculateUsedPercent from StatusMapper instead
 */
export function calculateUsedPercent(usedGB: number | undefined, capacityGB: number | undefined): number {
  return calcUsedPercent(usedGB, capacityGB);
}

/**
 * Get repository type label (Swagger ERepositoryType)
 */
export function getRepositoryTypeLabel(type: string): string {
  const typeMap: Record<string, string> = {
    // Local repositories
    'WinLocal': 'Windows Local',
    'LinuxLocal': 'Linux Local',
    'LinuxHardened': 'Linux Hardened',
    // Network shares (renamed in v13)
    'Smb': 'SMB Share',
    'Nfs': 'NFS Share',
    // Cloud storage
    'AzureBlob': 'Azure Blob Storage',
    'AzureDataBox': 'Azure Data Box',
    'AzureArchive': 'Azure Archive',
    'AmazonS3': 'Amazon S3',
    'AmazonSnowballEdge': 'Amazon Snowball Edge',
    'AmazonS3Glacier': 'Amazon S3 Glacier',
    'S3Compatible': 'S3 Compatible',
    'GoogleCloud': 'Google Cloud Storage',
    'IBMCloud': 'IBM Cloud',
    'WasabiCloud': 'Wasabi Cloud',
    // Veeam specific
    'VeeamDataCloudVault': 'Veeam Data Cloud Vault'
  };

  return typeMap[type] || type || 'Repository';
}
