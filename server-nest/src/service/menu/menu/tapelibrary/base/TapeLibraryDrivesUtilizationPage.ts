import { TapeLibraryGanttPage } from './TapeLibraryGanttPage';
import { Request } from 'express';

/**
 * Abstract base class for Tape Library Drives Utilization Pages
 * Provides functionality for drives utilization with Gantt diagram
 */
export abstract class TapeLibraryDrivesUtilizationPage extends TapeLibraryGanttPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get page title with logical library information
   */
  async getPageTitle(): Promise<string> {
    try {
      const logicalLibraryInfo = await this.getLogicalLibraryInfo();
      return `Drives Utilization - ${logicalLibraryInfo?.name || this.itemId}`;
    } catch (error) {
      return `Drives Utilization - ${this.itemId}`;
    }
  }

  /**
   * Get utilization tab title - override for custom title
   */
  protected getUtilizationTabTitle(): string {
    return 'Drives Utilization';
  }

  /**
   * Get drive IDs for Gantt diagram - multiple drives from logical library
   */
  protected async getDriveIds(): Promise<string[]> {
    try {
      const drives = await this.getDrivesForLogicalLibrary();
      return drives.map(drive => drive.driveId || drive.item_id);
    } catch (error) {
      console.error(`[${this.constructor.name}] Error getting drive IDs:`, error);
      return [];
    }
  }

  /**
   * Get drives for this logical library
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getDrivesForLogicalLibrary(): Promise<any[]>;

  /**
   * Get logical library information
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getLogicalLibraryInfo(): Promise<any>;
}