import { Request } from 'express';
import { Tab, Box, TableBox } from '@xormon/common/pageResponse.dto';
import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';

/**
 * Quantum Scalar Segments Configuration Page
 * Shows configuration of segments assigned to the logical library (partition)
 */
export class QuantumScalarLogicallibrarySegmentsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType: string = HwTypeKey.QUANTUMSCALAR;
  protected dataLoader: QuantumScalarPartitionDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new QuantumScalarPartitionDataLoader(new TapeLibraryRepository(this.objectItemsRepository));
  }

  async getPageTitle(): Promise<string> {
    return 'Segments Configuration';
  }

  protected getSectionTitle(): string {
    return 'Segments Configuration';
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      const partitionData = await this.dataLoader.loadData(this.itemId);

      // Find the partition data for this logical library
      const partition = Object.values(partitionData)[0] as any;

      if (partition && partition.assignedSegments && partition.assignedSegments.length > 0) {
        const segmentsTab: Tab<Box> = {
          title: 'Segments Configuration',
          content: []
        };

        const segmentsTable = this.createSegmentsTable(partition.assignedSegments);
        segmentsTab.content.push(segmentsTable.generateBox());
        tabs.push(segmentsTab);
      } else {
        // No segments assigned
        const noSegmentsTab: Tab<Box> = {
          title: 'Segments Configuration',
          content: []
        };

        const noDataTable = this.createNoSegmentsTable();
        noSegmentsTab.content.push(noDataTable.generateBox());
        tabs.push(noSegmentsTab);
      }

    } catch (error) {
      //console.error('[QuantumScalarSegmentsconfigurationPage] Error loading segments data:', error);
      tabs.push(this.createErrorTab(error));
    }

    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Not used in this implementation - we override getContent()
    return new Table();
  }

  /**
   * Create segments configuration table
   */
  private createSegmentsTable(segments: any[]): Table {
    const table = new Table();
    table.setLabel('Assigned Segments Configuration');

    // Headers based on actual segment data structure
    table.addHeader({ value: 'Size', property: 'size', trim: false });
    table.addHeader({ value: 'Location', property: 'location', trim: false });
    table.addHeader({ value: 'Type', property: 'coordinateTypeText', trim: false });
    table.addHeader({ value: 'Owner', property: 'owner', trim: false });
    table.addHeader({ value: 'Configured Type', property: 'configuredType', trim: false });

    segments.forEach(segment => {
      const location = segment.location || this.formatCoordinate(segment.coordinate);
      const configuredTypeText = segment.configuredType === 0 ? 'Standard' : `Type ${segment.configuredType}`;

      table.addRow([
        { order: 0, value: this.getSafeValue(segment.size) },
        { order: 1, value: location },
        { order: 2, value: this.getSafeValue(segment.coordinateTypeText) },
        { order: 3, value: this.getSafeValue(segment.owner) },
        { order: 4, value: configuredTypeText }
      ]);
    });

    return table;
  }

  /**
   * Create table for when no segments are assigned
   */
  private createNoSegmentsTable(): Table {
    const table = new Table();
    table.setLabel('Assigned Segments Configuration');
    table.addHeader({ value: 'Status', property: 'status', trim: false });
    table.addHeader({ value: 'Message', property: 'message', trim: false });

    table.addRow([
      { order: 0, value: 'No Segments Assigned' },
      { order: 1, value: 'This logical library has no segments assigned to it' }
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
}
