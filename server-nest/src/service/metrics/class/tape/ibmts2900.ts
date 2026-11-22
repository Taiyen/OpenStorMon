import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { CHART_TYPE } from "@const/pageResponse.constants";
import { Color } from '@const/color.constants';
import { SubsystemConfigBuilder } from '../SubsystemConfigBuilder';

export const ibmts2900: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'TS2900 Tape Library',
  status: { explicit: "device" },
  order: 2,
  subsystems: {
    device: {
      label: 'Device',
      customLinks: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'Library Information': { keys: ['model', 'serialNumber', 'firmwareVersion', 'totalDrives', 'totalSlots', 'usedSlots'] }
          },
          healthStatus: true
        },
        sectionsOrder: ['healthStatus', 'configuration'],
        graphs: [
          {
            label: "Drive Statistics",
            partialMetrics: [
              {
                metric: 'drive_has_cartridge',
                color: Color.metric.primary,
                type: CHART_TYPE.line,
                stacked: false
              }],
            childSubsystem: ['drive']
          }
        ]
      },
      configuration: {
        model: { label: 'Model' },
        serialNumber: { label: 'Serial Number' },
        firmwareVersion: { label: 'Firmware Version' },
        status: { label: 'Status' },
        totalSlots: { label: 'Total Slots' },
        usedSlots: { label: 'Used Slots' },
        totalDrives: { label: 'Total Drives' },
        slotUsagePercent: { label: 'Slot Usage (%)' }
      },
      metrics: {}
    },
    drive: {
      label: 'Drive',
      configuration: {
        elementAddress: { label: 'Element Address' },
        serialNumber: { label: 'Serial Number' },
        model: { label: 'Model' },
        firmwareVersion: { label: 'Firmware Version' },
        status: { label: 'Status' },
        driveType: { label: 'Drive Type' },
        location: { label: 'Location' },
        barcode: { label: 'Barcode' },
        volser: { label: 'Volser' },
        loaded: { label: 'Loaded' }
      },
      views: {
        basic: {
          title: 'Configuration',
          keys: ['elementAddress', 'serialNumber', 'model', 'firmwareVersion', 'status', 'location', 'barcode', 'volser', 'loaded']
        }
      },
      metrics: {
        drive_has_cartridge: {
          metric: 'drive_has_cartridge',
          label: 'Has Cartridge',
          longLabel: 'Drive Has Cartridge',
          ...metricTypes.load,
        }
      }
    },
    slot: SubsystemConfigBuilder.withoutMetrics('Slot')
      .withExcludedTools({
        alerting: true,
        customGroup: true,
        reporter: {
          performance: true
        },
        exporter: {
          performance: true
        }
      })
      .withConfiguration({
        elementAddress: { label: 'Element Address' },
        barcode: { label: 'Barcode' },
        volser: { label: 'Volser' },
        mediaType: { label: 'Media Type' },
        status: { label: 'Status' },
        location: { label: 'Location' }
      }).build()
  }
};
