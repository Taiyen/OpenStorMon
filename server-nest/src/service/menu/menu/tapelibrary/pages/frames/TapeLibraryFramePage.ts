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
 * Base class for individual tape library frame configuration page
 * Displays detailed configuration for a specific frame
 */
export abstract class TapeLibraryFramePage extends TapeLibrarySectionPage {
  public abstract readonly hwType: string;
  protected repository: TapeLibraryRepository;
  protected parentId?: string;

  constructor(itemId: string, request: Request, group_id?: string, parentId?: string) {
    super(itemId, request, TapeLibraryMenuType.FRAMES, group_id);
    this.repository = new TapeLibraryRepository(this.objectItemsRepository);
    this.parentId = parentId;
  }

  /**
   * Load frame configuration data from repository
   * Data is loaded from 'configuration' property containing framesConfiguration
   */
  protected async loadFrameData(): Promise<any> {
    try {
      // console.log('[TapeLibraryFramePage.loadFrameData] itemId', this.itemId, 'parentId', this.parentId);

      let parentLibraryId = this.parentId;

      // If parentId is not provided, try to find it via database relations
      if (!parentLibraryId) {
        const frameItem = await this.objectItemsRepository.findOne({
          where: { item_id: this.itemId },
          relations: ['parents']
        });

        if (!frameItem || !frameItem.parents || frameItem.parents.length === 0) {
          console.error(`[TapeLibraryFramePage.loadFrameData] No parent found for frame ${this.itemId}`);
          return null;
        }

        parentLibraryId = frameItem.parents[0].parent;
        //console.log('[TapeLibraryFramePage.loadFrameData] Found parentLibraryId via relations:', parentLibraryId);
      }

      // Load configuration from parent library
      const result = await this.repository.getPropertyValue(parentLibraryId, 'configuration');
      if (!result) {
        console.error(`[TapeLibraryFramePage.loadFrameData] No configuration found for parent library ${parentLibraryId}`);
        return null;
      }

      const configData = JSON.parse(result);
      const framesConfig = configData.framesConfiguration;

      // Find specific frame data by itemId (e.g., frame_F1, frame_F2)
      if (framesConfig && framesConfig[this.itemId]) {
        return framesConfig[this.itemId];
      }

      console.error(`[TapeLibraryFramePage.loadFrameData] Frame ${this.itemId} not found in framesConfiguration`);
      return null;
    } catch (error) {
      console.error(`[TapeLibraryFramePage.loadFrameData] Error loading frame data for ${this.itemId}:`, error);
      return null;
    }
  }

  /**
   * Create frame configuration tabs
   */
  protected async createFrameConfigurationTabs(frameData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      // Frame Information Tab
      const infoTab = this.createFrameInformationTab(frameData);
      if (infoTab) {
        tabs.push(infoTab);
      }

      // Components & Status Tab
      const componentsTab = this.createFrameComponentsTab(frameData);
      if (componentsTab) {
        tabs.push(componentsTab);
      }

      // Door Status Tab
      const doorStatusTab = this.createFrameDoorStatusTab(frameData);
      if (doorStatusTab) {
        tabs.push(doorStatusTab);
      }

      return tabs;
    } catch (error) {
      console.error('Error creating frame configuration tabs:', error);
      return [this.createErrorTab(error.message || 'Error creating frame configuration tabs')];
    }
  }

  /**
   * Create Frame Information Tab
   */
  protected createFrameInformationTab(frameData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Basic Frame Information
      const basicInfoBox = this.createBasicFrameInfoTableBox(frameData);
      if (basicInfoBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Basic Information',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          basicInfoBox
        );
      }

      // Frame Specifications
      const specificationsBox = this.createFrameSpecificationsTableBox(frameData);
      if (specificationsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Frame Specifications',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          specificationsBox
        );
      }

      return {
        title: 'Frame Information',
        content: content
      };
    } catch (error) {
      console.error('Error creating frame information tab:', error);
      return null;
    }
  }

  /**
   * Create Components & Status Tab
   */
  protected createFrameComponentsTab(frameData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Components Summary
      const componentsSummaryBox = this.createComponentsSummaryTableBox(frameData);
      if (componentsSummaryBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Components Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          componentsSummaryBox
        );
      }

      // Operational Status
      const operationalStatusBox = this.createOperationalStatusTableBox(frameData);
      if (operationalStatusBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Operational Status',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          operationalStatusBox
        );
      }

      return {
        title: 'Components & Status',
        content: content
      };
    } catch (error) {
      console.error('Error creating frame components tab:', error);
      return null;
    }
  }

  /**
   * Create Door Status Tab
   */
  protected createFrameDoorStatusTab(frameData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Door Status Information
      const doorStatusBox = this.createDoorStatusTableBox(frameData);
      if (doorStatusBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Door Status Information',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          doorStatusBox
        );
      }

      return {
        title: 'Door Status',
        content: content
      };
    } catch (error) {
      console.error('Error creating frame door status tab:', error);
      return null;
    }
  }

  /**
   * Create basic frame information table
   */
  protected createBasicFrameInfoTableBox(frameData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Basic Frame Information');

      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const infoData = [
        { property: 'Frame ID', value: frameData.frameIdentifier || frameData.location || 'Unknown' },
        { property: 'Serial Number', value: frameData.serialNumber || 'N/A' },
        { property: 'MTM', value: frameData.mtm || 'N/A' },
        { property: 'Frame Type', value: this.formatFrameType(frameData.frameType) },
        { property: 'Media Type', value: frameData.mediaType || 'N/A' },
        { property: 'State', value: frameData.state || 'Unknown' },
        { property: 'Status Description', value: frameData.statusDescription || 'No description' },
        { property: 'Last Update', value: this.formatTimestamp(frameData.timestamp) }
      ];

      infoData.forEach((item) => {
        table.addRow([
          { order: 0, value: item.property },
          { order: 1, value: item.value }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating basic frame info table:', error);
      return null;
    }
  }

  /**
   * Create frame specifications table
   */
  protected createFrameSpecificationsTableBox(frameData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Frame Specifications');

      table
        .addHeader({ value: 'Specification', property: 'specification', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const specifications = [
        { specification: 'Total Slots', value: frameData.slots || 0 },
        { specification: 'Used Slots', value: frameData.cartridges || 0 },
        { specification: 'Free Slots', value: (frameData.slots || 0) - (frameData.cartridges || 0) },
        { specification: 'Slot Utilization', value: `${frameData.slotUtilization || 0}%` },
        { specification: 'Total Drives', value: frameData.drives || 0 },
        { specification: 'I/O Stations', value: frameData.ioStations || 0 },
        { specification: 'Frame Type Description', value: frameData.frameTypeDescription || 'No description' }
      ];

      specifications.forEach((spec) => {
        table.addRow([
          { order: 0, value: spec.specification },
          { order: 1, value: spec.value }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating frame specifications table:', error);
      return null;
    }
  }

  /**
   * Create components summary table
   */
  protected createComponentsSummaryTableBox(frameData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Components Summary');

      table
        .addHeader({ value: 'Component Type', property: 'componentType', trim: true })
        .addHeader({ value: 'Count', property: 'count', number: true, trim: true });

      const componentSummary = frameData.componentSummary || {};
      const components = [
        { componentType: 'Drives', count: componentSummary.drives || 0 },
        { componentType: 'Power Supplies', count: componentSummary.powerSupplies || 0 },
        { componentType: 'Ethernet Ports', count: componentSummary.ethernetPorts || 0 },
        { componentType: 'I/O Stations', count: componentSummary.ioStations || 0 }
      ];

      components.forEach((component) => {
        table.addRow([
          { order: 0, value: component.componentType },
          { order: 1, value: component.count }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating components summary table:', error);
      return null;
    }
  }

  /**
   * Create operational status table
   */
  protected createOperationalStatusTableBox(frameData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Operational Status');

      table
        .addHeader({ value: 'Status Property', property: 'statusProperty', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true });

      const operationalStatus = frameData.operationalStatus || {};
      const statusData = [
        { statusProperty: 'Cartridge Movement Allowed', value: this.booleanToYesNo(operationalStatus.cartridgeMovementAllowed) },
        { statusProperty: 'Service Mode', value: this.booleanToYesNo(operationalStatus.serviceMode) },
        { statusProperty: 'Calibration Needed', value: this.booleanToYesNo(operationalStatus.calibrationNeeded) },
        { statusProperty: 'Door Issues', value: this.booleanToYesNo(operationalStatus.doorIssues) },
        { statusProperty: 'Requires Attention', value: this.booleanToYesNo(frameData.requiresAttention) }
      ];

      statusData.forEach((status) => {
        table.addRow([
          { order: 0, value: status.statusProperty },
          { order: 1, value: status.value }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating operational status table:', error);
      return null;
    }
  }

  /**
   * Create door status table
   */
  protected createDoorStatusTableBox(frameData: any): Box | null {
    try {
      const table = new Table();
      table.setLabel('Door Status');

      table
        .addHeader({ value: 'Door', property: 'door', trim: true })
        .addHeader({ value: 'State', property: 'state', trim: true })
        .addHeader({ value: 'Last Changed', property: 'lastChanged', trim: false })
        .addHeader({ value: 'Description', property: 'description', trim: false });

      const doorStatus = frameData.doorStatus || {};
      const doors = [
        { door: 'Front Door', ...doorStatus.frontDoor },
        { door: 'Rear Door', ...doorStatus.rearDoor },
        { door: 'Side Door', ...doorStatus.sideDoor }
      ];

      doors.forEach((door) => {
        table.addRow([
          { order: 0, value: door.door },
          {
            order: 1,
            value: door.state || 'Unknown',
            bgColor: this.getDoorStateColor(door.state)
          },
          { order: 2, value: door.lastChanged ? this.formatTimestamp(door.lastChanged) : 'N/A' },
          { order: 3, value: door.description || 'No description' }
        ]);
      });

      return table.generateBox();
    } catch (error) {
      console.error('Error creating door status table:', error);
      return null;
    }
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
   * Format timestamp for display
   */
  protected formatTimestamp(timestamp: string): string {
    if (!timestamp) return 'N/A';

    try {
      return new Date(timestamp).toLocaleString();
    } catch (error) {
      return 'Invalid Date';
    }
  }

  /**
   * Convert boolean to Yes/No string
   */
  protected booleanToYesNo(value: boolean | undefined): string {
    if (value === undefined) return 'N/A';
    return value ? 'Yes' : 'No';
  }

  /**
   * Get color for door state
   */
  protected getDoorStateColor(state: string): string | undefined {
    const stateColors = {
      'closed': Color.tape.door.closed,       // Light green
      'open': Color.tape.door.open,         // Light yellow
      'not_available': Color.tape.door.notAvailable, // Light gray
      'error': Color.tape.door.error         // Light red
    };

    return stateColors[state?.toLowerCase()] || undefined;
  }

  /**
   * Create error tab when frame cannot be loaded
   */
  protected createErrorTab(errorMessage: string): Tab<Box> {
    const errorTable = new Table();
    errorTable.setLabel('Error Information');

    errorTable
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: false });

    errorTable.addRow([
      { order: 0, value: 'Error' },
      { order: 1, value: 'Failed to load frame data' }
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
      title: 'Frame - Error',
      content: content
    };
  }
}