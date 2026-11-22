import { METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";
import { MetricWithDefault, MPDefault, TabFactory } from "../../TabFactory";

export type StandardCapacityTabOptions = {
  label: string;
  setAggregated?: boolean;
  tabTitle?: string;
  freeMetric?: string;
  freeLabel?: string;
  subtab?: {
    parentTitle: string;
    tabId: string;
    title: string;
  };
};
/** Group pages must request sum explicitly; setAggregated only groups series. */
export function addStandardCapacityTab(tabFactory: TabFactory, options: StandardCapacityTabOptions): void {
  const { label, setAggregated = false, tabTitle = "Capacity", freeMetric = "capacity_free", freeLabel = "Free", subtab } = options;
  const aggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const metrics = [
    {
      metric: "capacity_used",
      color: Color.metric.usedArea,
      default: MPDefault.AREA_STACKED,
      label: "Used",
      aggregate,
      order: 0,
    },
    {
      metric: freeMetric,
      color: Color.metric.freeArea,
      default: MPDefault.AREA_STACKED,
      label: freeLabel,
      aggregate,
      order: 1,
    },
    {
      metric: "capacity_total",
      color: Color.palette.black,
      default: MPDefault.LINE,
      label: "Total",
      aggregate,
      order: 2,
    },
  ];
  const tabOptions = { label, setAggregated };

  if (subtab) {
    tabFactory.addSubtab(subtab.parentTitle, subtab.tabId, subtab.title, metrics, tabOptions);
  } else {
    tabFactory.addTab(tabTitle, metrics, tabOptions);
  }
}
/**
 * Capacity is derived from the Virtual Tapes assigned to each logical
 * library.  It is intentionally separate from configuration: a capacity
 * graph belongs to the metrics UI and can be compared across libraries.
 */
export function addLogicalLibraryCapacityTab(tabFactory: TabFactory, setAggregated = false): void {
  addStandardCapacityTab(tabFactory, {
    label: setAggregated ? "Logical Libraries Capacity" : "Logical Library Capacity",
    setAggregated,
    subtab: setAggregated ? { parentTitle: "Capacity", tabId: "vtl-logical-capacity-history", title: "History" } : undefined,
  });
}
export function addVirtualTapeCapacityTab(tabFactory: TabFactory, setAggregated = false): void {
  addStandardCapacityTab(tabFactory, {
    label: setAggregated ? "Virtual Tapes Capacity" : "Virtual Tape Capacity",
    setAggregated,
    subtab: setAggregated ? { parentTitle: "Capacity", tabId: "vtl-virtual-tape-capacity-history", title: "History" } : undefined,
  });
}
export function addPoolCapacityTabs(tabFactory: TabFactory, setAggregated = false): void {
  const sumAggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const itemAggregate = setAggregated ? METRIC_AGGREGATE.items : undefined;
  const scopeLabel = setAggregated ? "Virtual Tape Pools" : "Virtual Tape Pool";
  addStandardCapacityTab(tabFactory, {
    label: `${scopeLabel} Capacity`,
    setAggregated,
    subtab: setAggregated ? { parentTitle: "Capacity", tabId: "vtl-pool-capacity-history", title: "History" } : undefined,
  });
  const preallocatedMetric = {
    metric: "capacity_preallocated",
    default: MPDefault.LINE,
    aggregate: sumAggregate,
  };
  const capacityOptions = { label: `${scopeLabel} Capacity`, setAggregated };
  if (setAggregated) {
    tabFactory.addSubtab("Capacity", "vtl-pool-capacity-preallocated", "Preallocated", preallocatedMetric, capacityOptions);
  } else {
    tabFactory.addTab("Preallocated", preallocatedMetric, capacityOptions);
  }
  // A sum or average of individual pool percentages would be misleading, so
  // an aggregated group retains one series per pool.
  const usedPercentMetric = { metric: "capacity_used_percent", default: MPDefault.LINE, aggregate: itemAggregate };
  const percentOptions = { label: scopeLabel, setAggregated };
  if (setAggregated) {
    tabFactory.addSubtab("Capacity", "vtl-pool-capacity-used-percent", "Used %", usedPercentMetric, percentOptions);
  } else {
    tabFactory.addTab("Used %", usedPercentMetric, percentOptions);
  }
  tabFactory.addTab(
    "Tapes",
    { metric: "tapes_total", default: MPDefault.LINE, aggregate: sumAggregate },
    { label: scopeLabel, setAggregated: setAggregated }
  );
}
export function addStorageCapacityTabs(tabFactory: TabFactory, label: string, setAggregated = false): void {
  const sumAggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  // A percentage has no useful sum.  On a group page retain one trace per
  // component, with the item's name in the legend instead of duplicating the
  // single metric legend entry.
  const itemAggregate = setAggregated ? METRIC_AGGREGATE.items : undefined;
  addStandardCapacityTab(tabFactory, {
    label,
    setAggregated,
    subtab: setAggregated ? { parentTitle: "Capacity", tabId: "vtl-storage-capacity-history", title: "History" } : undefined,
  });

  const addStorageCapacityMetric = (title: string, tabId: string, metric: MetricWithDefault, metricLabel: string) => {
    const options = { label: metricLabel, setAggregated };
    if (setAggregated) {
      tabFactory.addSubtab("Capacity", tabId, title, metric, options);
    } else {
      tabFactory.addTab(title, metric, options);
    }
  };

  addStorageCapacityMetric(
    "Raw",
    "vtl-storage-capacity-raw",
    { metric: "raw_capacity_total", default: MPDefault.LINE, aggregate: sumAggregate },
    "Raw Capacity"
  );
  addStorageCapacityMetric(
    "Reclaimable",
    "vtl-storage-capacity-reclaimable",
    { metric: "capacity_reclaimable", default: MPDefault.LINE, aggregate: sumAggregate },
    "Reclaimable Capacity"
  );
  addStorageCapacityMetric(
    "Used %",
    "vtl-storage-capacity-used-percent",
    { metric: "capacity_used_percent", default: MPDefault.LINE, aggregate: itemAggregate },
    "Capacity Used %"
  );
}
export function addPhysicalStorageCapacityTabs(tabFactory: TabFactory, setAggregated = false): void {
  addStorageCapacityTabs(tabFactory, "Physical Disk Storage Capacity", setAggregated);
}
export function addCyraidCapacityTabs(tabFactory: TabFactory, setAggregated = false): void {
  addStorageCapacityTabs(tabFactory, "CYRAID Capacity", setAggregated);
}
export function addStoragePerformanceTabs(
  tabFactory: TabFactory,
  options: { action?: boolean; temperature?: boolean } = {},
  setAggregated = false
): void {
  const aggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const itemAggregate = setAggregated ? METRIC_AGGREGATE.items : undefined;
  tabFactory.addTab(
    "Data",
    [
      {
        metric: "read",
        color: Color.metric.read,
        default: MPDefault.READ_LINE,
        label: "Read",
        aggregate,
      },
      { metric: "write", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write", aggregate },
    ],
    { label: setAggregated ? "Data - Available Measurements" : "Data", setAggregated: setAggregated }
  );
  tabFactory.addTab(
    "IOPS",
    [
      {
        metric: "read_io",
        color: Color.metric.read,
        default: MPDefault.READ_LINE,
        label: "Read IOPS",
        aggregate,
      },
      { metric: "write_io", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write IOPS", aggregate },
    ],
    { label: setAggregated ? "I/O Operations - Available Measurements" : "I/O Operations", setAggregated: setAggregated }
  );
  tabFactory.addTab(
    "I/O Pending",
    { metric: "io_pending", default: MPDefault.LINE, aggregate },
    { label: "I/O Pending", setAggregated: setAggregated }
  );
  if (options.action) {
    tabFactory.addTab(
      "Action Progress",
      { metric: "action_progress_percent", default: MPDefault.LINE, aggregate: itemAggregate },
      { label: "Action Progress", setAggregated: setAggregated, skipNull: true }
    );
  }
  if (options.temperature) {
    tabFactory.addTab(
      "Temperature",
      { metric: "temperature", default: MPDefault.LINE, aggregate: itemAggregate },
      { label: "SMART Temperature", setAggregated: setAggregated, skipNull: true }
    );
  }
}
export function addCyraidPerformanceTabs(tabFactory: TabFactory, setAggregated = false): void {
  addStoragePerformanceTabs(tabFactory, { action: true }, setAggregated);
}
export function addPhysicalLibraryInventoryTabs(tabFactory: TabFactory, setAggregated = false): void {
  const sumAggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const itemAggregate = setAggregated ? METRIC_AGGREGATE.items : undefined;
  tabFactory.addTab(
    "Slots",
    [
      { metric: "slots_total", default: MPDefault.LINE, label: "Total", aggregate: sumAggregate },
      { metric: "slots_used", default: MPDefault.LINE, label: "Occupied", aggregate: sumAggregate },
    ],
    { label: "Slots", setAggregated: setAggregated }
  );
  tabFactory.addTab(
    "Occupied %",
    { metric: "slots_used_percent", default: MPDefault.LINE, aggregate: itemAggregate },
    { label: "Occupied Slots %", setAggregated: setAggregated }
  );
  tabFactory.addTab(
    "Inventory",
    [
      { metric: "tapes_total", default: MPDefault.LINE, label: "Tapes", aggregate: sumAggregate },
      { metric: "drives_total", default: MPDefault.LINE, label: "Drives", aggregate: sumAggregate },
      { metric: "slots_import_export", default: MPDefault.LINE, label: "I/E Slots", aggregate: sumAggregate },
    ],
    { label: "Inventory", setAggregated: setAggregated }
  );
}
export function addPhysicalTapeDrivePerformanceTabs(tabFactory: TabFactory, setAggregated = false): void {
  const sumAggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const itemAggregate = setAggregated ? METRIC_AGGREGATE.items : undefined;
  const transferMetric = { metric: "data_rate", default: MPDefault.LINE, aggregate: sumAggregate };
  const transferOptions = { label: setAggregated ? "Physical Transfer - Available Measurements" : "Physical Transfer", setAggregated };
  if (setAggregated) {
    tabFactory.addSubtab("Physical Transfer", "vtl-physical-transfer-total", "Total", transferMetric, transferOptions);
  } else {
    tabFactory.addTab("Transfer", transferMetric, transferOptions);
  }
  if (setAggregated) {
    tabFactory.addSubtab(
      "Physical Transfer",
      "vtl-physical-transfer-by-drive",
      "By Drive",
      { metric: "data_rate", default: MPDefault.LINE },
      { label: "Physical Tape Drives", setAggregated: true }
    );
  }
  tabFactory.addTab(
    "Error Indicators",
    [
      { metric: "average_rwr", default: MPDefault.LINE, label: "Average RWR", aggregate: itemAggregate },
      { metric: "average_ecc", default: MPDefault.LINE, label: "Average ECC", aggregate: itemAggregate },
      { metric: "current_error", default: MPDefault.LINE, label: "Current Errors", aggregate: itemAggregate },
    ],
    { label: "Vendor Error Indicators", setAggregated: setAggregated, skipNull: true }
  );
}
/**
 * Cybernetics exposes one directionless physical transfer rate. Read/Write
 * therefore comes from the currently mapped virtual drive, whose API does
 * expose those host-facing metrics. READ_LINE intentionally renders below
 * zero, matching every other data-flow chart in the tape UI.
 */
export function addMappedVirtualDrivePerformanceTabs(tabFactory: TabFactory, setAggregated = false): void {
  const aggregate = setAggregated ? METRIC_AGGREGATE.sum : undefined;
  const dataMetrics = [
    {
      metric: "read",
      color: Color.metric.read,
      default: MPDefault.READ_LINE,
      label: "Read",
      aggregate,
    },
    { metric: "write", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write", aggregate },
  ];
  const dataOptions = {
    label: setAggregated ? "Mapped Virtual Drives - Available Measurements" : "Mapped Virtual Drive",
    setAggregated,
    skipNull: true,
  };

  if (setAggregated) {
    tabFactory.addSubtab("Data", "vtl-mapped-data-total", "Available Measurements", dataMetrics, dataOptions);
  } else {
    tabFactory.addTab("Data", dataMetrics, dataOptions);
  }

  if (!setAggregated) return;

  tabFactory.addSubtab(
    "Data",
    "vtl-mapped-data-read",
    "Read",
    { metric: "read", color: Color.metric.read, default: MPDefault.LINE },
    { label: "Mapped Virtual Drives", setAggregated: true, skipNull: true }
  );
  tabFactory.addSubtab(
    "Data",
    "vtl-mapped-data-write",
    "Write",
    { metric: "write", color: Color.metric.write, default: MPDefault.LINE },
    { label: "Mapped Virtual Drives", setAggregated: true, skipNull: true }
  );
}
export function addPhysicalTapeCapacityTabs(tabFactory: TabFactory, setAggregated = false): void {
  addStandardCapacityTab(tabFactory, {
    label: setAggregated ? "Physical Tapes Capacity" : "Physical Tape Capacity",
    setAggregated,
  });
  // The list page already has a sortable Usage table. Keep historical Used %
  // on a single tape only; percentages across a large inventory cannot be
  // meaningfully summed and would create one trace per tape.
  if (setAggregated) return;
  tabFactory.addTab("Used %", { metric: "capacity_used_percent", default: MPDefault.LINE }, { label: "Capacity Used %" });
}
export function addPhysicalTapeUsageTabs(tabFactory: TabFactory, setAggregated = false): void {
  tabFactory.addTab(
    "Lifetime Loads",
    {
      metric: "load_count",
      default: MPDefault.LINE,
      aggregate: setAggregated ? METRIC_AGGREGATE.sum : undefined,
    },
    { label: "Lifetime Load Count", setAggregated: setAggregated }
  );
}
