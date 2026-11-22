import { TapeLibraryCartridgesPage } from './TapeLibraryCartridgesPage';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';

/**
 * Cleaning Cartridges Configuration Page
 * Displays configuration for all cleaning cartridges in the library
 */
export abstract class TapeLibraryCleaningCartridgesPage extends TapeLibraryCartridgesPage {
  public abstract readonly hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, 'cleaningCartridges', group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Cleaning Cartridges Configuration`;
  }

  /**
   * Create cleaning cartridges configuration tabs
   */
  protected async createCartridgesConfigurationTabs(cartridgesData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview Tab
      const overviewTab = this.createCleaningCartridgesOverviewTab(cartridgesData);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Configuration Details Tab
      const detailsTab = this.createCleaningCartridgesDetailsTab(cartridgesData);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Cleaning Analysis Tab
      const cleaningTab = this.createCleaningCartridgesAnalysisTab(cartridgesData);
      if (cleaningTab) {
        tabs.push(cleaningTab);
      }

      return tabs;
    } catch (error) {
      // console.error('Error creating cleaning cartridges configuration tabs:', error);
      return [this.createErrorTab('Error creating cleaning cartridges configuration tabs')];
    }
  }

  /**
   * Create Cleaning Cartridges Overview Tab
   */
  protected createCleaningCartridgesOverviewTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Cleaning Cartridges Summary
      const summaryBox = this.createCartridgesSummaryTableBox(cartridgesData);
      if (summaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Cleaning Cartridges Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryBox
        );
      }

      // Cleaning Capacity Summary
      const capacityBox = this.createCleaningCapacitySummaryTableBox(cartridgesData);
      if (capacityBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Cleaning Capacity Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          capacityBox
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      // console.error('Error creating cleaning cartridges overview tab:', error);
      return null;
    }
  }

  /**
   * Create Cleaning Cartridges Details Tab
   */
  protected createCleaningCartridgesDetailsTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Main configuration table
      const configTable = this.createCartridgesConfigurationTable(cartridgesData);
      if (configTable) {
        content.push(configTable.generateBox());
      }

      return {
        title: 'Configuration Details',
        content: content
      };
    } catch (error) {
      // console.error('Error creating cleaning cartridges details tab:', error);
      return null;
    }
  }

  /**
   * Create Cleaning Cartridges Analysis Tab
   */
  protected createCleaningCartridgesAnalysisTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Usage Analysis
      const usageBox = this.createCleaningUsageAnalysisTableBox(cartridgesData);
      if (usageBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Cleaning Usage Analysis',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          usageBox
        );
      }

      // Cleans Remaining Distribution
      const distributionBox = this.createCleansRemainingDistributionTableBox(cartridgesData);
      if (distributionBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Cleans Remaining Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          distributionBox
        );
      }

      return {
        title: 'Cleaning Analysis',
        content: content
      };
    } catch (error) {
      // console.error('Error creating cleaning cartridges analysis tab:', error);
      return null;
    }
  }

  /**
   * Add type-specific summary data for cleaning cartridges
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    super.addTypeSpecificSummary(summaryData, cartridges);

    const totalCleansRemaining = cartridges.reduce((sum, c) => sum + (c.cleansRemaining || 0), 0);
    const averageCleansRemaining = cartridges.length > 0 ? Math.round(totalCleansRemaining / cartridges.length) : 0;
    const lowCleaningCapacity = cartridges.filter(c => (c.cleansRemaining || 0) <= 10).length;

    summaryData.push(
      { property: 'Total Cleans Remaining', value: totalCleansRemaining },
      { property: 'Average Cleans Remaining', value: averageCleansRemaining },
      { property: 'Low Cleaning Capacity', value: lowCleaningCapacity }
    );
  }

  /**
   * Add table headers for cleaning cartridge configuration table
   */
  protected addCartridgeTableHeaders(table: Table): void {
    table
      .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'State', property: 'state', trim: true })
      .addHeader({ value: 'Accessible', property: 'accessible', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Cleans Remaining', property: 'cleansRemaining', number: true, trim: true })
      .addHeader({ value: 'Usage Level', property: 'usageLevel', trim: true })
      .addHeader({ value: 'Life Remaining', property: 'lifeRemaining', trim: true })
      .addHeader({ value: 'Last Usage', property: 'lastUsage', number: true, unit: UNIT.timestamp, trim: false });
  }

  /**
   * Create table row for cleaning cartridge
   */
  protected createCartridgeTableRow(cartridge: any): any[] {
    const usageAnalysis = cartridge.usageAnalysis || {};

    return [
      {
        order: 0,
        value: this.getSafeValue(cartridge.volser),
        styleClass: undefined
      },
      {
        order: 1,
        value: this.getSafeValue(cartridge.internalAddress),
        styleClass: undefined
      },
      {
        order: 2,
        value: this.getSafeValue(cartridge.state || 'normal'),
        bgColor: this.getStateColor(cartridge.state || 'normal'),
        styleClass: undefined
      },
      {
        order: 3,
        value: this.getSafeValue(cartridge.accessible),
        bgColor: this.getAccessibleColor(cartridge.accessible),
        styleClass: undefined
      },
      {
        order: 4,
        value: cartridge.locationInfo?.displayName || cartridge.location || 'Unknown',
        styleClass: undefined
      },
      {
        order: 5,
        value: this.getSafeValue(cartridge.mediaType),
        styleClass: undefined
      },
      {
        order: 6,
        value: cartridge.cleansRemaining !== null ? cartridge.cleansRemaining : 'N/A',
        bgColor: this.getCleansRemainingColor(cartridge.cleansRemaining),
        styleClass: undefined
      },
      {
        order: 7,
        value: this.getSafeValue(usageAnalysis.usageLevel),
        bgColor: this.getUsageLevelColor(usageAnalysis.usageLevel),
        styleClass: undefined
      },
      {
        order: 8,
        value: this.getSafeValue(usageAnalysis.estimatedLifeRemaining),
        styleClass: undefined
      },
      {
        order: 9,
        value: this.parseTimestamp(cartridge.mostRecentUsage),
        styleClass: undefined
      }
    ];
  }

  /**
   * Create cleaning capacity summary table
   */
  private createCleaningCapacitySummaryTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Cleaning Capacity Summary');

      table
        .addHeader({ value: 'Capacity Range', property: 'range', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Percentage', property: 'percentage', number: true, trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];
      const ranges = {
        '0 cleans': 0,
        '1-10 cleans': 0,
        '11-25 cleans': 0,
        '26-50 cleans': 0,
        '50+ cleans': 0
      };

      cartridges.forEach((cartridge: any) => {
        const cleans = cartridge.cleansRemaining || 0;

        if (cleans === 0) {
          ranges['0 cleans']++;
        } else if (cleans <= 10) {
          ranges['1-10 cleans']++;
        } else if (cleans <= 25) {
          ranges['11-25 cleans']++;
        } else if (cleans <= 50) {
          ranges['26-50 cleans']++;
        } else {
          ranges['50+ cleans']++;
        }
      });

      const total = cartridges.length;
      Object.entries(ranges).forEach(([range, count]) => {
        const percentage = total > 0 ? Math.round((count / total) * 100) : 0;

        table.addRow([
          { order: 0, value: range },
          { order: 1, value: count },
          { order: 2, value: `${percentage}%` }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating cleaning capacity summary table:', error);
      return null;
    }
  }

  /**
   * Create cleaning usage analysis table
   */
  private createCleaningUsageAnalysisTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Cleaning Usage Analysis');

      table
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Cleans Remaining', property: 'cleansRemaining', number: true, trim: true })
        .addHeader({ value: 'Mounts', property: 'mounts', number: true, trim: true })
        .addHeader({ value: 'Usage Level', property: 'usageLevel', trim: true })
        .addHeader({ value: 'Estimated Life Remaining', property: 'estimatedLifeRemaining', trim: true })
        .addHeader({ value: 'Last Usage', property: 'lastUsage', number: true, unit: UNIT.timestamp, trim: false });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];

      cartridges.forEach((cartridge: any) => {
        const usageAnalysis = cartridge.usageAnalysis || {};

        table.addRow([
          { order: 0, value: this.getSafeValue(cartridge.volser) },
          { order: 1, value: cartridge.cleansRemaining || 0, bgColor: this.getCleansRemainingColor(cartridge.cleansRemaining) },
          { order: 2, value: usageAnalysis.mounts || 0 },
          { order: 3, value: this.getSafeValue(usageAnalysis.usageLevel), bgColor: this.getUsageLevelColor(usageAnalysis.usageLevel) },
          { order: 4, value: this.getSafeValue(usageAnalysis.estimatedLifeRemaining) },
          { order: 5, value: this.parseTimestamp(cartridge.mostRecentUsage) }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating cleaning usage analysis table:', error);
      return null;
    }
  }

  /**
   * Create cleans remaining distribution table
   */
  private createCleansRemainingDistributionTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Cleans Remaining Distribution');

      table
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Cleans Remaining', property: 'cleansRemaining', number: true, trim: true })
        .addHeader({ value: 'Status', property: 'status', trim: true })
        .addHeader({ value: 'Recommendation', property: 'recommendation', trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];

      // Sort by cleans remaining (ascending)
      cartridges.sort((a, b) => (a.cleansRemaining || 0) - (b.cleansRemaining || 0));

      cartridges.forEach((cartridge: any) => {
        const cleans = cartridge.cleansRemaining || 0;
        let status = 'Good';
        let recommendation = 'Continue normal operation';

        if (cleans === 0) {
          status = 'Depleted';
          recommendation = 'Replace immediately';
        } else if (cleans <= 5) {
          status = 'Critical';
          recommendation = 'Replace soon';
        } else if (cleans <= 15) {
          status = 'Low';
          recommendation = 'Monitor closely';
        }

        table.addRow([
          { order: 0, value: this.getSafeValue(cartridge.volser) },
          { order: 1, value: cleans, bgColor: this.getCleansRemainingColor(cleans) },
          { order: 2, value: status, bgColor: this.getStatusColor(status) },
          { order: 3, value: recommendation }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating cleans remaining distribution table:', error);
      return null;
    }
  }

  /**
   * Get color for cleans remaining
   */
  private getCleansRemainingColor(cleansRemaining: number | null): string | undefined {
    if (cleansRemaining === null || cleansRemaining === undefined) {
      return undefined;
    }

    if (cleansRemaining === 0) {
      return Color.tape.cleaningCartridge.remaining.depleted; // Light red - depleted
    } else if (cleansRemaining <= 5) {
      return Color.tape.cleaningCartridge.remaining.critical; // Dark red - critical
    } else if (cleansRemaining <= 15) {
      return Color.tape.cleaningCartridge.remaining.low; // Light yellow - low
    } else {
      return Color.tape.cleaningCartridge.remaining.good; // Light green - good
    }
  }

  /**
   * Get color for usage level
   */
  private getUsageLevelColor(usageLevel: string): string | undefined {
    const levelColors = {
      'low': Color.tape.cleaningCartridge.usage.low,     // Light green
      'medium': Color.tape.cleaningCartridge.usage.medium,  // Light yellow
      'high': Color.tape.cleaningCartridge.usage.high     // Light red
    };

    return levelColors[usageLevel?.toLowerCase()] || undefined;
  }

  /**
   * Get color for status
   */
  private getStatusColor(status: string): string | undefined {
    const statusColors = {
      'good': Color.tape.cleaningCartridge.status.good,      // Light green
      'low': Color.tape.cleaningCartridge.status.low,       // Light yellow
      'critical': Color.tape.cleaningCartridge.status.critical,  // Dark red
      'depleted': Color.tape.cleaningCartridge.status.depleted   // Light red
    };

    return statusColors[status?.toLowerCase()] || undefined;
  }
}