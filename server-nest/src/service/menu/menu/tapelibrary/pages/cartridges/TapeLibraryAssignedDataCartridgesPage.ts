import { TapeLibraryDataCartridgesPage } from './TapeLibraryDataCartridgesPage';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';

/**
 * Assigned Data Cartridges Configuration Page
 * Displays configuration for data cartridges assigned to logical libraries
 */
export abstract class TapeLibraryAssignedDataCartridgesPage extends TapeLibraryDataCartridgesPage {
  public abstract readonly hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Assigned Data Cartridges Configuration`;
  }

  /**
   * Override to filter only assigned cartridges
   */
  protected async loadCartridgesData(): Promise<any> {
    const allData = await super.loadCartridgesData();

    if (allData && allData.dataCartridges) {
      // Filter only assigned cartridges (those with logicalLibrary)
      allData.dataCartridges = allData.dataCartridges.filter((cartridge: any) =>
        cartridge.logicalLibrary && cartridge.logicalLibrary.trim() !== ''
      );
    }

    return allData;
  }

  /**
   * Create assigned data cartridges configuration tabs
   */
  protected async createCartridgesConfigurationTabs(cartridgesData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Overview Tab
      const overviewTab = this.createAssignedCartridgesOverviewTab(cartridgesData);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Configuration Details Tab
      const detailsTab = this.createAssignedCartridgesDetailsTab(cartridgesData);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Logical Library Analysis Tab
      const libraryTab = this.createLogicalLibraryAnalysisTab(cartridgesData);
      if (libraryTab) {
        tabs.push(libraryTab);
      }

      return tabs;
    } catch (error) {
      // console.error('Error creating assigned data cartridges configuration tabs:', error);
      return [this.createErrorTab('Error creating assigned data cartridges configuration tabs')];
    }
  }

  /**
   * Create Assigned Cartridges Overview Tab
   */
  protected createAssignedCartridgesOverviewTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Assigned Cartridges Summary
      const summaryBox = this.createAssignedCartridgesSummaryTableBox(cartridgesData);
      if (summaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Assigned Data Cartridges Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryBox
        );
      }

      // Logical Library Distribution
      const libraryDistBox = this.createLogicalLibraryDistributionTableBox(cartridgesData);
      if (libraryDistBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Logical Library Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          libraryDistBox
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      // console.error('Error creating assigned cartridges overview tab:', error);
      return null;
    }
  }

  /**
   * Create Assigned Cartridges Details Tab
   */
  protected createAssignedCartridgesDetailsTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Main configuration table
      const configTable = this.createCartridgesConfigurationTable(cartridgesData);
      if (configTable) {
        configTable.setLabel('Assigned Data Cartridges Configuration');
        content.push(configTable.generateBox());
      }

      return {
        title: 'Configuration Details',
        content: content
      };
    } catch (error) {
      // console.error('Error creating assigned cartridges details tab:', error);
      return null;
    }
  }

  /**
   * Create Logical Library Analysis Tab
   */
  protected createLogicalLibraryAnalysisTab(cartridgesData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Logical Library Utilization
      const utilizationBox = this.createLogicalLibraryUtilizationTableBox(cartridgesData);
      if (utilizationBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Logical Library Utilization',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          utilizationBox
        );
      }

      // Media Type by Logical Library
      const mediaTypeBox = this.createMediaTypeByLogicalLibraryTableBox(cartridgesData);
      if (mediaTypeBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Media Types by Logical Library',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          mediaTypeBox
        );
      }

      return {
        title: 'Logical Library Analysis',
        content: content
      };
    } catch (error) {
      // console.error('Error creating logical library analysis tab:', error);
      return null;
    }
  }

  /**
   * Override summary to show only assigned cartridge stats
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    // Call parent but skip assigned/unassigned counts since all are assigned
    const encryptedCartridges = cartridges.filter(c => c.encrypted === 'yes').length;
    const logicalLibrariesCount = new Set(cartridges.map(c => c.logicalLibrary)).size;
    const avgLifetimeRemaining = cartridges.length > 0
      ? cartridges.reduce((sum, c) => sum + (c.lifetimeRemaining || 0), 0) / cartridges.length
      : 0;

    summaryData.push(
      { property: 'Total Assigned', value: cartridges.length },
      { property: 'Encrypted Cartridges', value: encryptedCartridges },
      { property: 'Logical Libraries Used', value: logicalLibrariesCount },
      { property: 'Avg. Lifetime Remaining %', value: Math.round(avgLifetimeRemaining) }
    );
  }

  /**
   * Create Assigned Cartridges Summary Table Box
   */
  private createAssignedCartridgesSummaryTableBox(cartridgesData: any): Box | null {
    try {
      const cartridges = cartridgesData?.dataCartridges || [];
      if (cartridges.length === 0) {
        return null;
      }

      const summaryTable = new Table();
      summaryTable.setLabel('Assigned Data Cartridges Summary');
      summaryTable
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const summaryData: any[] = [];
      this.addTypeSpecificSummary(summaryData, cartridges);

      summaryData.forEach(item => {
        summaryTable.addRow([
          { order: 0, value: item.property },
          { order: 1, value: item.value }
        ]);
      });

      return summaryTable.generateBox();
    } catch (error) {
      // console.error('Error creating assigned cartridges summary table box:', error);
      return null;
    }
  }

  /**
   * Create Logical Library Distribution Table Box
   */
  private createLogicalLibraryDistributionTableBox(cartridgesData: any): Box | null {
    try {
      const cartridges = cartridgesData?.dataCartridges || [];
      if (cartridges.length === 0) {
        return null;
      }

      // Group by logical library
      const libraryGroups = cartridges.reduce((groups: any, cartridge: any) => {
        const library = cartridge.logicalLibrary || 'Unknown';
        if (!groups[library]) {
          groups[library] = [];
        }
        groups[library].push(cartridge);
        return groups;
      }, {});

      const distributionTable = new Table();
      distributionTable.setLabel('Logical Library Distribution');
      distributionTable
        .addHeader({ value: 'Logical Library', property: 'library', trim: true })
        .addHeader({ value: 'Cartridge Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Encrypted', property: 'encrypted', number: true, trim: true })
        .addHeader({ value: 'Avg. Lifetime %', property: 'avgLifetime', number: true, trim: true })
        .addHeader({ value: 'Total Capacity (GB)', property: 'totalCapacity', number: true, trim: true });

      Object.entries(libraryGroups).forEach(([library, cartridgeList]: [string, any]) => {
        const encrypted = cartridgeList.filter((c: any) => c.encrypted === 'yes').length;
        const avgLifetime = cartridgeList.length > 0
          ? Math.round(cartridgeList.reduce((sum: number, c: any) => sum + (c.lifetimeRemaining || 0), 0) / cartridgeList.length)
          : 0;
        const totalCapacity = cartridgeList.reduce((sum: number, c: any) => sum + (c.nativeCapacity || 0), 0);

        distributionTable.addRow([
          { order: 0, value: library },
          { order: 1, value: cartridgeList.length },
          { order: 2, value: encrypted },
          {
            order: 3,
            value: avgLifetime,
            bgColor: this.getLifetimeRemainingColor(avgLifetime)
          },
          { order: 4, value: Math.round(totalCapacity) }
        ]);
      });

      return distributionTable.generateBox();
    } catch (error) {
      // console.error('Error creating logical library distribution table box:', error);
      return null;
    }
  }

  /**
   * Create Logical Library Utilization Table Box
   */
  private createLogicalLibraryUtilizationTableBox(cartridgesData: any): Box | null {
    try {
      const cartridges = cartridgesData?.dataCartridges || [];
      if (cartridges.length === 0) {
        return null;
      }

      // Group by logical library and calculate utilization metrics
      const libraryStats = cartridges.reduce((stats: any, cartridge: any) => {
        const library = cartridge.logicalLibrary || 'Unknown';
        if (!stats[library]) {
          stats[library] = {
            cartridges: [],
            totalCapacity: 0,
            usedCapacity: 0,
            avgLifetime: 0
          };
        }

        stats[library].cartridges.push(cartridge);
        stats[library].totalCapacity += cartridge.nativeCapacity || 0;
        // Simulate used capacity based on lifetime remaining (inverse relationship)
        const lifetimeRemaining = cartridge.lifetimeRemaining || 100;
        const usagePercentage = Math.max(0, 100 - lifetimeRemaining) / 100;
        stats[library].usedCapacity += (cartridge.nativeCapacity || 0) * usagePercentage;

        return stats;
      }, {});

      const utilizationTable = new Table();
      utilizationTable.setLabel('Logical Library Utilization');
      utilizationTable
        .addHeader({ value: 'Logical Library', property: 'library', trim: true })
        .addHeader({ value: 'Cartridges', property: 'cartridges', number: true, trim: true })
        .addHeader({ value: 'Total Capacity (GB)', property: 'totalCapacity', number: true, trim: true })
        .addHeader({ value: 'Used Capacity (GB)', property: 'usedCapacity', number: true, trim: true })
        .addHeader({ value: 'Utilization %', property: 'utilization', number: true, trim: true })
        .addHeader({ value: 'Avg. Lifetime %', property: 'avgLifetime', number: true, trim: true });

      Object.entries(libraryStats).forEach(([library, stats]: [string, any]) => {
        const utilization = stats.totalCapacity > 0
          ? Math.round((stats.usedCapacity / stats.totalCapacity) * 100)
          : 0;
        const avgLifetime = stats.cartridges.length > 0
          ? Math.round(stats.cartridges.reduce((sum: number, c: any) => sum + (c.lifetimeRemaining || 0), 0) / stats.cartridges.length)
          : 0;

        utilizationTable.addRow([
          { order: 0, value: library },
          { order: 1, value: stats.cartridges.length },
          { order: 2, value: Math.round(stats.totalCapacity) },
          { order: 3, value: Math.round(stats.usedCapacity) },
          {
            order: 4,
            value: utilization,
            bgColor: this.getUtilizationColor(utilization)
          },
          {
            order: 5,
            value: avgLifetime,
            bgColor: this.getLifetimeRemainingColor(avgLifetime)
          }
        ]);
      });

      return utilizationTable.generateBox();
    } catch (error) {
      // console.error('Error creating logical library utilization table box:', error);
      return null;
    }
  }

  /**
   * Create Media Type by Logical Library Table Box
   */
  private createMediaTypeByLogicalLibraryTableBox(cartridgesData: any): Box | null {
    try {
      const cartridges = cartridgesData?.dataCartridges || [];
      if (cartridges.length === 0) {
        return null;
      }

      // Group by logical library and media type
      const libraryMediaTypes = cartridges.reduce((groups: any, cartridge: any) => {
        const library = cartridge.logicalLibrary || 'Unknown';
        const mediaType = cartridge.mediaType || 'Unknown';
        const key = `${library}|${mediaType}`;

        if (!groups[key]) {
          groups[key] = {
            library,
            mediaType,
            count: 0,
            totalCapacity: 0,
            avgLifetime: 0,
            cartridges: []
          };
        }

        groups[key].count++;
        groups[key].totalCapacity += cartridge.nativeCapacity || 0;
        groups[key].cartridges.push(cartridge);

        return groups;
      }, {});

      const mediaTypeTable = new Table();
      mediaTypeTable.setLabel('Media Types by Logical Library');
      mediaTypeTable
        .addHeader({ value: 'Logical Library', property: 'library', trim: true })
        .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Total Capacity (GB)', property: 'totalCapacity', number: true, trim: true })
        .addHeader({ value: 'Avg. Lifetime %', property: 'avgLifetime', number: true, trim: true });

      Object.values(libraryMediaTypes).forEach((group: any) => {
        const avgLifetime = group.cartridges.length > 0
          ? Math.round(group.cartridges.reduce((sum: number, c: any) => sum + (c.lifetimeRemaining || 0), 0) / group.cartridges.length)
          : 0;

        mediaTypeTable.addRow([
          { order: 0, value: group.library },
          { order: 1, value: group.mediaType },
          { order: 2, value: group.count },
          { order: 3, value: Math.round(group.totalCapacity) },
          {
            order: 4,
            value: avgLifetime,
            bgColor: this.getLifetimeRemainingColor(avgLifetime)
          }
        ]);
      });

      return mediaTypeTable.generateBox();
    } catch (error) {
      // console.error('Error creating media type by logical library table box:', error);
      return null;
    }
  }
}