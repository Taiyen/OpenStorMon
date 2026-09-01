/**
 * Job Entity Types and Constants
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Job entity extracted from POST /Jobs response
 */
export interface JobEntity extends Entity {
  id: number;                    // jobId
  guid?: string;                 // jobGuid if available

  // Basic info
  jobType: string;               // "Backup", "Restore", etc.
  status: string;                // "Running", "Completed", "Failed"

  // Application/Agent info
  applicationId: number;         // 106=VMware, 81=SQL, 22=Oracle, etc.
  appName: string;               // "Virtual Server", "SQL Server", etc.
  appTypeName?: string;          // From response

  // Relationships
  clientId?: number;
  clientName?: string;
  instanceId?: number;
  instanceName?: string;
  mediaAgentId?: number;         // Need to derive from storage info

  // Progress and timing
  percentComplete: number;
  jobStartTime: number;
  jobEndTime?: number;
  jobElapsedTime: number;

  // Size information
  sizeOfApplication?: number;
  sizeOfMediaOnDisk?: number;

  // Display info
  subclientName?: string;
  backupLevelName?: string;

  // Original data for metadata
  originalData: any;
}

/**
 * Comprehensive Application ID mapping for Commvault
 * Based on official API documentation and real-world usage
 *
 * Official IDs (from Commvault documentation): 5, 13, 22, 33, 53, 59, 61, 79, 80, 81, 104, 106, 125
 * Additional IDs observed in production environments
 */
export const APPLICATION_ID_MAP: Record<number, string> = {
  // System & Core
  0: 'systembackup',             // System operations
  1030: 'subclientpolicy',       // Subclient Policy (Edge Drive, etc.)

  // Databases - Official
  5: 'sybase',                   // Sybase Database (OFFICIAL)
  22: 'oracle',                  // Oracle (OFFICIAL)
  80: 'oraclerac',               // Oracle RAC (OFFICIAL)
  81: 'sqlserver',               // SQL Server (OFFICIAL)
  104: 'mysql',                  // MySQL (OFFICIAL)
  125: 'postgresql',             // PostgreSQL (OFFICIAL)

  // Databases - Additional
  3: 'oraclebackup',             // Oracle (alternative ID)
  70: 'sapbackup',               // SAP for Oracle (alternative)
  91: 'postgresqlbackup',        // PostgreSQL (alternative)
  134: 'mysqlbackup',            // MySQL (alternative, may also be S3)

  // File Systems & NAS - Official
  13: 'nas',                     // NAS (OFFICIAL)
  33: 'filesystem',              // File System (OFFICIAL)

  // File Systems - Additional
  29: 'linuxfilesystembackup',   // Linux File System
  64: 'nasbackup',               // NAS / Network Share (alternative)

  // SAP - Official
  61: 'sapfororacle',            // SAP for Oracle (OFFICIAL)
  79: 'sapformaxdb',             // SAP for MAX DB (OFFICIAL)

  // Collaboration & Email - Official
  53: 'exchangedatabase',        // Exchange Database (OFFICIAL)
  59: 'notesdatabase',           // Notes Database (OFFICIAL)

  // Collaboration & Email - Additional
  37: 'lotusnotesbackup',        // Lotus Notes
  73: 'exchangemailboxbackup',   // Exchange Mailbox (legacy)
  78: 'exchangedatabasebackup',  // Exchange Database (alternative)
  87: 'exchangebackup',          // Exchange Mailbox (modern)
  92: 'sharepointbackup',        // SharePoint
  137: 'microsoft365backup',     // Microsoft 365 / Office 365

  // Virtualization - Official
  106: 'virtualserver',          // Virtual Server (VMware, Hyper-V, Azure) (OFFICIAL)

  // Virtualization - Additional
  102: 'hypervbackup',           // Hyper-V

  // Cloud & Object Storage
  128: 'azureblobbackup',        // Azure Blob
};

/**
 * Get job type from application ID with grouping logic
 * Consolidates similar job types into unified categories for database tables
 *
 * Grouping strategy:
 * - All file systems (NDMP, Linux, Windows, NAS) → filesystembackup
 * - All Exchange variants (Mailbox, Database, legacy) → exchangebackup
 * - All SAP variants (Oracle, HANA, App) → sapbackup
 * - Main backup types get their own tables
 * - Rare/uncommon types → otherbackup
 */
export function getJobTypeFromApplicationId(applicationId: number): string {
  // File Systems Group → filesystembackup
  if ([13, 29, 33, 64].includes(applicationId)) {
    return 'filesystembackup';
  }

  // Exchange Group → exchangebackup
  if ([53, 73, 78, 87].includes(applicationId)) {
    return 'exchangebackup';
  }

  // SAP Group → sapbackup
  if ([61, 70, 79].includes(applicationId)) {
    return 'sapbackup';
  }

  // Oracle Group → oraclebackup (official ID 22 and alternative ID 3)
  if ([3, 22].includes(applicationId)) {
    return 'oraclebackup';
  }

  // PostgreSQL Group → postgresqlbackup (official ID 125 and alternative ID 91)
  if ([91, 125].includes(applicationId)) {
    return 'postgresqlbackup';
  }

  // MySQL Group → mysqlbackup (official ID 104 and alternative ID 134)
  if ([104, 134].includes(applicationId)) {
    return 'mysqlbackup';
  }

  // Direct mapping for main types (own database tables)
  const mainTypes: Record<number, string> = {
    5: 'sybasebackup',           // Sybase
    37: 'notesbackup',           // Lotus Notes
    59: 'notesbackup',           // Notes Database
    80: 'oracleracbackup',       // Oracle RAC
    81: 'sqlbackup',             // SQL Server
    92: 'sharepointbackup',      // SharePoint
    102: 'hypervbackup',         // Hyper-V
    106: 'vmbackup',             // Virtual Server (VMware)
    137: 'microsoft365backup'    // Microsoft 365
  };

  // Return main type or fallback to 'otherbackup'
  return mainTypes[applicationId] || 'otherbackup';
}

/**
 * Get human-readable job type name
 */
export function getJobTypeLabel(applicationId: number): string {
  const labelMap: Record<string, string> = {
    // Main types
    'vmbackup': 'Virtual Server Backup',
    'hypervbackup': 'Hyper-V Backup',
    'sqlbackup': 'SQL Server Backup',
    'oraclebackup': 'Oracle Backup',
    'oracleracbackup': 'Oracle RAC Backup',
    'filesystembackup': 'File System Backup',
    'exchangebackup': 'Exchange Backup',
    'mysqlbackup': 'MySQL Backup',
    'postgresqlbackup': 'PostgreSQL Backup',
    'sybasebackup': 'Sybase Backup',
    'sapbackup': 'SAP Backup',
    'microsoft365backup': 'Microsoft 365 Backup',
    'sharepointbackup': 'SharePoint Backup',
    'notesbackup': 'Notes Backup',

    // Other types
    'otherbackup': 'Other Backup'
  };

  const jobType = getJobTypeFromApplicationId(applicationId);
  return labelMap[jobType] || 'Unknown Backup';
}
