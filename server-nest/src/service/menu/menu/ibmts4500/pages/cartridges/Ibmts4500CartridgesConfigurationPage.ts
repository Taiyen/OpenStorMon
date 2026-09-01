import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { AbstractCartridgesConfigurationPage } from '../../../tapelibrary/base/AbstractCartridgesConfigurationPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { TABLE_STYLE_CLASS } from "@const/pageResponse.constants";
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { TapeLibraryConfigurationHelper } from '@xormon/service/menu/menu/tapelibrary';

/**
 * IBM TS4500 Cartridges Configuration Page
 * Displays all cartridge types (data, cleaning, diagnostic, unassigned) in separate tabs
 */
export class Ibmts4500CartridgesConfigurationPage extends AbstractCartridgesConfigurationPage {
  protected isLogicalLibraryFilter: boolean;

  constructor(itemId: string, request: Request, parentId?: string, isLogicalLibrary?: boolean) {
    super(HwTypeKey.IBMTS4500, itemId, request, parentId);
    this.isLogicalLibraryFilter = isLogicalLibrary || false;

    //console.log('[Ibmts4500CartridgesConfigurationPage] isLogicalLibraryFilter:', this.isLogicalLibraryFilter);
  }

  async getPageTitle(): Promise<string> {
    return 'IBM TS4500 Cartridges Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Data Cartridges tab (includes both assigned and unassigned)
      const dataCartridges = await this.loadCartridgesData('data', this.isLogicalLibraryFilter);
      const unassignedCartridges = await this.loadCartridgesData('unassigned', this.isLogicalLibraryFilter);
      const allDataCartridges = [...dataCartridges, ...unassignedCartridges];
      tabs.push({
        title: 'Data Cartridges',
        content: [this.createDataCartridgesTable(allDataCartridges)]
      });

      // Cleaning Cartridges tab
      const cleaningCartridges = await this.loadCartridgesData('cleaning', this.isLogicalLibraryFilter);
      tabs.push({
        title: 'Cleaning Cartridges',
        content: [this.createCleaningCartridgesTable(cleaningCartridges)]
      });

      // Diagnostic Cartridges tab
      const diagnosticCartridges = await this.loadCartridgesData('diagnostic', this.isLogicalLibraryFilter);
      tabs.push({
        title: 'Diagnostic Cartridges',
        content: [this.createDiagnosticCartridgesTable(diagnosticCartridges)]
      });

    } catch (error) {
      //console.error('[Ibmts4500CartridgesConfigurationPage] Error loading cartridges:', error);
      // Return empty tabs on error
      tabs.push({
        title: 'Error',
        content: []
      });
    }

    return tabs;
  }

  // ============================================================================
  // DATA CARTRIDGES (UNASSIGNED)
  // ============================================================================

  private createDataCartridgesTable(data: any[]): Box {
    const table = new Table();
    table.setLabel('Data Cartridges Configuration');

    // Add headers - combined for both assigned and unassigned cartridges
    table
      .addHeader({ value: 'Volser', property: 'volser', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Serial Number', property: 'serialNumber', trim: true })
      .addHeader({ value: 'Type', property: 'type', trim: true })
      .addHeader({ value: 'Vendor', property: 'vendor', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Element Address', property: 'elementAddress', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'State', property: 'state', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Native Capacity (TB)', property: 'nativeCapacityTB', number: true, trim: true })
      //.addHeader({ value: 'Used Capacity (TB)', property: 'usedCapacityTB', number: true, trim: true })
      //.addHeader({ value: 'Used Capacity %', property: 'usedCapacityPercent', number: true, trim: true })
      //.addHeader({ value: 'Free Capacity (TB)', property: 'freeCapacityTB', number: true, trim: true })
      .addHeader({ value: 'Encrypted', property: 'encrypted', trim: true })
      .addHeader({ value: 'Mounts', property: 'mounts', trim: true })
      .addHeader({ value: 'Lifetime Remaining', property: 'lifetimeRemaining', number: true, unit: UNIT.percent, invertColors: true, styleClass: TABLE_STYLE_CLASS.heatmap, trim: true })
      .addHeader({ value: 'Manufacture date', property: 'manufactureDate', trim: true })
      .addHeader({ value: 'Most Recent Usage', property: 'mostRecentUsage', number: true, unit: UNIT.timestamp });

    // Add data rows
    data.forEach(cartridge => {
      const nativeCapacity = this.getCapacityValue(cartridge, 'nativeCapacityTB');
      const compressedCapacity = this.getCapacityValue(cartridge, 'compressedCapacityTB');
      const usedCapacity = this.getCapacityValue(cartridge, 'usedCapacityTB');
      const usedCapacityPercent = this.getCapacityValue(cartridge, 'usedCapacityPercent');
      const freeCapacity = this.getCapacityValue(cartridge, 'freeCapacityTB');

      const logicalLibrary = cartridge.logicalLibraryName || cartridge.logicalLibrary || 'Unassigned';
      const logicalLibraryHashId = cartridge.logicalLibraryHashId || cartridge.logicalLibrary;

      // Determine if cartridge is assigned or unassigned
      const isAssigned = logicalLibrary && logicalLibrary !== 'Unassigned' && logicalLibrary !== 'Not Set';
      const status = isAssigned ? 'Assigned' : 'Unassigned';
      const logicalLibraryDisplay = this.getLogicalLibraryDisplay(logicalLibrary, isAssigned ? 'data' : 'unassigned');
      const logicalLibraryUrl = this.createLogicalLibraryUrl(`${this.isLogicalLibraryFilter ? this.itemId : `${this.itemId}_${logicalLibraryHashId}`}`, 'logical-library-configuration');

      const nativeCapacityWithTooltip = compressedCapacity > 0 ?
        `${this.formatCapacityValue(nativeCapacity)} (Compressed: ${this.formatCapacityValue(compressedCapacity)} TB)` :
        this.formatCapacityValue(nativeCapacity);

      table.addRow([
        { order: 0, value: this.getSafeValue(cartridge.volser) },
        { order: 1, value: this.getSafeValue(cartridge.mediaType) },
        { order: 2, value: this.getSafeValue(cartridge.serialNumber) },
        { order: 3, value: this.getSafeValue(cartridge.type) },
        { order: 4, value: this.getSafeValue(cartridge.vendor) },
        { order: 5, value: this.getSafeValue(cartridge.location || cartridge.displayName) },
        { order: 6, value: this.getSafeValue(cartridge.elementAddress) },
        { order: 7, value: this.getSafeValue(cartridge.internalAddress) },
        { order: 8, value: this.getSafeValue(cartridge.state || cartridge.status) },
        { order: 9, value: logicalLibraryDisplay, url: logicalLibraryUrl },
        { order: 10, value: status },
        { order: 11, value: this.formatCapacityValue(nativeCapacity), tooltip: nativeCapacityWithTooltip },
        //{ order: 12, value: this.formatCapacityValue(usedCapacity) },
        //{ order: 13, value: this.formatCapacityValue(usedCapacityPercent) },
        //{ order: 14, value: this.formatCapacityValue(freeCapacity) },
        { order: 12, value: this.getSafeValue(cartridge.encrypted) },
        { order: 13, value: this.getSafeValue(cartridge.mounts) },
        { order: 14, value: TapeLibraryConfigurationHelper.formatPercentageValue(cartridge.lifetimeRemaining) },
        { order: 15, value: this.getSafeValue(cartridge.manufactureDate) },
        { order: 16, value: this.getSafeValue(this.dateToTimestamp(cartridge.mostRecentUsage)) }
      ]);
    });

    return table.generateBox();
  }

  // ============================================================================
  // CLEANING CARTRIDGES
  // ============================================================================


  private createCleaningCartridgesTable(data: any[]): Box {

    //console.log('[Ibmts4500CartridgesConfigurationPage] Cleaning cartridges data:', JSON.stringify(data.splice(0, 2), null, 2));

    const table = new Table();
    table.setLabel('Cleaning Cartridges Configuration');

    // Add headers
    table
      .addHeader({ value: 'Volser', property: 'volser', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'Cleans Remaining', property: 'cleansRemaining', number: true, trim: true })
      .addHeader({ value: 'Most Recent Usage', property: 'mostRecentUsage', number: true, unit: UNIT.timestamp });

    // Add data rows
    data.forEach(cartridge => {

      table.addRow([
        { order: 0, value: this.getSafeValue(cartridge.volser) },
        { order: 1, value: this.getSafeValue(cartridge.mediaType) },
        { order: 2, value: this.getSafeValue(cartridge.location) },
        { order: 3, value: this.getSafeValue(cartridge.internalAddress) },
        { order: 4, value: this.getSafeValue(cartridge.cleansRemaining) },
        { order: 5, value: this.getSafeValue(this.dateToTimestamp(cartridge.mostRecentUsage)) }
      ]);
    });

    return table.generateBox();
  }

  // ============================================================================
  // DIAGNOSTIC CARTRIDGES
  // ============================================================================



  private createDiagnosticCartridgesTable(data: any[]): Box {
    const table = new Table();
    table.setLabel('Diagnostic Cartridges Configuration');

    // Add headers - based on original diagnostic cartridges implementation
    table
      .addHeader({ value: 'Volser', property: 'volser', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'Serial Number', property: 'serialNumber', trim: true })
      .addHeader({ value: 'Type', property: 'type', trim: true })
      .addHeader({ value: 'Vendor', property: 'vendor', trim: true })
      .addHeader({ value: 'Density (code)', property: 'density', trim: true })
      .addHeader({ value: 'Native Capacity (TB)', property: 'nativeCapacity', number: true, trim: true })
      //.addHeader({ value: 'Used Capacity (TB)', property: 'usedCapacity', number: true, trim: true })
      //.addHeader({ value: 'Usage %', property: 'usagePercent', number: true, trim: true })
      //.addHeader({ value: 'Free Capacity (TB)', property: 'freeCapacity', number: true, trim: true })
      .addHeader({ value: 'Format', property: 'format', trim: true })
      .addHeader({ value: 'Operational Status', property: 'operationalStatus', trim: true })
      //.addHeader({ value: 'Data Written', property: 'dataWritten', trim: true })
      .addHeader({ value: 'Mounts', property: 'mounts', trim: true })
      .addHeader({ value: 'Lifetime Remaining', property: 'lifetimeRemaining', number: true, unit: UNIT.percent, invertColors: true,  trim: true })
      .addHeader({ value: 'Manufacture date', property: 'manufactureDate', trim: true })
      .addHeader({ value: 'Most Recent Usage', property: 'mostRecentUsage', number: true, unit: UNIT.timestamp });

    // Add data rows
    data.forEach(cartridge => {
      const nativeCapacity = this.getCapacityValue(cartridge, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB', 'diagnosticConfig.nativeCapacityTB');
      const compressedCapacity = this.getCapacityValue(cartridge, 'compressedCapacityTB', 'mediaConfig.compressedCapacityTB', 'capacityConfig.compressedCapacityTB', 'diagnosticConfig.compressedCapacityTB');
      const usedCapacity = this.getCapacityValue(cartridge, 'usedCapacityTB', 'mediaConfig.usedCapacityTB', 'capacityConfig.usedCapacityTB', 'diagnosticConfig.usedCapacityTB');
      const usagePercent = this.getCapacityValue(cartridge, 'usedCapacityPercent', 'mediaConfig.usedCapacityPercent', 'capacityConfig.usedCapacityPercent', 'diagnosticConfig.usedCapacityPercent');
      const freeCapacity = this.getCapacityValue(cartridge, 'freeCapacityTB', 'mediaConfig.freeCapacityTB', 'capacityConfig.freeCapacityTB', 'diagnosticConfig.freeCapacityTB');
      const nativeCapacityWithTooltip = compressedCapacity > 0 ? `${this.formatCapacityValue(nativeCapacity)} (Compressed: ${this.formatCapacityValue(compressedCapacity)} TB)` : this.formatCapacityValue(nativeCapacity);

      table.addRow([
        { order: 0, value: this.getSafeValue(cartridge.volser) },
        { order: 1, value: this.getSafeValue(cartridge.mediaType) },
        { order: 2, value: this.getSafeValue(cartridge.location) },
        { order: 3, value: this.getSafeValue(cartridge.internalAddress) },
        { order: 4, value: this.getSafeValue(cartridge.serialNumber) },
        { order: 5, value: this.getSafeValue(cartridge.type) },
        { order: 6, value: this.getSafeValue(cartridge.vendor) },
        { order: 7, value: this.getSafeValue(cartridge.density) + ' (' + this.getSafeValue(cartridge.densityCode) + ')' },
        { order: 8, value: this.formatCapacityValue(nativeCapacity), tooltip: nativeCapacityWithTooltip },
        //{ order: 9, value: this.formatCapacityValue(usedCapacity) },
        //{ order: 10, value: this.formatCapacityValue(usagePercent) },
        //{ order: 11, value: this.formatCapacityValue(freeCapacity) },
        { order: 9, value: this.getSafeValue(cartridge.format) },
        { order: 10, value: this.getSafeValue(cartridge.operationalStatus) },
        //  { order: 14, value: this.getSafeValue(cartridge.dataWrittenToCartridge) },
        { order: 11, value: this.getSafeValue(cartridge.mounts) },
        { order: 12, value: TapeLibraryConfigurationHelper.formatPercentageValue(cartridge.lifetimeRemaining) },
        { order: 13, value: this.getSafeValue(cartridge.manufactureDate) },
        { order: 14, value: this.getSafeValue(this.dateToTimestamp(cartridge.mostRecentUsage)) }
      ]);
    });

    return table.generateBox();
  }

  // ============================================================================
  // CARTRIDGE MAPPING
  // ============================================================================

  protected mapCartridgeData(cartridge: any, cartridgeType: string): any {
    switch (cartridgeType) {
      case 'data':
        return {
          volser: cartridge.physicalConfig?.volser || cartridge.volser,
          mediaType: cartridge.physicalConfig?.mediaType || cartridge.mediaType,
          location: cartridge.physicalConfig?.location || cartridge.location,
          elementAddress: cartridge.physicalConfig?.elementAddress || cartridge.elementAddress,
          internalAddress: cartridge.physicalConfig?.internalAddress || cartridge.internalAddress,
          state: cartridge.physicalConfig?.state || cartridge.state,
          logicalLibrary: cartridge.assignmentConfig?.logicalLibrary || cartridge.physicalConfig?.logicalLibrary || cartridge.logicalLibrary,
          logicalLibraryName: cartridge.physicalConfig?.logicalLibraryName || cartridge.logicalLibraryName,
          logicalLibraryHashId: cartridge.assignmentConfig?.logicalLibraryHashId || cartridge.logicalLibraryHashId,
          nativeCapacityTB: cartridge.capacityConfig?.nativeCapacityTB || cartridge.nativeCapacityTB,
          compressedCapacityTB: cartridge.capacityConfig?.compressedCapacityTB || cartridge.compressedCapacityTB,
          usedCapacityTB: cartridge.capacityConfig?.usedCapacityTB || cartridge.usedCapacityTB,
          usedCapacityPercent: cartridge.capacityConfig?.usedCapacityPercent || cartridge.usedCapacityPercent,
          freeCapacityTB: cartridge.capacityConfig?.freeCapacityTB || cartridge.freeCapacityTB,
          lifetimeRemaining: cartridge.capacityConfig?.lifetimeRemaining || cartridge.lifetimeRemaining,
          encrypted: cartridge.securityConfig?.encrypted || cartridge.encrypted,
          dataWrittenToCartridge: cartridge.lifetimeMetrics?.dataWrittenToCartridge || cartridge.dataWrittenToCartridge,
          mounts: cartridge.lifetimeMetrics?.mounts || cartridge.usageConfig?.mounts || cartridge.mounts,
          mostRecentUsage: cartridge.usageConfig?.mostRecentUsage || cartridge.mostRecentUsage,
          manufactureDate: cartridge.physicalConfig?.manufactureDate,
          vendor: cartridge.physicalConfig?.vendor || cartridge.vendor,
          serialNumber: cartridge.physicalConfig?.serialNumber || cartridge.serialNumber,
          type: cartridge.physicalConfig?.type || cartridge.type,
          _original: cartridge
        };
      case 'cleaning':
        return {
          // volser: cartridge.physicalConfig?.volser || cartridge.volser,
          // mediaType: cartridge.physicalConfig?.mediaType || cartridge.mediaType,
          // location: cartridge.physicalConfig?.location || cartridge.location,
          // elementAddress: cartridge.physicalConfig?.elementAddress || cartridge.elementAddress,
          // state: cartridge.physicalConfig?.state || cartridge.state,
          // logicalLibrary: cartridge.assignmentConfig?.logicalLibrary || cartridge.physicalConfig?.logicalLibrary || cartridge.logicalLibrary,
          // cleaningCycles: cartridge.usageConfig?.cleaningCycles || cartridge.cleaningCycles,
          // maxCleaningCycles: cartridge.usageConfig?.maxCleaningCycles || cartridge.maxCleaningCycles,
          // lastCleaningDate: cartridge.usageConfig?.lastCleaningDate || cartridge.lastCleaningDate,
          // _original: cartridge
          volser: cartridge.physicalConfig?.volser || cartridge.volser,
          mediaType: cartridge.physicalConfig?.mediaType || cartridge.mediaType,
          location: cartridge.physicalConfig?.location || cartridge.location,
          internalAddress: cartridge.physicalConfig?.internalAddress || cartridge.internalAddress,
          state: cartridge.physicalConfig?.state || cartridge.state,
          cleansRemaining: cartridge.cleaningConfig?.cleansRemaining || cartridge.cleansRemaining,
          totalCleans: cartridge.cleaningConfig?.totalCleans || cartridge.totalCleans,
          usagePercentage: cartridge.cleaningConfig?.usagePercentage || cartridge.usagePercentage,
          operationalStatus: cartridge.statusConfig?.operationalStatus || cartridge.operationalStatus,
          replacementNeeded: cartridge.statusConfig?.replacementNeeded || cartridge.replacementNeeded,
          mostRecentUsage: cartridge.usageConfig?.mostRecentUsage || cartridge.mostRecentUsage,
          // Keep original data for debugging
          _original: cartridge
        };
      case 'diagnostic':
        return {
          // Physical configuration
          volser: cartridge.physicalConfig?.volser || cartridge.volser,
          mediaType: cartridge.physicalConfig?.mediaType || cartridge.mediaType,
          location: cartridge.physicalConfig?.location || cartridge.location,
          internalAddress: cartridge.physicalConfig?.internalAddress || cartridge.internalAddress,
          serialNumber: cartridge.physicalConfig?.serialNumber || cartridge.serialNumber,
          type: cartridge.physicalConfig?.type || cartridge.type,
          vendor: cartridge.physicalConfig?.vendor || cartridge.vendor,
          state: cartridge.physicalConfig?.state || cartridge.state,

          // Diagnostic configuration
          density: cartridge.diagnosticConfig?.density || cartridge.density,
          densityCode: cartridge.diagnosticConfig?.densityCode || cartridge.densityCode,
          format: cartridge.diagnosticConfig?.format || cartridge.format,
          nativeCapacityTB: cartridge.diagnosticConfig?.nativeCapacityTB || cartridge.nativeCapacityTB,
          compressedCapacityTB: cartridge.diagnosticConfig?.compressedCapacityTB || cartridge.compressedCapacityTB,
          usedCapacityTB: cartridge.diagnosticConfig?.usedCapacityTB || cartridge.usedCapacityTB,
          usedCapacityPercent: cartridge.diagnosticConfig?.usedCapacityPercent || cartridge.usedCapacityPercent,
          freeCapacityTB: cartridge.diagnosticConfig?.freeCapacityTB || cartridge.freeCapacityTB,
          lifetimeRemaining: cartridge.diagnosticConfig?.lifetimeRemaining || cartridge.lifetimeRemaining,

          // Status configuration
          operationalStatus: cartridge.statusConfig?.operationalStatus || cartridge.operationalStatus,
          healthStatus: cartridge.statusConfig?.healthStatus || cartridge.healthStatus,

          // Usage configuration
          dataWrittenToCartridge: cartridge.lifetimeMetrics?.dataWrittenToCartridge || cartridge.dataWrittenToCartridge,
          mounts: cartridge.lifetimeMetrics?.mounts || cartridge.mounts,
          mostRecentUsage: cartridge.usageConfig?.mostRecentUsage || cartridge.mostRecentUsage,
          manufactureDate: cartridge.physicalConfig?.manufactureDate,
          _original: cartridge
        };
      case 'unassigned':
        return {
          // Basic identification
          volser: cartridge.volser,
          internalAddress: cartridge.internalAddress,
          elementAddress: cartridge.elementAddress,
          cartridgeId: cartridge.cartridgeId,

          // Location information
          location: cartridge.location,
          displayName: cartridge.displayName,

          // Status and state
          status: cartridge.status,
          accessible: cartridge.accessible,
          state: cartridge.status, // Map status to state for consistency

          // Assignment status
          isUnassigned: cartridge.assignmentStatus?.isUnassigned,
          assignmentReason: cartridge.assignmentStatus?.reason,
          availableForAssignment: cartridge.assignmentStatus?.availableForAssignment,

          // Data cartridge specific properties
          mediaType: cartridge.mediaType,
          mostRecentUsage: cartridge.mostRecentUsage,
          mostRecentVerification: cartridge.mostRecentVerification,
          nextVerification: cartridge.nextVerification,
          logicalLibrary: cartridge.logicalLibrary,
          logicalLibraryHashId: cartridge.logicalLibraryHashId,
          density: cartridge.density,
          densityCode: cartridge.densityCode,
          format: cartridge.format,
          lifetimeRemaining: cartridge.lifetimeRemaining,
          manufactureDate: cartridge.manufactureDate,
          nativeCapacity: cartridge.nativeCapacity,
          serialNumber: cartridge.serialNumber,
          cartridgeType: cartridge.cartridgeType,
          typeDescription: cartridge.typeDescription,
          vendor: cartridge.vendor,
          worm: cartridge.worm,
          encrypted: cartridge.encrypted,

          // Lifetime metrics if available
          mounts: cartridge.lifetimeMetrics?.mounts,
          dataWrittenToCartridge: cartridge.lifetimeMetrics?.dataWrittenToCartridge,
          errorsCorrectedRead: cartridge.lifetimeMetrics?.errorsCorrectedRead,
          errorsCorrectedWrite: cartridge.lifetimeMetrics?.errorsCorrectedWrite,
          errorsUncorrectedRead: cartridge.lifetimeMetrics?.errorsUncorrectedRead,
          errorsUncorrectedWrite: cartridge.lifetimeMetrics?.errorsUncorrectedWrite,
          motionMeters: cartridge.lifetimeMetrics?.motionMeters,

          // Keep original data for debugging
          _original: cartridge
        };
      default:
        return cartridge;
    }
  }
}