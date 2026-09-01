import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { AbstractCartridgesConfigurationPage } from '../../../tapelibrary/base/AbstractCartridgesConfigurationPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { TS4300CartridgeDataLoader } from '../../data-loaders/TS4300CartridgeDataLoader';

/**
 * IBM TS4300 Cartridges Configuration Page
 * Displays all cartridge types (data, cleaning, unassigned) in separate tabs
 */
export class Ibmts4300CartridgesConfigurationPage extends AbstractCartridgesConfigurationPage {
  protected repository: TapeLibraryRepository;
  private loader: TS4300CartridgeDataLoader;
  constructor(itemId: string, request: Request, parentId?: string) {
    super(HwTypeKey.IBMTS4300, itemId, request, parentId);
    this.repository = new TapeLibraryRepository();
    this.loader = new TS4300CartridgeDataLoader(this.repository);
  }

  async getPageTitle(): Promise<string> {
    return 'IBM TS4300 Cartridges Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Data Cartridges tab (includes both assigned and unassigned)
      const dataCartridges = await this.loadCartridgesData('data', false);
      // Prefer flat unassigned items via subsystem; fallback to grouped config
      const unassignedFlat = await this.loader.loadUnassignedFlat(this.itemId);
      const unassignedCartridges = unassignedFlat.length > 0 ? unassignedFlat : await this.loadCartridgesData('unassigned', false);
      const allDataCartridges = [...dataCartridges, ...unassignedCartridges];
      tabs.push({
        title: 'Data Cartridges',
        content: [this.createDataCartridgesTable(allDataCartridges)]
      });

      // Cleaning Cartridges tab
      const cleaningCartridges = await this.loadCleaningCartridges();
      tabs.push({
        title: 'Cleaning Cartridges',
        content: [this.createCleaningCartridgesTable(cleaningCartridges)]
      });

    } catch (error) {
      //console.error('[Ibmts4300CartridgesConfigurationPage] Error loading cartridges:', error);
      // Return empty tabs on error
      tabs.push({
        title: 'Error',
        content: []
      });
    }

    return tabs;
  }

  private createDataCartridgesTable(data: any[]): Box {
    const table = new Table();
    table.setLabel('Data Cartridges Configuration');

    // Add headers
    table
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Native Capacity [TB]', property: 'nativeCapacity', number: true, trim: true })
      .addHeader({ value: 'Encrypted', property: 'encrypted', trim: true })
      .addHeader({ value: 'Usage Count', property: 'usageCount', trim: true })
      .addHeader({ value: 'Last Access', property: 'lastAccess', number: true, unit: UNIT.timestamp });

    // Add data rows
    data.forEach(cartridge => {
      const nativeCapacity = this.getCapacityValue(cartridge, 'nativeCapacityTB');
      const compressedCapacity = this.getCapacityValue(cartridge, 'compressedCapacityTB');
      const usedCapacity = this.getCapacityValue(cartridge, 'usedCapacityTB');
      const freeCapacity = this.getCapacityValue(cartridge, 'freeCapacityTB');

      const logicalLibrary = cartridge.logicalLibraryName || cartridge.logicalLibrary || 'Unassigned';
      const locationDisplay = this.createLocationDisplay(cartridge);
      const logicalLibraryHashId = cartridge.logicalLibraryHashId || cartridge.logicalLibrary;

      // Determine if cartridge is assigned or unassigned
      const isAssigned = logicalLibrary && logicalLibrary !== 'Unassigned' && logicalLibrary !== 'Not Set';
      const status = isAssigned ? 'Assigned' : 'Unassigned';
      const logicalLibraryDisplay = this.getLogicalLibraryDisplay(logicalLibrary, isAssigned ? 'data' : 'unassigned');
      const logicalLibraryUrl = this.createLogicalLibraryUrl(logicalLibraryHashId, 'logical-library-configuration');

      const nativeCapacityWithTooltip = compressedCapacity > 0 ?
        `${this.formatCapacityValue(nativeCapacity)} (Compressed: ${this.formatCapacityValue(compressedCapacity)} TB)` :
        this.formatCapacityValue(nativeCapacity);

      // Create mount history modal for usage count
      const mountHistoryModal = this.createMountHistoryModal(cartridge);

      table.addRow([
        { order: 0, value: this.getSafeValue(cartridge.barcode) },
        { order: 1, value: this.getSafeValue(cartridge.mediaType) },
        { order: 2, value: this.getSafeValue(locationDisplay) },
        { order: 3, value: logicalLibraryDisplay, url: logicalLibraryUrl },
        { order: 4, value: status },
        { order: 5, value: this.formatCapacityValue(nativeCapacity), tooltip: nativeCapacityWithTooltip },
        { order: 6, value: this.getSafeValue(cartridge.encrypted) },
        { order: 7, value: this.getSafeValue(cartridge.usageCount), modal: mountHistoryModal },
        { order: 8, value: this.getSafeValue(this.dateToTimestamp(cartridge.lastAccess)) }
      ]);
    });

    return table.generateBox();
  }

  // ============================================================================
  // CLEANING CARTRIDGES
  // ============================================================================

  private async loadCleaningCartridges(): Promise<any[]> {
    return this.loadCartridgesData('cleaning', false); // Don't filter by logical library for cleaning cartridges
  }

  private createCleaningCartridgesTable(data: any[]): Box {
    const table = new Table();
    table.setLabel('Cleaning Cartridges Configuration');

    // Add headers
    table
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Encryption', property: 'encryption', trim: true })
      .addHeader({ value: 'Generation', property: 'generation', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Location Type', property: 'locationType', trim: true })
      .addHeader({ value: 'Logical Number', property: 'logicalNumber', trim: true })
      .addHeader({ value: 'Usage Count', property: 'usageCount', number: true, trim: true })
      .addHeader({ value: 'Last Access', property: 'lastAccess', number: true, unit: UNIT.timestamp });


    // Add data rows
    data.forEach(cartridge => {
      const locationDisplay = this.createLocationDisplay(cartridge);
      const logicalLibrary = cartridge.logicalLibraryName || cartridge.logicalLibrary || 'Unassigned';
      const logicalLibraryDisplay = this.getLogicalLibraryDisplay(logicalLibrary, 'cleaning');
      const logicalLibraryHashId = cartridge.logicalLibraryHashId || cartridge.logicalLibrary;
      const logicalLibraryUrl = this.createLogicalLibraryUrl(logicalLibraryHashId, 'logical-library-configuration');

      // Create mount history modal for usage count (cleaning cartridges can also have mount history)
      const mountHistoryModal = this.createMountHistoryModal(cartridge);

      table.addRow([
        { order: 0, value: this.getSafeValue(cartridge.barcode) },
        { order: 1, value: this.getSafeValue(cartridge.mediaType) },
        { order: 2, value: this.getSafeValue(cartridge.encryption) },
        { order: 3, value: this.getSafeValue(cartridge.generation) },
        { order: 4, value: this.getSafeValue(locationDisplay) },
        { order: 5, value: logicalLibraryDisplay, url: logicalLibraryUrl },
        { order: 6, value: this.getSafeValue(cartridge.locationType) },
        { order: 7, value: this.getSafeValue(cartridge.logicalNumber) },
        { order: 8, value: this.getSafeValue(cartridge.usageCount), modal: mountHistoryModal },
        { order: 9, value: this.getSafeValue(this.dateToTimestamp(cartridge.lastCleaningDate)) }
      ]);
    });

    return table.generateBox();
  }



  // ============================================================================
  // CARTRIDGE MAPPING
  // ============================================================================

  protected mapCartridgeData(cartridge: any, cartridgeType: string): any {
    switch (cartridgeType) {
      case 'unassigned':
      case 'data':
        return {
          barcode: cartridge.physicalConfig?.barcode || cartridge.barcode,
          mediaType: cartridge.mediaConfig?.mediaType || cartridge.mediaType || cartridge.generation,
          PhysicalNumber: cartridge.physicalConfig?.PhysicalNumber || cartridge.PhysicalNumber,
          elementAddress: cartridge.physicalConfig?.elementAddress || cartridge.elementAddress,
          LocationType: cartridge.physicalConfig?.LocationType || cartridge.LocationType,
          logicalLibrary: cartridge.assignmentConfig?.logicalLibrary || cartridge.physicalConfig?.logicalLibrary || cartridge.logicalLibrary,
          logicalLibraryName: cartridge.assignmentConfig?.logicalLibraryName || cartridge.logicalLibraryName,
          logicalLibraryHashId: cartridge.assignmentConfig?.logicalLibraryHashId || cartridge.logicalLibraryHashId,
          nativeCapacityTB: cartridge.mediaConfig?.nativeCapacityTB || cartridge.nativeCapacityTB,
          compressedCapacityTB: cartridge.mediaConfig?.compressedCapacityTB || cartridge.compressedCapacityTB,
          usedCapacityTB: cartridge.mediaConfig?.usedCapacityTB || cartridge.usedCapacityTB,
          usedCapacityPercent: cartridge.mediaConfig?.usedCapacityPercent || cartridge.usedCapacityPercent,
          freeCapacityTB: cartridge.mediaConfig?.freeCapacityTB || cartridge.freeCapacityTB,
          encrypted: cartridge.mediaConfig?.encrypted || cartridge.encrypted,
          usageCount: cartridge.usageConfig?.usageCount || cartridge.usageCount,
          lastAccess: cartridge.usageConfig?.lastAccess || cartridge.lastAccess,
          mountHistory: cartridge.mountHistory || [],
          _original: cartridge
        };
      case 'cleaning':
        return {
          barcode: cartridge.physicalConfig?.barcode || cartridge.barcode,
          mediaType: cartridge.physicalConfig?.mediaType || cartridge.mediaType,
          location: cartridge.physicalConfig?.location || cartridge.location,
          elementAddress: cartridge.physicalConfig?.elementAddress || cartridge.elementAddress,
          LocationType: cartridge.LocationType,
          logicalLibraryName: cartridge.assignmentConfig?.logicalLibraryName || cartridge.logicalLibraryName,
          logicalLibraryHashId: cartridge.assignmentConfig?.logicalLibraryHashId || cartridge.logicalLibraryHashId,
          usageCount: cartridge.usageConfig?.usageCount || cartridge.usageCount,
          encryption: cartridge.mediaConfig?.encrypted || cartridge.encrypted,
          generation: cartridge.mediaConfig?.generation || cartridge.generation,
          locationType: cartridge.LocationType,
          logicalNumber: cartridge.LogicalNumber,
          lastCleaningDate: cartridge.usageConfig?.lastAccess || cartridge.lastAccess,
          mountHistory: cartridge.mountHistory || [],
          _original: cartridge
        };
      default:
        return cartridge;
    }
  }

  // ============================================================================
  // MOUNT HISTORY MODAL
  // ============================================================================

  /**
   * Create mount history modal content for usage count column
   */
  private createMountHistoryModal(cartridge: any): Box[] | null {
    const mountHistory = cartridge.mountHistory;

    // Return null if no mount history data
    if (!mountHistory || !Array.isArray(mountHistory) || mountHistory.length === 0) {
      return null;
    }

    const table = new Table();
    table.setLabel('Mount History Details');

    // Add headers for mount history table
    table
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Mount Time', property: 'mountTime', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Unmount Time', property: 'unmountTime', number: true, unit: UNIT.timestamp })
      .addHeader({ value: 'Compression Rate', property: 'compressionRate', number: true, trim: true })
      .addHeader({ value: 'Host IO Reads [MB]', property: 'hostIOReads', number: true, trim: true })
      .addHeader({ value: 'Host IO Writes [MB]', property: 'hostIOWrites', number: true, trim: true })
      .addHeader({ value: 'Errors Corrected Reads', property: 'errorsCorrectedReads', number: true, trim: true })
      .addHeader({ value: 'Errors Corrected Writes', property: 'errorsCorrectedWrites', number: true, trim: true })
      .addHeader({ value: 'Errors Uncorrected Reads', property: 'errorsUncorrectedReads', number: true, trim: true })
      .addHeader({ value: 'Errors Uncorrected Writes', property: 'errorsUncorrectedWrites', number: true, trim: true });

    // Add data rows for each mount history entry
    mountHistory.forEach((historyEntry: any) => {
      const mountTime = this.dateToTimestamp(historyEntry.mountTime);
      const unmountTime = this.dateToTimestamp(historyEntry.unmountTime);

      table.addRow([
        { order: 0, value: this.getSafeValue(historyEntry.barcode) },
        { order: 1, value: this.getSafeValue(historyEntry.location) },
        { order: 2, value: this.getSafeValue(historyEntry.logicalLibrary) },
        { order: 3, value: this.getSafeValue(mountTime) },
        { order: 4, value: this.getSafeValue(unmountTime) },
        { order: 5, value: this.getSafeValue(historyEntry.compressionRate) },
        { order: 6, value: this.getSafeValue(historyEntry.hostIOReads) },
        { order: 7, value: this.getSafeValue(historyEntry.hostIOWrites) },
        { order: 8, value: this.getSafeValue(historyEntry.errorsCorrectedReads) },
        { order: 9, value: this.getSafeValue(historyEntry.errorsCorrectedWrites) },
        { order: 10, value: this.getSafeValue(historyEntry.errorsUncorrectedReads) },
        { order: 11, value: this.getSafeValue(historyEntry.errorsUncorrectedWrites) }
      ]);
    });

    // Sort by unmount time (index 4) in descending order (newest first)
    table.sortByIndex(4, false, false);

    return [
      {
        type: BOX_TYPE.TextBox,
        styleClass: TEXT_STYLE_CLASS.h2,
        text: `${cartridge.barcode || 'Unknown'} - Mount History`
      } as TextBox,
      table.generateBox()
    ];
  }
}