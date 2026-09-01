import { CHART_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IMetrics, IOverviewDefinition, IStorageSubsystem, ITabsDefinitions, ITechnology, ITopology, ITopologyDefinition } from "../Classes";
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from "../Definitions";
import { Color } from "@const/color.constants";
import { MenuLink } from "@xormon/common/menuResponse.dto";

const defaultOverview: IOverviewDefinition = {
  sections: {
    configuration: {
      'System': { keys: ['model', 'version', 'serial', 'days_up', 'chassis_name', 'fabric_name'] },
      'Network': { keys: ['ip_address'] },
      'Ports': { keys: ['total_ports', 'available_ports', 'free_ports', 'unused_ports', 'licensed_ports'] },
    },
    healthStatus: true,
  },
  simpleGraphs: [
    { metric: 'data_in', label: 'Data In' },
    { metric: 'data_out', label: 'Data Out' },
    { metric: 'bb_credits', label: 'BBCredits' },
    { metric: 'total_errors', label: 'Total Errors' },
    { metric: 'cpu_system', label: 'CPU' },
    { metric: 'memory_used_percent', label: 'Memory' },
  ],
  performanceTable: {
    subsystem: 'sanport',
    metrics: ['data_in', 'data_out', 'utilization_in', 'utilization_out', 'sfp_power_in', 'sfp_power_out'],
  }
};

const defaultPortTopologies: ITopology = {
  'san-overview': {
    label: 'SAN All',
    subsystems: ['device']
  },
  'switch-storage': {
    label: 'SAN Switch - Storage',
    subsystems: ['device', 'sanport']
  },
  'server-switch-topology': {
    label: 'SAN Switch - Server',
    subsystems: ['device', 'sanport']
  },
  // 'vmware-esxi-topology': {
  //   label: 'ESXi - Switch',
  //   subsystems: ['device', 'sanport']
  // },
};

export class San {
  static label: string = "SAN";
  static order: number = 3;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static metrics: IMetrics = {
    data_in: {
      ...metricTypes.throughput,
      metric: 'data_in',
      label: 'Data in',
      customGroupLabel: 'Data in [B]'
    },
    data_out: {
      ...metricTypes.throughput,
      metric: 'data_out',
      label: 'Data out',
      customGroupLabel: 'Data out [B]'
    },
    bits_data_in: {
      ...metricTypes.throughput_lan,
      metric: 'bits_data_in',
      label: 'Data in',
      customGroupLabel: 'Data in [b]'
    },
    bits_data_out: {
      ...metricTypes.throughput_lan,
      metric: 'bits_data_out',
      label: 'Data out',
      customGroupLabel: 'Data out [b]'
    },
    utilization_in: {
      ...metricTypes.percent,
      metric: 'utilization_in',
      label: 'Data in',
      customGroupLabel: 'Data in [%]',
    },
    utilization_out: {
      ...metricTypes.percent,
      metric: 'utilization_out',
      label: 'Data out',
      customGroupLabel: 'Data out [%]',
    },
    frames_in: {
      ...metricTypes.frames_per_second,
      metric: 'frames_in',
      label: 'Frames in',
    },
    frames_out: {
      ...metricTypes.frames_per_second,
      metric: 'frames_out',
      label: 'Frames out',
    },
    bb_credits: {
      ...metricTypes.bb_credits,
      metric: 'bb_credits',
      label: 'BBCredits',
    },
    crc_errors: {
      metric: 'crc_errors',
      label: 'CRC errors',
      unit: UNIT.crc_errors,
      shortcut: SHORTCUT.crc_errors,
      defaultPrecision: 2,
    },
    link_fail: {
      metric: 'link_fail',
      label: 'Link Failures',
      unit: UNIT.link_fail,
      shortcut: SHORTCUT.link_fail,
      defaultPrecision: 2,
    },
    loss_sync: {
      metric: 'loss_sync',
      label: 'Synchronization Loss',
      unit: UNIT.loss_sync,
      shortcut: SHORTCUT.loss_sync,
      defaultPrecision: 2,
    },
    pcs_errors: {
      metric: 'pcs_errors',
      label: 'PCS Errors',
      unit: UNIT.pcs_errors,
      shortcut: SHORTCUT.pcs_errors,
      defaultPrecision: 2,
    },
    enc_out: {
      metric: 'enc_out',
      label: 'Encoding Errors',
      unit: UNIT.enc_out,
      shortcut: SHORTCUT.enc_out,
      defaultPrecision: 2,
    },
    disc_c3: {
      metric: 'disc_c3',
      label: 'Disc C3 Frames',
      unit: UNIT.disc_c3,
      shortcut: SHORTCUT.disc_c3,
      defaultPrecision: 2,
    },
    sfp_power_out: {
      ...metricTypes.sfp_power,
      metric: 'sfp_power_out',
      label: 'SFP Power out',
    },
    sfp_power_in: {
      ...metricTypes.sfp_power,
      metric: 'sfp_power_in',
      label: 'SFP Power in',
    },
    remote_sfp_power_out: {
      ...metricTypes.sfp_power,
      metric: 'remote_sfp_power_out',
      label: 'Remote SFP Power out',
    },
    remote_sfp_power_in: {
      ...metricTypes.sfp_power,
      metric: 'remote_sfp_power_in',
      label: 'Remote SFP Power in',
    },
    sfp_temperature: {
      ...metricTypes.temperature,
      metric: 'sfp_temperature',
      label: 'SFP Temperature',
    },
    remote_sfp_temperature: {
      ...metricTypes.temperature,
      metric: 'remote_sfp_temperature',
      label: 'Remote SFP Temperature',
    },
    sfp_voltage: {
      ...metricTypes.voltage,
      metric: 'sfp_voltage',
      label: 'SFP Voltage',
    },
    remote_sfp_voltage: {
      ...metricTypes.voltage,
      metric: 'remote_sfp_voltage',
      label: 'Remote SFP Voltage',
    },
    cpu_system: {
      ...metricTypes.percent,
      metric: 'cpu_system',
      label: 'CPU Usage',
    },
    memory_used: {
      ...metricTypes.memory,
      metric: 'memory_used',
      label: 'Memory Usage',
    },
    memory_used_percent: {
      ...metricTypes.percent,
      metric: 'memory_used_percent',
      label: 'Memory Usage',
    },
    flash_memory_used_percent: {
      ...metricTypes.percent,
      metric: 'flash_memory_used_percent',
      label: 'Flash Memory Usage',
    },
    total_errors: {
      metric: 'total_errors',
      label: 'Total errors',
      unit: UNIT.total_errors,
      shortcut: SHORTCUT.total_errors,
      defaultPrecision: 2,
    },
  };

  static tabs: ITabsDefinitions = {
    totals: {
      data: {
        data_in: {
          label: 'In [B]',
          metrics: [
            {
              ...this.metrics.data_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        data_out: {
          label: 'Out [B]',
          metrics: [
            {
              ...this.metrics.data_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        bits_data_in: {
          label: 'In [b]',
          metrics: [
            {
              ...this.metrics.bits_data_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        bits_data_out: {
          label: 'Out [b]',
          metrics: [
            {
              ...this.metrics.bits_data_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        utilization_in: {
          label: 'In [%]',
          metrics: [
            {
              ...this.metrics.utilization_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        utilization_out: {
          label: 'Out [%]',
          metrics: [
            {
              ...this.metrics.utilization_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_power_in: {
          label: 'SFP Power in',
          metrics: [
            {
              ...this.metrics.sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_power_out: {
          label: 'SFP Power out',
          metrics: [
            {
              ...this.metrics.sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
      },
      cpumemory: {
        cpu_system: {
          label: 'CPU',
          metrics: [{
            ...this.metrics.cpu_system,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        },
        memory_used: {
          label: 'Memory',
          metrics: [{
            ...this.metrics.memory_used,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        },
        memory_used_percent: {
          label: 'Memory %',
          metrics: [{
            ...this.metrics.memory_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        },
        flash_memory_used_percent: {
          label: 'Flash Memory',
          metrics: [{
            ...this.metrics.flash_memory_used_percent,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
          }]
        }
      },
      frames: {
        frames_in: {
          label: 'In',
          metrics: [
            {
              ...this.metrics.frames_in,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        frames_out: {
          label: 'Out',
          metrics: [
            {
              ...this.metrics.frames_out,
              type: CHART_TYPE.area,
              stacked: true,
              order: 0,
            },
          ],
        },
        bb_credits: {
          label: 'BBCredits',
          metrics: [
            {
              ...this.metrics.bb_credits,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              unitLabel: "Missing credits in % of time", // KZ: workaround for changing Y axis for whole graph
            },
          ],
        },
        total_errors: {
          label: 'Total errors',
          metrics: [
            {
              ...this.metrics.total_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        crc_errors: {
          label: 'CRC errors',
          metrics: [
            {
              ...this.metrics.crc_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        link_fail: {
          label: 'Link fail',
          metrics: [
            {
              ...this.metrics.link_fail,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        loss_sync: {
          label: 'Loss sync',
          metrics: [
            {
              ...this.metrics.loss_sync,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        pcs_errors: {
          label: 'PCS errors',
          metrics: [
            {
              ...this.metrics.pcs_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        enc_out: {
          label: 'Enc out',
          metrics: [
            {
              ...this.metrics.enc_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        disc_c3: {
          label: 'Disc C3 frames',
          metrics: [
            {
              ...this.metrics.disc_c3,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
      },
      sfp: {
        sfp_power_in: {
          label: 'Power in',
          metrics: [
            {
              ...this.metrics.sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_power_out: {
          label: 'Power out',
          metrics: [
            {
              ...this.metrics.sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        remote_sfp_power_in: {
          label: 'Remote Power in',
          metrics: [
            {
              ...this.metrics.remote_sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        remote_sfp_power_out: {
          label: 'Remote Power out',
          metrics: [
            {
              ...this.metrics.remote_sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_temperature: {
          label: 'Temperature',
          metrics: [
            {
              ...this.metrics.sfp_temperature,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        remote_sfp_temperature: {
          label: 'Remote Temperature',
          metrics: [
            {
              ...this.metrics.remote_sfp_temperature,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        sfp_voltage: {
          label: 'Voltage',
          metrics: [
            {
              ...this.metrics.sfp_voltage,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
        remote_sfp_voltage: {
          label: 'Remote Voltage',
          metrics: [
            {
              ...this.metrics.remote_sfp_voltage,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
            },
          ],
        },
      }
    },
    single: {
      data: {
        data: {
          label: 'Data [B]',
          metrics: [
            {
              ...this.metrics.data_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.data_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        bits_data: {
          label: 'Data [b]',
          metrics: [
            {
              ...this.metrics.bits_data_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.bits_data_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        },
        utilization: {
          label: 'Data [%]',
          metrics: [
            {
              ...this.metrics.utilization_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.utilization_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        }
      },
      frames: {
        frames: {
          label: 'Frame',
          metrics: [
            {
              ...this.metrics.frames_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read
            },
            {
              ...this.metrics.frames_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 1,
              color: Color.metric.write
            }
          ],
        }
      },
      bb_credits: {
        bb_credits: {
          label: 'BBCredits',
          metrics: [
            {
              ...this.metrics.bb_credits,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.metric.read,
              unitLabel: "Missing credits in % of time", // KZ: workaround for changing Y axis for whole graph
            },
          ],
        }
      },
      total_errors: {
        total_errors: {
          label: 'Total errors',
          metrics: [
            {
              ...this.metrics.total_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
          ],
        }
      },
      crc_errors: {
        crc_errors: {
          label: 'CRC errors',
          metrics: [
            {
              ...this.metrics.crc_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
          ],
        }
      },
      link_fail: {
        link_fail: {
          label: 'Link fail',
          metrics: [
            {
              ...this.metrics.link_fail,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
          ],
        }
      },
      loss_sync: {
        loss_sync: {
          label: 'Loss sync',
          metrics: [
            {
              ...this.metrics.loss_sync,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.greenDark
            },
          ],
        }
      },
      pcs_errors: {
        pcs_errors: {
          label: 'PCS errors',
          metrics: [
            {
              ...this.metrics.pcs_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.brownDark
            },
          ],
        }
      },
      enc_out: {
        enc_out: {
          label: 'Enc out',
          metrics: [
            {
              ...this.metrics.enc_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.orangeDark
            },
          ],
        }
      },
      disc_c3: {
        disc_c3: {
          label: 'Disc C3 frames',
          metrics: [
            {
              ...this.metrics.disc_c3,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.purpleDark
            },
          ],
        }
      },
      sanbrcd_errors: {
        sanbrcd_errors: {
          label: 'Errors',
          metrics: [
            // KZ: BB Credits is a perf stat
            //{
            //  ...this.metrics.bb_credits,
            //  type: CHART_TYPE.line,
            //  stacked: false,
            //  order: 0,
            //},
            {
              ...this.metrics.crc_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              unitLabel: "Errors", // KZ: workaround for changing Y axis for whole graph
              color: Color.palette.redDark
            },
            {
              ...this.metrics.link_fail,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
            {
              ...this.metrics.loss_sync,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.greenDark
            },
            {
              ...this.metrics.pcs_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.orangeDark
            },
            {
              ...this.metrics.enc_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.brownDark
            },
            {
              ...this.metrics.disc_c3,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.yellowDark
            },
          ],
        },
      },
      sancisco_errors: {
        sancisco_errors: {
          label: 'Errors',
          metrics: [
            // KZ: BB Credits is a perf stat
            //{
            //  ...this.metrics.bb_credits,
            //  type: CHART_TYPE.line,
            //  stacked: false,
            //  order: 0,
            //},
            {
              ...this.metrics.crc_errors,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              unitLabel: "Errors", // KZ: workaround for changing Y axis for whole graph
              color: Color.palette.redDark
            },
            {
              ...this.metrics.link_fail,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
            {
              ...this.metrics.loss_sync,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.greenDark
            },
          ],
        },
      },
      sfp_power: {
        sfp_power: {
          label: 'SFP Power',
          metrics: [
            {
              ...this.metrics.sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
            {
              ...this.metrics.sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
          ],
        }
      },
      remote_sfp_power: {
        remote_sfp_power: {
          label: 'Remote SFP Power',
          metrics: [
            {
              ...this.metrics.remote_sfp_power_in,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
            {
              ...this.metrics.remote_sfp_power_out,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
          ],
        }
      },
      sfp_temperature: {
        sfp_temperature: {
          label: 'SFP Temperature',
          metrics: [
            {
              ...this.metrics.sfp_temperature,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
            {
              ...this.metrics.remote_sfp_temperature,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
          ],
        }
      },
      sfp_voltage: {
        sfp_voltage: {
          label: 'SFP Voltage',
          metrics: [
            {
              ...this.metrics.sfp_voltage,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.redDark
            },
            {
              ...this.metrics.remote_sfp_voltage,
              type: CHART_TYPE.line,
              stacked: false,
              order: 0,
              color: Color.palette.blueDark
            },
          ],
        }
      },
    }
  };

  static topology: ITopologyDefinition = {
    isRootLevel: true,
    menuItem: new MenuLink('SAN', 'san/santopology', 'santopology'),
    topologies: {
      ...defaultPortTopologies
    },
  };

  static technology: ITechnology<IStorageSubsystem> = {
    sanbrcd: {
      label: 'SAN Brocade',
      status: {
        explicit: 'device',
        //calculated: ['sanport'], // will have to be discussed
      },
      subsystems: {
        device: {
          label: "Device",
          healthStatus: true,
          customLinks: true,
          aliases: true,
          pingable: true,
          overview: defaultOverview,
          totals: {},
          single: {},
          metrics: {
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            frames_in: this.metrics.frames_in,
            frames_out: this.metrics.frames_out,
            bb_credits: this.metrics.bb_credits,
            total_errors: this.metrics.total_errors,
            crc_errors: this.metrics.crc_errors,
            pcs_errors: this.metrics.pcs_errors,
            enc_out: this.metrics.enc_out,
            disc_c3: this.metrics.disc_c3,
            link_fail: this.metrics.link_fail,
            loss_sync: this.metrics.loss_sync,
            cpu_system: this.metrics.cpu_system,
            memory_used_percent: this.metrics.memory_used_percent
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
              detection: true,
            },
            available_ports: {
              label: 'Available ports',
              detection: true
            },
            //isl_ports: {
            //  label: 'ISL ports',
            //},
            free_ports: {
              label: 'Free ports',
              detection: true
            },
            unused_ports: {
              label: 'Unused ports',
              detection: true
            },
          }
        },
        sanport: {
          label: "SAN Port",
          aliases: true,
          customLinks: true,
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
          },
          totals: {
            data: {
              label: "Data",
              tabs: {
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
                sfp_power_in: this.tabs.totals.data.sfp_power_in,
                sfp_power_out: this.tabs.totals.data.sfp_power_out,
              }
            },
            frames: {
              label: "Frame",
              tabs: {
                frames_in: this.tabs.totals.frames.frames_in,
                frames_out: this.tabs.totals.frames.frames_out,
                bb_credits: this.tabs.totals.frames.bb_credits,
                crc_errors: this.tabs.totals.frames.crc_errors,
                link_fail: this.tabs.totals.frames.link_fail,
                loss_sync: this.tabs.totals.frames.loss_sync,
                pcs_errors: this.tabs.totals.frames.pcs_errors,
                enc_out: this.tabs.totals.frames.enc_out,
                disc_c3: this.tabs.totals.frames.disc_c3,
              }
            },
            cpumemory: {
              label: "System",
              tabs: {}
            },
          },
          single: {
            data: this.tabs.single.data.data,
            bits_data: this.tabs.single.data.bits_data,
            utilization: this.tabs.single.data.utilization,
            frames: this.tabs.single.frames.frames,
            bb_credits: this.tabs.single.bb_credits.bb_credits,
            //crc_errors: this.tabs.single.crc_errors.crc_errors,
            //link_fail: this.tabs.single.link_fail.link_fail,
            //loss_sync: this.tabs.single.loss_sync.loss_sync,
            //pcs_errors: this.tabs.single.pcs_errors.pcs_errors,
            //enc_out: this.tabs.single.enc_out.enc_out,
            //disc_c3: this.tabs.single.disc_c3.disc_c3,
            sanbrcd_errors: this.tabs.single.sanbrcd_errors.sanbrcd_errors,
            sfp_power: this.tabs.single.sfp_power.sfp_power,
          },
          excluded: {
            alerting: ['sfp_power_in', 'sfp_power_out']
          }
        }
      },

    },
    sanbrcdrestapi: {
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
          overview: defaultOverview,
          totals: {},
          single: {},
          metrics: {
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            frames_in: this.metrics.frames_in,
            frames_out: this.metrics.frames_out,
            bb_credits: this.metrics.bb_credits,
            total_errors: this.metrics.total_errors,
            crc_errors: this.metrics.crc_errors,
            pcs_errors: this.metrics.pcs_errors,
            enc_out: this.metrics.enc_out,
            disc_c3: this.metrics.disc_c3,
            link_fail: this.metrics.link_fail,
            loss_sync: this.metrics.loss_sync,
            cpu_system: this.metrics.cpu_system,
            memory_used: this.metrics.memory_used,
            memory_used_percent: this.metrics.memory_used_percent,
            flash_memory_used_percent: this.metrics.flash_memory_used_percent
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
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            frames: {
              label: "Frame",
              tabs: {
                frames_in: this.tabs.totals.frames.frames_in,
                frames_out: this.tabs.totals.frames.frames_out,
                bb_credits: this.tabs.totals.frames.bb_credits,
                crc_errors: this.tabs.totals.frames.crc_errors,
                link_fail: this.tabs.totals.frames.link_fail,
                loss_sync: this.tabs.totals.frames.loss_sync,
                pcs_errors: this.tabs.totals.frames.pcs_errors,
                enc_out: this.tabs.totals.frames.enc_out,
                disc_c3: this.tabs.totals.frames.disc_c3,
                //sfp_power_in: this.tabs.totals.frames.sfp_power_in,
                //sfp_power_out: this.tabs.totals.frames.sfp_power_out,
              }
            },
            sfp: {
              label: "SFP",
              tabs: {
                sfp_power_in: {
                  ...this.tabs.totals.sfp.sfp_power_in,
                  skipNull: true
                },
                sfp_power_out: {
                  ...this.tabs.totals.sfp.sfp_power_out,
                  skipNull: true
                },
                remote_sfp_power_in: {
                  ...this.tabs.totals.sfp.remote_sfp_power_in,
                  skipNull: true
                },
                remote_sfp_power_out: {
                  ...this.tabs.totals.sfp.remote_sfp_power_out,
                  skipNull: true
                },
                sfp_temperature: {
                  ...this.tabs.totals.sfp.sfp_temperature,
                  skipNull: true
                },
                remote_sfp_temperature: {
                  ...this.tabs.totals.sfp.remote_sfp_temperature,
                  skipNull: true
                },
                sfp_voltage: {
                  ...this.tabs.totals.sfp.sfp_voltage,
                  skipNull: true
                },
                remote_sfp_voltage: {
                  ...this.tabs.totals.sfp.remote_sfp_voltage,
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
            data: this.tabs.single.data.data,
            bits_data: this.tabs.single.data.bits_data,
            utilization: this.tabs.single.data.utilization,
            frames: this.tabs.single.frames.frames,
            bb_credits: this.tabs.single.bb_credits.bb_credits,
            //crc_errors: this.tabs.single.crc_errors.crc_errors,
            //link_fail: this.tabs.single.link_fail.link_fail,
            //loss_sync: this.tabs.single.loss_sync.loss_sync,
            //pcs_errors: this.tabs.single.pcs_errors.pcs_errors,
            //enc_out: this.tabs.single.enc_out.enc_out,
            //disc_c3: this.tabs.single.disc_c3.disc_c3,
            sanbrcd_errors: this.tabs.single.sanbrcd_errors.sanbrcd_errors,
            sfp_power: this.tabs.single.sfp_power.sfp_power,
            remote_sfp_power: this.tabs.single.remote_sfp_power.remote_sfp_power,
            sfp_temperature: this.tabs.single.sfp_temperature.sfp_temperature,
            sfp_voltage: this.tabs.single.sfp_voltage.sfp_voltage,
          },
          excluded: {
            alerting: ['sfp_power_in', 'sfp_power_out']
          }
        }
      }
    },
    sancisco: {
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
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            frames_in: this.metrics.frames_in,
            frames_out: this.metrics.frames_out,
            bb_credits: this.metrics.bb_credits,
            total_errors: this.metrics.total_errors,
            crc_errors: this.metrics.crc_errors,
            link_fail: this.metrics.link_fail,
            loss_sync: this.metrics.loss_sync,
            cpu_system: this.metrics.cpu_system,
            memory_used_percent: this.metrics.memory_used_percent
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
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
              }
            },
            frames: {
              label: "Frame",
              tabs: {
                frames_in: this.tabs.totals.frames.frames_in,
                frames_out: this.tabs.totals.frames.frames_out,
                bb_credits: this.tabs.totals.frames.bb_credits,
                crc_errors: this.tabs.totals.frames.crc_errors,
                link_fail: this.tabs.totals.frames.link_fail,
                loss_sync: this.tabs.totals.frames.loss_sync,
              }
            },
            cpumemory: {
              label: "System",
              tabs: {}
            }
          },
          single: {
            data: this.tabs.single.data.data,
            bits_data: this.tabs.single.data.bits_data,
            utilization: this.tabs.single.data.utilization,
            frames: this.tabs.single.frames.frames,
            bb_credits: this.tabs.single.bb_credits.bb_credits,
            //crc_errors: this.tabs.single.crc_errors.crc_errors,
            //link_fail: this.tabs.single.link_fail.link_fail,
            //loss_sync: this.tabs.single.loss_sync.loss_sync,
            sancisco_errors: this.tabs.single.sancisco_errors.sancisco_errors,
          },
        }
      }
    },
    sannav: {
      label: 'Brocade SANnav',
      subsystems: {
        device: {
          label: "Device",
          healthStatus: true,
          aliases: true,
          pingable: true,
          totals: {},
          single: {},
          overview: defaultOverview,
          metrics: {
            data_in: this.metrics.data_in,
            data_out: this.metrics.data_out,
            bits_data_in: this.metrics.bits_data_in,
            bits_data_out: this.metrics.bits_data_out,
            //frames_in: this.metrics.frames_in,
            //frames_out: this.metrics.frames_out,
            bb_credits: this.metrics.bb_credits,
            total_errors: this.metrics.total_errors,
            crc_errors: this.metrics.crc_errors,
            pcs_errors: this.metrics.pcs_errors,
            enc_out: this.metrics.enc_out,
            disc_c3: this.metrics.disc_c3,
            link_fail: this.metrics.link_fail,
            loss_sync: this.metrics.loss_sync,
            cpu_system: this.metrics.cpu_system,
            memory_used_percent: this.metrics.memory_used_percent
          },
          configuration: {
            chassis_name: {
              label: 'Chassis Name',
            },
            fabric_name: {
              label: 'Fabric Name',
            },
            domain_id: {
              label: 'Domain ID',
              type: 'string'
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
              type: 'string'
            },
            available_ports: {
              label: 'Available ports',
              wrappedLabel: 'Available\nports',
              type: 'string',
              detection: true
            },
            isl_ports: {
              label: 'ISL ports',
              wrappedLabel: 'ISL\nports',
              type: 'string',
              detection: true
            },
            free_ports: {
              label: 'Free ports',
              wrappedLabel: 'Free\nports',
              type: 'string',
              detection: true
            },
            unused_ports: {
              label: 'Unused ports',
              wrappedLabel: 'Unused\nports',
              type: 'string',
              detection: true
            },
            licensed_ports: {
              label: 'Licensed ports',
              wrappedLabel: 'Licensed\nports',
              type: 'string',
              detection: true
            },
          },
        },
        sanport: {
          label: "SAN Port",
          aliases: true,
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
            isl: {
              label: 'ISL',
            },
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
              label: 'Licensed',
              detection: true
            },
            zone_alias: {
              label: 'Zone',
            },
            target_port: {
              label: 'Target Port',
            },
          },
          totals: {
            data: {
              label: "Data",
              tabs: {
                data_in: this.tabs.totals.data.data_in,
                data_out: this.tabs.totals.data.data_out,
                bits_data_in: this.tabs.totals.data.bits_data_in,
                bits_data_out: this.tabs.totals.data.bits_data_out,
                utilization_in: this.tabs.totals.data.utilization_in,
                utilization_out: this.tabs.totals.data.utilization_out,
                bb_credits: this.tabs.totals.frames.bb_credits,
                crc_errors: this.tabs.totals.frames.crc_errors,
                link_fail: this.tabs.totals.frames.link_fail,
                loss_sync: this.tabs.totals.frames.loss_sync,
                pcs_errors: this.tabs.totals.frames.pcs_errors,
                enc_out: this.tabs.totals.frames.enc_out,
                disc_c3: this.tabs.totals.frames.disc_c3,
                sfp_power_in: this.tabs.totals.data.sfp_power_in,
                sfp_power_out: this.tabs.totals.data.sfp_power_out,
              }
            },
            //frames: {
            //  label: "Frame",
            //  tabs: {
            //    frames_in: this.tabs.totals.frames.frames_in,
            //    frames_out: this.tabs.totals.frames.frames_out,
            //  }
            //},
            cpumemory: {
              label: "System",
              tabs: {}
            },
          },
          single: {
            data: this.tabs.single.data.data,
            bits_data: this.tabs.single.data.bits_data,
            utilization: this.tabs.single.data.utilization,
            //frames: this.tabs.single.frames.frames,
            bb_credits: this.tabs.single.bb_credits.bb_credits,
            //crc_errors: this.tabs.single.crc_errors.crc_errors,
            //link_fail: this.tabs.single.link_fail.link_fail,
            //loss_sync: this.tabs.single.loss_sync.loss_sync,
            //pcs_errors: this.tabs.single.pcs_errors.pcs_errors,
            //enc_out: this.tabs.single.enc_out.enc_out,
            //disc_c3: this.tabs.single.disc_c3.disc_c3,
            sanbrcd_errors: this.tabs.single.sanbrcd_errors.sanbrcd_errors,
            sfp_power: this.tabs.single.sfp_power.sfp_power,
          },
          excluded: {
            alerting: ['sfp_power_in', 'sfp_power_out']
          }
        }
      }
    },
  };
}
