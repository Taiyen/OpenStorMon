import { TapeLibraryCartridgesBasePage } from '../../base/TapeLibraryCartridgesBasePage';
import { Request } from 'express';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryCartridgeType } from '../../constants/types';

/**
 * Unassigned Data Cartridges Configuration Page
 * Displays configuration for data cartridges not assigned to any logical library
 */
export abstract class TapeLibraryUnassignedDataCartridgesPage extends TapeLibraryCartridgesBasePage {
  public abstract readonly hwType: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Unassigned Data Cartridges Configuration`;
  }

  /**
   * Get cartridge type for unassigned cartridges
   */
  protected getCartridgeType(): TapeLibraryCartridgeType {
    return 'unassigned';
  }

  /**
   * Override to provide custom table headers for unassigned cartridges
   */
  protected addTableHeaders(table: Table, cartridgeType: TapeLibraryCartridgeType): void {
    table
      .addHeader({ value: 'Cartridge ID', property: 'cartridgeId', trim: true })
      .addHeader({ value: 'Barcode', property: 'barcode', trim: true })
      .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
      .addHeader({ value: 'Generation', property: 'generation', trim: true })
      .addHeader({ value: 'Location', property: 'location', trim: true })
      .addHeader({ value: 'Element Address', property: 'elementAddress', trim: true })
      .addHeader({ value: 'Status', property: 'status', trim: true })
      .addHeader({ value: 'Encrypted', property: 'encrypted', trim: true })
      .addHeader({ value: 'Native Capacity (TB)', property: 'nativeCapacity', number: true, trim: true })
      .addHeader({ value: 'Compressed Capacity (TB)', property: 'compressedCapacity', number: true, trim: true })
      .addHeader({ value: 'Used Capacity (TB)', property: 'usedCapacity', number: true, trim: true })
      .addHeader({ value: 'Usage %', property: 'usagePercent', number: true, trim: true })
      .addHeader({ value: 'Free Capacity (TB)', property: 'freeCapacity', number: true, trim: true })
      .addHeader({ value: 'Usage Count', property: 'usageCount', number: true, trim: true })
      .addHeader({ value: 'Last Access', property: 'lastAccess', trim: true });
  }

  /**
   * Override to provide custom table row creation for unassigned cartridges
   */
  protected createTableRow(cartridge: any, cartridgeType: TapeLibraryCartridgeType): any[] {
    // console.log('[TapeLibraryUnassignedDataCartridgesPage] Creating table row for cartridge:', JSON.stringify(cartridge, null, 2));

    let location = 'N/A';
    if (cartridge.LocationType && (cartridge.PhysicalNumber !== undefined && cartridge.PhysicalNumber !== null)) {
      location = `${cartridge.LocationType} ${cartridge.PhysicalNumber}`;
    } else if (cartridge.LocationType && cartridge.elementAddress) {
      location = `${cartridge.LocationType} ${cartridge.elementAddress}`;
    } else if (cartridge.location && cartridge.elementAddress) {
      location = `${cartridge.location} ${cartridge.elementAddress}`;
    } else if (cartridge.location) {
      location = cartridge.location;
    }

    const nativeCapacity = this.getCapacityValue(cartridge, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
    const compressedCapacity = this.getCapacityValue(cartridge, 'compressedCapacityTB', 'mediaConfig.compressedCapacityTB', 'capacityConfig.compressedCapacityTB');
    const usedCapacity = this.getCapacityValue(cartridge, 'usedCapacityTB', 'mediaConfig.usedCapacityTB', 'capacityConfig.usedCapacityTB');
    const usagePercent = this.getCapacityValue(cartridge, 'usedCapacityPercent', 'mediaConfig.usedCapacityPercent', 'capacityConfig.usedCapacityPercent');
    const freeCapacity = this.getCapacityValue(cartridge, 'freeCapacityTB', 'mediaConfig.freeCapacityTB', 'capacityConfig.freeCapacityTB');

    return [
      { order: 0, value: this.getSafeValue(cartridge.id || cartridge.barcode || cartridge.volser) },
      { order: 1, value: this.getSafeValue(cartridge.barcode || cartridge.Barcode) },
      { order: 2, value: this.getSafeValue(cartridge.mediaType || cartridge.MediaType) },
      { order: 3, value: this.getSafeValue(cartridge.generation || cartridge.Generation) },
      { order: 4, value: location },
      { order: 5, value: this.getSafeValue(cartridge.elementAddress || cartridge.PhysicalNumber) },
      { order: 6, value: this.getSafeValue(cartridge.status) },
      { order: 7, value: this.getSafeValue(cartridge.encrypted || cartridge.Encryption) },
      { order: 8, value: nativeCapacity },
      { order: 9, value: compressedCapacity },
      { order: 10, value: usedCapacity },
      { order: 11, value: usagePercent },
      { order: 12, value: freeCapacity },
      { order: 13, value: this.getSafeValue(cartridge.usageCount || cartridge.NoLoads) },
      { order: 14, value: this.getSafeValue(cartridge.lastAccess || cartridge.mostRecentUsage) }
    ];
  }

  /**
   * Override getContent to provide custom tabs for unassigned cartridges
   */
  async getContent(): Promise<Tab<Box>[]> {
    try {
      const cartridgeType = this.getCartridgeType();
      const data = await this.loadCartridgesData(cartridgeType);
      // console.log('[TapeLibraryUnassignedDataCartridgesPage] Data:', JSON.stringify(data, null, 2));

      const tabs: Tab<Box>[] = [];

      // Overview Tab
      const overviewTab = this.createUnassignedCartridgesOverviewTab(data);
      if (overviewTab) {
        tabs.push(overviewTab);
      }

      // Configuration Details Tab
      const detailsTab = this.createUnassignedCartridgesDetailsTab(data);
      if (detailsTab) {
        tabs.push(detailsTab);
      }

      // Availability Analysis Tab
      const availabilityTab = this.createAvailabilityAnalysisTab(data);
      if (availabilityTab) {
        tabs.push(availabilityTab);
      }

      return tabs.length > 0 ? tabs : [this.createErrorTab('No unassigned cartridges data available')];
    } catch (error) {
      // console.error(`[${this.constructor.name}.getContent] Error:`, error);
      return [this.createErrorTab(error)];
    }
  }

  /**
   * Create Unassigned Cartridges Overview Tab
   */
  protected createUnassignedCartridgesOverviewTab(cartridgesData: any[]): Tab<Box> | null {
    try {
      if (!cartridgesData || cartridgesData.length === 0) {
        return null;
      }

      const content: Box[] = [];

      // Unassigned Cartridges Summary
      const summaryBox = this.createUnassignedCartridgesSummaryTableBox(cartridgesData);
      if (summaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Unassigned Data Cartridges Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryBox
        );
      }

      // Media Type Distribution
      const mediaTypeBox = this.createUnassignedMediaTypeDistributionTableBox(cartridgesData);
      if (mediaTypeBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Media Type Distribution',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          mediaTypeBox
        );
      }

      // Assignment Recommendations
      const recommendationsBox = this.createAssignmentRecommendationsTableBox(cartridgesData);
      if (recommendationsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Assignment Recommendations',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          recommendationsBox
        );
      }

      return {
        title: 'Overview',
        content: content
      };
    } catch (error) {
      // console.error('Error creating unassigned cartridges overview tab:', error);
      return null;
    }
  }

  /**
   * Create Unassigned Cartridges Details Tab
   */
  protected createUnassignedCartridgesDetailsTab(cartridgesData: any[]): Tab<Box> | null {
    try {
      if (!cartridgesData || cartridgesData.length === 0) {
        return null;
      }

      const content: Box[] = [];

      // Main configuration table
      const configTable = this.createCartridgesTable(cartridgesData, this.getCartridgeType());
      if (configTable) {
        content.push(configTable);
      }

      return {
        title: 'Configuration Details',
        content: content
      };
    } catch (error) {
      // console.error('Error creating unassigned cartridges details tab:', error);
      return null;
    }
  }

  /**
   * Create Availability Analysis Tab
   */
  protected createAvailabilityAnalysisTab(cartridgesData: any[]): Tab<Box> | null {
    try {
      if (!cartridgesData || cartridgesData.length === 0) {
        return null;
      }

      const content: Box[] = [];

      // Availability by Location
      const locationBox = this.createAvailabilityByLocationTableBox(cartridgesData);
      if (locationBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Availability by Location',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          locationBox
        );
      }

      // Condition Analysis
      const conditionBox = this.createConditionAnalysisTableBox(cartridgesData);
      if (conditionBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Condition Analysis',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          conditionBox
        );
      }

      return {
        title: 'Availability Analysis',
        content: content
      };
    } catch (error) {
      // console.error('Error creating availability analysis tab:', error);
      return null;
    }
  }

  /**
   * Create Unassigned Cartridges Summary Table Box
   */
  private createUnassignedCartridgesSummaryTableBox(cartridgesData: any[]): Box | null {
    try {
      if (cartridgesData.length === 0) {
        return null;
      }

      const summaryTable = new Table();
      summaryTable.setLabel('Unassigned Data Cartridges Summary');
      summaryTable
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const summaryData: any[] = [];
      this.addTypeSpecificSummary(summaryData, cartridgesData);

      summaryData.forEach(item => {
        summaryTable.addRow([
          { order: 0, value: item.property },
          { order: 1, value: item.value }
        ]);
      });

      return summaryTable.generateBox();
    } catch (error) {
      // console.error('Error creating unassigned cartridges summary table box:', error);
      return null;
    }
  }

  /**
   * Add type-specific summary data for unassigned cartridges
   */
  protected addTypeSpecificSummary(summaryData: any[], cartridges: any[]): void {
    const totalCartridges = cartridges.length;
    const encryptedCartridges = cartridges.filter(c => c.encrypted === 'yes' || c.Encryption === 'yes').length;
    const accessibleCartridges = cartridges.filter(c => c.status === 'ok' || c.status === 'normal').length;
    const totalCapacity = cartridges.reduce((sum, c) => {
      const capacity = this.getCapacityValue(c, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
      return sum + capacity;
    }, 0);

    summaryData.push(
      { property: 'Total Unassigned', value: totalCartridges },
      { property: 'Accessible', value: accessibleCartridges },
      { property: 'Encrypted Cartridges', value: encryptedCartridges },
      { property: 'Total Available Capacity (TB)', value: totalCapacity.toFixed(2) }
    );
  }

  /**
   * Create Unassigned Media Type Distribution Table Box
   */
  private createUnassignedMediaTypeDistributionTableBox(cartridgesData: any[]): Box | null {
    try {
      if (cartridgesData.length === 0) {
        return null;
      }

      // Group by media type
      const mediaTypeGroups = cartridgesData.reduce((groups: any, cartridge: any) => {
        const mediaType = cartridge.mediaType || cartridge.MediaType || 'Unknown';
        if (!groups[mediaType]) {
          groups[mediaType] = [];
        }
        groups[mediaType].push(cartridge);
        return groups;
      }, {});

      const distributionTable = new Table();
      distributionTable.setLabel('Unassigned Media Type Distribution');
      distributionTable
        .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Accessible', property: 'accessible', number: true, trim: true })
        .addHeader({ value: 'Encrypted', property: 'encrypted', number: true, trim: true })
        .addHeader({ value: 'Total Capacity (TB)', property: 'totalCapacity', number: true, trim: true });

      Object.entries(mediaTypeGroups).forEach(([mediaType, cartridgeList]: [string, any]) => {
        const accessible = cartridgeList.filter((c: any) => c.status === 'ok' || c.status === 'normal').length;
        const encrypted = cartridgeList.filter((c: any) => c.encrypted === 'yes' || c.Encryption === 'yes').length;
        const totalCapacity = cartridgeList.reduce((sum: number, c: any) => {
          const capacity = this.getCapacityValue(c, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
          return sum + capacity;
        }, 0);

        distributionTable.addRow([
          { order: 0, value: mediaType },
          { order: 1, value: cartridgeList.length },
          { order: 2, value: accessible },
          { order: 3, value: encrypted },
          { order: 4, value: totalCapacity.toFixed(2) }
        ]);
      });

      return distributionTable.generateBox();
    } catch (error) {
      // console.error('Error creating unassigned media type distribution table box:', error);
      return null;
    }
  }

  /**
   * Create Assignment Recommendations Table Box
   */
  private createAssignmentRecommendationsTableBox(cartridgesData: any[]): Box | null {
    try {
      if (cartridgesData.length === 0) {
        return null;
      }

      // Create recommendations based on cartridge properties
      const recommendations = cartridgesData
        .filter((c: any) => c.status === 'ok' || c.status === 'normal')
        .sort((a: any, b: any) => {
          const capacityA = this.getCapacityValue(a, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
          const capacityB = this.getCapacityValue(b, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
          return capacityB - capacityA;
        })
        .slice(0, 10) // Show top 10 recommendations
        .map((cartridge: any) => ({
          volser: cartridge.barcode || cartridge.Barcode,
          mediaType: cartridge.mediaType || cartridge.MediaType,
          nativeCapacity: this.getCapacityValue(cartridge, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB'),
          encrypted: cartridge.encrypted || cartridge.Encryption,
          location: cartridge.LocationType ? `${cartridge.LocationType} ${cartridge.PhysicalNumber || cartridge.elementAddress}` : 'N/A',
          recommendation: this.getAssignmentRecommendation(cartridge)
        }));

      if (recommendations.length === 0) {
        return null;
      }

      const recommendationsTable = new Table();
      recommendationsTable.setLabel('Top Assignment Recommendations');
      recommendationsTable
        .addHeader({ value: 'VOLSER', property: 'volser', trim: true })
        .addHeader({ value: 'Media Type', property: 'mediaType', trim: true })
        .addHeader({ value: 'Capacity (TB)', property: 'nativeCapacity', number: true, trim: true })
        .addHeader({ value: 'Encrypted', property: 'encrypted', trim: true })
        .addHeader({ value: 'Location', property: 'location', trim: true })
        .addHeader({ value: 'Recommendation', property: 'recommendation', trim: true });

      recommendations.forEach(rec => {
        recommendationsTable.addRow([
          { order: 0, value: rec.volser },
          { order: 1, value: rec.mediaType },
          { order: 2, value: rec.nativeCapacity.toFixed(2) },
          { order: 3, value: rec.encrypted },
          { order: 4, value: rec.location },
          { order: 5, value: rec.recommendation }
        ]);
      });

      return recommendationsTable.generateBox();
    } catch (error) {
      // console.error('Error creating assignment recommendations table box:', error);
      return null;
    }
  }

  /**
   * Create Availability by Location Table Box
   */
  private createAvailabilityByLocationTableBox(cartridgesData: any[]): Box | null {
    try {
      if (cartridgesData.length === 0) {
        return null;
      }

      // Group by location
      const locationGroups = cartridgesData.reduce((groups: any, cartridge: any) => {
        const location = cartridge.LocationType ? `${cartridge.LocationType} ${cartridge.PhysicalNumber || cartridge.elementAddress}` : 'Unknown';
        if (!groups[location]) {
          groups[location] = [];
        }
        groups[location].push(cartridge);
        return groups;
      }, {});

      const locationTable = new Table();
      locationTable.setLabel('Availability by Location');
      locationTable
        .addHeader({ value: 'Location', property: 'location', trim: true })
        .addHeader({ value: 'Total Count', property: 'totalCount', number: true, trim: true })
        .addHeader({ value: 'Accessible', property: 'accessible', number: true, trim: true })
        .addHeader({ value: 'Encrypted', property: 'encrypted', number: true, trim: true })
        .addHeader({ value: 'Available Capacity (TB)', property: 'availableCapacity', number: true, trim: true });

      Object.entries(locationGroups).forEach(([location, cartridgeList]: [string, any]) => {
        const accessible = cartridgeList.filter((c: any) => c.status === 'ok' || c.status === 'normal').length;
        const encrypted = cartridgeList.filter((c: any) => c.encrypted === 'yes' || c.Encryption === 'yes').length;
        const availableCapacity = cartridgeList
          .filter((c: any) => c.status === 'ok' || c.status === 'normal')
          .reduce((sum: number, c: any) => {
            const capacity = this.getCapacityValue(c, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
            return sum + capacity;
          }, 0);

        locationTable.addRow([
          { order: 0, value: location },
          { order: 1, value: cartridgeList.length },
          { order: 2, value: accessible },
          { order: 3, value: encrypted },
          { order: 4, value: availableCapacity.toFixed(2) }
        ]);
      });

      return locationTable.generateBox();
    } catch (error) {
      // console.error('Error creating availability by location table box:', error);
      return null;
    }
  }

  /**
   * Create Condition Analysis Table Box
   */
  private createConditionAnalysisTableBox(cartridgesData: any[]): Box | null {
    try {
      if (cartridgesData.length === 0) {
        return null;
      }

      // Group by condition based on status
      const conditionGroups = {
        'Excellent (OK)': cartridgesData.filter(c => c.status === 'ok'),
        'Good (Normal)': cartridgesData.filter(c => c.status === 'normal'),
        'Unknown': cartridgesData.filter(c => c.status !== 'ok' && c.status !== 'normal')
      };

      const conditionTable = new Table();
      conditionTable.setLabel('Condition Analysis');
      conditionTable
        .addHeader({ value: 'Condition', property: 'condition', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true })
        .addHeader({ value: 'Encrypted', property: 'encrypted', number: true, trim: true })
        .addHeader({ value: 'Total Capacity (TB)', property: 'totalCapacity', number: true, trim: true })
        .addHeader({ value: 'Assignment Priority', property: 'priority', trim: true });

      Object.entries(conditionGroups).forEach(([condition, cartridgeList]: [string, any]) => {
        if (cartridgeList.length === 0) return;

        const encrypted = cartridgeList.filter((c: any) => c.encrypted === 'yes' || c.Encryption === 'yes').length;
        const totalCapacity = cartridgeList.reduce((sum: number, c: any) => {
          const capacity = this.getCapacityValue(c, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
          return sum + capacity;
        }, 0);
        const priority = this.getAssignmentPriority(condition);

        conditionTable.addRow([
          { order: 0, value: condition },
          { order: 1, value: cartridgeList.length },
          { order: 2, value: encrypted },
          { order: 3, value: totalCapacity.toFixed(2) },
          {
            order: 4,
            value: priority,
            bgColor: this.getPriorityColor(priority)
          }
        ]);
      });

      return conditionTable.generateBox();
    } catch (error) {
      // console.error('Error creating condition analysis table box:', error);
      return null;
    }
  }

  /**
   * Get assignment recommendation for a cartridge
   */
  private getAssignmentRecommendation(cartridge: any): string {
    const capacity = this.getCapacityValue(cartridge, 'nativeCapacityTB', 'mediaConfig.nativeCapacityTB', 'capacityConfig.nativeCapacityTB');
    const encrypted = cartridge.encrypted === 'yes' || cartridge.Encryption === 'yes';

    if (capacity > 5) {
      return encrypted ? 'High-security workloads' : 'High-capacity workloads';
    } else if (capacity > 2) {
      return encrypted ? 'Standard secure operations' : 'General purpose';
    } else {
      return 'Short-term or backup use';
    }
  }

  /**
   * Get assignment priority based on condition
   */
  private getAssignmentPriority(condition: string): string {
    if (condition.includes('Excellent')) return 'High';
    if (condition.includes('Good')) return 'Medium';
    return 'Low';
  }

  /**
   * Get color for assignment priority
   */
  private getPriorityColor(priority: string): string | undefined {
    switch (priority) {
      case 'High': return 'green';
      case 'Medium': return 'yellow';
      case 'Low': return 'orange';
      default: return undefined;
    }
  }
}