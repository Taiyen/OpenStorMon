import { TapeLibraryCartridgesPage } from './TapeLibraryCartridgesPage';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { Color } from '@const/color.constants';

/**
 * Diagnostic Cartridges Configuration Page
 * Displays configuration for all diagnostic cartridges in the library
 */
export abstract class TapeLibraryDiagnosticCartridgesPage extends TapeLibraryCartridgesPage {
  public abstract readonly hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, 'diagnosticCartridges', group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Diagnostic Cartridges Configuration`;
  }

  /**
   * Create diagnostic cartridges configuration tabs
   */
  protected async createCartridgesConfigurationTabs(cartridgesData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview Tab
      const overviewTab = this.createDiagnosticCartridgesOverviewTab(cartridgesData);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Configuration Details Tab
      const detailsTab = this.createDiagnosticCartridgesDetailsTab(cartridgesData);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Usage Analysis Tab
      const usageTab = this.createDiagnosticCartridgesUsageTab(cartridgesData);
      if (usageTab) {
        tabs.push(usageTab);
      }

      return tabs;
    } catch (error) {
      // console.error('Error creating diagnostic cartridges configuration tabs:', error);
      return [this.createErrorTab('Error creating diagnostic cartridges configuration tabs')];
    }
  }

  /**
   * Create Diagnostic Cartridges Overview Tab
   */
  protected createDiagnosticCartridgesOverviewTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Diagnostic Cartridges Summary
      const summaryBox = this.createCartridgesSummaryTableBox(cartridgesData);
      if (summaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Diagnostic Cartridges Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryBox
        );
      }

      // Cartridge Types Distribution
      const typesBox = this.createCartridgeTypesDistributionTableBox(cartridgesData);
      if (typesBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Cartridge Types Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          typesBox
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      // console.error('Error creating diagnostic cartridges overview tab:', error);
      return null;
    }
  }

  /**
   * Create Diagnostic Cartridges Details Tab
   */
  protected createDiagnosticCartridgesDetailsTab(cartridgesData: any): Tab<Box> | null {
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
      // console.error('Error creating diagnostic cartridges details tab:', error);
      return null;
    }
  }

  /**
   * Create Diagnostic Cartridges Usage Tab
   */
  protected createDiagnosticCartridgesUsageTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Usage Analysis
      const usageBox = this.createUsageAnalysisTableBox(cartridgesData);
      if (usageBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Usage Analysis',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          usageBox
        );
      }

      // Lifetime Metrics
      const metricsBox = this.createLifetimeMetricsTableBox(cartridgesData);
      if (metricsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Lifetime Metrics',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          metricsBox
        );
      }

      return {
        title: 'Usage Analysis',
        content: content
      };
    } catch (error) {
      // console.error('Error creating diagnostic cartridges usage tab:', error);
      return null;
    }
  }

  /**
   * Add type-specific summary data for diagnostic cartridges
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    super.addTypeSpecificSummary(summaryData, cartridges);

    const atEndOfLife = cartridges.filter(c => c.state === 'atEndOfLife').length;
    const averageLifetime = cartridges.reduce((sum, c) => sum + (c.lifetimeRemaining || 0), 0) / cartridges.length;

    summaryData.push(
      { property: 'At End of Life', value: atEndOfLife },
      { property: 'Average Lifetime Remaining %', value: Math.round(averageLifetime) }
    );
  }

  /**
   * Add table headers for diagnostic cartridge configuration table
   */
  protected addCartridgeTableHeaders(table: Table): void {
    table
      .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
      .addHeader({ value: 'Internal Address', property: 'internalAddress', trim: true })
      .addHeader({ value: 'State', property: 'state', trim: true })
      .addHeader({ value: 'Accessible', property: 'accessible', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Type', property: 'type', trim: true })
      .addHeader({ value: 'Type Description', property: 'typeDescription', trim: true })
      .addHeader({ value: 'Format', property: 'format', trim: true })
      .addHeader({ value: 'Native Capacity (GB)', property: 'nativeCapacity', number: true, trim: true })
      .addHeader({ value: 'Lifetime Remaining %', property: 'lifetimeRemaining', number: true, trim: true })
      .addHeader({ value: 'Last Usage', property: 'lastUsage', number: true, unit: UNIT.timestamp, trim: false });
  }

  /**
   * Create table row for diagnostic cartridge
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
        value: this.getSafeValue(cartridge.cartridgeType || cartridge.type),
        styleClass: undefined
      },
      {
        order: 7,
        value: this.getSafeValue(cartridge.typeDescription),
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
   * Create cartridge types distribution table
   */
  private createCartridgeTypesDistributionTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Cartridge Types Distribution');

      table
        .addHeader({ value: 'Cartridge Type', property: 'cartridgeType', trim: true })
        .addHeader({ value: 'Type Description', property: 'typeDescription', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];
      const types = {};

      cartridges.forEach((cartridge: any) => {
        const type = cartridge.cartridgeType || cartridge.type || 'Unknown';
        const description = cartridge.typeDescription || 'N/A';
        const key = `${type}|${description}`;
        types[key] = (types[key] || 0) + 1;
      });

      Object.entries(types).forEach(([key, count]: [string, number]) => {
        const [type, description] = key.split('|');

        table.addRow([
          { order: 0, value: type },
          { order: 1, value: description },
          { order: 2, value: count }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating cartridge types distribution table:', error);
      return null;
    }
  }

  /**
   * Create usage analysis table
   */
  private createUsageAnalysisTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Usage Analysis');

      table
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Mounts', property: 'mounts', number: true, trim: true })
        .addHeader({ value: 'Data Written (KB)', property: 'dataWritten', number: true, trim: true })
        .addHeader({ value: 'Usage Level', property: 'usageLevel', trim: true })
        .addHeader({ value: 'Last Usage', property: 'lastUsage', number: true, unit: UNIT.timestamp, trim: false });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];

      cartridges.forEach((cartridge: any) => {
        const usageAnalysis = cartridge.usageAnalysis || {};

        table.addRow([
          { order: 0, value: this.getSafeValue(cartridge.volser) },
          { order: 1, value: usageAnalysis.mounts || 0 },
          { order: 2, value: usageAnalysis.dataWritten || 0 },
          { order: 3, value: this.getSafeValue(usageAnalysis.usageLevel), bgColor: this.getUsageLevelColor(usageAnalysis.usageLevel) },
          { order: 4, value: this.parseTimestamp(usageAnalysis.lastUsage) }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating usage analysis table:', error);
      return null;
    }
  }

  /**
   * Create lifetime metrics table
   */
  private createLifetimeMetricsTableBox(cartridgesData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Lifetime Metrics');

      table
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Total Mounts', property: 'totalMounts', number: true, trim: true })
        .addHeader({ value: 'Data Written (KB)', property: 'dataWritten', number: true, trim: true })
        .addHeader({ value: 'Errors Corrected (Read)', property: 'errorsCorrectedRead', number: true, trim: true })
        .addHeader({ value: 'Errors Corrected (Write)', property: 'errorsCorrectedWrite', number: true, trim: true })
        .addHeader({ value: 'Motion Meters', property: 'motionMeters', number: true, trim: true });

      const cartridges = Object.values(cartridgesData.data || {}) as any[];

      cartridges.forEach((cartridge: any) => {
        const metrics = cartridge.lifetimeMetrics || {};

        table.addRow([
          { order: 0, value: this.getSafeValue(cartridge.volser) },
          { order: 1, value: metrics.mounts || 0 },
          { order: 2, value: metrics.dataWrittenToCartridge || 0 },
          { order: 3, value: metrics.errorsCorrectedRead || 0 },
          { order: 4, value: metrics.errorsCorrectedWrite || 0 },
          { order: 5, value: metrics.motionMeters || 0 }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      // console.error('Error creating lifetime metrics table:', error);
      return null;
    }
  }

  /**
   * Get color for lifetime remaining percentage
   */
  private getLifetimeRemainingColor(lifetimeRemaining: number | null): string | undefined {
    if (lifetimeRemaining === null || lifetimeRemaining === undefined) {
      return undefined;
    }

    if (lifetimeRemaining <= 0) {
      return Color.tape.diagnosticCartridge.lifetime.endOfLife; // Light red - at end of life
    } else if (lifetimeRemaining <= 10) {
      return Color.tape.diagnosticCartridge.lifetime.lowRemaining; // Light yellow - low remaining
    } else {
      return Color.tape.diagnosticCartridge.lifetime.good; // Light green - good
    }
  }

  /**
   * Get color for usage level
   */
  private getUsageLevelColor(usageLevel: string): string | undefined {
    const levelColors = {
      'low': Color.tape.diagnosticCartridge.usage.low,     // Light green
      'medium': Color.tape.diagnosticCartridge.usage.medium,  // Light yellow
      'high': Color.tape.diagnosticCartridge.usage.high     // Light red
    };

    return levelColors[usageLevel?.toLowerCase()] || undefined;
  }
}