import { TapeLibraryCartridgesPage } from './TapeLibraryCartridgesPage';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';

/**
 * Data Cartridges Configuration Page
 * Displays configuration for all data cartridges in the library
 */
export abstract class TapeLibraryDataCartridgesPage extends TapeLibraryCartridgesPage {
  public abstract readonly hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, 'dataCartridges', group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Data Cartridges Configuration`;
  }

  /**
   * Create data cartridges configuration tabs
   */
  protected async createCartridgesConfigurationTabs(cartridgesData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview Tab
      const overviewTab = this.createDataCartridgesOverviewTab(cartridgesData);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Configuration Details Tab
      const detailsTab = this.createDataCartridgesDetailsTab(cartridgesData);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Capacity Analysis Tab
      const capacityTab = this.createDataCartridgesCapacityTab(cartridgesData);
      if (capacityTab) {
        tabs.push(capacityTab);
      }

      return tabs;
    } catch (error) {
      // console.error('Error creating data cartridges configuration tabs:', error);
      return [this.createErrorTab('Error creating data cartridges configuration tabs')];
    }
  }

  /**
   * Create Data Cartridges Overview Tab
   */
  protected createDataCartridgesOverviewTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Data Cartridges Summary
      const summaryBox = this.createCartridgesSummaryTableBox(cartridgesData);
      if (summaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Data Cartridges Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryBox
        );
      }

      // Media Types Distribution
      const mediaTypesBox = this.createMediaTypesDistributionTableBox(cartridgesData);
      if (mediaTypesBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Media Types Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          mediaTypesBox
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      // console.error('Error creating data cartridges overview tab:', error);
      return null;
    }
  }

  /**
   * Create Data Cartridges Details Tab
   */
  protected createDataCartridgesDetailsTab(cartridgesData: any): Tab<Box> | null {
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
      // console.error('Error creating data cartridges details tab:', error);
      return null;
    }
  }

  /**
   * Create Data Cartridges Capacity Tab
   */
  protected createDataCartridgesCapacityTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Capacity Analysis
      const capacityBox = this.createCapacityAnalysisTableBox(cartridgesData);
      if (capacityBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Capacity Analysis',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          capacityBox
        );
      }

      // Utilization Summary
      const utilizationBox = this.createUtilizationSummaryTableBox(cartridgesData);
      if (utilizationBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Utilization Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          utilizationBox
        );
      }

      return {
        title: 'Capacity Analysis',
        content: content
      };
    } catch (error) {
      // console.error('Error creating data cartridges capacity tab:', error);
      return null;
    }
  }

  /**
   * Add type-specific summary data for data cartridges
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    super.addTypeSpecificSummary(summaryData, cartridges);

    const assignedCartridges = cartridges.filter(c => c.logicalLibrary).length;
    const unassignedCartridges = cartridges.filter(c => !c.logicalLibrary).length;
    const encryptedCartridges = cartridges.filter(c => c.encrypted === 'yes').length;

    summaryData.push(
      { property: 'Assigned Cartridges', value: assignedCartridges },
      { property: 'Unassigned Cartridges', value: unassignedCartridges },
      { property: 'Encrypted Cartridges', value: encryptedCartridges }
    );
  }

  /**
   * Add table headers for data cartridge configuration table
   */
  protected addCartridgeTableHeaders(table: Table): void {
    table
      .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'State', property: 'state', trim: true })
      .addHeader({ value: 'Accessible', property: 'accessible', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Logical Library', property: 'logicalLibrary', trim: true })
      .addHeader({ value: 'Encrypted', property: 'encrypted', trim: true })
      .addHeader({ value: 'Format', property: 'format', trim: true })
      .addHeader({ value: 'Native Capacity (GB)', property: 'nativeCapacity', number: true, trim: true })
      .addHeader({ value: 'Lifetime Remaining %', property: 'lifetimeRemaining', number: true, trim: true })
      .addHeader({ value: 'Last Usage', property: 'lastUsage', number: true, unit: UNIT.timestamp, trim: false });
  }

  /**
   * Create table row for data cartridge
   */
  protected createCartridgeTableRow(cartridge: any): any[] {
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
        value: this.getSafeValue(cartridge.logicalLibrary),
        styleClass: undefined
      },
      {
        order: 7,
        value: this.getSafeValue(cartridge.encrypted),
        bgColor: cartridge.encrypted === 'yes' ? Color.tape.dataCartridge.encryption.encrypted : Color.tape.dataCartridge.encryption.notEncrypted,
        styleClass: undefined
      },
      {
        order: 8,
        value: this.getSafeValue(cartridge.format),
        styleClass: undefined
      },
      {
        order: 9,
        value: cartridge.nativeCapacity || 0,
        styleClass: undefined
      },
      {
        order: 10,
        value: cartridge.lifetimeRemaining !== null ? cartridge.lifetimeRemaining : 'N/A',
        bgColor: this.getLifetimeRemainingColor(cartridge.lifetimeRemaining),
        styleClass: undefined
      },
      {
        order: 11,
        value: this.parseTimestamp(cartridge.mostRecentUsage),
        styleClass: undefined
      }
    ];
  }

  /**
   * Create media types distribution table
   */
  private createMediaTypesDistributionTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Media Types Distribution');

      table
        .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Percentage', property: 'percentage', number: true, trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];
      const mediaTypes = {};

      cartridges.forEach((cartridge: any) => {
        const mediaType = cartridge.mediaType || 'Unknown';
        mediaTypes[mediaType] = (mediaTypes[mediaType] || 0) + 1;
      });

      const total = cartridges.length;
      Object.entries(mediaTypes).forEach(([mediaType, count]: [string, number]) => {
        const percentage = total > 0 ? Math.round((count / total) * 100) : 0;

        table.addRow([
          { order: 0, value: mediaType },
          { order: 1, value: count },
          { order: 2, value: `${percentage}%` }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating media types distribution table:', error);
      return null;
    }
  }

  /**
   * Create capacity analysis table
   */
  private createCapacityAnalysisTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Capacity Analysis');

      table
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Native Capacity (GB)', property: 'nativeCapacity', number: true, trim: true })
        .addHeader({ value: 'Used Bytes', property: 'usedBytes', number: true, trim: true })
        .addHeader({ value: 'Utilization %', property: 'utilization', number: true, trim: true })
        .addHeader({ value: 'Capacity Status', property: 'capacityStatus', trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];

      cartridges.forEach((cartridge: any) => {
        const capacityAnalysis = cartridge.capacityAnalysis || {};

        table.addRow([
          { order: 0, value: this.getSafeValue(cartridge.volser) },
          { order: 1, value: cartridge.nativeCapacity || 0 },
          { order: 2, value: capacityAnalysis.usedBytes || 0 },
          { order: 3, value: capacityAnalysis.utilizationPercent || 0, bgColor: this.getUtilizationColor(capacityAnalysis.utilizationPercent || 0) },
          { order: 4, value: this.getSafeValue(capacityAnalysis.capacityStatus) }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating capacity analysis table:', error);
      return null;
    }
  }

  /**
   * Create utilization summary table
   */
  private createUtilizationSummaryTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Utilization Summary');

      table
        .addHeader({ value: 'Utilization Range', property: 'range', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Percentage', property: 'percentage', number: true, trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];
      const ranges = {
        '0%': 0,
        '1-25%': 0,
        '26-50%': 0,
        '51-75%': 0,
        '76-100%': 0
      };

      cartridges.forEach((cartridge: any) => {
        const utilization = cartridge.usageAnalysis?.utilizationPercent || 0;

        if (utilization === 0) {
          ranges['0%']++;
        } else if (utilization <= 25) {
          ranges['1-25%']++;
        } else if (utilization <= 50) {
          ranges['26-50%']++;
        } else if (utilization <= 75) {
          ranges['51-75%']++;
        } else {
          ranges['76-100%']++;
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
      // console.error('Error creating utilization summary table:', error);
      return null;
    }
  }

  /**
   * Get color for lifetime remaining percentage
   */
  protected getLifetimeRemainingColor(lifetimeRemaining: number | null): string | undefined {
    if (lifetimeRemaining === null || lifetimeRemaining === undefined) {
      return undefined;
    }

    if (lifetimeRemaining <= 10) {
      return Color.tape.dataCartridge.lifetime.critical; // Light red - critical
    } else if (lifetimeRemaining <= 25) {
      return Color.tape.dataCartridge.lifetime.warning; // Light yellow - warning
    } else {
      return Color.tape.dataCartridge.lifetime.good; // Light green - good
    }
  }

  /**
   * Get color for utilization percentage
   */
  protected getUtilizationColor(utilization: number): string | undefined {
    if (utilization >= 90) {
      return Color.tape.dataCartridge.utilization.high; // Light red - high utilization
    } else if (utilization >= 70) {
      return Color.tape.dataCartridge.utilization.medium; // Light yellow - medium utilization
    } else {
      return Color.tape.dataCartridge.utilization.low; // Light green - low utilization
    }
  }
}