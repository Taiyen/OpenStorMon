import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Table } from '../../../Table';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';
import { QuantumScalarPartitionDataLoader } from '../../data-loaders/QuantumScalarPartitionDataLoader';

/**
 * Quantum Scalar Partition Utilization Page
 * Performance and utilization metrics for partitions
 * Shows capacity utilization, element/segment assignment, and operational status
 */
export class QuantumScalarPartitionUtilizationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  private dataLoader: QuantumScalarPartitionDataLoader;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, TapeLibraryMenuType.UTILIZATION, groupId);
    this.dataLoader = new QuantumScalarPartitionDataLoader(this.repository);
  }

  async getPageTitle(): Promise<string> {
    return 'Partition Utilization';
  }

  protected async loadConfigurationData(): Promise<any> {
    return await this.dataLoader.loadSummaryData(this.itemId);
  }

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Load utilization data
      const utilizationData = await this.dataLoader.loadUtilizationData(this.itemId);
      const summaryData = configData;

      // Create utilization overview tab
      tabs.push(await this.createUtilizationOverviewTab(utilizationData, summaryData));

      // Create detailed utilization tab
      tabs.push(await this.createDetailedUtilizationTab(utilizationData));

      // Create elements/segments assignment tab
      tabs.push(await this.createElementsSegmentsTab(utilizationData));

      // Create policy status tab
      tabs.push(await this.createPolicyStatusTab());

    } catch (error) {
      console.error(`[QuantumScalarPartitionUtilizationPage] Error creating tabs:`, error);
      tabs.push(this.createErrorTab('Error loading partition utilization data'));
    }

    return tabs;
  }

  /**
   * Create utilization overview tab
   */
  private async createUtilizationOverviewTab(utilizationData: any[], summaryData: any): Promise<Tab<Box>> {
    const table = new Table();
    table.setLabel('Partition Utilization Overview');

    // Add headers
    table.addHeader({ value: 'Metric', property: 'metric', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });
    table.addHeader({ value: 'Details', property: 'details', trim: false });

    // Add summary rows
    const summaryRows = [
      ['Total Partitions', summaryData.totalPartitions || 0, `${summaryData.operationalPartitions || 0} operational`],
      ['Total Drives', summaryData.totalDrives || 0, 'Across all partitions'],
      ['Total Media', summaryData.totalMedia || 0, 'Across all partitions'],
      ['Total Elements', summaryData.totalElements || 0, 'Assigned to partitions'],
      ['Total Segments', summaryData.totalSegments || 0, 'Assigned to partitions'],
      ['Average Utilization', `${summaryData.averageUtilization || 0}%`, 'Storage utilization']
    ];

    summaryRows.forEach((row, index) => {
      table.addRow([
        { order: 0, value: row[0] },
        { order: 1, value: row[1] },
        { order: 2, value: row[2] }
      ]);
    });

    return {
      title: 'Overview',
      content: [table.generateBox()]
    };
  }

  /**
   * Create detailed utilization tab
   */
  private async createDetailedUtilizationTab(utilizationData: any[]): Promise<Tab<Box>> {
    const table = new Table();
    table.setLabel('Detailed Partition Utilization');

    // Add headers
    table.addHeader({ value: 'Partition', property: 'partition', trim: false });
    table.addHeader({ value: 'Utilization', property: 'utilization', trim: false });
    table.addHeader({ value: 'Storage Slots', property: 'storage', trim: false });
    table.addHeader({ value: 'Media Count', property: 'media', trim: false });
    table.addHeader({ value: 'Drives', property: 'drives', trim: false });
    table.addHeader({ value: 'Elements', property: 'elements', trim: false });
    table.addHeader({ value: 'Segments', property: 'segments', trim: false });
    table.addHeader({ value: 'Status', property: 'status', trim: false });

    if (utilizationData.length === 0) {
      this.addNoDataRow(table, 8, 'No partition utilization data available');
    } else {
      utilizationData.forEach(partition => {
        table.addRow([
          { order: 0, value: partition.partitionName || 'Unknown' },
          { order: 1, value: `${partition.utilization || 0}%` },
          { order: 2, value: partition.storageSlotCount || 0 },
          { order: 3, value: partition.mediaCount || 0 },
          { order: 4, value: partition.driveCount || 0 },
          { order: 5, value: `${partition.assignedElementsAccessible || 0}/${partition.assignedElementsCount || 0}` },
          { order: 6, value: partition.assignedSegmentsCount || 0 },
          { order: 7, value: partition.operational ? 'Operational' : 'Offline' }
        ]);
      });
    }

    return {
      title: 'Detailed Utilization',
      content: [table.generateBox()]
    };
  }

  /**
   * Create elements/segments assignment tab
   */
  private async createElementsSegmentsTab(utilizationData: any[]): Promise<Tab<Box>> {
    const table = new Table();
    table.setLabel('Elements & Segments Assignment');

    // Add headers
    table.addHeader({ value: 'Partition', property: 'partition', trim: false });
    table.addHeader({ value: 'Total Elements', property: 'totalElements', trim: false });
    table.addHeader({ value: 'Accessible Elements', property: 'accessibleElements', trim: false });
    table.addHeader({ value: 'Inaccessible Elements', property: 'inaccessibleElements', trim: false });
    table.addHeader({ value: 'Segments', property: 'segments', trim: false });
    table.addHeader({ value: 'Element Accessibility', property: 'accessibility', trim: false });

    if (utilizationData.length === 0) {
      this.addNoDataRow(table, 6, 'No elements/segments data available');
    } else {
      utilizationData.forEach(partition => {
        const totalElements = partition.assignedElementsCount || 0;
        const accessibleElements = partition.assignedElementsAccessible || 0;
        const inaccessibleElements = partition.assignedElementsNotAccessible || 0;
        const accessibilityPercentage = totalElements > 0 ? Math.round((accessibleElements / totalElements) * 100) : 0;

        table.addRow([
          { order: 0, value: partition.partitionName || 'Unknown' },
          { order: 1, value: totalElements },
          { order: 2, value: accessibleElements },
          { order: 3, value: inaccessibleElements },
          { order: 4, value: partition.assignedSegmentsCount || 0 },
          { order: 5, value: `${accessibilityPercentage}%` }
        ]);
      });
    }

    return {
      title: 'Elements & Segments',
      content: [table.generateBox()]
    };
  }

  /**
   * Create policy status tab
   */
  private async createPolicyStatusTab(): Promise<Tab<Box>> {
    const table = new Table();
    table.setLabel('Partition Policy Status');

    try {
      const partitionData = await this.dataLoader.loadData(this.itemId);

      // Add headers
      table.addHeader({ value: 'Partition', property: 'partition', trim: false });
      table.addHeader({ value: 'Encryption', property: 'encryption', trim: false });
      table.addHeader({ value: 'Drive Cleaning', property: 'cleaning', trim: false });
      table.addHeader({ value: 'Drive Spoofing', property: 'spoofing', trim: false });
      table.addHeader({ value: 'Active Vault', property: 'activeVault', trim: false });
      table.addHeader({ value: 'Auto Import', property: 'autoImport', trim: false });
      table.addHeader({ value: 'Auto Export', property: 'autoExport', trim: false });
      table.addHeader({ value: 'EDLM', property: 'edlm', trim: false });

      if (!partitionData || Object.keys(partitionData).length === 0) {
        this.addNoDataRow(table, 8, 'No partition policy data available');
      } else {
        Object.entries(partitionData).forEach(([partitionKey, partition]: [string, any]) => {
          table.addRow([
            { order: 0, value: partition.name || 'Unknown' },
            { order: 1, value: partition.policy_encryptionEnabled ? 'Enabled' : 'Disabled' },
            { order: 2, value: partition.policy_driveCleaningEnabled ? 'Enabled' : 'Disabled' },
            { order: 3, value: partition.policy_driveSpoofingEnabled ? 'Enabled' : 'Disabled' },
            { order: 4, value: partition.policy_activeVaultEnabled ? 'Enabled' : 'Disabled' },
            { order: 5, value: partition.policy_autoImportEnabled ? 'Enabled' : 'Disabled' },
            { order: 6, value: partition.policy_autoExportEnabled ? 'Enabled' : 'Disabled' },
            { order: 7, value: partition.policy_edlmEnabled ? 'Enabled' : 'Disabled' }
          ]);
        });
      }
    } catch (error) {
      console.error(`[QuantumScalarPartitionUtilizationPage] Error loading policy data:`, error);
      this.addNoDataRow(table, 8, 'Error loading partition policy data');
    }

    return {
      title: 'Policy Status',
      content: [table.generateBox()]
    };
  }

  /**
   * Create error tab
   */
  protected createErrorTab(message: string): Tab<Box> {
    const table = new Table();
    table.setLabel('Error');
    table.addHeader({ value: 'Error Message', property: 'error', trim: false });
    table.addRow([{ order: 0, value: message }]);

    return {
      title: 'Error',
      content: [table.generateBox()]
    };
  }

  /**
   * Add a "no data" row to table
   */
  protected addNoDataRow(table: Table, columnCount: number, message: string): void {
    const row: any[] = [];
    for (let i = 0; i < columnCount; i++) {
      if (i === 0) {
        row.push({ order: i, value: message });
      } else {
        row.push({ order: i, value: '-' });
      }
    }
    table.addRow(row);
  }

  protected async createConfigurationTable(): Promise<Table> {
    // Fallback method - not used when tabs are available
    const table = new Table();
    table.setLabel('Partition Utilization');
    table.addHeader({ value: 'Information', property: 'info', trim: false });
    this.addNoDataRow(table, 1, 'Utilization data not available');
    return table;
  }

  protected getSectionTitle(): string {
    return 'Quantum Scalar Partition Utilization';
  }

  protected getTabTitle(): string {
    return 'Partition Utilization';
  }
}
