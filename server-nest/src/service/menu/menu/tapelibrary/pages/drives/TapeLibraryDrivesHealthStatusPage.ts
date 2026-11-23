import { Tab, Box } from '@dto/pageResponse.dto';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { TapeLibraryPage } from '../../base/TapeLibraryPage';
import { Table } from '@menu/menu/Table';
import { Request } from 'express';
import { Color } from '@const/color.constants';

/**
 * Base page for displaying drives health status information
 * Shows health status data for all drives in a logical library
 */
export abstract class TapeLibraryDrivesHealthStatusPage extends TapeLibraryPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new TapeLibraryRepository();
  }

  protected async getPageTitle(): Promise<string> {
    return 'Drives Health Status';
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Create main tab for drives health status
      const mainTab: Tab<Box> = {
        title: 'Drives Health Status',
        content: []
      };

      // Create drives health status table
      const healthTable = await this.createDrivesHealthStatusTable();
      mainTab.content.push(healthTable.generateBox());

      // Create health summary table
      const summaryTable = await this.createHealthSummaryTable();
      if (summaryTable) {
        mainTab.content.push(summaryTable.generateBox());
      }

      tabs.push(mainTab);

    } catch (error) {
      // console.error(`[TapeLibraryDrivesHealthStatusPage.getContent] Error loading drives health status for ${this.itemId}:`, error);

      // Create error tab
      const errorTab: Tab<Box> = {
        title: 'Error',
        content: []
      };

      const errorTable = new Table();
      errorTable.setLabel('Error Loading Drives Health Status');
      errorTable.addHeader({ value: 'Error Message', property: 'error', trim: false });
      errorTable.addRow([
        { order: 0, value: error.message || 'Unknown error occurred' }
      ]);

      errorTab.content.push(errorTable.generateBox());
      tabs.push(errorTab);
    }

    return tabs;
  }

  /**
   * Create table showing drives health status data
   */
  private async createDrivesHealthStatusTable(): Promise<Table> {
    const table = new Table();
    table.setLabel('Drives Health Status Summary');

    // Add headers for health status table
    table.addHeader({ value: 'Drive Name', property: 'driveName', trim: false })
      .addHeader({ value: 'Overall Health', property: 'health', trim: false })
      .addHeader({ value: 'Status', property: 'status', trim: false })
      .addHeader({ value: 'Temperature', property: 'temperature', trim: false })
      .addHeader({ value: 'Error Count', property: 'errorCount', trim: false })
      .addHeader({ value: 'Cleaning Required', property: 'cleaningRequired', trim: false })
      .addHeader({ value: 'Last Check', property: 'lastCheck', trim: false });

    try {
      // Get drives for this logical library
      const drives = await this.repository.getDrives(this.itemId, this.hwType);

      // Sort drives by name
      drives.sort((a, b) => a.driveName.localeCompare(b.driveName));

      for (const drive of drives) {
        // Generate sample health status data (in real implementation would come from database)
        const healthData = this.generateSampleHealthData(drive);

        table.addRow([
          { order: 0, value: drive.driveName },
          { order: 1, value: healthData.health, bgColor: this.getHealthColor(healthData.health) },
          { order: 2, value: drive.status || 'Unknown' },
          { order: 3, value: healthData.temperature },
          { order: 4, value: healthData.errorCount },
          { order: 5, value: healthData.cleaningRequired },
          { order: 6, value: healthData.lastCheck }
        ]);
      }

      // If no drives found, add empty row
      if (drives.length === 0) {
        table.addRow([
          { order: 0, value: 'No drives found' },
          { order: 1, value: '-' },
          { order: 2, value: '-' },
          { order: 3, value: '-' },
          { order: 4, value: '-' },
          { order: 5, value: '-' },
          { order: 6, value: '-' }
        ]);
      }

    } catch (error) {
      // console.error('[TapeLibraryDrivesHealthStatusPage.createDrivesHealthStatusTable] Error:', error);
      table.addRow([
        { order: 0, value: 'Error loading drives' },
        { order: 1, value: '-' },
        { order: 2, value: '-' },
        { order: 3, value: '-' },
        { order: 4, value: '-' },
        { order: 5, value: '-' },
        { order: 6, value: '-' }
      ]);
    }

    return table;
  }

  /**
   * Create summary table with health statistics
   */
  private async createHealthSummaryTable(): Promise<Table | null> {
    try {
      const drives = await this.repository.getDrives(this.itemId, this.hwType);

      if (drives.length === 0) {
        return null;
      }

      const table = new Table();
      table.setLabel('Health Summary Statistics');

      table.addHeader({ value: 'Health Metric', property: 'metric', trim: false })
        .addHeader({ value: 'Count', property: 'count', trim: false })
        .addHeader({ value: 'Percentage', property: 'percentage', trim: false });

      // Calculate health statistics (sample data)
      const totalDrives = drives.length;
      const healthyDrives = Math.floor(totalDrives * 0.8);
      const warningDrives = Math.floor(totalDrives * 0.15);
      const criticalDrives = totalDrives - healthyDrives - warningDrives;

      const healthData = [
        {
          metric: 'Healthy',
          count: healthyDrives,
          percentage: `${Math.round((healthyDrives / totalDrives) * 100)}%`,
          color: Color.tape.drive.health.healthy
        },
        {
          metric: 'Warning',
          count: warningDrives,
          percentage: `${Math.round((warningDrives / totalDrives) * 100)}%`,
          color: Color.tape.drive.health.warning
        },
        {
          metric: 'Critical',
          count: criticalDrives,
          percentage: `${Math.round((criticalDrives / totalDrives) * 100)}%`,
          color: Color.tape.drive.health.critical
        }
      ];

      healthData.forEach((health) => {
        table.addRow([
          { order: 0, value: health.metric, bgColor: health.color },
          { order: 1, value: health.count.toString() },
          { order: 2, value: health.percentage }
        ]);
      });

      return table;

    } catch (error) {
      // console.error('[TapeLibraryDrivesHealthStatusPage.createHealthSummaryTable] Error:', error);
      return null;
    }
  }

  /**
   * Generate sample health data for a drive
   * In real implementation, this would come from health monitoring system
   */
  private generateSampleHealthData(drive: any): any {
    const healthStates = ['Healthy', 'Warning', 'Critical'];
    const healthState = healthStates[Math.floor(Math.random() * healthStates.length)];

    return {
      health: healthState,
      temperature: `${Math.floor(Math.random() * 20 + 35)}°C`,
      errorCount: Math.floor(Math.random() * 10),
      cleaningRequired: Math.random() > 0.8 ? 'Yes' : 'No',
      lastCheck: `${Math.floor(Math.random() * 24 + 1)} hours ago`
    };
  }

  /**
   * Get color for health status
   */
  private getHealthColor(health: string): string {
    const colors = {
      'Healthy': Color.tape.drive.health.healthy,
      'Warning': Color.tape.drive.health.warning,
      'Critical': Color.tape.drive.health.critical
    };
    return colors[health] || Color.tape.drive.health.unknown;
  }
}