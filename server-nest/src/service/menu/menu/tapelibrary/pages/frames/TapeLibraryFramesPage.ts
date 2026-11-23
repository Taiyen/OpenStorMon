import { TapeLibrarySectionPage } from '../../base/TapeLibrarySectionPage';
import { TapeLibraryMenuType } from '../../constants/types';
import { TapeLibraryRepository } from '../../repositories/TapeLibraryRepository';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { TABLE_STYLE_CLASS, TEXT_STYLE_CLASS, BOX_TYPE } from '@const/pageResponse.constants';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { Request } from 'express';
import { Color } from '@const/color.constants';

/**
 * Base class for tape library frames configuration pages
 * Provides common functionality for displaying and managing frames configuration
 */
export abstract class TapeLibraryFramesPage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.FRAMES, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
  }

  /**
   * Load frames configuration data from repository
   * Data is loaded from 'configuration' property containing framesConfiguration
   */
  protected async loadFramesData(): Promise<any> {
    try {
      const result = await this.repository.getPropertyValue(this.itemId, 'configuration');
      const configData = JSON.parse(result);
      return configData.framesConfiguration;
    } catch (error) {
      console.error(`[TapeLibraryFramesPage.loadFramesData] Error loading frames data:`, error);
      return null;
    }
  }

  /**
   * Create basic frames configuration tabs
   */
  protected async createFramesConfigurationTabs(framesData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Frames Overview Tab
      const overviewTab = this.createFramesOverviewTab(framesData);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Frames Details Tab
      const detailsTab = this.createFramesDetailsTab(framesData);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      return tabs;
    } catch (error) {
      console.error('Error creating frames configuration tabs:', error);
      return [this.createErrorTab(error.message || 'Error creating frames configuration tabs')];
    }
  }

  /**
   * Create Frames Overview Tab
   */
  protected createFramesOverviewTab(framesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Frames Summary
      const framesSummaryBox = this.createFramesSummaryTableBox(framesData);
      if (framesSummaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Frames Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          framesSummaryBox
        );
      }

      // Frame Types Distribution
      const frameTypesBox = this.createFrameTypesTableBox(framesData);
      if (frameTypesBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Frame Types Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          frameTypesBox
        );
      }

      return {
        title: 'Frames Overview',
        content: content
      };
    } catch (error) {
      console.error('Error creating frames overview tab:', error);
      return null;
    }
  }

  /**
   * Create Frames Details Tab
   */
  protected createFramesDetailsTab(framesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Complete frames configuration table
      const framesTable = this.createFramesConfigurationTable(framesData);
      if (framesTable) {
        content.push(framesTable.generateBox());
      }

      return {
        title: 'Frames Configuration',
        content: content
      };
    } catch (error) {
      console.error('Error creating frames details tab:', error);
      return null;
    }
  }

  /**
   * Create frames summary table
   */
  protected createFramesSummaryTableBox(framesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Frames Summary');

      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const frames = Object.values(framesData || {});
      const totalFrames = frames.length;
      const baseFrames = frames.filter((frame: any) => frame.frameType === 'base').length;
      const expansionFrames = frames.filter((frame: any) => frame.frameType === 'expansion').length;
      const totalSlots = frames.reduce((sum: number, frame: any) => sum + (frame.slots || 0), 0);
      const totalCartridges = frames.reduce((sum: number, frame: any) => sum + (frame.cartridges || 0), 0);
      const totalDrives = frames.reduce((sum: number, frame: any) => sum + (frame.drives || 0), 0);

      const summaryData = [
        { property: 'Total Frames', value: totalFrames },
        { property: 'Base Frames', value: baseFrames },
        { property: 'Expansion Frames', value: expansionFrames },
        { property: 'Total Slots', value: totalSlots },
        { property: 'Total Cartridges', value: totalCartridges },
        { property: 'Total Drives', value: totalDrives }
      ];

      summaryData.forEach((item) => {
        table.addRow([
          { order: 0, value: item.property },
          { order: 1, value: String(item.value) }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating frames summary table:', error);
      return null;
    }
  }

  /**
   * Create frame types distribution table
   */
  protected createFrameTypesTableBox(framesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Frame Types Distribution');

      table
        .addHeader({ value: 'Frame Type', property: 'frameType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Total Slots', property: 'totalSlots', number: true, trim: true })
        .addHeader({ value: 'Total Drives', property: 'totalDrives', number: true, trim: true });

      const frames = Object.values(framesData || {});
      const typeStats = this.calculateFrameTypeStats(frames);

      Object.entries(typeStats).forEach(([type, stats]: [string, any]) => {
        table.addRow([
          { order: 0, value: this.formatFrameType(type) },
          { order: 1, value: stats.count },
          { order: 2, value: stats.totalSlots },
          { order: 3, value: stats.totalDrives }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating frame types table:', error);
      return null;
    }
  }

  /**
   * Create frames configuration table
   */
  protected createFramesConfigurationTable(framesData: any): Table | null {
    try {
      const table = new Table();
      table.setLabel('Frames Configuration');
      table.setStretch();

      table
        .addHeader({ value: 'Frame ID', property: 'frameId', trim: true })
        .addHeader({ value: 'Serial Number', property: 'serialNumber', trim: true })
        .addHeader({ value: 'MTM', property: 'mtm', trim: true })
        .addHeader({ value: 'Type', property: 'frameType', trim: true })
        .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
        .addHeader({ value: 'State', property: 'state', trim: true })
        .addHeader({ value: 'Slots', property: 'slots', number: true, trim: true })
        .addHeader({ value: 'Cartridges', property: 'cartridges', number: true, trim: true })
        .addHeader({ value: 'Drives', property: 'drives', number: true, trim: true })
        .addHeader({ value: 'I/O Stations', property: 'ioStations', number: true, trim: true })
        .addHeader({ value: 'Last Update', property: 'lastUpdate', number: true, unit: UNIT.timestamp, trim: false });

      const frames = Object.values(framesData || {});
      frames.forEach((frame: any) => {
        table.addRow([
          {
            order: 0,
            value: frame.frameIdentifier || frame.location || 'Unknown',
            styleClass: undefined
          },
          {
            order: 1,
            value: frame.serialNumber || 'N/A',
            styleClass: undefined
          },
          {
            order: 2,
            value: frame.mtm || 'N/A',
            styleClass: undefined
          },
          {
            order: 3,
            value: this.formatFrameType(frame.frameType),
            styleClass: undefined
          },
          {
            order: 4,
            value: frame.mediaType || 'N/A',
            styleClass: undefined
          },
          {
            order: 5,
            value: frame.state || 'Unknown',
            bgColor: this.getStateColor(frame.state),
            styleClass: undefined
          },
          {
            order: 6,
            value: frame.slots || 0,
            styleClass: undefined
          },
          {
            order: 7,
            value: frame.cartridges || 0,
            styleClass: undefined
          },
          {
            order: 8,
            value: frame.drives || 0,
            styleClass: undefined
          },
          {
            order: 9,
            value: frame.ioStations || 0,
            styleClass: undefined
          },
          {
            order: 10,
            value: this.parseTimestamp(frame.timestamp),
            styleClass: undefined
          }
        ]);
      });

      return table;
    } catch (error) {
      console.error('Error creating frames configuration table:', error);
      return null;
    }
  }

  /**
   * Calculate frame type statistics
   */
  protected calculateFrameTypeStats(frames: any[]): any {
    const stats = {};

    frames.forEach((frame: any) => {
      const type = frame.frameType || 'unknown';
      if (!stats[type]) {
        stats[type] = {
          count: 0,
          totalSlots: 0,
          totalDrives: 0
        };
      }

      stats[type].count++;
      stats[type].totalSlots += frame.slots || 0;
      stats[type].totalDrives += frame.drives || 0;
    });

    return stats;
  }

  /**
   * Format frame type for display
   */
  protected formatFrameType(frameType: string): string {
    const typeMap = {
      'base': 'Base Frame',
      'expansion': 'Expansion Frame',
      'unknown': 'Unknown Type'
    };

    return typeMap[frameType] || frameType;
  }

  /**
   * Get color for frame state
   */
  protected getStateColor(state: string): string | undefined {
    const stateColors = {
      'normal': Color.tape.frame.state.normal,      // Light green
      'warning': Color.tape.frame.state.warning,     // Light yellow
      'error': Color.tape.frame.state.error,       // Light red
      'offline': Color.tape.frame.state.offline,     // Light gray
      'maintenance': Color.tape.frame.state.maintenance  // Gray
    };

    return stateColors[state?.toLowerCase()] || undefined;
  }

  /**
   * Get color for utilization percentage
   */
  protected getUtilizationColor(utilization: number): string | undefined {
    if (utilization < 50) {
      return Color.tape.frame.utilization.low; // Light green - low utilization
    } else if (utilization < 80) {
      return Color.tape.frame.utilization.medium; // Light yellow - medium utilization
    } else if (utilization < 95) {
      return Color.tape.frame.utilization.high; // Light red - high utilization
    } else {
      return Color.tape.frame.utilization.critical; // Dark red - critical utilization
    }
  }

  /**
   * Parse timestamp to epoch seconds
   */
  protected parseTimestamp(timestamp: string): number | null {
    if (!timestamp) return null;

    try {
      return Math.floor(new Date(timestamp).getTime() / 1000);
    } catch (error) {
      console.error('Error parsing timestamp:', timestamp, error);
      return null;
    }
  }

  /**
   * Create error tab when frames cannot be loaded
   */
  protected createErrorTab(errorMessage: string): Tab<Box> {
    const errorTable = new Table();
    errorTable.setLabel('Error Information');

    errorTable
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: false });

    errorTable.addRow([
      { order: 0, value: 'Error' },
      { order: 1, value: 'Failed to load frames data' }
    ]);

    errorTable.addRow([
      { order: 0, value: 'Message' },
      { order: 1, value: errorMessage }
    ]);

    const content: Box[] = [
      {
        type: BOX_TYPE.TextBox,
        text: 'Error',
        styleClass: TEXT_STYLE_CLASS.h3
      } as TextBox,
      errorTable.generateBox()
    ];

    return {
      title: 'Frames - Error',
      content: content
    };
  }
}