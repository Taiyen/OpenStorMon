/**
 * Library Handler
 * Handles Libraries from GET /Library and GET /Library/{id} endpoints
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';
import { LibraryEntity } from './entities/LibraryEntity';
import { ByteParser } from '../helpers/ByteParser';

export class LibraryHandler extends BaseEntityHandler<LibraryEntity> {
  readonly entityType = 'library';

  extractEntities(apiData: any): LibraryEntity[] {
    const entities: LibraryEntity[] = [];

    // From GET /Library list - handle both response (old format) and libraries (direct array)
    const libraries = apiData?.libraries?.response || apiData?.libraries?.libraries || apiData?.libraries || [];

    for (const lib of libraries) {
      // Handle both wrapped format (lib.entityInfo) and direct format (lib.libraryId)
      const entityInfo = lib.entityInfo || lib;
      if (!entityInfo.id && !entityInfo.libraryId) continue;

      const libraryId = entityInfo.id || entityInfo.libraryId;
      const libraryName = entityInfo.name || lib.libraryName || '';

      // Determine isOnline based on library type (3 = Disk, others = Tape)
      const libraryType = lib.libraryType || lib.type;
      let isOnline = '';
      if (libraryType === 3) {
        // Disk library - use magLibSummary
        isOnline = lib.magLibSummary?.isOnline || '';
      } else {
        // Tape library - use tapeLibSummary
        isOnline = lib.tapeLibSummary?.isOnline || '';
      }
      // Fallback to status if both are empty
      if (!isOnline && lib.status?.toLowerCase() === 'online') {
        isOnline = 'Yes';
      }

      entities.push({
        id: libraryId,
        guid: entityInfo.guid || lib.libraryGUID,
        libraryName: libraryName,
        libraryType: libraryType,
        status: lib.status,
        isOnline: isOnline
      });
    }

    // From GET /Library/{id} details (if available)
    const libraryDetails = apiData?.libraryDetails || [];
    for (const detail of libraryDetails) {
      if (!detail.libraryInfo || !detail.libraryInfo.library) continue;

      const lib = detail.libraryInfo.library;
      const existing = entities.find(e => e.id === lib.libraryId);

      // Determine isOnline from detail based on library type
      const detailLibType = detail.libraryInfo.libraryType;
      let detailIsOnline = '';
      if (detailLibType === 3) {
        // Disk library - use magLibSummary
        detailIsOnline = detail.libraryInfo.magLibSummary?.isOnline || '';
      } else {
        // Tape library - use tapeLibSummary
        detailIsOnline = detail.libraryInfo.tapeLibSummary?.isOnline || '';
      }

      if (existing) {
        // Enrich existing entity
        existing.libraryType = detailLibType;
        existing.status = detail.libraryInfo.status;
        existing.isOnline = detailIsOnline;
      } else {
        // Add new entity
        entities.push({
          id: lib.libraryId,
          guid: lib.libraryGUID,
          libraryName: lib.libraryName || '',
          libraryType: detailLibType,
          status: detail.libraryInfo.status,
          isOnline: detailIsOnline
        });
      }
    }

    return entities;
  }

  buildParents(library: LibraryEntity, pathBuilder: PathBuilder): string[] {
    return pathBuilder.buildPath(['storage', 'libraries']);
  }

  buildLabel(library: LibraryEntity): string {
    return library.libraryName || `Library-${library.id}`;
  }

  buildMetadata(library: LibraryEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'library',
      status: library.isOnline?.toLowerCase() === 'yes' || library.status?.toLowerCase() === 'online' ? 'online' : 'offline',
      tabs: ['capacity', 'performance', 'deduplication', 'mountpaths', 'activity', 'hardware', 'details']
    };
  }

  canHandle(apiData: any): boolean {
    const libraries = apiData?.libraries?.response || apiData?.libraries?.libraries || apiData?.libraries;
    const details = apiData?.libraryDetails;
    return !!(
      (libraries && Array.isArray(libraries) && libraries.length > 0) ||
      (details && Array.isArray(details) && details.length > 0)
    );
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    // Process library details if available
    const libraryDetails = apiData?.libraryDetails || [];
    for (const detail of libraryDetails) {
      if (!detail.libraryInfo || !detail.libraryInfo.library) continue;

      const lib = detail.libraryInfo.library;
      const info = detail.libraryInfo;
      const tapeSum = info.tapeLibSummary || {};
      const magSum = info.magLibSummary || {};

      // Determine isOnline based on library type (3 = Disk, others = Tape)
      const libraryType = info.libraryType;
      let isOnline = '';
      if (libraryType === 3) {
        // Disk library - use magLibSummary
        isOnline = magSum.isOnline || '';
      } else {
        // Tape library - use tapeLibSummary
        isOnline = tapeSum.isOnline || '';
      }

      const entity: LibraryEntity = {
        id: lib.libraryId,
        guid: lib.libraryGUID,
        libraryName: lib.libraryName || '',
        libraryType: libraryType,
        libraryVendorId: info.libraryVendorId,

        // Status
        status: info.status,
        isOnline: isOnline,
        offlineReason: tapeSum.offlineReason,
        isEnabled: tapeSum.isEnabled,

        // Hardware
        manufacturer: info.manufacturer,
        model: info.model || tapeSum.model,
        vendor: tapeSum.vendor || info.vendor,
        firmwareRevision: tapeSum.firmwareRevision,
        serialNumber: tapeSum.serialNumber,
        controller: tapeSum.controller,
        barcodeReader: tapeSum.barcodeReader,
        description: info.description,

        // Media counts
        numOfMedia: tapeSum.numOfMedia,
        numOfCleaningMedia: tapeSum.numOfCleaningMedia,
        numOfSpareMedia: tapeSum.numOfSpareMedia,
        numOfFullMedia: tapeSum.numOfFullMedia,
        numOfAgedMedia: tapeSum.numOfAgedMedia,
        numOfAppendableMedia: tapeSum.numOfAppendableMedia,
        numOfActiveMedia: tapeSum.numOfActiveMedia,
        numOfMediaExporting: tapeSum.numOfMediaExporting,

        // Slots & Drives
        numOfSlots: tapeSum.numOfSlots,
        numOfRegSlots: tapeSum.numOfRegSlots,
        numOfRegSlotOccupied: tapeSum.numOfRegSlotOccupied,
        numOfIESlots: tapeSum.numOfIESlots,
        numOfIESlotOccupied: tapeSum.numOfIESlotOccupied,
        numOfDrives: tapeSum.numOfDrives,
        numOfDrivesOffline: tapeSum.numOfDrivesOffline,

        // Mount Paths
        numOfMountPath: magSum.numOfMountPath,
        associatedMediaAgents: tapeSum.associatedMediaAgents || magSum.associatedMediaAgents,
        onlineMountPaths: magSum.onlineMountPaths,
        mountPathUsage: magSum.mountPathUsage,

        // Capacity (for disk libraries)
        totalCapacity: magSum.totalCapacity,
        totalFreeSpace: magSum.totalFreeSpace,
        totalAvailableSpace: magSum.totalAvailableSpace,

        // Throughput & Activity
        lastBackupTime: tapeSum.lastBackupTime || magSum.lastBackupTime,
        lastRestoreTime: tapeSum.lastRestoreTime || magSum.lastRestoreTime,
        lastDayThroughput: tapeSum.lastDayThroughput || magSum.lastDayThroughput,
        lastHourThroughput: tapeSum.lastHourThroughput || magSum.lastHourThroughput,
        bytesBackedupInLast1H: tapeSum.bytesBackedupInLast1H || magSum.bytesBackedupInLast1H,
        bytesBackedupInLast24H: tapeSum.bytesBackedupInLast24H || magSum.bytesBackedupInLast24H,

        // Storage configuration
        storagePoolType: info.storagePoolType,
        extendedAttributes: info.extendedAttributes,

        // Reservations
        backupReservations: tapeSum.backupReservations || magSum.backupReservations,
        auxiliaryCopyWriteReservations: tapeSum.auxiliaryCopyWriteReservations || magSum.auxiliaryCopyWriteReservations,
        totalNumberOfWriteReservations: tapeSum.totalNumberOfWriteReservations || magSum.totalNumberOfWriteReservations
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        // Identification
        library_name: entity.libraryName,
        library_id: entity.id,
        library_type: entity.libraryType || null,
        library_vendor_id: entity.libraryVendorId || null,

        // Status
        status: entity.status || null,
        is_online: entity.isOnline || null,
        offline_reason: entity.offlineReason || null,
        is_enabled: entity.isEnabled !== undefined ? entity.isEnabled : null,

        // Hardware
        manufacturer: entity.manufacturer || null,
        model: entity.model || null,
        vendor: entity.vendor || null,
        firmware_revision: entity.firmwareRevision || null,
        serial_number: entity.serialNumber || null,
        controller: entity.controller || null,
        barcode_reader: entity.barcodeReader || null,
        description: entity.description || null,

        // Media counts
        num_of_media: entity.numOfMedia || null,
        num_of_cleaning_media: entity.numOfCleaningMedia || null,
        num_of_spare_media: entity.numOfSpareMedia || null,
        num_of_full_media: entity.numOfFullMedia || null,
        num_of_aged_media: entity.numOfAgedMedia || null,
        num_of_appendable_media: entity.numOfAppendableMedia || null,
        num_of_active_media: entity.numOfActiveMedia || null,
        num_of_media_exporting: entity.numOfMediaExporting || null,

        // Slots & Drives
        num_of_slots: entity.numOfSlots || null,
        num_of_reg_slots: entity.numOfRegSlots || null,
        num_of_reg_slot_occupied: entity.numOfRegSlotOccupied || null,
        num_of_ie_slots: entity.numOfIESlots || null,
        num_of_ie_slot_occupied: entity.numOfIESlotOccupied || null,
        num_of_drives: entity.numOfDrives || null,
        num_of_drives_offline: entity.numOfDrivesOffline || null,

        // Mount Paths
        num_of_mount_path: entity.numOfMountPath || null,
        associated_media_agents: entity.associatedMediaAgents || null,
        online_mount_paths: entity.onlineMountPaths || null,
        mount_path_usage: entity.mountPathUsage || null,

        // Capacity (for disk libraries)
        total_capacity: entity.totalCapacity || null,
        total_free_space: entity.totalFreeSpace || null,
        total_available_space: entity.totalAvailableSpace || null,

        // Throughput & Activity
        last_backup_time: entity.lastBackupTime || null,
        last_restore_time: entity.lastRestoreTime || null,
        last_day_throughput: entity.lastDayThroughput || null,
        last_hour_throughput: entity.lastHourThroughput || null,
        bytes_backed_up_in_last_1h: entity.bytesBackedupInLast1H || null,
        bytes_backed_up_in_last_24h: entity.bytesBackedupInLast24H || null,

        // Storage configuration
        storage_pool_type: entity.storagePoolType || null,
        extended_attributes: entity.extendedAttributes || null,

        // Reservations
        backup_reservations: entity.backupReservations || null,
        auxiliary_copy_write_reservations: entity.auxiliaryCopyWriteReservations || null,
        total_number_of_write_reservations: entity.totalNumberOfWriteReservations || null,

        timestamp: timestamp
      };
    }

    return result;
  }

  /**
   * Generate performance metrics for libraries
   *
   * Capacity metrics (from magLibSummary for disk libraries):
   * - capacity_total, capacity_free, capacity_available (in bytes)
   * - capacity_used (calculated), capacity_used_percent
   *
   * Throughput metrics (from both tape and disk libraries):
   * - throughput_1h (bytes/sec from last_hour_throughput)
   * - bytes_backed_up_1h (bytes from bytesBackedupInLast1H)
   *
   * Note: Capacity metrics may not be available for all library types
   */
  generatePerformance(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    const libraryDetails = apiData?.libraryDetails || [];
    for (const detail of libraryDetails) {
      if (!detail.libraryInfo || !detail.libraryInfo.library) continue;

      const lib = detail.libraryInfo.library;
      const info = detail.libraryInfo;
      const tapeSum = info.tapeLibSummary || {};
      const magSum = info.magLibSummary || {};

      const entity: LibraryEntity = {
        id: lib.libraryId,
        guid: lib.libraryGUID,
        libraryName: lib.libraryName || '',
        libraryType: info.libraryType,

        // Throughput metrics (available in both tapeSum and magSum)
        lastHourThroughput: tapeSum.lastHourThroughput || magSum.lastHourThroughput,
        bytesBackedupInLast1H: tapeSum.bytesBackedupInLast1H || magSum.bytesBackedupInLast1H,

        // Capacity metrics (primarily from magSum for disk libraries)
        totalCapacity: magSum.totalCapacity,
        totalFreeSpace: magSum.totalFreeSpace,
        totalAvailableSpace: magSum.totalAvailableSpace
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      // Parse throughput from string format "42.18 GB/Hr" to TB/h
      const throughput1h = ByteParser.parseThroughputPerHourAsTB(entity.lastHourThroughput);

      // Parse bytes backed up from string format "12.00 MB" to TB
      const bytesBackedUp1h = ByteParser.parseBytesAsTB(entity.bytesBackedupInLast1H);

      // Parse capacity values (can be string with unit or numeric)
      // Note: totalCapacity, totalFreeSpace may be strings like "1.5 TB" or numbers
      const capacityTotal = ByteParser.parseCapacity(entity.totalCapacity);
      const capacityFree = ByteParser.parseCapacity(entity.totalFreeSpace);
      const capacityAvailable = ByteParser.parseCapacity(entity.totalAvailableSpace);

      // Calculate used capacity and percentage
      let capacityUsed: number | null = null;
      let capacityUsedPercent: number | null = null;

      if (capacityTotal !== null && capacityFree !== null) {
        capacityUsed = capacityTotal - capacityFree;
        capacityUsedPercent = capacityTotal > 0 ? (capacityUsed / capacityTotal) * 100 : 0;
      }

      // Build metrics object - only include non-null values
      const metrics: Record<string, number> = {};

      // Capacity metrics (may be null for tape libraries)
      if (capacityTotal !== null) metrics.capacity_total = capacityTotal;
      if (capacityFree !== null) metrics.capacity_free = capacityFree;
      if (capacityAvailable !== null) metrics.capacity_available = capacityAvailable;
      if (capacityUsed !== null) metrics.capacity_used = capacityUsed;
      if (capacityUsedPercent !== null) metrics.capacity_used_percent = capacityUsedPercent;

      // Throughput metrics
      if (throughput1h !== null) metrics.throughput_1h = throughput1h;
      if (bytesBackedUp1h !== null) metrics.bytes_backed_up_1h = bytesBackedUp1h;

      // Only add to result if we have at least one metric
      if (Object.keys(metrics).length > 0) {
        result[itemId] = {
          [timestamp.toString()]: metrics
        };
      }
    }

    return result;
  }

  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const libraryDetails = apiData?.libraryDetails || [];
    for (const detail of libraryDetails) {
      if (!detail.libraryInfo || !detail.libraryInfo.library) continue;

      const lib = detail.libraryInfo.library;
      const info = detail.libraryInfo;
      const tapeSum = info.tapeLibSummary || {};
      const magSum = info.magLibSummary || {};

      // Determine isOnline based on library type (3 = Disk, others = Tape)
      const libraryType = info.libraryType;
      let isOnline = '';
      let offlineReason = '';
      if (libraryType === 3) {
        // Disk library - use magLibSummary
        isOnline = magSum.isOnline || '';
        offlineReason = magSum.offlineReason || '';
      } else {
        // Tape library - use tapeLibSummary
        isOnline = tapeSum.isOnline || '';
        offlineReason = tapeSum.offlineReason || '';
      }

      const entity: LibraryEntity = {
        id: lib.libraryId,
        guid: lib.libraryGUID,
        libraryName: lib.libraryName || '',
        status: info.status,
        isOnline: isOnline,
        offlineReason: offlineReason,
        isEnabled: tapeSum.isEnabled || (magSum.isOnline?.toLowerCase() === 'online' ? 1 : 0),
        numOfDrivesOffline: tapeSum.numOfDrivesOffline,
        numOfDrives: tapeSum.numOfDrives,
        libraryType: info.libraryType,
        onlineMountPaths: magSum.onlineMountPaths
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      // Determine status
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'ok';
      let statusData = '';

      // Check if library is online (case-insensitive)
      // Valid online statuses: 'yes', 'online', 'ready'
      const isOnlineStr = entity.isOnline?.toLowerCase() || '';
      const statusLower = entity.status?.toLowerCase() || '';
      const isLibraryOnline = isOnlineStr === 'yes' || isOnlineStr === 'online' || isOnlineStr === 'ready' || 
                              statusLower === 'online' || statusLower === 'ready';

      if (!isLibraryOnline || statusLower === 'offline' || isOnlineStr === 'offline') {
        status = 'error';
        statusData = entity.offlineReason || 'Library is offline';
      }
        // Relying only on isOnline status from API
        // else if (entity.isEnabled === 0) {
        //   status = 'warning';
        //   statusData = 'Library is disabled';
        // }
        // else if (entity.numOfDrivesOffline && entity.numOfDrivesOffline > 0) {
        //   status = 'warning';
        //   statusData = `${entity.numOfDrivesOffline} of ${entity.numOfDrives || '?'} drives offline`;
        // }
      // Check mount paths status (disk libraries)
        // else if (entity.onlineMountPaths && entity.onlineMountPaths.includes('0 out of')) {
        //   status = 'error';
        //   statusData = `No mount paths online (${entity.onlineMountPaths})`;
        // }
      else if (entity.onlineMountPaths && !entity.onlineMountPaths.includes('out of')) {
        // If we have mount path info and some are offline
        statusData = `Library is online - ${entity.onlineMountPaths}`;
      }
      else {
        statusData = 'Library is online';
      }
      items.push({
        name: entity.libraryName || `Library-${entity.id}`,
        item_id: itemId,
        status: status,
        data: statusData
      });
    }

    return items;
  }
}

