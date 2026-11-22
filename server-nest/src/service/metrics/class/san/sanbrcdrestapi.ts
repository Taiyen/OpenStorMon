import { IStorageSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";
import { defaultOverview } from './common/shared';
import { sanMetrics } from './common/metrics';
import { sanTabs } from './common/tabs';

export const sanbrcdrestapi: ITechnologyHwType<IStorageSubsystem> = {
  label: 'SAN Brocade REST API',
  status: {
    explicit: 'device',
    //calculated: ['sanport'], // will have to be discussed
  },
  subsystems: {
    device: {
      label: "Device",
      healthStatus: true,
      pingable: true,
      template: {
        inheritFromSummary: true
      },
      overview: defaultOverview,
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
        pcs_errors: sanMetrics.pcs_errors,
        enc_out: sanMetrics.enc_out,
        disc_c3: sanMetrics.disc_c3,
        link_fail: sanMetrics.link_fail,
        loss_sync: sanMetrics.loss_sync,
        cpu_system: sanMetrics.cpu_system,
        memory_used: sanMetrics.memory_used,
        memory_used_percent: sanMetrics.memory_used_percent,
        flash_memory_used_percent: sanMetrics.flash_memory_used_percent
      },
      configuration: {
        domain_id: {
          label: 'Domain ID',
          wrappedLabel: 'Domain\nID',
        },
        fabric_name: {
          label: 'Fabric Name',
          wrappedLabel: 'Fabric\nName',
        },
        chassis_name: {
          label: 'Chassis Name',
          wrappedLabel: 'Chassis\nName',
        },
        ip_address: {
          label: 'IP',
        },
        wwn: {
          label: 'WWN',
          type: 'string',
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
          wrappedLabel: 'OS\nVersion',
          detection: true
        },
        days_up: {
          label: 'Days up',
          wrappedLabel: 'Days\nup',
        },
        serial: {
          label: 'Serial',
        },
        total_ports: {
          label: 'Total ports',
          wrappedLabel: 'Total\nports',
          detection: true,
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
      }
    },
    sanport: {
      label: "SAN Port",
      configuration: {
        fabric_name: {
          label: 'Fabric Name',
        },
        alias: {
          label: 'Alias',
        },
        wwn: {
          label: 'WWN',
          type: 'string'
        },
        host_wwn: {
          label: 'Host WWN',
          type: 'string'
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
        },
        physical_status: {
          label: 'Physical status',
        },
        encrypt: {
          label: 'Encrypt',
        },
        compression: {
          label: 'Compression',
        },
        license: {
          label: 'License',
        },
        sfp_serial: {
          label: 'SFP serial number',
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
            pcs_errors: sanTabs.totals.frames.pcs_errors,
            enc_out: sanTabs.totals.frames.enc_out,
            disc_c3: sanTabs.totals.frames.disc_c3,
            //sfp_power_in: this.tabs.totals.frames.sfp_power_in,
            //sfp_power_out: this.tabs.totals.frames.sfp_power_out,
          }
        },
        sfp: {
          label: "SFP",
          tabs: {
            sfp_power_in: {
              ...sanTabs.totals.sfp.sfp_power_in,
              skipNull: true
            },
            sfp_power_out: {
              ...sanTabs.totals.sfp.sfp_power_out,
              skipNull: true
            },
            remote_sfp_power_in: {
              ...sanTabs.totals.sfp.remote_sfp_power_in,
              skipNull: true
            },
            remote_sfp_power_out: {
              ...sanTabs.totals.sfp.remote_sfp_power_out,
              skipNull: true
            },
            sfp_temperature: {
              ...sanTabs.totals.sfp.sfp_temperature,
              skipNull: true
            },
            remote_sfp_temperature: {
              ...sanTabs.totals.sfp.remote_sfp_temperature,
              skipNull: true
            },
            sfp_voltage: {
              ...sanTabs.totals.sfp.sfp_voltage,
              skipNull: true
            },
            remote_sfp_voltage: {
              ...sanTabs.totals.sfp.remote_sfp_voltage,
              skipNull: true
            }
          }
        },
        cpuflashmemory: {
          label: "System",
          tabs: {}
        },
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
        //pcs_errors: this.tabs.single.pcs_errors.pcs_errors,
        //enc_out: this.tabs.single.enc_out.enc_out,
        //disc_c3: this.tabs.single.disc_c3.disc_c3,
        sanbrcd_errors: sanTabs.single.sanbrcd_errors.sanbrcd_errors,
        sfp_power: sanTabs.single.sfp_power.sfp_power,
        remote_sfp_power: sanTabs.single.remote_sfp_power.remote_sfp_power,
        sfp_temperature: sanTabs.single.sfp_temperature.sfp_temperature,
        sfp_voltage: sanTabs.single.sfp_voltage.sfp_voltage,
      },
      excluded: {
        alerting: ['sfp_power_in', 'sfp_power_out']
      }
    }
  }
};
