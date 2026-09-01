import { TapeLibraryGanttPage } from './TapeLibraryGanttPage';
import { Request } from 'express';

/**
 * Abstract base class for Tape Library Drive Pages
 * Provides functionality for individual drive with Gantt diagram
 */
export abstract class TapeLibraryDrivePage extends TapeLibraryGanttPage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  /**
   * Get page title with drive information
   */
  async getPageTitle(): Promise<string> {
    try {
      const driveInfo = await this.getDriveInfo();
      return `Drive - ${driveInfo?.location || driveInfo?.driveName || this.itemId}`;
    } catch (error) {
      return `Drive - ${this.itemId}`;
    }
  }

  /**
   * Get drive IDs for Gantt diagram - single drive
   */
  protected async getDriveIds(): Promise<string[]> {
    return [this.itemId];
  }

  /**
   * Get drive information
   * Must be implemented by subclasses to handle specific data loading
   */
  protected abstract getDriveInfo(): Promise<any>;
}