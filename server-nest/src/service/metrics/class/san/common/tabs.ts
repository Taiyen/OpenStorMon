import { CHART_TYPE } from "@const/pageResponse.constants";
import { ITabsDefinitions } from "@metrics/Classes";
import { Color } from "@const/color.constants";
import { sanMetrics } from './metrics';

export const sanTabs: ITabsDefinitions = {
  totals: {
    data: {
      data_in: {
        label: 'In [B]',
        metrics: [
          {
            ...sanMetrics.data_in,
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
            ...sanMetrics.data_out,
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
            ...sanMetrics.bits_data_in,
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
            ...sanMetrics.bits_data_out,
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
            ...sanMetrics.utilization_in,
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
            ...sanMetrics.utilization_out,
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
            ...sanMetrics.sfp_power_in,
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
            ...sanMetrics.sfp_power_out,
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
          ...sanMetrics.cpu_system,
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        }]
      },
      memory_used: {
        label: 'Memory',
        metrics: [{
          ...sanMetrics.memory_used,
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        }]
      },
      memory_used_percent: {
        label: 'Memory %',
        metrics: [{
          ...sanMetrics.memory_used_percent,
          type: CHART_TYPE.line,
          stacked: false,
          order: 0,
        }]
      },
      flash_memory_used_percent: {
        label: 'Flash Memory',
        metrics: [{
          ...sanMetrics.flash_memory_used_percent,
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
            ...sanMetrics.frames_in,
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
            ...sanMetrics.frames_out,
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
            ...sanMetrics.bb_credits,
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
            ...sanMetrics.total_errors,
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
            ...sanMetrics.crc_errors,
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
            ...sanMetrics.link_fail,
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
            ...sanMetrics.loss_sync,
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
            ...sanMetrics.pcs_errors,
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
            ...sanMetrics.enc_out,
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
            ...sanMetrics.disc_c3,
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
            ...sanMetrics.sfp_power_in,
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
            ...sanMetrics.sfp_power_out,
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
            ...sanMetrics.remote_sfp_power_in,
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
            ...sanMetrics.remote_sfp_power_out,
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
            ...sanMetrics.sfp_temperature,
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
            ...sanMetrics.remote_sfp_temperature,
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
            ...sanMetrics.sfp_voltage,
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
            ...sanMetrics.remote_sfp_voltage,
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
            ...sanMetrics.data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...sanMetrics.data_out,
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
            ...sanMetrics.bits_data_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...sanMetrics.bits_data_out,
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
            ...sanMetrics.utilization_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...sanMetrics.utilization_out,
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
            ...sanMetrics.frames_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.metric.read
          },
          {
            ...sanMetrics.frames_out,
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
            ...sanMetrics.bb_credits,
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
            ...sanMetrics.total_errors,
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
            ...sanMetrics.crc_errors,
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
            ...sanMetrics.link_fail,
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
            ...sanMetrics.loss_sync,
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
            ...sanMetrics.pcs_errors,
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
            ...sanMetrics.enc_out,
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
            ...sanMetrics.disc_c3,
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
            ...sanMetrics.crc_errors,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            unitLabel: "Errors", // KZ: workaround for changing Y axis for whole graph
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.link_fail,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.blueDark
          },
          {
            ...sanMetrics.loss_sync,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.greenDark
          },
          {
            ...sanMetrics.pcs_errors,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.orangeDark
          },
          {
            ...sanMetrics.enc_out,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.brownDark
          },
          {
            ...sanMetrics.disc_c3,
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
            ...sanMetrics.crc_errors,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            unitLabel: "Errors", // KZ: workaround for changing Y axis for whole graph
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.link_fail,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.blueDark
          },
          {
            ...sanMetrics.loss_sync,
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
            ...sanMetrics.sfp_power_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.sfp_power_out,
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
            ...sanMetrics.remote_sfp_power_in,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.remote_sfp_power_out,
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
            ...sanMetrics.sfp_temperature,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.remote_sfp_temperature,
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
            ...sanMetrics.sfp_voltage,
            type: CHART_TYPE.line,
            stacked: false,
            order: 0,
            color: Color.palette.redDark
          },
          {
            ...sanMetrics.remote_sfp_voltage,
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
