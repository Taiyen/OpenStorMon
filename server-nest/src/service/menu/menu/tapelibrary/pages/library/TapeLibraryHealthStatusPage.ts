import { TapeLibrarySectionPage } from '../../base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../constants/types';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { TapeLibraryStatusHelper } from '../../helpers/StatusHelper';
import { Request } from 'express';
import { Tab, Box, SummaryBox, TableBox, SummaryBoxConfigurationSection, SummaryBoxConfigurationSectionData, TableHeader, TableCell, OrientationType } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';

export abstract class TapeLibraryHealthStatusPage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.HEALTH_STATUS, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  async getPageTitle(): Promise<string> {
    const libraryInfo = await this.repository.getLibraryInfo(this.itemId);
    return `${this.getSectionTitle()} - ${libraryInfo.libraryName}`;
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      const libraryInfo = await this.repository.getLibraryInfo(this.itemId);

      // Create health status data structure
      const healthData = await this.getLibraryHealthData(this.itemId);

      const overallStatus = TapeLibraryStatusHelper.calculateOverallStatus(
        healthData.map(item => item.status)
      );

      // Create table box for component health status
      const healthTableBox = new TableBox();
      healthTableBox.header = [
        { order: 0, value: 'Component', trim: false },
        { order: 1, value: 'Status', trim: false },
        { order: 2, value: 'Last Check', trim: false },
        { order: 3, value: 'Details', trim: false }
      ];
      healthTableBox.rows = healthData.map((item, index) => [
        { order: 0, value: [item.component] },
        { order: 1, value: [item.status] },
        { order: 2, value: [item.lastCheck] },
        { order: 3, value: [item.details] }
      ]);

      // Create tab with boxes
      const tab = new Tab();
      tab.title = `${this.getSectionTitle()} - ${libraryInfo.libraryName}`;
      tab.content = [healthTableBox];

      return [tab];

    } catch (error) {
      // console.error(`[TapeLibraryHealthStatusPage.getContent] Error loading health status:`, error);

      const errorBox = new SummaryBox();
      errorBox.sections = [
        {
          section: 'Error',
          data: [
            { label: 'Error', value: ['Failed to load health status data'] },
            { label: 'Message', value: [error.message] }
          ]
        }
      ];
      errorBox.content = [];

      const errorTab = new Tab();
      errorTab.title = 'Health Status - Error';
      errorTab.content = [errorBox];
      return [errorTab];
    }
  }

  private async getLibraryHealthData(libraryId: string): Promise<any[]> {
    try {
      const healthData: any[] = [
        {
          component: 'Library Controller',
          status: 'healthy',
          lastCheck: new Date(),
          details: 'All systems operational'
        }
      ];

      // Get frames health
      const frames = await this.repository.getFrames(libraryId);
      for (const frame of frames) {
        healthData.push({
          component: `Frame ${frame.position}`,
          status: frame.status === 'online' ? 'healthy' : frame.status,
          lastCheck: new Date(),
          details: `${frame.slotCount} slots available`
        });
      }

      // Get logical libraries health
      // const logicalLibs = await this.repository.getLogicalLibraries(libraryId);
      // for (const logicalLib of logicalLibs) {
      //   healthData.push({
      //     component: `Logical Library ${logicalLib.logicalLibraryName}`,
      //     status: logicalLib.status === 'online' ? 'healthy' : logicalLib.status,
      //     lastCheck: new Date(),
      //     details: `${logicalLib.driveCount} drives, ${logicalLib.cartridgeCount} cartridges`
      //   });
      // }

      return healthData;

    } catch (error) {
      // console.error(`[TapeLibraryHealthStatusPage.getLibraryHealthData] Error:`, error);
      return [{
        component: 'Error',
        status: 'critical',
        lastCheck: new Date(),
        details: 'Failed to load health data'
      }];
    }
  }

  private async getSystemWideHealthStatusTabs(): Promise<Tab<Box>[]> {
    try {
      const libraries = await this.repository.findBySubsystem('device', '');

      const systemHealthData = [];
      for (const library of libraries) {
        const libraryInfo = await this.repository.getLibraryInfo(library.item_id);
        systemHealthData.push({
          component: `Library ${libraryInfo.libraryName}`,
          status: libraryInfo.status === 'online' ? 'healthy' : libraryInfo.status,
          lastCheck: new Date(),
          details: `${libraryInfo.frameCount} frames, ${libraryInfo.totalSlots} total slots`
        });
      }

      const overallStatus = TapeLibraryStatusHelper.calculateOverallStatus(
        systemHealthData.map(item => item.status)
      );

      // Create system overview box
      const overviewBox = new SummaryBox();
      overviewBox.sections = [
        {
          section: 'System Summary',
          data: [
            { label: 'Total Libraries', value: [libraries.length] },
            { label: 'Overall Status', value: [TapeLibraryStatusHelper.getStatusDescription(overallStatus)] }
          ]
        }
      ];
      overviewBox.content = [];

      // Create table box for libraries health
      const librariesTableBox = new TableBox();
      librariesTableBox.header = [
        { order: 0, value: 'Library', trim: false },
        { order: 1, value: 'Status', trim: false },
        { order: 2, value: 'Last Check', trim: false },
        { order: 3, value: 'Details', trim: false }
      ];
      librariesTableBox.rows = systemHealthData.map((item, index) => [
        { order: 0, value: [item.component] },
        { order: 1, value: [item.status] },
        { order: 2, value: [item.lastCheck] },
        { order: 3, value: [item.details] }
      ]);

      const tab = new Tab();
      tab.title = 'System-wide Health Status';
      tab.content = [overviewBox, librariesTableBox];
      return [tab];

    } catch (error) {
      // console.error(`[TapeLibraryHealthStatusPage.getSystemWideHealthStatusTabs] Error:`, error);

      const errorBox = new SummaryBox();
      errorBox.sections = [
        {
          section: 'Error',
          data: [
            { label: 'Error', value: ['Failed to load system health status'] },
            { label: 'Message', value: [error.message] }
          ]
        }
      ];
      errorBox.content = [];

      const errorTab = new Tab();
      errorTab.title = 'System Health Status - Error';
      errorTab.content = [errorBox];
      return [errorTab];
    }
  }
}