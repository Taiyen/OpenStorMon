import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from "../../Definitions";
import { Color } from "@const/color.constants";

export const commonVeeamJobMetrics = {
  jobs_avg_duration: {
    ...metricTypes.duration,
    label: 'AVG Duration',
    metric: 'jobs_avg_duration',
  },
  jobs_transferred: {
    ...metricTypes.transferred_bytes,
    metric: 'jobs_transferred',
    label: 'Transffered',
    longLabel: 'Transferred Data',
    color: Color.metric.write
  },
  // jobs_status: {
  //   ...metricTypes.jobs,
  //   unit: UNIT.jobs,
  //   metric: 'jobs_status',
  //   label: 'Status',
  //   longLabel: 'Job Status',
  //   color: Color.palette.green
  // },
  jobs_unknown: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_unknown',
    label: 'Unknown',
    longLabel: 'Status unknown',
    color: Color.palette.brown
  },
  // jobs_none: {
  //   ...metricTypes.jobs,
  //   unit: UNIT.jobs,
  //   metric: 'jobs_none',
  //   label: 'None',
  //   longLabel: 'Status none',
  //   color: Color.palette.black
  // },
  jobs_success: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_success',
    label: 'Success',
    longLabel: 'Status success',
    color: Color.palette.green
  },
  jobs_warning: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_warning',
    label: 'Warning',
    longLabel: 'Status warning',
    color: Color.palette.orange
  },
  jobs_fail: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_fail',
    label: 'Failed',
    longLabel: 'Status failed',
    color: Color.palette.red
  },
  jobs_active: {
    ...metricTypes.jobs,
    unit: UNIT.jobs,
    metric: 'jobs_active',
    label: 'Running',
    longLabel: 'Status running',
    color: Color.palette.blue
  },
};

export const veeam: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Veeam B&R',
  order: 4,
  subsystems: {
    device: {
      label: "Device",
      customLinks: true,
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['name', 'version', 'version_proxy', 'version_tape_servers'] }
          },
          capacity: true,
          healthStatus: true
        },
        graphs: [
          {
            label: "Backup Repository - Capacity Used %",
            partialMetrics: [{
              metric: 'capacity_used_percent',
              type: 'line'
            }],
            childSubsystem: ['backuprepositoryinfo', 'objectstorageinfo', 'scaleoutrepositoryinfo']
          },
          {
            label: "Job Activities",
            partialMetrics: [{
              metric: "jobs_success",
              color: Color.palette.blue,
              type: 'line',
              stacked: false,
              aggregate: 'sum'
            },
            {
              metric: "jobs_warning",
              color: Color.palette.orange,
              type: 'line',
              stacked: false,
              aggregate: 'sum'
            },
            {
              metric: "jobs_fail",
              color: Color.palette.red,
              type: 'line',
              stacked: false,
              aggregate: 'sum'
            },
            {
              metric: "jobs_active",
              color: Color.palette.green,
              type: 'line',
              stacked: false,
              aggregate: 'sum'
            }],
            childSubsystem: 'jobactivity'
          },
          {
            label: "Transferred Data",
            partialMetrics: [{
              metric: 'jobs_transferred',
              type: 'line',
              aggregate: 'sum',
              stacked: false,
              color: Color.palette.red
            }],
            childSubsystem: 'jobactivity'
          }
        ]
      },
      configuration: {
        name: {
          label: 'Name'
        },
        version: {
          label: 'Version'
        },
        version_proxy: {
          label: 'Version Proxy'
        },
        version_tape_servers: {
          label: 'Version Tape Servers'
        },
        isCloudConnect: {
          label: 'Cloud Connect'
        },
        intelligentDiagnosticsEnabled: {
          label: 'Diagnostics Enabled'
        },
        remediationActionsEnabled: {
          label: 'Remediation Actions'
        }
      },
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
          ...metricTypes.capacity,
        },
        capacity_used_percent: {
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Capacity Used Percent',
          ...metricTypes.percent,
        },
        jobs_transferred: {
          ...metricTypes.transferred_bytes,
          metric: 'jobs_transferred',
          label: 'Transferred',
          longLabel: 'Transferred data',
          color: Color.palette.blue
        },
        jobs_success: {
          ...metricTypes.jobs,
          metric: 'jobs_success',
          label: 'Success',
          longLabel: 'Jobs Success',
          color: Color.palette.green
        },
        jobs_fail: {
          ...metricTypes.jobs,
          metric: 'jobs_fail',
          label: 'Fail',
          longLabel: 'Jobs Fail',
          color: Color.palette.red
        },
        jobs_active: {
          ...metricTypes.jobs,
          metric: 'jobs_active',
          label: 'Active',
          longLabel: 'Jobs Active',
          color: Color.palette.blue
        },
        jobs_unknown: {
          ...metricTypes.jobs,
          metric: 'jobs_unknown',
          label: 'Unknown',
          longLabel: 'Jobs Unknown',
        },
        jobs_warning: {
          ...metricTypes.jobs,
          metric: 'jobs_warning',
          label: 'Warning',
          longLabel: 'Jobs Warning',
          color: Color.palette.orange
        }
      }
    },
    jobservertotals: {
      label: "Job Server Totals",
      metrics: {
        jobs_active: {
          ...metricTypes.jobs,
          metric: 'jobs_active',
          label: 'Running',
          longLabel: 'Jobs Running',
          color: Color.palette.blue
        },
        jobs_transferred: {
          ...metricTypes.transferred_bytes,
          metric: 'jobs_transferred',
          label: 'Transferred',
          longLabel: 'Jobs Transferred',
          color: Color.palette.blue
        }
      }
    },
    jobs: {
      label: "Jobs",
      metrics: {
        jobs_active: {
          ...metricTypes.jobs,
          metric: 'jobs_active',
          label: 'Running',
          longLabel: 'Jobs Running',
          color: Color.palette.blue
        }
      }
    },
    jobactivity: {
      label: "Job Activity",
      configuration: {
        jobs_names: {
          label: "Job names",
        },
      },
      metrics: {
        jobs_success: {
          ...metricTypes.jobs,
          metric: 'jobs_success',
          label: 'Success',
          longLabel: 'Jobs Success',
          color: Color.palette.green
        },
        jobs_fail: {
          ...metricTypes.jobs,
          metric: 'jobs_fail',
          label: 'Fail',
          longLabel: 'Jobs Fail',
          color: Color.palette.red
        },
        jobs_active: {
          ...metricTypes.jobs,
          metric: 'jobs_active',
          label: 'Active',
          longLabel: 'Jobs Active',
          color: Color.palette.blue
        },
        jobs_unknown: {
          ...metricTypes.jobs,
          metric: 'jobs_unknown',
          label: 'Unknown',
          longLabel: 'Jobs Unknown',
        },
        jobs_warning: {
          ...metricTypes.jobs,
          metric: 'jobs_warning',
          label: 'Warning',
          longLabel: 'Jobs Warning',
          color: Color.palette.orange
        },
        jobs_transferred: {
          ...metricTypes.transferred_bytes,
          metric: 'jobs_transferred',
          label: 'Transferred',
          longLabel: 'Jobs Transferred',
          color: Color.palette.blue
        },
      }
    },
    backuprepositoryinfo: {
      label: "Backup Repository Info",
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
          ...metricTypes.capacity,
        },
        capacity_used_percent: {
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Capacity Used Percent',
          ...metricTypes.percent,
        },
      }
    },
    objectstorageinfo: {
      label: "Object Storage Info",
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
          ...metricTypes.capacity,
        },
        capacity_used_percent: {
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Capacity Used Percent',
          ...metricTypes.percent,
        },
      }
    },
    scaleoutrepositoryinfo: {
      label: "Scale Out Repository Info",
      metrics: {
        capacity_total: {
          metric: 'capacity_total',
          label: 'Total',
          longLabel: 'Capacity Total',
          ...metricTypes.capacity,
        },
        capacity_free: {
          metric: 'capacity_free',
          label: 'Free',
          longLabel: 'Capacity Free',
          ...metricTypes.capacity,
        },
        capacity_used: {
          metric: 'capacity_used',
          label: 'Used',
          longLabel: 'Capacity Used',
          ...metricTypes.capacity,
        },
        capacity_used_percent: {
          metric: 'capacity_used_percent',
          label: 'Used',
          longLabel: 'Capacity Used Percent',
          ...metricTypes.percent,
        },
      }
    },
    vmbackupjob: {
      label: "VM Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    clouddirectorbackupjob: {
      label: "Cloud Director Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    vmreplicationjob: {
      label: "VM Replication Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    vmcopyjob: {
      label: "VM Copy Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    vmsnapshotonlyjob: {
      label: "VM Snapshot Only Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    backuptotapejob: {
      label: "Backup to Tape Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    filetotapejob: {
      label: "File to Tape Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    surebackupjob: {
      label: "Sure Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    agentbackupjob: {
      label: "Agent Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    applicationbackupjob: {
      label: "Application Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    transactionlogbackupjob: {
      label: "Transaction Log Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
    objectstoragebackupjob: {
      label: "Object Storage Backup Job",
      excludedTools: {
        reporter: {
          configuration: true
        }
      },
      metrics: {
        ...commonVeeamJobMetrics
      }
    },
  }
};
