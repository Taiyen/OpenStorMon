import { TapeLibraryDrivesChartGanttPage } from '../../../tapelibrary/base/TapeLibraryDrivesChartGanttPage';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { Request } from 'express';
import { Tab, Box } from '@xormon/common/pageResponse.dto';

/**
 * Quantum Scalar Drives Utilization Page
 * Shows utilization for all drives in the system with Gantt chart
 */
export class QuantumScalarDrivesutilizationPage extends TapeLibraryDrivesChartGanttPage {
  public readonly hwType = HwTypeKey.QUANTUMSCALAR;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, groupId?: string) {
    super(itemId, request, groupId);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  protected async getDrivesForLogicalLibrary(): Promise<any[]> {
    try {
      // For logical library (partition), we need to get drives by subsystem
      const driveIds = await this.repository.getItemIdsBySubsystem(this.itemId, 'drive', this.hwType);

      if (!driveIds || driveIds.length === 0) {
        return [];
      }

      // Get properties for all drive items
      const propsByItem = await this.repository.getPropertiesForItems(driveIds);

      const drives = Object.entries(propsByItem).map(([id, props]: [string, any]) => ({
        driveId: id,
        item_id: id,
        driveName: props.physicalSerialNumber || props.logicalSerialNumber || id,
        ...props
      }));

      return drives;
    } catch (error) {
      console.error(`[QuantumScalarDrivesutilizationPage] Error getting drives:`, error);
      return [];
    }
  }

  protected async getLogicalLibraryInfo(): Promise<any> {
    try {
      // For device-level drives, return device info
      const deviceInfo = await this.repository.getItemInfo(this.itemId);
      return {
        name: deviceInfo?.label || 'Device',
        id: this.itemId
      };
    } catch (error) {
      console.error(`[QuantumScalarDrivesutilizationPage] Error getting device info:`, error);
      return {
        name: 'Device',
        id: this.itemId
      };
    }
  }


  /**
  * Override getContent to create 3 separate tabs with different content
  */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];

      // Tab 1: Performance & Operations - Gantt diagram with legend
      const ganttTab = await this.createGanttTab();
      if (ganttTab) {
        tabs.push(ganttTab);
      }
      return tabs;

    } catch (error) {
      //console.error(`[QuantumScalarDrivesutilizationPage] Error generating content:`, error);
      return [{
        title: 'Error',
        content: [{
          type: 'TextBox',
          text: `Error loading data: ${error.message}`
        } as any]
      }];
    }
  }

  /**
 * Create Tab 1: Performance & Operations with Gantt diagram and legend
 */
  private async createGanttTab(): Promise<Tab<Box> | null> {
    try {
      const ganttTab: Tab<Box> = {
        title: 'Drive usage',
        content: []
      };

      // Add section header
      ganttTab.content.push({
        type: 'TextBox',
        text: 'Drives Operational Timeline',
        styleClass: 'h2'
      } as any);

      // Legend is now integrated into the Gantt diagram via Help system

      // Add Gantt diagram
      const ganttDiagram = await (this as any).createDriveGanttDiagram();
      if (ganttDiagram) {
        ganttTab.content.push(ganttDiagram);
      } else {
        ganttTab.content.push({
          type: 'TextBox',
          text: 'No drive utilization data available'
        } as any);
      }

      return ganttTab;

    } catch (error) {
      //console.error(`[Ibmts4500DrivesutilizationPage] Error creating Gantt tab:`, error);
      return null;
    }
  }

  protected getMainTabTitle(): string {
    return 'Quantum Scalar Drives Utilization';
  }

  protected getSectionHeaderText(): string {
    return 'Quantum Scalar Drives Performance and Operational Timeline';
  }
}