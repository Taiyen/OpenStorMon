import { Request } from 'express';
import { Tab, Box, TableBox } from '@xormon/common/pageResponse.dto';
import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';

/**
 * Quantum Scalar Elements Configuration Page
 * Shows configuration of elements assigned to the logical library (partition)
 */
export class QuantumScalarLogicallibraryElementsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType: string = HwTypeKey.QUANTUMSCALAR;
  protected dataLoader: QuantumScalarPartitionDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new QuantumScalarPartitionDataLoader(new TapeLibraryRepository(this.objectItemsRepository));
  }

  async getPageTitle(): Promise<string> {
    return 'Elements Configuration';
  }

  protected getSectionTitle(): string {
    return 'Elements Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      const partitionData = await this.dataLoader.loadData(this.itemId);

      // Find the partition data for this logical library
      const partition = Object.values(partitionData)[0] as any;

      if (partition && partition.assignedElements && partition.assignedElements.length > 0) {
        const elementsTab: Tab<Box> = {
          title: 'Elements Configuration',
          content: []
        };

        const elementsTable = this.createElementsTable(partition.assignedElements);
        elementsTab.content.push(elementsTable.generateBox());
        tabs.push(elementsTab);
      } else {
        // No elements assigned
        const noElementsTab: Tab<Box> = {
          title: 'Elements Configuration',
          content: []
        };

        const noDataTable = this.createNoElementsTable();
        noElementsTab.content.push(noDataTable.generateBox());
        tabs.push(noElementsTab);
      }

    } catch (error) {
      //console.error('[QuantumScalarElementsconfigurationPage] Error loading elements data:', error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Not used in this implementation - we override getContent()
    return new Table();
  }

  /**
   * Create elements configuration table
   */
  private createElementsTable(elements: any[]): Table {
    const table = new Table();
    table.setLabel('Assigned Elements Configuration');

    // Headers based on actual element data structure
    table.addHeader({ value: 'Address', property: 'address', trim: false });
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Element Type', property: 'coordinateTypeText', trim: false });
    table.addHeader({ value: 'Barcode', property: 'barcode', trim: false });
    table.addHeader({ value: 'Owner', property: 'owner', trim: false });
    table.addHeader({ value: 'Configured Type', property: 'configuredType', trim: false });
    table.addHeader({ value: 'Shared', property: 'shared', trim: false });
    table.addHeader({ value: 'IE Status', property: 'ieStatusText', trim: false });

    elements.forEach(element => {
      const location = element.location || this.formatCoordinate(element.coordinate);
      const shared = element.shared !== undefined ? (element.shared ? 'Yes' : 'No') : 'N/A';
      const ieStatusText = element.ieStatusText || this.formatIEStatus(element.ieStatus);
      const configuredTypeText = element.configuredType === 0 ? 'Standard' : `Type ${element.configuredType}`;

      table.addRow([
        { order: 0, value: this.getSafeValue(element.address) },
        { order: 1, value: location },
        { order: 2, value: this.getSafeValue(element.coordinateTypeText) },
        { order: 3, value: this.getSafeValue(element.barcode) },
        { order: 4, value: this.getSafeValue(element.owner) },
        { order: 5, value: configuredTypeText },
        { order: 6, value: shared },
        { order: 7, value: ieStatusText }
      ]);
    });

    return table;
  }

  /**
   * Create table for when no elements are assigned
   */
  private createNoElementsTable(): Table {
    const table = new Table();
    table.setLabel('Assigned Elements Configuration');
    table.addHeader({ value: 'Status', property: 'status', trim: false });
    table.addHeader({ value: 'Message', property: 'message', trim: false });

    table.addRow([
      { order: 0, value: 'No Elements Assigned' },
      { order: 1, value: 'This logical library has no elements assigned to it' }
    ]);

    return table;
  }

  /**
   * Format coordinate information for display
   * Based on XML structure: frame/rack/section/column/row/type
   */
  private formatCoordinate(coordinate: any): string {
    if (!coordinate) return 'N/A';

    // TODO: Add proper coordinate formatting based on existing system
    // For now, create a simple format
    const parts = [];
    if (coordinate.frame !== undefined) parts.push(`F${coordinate.frame}`);
    if (coordinate.rack !== undefined) parts.push(`R${coordinate.rack}`);
    if (coordinate.section !== undefined) parts.push(`S${coordinate.section}`);
    if (coordinate.column !== undefined) parts.push(`C${coordinate.column}`);
    if (coordinate.row !== undefined) parts.push(`R${coordinate.row}`);

    return parts.length > 0 ? parts.join('-') : 'N/A';
  }

  /**
   * Format configured type for display
   */
  private formatConfiguredType(configuredType: any): string {
    if (configuredType === undefined || configuredType === null) return 'N/A';

    // TODO: Add proper type mapping based on system constants
    const typeMap: Record<number, string> = {
      0: 'Storage',
      1: 'Import/Export',
      2: 'Drive',
      3: 'Transport'
    };

    return typeMap[configuredType] || `Type ${configuredType}`;
  }

  /**
   * Format IE status for display
   */
  private formatIEStatus(ieStatus: any): string {
    if (ieStatus === undefined || ieStatus === null) return 'N/A';

    // TODO: Add proper IE status mapping
    const statusMap: Record<number, string> = {
      0: 'Not IE',
      1: 'Import',
      2: 'Export',
      3: 'Import/Export'
    };

    return statusMap[ieStatus] || `Status ${ieStatus}`;
  }
}
