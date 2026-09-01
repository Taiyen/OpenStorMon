/**
 * Library Entity Types and Constants
 */

import { Entity } from '../../base/ArchitectureInterfaces';

/**
 * Library entity extracted from GET /Library and GET /Library/{id} responses
 */
export interface LibraryEntity extends Entity {
  id: number;                    // libraryId
  guid?: string;                 // libraryGUID
  libraryName: string;
  libraryType?: number;
  libraryVendorId?: number;

  // Status
  status?: string;
  isOnline?: string;
  offlineReason?: string;
  isEnabled?: number;

  // Hardware
  manufacturer?: string;
  model?: string;
  vendor?: string;
  firmwareRevision?: string;
  serialNumber?: string;
  controller?: string;
  barcodeReader?: string;
  description?: string;

  // Media counts
  numOfMedia?: number;
  numOfCleaningMedia?: number;
  numOfSpareMedia?: number;
  numOfFullMedia?: number;
  numOfAgedMedia?: number;
  numOfAppendableMedia?: number;
  numOfActiveMedia?: number;
  numOfMediaExporting?: number;

  // Slots & Drives
  numOfSlots?: number;
  numOfRegSlots?: number;
  numOfRegSlotOccupied?: number;
  numOfIESlots?: number;
  numOfIESlotOccupied?: number;
  numOfDrives?: number;
  numOfDrivesOffline?: number;

  // Mount Paths
  numOfMountPath?: number;
  associatedMediaAgents?: string;
  onlineMountPaths?: string;
  mountPathUsage?: string;

  // Capacity (for disk libraries)
  totalCapacity?: string;
  totalFreeSpace?: string;
  totalAvailableSpace?: string;

  // Throughput & Activity
  lastBackupTime?: string;
  lastRestoreTime?: string;
  lastDayThroughput?: string;
  lastHourThroughput?: string;
  bytesBackedupInLast1H?: string;
  bytesBackedupInLast24H?: string;

  // Storage configuration
  storagePoolType?: number;
  extendedAttributes?: number;

  // Reservations
  backupReservations?: number;
  auxiliaryCopyWriteReservations?: number;
  totalNumberOfWriteReservations?: number;
}

/**
 * Library Type mapping
 * Based on Commvault API documentation
 */
export const LIBRARY_TYPE_MAP: Record<number, string> = {
  1: 'Standalone Tape Drive',
  2: 'Tape Library',
  3: 'Disk Library',
  4: 'Cloud Library'
};

/**
 * Get library type name from library type ID
 */
export function getLibraryTypeName(libraryType: number): string {
  return LIBRARY_TYPE_MAP[libraryType] || 'Unknown';
}

