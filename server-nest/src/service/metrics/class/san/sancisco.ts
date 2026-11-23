import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { sanMetrics } from './common/metrics';
import { defaultOverview } from './common/shared';
import { sanTabs } from './common/tabs';

export const sancisco: ITechnologyHwType<IStorageSubsystem> = {
  label: 'SAN Cisco',
  status: {
    explicit: 'device',
    //calculated: ['sanport'], // will have to be discussed
  },
  subsystems: {
    device: {
      label: "Device",
      healthStatus: true,
      aliases: true,
      customLinks: true,
      pingable: true,
      totals: {},
      single: {},
      metrics: {
        data_in: sanMetrics.data_in,
        data_out: sanMetrics.data_out,
        bits_data_in: sanMetrics.bits_data_in,
        bits_data_out: sanMetrics.bits_data_out,
        frames_in: sanMetrics.frames_in,
        frames_out: sanMetrics.frames_out,
        bb_credits: sanMetrics.bb_credits,
        total_errors: sanMetrics.total_errors,
        crc_errors: sanMetrics.crc_errors,
        link_fail: sanMetrics.link_fail,
        loss_sync: sanMetrics.loss_sync,
        cpu_system: sanMetrics.cpu_system,
        memory_used_percent: sanMetrics.memory_used_percent
      },
      configuration: {
        domain_id: {
          label: 'Domain ID',
        },
        fabric_name: {
          label: 'Fabric Name',
        },
        chassis_name: {
          label: 'Chassis Name',
        },
        ip_address: {
          label: 'IP',
        },
        wwn: {
          label: 'WWN',
          type: 'string'
        },
        model: {
          label: 'Model',
        },
        speed: {
          label: 'Speed',
          ...metricTypes.network_speed,
          decimal: 0
        },
        version: {
          label: 'OS Version',
          detection: true
        },
        days_up: {
          label: 'Days up',
        },
        serial: {
          label: 'Serial',
        },
        total_ports: {
          label: 'Total ports',
          wrappedLabel: 'Total\nports',
        },
        available_ports: {
          label: 'Available ports',
          wrappedLabel: 'Available\nports',
          detection: true
        },
        //isl_ports: {
        //  label: 'ISL ports',
        //},
        free_ports: {
          label: 'Free ports',
          wrappedLabel: 'Free\nports',
          detection: true
        },
        unused_ports: {
          label: 'Unused ports',
          wrappedLabel: 'Unused\nports',
          detection: true
        },
        licensed_ports: {
          label: 'Licensed ports',
          wrappedLabel: 'Licensed\nports',
          detection: true
        },
      },
      template: {
        inheritFromSummary: true
      },
      overview: defaultOverview,
    },
    sanport: {
      label: "SAN Port",
      aliases: true,
      customLinks: true,
      configuration: {
        vsan_name: {
          label: 'VSAN Name',
        },
        alias: {
          label: 'Alias',
        },
        wwn: {
          label: 'WWN',
          type: 'string',
        },
        host_wwn: {
          label: 'Host WWN',
          type: 'string',
        },
        speed: {
          label: 'Speed',
          detection: true,
          ...metricTypes.network_speed,
          decimal: 0
        },
        //isl: {
        //  label: 'ISL',
        //},
        working_state: {
          label: 'State',
        },
        operational_status: {
          label: 'Operational status',
          wrappedLabel: 'Operational\nstatus',
        },
        operational_status_reason: {
          label: 'Operational status reason',
          wrappedLabel: 'Operational\nstatus\nreason',
        },
        physical_status: {
          label: 'Physical status',
          wrappedLabel: 'Physical\nstatus',
        },
        encrypt: {
          label: 'Encrypt',
        },
        compression: {
          label: 'Compression',
        },
      },
      totals: {
        data: {
          label: "Data",
          tabs: {
            data_in: sanTabs.totals.data.data_in,
            data_out: sanTabs.totals.data.data_out,
            bits_data_in: sanTabs.totals.data.bits_data_in,
            bits_data_out: sanTabs.totals.data.bits_data_out,
            utilization_in: sanTabs.totals.data.utilization_in,
            utilization_out: sanTabs.totals.data.utilization_out,
          }
        },
        frames: {
          label: "Frame",
          tabs: {
            frames_in: sanTabs.totals.frames.frames_in,
            frames_out: sanTabs.totals.frames.frames_out,
            bb_credits: sanTabs.totals.frames.bb_credits,
            crc_errors: sanTabs.totals.frames.crc_errors,
            link_fail: sanTabs.totals.frames.link_fail,
            loss_sync: sanTabs.totals.frames.loss_sync,
          }
        },
        cpumemory: {
          label: "System",
          tabs: {}
        }
      },
      single: {
        data: sanTabs.single.data.data,
        bits_data: sanTabs.single.data.bits_data,
        utilization: sanTabs.single.data.utilization,
        frames: sanTabs.single.frames.frames,
        bb_credits: sanTabs.single.bb_credits.bb_credits,
        //crc_errors: this.tabs.single.crc_errors.crc_errors,
        //link_fail: this.tabs.single.link_fail.link_fail,
        //loss_sync: this.tabs.single.loss_sync.loss_sync,
        sancisco_errors: sanTabs.single.sancisco_errors.sancisco_errors,
      },
    }
  }
};
