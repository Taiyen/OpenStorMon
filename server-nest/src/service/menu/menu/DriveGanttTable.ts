import { Help, DriveGanttLegend, StateTimelineStateConfig } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { MetricsWrapper } from "@xormon/service/metrics/MetricsWrapper";
import { In } from "typeorm";
import { GanttTableBase } from "./GanttTableBase";
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { tapeGroupQuery } from "./tapelibrary/utils/tapeGroupId";
import { Color } from '@const/color.constants';

export interface DriveGanttGroup {
  metric: string;
  label: string;
}

export class DriveGanttTable extends GanttTableBase<number> {
  private groups: DriveGanttGroup[] = [];
  private deviceType: string = HwTypeKey.IBMTS4500;
  private group_id?: string;

  constructor(groups: DriveGanttGroup[], startEnd: any, itemLabel?: string, intervalMinutes: number = 5) {
    super(startEnd, itemLabel, intervalMinutes);
    this.groups = groups;
  }

  setDeviceType(deviceType: string) {
    this.deviceType = deviceType;
    return this;
  }

  setGroupId(group_id?: string) {
    this.group_id = group_id;
    return this;
  }

  protected async loadData(itemIds: string[], startTime: number, endTime: number): Promise<any> {
    const metrics = this.groups.map(group => group.metric);
    if (!metrics.includes('drive_cartridge_name')) {
      metrics.push('drive_cartridge_name');
    }

    const metricsWrapper = new MetricsWrapper(metrics, itemIds);
    await metricsWrapper.init();
    return await metricsWrapper.getDataFromTable(startTime, endTime, false, false, 1);
  }

  protected normalizeNumberToState(stateNumber: number): string {
    return this.normalizeNumberToOperation(stateNumber);
  }

  protected getDeviceType(): string {
    return this.deviceType;
  }

  protected getStateColor(state: string): string {
    if (this.deviceType === HwTypeKey.IBMTS4300) {
      const ts4300StateColors = {
        'unloaded': Color.tape.status.unloaded,
        'online': Color.tape.status.online,
        'ready': Color.tape.status.ready,
        'loading': Color.tape.status.loading,
        'unloading': Color.tape.status.unloading,
        'cleaning': Color.tape.status.cleaning,
        'locating': Color.tape.status.locating,
        'reading': Color.tape.status.reading,
        'writing': Color.tape.status.writing,
        'erasing': Color.tape.status.erasing
      };
      return ts4300StateColors[state] || Color.tape.status.unloaded;
    } else if (this.deviceType === HwTypeKey.IBMTS2900) {
      const ts2900StateColors = {
        'unknown': Color.tape.status.unloaded,
        'empty': Color.tape.status.online,
        'cartridgeIn': Color.tape.status.ready,
        'writing': Color.tape.status.writing,
        'reading': Color.tape.status.reading,
        'rewinding': Color.tape.status.locating,
        'locating': Color.tape.status.locating,
        'cleaning': Color.tape.status.cleaning
      };
      return ts2900StateColors[state] || Color.tape.status.unloaded;
    } else if (this.deviceType === HwTypeKey.QUANTUMSCALAR) {
      const quantumScalarStateColors = {
        'null': Color.tape.status.unloaded,
        'empty': Color.tape.status.online,
        'ready': Color.tape.status.ready,
      };
      return quantumScalarStateColors[state] || Color.tape.status.unloaded;
    } else if (this.deviceType === HwTypeKey.CYBERNETICSVTL) {
      const cyberneticsVtlStateColors = {
        'unknown': Color.tape.status.unloaded,
        'empty': Color.tape.status.online,
        'loaded': Color.tape.status.ready,
        'reading': Color.tape.status.reading,
        'writing': Color.tape.status.writing
      };
      return cyberneticsVtlStateColors[state] || Color.tape.status.unloaded;
    } else {
      const ts4500StateColors = {
        'null': Color.tape.status.unloaded,
        'empty': Color.tape.status.online,
        'loading': Color.tape.status.loading,
        'ready': Color.tape.status.ready,
        'unloading': Color.tape.status.unloading,
        'unloaded': Color.tape.status.locating
      };
      return ts4500StateColors[state] || Color.tape.status.unloaded;
    }
  }

  protected getStateConfig(): StateTimelineStateConfig<number> {
    const legendData = this.generateLegend();
    const states: number[] = [];
    const info: Record<number, { color: string; label: string; text: string; tooltip?: string; }> = {};

    const deviceTypeNames = {
      [HwTypeKey.IBMTS4300]: 'IBM TS4300',
      [HwTypeKey.IBMTS4500]: 'IBM TS4500',
      [HwTypeKey.IBMTS2900]: 'IBM TS2900 (3572-TL)',
      [HwTypeKey.QUANTUMSCALAR]: 'Quantum Scalar',
      [HwTypeKey.CYBERNETICSVTL]: 'Cybernetics VTL'
    };
    const deviceName = deviceTypeNames[this.deviceType] || 'Tape Library';

    legendData.forEach((item) => {
      const stateNumber = this.normalizeOperationToNumber(item.state);
      if (!states.includes(stateNumber)) {
        states.push(stateNumber);
      }
      info[stateNumber] = {
        color: item.color,
        label: item.state,
        text: item.description,
        tooltip: `Cartridge # is ${item.state}`
      };
    });

    return {
      states: states as readonly number[],
      legend: {
        title: 'Drive Operational Status',
        description: `Legend for ${deviceName} drive operational states`
      },
      info
    };
  }

  protected async getItemLabels(): Promise<Record<string, string>> {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(this.itemIds) },
      relations: { hw_type_entity: true }
    });

    const labels: Record<string, string> = {};
    items.forEach(item => {
      labels[item.item_id] = item.label || item.item_id;
    });

    return labels;
  }

  protected extractState(data: any): number {
    return data['drive_operation'] ?? 0;
  }

  protected extractTooltipValue(data: any): string | undefined {
    // For drives, use cartridge name/barcode as tooltip value
    const cartridgeName = data['drive_cartridge_name'];
    return (cartridgeName && cartridgeName !== '') ? cartridgeName : undefined;
  }

  protected async getItemUrls(): Promise<Record<string, string>> {
    const items = await getDataSource().getRepository(ObjectItem).find({
      where: { item_id: In(this.itemIds) },
      relations: { hw_type_entity: { _class: true } }
    });

    const urls: Record<string, string> = {};

    for (const item of items) {
      // Get class and hw_type for frontend URL
      const classKey = item.hw_type_entity?._class?._class || 'tape';
      const hwType = item.hw_type_entity?.hw_type || this.deviceType;
      const subsystem = item.subsystem || 'drive';

      // Frontend URL: /{class}/type/{hw_type}/{subsystem}?item_id=...[&group_id=...]
      urls[item.item_id] = `/${classKey}/type/${hwType}/${subsystem}?item_id=${item.item_id}${tapeGroupQuery(this.group_id)}`;
    }

    return urls;
  }

  private normalizeNumberToOperation(operationNumber: number): string {
    if (this.deviceType === HwTypeKey.IBMTS4300) {
      const ts4300NumberToStateMap: Record<number, string> = {
        0: 'unloaded',
        1: 'online',
        2: 'ready',
        3: 'loading',
        4: 'unloading',
        6: 'cleaning',
        7: 'locating',
        8: 'reading',
        9: 'writing',
        10: 'erasing'
      };
      return ts4300NumberToStateMap[operationNumber] || 'unloaded';
    } else if (this.deviceType === HwTypeKey.IBMTS2900) {
      const ts2900NumberToStateMap: Record<number, string> = {
        0: 'unknown',
        1: 'unknown',
        2: 'empty',
        3: 'cartridgeIn',
        4: 'writing',
        5: 'reading',
        6: 'rewinding',
        7: 'locating',
        8: 'cleaning'
      };
      return ts2900NumberToStateMap[operationNumber] || 'unknown';
    } else if (this.deviceType === HwTypeKey.IBMTS3500) {
      // TS3500 state mapping (simplified - based on SNMP/SNIA data available)
      // Only 3 states supported: unknown, empty, cartridgeIn
      const ts3500NumberToStateMap: Record<number, string> = {
        1: 'unknown',      // Unknown/error/offline state
        2: 'empty',        // No cartridge present (drive operational)
        3: 'cartridgeIn'   // Cartridge loaded and accessible
      };
      return ts3500NumberToStateMap[operationNumber] || 'unknown';
    } else if (this.deviceType === HwTypeKey.QUANTUMSCALAR) {
      const quantumScalarNumberToOperationMap: Record<number, string> = {
        0: 'null',
        1: 'empty',
        2: 'ready'
      };
      return quantumScalarNumberToOperationMap[operationNumber] || 'null';
    } else if (this.deviceType === HwTypeKey.CYBERNETICSVTL) {
      // Scale from collector's driveOperationCode() — see wiki drive-operation-analysis
      const cyberneticsVtlNumberToStateMap: Record<number, string> = {
        0: 'unknown',
        1: 'empty',
        2: 'loaded',
        3: 'reading',
        4: 'writing'
      };
      return cyberneticsVtlNumberToStateMap[operationNumber] || 'unknown';
    } else {
      const ts4500NumberToOperationMap: Record<number, string> = {
        0: 'null',
        1: 'empty',
        2: 'loading',
        3: 'ready',
        4: 'unloading',
        5: 'unloaded'
      };
      return ts4500NumberToOperationMap[operationNumber] || 'null';
    }
  }

  normalizeOperationToNumber(operation: string): number {
    if (this.deviceType === HwTypeKey.IBMTS4300) {
      const ts4300StateMap: Record<string, number> = {
        'unloaded': 0,
        'online': 1,
        'ready': 2,
        'loading': 3,
        'unloading': 4,
        'cleaning': 6,
        'calibrating': 6,
        'updating': 6,
        'locating': 7,
        'rewinding': 7,
        'reading': 8,
        'writing': 9,
        'erasing': 10,
        'formatting': 10
      };
      return ts4300StateMap[operation?.toLowerCase()] || 0;
    } else if (this.deviceType === HwTypeKey.IBMTS2900) {
      const ts2900StateMap: Record<string, number> = {
        'unknown': 1,
        'empty': 2,
        'cartridgein': 3,
        'writing': 4,
        'reading': 5,
        'rewinding': 6,
        'locating': 7,
        'cleaning': 8
      };
      return ts2900StateMap[operation?.toLowerCase()] || 1;
    } else if (this.deviceType === HwTypeKey.IBMTS3500) {
      // TS3500 state mapping (simplified - only 3 states)
      const ts3500StateMap: Record<string, number> = {
        'unknown': 1,      // Unknown/error/offline state
        'empty': 2,        // No cartridge present
        'cartridgein': 3   // Cartridge loaded and accessible
      };
      return ts3500StateMap[operation?.toLowerCase()] || 1;
    } else if (this.deviceType === HwTypeKey.QUANTUMSCALAR) {
      const quantumScalarStateMap: Record<string, number> = {
        'null': 0,
        'empty': 1,
        'ready': 2
      };
      return quantumScalarStateMap[operation?.toLowerCase()] || 0;
    } else if (this.deviceType === HwTypeKey.CYBERNETICSVTL) {
      const cyberneticsVtlStateMap: Record<string, number> = {
        'unknown': 0,
        'empty': 1,
        'loaded': 2,
        'reading': 3,
        'writing': 4
      };
      return cyberneticsVtlStateMap[operation?.toLowerCase()] ?? 0;
    } else {
      const ts4500OperationMap: Record<string, number> = {
        'null': 0,
        'empty': 1,
        'loading': 2,
        'ready': 3,
        'unloading': 4,
        'unloaded': 5
      };
      return ts4500OperationMap[operation?.toLowerCase()] || 0;
    }
  }

  generateLegend(): { state: string; color: string; description: string; percentage?: number; }[] {
    if (this.deviceType === HwTypeKey.IBMTS4300) {
      return [
        { state: 'unloaded', color: this.getStateColor('unloaded'), description: 'No activity and not mounted', percentage: 0 },
        { state: 'online', color: this.getStateColor('online'), description: 'Logged in and empty', percentage: 5 },
        { state: 'ready', color: this.getStateColor('ready'), description: 'No activity but mounted', percentage: 75 },
        { state: 'loading', color: this.getStateColor('loading'), description: 'Loading operations', percentage: 90 },
        { state: 'unloading', color: this.getStateColor('unloading'), description: 'Unloading operations', percentage: 90 },
        { state: 'cleaning', color: this.getStateColor('cleaning'), description: 'Cleaning activity', percentage: 60 },
        { state: 'locating', color: this.getStateColor('locating'), description: 'Positioning operations', percentage: 85 },
        { state: 'rewinding', color: this.getStateColor('rewinding'), description: 'Positioning operations', percentage: 85 },
        { state: 'reading', color: this.getStateColor('reading'), description: 'Data transfer', percentage: 100 },
        { state: 'writing', color: this.getStateColor('writing'), description: 'Data transfer', percentage: 100 },
        { state: 'erasing', color: this.getStateColor('erasing'), description: 'Media management', percentage: 95 },
      ];
    } else if (this.deviceType === HwTypeKey.IBMTS2900) {
      return [
        { state: 'unknown', color: this.getStateColor('unknown'), description: 'Unknown state', percentage: 0 },
        { state: 'empty', color: this.getStateColor('empty'), description: 'No cartridge present', percentage: 0 },
        { state: 'cartridgeIn', color: this.getStateColor('cartridgeIn'), description: 'Cartridge loaded and ready', percentage: 70 },
        { state: 'writing', color: this.getStateColor('writing'), description: 'Writing data to cartridge', percentage: 100 },
        { state: 'reading', color: this.getStateColor('reading'), description: 'Reading data from cartridge', percentage: 100 },
        { state: 'rewinding', color: this.getStateColor('rewinding'), description: 'Rewinding/positioning tape', percentage: 80 },
        { state: 'locating', color: this.getStateColor('locating'), description: 'Locating data on tape', percentage: 80 },
        { state: 'cleaning', color: this.getStateColor('cleaning'), description: 'Drive cleaning operation', percentage: 60 },
      ];
    } else if (this.deviceType === HwTypeKey.IBMTS3500) {
      // TS3500 legend (simplified - based on SNMP/SNIA limited data)
      return [
        { state: 'unknown', color: this.getStateColor('unknown'), description: 'Unknown/Error/Offline state', percentage: 0 },
        { state: 'empty', color: this.getStateColor('empty'), description: 'No cartridge present (drive operational)', percentage: 0 },
        { state: 'cartridgeIn', color: this.getStateColor('cartridgeIn'), description: 'Cartridge loaded and accessible', percentage: 70 }
      ];
    } else if (this.deviceType === HwTypeKey.QUANTUMSCALAR) {
      return [
        { state: 'null', color: this.getStateColor('null'), description: 'Drive is not online', percentage: 0 },
        { state: 'empty', color: this.getStateColor('empty'), description: 'No cartridge present', percentage: 0 },
        { state: 'ready', color: this.getStateColor('ready'), description: 'Cartridge loaded and ready', percentage: 70 },
      ];
    } else if (this.deviceType === HwTypeKey.CYBERNETICSVTL) {
      return [
        { state: 'unknown', color: this.getStateColor('unknown'), description: 'Unknown state / no data', percentage: 0 },
        { state: 'empty', color: this.getStateColor('empty'), description: 'No cartridge present', percentage: 0 },
        { state: 'loaded', color: this.getStateColor('loaded'), description: 'Cartridge loaded, no activity (sampled)', percentage: 70 },
        { state: 'reading', color: this.getStateColor('reading'), description: 'Reading data (sampled at poll time)', percentage: 100 },
        { state: 'writing', color: this.getStateColor('writing'), description: 'Writing data (sampled at poll time)', percentage: 100 },
      ];
    } else {
      return [
        { state: 'null', color: this.getStateColor('null'), description: 'Drive is not online', percentage: 0 },
        { state: 'empty', color: this.getStateColor('empty'), description: 'No cartridge present', percentage: 0 },
        { state: 'loading', color: this.getStateColor('loading'), description: 'Cartridge loading and optimizing', percentage: 90 },
        { state: 'ready', color: this.getStateColor('ready'), description: 'Cartridge loaded and ready', percentage: 70 },
        { state: 'unloading', color: this.getStateColor('unloading'), description: 'Cartridge unloading', percentage: 80 },
        { state: 'unloaded', color: this.getStateColor('unloaded'), description: 'Cartridge ejected but still present', percentage: 10 }
      ];
    }
  }

  generateHelpWithLegend(): Help {
    const legendData = this.generateLegend();
    const deviceTypeNames = {
      [HwTypeKey.IBMTS4300]: 'IBM TS4300',
      [HwTypeKey.IBMTS4500]: 'IBM TS4500',
      [HwTypeKey.IBMTS3500]: 'IBM TS3500',
      [HwTypeKey.IBMTS2900]: 'IBM TS2900 (3572-TL)',
      [HwTypeKey.QUANTUMSCALAR]: 'Quantum Scalar',
      [HwTypeKey.CYBERNETICSVTL]: 'Cybernetics VTL'
    };

    const deviceName = deviceTypeNames[this.deviceType] || 'Tape Library';

    const driveGanttLegend: DriveGanttLegend = {
      type: 'driveOperationalStatus',
      label: 'Drive Operational Status',
      text: `Legend for ${deviceName} drive operational states`,
      statuses: legendData.map(legend => ({
        color: legend.color,
        label: legend.state,
        text: legend.description
      }))
    };

    const help: Help = {
      text: JSON.stringify(driveGanttLegend),
      url: ''
    };

    return help;
  }
}
