import { TapeLibraryConfigurationBasePage } from '../../../tapelibrary/base/TapeLibraryConfigurationBasePage';
import { TapeLibraryMenuType } from '../../../tapelibrary/constants/types';
import { Tab, Box, TextBox } from '@xormon/common/pageResponse.dto';
import { Table } from '@xormon/service/menu/menu/Table';
import { Request } from 'express';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { BOX_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { TapeLibraryConfigurationHelper } from "../../../tapelibrary/helpers/TapeLibraryConfigurationHelper";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { TS4500AccessorDataLoader } from '../../data-loaders/TS4500AccessorDataLoader';
import { TapeSubsystemConfigurationHelper } from '../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper';

/**
 * IBM TS4500 Robotic Accessors Configuration Page
 * Displays detailed configuration information for TS4500 robotic accessors
 */
export class Ibmts4500RoboticaccessorsconfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = HwTypeKey.IBMTS4500;


  constructor(itemId: string, request: Request, group_id?: string) {
    //console.log('[Ibmts4500RoboticaccessorsconfigurationPage] itemId', itemId);
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  protected getSectionTitle(): string {
    return 'Robotic Accessor Configuration';
  }

  /**
   * Load configuration data for TS4500 robotic accessor
   */
  protected async loadConfigurationData(): Promise<any> {
    try {
      const deviceInfo = await this.repository.getDeviceInfo(this.itemId);
      const deviceId = deviceInfo?.device_id || this.itemId;
      const loader = new TS4500AccessorDataLoader(this.repository);
      // console.log('[Ibmts4500RoboticaccessorsconfigurationPage] deviceId', deviceId);
      const accessors = await loader.loadAllByParentDevice(deviceId);
      // console.log('[Ibmts4500RoboticaccessorsconfigurationPage] accessors', JSON.stringify(accessors, null, 2));
      return Array.isArray(accessors) ? accessors : [];
    } catch (error) {
      // console.error('[Ibmts4500RoboticaccessorsconfigurationPage] Error loading configuration data:', error);
      return [];
    }
  }

  // Implementation of createConfigurationTable for single-tab mode
  protected async createConfigurationTable(): Promise<Table> {
    const configData = await this.loadConfigurationData();
    // console.log('[Ibmts4500RoboticaccessorsconfigurationPage] configData', configData);
    const columns = TapeSubsystemConfigurationHelper.getColumns(this.hwType, 'accessor');
    const title = 'TS4500 Robotic Accessor Configuration';

    if (!configData || configData.length === 0 || columns.length === 0) {
      const table = this.createStandardTable(title);
      table.addHeader({ value: 'Information', property: 'info', trim: false });
      this.addNoDataRow(table, 1, 'No configuration data available');
      return table;
    }

    const table = this.createStandardTable(title);
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);
    configData.forEach((item: any) => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
    return table;
  }

  /**
   * Create configuration tabs for IBM TS4500 accessors
   */
  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];

    try {
      if (!configData || configData.length === 0) {
        return [this.createErrorTab('No accessors configuration data available')];
      }

      // Basic Configuration Tab - contains accessor info, access settings, velocity settings
      const basicConfigTab = this.createBasicAccessorsConfigurationTab(configData);
      if (basicConfigTab) {
        tabs.push(basicConfigTab);
      }

      // Performance & Gripper Tab - contains performance metrics and gripper analysis
      const performanceTab = this.createPerformanceGripperTab(configData);
      if (performanceTab) {
        tabs.push(performanceTab);
      }

      return tabs;
    } catch (error) {
      //console.error('Error creating IBM TS4500 accessors configuration tabs:', error);
      return [this.createErrorTab(error)];
    }
  }

  /**
   * Create Basic Accessors Configuration Tab
   */
  private createBasicAccessorsConfigurationTab(accessors: any[]): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Accessors Information Table
      const accessorsInfoBox = this.createAccessorsInformationTableBox(accessors);
      if (accessorsInfoBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Accessors Information',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          accessorsInfoBox
        );
      }

      // Access Settings Table
      const accessSettingsBox = this.createAccessSettingsTableBox(accessors);
      if (accessSettingsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Access Settings',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          accessSettingsBox
        );
      }

      // Velocity & Performance Settings Table
      const velocitySettingsBox = this.createVelocitySettingsTableBox(accessors);
      if (velocitySettingsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Velocity & Performance Settings',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          velocitySettingsBox
        );
      }

      return {
        title: 'Basic Configuration',
        content: content
      };
    } catch (error) {
      //console.error('Error creating IBM TS4500 basic accessors configuration tab:', error);
      return null;
    }
  }

  /**
   * Create Performance & Gripper Tab
   */
  private createPerformanceGripperTab(accessors: any[]): Tab<Box> | null {
    try {
      const content: Box[] = [];

      // Movement Statistics Table
      const movementStatsBox = this.createMovementStatisticsTableBox(accessors);
      if (movementStatsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Movement Statistics',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          movementStatsBox
        );
      }

      // Performance Metrics Table
      const performanceMetricsBox = this.createPerformanceMetricsTableBox(accessors);
      if (performanceMetricsBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Performance Metrics',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          performanceMetricsBox
        );
      }

      // Gripper Analysis Table
      const gripperAnalysisBox = this.createGripperAnalysisTableBox(accessors);
      if (gripperAnalysisBox) {
        content.push(
          {
            type: BOX_TYPE.TextBox,
            text: 'Gripper Usage',
            styleClass: TEXT_STYLE_CLASS.h3
          } as TextBox,
          gripperAnalysisBox
        );
      }

      return {
        title: 'Performance & Analysis',
        content: content
      };
    } catch (error) {
      //console.error('Error creating IBM TS4500 performance & gripper tab:', error);
      return null;
    }
  }

  /**
   * Create Accessors Information table (without status columns)
   */
  private createAccessorsInformationTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'information');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //console.error('Error creating IBM TS4500 accessors information table:', error);
      return null;
    }
  }

  /**
   * Create Access Settings table (without status columns)
   */
  private createAccessSettingsTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'accessSettings');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //console.error('Error creating IBM TS4500 access settings table:', error);
      return null;
    }
  }

  /**
   * Create Velocity Settings table
   */
  private createVelocitySettingsTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'velocity');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //      console.error('Error creating IBM TS4500 velocity settings table:', error);
      return null;
    }
  }

  /**
   * Create Movement Statistics table based on movementStatistics data
   */
  private createMovementStatisticsTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'movementStatistics');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //console.error('Error creating IBM TS4500 movement statistics table:', error);
      return null;
    }
  }

  /**
   * Create Performance Metrics table (without status columns)
   */
  private createPerformanceMetricsTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'performanceMetrics');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //console.error('Error creating IBM TS4500 performance metrics table:', error);
      return null;
    }
  }

  /**
   * Create Gripper Analysis table (without status columns)
   */
  private createGripperAnalysisTableBox(accessors: any[]): Box | null {
    try {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, 'accessor', 'gripperAnalysis');
      if (!view) return null;
      const columns = TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, 'accessor', view.keys);
      const table = new Table();
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      accessors.forEach(item => table.addRow(TapeSubsystemConfigurationHelper.buildRow(item, columns)));
      return table.generateBox();
    } catch (error) {
      //console.error('Error creating IBM TS4500 gripper usage table:', error);
      return null;
    }
  }

  /**
   * Create error tab
   */
  protected createErrorTab(error: any): Tab<Box> {
    return TapeLibraryConfigurationHelper.createErrorTab(error);
  }
}