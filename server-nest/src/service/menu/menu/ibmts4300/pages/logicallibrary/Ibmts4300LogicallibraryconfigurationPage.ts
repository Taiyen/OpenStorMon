import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@dto/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { TapeLibraryRepository } from '../../../tapelibrary/repositories/TapeLibraryRepository';
import { TS4300LogicalLibraryDataLoader } from '../../data-loaders/TS4300LogicalLibraryDataLoader';
import { Color } from '@const/color.constants';

/**
 * IBM TS4300 Logical Library Configuration Page
 * Displays detailed configuration information for TS4300 logical library
 */
export class Ibmts4300LogicallibraryconfigurationPage extends TapeLibraryConfigurationBasePage {
  hwType: string = HwTypeKey.IBMTS4300;
  protected repository: TapeLibraryRepository;
  private loader: TS4300LogicalLibraryDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.repository = new TapeLibraryRepository();
    this.loader = new TS4300LogicalLibraryDataLoader(this.repository);
  }

  protected getSectionTitle(): string {
    return 'Logical Library Configuration';
  }

  /**
   * Load configuration data for TS4300 logical library
   */
  protected async loadConfigurationData(): Promise<any> {
    // Load flat logical library config directly by item_id
    const flat = await this.loader.loadByItemId(this.itemId);
    if (flat) return flat;
    // Fallback to grouped configuration if flat not present
    const parentId = await this.findParentDeviceId();
    if (!parentId) return null;
    const allLibs = await this.loadJsonProperty(`logicallibraries_${parentId}_id`);
    return allLibs ? allLibs[this.itemId] : null;
  }

  /**
   * Create configuration tabs for TS4300 logical library detail view
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    if (!configData) return tabs;

    // Basic Info Tab
    const table = new Table();
    table
      .addHeader({ value: 'Property', property: 'property', trim: true })
      .addHeader({ value: 'Value', property: 'value', trim: true });
    table.addRow([{ order: 0, value: 'Name' }, { order: 1, value: this.getSafeValue(configData.name || configData.Name) }]);
    table.addRow([{ order: 0, value: 'Logical Library Number' }, { order: 1, value: this.getSafeValue(configData.logicalLibraryNumber || configData.LogicalLibraryNumber) }]);
    table.addRow([{ order: 0, value: 'Serial Number' }, { order: 1, value: this.getSafeValue(configData.serialNumber || configData.SerialNumber) }]);
    table.addRow([{ order: 0, value: 'Num Drives' }, { order: 1, value: this.getSafeValue(configData.numDrives || configData.NumDrives) }]);
    table.addRow([{ order: 0, value: 'Num Slots' }, { order: 1, value: this.getSafeValue(configData.numSlots || configData.NumSlots) }]);
    table.addRow([{ order: 0, value: 'Num IO Slots' }, { order: 1, value: this.getSafeValue(configData.numIOSlots || configData.NumIOSlots) }]);
    table.addRow([{ order: 0, value: 'Auto Clean' }, { order: 1, value: this.booleanToYesNo(configData.autoClean || configData.AutoClean) }]);
    table.addRow([{ order: 0, value: 'Barcode Align' }, { order: 1, value: this.getSafeValue(configData.barcodeAlign || configData.BarcodeAlign) }]);
    table.addRow([{ order: 0, value: 'Barcode Length' }, { order: 1, value: this.getSafeValue(configData.barcodeLength || configData.BarcodeLength) }]);
    table.addRow([{ order: 0, value: 'Encryption Mode' }, { order: 1, value: this.getSafeValue(configData.encryptionMode || configData.EncryptionMode) }]);
    tabs.push({ title: 'Logical Library Configuration', content: [table.generateBox()] });
    return tabs;
  }

  // Implementation of createConfigurationTable for fallback single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();

    if (!configData) {
      const table = this.createStandardTable('TS4300 Logical Library Configuration');
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    // Create a combined table with basic information
    const table = this.createStandardTable('TS4300 Logical Library Configuration');
    table.addHeader({ value: 'Property', property: 'property', trim: false });
    table.addHeader({ value: 'Value', property: 'value', trim: false });

    // Add basic library information
    if (configData.name) {
      table.addRow(this.createTableRowData('Library Name', this.getSafeValue(configData.name)));
    }
    if (configData.type) {
      table.addRow(this.createTableRowData('Type', this.getSafeValue(configData.type)));
    }
    if (configData.mediaType) {
      table.addRow(this.createTableRowData('Media Type', this.getSafeValue(configData.mediaType)));
    }

    return table;
  }

  /**
   * Create TS4300 Specific Configuration Tab
   */
  private createTs4300SpecificConfigurationTab(libraryData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // TS4300 Library Settings
      const librarySettingsTable = this.createTs4300LibrarySettingsTable(libraryData);
      if (librarySettingsTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'TS4300 Library Settings',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          librarySettingsTable
        );
      }

      // TS4300 Operational Configuration
      const operationalConfigTable = this.createTs4300OperationalConfigTable(libraryData);
      if (operationalConfigTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'TS4300 Operational Configuration',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          operationalConfigTable
        );
      }

      return {
        title: 'TS4300 Specific',
        content: content
      };
    } catch (error) {
      //console.error('Error creating TS4300 specific configuration tab:', error);
      return null;
    }
  }

  /**
   * Create Configuration Summary Tab
   */
  private createConfigurationSummaryTab(libraryData: any): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Configuration Summary Table
      const summaryTable = this.createTs4300ConfigurationSummaryTable(libraryData);
      if (summaryTable) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Configuration Summary',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          summaryTable
        );
      }

      return {
        title: 'Summary',
        content: content
      };
    } catch (error) {
      //console.error('Error creating TS4300 configuration summary tab:', error);
      return null;
    }
  }

  /**
   * Create TS4300 Library Settings table
   */
  private createTs4300LibrarySettingsTable(libraryData: any): Box | null {
    try {
      if (!libraryData) return null;

      const table = new Table();
      table
        .addHeader({ value: 'Setting', property: 'setting', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Description', property: 'description', trim: true });

      // Library Number
      table.addRow([
        { order: 0, value: 'Logical Library Number' },
        { order: 1, value: this.getSafeValue(libraryData.logicalLibraryNumber) },
        { order: 2, value: 'Unique identifier for this logical library' }
      ]);

      // Auto Clean Setting
      if (libraryData.autoClean !== undefined) {
        table.addRow([
          { order: 0, value: 'Auto Clean' },
          { order: 1, value: this.booleanToEnabledDisabled(libraryData.autoClean) },
          { order: 2, value: 'Automatic cleaning tape management' }
        ]);
      }

      // Barcode Configuration
      if (libraryData.barcodeLength !== undefined) {
        table.addRow([
          { order: 0, value: 'Barcode Length' },
          { order: 1, value: libraryData.barcodeLength },
          { order: 2, value: 'Expected barcode length for cartridges' }
        ]);
      }

      if (libraryData.barcodeAlign) {
        table.addRow([
          { order: 0, value: 'Barcode Alignment' },
          { order: 1, value: this.getSafeValue(libraryData.barcodeAlign) },
          { order: 2, value: 'Barcode reading alignment setting' }
        ]);
      }

      // Encryption Mode
      if (libraryData.encryptionMode) {
        table.addRow([
          { order: 0, value: 'Encryption Mode' },
          { order: 1, value: this.getSafeValue(libraryData.encryptionMode) },
          { order: 2, value: 'Current encryption configuration mode' }
        ]);
      }

      return table.generateBox();
    } catch (error) {
      //console.error('Error creating TS4300 library settings table:', error);
      return null;
    }
  }

  /**
   * Create TS4300 Operational Configuration table
   */
  private createTs4300OperationalConfigTable(libraryData: any): Box | null {
    try {
      if (!libraryData) return null;

      const table = new Table();
      table
        .addHeader({ value: 'Property', property: 'property', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Details', property: 'details', trim: true });

      // Serial Number
      table.addRow([
        { order: 0, value: 'Serial Number' },
        { order: 1, value: this.getSafeValue(libraryData.serialNumber) },
        { order: 2, value: 'Hardware serial number' }
      ]);

      // Slot Configuration
      if (libraryData.numSlots !== undefined) {
        table.addRow([
          { order: 0, value: 'Total Slots' },
          { order: 1, value: libraryData.numSlots },
          { order: 2, value: 'Total number of cartridge slots' }
        ]);
      }

      if (libraryData.numIOSlots !== undefined) {
        table.addRow([
          { order: 0, value: 'I/O Slots' },
          { order: 1, value: libraryData.numIOSlots },
          { order: 2, value: 'Import/Export slots for cartridge handling' }
        ]);
      }

      // Drive Configuration
      if (libraryData.numDrives !== undefined) {
        table.addRow([
          { order: 0, value: 'Number of Drives' },
          { order: 1, value: libraryData.numDrives },
          { order: 2, value: 'Total tape drives available' }
        ]);
      }

      // Ethernet Ports
      if (libraryData.numEthernetPorts !== undefined) {
        table.addRow([
          { order: 0, value: 'Ethernet Ports' },
          { order: 1, value: libraryData.numEthernetPorts },
          { order: 2, value: 'Available network interface ports' }
        ]);
      }

      return table.generateBox();
    } catch (error) {
      //console.error('Error creating TS4300 operational config table:', error);
      return null;
    }
  }

  /**
   * Create TS4300 Configuration Summary table
   */
  private createTs4300ConfigurationSummaryTable(libraryData: any): Box | null {
    try {
      if (!libraryData) return null;

      const table = new Table();
      table
        .addHeader({ value: 'Category', property: 'category', trim: true })
        .addHeader({ value: 'Value', property: 'value', trim: true })
        .addHeader({ value: 'Status', property: 'status', trim: true });

      // Library Type
      table.addRow([
        { order: 0, value: 'Library Type' },
        { order: 1, value: 'IBM TS4300' },
        { order: 2, value: 'Configured', bgColor: Color.tape.default.ok }
      ]);

      // Configuration Status
      const configValid = this.validateTs4300Configuration(libraryData);
      table.addRow([
        { order: 0, value: 'Configuration Status' },
        { order: 1, value: configValid ? 'Valid' : 'Invalid' },
        { order: 2, value: configValid ? 'OK' : 'Check Required', bgColor: configValid ? Color.tape.default.ok : Color.tape.default.check }
      ]);

      // Total Resources
      const totalSlots = (libraryData.numSlots || 0) + (libraryData.numIOSlots || 0);
      table.addRow([
        { order: 0, value: 'Total Slots' },
        { order: 1, value: totalSlots },
        { order: 2, value: 'Available', bgColor: Color.tape.default.ok }
      ]);

      return table.generateBox();
    } catch (error) {
      //console.error('Error creating TS4300 configuration summary table:', error);
      return null;
    }
  }

  /**
   * Validate TS4300 configuration
   */
  private validateTs4300Configuration(libraryData: any): boolean {
    try {
      // Basic validation checks for TS4300
      const requiredFields = ['name', 'serialNumber'];

      for (const field of requiredFields) {
        if (!libraryData[field]) {
          return false;
        }
      }

      return true;
    } catch (error) {
      //console.error('Error validating TS4300 configuration:', error);
      return false;
    }
  }

  protected async findParentDeviceId(): Promise<string | null> {
    try {
      const parents = await this.repository.getParents(this.itemId);
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      for (let parent of parents) {
        let clean = parent.replace(/^(logicallibraries_|library_)/, '').replace(/_id$/, '');
        if (uuidRegex.test(clean)) {
          return clean;
        }
      }
      return null;
    } catch (error) {
      //  console.error(`[Ibmts4300LogicallibraryconfigurationPage] Error finding parent device ID:`, error);
      return null;
    }
  }
}