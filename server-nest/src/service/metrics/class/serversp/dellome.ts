import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { serverspRedfishSubsystems } from './common/shared';

export const dellome: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Dell OpenManage',
  status: {
    explicit: "mgmt",
    calculated: ["chassis", "system", "manager"],
  },
  order: 3,
  subsystems: (() => {
    const ret = JSON.parse(JSON.stringify(serverspRedfishSubsystems));
    const notCollected = new Set([
      "cpu",
      "io",
      "mem",
      "sys",
      "average_power_output_watts",
      "max_power_output_watts",
    ]);
    const drawsNothing = (graph) => {
      const metrics = graph.partialMetrics
        ? graph.partialMetrics.map((m) => m.metric)
        : graph.fullMetrics
          ? graph.fullMetrics.map((m) => m.metric)
          : graph.metric
            ? [graph.metric]
            : [];
      return (metrics.length > 0) && metrics.every((m) => notCollected.has(m));
    };
    ret.device.overview.graphs = ret.device.overview.graphs.filter((x) => !drawsNothing(x));
    ret.chassis.overview.simpleGraphs = ret.chassis.overview.simpleGraphs.filter((x) => !drawsNothing(x));
    ret.chassis.overview.graphs = ret.chassis.overview.graphs.filter((x) => !drawsNothing(x));
    delete ret.chassis.metrics.max_consumed_watts;
    ret.chassis.metrics.average_consumed_watts.label = 'Consumption';
    ret.chassis.metrics.average_consumed_watts.longLabel = 'Power Consumption';
    ret.manager.configuration.mac_address = { label: 'MAC Address' };
    ret.device.configuration.mac_address = { label: 'MAC Address' };
    ret.device.configuration.host.label = 'Dell OpenManage';
    ret.device.overview.sections.configuration["Service Processor"].keys = [
      "ip_address",
      "host",
      "model",
      "serialnumber",
      "processorfamily",
      "processorcount",
      "biosversion",
      "sku",
      "totalsystemmemory",
      "license",
      "firmware",
      "mac_address",
    ];
    delete ret.chassis.overview.sections.configuration["Service Processor"];
    delete ret.powersupply.metrics;
    delete ret.powersupply.excluded;
    ret.powersupply.excludedTools = { alerting: true };
    ret.powersupply.configuration = {
      model: { label: 'Model' },
      serialnumber: { label: 'Serial Number' },
      powercapacitywatts: {
        ...metricTypes.power,
        label: 'Power Capacity',
      },
      lineinputvoltage: {
        ...metricTypes.voltage,
        label: 'Input Voltage',
        decimal: 0,
      },
      redundancystate: { label: 'Redundancy State' },
      firmware: { label: 'Firmware' },
    };
    return ret;
  })(),
};
