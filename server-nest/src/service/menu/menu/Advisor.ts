import { Color } from "@const/color.constants";
import { HtmlTextBox, LegendBox, Page, SavingsConfig, Tab, TextBox } from "@dto/pageResponse.dto";
import { BOX_TYPE, UNIT_PREFIX } from "@const/pageResponse.constants";
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITableColumn } from "@xormon/service/menu/menu/Table";
import { URL } from "@xormon/service/menu/menu/URL";
import dayjs from "dayjs";
import { LastValueInterval, PerformanceBuilder } from "@xormon/service/metrics/PerformanceBuilder";
import { TableHeaderGroup } from "@xormon/service/menu/menu/TableHeaderGroup";
import { createLazyContentURL } from "./MenuDefinitions";
import { Top } from "@xormon/service/menu/menu/Top";
import { TopInterval } from "@dto/exporter.dto";
import { NutanixAdvisorPerfData, ProxmoxAdvisorPerfData } from "@dto/advisor.dto";
import { In, Not, Repository } from "typeorm";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { ObjectItem } from "@entity/objectItem.entity";
import { AgentMapping } from "@entity/agentMapping.entity";
import { getDataSource } from "@xormon/config/dataSource";
import { Request } from "express";
import vrDump from "@xormon/util/VrDump";
import { getLinuxExcludedIds, getSelfMonitoringAgent } from "@xormon/service/menu/menu/Linux";
export class errorNoAvailablePerfData extends Error { }

export class cpuAdviceReturn {
  entitlement: number | "ok" | "-";
  virtualProcessor: number | "ok" | "-";
  VPDiff?: number;
  statusVp?: string;
  statusEnt?: string;
  tooltipVp?: string;
  tooltipEnt?: string;
}

export class memoryAdviceReturn {
  ram: number | "ok" | "-";
  ramDiff: number | "ok" | "-";
  status?: string;
  statusPgsPeak?: string;
  statusPgsAvrg?: string;
  statusMemPeak?: string;
  statusMemAvrg?: string;
  statusPgsUtilPeak?: string;
  statusTooltip?: string;
}

export interface AdvisorSavingsData {
  cpuColumnIndex: number;
  memoryColumnIndex: number;

  cpuCoresSaved: number;
  cpuSavedVmCount: number;
  cpuCoresRequired: number;
  cpuRequiredVmCount: number;
  cpuNetChange: number;

  memoryBytesSaved: number;
  memorySavedVmCount: number;
  memoryBytesRequired: number;
  memoryRequiredVmCount: number;
  memoryNetChange: number;
}

export interface AdvisorTableResult {
  table: TableHeaderGroup;
  savings: AdvisorSavingsData;
  machines: AdvisorMachineAdvice[];
}

interface AdvisorRow {
  row: ITableColumn[];
  score: number;
  label: string;
  /** False when the item has no CPU usage at all - such rows are sorted to the bottom. */
  hasData: boolean;
  item_id?: string;
  parent?: string;
  cpuCurrent?: number;
  memoryCurrent?: number | null;
  cpuAdvice?: cpuAdviceReturn;
  memoryAdvice?: memoryAdviceReturn;
}

export interface AdvisorMachineAdvice {
  item_id: string;
  label: string;
  parent?: string;
  score: number;
  cpuCurrent?: number;
  memoryCurrent?: number | null;
  cpuAdvice?: cpuAdviceReturn;
  memoryAdvice?: memoryAdviceReturn;
}

export class Advisor {
  title: string = "Advisor";
  private hwType: string;

  protected technologySettings = {
    nutanix: {
      vm: {
        parent: "cluster",
        properties: ["cpu_count"],
        savingsTable: true,
      },
    },
    proxmox: {
      vm: {
        parent: "cluster",
        properties: ["cpus"],
        savingsTable: true,
      },
    },
    vmware: {
      vm: {
        parent: "cluster",
        properties: ["vCPU", "powerState"],
        savingsTable: true,
      },
    },
    kubernetes: {
      node: {
        parent: "cluster",
        properties: ["capacity"],
        savingsTable: true,
      },
    },
    linux: {
      server: {
        parent: undefined,
        properties: [],
        savingsTable: true,
      },
    },
    ovirt: {
      vm: {
        parent: "cluster",
        properties: ["cpu_per_socket", "memory_size"],
        savingsTable: true,
      },
    },
    fusioncompute: {
      vm: {
        parent: "cluster",
        properties: ["cpu_quantity"],
        excludeOsAgent: true,
        savingsTable: true,
      },
    },
    power: {
      pool: {
        parent: "server",
        properties: ["MaximumProcessingUnits", "CurrentReservedProcessingUnits"],
        excludeOsAgent: true,
        savingsTable: true,
      },
      vm: {
        parent: "server",
        properties: ["CurrentProcessingUnits", "AllocatedVirtualProcessors", "CurrentProcessors"],
        savingsTable: true,
      },
    },
    windows: {
      vm: {
        parent: "server",
        properties: ["vCPU"],
        excludeOsAgent: true,
        savingsTable: true,
      },
    },
  };

  constructor(hwType: string) {
    this.hwType = hwType;
  }

  protected readonly colorNoted = Color.advisor.noted;
  protected readonly colorWarning = Color.advisor.warning;
  protected readonly colorStrongWarning = Color.advisor.strongWarning;
  protected readonly colorCritical = Color.advisor.critical;

  private readonly tabsConfiguration: { start: number; end: number; interval: string; title: string; timeText: string; }[] = [
    { start: 1, end: 1, interval: "day", title: "Day", timeText: " (last day)" },
    { start: 1, end: 7, interval: "week", title: "Week", timeText: " (last week)" },
    { start: 30, end: 1, interval: "month", title: "Month", timeText: " (last month)" },
  ];

  public getPage(subsystem: string | Record<string, string>, title: string = "Advisor"): Page {
    if (typeof subsystem === "string") {
      let tabs = this.getIntervalTabs(this.hwType, subsystem);
      let page = new Page(title, tabs);
      return page;
    } else {
      let tabs: Tab[] = [];
      for (const [sub, title] of Object.entries(subsystem)) {
        tabs.push({
          title: title,
          content: [],
          subTabs: this.getIntervalTabs(this.hwType, sub),
        });
      }
      let page = new Page(title, tabs);
      return page;
    }
  }

  public supportedKinds(): string[] {
    const settings = this.technologySettings[this.hwType];
    return settings ? Object.keys(settings) : [];
  }

  public kindSupported(kind: string): boolean {
    return Boolean(this.technologySettings[this.hwType]?.[kind]);
  }

  public async loadItemsForKind(subsystem: string, objectItemsRepository?: Repository<ObjectItem>): Promise<ObjectItem[]> {
    const settings = this.technologySettings[this.hwType]?.[subsystem];
    if (!settings) {
      throw new Error("Unknown subsystem: " + subsystem);
    }
    const repo = objectItemsRepository || getDataSource().getRepository(ObjectItem);
    let vms = await repo.find({
      where: {
        hw_type: this.hwType,
        subsystem: subsystem,
        item_id: this.hwType == 'linux' ? Not(In(await getLinuxExcludedIds())) : undefined,
        properties: settings.properties?.length ? {
          property_name: In(settings.properties),
        } : undefined,
        parents: settings.parent ? {
          _parent: {
            subsystem: settings.parent,
          },
        } : undefined,
      },
      relations: {
        parents: {
          _parent: true,
        },
        properties: true,
      },
    });
    if (this.hwType === "linux") {
      vms = vms.filter(vm => !vm.item_id.startsWith("nohmc_"));
    }
    if (this.hwType === "vmware") {
      vms = vms.filter(vm => vm.properties.find(property => property.property_name === "powerState")?.property_value === "poweredOn");
    }
    return vms;
  }

  public async buildTable(subsystem: string, interval: TopInterval, vms: ObjectItem[]): Promise<AdvisorTableResult> {
    switch (this.hwType) {
      case "nutanix":
        return this.getAdvisorTableNutanix(vms, interval);
      case "vmware":
        return this.getAdvisorTableVmwareVm(vms, interval);
      case "proxmox":
        return this.getAdvisorTableProxmoxVm(vms, interval);
      case "kubernetes":
        return this.getAdvisorTableKubernetesNode(vms, interval);
      case "linux":
        return this.getAdvisorTableLinux(vms, interval);
      case "ovirt":
        return this.getAdvisorTableOvirt(vms, interval);
      case "power":
        return subsystem === "pool" ? this.getAdvisorTablePowerPool(vms, interval) : this.getAdvisorTablePowerVM(vms, interval);
      case "windows":
        return this.getAdvisorTableWindows(vms, interval);
      case "fusioncompute":
        return this.getAdvisorTableFusioncompute(vms, interval);
      default:
        throw new Error(`Unsupported hardware type: ${this.hwType}`);
    }
  }

  public async getTab(tabName: string, request: Request, objectItemsRepository: Repository<ObjectItem>): Promise<Tab> {
    let [subsystem, intervalString] = tabName.split(":");
    let interval = intervalString as TopInterval;
    let tab: Tab;
    if (this.technologySettings[this.hwType][subsystem]) {
      let vms = await this.loadItemsForKind(subsystem, objectItemsRepository);

      //ACL filter
      if (request) {
        const ids: Set<string> = new Set(
          await ACLCheck.filterItemsWithRequest(
            request,
            vms.map(item => item.item_id)
          )
        );
        vms = vms.filter(item => ids.has(item.item_id));
      }
      let { title, timeDescription } = this.getTimeDescription(interval);

      let vmTableResult: AdvisorTableResult | undefined;
      try {
        vmTableResult = await this.buildTable(subsystem, interval, vms);
      } catch (err) {
        if (err instanceof errorNoAvailablePerfData) {
          vmTableResult = undefined;
        } else {
          throw err;
        }
      }
      let advisorLegendBox = this.getLegendBox();
      let errorDataBox: HtmlTextBox = {
        type: BOX_TYPE.HtmlTextBox,
        html: "<br><br><h2>No data available</h2><br>The data generation process runs overnight on a daily schedule. Please check back tomorrow.",
      };

      tab = {
        title: title,
        help: {
          url: "https://xormon.com/Resource-Configuration-Advisor.php",
          text: "How it works?",
        },
      };
      if (vmTableResult) {
        const { table: vmTable, savings } = vmTableResult;
        const content: any[] = [
          {
            type: BOX_TYPE.HtmlTextBox,
            html:
              timeDescription +
              (!this.technologySettings[this.hwType][subsystem].excludeOsAgent
                ? '. Note Memory, Paging, IO wait are based on the <a href="https://xormon.com/server/monitoring/Linux/Linux-agent.php" target="_blank">OS agent</a>'
                : "") + "<br>The data generation process runs overnight on a daily schedule. If you don't see the advice now, please check back tomorrow.",
          },
          advisorLegendBox,
        ];

        const subsystemSettings = this.technologySettings[this.hwType][subsystem];
        const savingsConfig: SavingsConfig | undefined = (subsystemSettings.savingsTable && savings)
          ? this.createSavingsConfig(savings)
          : undefined;

        content.push(vmTable.generateBox(savingsConfig));
        tab.content = content;
      } else {
        tab.content = [errorDataBox];
      }
    } else {
      throw new Error("Unknown subsystem: " + subsystem);
    }
    return tab;
  }

  /**
   * Builds the legend box used across Advisor tables to explain color semantics.
   * Returns a reusable LegendBox configuration with CPU/Memory and IO Wait sections.
   */
  public getLegendBox() {
    let advisorLegendBox: LegendBox = {
      type: BOX_TYPE.LegendBox,
      sections: [
        {
          label: "CPU & Memory",
          items: [
            {
              label: "Save resources",
              color: this.colorNoted,
            },
            {
              label: "Recommended",
              color: this.colorWarning,
            },
            {
              label: "Strongly recommended",
              color: this.colorStrongWarning,
            },
            {
              label: "Urgent",
              color: this.colorCritical,
            },
          ],
        },
        {
          label: "IO Wait",
          items: [
            {
              label: "Warning",
              color: this.colorWarning,
            },
            {
              label: "Strong warning",
              color: this.colorStrongWarning,
            },
            {
              label: "Critical",
              color: this.colorCritical,
            },
          ],
        },
      ],
    };
    return advisorLegendBox;
  }

  protected status = {
    noted: { color: this.colorNoted, score: 1 },
    warning: { color: this.colorWarning, score: 8 },
    strongWarning: { color: this.colorStrongWarning, score: 32 },
    critical: { color: this.colorCritical, score: 128 },
  };

  /**
   * Returns timerange configuration for a given interval key.
   *
   * @param interval - One of 'day' | 'week' | 'month'
   * @returns Object with startDay, endDay, title, and timeText for UI rendering.
   */
  public getTimerange(interval: string) {
    for (const config of this.tabsConfiguration) {
      if (config.interval === interval) {
        return {
          startDay: config.start,
          endDay: config.end,
          title: config.title,
          timeText: config.timeText,
        };
      }
    }
  }

  /**
   * Builds interval tabs (Day/Week/Month) with lazy content URLs for a given subsystem.
   */
  public getIntervalTabs(hwType: string, subsystem: string) {
    let tabs: Tab[] = [];
    for (const config of this.tabsConfiguration) {
      tabs.push({
        title: config.title,
        content: [],
        lazyContent: createLazyContentURL(hwType, "advisor", subsystem + ":" + config.interval),
      });
    }
    return tabs;
  }

  /**
   * Generates a table row object with formatted properties based on the provided arguments.
   *
   * @param {number} order - The order or index of the row.
   * @param {number|string} [value] - The value to be displayed in the row. Defaults to '-'.
   * @param {string} [status] - The background color for the row.
   * @param {string} [tooltip] - A tooltip text for additional information about the row.
   * @return {ITableColumn} The formatted table row object containing the specified properties.
   */
  private getTableCell(order: number, value?: number | string, status?: string, tooltip?: string): ITableColumn {
    return {
      order: order,
      value: typeof value !== "undefined" && value !== null ? value : "-",
      number: typeof value === "number" ? true : false,
      bgColor: this.status[status] ? this.status[status].color : undefined,
      styleClass: typeof value !== "number" ? "center" : undefined,
      tooltip: tooltip,
    };
  }

  /**
   * Rounds a number to the given number of decimals, keeping it a number.
   *
   * @param value The value to round.
   * @param decimals Number of decimal places.
   * @return The rounded value, or the original one when it isn't a finite number.
   */
  private roundTo(value: number, decimals: number): number {
    return Number.isFinite(value) ? Number(value.toFixed(decimals)) : value;
  }

  /**
   * Rounds the CPU numbers of one advisor row the way the table declares them, to be called right
   * after the advice has been calculated. The calculation itself keeps running on the raw values;
   * only its result is rounded, so the thresholds in getAdviseCpu() are not shifted.
   *
   * Rounding has to happen here and not only in the table cell: the cell text is formatted by the
   * frontend, but the column filter, the CSV/XLSX export, the savings cards and the public API all
   * read these numbers raw, so they would keep the float noise of the float4 metric columns
   * (10.899999618530273).
   *
   * @param cpuAdvice The result of getAdviseCpu(); 'ok' / '-' advices pass through untouched.
   * @param currentVp The already rounded number of CPUs/VPs the item has now.
   */
  private roundCpuAdvice(cpuAdvice: cpuAdviceReturn, currentVp: number): void {
    if (typeof cpuAdvice.entitlement === "number") {
      cpuAdvice.entitlement = this.roundTo(cpuAdvice.entitlement, 2);
    }
    if (typeof cpuAdvice.virtualProcessor === "number") {
      cpuAdvice.virtualProcessor = this.roundTo(cpuAdvice.virtualProcessor, 0);
      // Keep the difference consistent with the two rounded columns it is shown next to.
      cpuAdvice.VPDiff = cpuAdvice.virtualProcessor - currentVp;
    }
  }

  /**
   * roundCpuAdvice() for the rows of createCommonVmTable(), which all use the same field names.
   * roundTo() leaves a null alone, so an item without data still renders '-' and not 0.
   */
  private roundCpuValues(vm: { cpuAvg?: number; cpuMax?: number; virtualProcessor?: number; }, cpuAdvice: cpuAdviceReturn): void {
    vm.cpuAvg = this.roundTo(vm.cpuAvg, 1);
    vm.cpuMax = this.roundTo(vm.cpuMax, 1);
    vm.virtualProcessor = this.roundTo(vm.virtualProcessor, 0);
    this.roundCpuAdvice(cpuAdvice, vm.virtualProcessor);
  }

  // Helper: create common VM table headers and groups to avoid duplication
  /**
   * Creates a common TableHeaderGroup for VM-like entities.
   * Columns and groups are consistent across technologies to reduce duplication.
   * Options allow enabling CPU Ready columns and toggling parent column visibility.
   */
  private createCommonVmTable(options?: {
    includeCpuReady?: boolean;
    adviceLabel?: string; // Column label for CPU advice (e.g., 'vCPU Advice' or 'CPU Advice')
    parentLabel?: string; // Column label for CPU advice (e.g., 'vCPU Advice' or 'CPU Advice')
    includeParent?: boolean;
    excludeOsAgent?: boolean;
  }): TableHeaderGroup {
    const {
      includeCpuReady = false,
      adviceLabel = "Advice",
      includeParent = true,
      parentLabel = "Cluster",
      excludeOsAgent = false,
    } = options || {};

    const trimProps = { trim: false as const };

    let vmTable = new TableHeaderGroup();
    vmTable.addHeader({ value: "VM", ...trimProps });
    if (includeParent) {
      vmTable.addHeader({ value: parentLabel, ...trimProps });
    }
    vmTable.addHeader({ value: "Avg", group: "cpuPhys" });
    vmTable.addHeader({ value: "Max", group: "cpuPhys" });
    vmTable.addHeader({ value: "CPU", number: true, decimal: 0, unit: UNIT.cpu_core, shortcut: "Core" });

    if (includeCpuReady) {
      vmTable = vmTable.addHeader({ value: "Avg", group: "cpuReady" }).addHeader({ value: "Max", group: "cpuReady" });
    }

    vmTable = vmTable
      .addHeader({ value: adviceLabel, group: "cpuAdvice" })
      .addHeader({ value: "Diff", group: "cpuAdvice" })
      .addHeader({ value: "Memory", number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 1 });

    if (!excludeOsAgent) {
      vmTable = vmTable
        .addHeader({ value: "Paging", number: true, unit: UNIT.percent, decimal: 0 })
        .addHeader({ value: "Avg", group: "pagingRate" })
        .addHeader({ value: "Max", group: "pagingRate" });
    }
    vmTable = vmTable
      .addHeader({ value: "Avg", group: "memoryUsed" })
      .addHeader({ value: "Max", group: "memoryUsed" })
      .addHeader({ value: "Advice", group: "ramAdvice" })
      .addHeader({ value: "Diff", group: "ramAdvice" });
    if (!excludeOsAgent) {
      vmTable = vmTable.addHeader({ value: "Avg", group: "IOWait" }).addHeader({ value: "Max", group: "IOWait" });
    }
    vmTable.addGroup({
      id: "cpuPhys",
      group: "CPU Usage",
      number: true,
      decimal: 1,
      trim: false,
      shortcut: "Core",
      unit: UNIT.cpu_core,
    });

    vmTable.addGroup({
      id: "pagingRate",
      group: "Paging Rate",
      number: true,
      unit: UNIT.bytes_per_second,
      prefix: UNIT_PREFIX.kibi,
      decimal: 0,
      trim: false,
    });

    if (includeCpuReady) {
      vmTable.addGroup({
        id: "cpuReady",
        group: "CPU Ready",
        number: true,
        unit: UNIT.percent,
        decimal: 1,
        trim: false,
      });
    }

    vmTable.addGroup({
      id: "cpuAdvice",
      group: "CPU Advice",
      number: true,
      shortcut: "Core",
      unit: UNIT.cpu_core,
      decimal: 0,
      trim: false,
    });

    vmTable.addGroup({
      id: "memoryUsed",
      group: "Memory Used",
      number: true,
      unit: UNIT.bytes,
      prefix: UNIT_PREFIX.gibi,
      trim: false,
    });

    vmTable.addGroup({
      id: "IOWait",
      group: "IO Wait",
      number: true,
      decimal: 0,
      unit: UNIT.percent,
      trim: false,
    });

    vmTable.addGroup({
      id: "ramAdvice",
      group: "Memory Advice",
      number: true,
      decimal: 1,
      trim: false,
      unit: UNIT.bytes,
      prefix: UNIT_PREFIX.gibi,
    });

    return vmTable;
  }

  // Helper: finalize rows (sort by score desc, tie by label asc) and attach to table
  /**
   * Sorts prepared rows by score (desc) and label (asc), attaches them to the table, and returns the table.
   */
  private finalizeTableWithSavings(
    rows: AdvisorRow[],
    vmTable: TableHeaderGroup,
    cpuColumnIndex: number,
    memoryColumnIndex: number,
  ): AdvisorTableResult {
    rows.sort((a, b) => {
      // Items without data last, then the worst score first, then alphabetically.
      if (a.hasData !== b.hasData) {
        return a.hasData ? -1 : 1;
      }
      if (a.score === b.score) {
        return a.label.localeCompare(b.label);
      }
      return b.score - a.score;
    });

    vmTable.addRows(rows.map(r => r.row));

    const machines: AdvisorMachineAdvice[] = rows.map(r => ({
      item_id: r.item_id ?? "",
      label: r.label,
      parent: r.parent,
      score: r.score,
      cpuCurrent: r.cpuCurrent,
      memoryCurrent: r.memoryCurrent,
      cpuAdvice: r.cpuAdvice,
      memoryAdvice: r.memoryAdvice,
    }));

    const savings: AdvisorSavingsData = {
      cpuColumnIndex, memoryColumnIndex,
      cpuCoresSaved: 0, cpuSavedVmCount: 0,
      cpuCoresRequired: 0, cpuRequiredVmCount: 0, cpuNetChange: 0,
      memoryBytesSaved: 0, memorySavedVmCount: 0,
      memoryBytesRequired: 0, memoryRequiredVmCount: 0, memoryNetChange: 0,
    };

    for (const r of rows) {
      if (typeof r.cpuAdvice?.VPDiff === "number") {
        savings.cpuNetChange += r.cpuAdvice.VPDiff;
        if (r.cpuAdvice.VPDiff < 0) {
          savings.cpuCoresSaved += Math.abs(r.cpuAdvice.VPDiff);
          savings.cpuSavedVmCount++;
        } else if (r.cpuAdvice.VPDiff > 0) {
          savings.cpuCoresRequired += r.cpuAdvice.VPDiff;
          savings.cpuRequiredVmCount++;
        }
      }
      if (typeof r.memoryAdvice?.ramDiff === "number") {
        savings.memoryNetChange += r.memoryAdvice.ramDiff;
        if (r.memoryAdvice.ramDiff < 0) {
          savings.memoryBytesSaved += Math.abs(r.memoryAdvice.ramDiff);
          savings.memorySavedVmCount++;
        } else if (r.memoryAdvice.ramDiff > 0) {
          savings.memoryBytesRequired += r.memoryAdvice.ramDiff;
          savings.memoryRequiredVmCount++;
        }
      }
    }

    return { table: vmTable, savings, machines };
  }

  private pushMachine(
    rows: AdvisorRow[],
    vm: { item_id: string; label: string; cluster_name?: string; server_name?: string; virtualProcessor?: number; memoryTotal?: number; memory_total?: number; mem_total?: number; cpuAvg?: number; cpuMax?: number; cpu_physical_cores_avg?: number; cpu_physical_cores_max?: number; },
    row: ITableColumn[],
    score: number,
    cpuAdvice: cpuAdviceReturn,
    memoryAdvice?: memoryAdviceReturn,
  ) {
    const memoryCurrent = vm.memoryTotal ?? vm.memory_total ?? vm.mem_total;
    // An item with no CPU usage has nothing to advise on - typically a powered off VM. Such a row
    // is all '-' and scores 0, so without this flag it ends up alphabetically mixed in among the
    // 'ok' items instead of at the bottom of the table.
    const cpuAvg = vm.cpuAvg ?? vm.cpu_physical_cores_avg;
    const cpuMax = vm.cpuMax ?? vm.cpu_physical_cores_max;
    rows.push({
      row,
      score,
      hasData: (cpuAvg ?? null) !== null || (cpuMax ?? null) !== null,
      label: vm.label,
      item_id: vm.item_id,
      parent: vm.cluster_name ?? vm.server_name,
      cpuCurrent: vm.virtualProcessor,
      memoryCurrent: memoryCurrent === undefined ? null : memoryCurrent,
      cpuAdvice,
      memoryAdvice,
    });
  }

  /**
   * CPU Advisor — based on IBM Power Virtualization Best Practices.
   *
   * Entitlement: cpuAvg should be <= 75% of Ent. Spikes handled by uncapped pool.
   * VP: hard ceiling — LPAR never consumes more physical cores than VP.
   * PowerVM constraints: min 0.05, max 1.0 ent per VP.
   *
   * @param {number} cpuAvg - The average CPU usage.
   * @param {number} cpuMax - The maximum CPU usage recorded.
   * @param {number} virtualProcessors - The number of virtual processors assigned.
   * @param {number} [entitlement] - The current CPU entitlement value (PowerVM only).
   * @return {cpuAdviceReturn} Recommendations for entitlement and VP adjustments.
   */
  public getAdviseCpu(
    cpuAvg: number,
    cpuMax: number,
    virtualProcessors: number,
    entitlement?: number
  ): cpuAdviceReturn {
    const result: cpuAdviceReturn = {
      entitlement: "ok",
      virtualProcessor: "ok",
    };

    // 1. Validation
    if (cpuAvg == null || isNaN(cpuAvg) || cpuMax == null || isNaN(cpuMax)) {
      return { entitlement: "-", virtualProcessor: "-" };
    }

    // Sanitize: avg cannot exceed peak (data anomaly guard)
    if (cpuAvg > cpuMax) cpuAvg = cpuMax;

    const ceil1dec = (n: number) => Math.ceil(n * 10) / 10;

    // 2. Optimal Entitlement (IBM best practice: cpuAvg <= 75% of Ent)
    let effectiveEnt: number | undefined;

    if (entitlement > 0) {
      const optimalEnt = Math.max(ceil1dec(cpuAvg / 0.75), 0.1);

      if (cpuAvg >= entitlement) {
        // Average usage >= entitlement → overloaded
        result.entitlement = optimalEnt;
        result.statusEnt = "critical";
        result.tooltipEnt =
          `CPU average (${cpuAvg.toFixed(2)}) exceeds entitlement (${entitlement.toFixed(2)}). Increase to ${optimalEnt.toFixed(1)}.`;
        effectiveEnt = optimalEnt;
      } else if (cpuAvg > entitlement * 0.75) {
        // Average > 75% of entitlement → approaching limit
        result.entitlement = optimalEnt;
        result.statusEnt = "warning";
        result.tooltipEnt =
          `CPU average (${cpuAvg.toFixed(2)}) is above 75% of entitlement (${entitlement.toFixed(2)}). Consider increasing to ${optimalEnt.toFixed(1)}.`;
        effectiveEnt = optimalEnt;
      } else if (entitlement > optimalEnt * 1.5) {
        // Entitlement significantly oversized → waste
        result.entitlement = optimalEnt;
        result.statusEnt = "noted";
        result.tooltipEnt =
          `Entitlement (${entitlement.toFixed(2)}) is oversized. Consider reducing to ${optimalEnt.toFixed(1)}.`;
        effectiveEnt = optimalEnt;
      } else {
        result.entitlement = "ok";
        effectiveEnt = entitlement;
      }
    } else {
      result.entitlement = "-";
    }

    // 3. Optimal VP (peak + 20% headroom)
    if (virtualProcessors > 0) {
      let optimalVP = Math.max(Math.ceil(cpuMax * 1.2), 1);

      if (effectiveEnt !== undefined) {
        // PowerVM: VP >= ceil(Ent) — max 1.0 ent per VP
        optimalVP = Math.max(optimalVP, Math.ceil(effectiveEnt));
      }

      // Cap increase to +1 VP at a time
      if (optimalVP > virtualProcessors) {
        optimalVP = virtualProcessors + 1;
      }

      // 4. Evaluate VP
      if (cpuMax >= virtualProcessors) {
        // Peak hit the hard ceiling
        result.virtualProcessor = optimalVP;
        result.statusVp = "critical";
        result.tooltipVp =
          `CPU peak (${cpuMax.toFixed(2)}) reached VP limit (${virtualProcessors.toFixed(0)}). Increase to ${optimalVP.toFixed(0)}.`;
      } else if (cpuMax > virtualProcessors * 0.85) {
        // Peak > 85% of VP → close to ceiling
        result.virtualProcessor = optimalVP;
        result.statusVp = "warning";
        result.tooltipVp =
          `CPU peak (${cpuMax.toFixed(2)}) is above 85% of VP (${virtualProcessors.toFixed(0)}). Consider increasing to ${optimalVP.toFixed(0)}.`;
      } else if (virtualProcessors > optimalVP * 1.5) {
        // VP significantly oversized → unnecessary overhead
        result.virtualProcessor = optimalVP;
        result.statusVp = "noted";
        result.tooltipVp =
          `VP (${virtualProcessors.toFixed(0)}) is oversized. Consider reducing to ${optimalVP.toFixed(0)}.`;
      } else {
        result.virtualProcessor = "ok";
      }

      // 5. Ensure recommended ent doesn't exceed final VP (PowerVM: max 1.0 ent per VP)
      if (typeof result.entitlement === "number") {
        const finalVP = typeof result.virtualProcessor === "number" ? result.virtualProcessor : virtualProcessors;
        if (result.entitlement > finalVP) {
          result.entitlement = finalVP; // cap ent at VP, don't increase VP further
        }
      }
    } else {
      result.virtualProcessor = "-";
    }

    result.VPDiff = typeof result.virtualProcessor === "number" ? result.virtualProcessor - virtualProcessors : 0;

    return result;
  }

  /**
   * Evaluates memory metrics and provides a suggestion regarding memory configuration, including adjustments and status indications.
   *
   * @param memSize The total memory size in bytes.
   * @param pgsAvrg The average number of pages swapped.
   * @param pgsPeak The peak number of pages swapped.
   * @param memAvrg The average memory utilization percentage.
   * @param memPeak The peak memory utilization percentage.
   * @param pgsUtilPeak The peak paging space utilization percentage.
   * Memory Advisor — recommends RAM adjustments based on utilization and paging metrics.
   *
   * Primary indicator: memory utilization (peak/avg) — determines RAM sizing.
   * Secondary indicator: paging rate — confirms memory pressure (escalation factor).
   * Separate indicator: paging space utilization — status only, does not affect RAM recommendation.
   *
   * Optimal RAM: target peak utilization at 80% → optimalRam = memSize * memPeak / 80.
   *
   * @param {number} [memSize] - Total memory size in bytes.
   * @param {number} [pgsAvrg] - Average paging rate (bytes/sec).
   * @param {number} [pgsPeak] - Peak paging rate (bytes/sec).
   * @param {number} [memAvrg] - Average memory utilization (%).
   * @param {number} [memPeak] - Peak memory utilization (%).
   * @param {number} [pgsUtilPeak] - Peak paging space utilization (%).
   * @return {memoryAdviceReturn} Recommendations for RAM adjustments.
   */
  public getAdviseMemory(
    memSize?: number,
    pgsAvrg?: number,
    pgsPeak?: number,
    memAvrg?: number,
    memPeak?: number,
    pgsUtilPeak?: number
  ): memoryAdviceReturn {
    // 1. Validation
    if (memAvrg == null || isNaN(memAvrg) || memPeak == null || isNaN(memPeak) || memSize == null || isNaN(memSize) || memSize <= 0) {
      return { ram: "-", ramDiff: "-" };
    }

    const GiB = 1073741824;
    const ceilGiB = (n: number) => Math.ceil(n / GiB) * GiB;

    // 2. Evaluate individual metric statuses (independent, no overwrite)
    let statusMemPeak: string | undefined;
    if (memPeak >= 95) statusMemPeak = "critical";
    else if (memPeak >= 90) statusMemPeak = "warning";

    let statusMemAvrg: string | undefined;
    if (memAvrg >= 95) statusMemAvrg = "critical";
    else if (memAvrg >= 85) statusMemAvrg = "warning";

    let statusPgsPeak: string | undefined;
    if (pgsPeak > 0) {
      if (pgsPeak > 10_240_000) statusPgsPeak = "critical";       // > 10 MB/s
      else if (pgsPeak > 1_024_000) statusPgsPeak = "warning";    // > 1 MB/s
    }

    let statusPgsAvrg: string | undefined;
    if (pgsAvrg > 0) {
      if (pgsAvrg > 1_024_000) statusPgsAvrg = "critical";        // > 1 MB/s
      else if (pgsAvrg > 102_400) statusPgsAvrg = "warning";      // > 100 KB/s
    }

    let statusPgsUtilPeak: string | undefined;
    if (pgsUtilPeak > 0) {
      if (pgsUtilPeak > 90) statusPgsUtilPeak = "critical";
      else if (pgsUtilPeak > 80) statusPgsUtilPeak = "warning";
    }

    // 3. Optimal RAM (target: peak at 80% of RAM)
    // Use max(memPeak, memAvrg) for sizing — guards against data anomaly where avg > peak
    const targetUtil = 80;
    const sizingUtil = Math.max(memPeak, memAvrg);
    let optimalRam = ceilGiB(memSize * sizingUtil / targetUtil);
    optimalRam = Math.max(optimalRam, GiB); // minimum 1 GiB

    // 4. Overall RAM recommendation
    const hasPaging = statusPgsAvrg !== undefined || statusPgsPeak !== undefined;

    let ram: number | "ok" | "-" = "ok";
    let status: string | undefined;

    if (memPeak >= 95 || memAvrg >= 95) {
      // Critical utilization — must increase
      ram = optimalRam;
      status = "critical";
    } else if (memPeak >= 90 || memAvrg >= 85) {
      // Warning utilization — paging escalates to critical
      ram = optimalRam;
      status = hasPaging ? "critical" : "warning";
    } else if (memPeak < 70 && memSize - optimalRam >= GiB) {
      // Oversized — meaningful savings possible (>= 1 GiB)
      ram = optimalRam;
      status = "noted";
    }

    // 5. Tooltip
    let statusTooltip: string | undefined;
    if (typeof ram === "number") {
      const memFromGiB = Math.round(memSize / GiB);
      const memToGiB = Math.round(ram / GiB);

      if (status === "critical") {
        statusTooltip = `Memory critically utilized. Increase from ${memFromGiB} GiB to ${memToGiB} GiB.`;
      } else if (status === "warning") {
        statusTooltip = `Memory utilization high. Consider increasing from ${memFromGiB} GiB to ${memToGiB} GiB.`;
      } else if (status === "noted") {
        statusTooltip = `Memory oversized. Consider reducing from ${memFromGiB} GiB to ${memToGiB} GiB.`;
      }
    }

    return {
      ram,
      ramDiff: typeof ram === "number" ? ram - memSize : 0,
      status,
      statusPgsPeak,
      statusPgsAvrg,
      statusMemPeak,
      statusMemAvrg,
      statusPgsUtilPeak,
      statusTooltip,
    };
  }

  /**
   * Determines the appropriate colors to indicate the IO wait state based on average and peak IO values.
   *
   * @param {number} ioAvg - The average IO wait value.
   * @param {number} ioPeak - The peak IO wait value.
   * @return {Object} An object containing the determined colors:
   *                  - color: The main color representing the overall state.
   *                  - colorIoPeak: The color associated with the peak IO value.
   *                  - colorIoAvg: The color associated with the average IO value.
   */
  public getAdviseIoWait(ioAvg: number, ioPeak: number) {
    const ioPeakMax = 10;
    const ioAvgMax = 1;
    const ioPeakWarn = 20;
    const ioAvgWarn = 5;
    const ioAvgCrit = 10;
    let status: string;
    let statusIoAvg: string;
    let statusIoPeak: string;

    if (ioPeak > ioPeakMax) {
      status = statusIoPeak = "warning";
    }
    if (ioAvg > ioAvgMax) {
      status = statusIoAvg = "warning";
    }

    if (ioPeak > ioPeakWarn) {
      status = statusIoPeak = "strongWarning";
    }
    if (ioAvg > ioAvgWarn) {
      status = statusIoAvg = "strongWarning";
    }

    if (ioAvg > ioAvgCrit) {
      status = statusIoAvg = "critical";
    }

    return {
      status: status,
      statusIoPeak: statusIoPeak,
      statusIoAvg: statusIoAvg,
    };
  }

  /**
   * Formats a human-readable time description for the selected interval
   * and returns also the UI tab title.
   */
  public getTimeDescription(interval: "day" | "week" | "month" | "year") {
    const timerange = this.getTimerange(interval);
    if (!timerange) {
      throw new Error(`Unsupported interval: ${interval}`);
    }
    const { startDay, endDay, title, timeText } = timerange;

    const start = dayjs().startOf("day").subtract(startDay, "day").unix();
    const end = dayjs().endOf("day").subtract(endDay, "day").unix();

    let startHuman = dayjs(start * 1000).format("YYYY-MM-DD");
    let endHuman = dayjs(end * 1000).format("YYYY-MM-DD");

    let timeDescription = "Based on data from " + startHuman + (startHuman != endHuman ? " : " + endHuman : "") + timeText;
    return { title, timeDescription };
  }

  /**
   * Builds a Nutanix VM advisor table using unified headers and per-VM recommendations.
   */
  public async getAdvisorTableNutanix(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["pagingRate", "cpu_utilization_cores_max", "cpu_utilization_cores", "mem_util", "cpu_wait", "pgs4", "memory_used"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["cpu_cores", "memory_total"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    for (let vmId of vmsids) {
      perfData[vmId] = {
        cpuAvg: rawValues[vmId]?.cpu_utilization_cores?.avg ?? null,
        cpuMax: rawValues[vmId]?.cpu_utilization_cores_max?.max ?? null,
        virtualProcessor: lastValue[vmId]?.cpu_cores ?? null,
        pagingRateAvg: rawValues[vmId]?.pagingRate?.avg ?? null,
        pagingRateMax: rawValues[vmId]?.pagingRate?.max ?? null,
        pagingSpaceAvg: rawValues[vmId]?.pgs4?.avg ?? null,
        pagingSpaceMax: rawValues[vmId]?.pgs4?.max ?? null,
        memoryUsage: rawValues[vmId]?.mem_util?.avg ?? null,
        memoryUsedAvg: rawValues[vmId]?.memory_used?.avg ?? null,
        memoryUsedMax: rawValues[vmId]?.memory_used?.max ?? null,
        cpuWaitAvg: rawValues[vmId]?.cpu_wait?.avg ?? null,
        cpuWaitMax: rawValues[vmId]?.cpu_wait?.max ?? null,
        memoryTotal: lastValue[vmId]?.memory_total ?? null,
        memoryUsageMax: lastValue?.[vmId]?.memory_total ? (rawValues[vmId]?.memory_used?.max / lastValue[vmId].memory_total) * 100 : null,
        memoryUsageAvg: lastValue?.[vmId]?.memory_total ? (rawValues[vmId]?.memory_used?.avg / lastValue[vmId].memory_total) * 100 : null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms.map(item => {
      return {
        item_id: item.item_id,
        cluster_id: item.parents[0].parent,
        cluster_name: item.parents[0]._parent.label,
        label: item.label,
        ...perfData[item.item_id],
      };
    });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 6; // ramDiff is at memoryCells[6]
      const memoryCells = [
        [vm.pagingSpaceMax, memoryAdvice.statusPgsUtilPeak],
        [vm.pagingRateAvg, memoryAdvice.statusPgsAvrg],
        [vm.pagingRateMax, memoryAdvice.statusPgsPeak],
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
        [vm.cpuWaitAvg, ioWaitAdvice.statusIoAvg],
        [vm.cpuWaitMax, ioWaitAdvice.statusIoPeak],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });
    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  public async getAdvisorTableOvirt(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["mem_percent", "pagingRate", "cpu_utilization_cores_max", "cpu_utilization_cores", "mem_util", "cpu_wait", "pgs4", "used_mem"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["cpu_cores"], vmsids);
    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    for (let vmId of vmsids) {
      let vm = vms.find(item => item.item_id === vmId);
      const confData = Object.fromEntries(
        vm.properties.map(p => [p.property_name, isNaN(Number(p.property_value)) ? p.property_value : Number(p.property_value)])
      );
      perfData[vmId] = {
        cpuAvg: rawValues?.[vmId]?.cpu_utilization_cores?.avg ?? null,
        cpuMax: rawValues?.[vmId]?.cpu_utilization_cores_max?.max ?? null,
        virtualProcessor: lastValue?.[vmId]?.cpu_cores ?? null,
        pagingRateAvg: rawValues?.[vmId]?.pagingRate?.avg ?? null,
        pagingRateMax: rawValues?.[vmId]?.pagingRate?.max ?? null,
        pagingSpaceAvg: rawValues?.[vmId]?.pgs4?.avg ?? null,
        pagingSpaceMax: rawValues?.[vmId]?.pgs4?.max ?? null,
        memoryUsage: rawValues?.[vmId]?.mem_percent?.avg ?? null,
        cpuWaitAvg: rawValues?.[vmId]?.cpu_wait?.avg ?? null,
        cpuWaitMax: rawValues?.[vmId]?.cpu_wait?.max ?? null,
        memoryTotal: confData.memory_size ?? null,
        memoryUsageMax: rawValues?.[vmId]?.mem_percent?.max ?? null,
        memoryUsageAvg: rawValues?.[vmId]?.mem_percent?.avg ?? null,
        memoryUsedMax: rawValues?.[vmId]?.used_mem?.max ?? null,
        memoryUsedAvg: rawValues?.[vmId]?.used_mem?.avg ?? null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms.map(item => {
      return {
        item_id: item.item_id,
        cluster_id: item.parents[0].parent,
        cluster_name: item.parents[0]._parent.label,
        label: item.label,
        ...perfData[item.item_id],
      };
    });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 6; // ramDiff is at memoryCells[6]
      const memoryCells = [
        [vm.pagingSpaceMax, memoryAdvice.statusPgsUtilPeak],
        [vm.pagingRateAvg, memoryAdvice.statusPgsAvrg],
        [vm.pagingRateMax, memoryAdvice.statusPgsPeak],
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
        [vm.cpuWaitAvg, ioWaitAdvice.statusIoAvg],
        [vm.cpuWaitMax, ioWaitAdvice.statusIoPeak],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });
    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  public async getAdvisorTableWindows(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["memory_used", "cpu_utilization_cores", "memory_total"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["vmCPU", "memory_total"], vmsids);
    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    for (let vmId of vmsids) {
      perfData[vmId] = {
        cpuAvg: rawValues?.[vmId]?.cpu_utilization_cores?.avg ?? null,
        cpuMax: rawValues?.[vmId]?.cpu_utilization_cores?.max ?? null,
        virtualProcessor: lastValue?.[vmId]?.vmCPU ?? null,
        memoryTotal: lastValue?.[vmId]?.memory_total ?? null,
        memoryUsedMax: rawValues?.[vmId]?.memory_used?.max ?? null,
        memoryUsedAvg: rawValues?.[vmId]?.memory_used?.avg ?? null,
        memoryUsageMax: lastValue?.[vmId]?.memory_total ? (rawValues[vmId]?.memory_used?.max / lastValue[vmId].memory_total) * 100 : null,
        memoryUsageAvg: lastValue?.[vmId]?.memory_total ? (rawValues[vmId]?.memory_used?.avg / lastValue[vmId].memory_total) * 100 : null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms
      .filter(vm => perfData[vm.item_id])
      .map(item => {
        return {
          item_id: item.item_id,
          cluster_id: item.parents[0].parent,
          cluster_name: item.parents[0]._parent.label,
          label: item.label,
          ...perfData[item.item_id],
        };
      });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false, excludeOsAgent: this.technologySettings[this.hwType]['vm'].excludeOsAgent });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 3; // ramDiff is at memoryCells[3]
      const memoryCells = [
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });
    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  /**
   * Builds a FusionCompute VM advisor table using unified headers and per-VM recommendations.
   * FusionCompute exposes only percent-based CPU utilization, so cpuAvg/cpuMax are derived
   * from cpu_utilization_percent scaled by the allocated vCPU count (cpu_quantity).
   * No OS-agent data (paging, IO wait) is available for this technology.
   */
  public async getAdvisorTableFusioncompute(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["cpu_utilization_percent", "memory_used_percent", "memory_used"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["cpu_quantity", "memory_total"], vmsids);
    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    for (let vmId of vmsids) {
      const virtualProcessor = lastValue[vmId]?.cpu_quantity ?? null;
      perfData[vmId] = {
        cpuAvg: rawValues[vmId]?.cpu_utilization_percent?.avg != null && virtualProcessor != null
          ? (rawValues[vmId].cpu_utilization_percent.avg / 100) * virtualProcessor
          : null,
        cpuMax: rawValues[vmId]?.cpu_utilization_percent?.max != null && virtualProcessor != null
          ? (rawValues[vmId].cpu_utilization_percent.max / 100) * virtualProcessor
          : null,
        virtualProcessor: virtualProcessor,
        memoryTotal: lastValue[vmId]?.memory_total ?? null,
        memoryUsedAvg: rawValues[vmId]?.memory_used?.avg ?? null,
        memoryUsedMax: rawValues[vmId]?.memory_used?.max ?? null,
        memoryUsageAvg: rawValues[vmId]?.memory_used_percent?.avg ?? null,
        memoryUsageMax: rawValues[vmId]?.memory_used_percent?.max ?? null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms.map(item => {
      return {
        item_id: item.item_id,
        cluster_id: item.parents[0].parent,
        cluster_name: item.parents[0]._parent.label,
        label: item.label,
        ...perfData[item.item_id],
      };
    });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false, excludeOsAgent: true });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        undefined,
        undefined,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        undefined
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 3; // ramDiff is at memoryCells[3]
      const memoryCells = [
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });
    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  /**
   * Builds a Linux server advisor table using unified headers and per-host recommendations.
   */
  public async getAdvisorTableLinux(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);
    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["pagingRate", "cpu_core", "mem_util", "cpu_wait", "pgs4", "mem_used"],
      interval
    );
    let performanceBuilder = new PerformanceBuilder(["logical_processors", "mem_total"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);
    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    let selfMonitoring = await getSelfMonitoringAgent();
    for (let vmId of vmsids) {
      perfData[vmId] = {
        cpuAvg: rawValues?.[vmId]?.cpu_core?.avg ?? null,
        cpuMax: rawValues?.[vmId]?.cpu_core?.max ?? null,
        virtualProcessor: lastValue?.[vmId]?.logical_processors ?? null,
        pagingRateAvg: rawValues?.[vmId]?.pagingRate?.avg ?? null,
        pagingRateMax: rawValues?.[vmId]?.pagingRate?.max ?? null,
        pagingSpaceAvg: rawValues?.[vmId]?.pgs4?.avg ?? null,
        pagingSpaceMax: rawValues?.[vmId]?.pgs4?.max ?? null,
        memoryUsage: rawValues?.[vmId]?.mem_util?.avg ?? null,
        cpuWaitAvg: rawValues?.[vmId]?.cpu_wait?.avg ?? null,
        cpuWaitMax: rawValues?.[vmId]?.cpu_wait?.max ?? null,
        memoryTotal: lastValue?.[vmId]?.mem_total ?? null,
        memoryUsageMax: rawValues?.[vmId]?.mem_util?.max ?? null,
        memoryUsageAvg: rawValues?.[vmId]?.mem_util?.avg ?? null,
        memoryUsedMax: rawValues?.[vmId]?.mem_used?.max ?? null,
        memoryUsedAvg: rawValues?.[vmId]?.mem_used?.avg ?? null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms
      .filter(vm => perfData[vm.item_id])
      .map(item => {
        return {
          item_id: item.item_id,
          label: item.label,
          ...perfData[item.item_id],
        };
      });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false, includeParent: false });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "server", vm.item_id) : undefined,
        },
      ];
      if (vm.item_id === selfMonitoring?.item_id) {
        row[0].url = "/settings/help/self_monitoring";
      }

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));

      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 6; // ramDiff is at memoryCells[6]
      const memoryCells = [
        [vm.pagingSpaceMax, memoryAdvice.statusPgsUtilPeak],
        [vm.pagingRateAvg, memoryAdvice.statusPgsAvrg],
        [vm.pagingRateMax, memoryAdvice.statusPgsPeak],
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
        [vm.cpuWaitAvg, ioWaitAdvice.statusIoAvg],
        [vm.cpuWaitMax, ioWaitAdvice.statusIoPeak],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  /**
   * Builds a Kubernetes Node advisor table using unified headers and per-node recommendations.
   */
  public async getAdvisorTableKubernetesNode(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["cpu", "memory", "memory_usage", "pagingRate", "mem_util", "cpu_wait", "pgs4"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["cpu_allocatable", "memory_allocatable", "cpu_capacity", "memory_capacity"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let hasData = false;
    let perfData: Record<string, NutanixAdvisorPerfData> = {};
    for (let vmId of vmsids) {
      perfData[vmId] = {
        cpuAvg: rawValues?.[vmId]?.cpu?.avg ?? null,
        cpuMax: rawValues?.[vmId]?.cpu?.max ?? null,
        virtualProcessor: lastValue?.[vmId]?.cpu_allocatable ?? null,
        pagingRateAvg: rawValues?.[vmId]?.pagingRate?.avg ?? null,
        pagingRateMax: rawValues?.[vmId]?.pagingRate?.max ?? null,
        pagingSpaceAvg: rawValues?.[vmId]?.pgs4?.avg ?? null,
        pagingSpaceMax: rawValues?.[vmId]?.pgs4?.max ?? null,
        cpuWaitAvg: rawValues?.[vmId]?.cpu_wait?.avg ?? null,
        cpuWaitMax: rawValues?.[vmId]?.cpu_wait?.max ?? null,
        memoryTotal: lastValue?.[vmId]?.memory_allocatable ?? null,
        memoryUsage: rawValues?.[vmId]?.memory?.avg ?? null,
        memoryUsageMax: rawValues?.[vmId]?.mem_util?.max ?? rawValues?.[vmId]?.memory_usage?.max ?? null,
        memoryUsageAvg: rawValues?.[vmId]?.mem_util?.avg ?? rawValues?.[vmId]?.memory_usage?.avg ?? null,
        memoryUsedMax: rawValues?.[vmId]?.memory?.max ?? null,
        memoryUsedAvg: rawValues?.[vmId]?.memory?.avg ?? null,
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms.map(item => {
      return {
        item_id: item.item_id,
        cluster_id: item.parents[0].parent,
        cluster_name: item.parents[0]._parent.label,
        label: item.label,
        ...perfData[item.item_id],
      };
    });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "node", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 6; // ramDiff is at memoryCells[6]
      const memoryCells = [
        [vm.pagingSpaceMax, memoryAdvice.statusPgsUtilPeak],
        [vm.pagingRateAvg, memoryAdvice.statusPgsAvrg],
        [vm.pagingRateMax, memoryAdvice.statusPgsPeak],
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
        [vm.cpuWaitAvg, ioWaitAdvice.statusIoAvg],
        [vm.cpuWaitMax, ioWaitAdvice.statusIoPeak],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  /**
   * Builds a Proxmox VM advisor table using unified headers and per-VM recommendations.
   */
  public async getAdvisorTableProxmoxVm(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    // Hypervisor-side metrics (proxmox VM perf): mem_util_host = balloon-based %, mem = balloon RSS
    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["pagingRate", "cpu_utilization_cores_max", "cpu_utilization_cores", "mem_util_host", "cpu_wait", "pgs4", "mem"],
      interval
    );

    // Agent-side metrics (OS view via lpar2rrd agent). For VMs with agent_mapping we prefer agent
    // values for memory and paging since they reflect what the guest OS actually sees.
    const agentMappings = await getDataSource().getRepository(AgentMapping).find({
      where: { item_id: In(vmsids) },
    });
    const vmIdToAgentId: Record<string, string> = {};
    for (const m of agentMappings) {
      vmIdToAgentId[m.item_id] = m.agent_id;
    }
    const agentIds = Object.values(vmIdToAgentId);
    let agentRawByVm: Record<string, any> = {};
    if (agentIds.length > 0) {
      const agentValues = await Top.exportTopDataByItemIdsMultipleMetrics(
        agentIds,
        ["mem_used", "mem_total", "mem_util", "cpu_wait", "pagingRate", "pgs4"],
        interval
      );
      for (const vmId of Object.keys(vmIdToAgentId)) {
        agentRawByVm[vmId] = agentValues[vmIdToAgentId[vmId]];
      }
    }

    let performanceBuilder = new PerformanceBuilder(["maxcpu", "maxmem"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let perfData: Record<string, ProxmoxAdvisorPerfData> = {};
    let hasData = false;
    for (let vmId of vmsids) {
      const agentRaw = agentRawByVm[vmId];

      // Prefer agent OS view; fallback to hypervisor balloon when no agent.
      const memUsedAvg = agentRaw?.mem_used?.avg ?? rawValues?.[vmId]?.mem?.avg ?? null;
      const memUsedMax = agentRaw?.mem_used?.max ?? rawValues?.[vmId]?.mem?.max ?? null;
      const memTotal = agentRaw?.mem_total?.avg ?? lastValue?.[vmId]?.maxmem ?? null;
      const memUtilAvgFromTop = agentRaw?.mem_util?.avg ?? rawValues?.[vmId]?.mem_util_host?.avg ?? null;
      const memUtilMaxFromTop = agentRaw?.mem_util?.max ?? rawValues?.[vmId]?.mem_util_host?.max ?? null;

      perfData[vmId] = {
        cpuAvg: rawValues?.[vmId]?.cpu_utilization_cores?.avg ?? null,
        cpuMax: rawValues?.[vmId]?.cpu_utilization_cores_max?.max ?? null,
        virtualProcessor: lastValue?.[vmId]?.maxcpu ?? null,
        pagingRateAvg: agentRaw?.pagingRate?.avg ?? rawValues?.[vmId]?.pagingRate?.avg ?? null,
        pagingRateMax: agentRaw?.pagingRate?.max ?? rawValues?.[vmId]?.pagingRate?.max ?? null,
        pagingSpaceAvg: agentRaw?.pgs4?.avg ?? rawValues?.[vmId]?.pgs4?.avg ?? null,
        pagingSpaceMax: agentRaw?.pgs4?.max ?? rawValues?.[vmId]?.pgs4?.max ?? null,
        memoryUsage: memUtilAvgFromTop,
        memoryUsedAvg: memUsedAvg,
        memoryUsedMax: memUsedMax,
        cpuWaitAvg: agentRaw?.cpu_wait?.avg ?? rawValues?.[vmId]?.cpu_wait?.avg ?? null,
        cpuWaitMax: agentRaw?.cpu_wait?.max ?? rawValues?.[vmId]?.cpu_wait?.max ?? null,
        memoryTotal: memTotal,
        memoryUsageMax: memUtilMaxFromTop ?? (memTotal && memUsedMax != null ? (memUsedMax / memTotal) * 100 : null),
        memoryUsageAvg: memUtilAvgFromTop ?? (memTotal && memUsedAvg != null ? (memUsedAvg / memTotal) * 100 : null),
      };
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms
      .filter(vm => perfData[vm.item_id])
      .map(item => {
        // Filter out VMs without performance data
        return {
          item_id: item.item_id,
          cluster_id: item.parents[0].parent,
          cluster_name: item.parents[0]._parent.label,
          label: item.label,
          ...perfData[item.item_id],
        };
      });

    let vmTable = this.createCommonVmTable({ includeCpuReady: false });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpuWaitAvg, vm.cpuWaitMax);
      const memoryAdvice = this.getAdviseMemory(
        vm.memoryTotal,
        vm.pagingRateAvg,
        vm.pagingRateMax,
        vm.memoryUsageAvg,
        vm.memoryUsageMax,
        vm.pagingSpaceMax
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memoryTotal));
      if (memoryColumnIndex < 0) memoryColumnIndex = order + 6; // ramDiff is at memoryCells[6]
      const memoryCells = [
        [vm.pagingSpaceMax, memoryAdvice.statusPgsUtilPeak],
        [vm.pagingRateAvg, memoryAdvice.statusPgsAvrg],
        [vm.pagingRateMax, memoryAdvice.statusPgsPeak],
        [vm.memoryUsedAvg, memoryAdvice.statusMemAvrg],
        [vm.memoryUsedMax, memoryAdvice.statusMemPeak],
        [memoryAdvice.ram, memoryAdvice.status],
        [memoryAdvice.ramDiff],
        [vm.cpuWaitAvg, ioWaitAdvice.statusIoAvg],
        [vm.cpuWaitMax, ioWaitAdvice.statusIoPeak],
      ];

      if (vm.memoryTotal !== null && vm.memoryTotal !== undefined) {
        memoryCells.forEach(([value, status]) => {
          row.push(this.getTableCell(order++, value, status as string));
        });
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        memoryCells.forEach(() => {
          row.push(this.getTableCell(order++, "-"));
        });
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  private checkAndRemoveEmptyVmData(perfData: Record<string, ProxmoxAdvisorPerfData>, vmId, hasData: boolean) {
    let anyValueDefined = false;
    for (let key in perfData[vmId]) {
      if (perfData[vmId][key] !== undefined && perfData[vmId][key] !== null) {
        anyValueDefined = true;
        hasData = true;
        break;
      }
    }
    if (!anyValueDefined) {
      delete perfData[vmId];
    }
    return hasData;
  }

  /**
   * Generates advisor table data for virtual machines (VMs) including CPU, memory, paging, and IO wait metrics.
   *
   * @param {Array} vms - An array of virtual machine objects
   * @param {number} start - The start timestamp (in epoch format) for fetching performance metrics.
   * @param {number} end - The end timestamp (in epoch format) for fetching performance metrics.
   * @return {Promise<TableHeaderGroup>} A promise that resolves to a `TableHeaderGroup` containing structured advisory data for all provided VMs.
   */
  public async getAdvisorTableVmwareVm(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      ["pagingRate", "cpu_utilization_cores", "cpu_utilization_cores_max", "mem_util", "cpu_wait", "pgs4", "cpu_ready", "mem_used"],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["vcpu", "mem_total"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);

    let perfData = {};
    let hasData = false;
    for (let vmId of vmsids) {
      perfData[vmId] = {};
      perfData[vmId].cpuAvg = rawValues[vmId]?.cpu_utilization_cores?.avg;
      perfData[vmId].cpuMax = rawValues[vmId]?.cpu_utilization_cores_max?.max;
      perfData[vmId].virtualProcessor = lastValue[vmId]?.vcpu;
      perfData[vmId].cpuReadyAvg = rawValues[vmId]?.cpu_ready?.avg;
      perfData[vmId].cpuReadyMax = rawValues[vmId]?.cpu_ready?.max;
      perfData[vmId].memory_total = lastValue[vmId]?.mem_total;
      perfData[vmId].mem_util_avg = rawValues[vmId]?.mem_util?.avg;
      perfData[vmId].mem_util_max = rawValues[vmId]?.mem_util?.max;
      perfData[vmId].mem_used_avg = rawValues[vmId]?.mem_used?.avg;
      perfData[vmId].mem_used_max = rawValues[vmId]?.mem_used?.max;
      perfData[vmId].cpu_wait_avg =
        typeof rawValues[vmId]?.cpu_wait?.avg === "string" ? Number(rawValues[vmId]?.cpu_wait?.avg) : rawValues[vmId]?.cpu_wait?.avg;
      perfData[vmId].cpu_wait_max =
        typeof rawValues[vmId]?.cpu_wait?.max === "string" ? Number(rawValues[vmId]?.cpu_wait?.max) : rawValues[vmId]?.cpu_wait?.max;
      perfData[vmId].paging_rate_avg = rawValues[vmId]?.pagingRate?.avg;
      perfData[vmId].paging_rate_max = rawValues[vmId]?.pagingRate?.max;
      perfData[vmId].paging_space_avg = rawValues[vmId]?.pgs4?.avg;
      perfData[vmId].paging_space_max = rawValues[vmId]?.pgs4?.max;
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms.map(item => {
      return {
        item_id: item.item_id,
        cluster_id: item.parents[0].parent,
        cluster_name: item.parents[0]._parent.label,
        label: item.label,
        ...perfData[item.item_id],
      };
    });

    let vmTable = this.createCommonVmTable({ includeCpuReady: true });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpu_wait_avg, vm.cpu_wait_max);
      const memoryAdvice = this.getAdviseMemory(
        vm.memory_total,
        vm.paging_rate_avg,
        vm.paging_rate_max,
        vm.mem_util_avg,
        vm.mem_util_max,
        vm.paging_space_max
      );
      const cpuAdvice = this.getAdviseCpu(vm.cpuAvg, vm.cpuMax, vm.virtualProcessor);
      this.roundCpuValues(vm, cpuAdvice);
      let order = 0;
      let row: ITableColumn[];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm["cluster_name"] ?? null,
          url: vm["cluster_name"] ? URL.generate(this.hwType, "cluster", vm["cluster_id"]) : undefined,
        },
      ];

      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpuAvg));
      row.push(this.getTableCell(order++, vm.cpuMax));
      row.push(this.getTableCell(order++, vm.virtualProcessor));
      row.push(this.getTableCell(order++, vm.cpuReadyAvg));
      row.push(this.getTableCell(order++, vm.cpuReadyMax));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memory_total));
      if (vm.memory_total !== null && vm.memory_total !== undefined) {
        row.push(this.getTableCell(order++, vm.paging_space_max, memoryAdvice.statusPgsUtilPeak));
        row.push(this.getTableCell(order++, vm.paging_rate_avg, memoryAdvice.statusPgsAvrg));
        row.push(this.getTableCell(order++, vm.paging_rate_max, memoryAdvice.statusPgsPeak));
        row.push(this.getTableCell(order++, vm.mem_used_avg, memoryAdvice.statusMemAvrg));
        row.push(this.getTableCell(order++, vm.mem_used_max, memoryAdvice.statusMemPeak));
        row.push(this.getTableCell(order++, memoryAdvice.ram, memoryAdvice.status, memoryAdvice.statusTooltip));
        if (memoryColumnIndex < 0) memoryColumnIndex = order;
        row.push(this.getTableCell(order++, memoryAdvice.ramDiff));
        row.push(this.getTableCell(order++, vm.cpu_wait_avg, ioWaitAdvice.statusIoAvg));
        row.push(this.getTableCell(order++, vm.cpu_wait_max, ioWaitAdvice.statusIoPeak));
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        // if you change the number of columns of agent data, don't forget to edit the column constant
        const agentCollumn = 9;
        for (let i = 0; i < agentCollumn; i++) {
          row.push(this.getTableCell(order++, "-"));
        }
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  /**
   * Fetches and processes performance data for a list of virtual machines (VMs) and transforms it into a table view model.
   *
   * @param {Array} vms - An array of VM objects, where each object contains details such as item ID, properties, and parents.
   * @param {string} interval - A string representing the interval at which performance data should be retrieved.
   * @return {Promise<TableHeaderGroup>} A promise that resolves to a TableHeaderGroup representing the structured table view model for the provided VMs' performance data.
   */
  public async getAdvisorTablePowerVM(vms, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(
      vmsids,
      [
        "cpu_physical_cores",
        "cpu_physical_cores_max",
        "mem_total",
        "mem_util",
        "cpu_wait",
        "pagingRate",
        "pgs4",
        "cpu_utilization_cores",
        "cpu_utilization_cores_max",
        "mem_used",
      ],
      interval
    );

    let performanceBuilder = new PerformanceBuilder(["mem_total"], vmsids);
    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_HOUR);
    let perfData = {};
    let hasData = false;

    for (let vmId in rawValues) {
      perfData[vmId] = {};
      perfData[vmId].cpu_physical_cores_avg = rawValues[vmId]?.cpu_physical_cores?.avg;
      perfData[vmId].cpu_physical_cores_max = rawValues[vmId]?.cpu_physical_cores?.max;
      perfData[vmId].cpu_utilization_cores_avg = rawValues[vmId]?.cpu_utilization_cores?.avg;
      perfData[vmId].cpu_utilization_cores_max = rawValues[vmId]?.cpu_utilization_cores_max?.max;
      perfData[vmId].memory_total = lastValue[vmId]?.mem_total;
      perfData[vmId].mem_util_avg = rawValues[vmId]?.mem_util?.avg;
      perfData[vmId].mem_util_max = rawValues[vmId]?.mem_util?.max;
      perfData[vmId].mem_used_avg = rawValues[vmId]?.mem_used?.avg;
      perfData[vmId].mem_used_max = rawValues[vmId]?.mem_used?.max;
      perfData[vmId].cpu_wait_avg =
        typeof rawValues[vmId]?.cpu_wait?.avg === "string" ? Number(rawValues[vmId]?.cpu_wait?.avg) : rawValues[vmId]?.cpu_wait?.avg;
      perfData[vmId].cpu_wait_max =
        typeof rawValues[vmId]?.cpu_wait?.max === "string" ? Number(rawValues[vmId]?.cpu_wait?.max) : rawValues[vmId]?.cpu_wait?.max;
      perfData[vmId].paging_rate_avg = rawValues[vmId]?.pagingRate?.avg;
      perfData[vmId].paging_rate_max = rawValues[vmId]?.pagingRate?.max;
      perfData[vmId].paging_space_avg = rawValues[vmId]?.pgs4?.avg;
      perfData[vmId].paging_space_max = rawValues[vmId]?.pgs4?.max;
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }

    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    let vmTable = new TableHeaderGroup()
      .addHeader({ value: "LPAR", trim: false })
      .addHeader({ value: "Server", trim: false })
      .addHeader({ value: "Avg", group: "cpuPhys" })
      .addHeader({ value: "Max", group: "cpuPhys" })
      .addHeader({ value: "CPU Ent", number: true, decimal: 2, unit: UNIT.cpu_core, shortcut: "Core" })
      .addHeader({ value: "CPU", number: true, decimal: 0, unit: UNIT.cpu_core, shortcut: "Core" })
      .addHeader({ value: "Ent", decimal: 2, group: "cpuAdvise" })
      .addHeader({ value: "CPU", group: "cpuAdvise" })
      .addHeader({ value: "Diff", group: "cpuAdvise" })
      .addHeader({ value: "Memory", number: true, unit: UNIT.bytes, prefix: UNIT_PREFIX.gibi, decimal: 0 })
      .addHeader({ value: "Paging", number: true, unit: UNIT.percent, decimal: 0 })
      .addHeader({ value: "Avg", group: "pagingRate" })
      .addHeader({ value: "Max", group: "pagingRate" })
      .addHeader({ value: "Avg", group: "memoryUsed" })
      .addHeader({ value: "Max", group: "memoryUsed" })
      .addHeader({ value: "Advice", group: "ramAdvice" })
      .addHeader({ value: "Diff", group: "ramAdvice" })
      .addHeader({ value: "Avg", group: "IOWait" })
      .addHeader({ value: "Max", group: "IOWait" });
    const vmsData = vms
      .filter(vm => perfData[vm.item_id])
      .map(item => {
        const props = item.properties.reduce(
          (acc, prop) => {
            acc[prop.property_name] = Number(prop.property_value);
            return acc;
          },
          {} as Record<string, number>
        );
        let result = {
          item_id: item.item_id,
          server_id: item.parents[0].parent,
          server_name: item.parents[0]._parent.label,
          label: item.label,
          ...props,
          ...perfData[item.item_id],
        };
        if (!props["CurrentProcessingUnits"]) {
          result = {
            ...result,
            cpu_physical_cores_avg: perfData[item.item_id].cpu_utilization_cores_avg,
            cpu_physical_cores_max: perfData[item.item_id].cpu_utilization_cores_max,
          };
        } else {
          result = {
            ...result,
          };
        }
        return result;
      });

    vmTable.addGroup({
      id: "cpuPhys",
      group: "CPU Usage",
      number: true,
      decimal: 1,
      trim: false,
      unit: UNIT.cpu_core,
      shortcut: "Core",
    });

    vmTable.addGroup({
      id: "cpuAdvise",
      group: "CPU Advise",
      number: true,
      decimal: 0,
      trim: false,
      unit: UNIT.cpu_core,
      shortcut: "Core",
    });

    vmTable.addGroup({
      id: "pagingRate",
      group: "Paging Rate",
      number: true,
      unit: UNIT.bytes_per_second,
      prefix: UNIT_PREFIX.kibi,
      decimal: 0,
      trim: false,
    });

    vmTable.addGroup({
      id: "memoryUsed",
      group: "Memory Used",
      number: true,
      unit: UNIT.bytes,
      prefix: UNIT_PREFIX.gibi,
      decimal: 1,
      trim: false,
    });

    vmTable.addGroup({
      id: "IOWait",
      group: "IO Wait",
      number: true,
      decimal: 0,
      unit: UNIT.percent,
      trim: false,
    });

    vmTable.addGroup({
      id: "ramAdvice",
      group: "Memory Advice",
      number: true,
      decimal: 1,
      trim: false,
      unit: UNIT.bytes,
      prefix: UNIT_PREFIX.gibi,
    });

    vmTable.addGroup({
      id: "cpuAdvice",
      group: "CPU Advice",
      number: true,
      decimal: 2,
      trim: false,
      unit: UNIT.cpu_core,
      shortcut: "Core",
    });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      const ioWaitAdvice = this.getAdviseIoWait(vm.cpu_wait_avg, vm.cpu_wait_max);
      const memoryAdvice = this.getAdviseMemory(
        vm.memory_total,
        vm.paging_rate_avg,
        vm.paging_rate_max,
        vm.mem_util_avg,
        vm.mem_util_max,
        vm.paging_space_max
      );
      const cpuAdvice = this.getAdviseCpu(
        vm.cpu_physical_cores_avg,
        vm.cpu_physical_cores_max,
        vm.AllocatedVirtualProcessors ?? vm.CurrentProcessors,
        vm.CurrentProcessingUnits
      );
      vm.cpu_physical_cores_avg = this.roundTo(vm.cpu_physical_cores_avg, 1);
      vm.cpu_physical_cores_max = this.roundTo(vm.cpu_physical_cores_max, 1);
      vm.CurrentProcessingUnits = this.roundTo(vm.CurrentProcessingUnits, 2);
      vm.AllocatedVirtualProcessors = this.roundTo(vm.AllocatedVirtualProcessors, 0);
      vm.CurrentProcessors = this.roundTo(vm.CurrentProcessors, 0);
      this.roundCpuAdvice(cpuAdvice, vm.AllocatedVirtualProcessors ?? vm.CurrentProcessors);
      let order = 0;
      let row = [];

      row = [
        {
          order: order++,
          value: vm.label ?? null,
          url: vm ? URL.generate(this.hwType, "vm", vm.item_id) : undefined,
        },
        {
          order: order++,
          value: vm.server_name ?? null,
          url: vm.server_name ? URL.generate(this.hwType, "server", vm.server_id) : undefined,
        },
      ];
      let scoreRow = 0;
      row.push(this.getTableCell(order++, vm.cpu_physical_cores_avg));
      row.push(this.getTableCell(order++, vm.cpu_physical_cores_max));
      row.push(this.getTableCell(order++, vm.CurrentProcessingUnits ?? (vm.CurrentProcessors ? "-" : 0)));
      row.push(this.getTableCell(order++, vm.AllocatedVirtualProcessors ?? (vm.CurrentProcessors ? vm.CurrentProcessors : 0)));
      row.push(this.getTableCell(order++, cpuAdvice.entitlement, cpuAdvice.statusEnt, cpuAdvice.tooltipEnt));
      row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
      if (cpuColumnIndex < 0) cpuColumnIndex = order;
      row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
      row.push(this.getTableCell(order++, vm.memory_total));
      if (vm.memory_total !== null && vm.memory_total !== undefined) {
        row.push(this.getTableCell(order++, vm.paging_space_max, memoryAdvice.statusPgsUtilPeak));
        row.push(this.getTableCell(order++, vm.paging_rate_avg, memoryAdvice.statusPgsAvrg));
        row.push(this.getTableCell(order++, vm.paging_rate_max, memoryAdvice.statusPgsPeak));
        row.push(this.getTableCell(order++, vm.mem_used_avg, memoryAdvice.statusMemAvrg));
        row.push(this.getTableCell(order++, vm.mem_used_max, memoryAdvice.statusMemPeak));
        row.push(this.getTableCell(order++, memoryAdvice.ram, memoryAdvice.status, memoryAdvice.statusTooltip));
        if (memoryColumnIndex < 0) memoryColumnIndex = order;
        row.push(this.getTableCell(order++, memoryAdvice.ramDiff));
        row.push(this.getTableCell(order++, vm.cpu_wait_avg, ioWaitAdvice.statusIoAvg));
        row.push(this.getTableCell(order++, vm.cpu_wait_max, ioWaitAdvice.statusIoPeak));
        scoreRow = this.getScore(cpuAdvice, memoryAdvice, ioWaitAdvice);
      } else {
        // if you change the number of columns of agent data, don't forget to edit the column constant
        const agentCollumn = 9;
        for (let i = 0; i < agentCollumn; i++) {
          row.push(this.getTableCell(order++, "-"));
        }
        scoreRow = this.getScore(cpuAdvice);
      }

      this.pushMachine(rows, vm, row, scoreRow, cpuAdvice, memoryAdvice);
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }

  private createSavingsConfig(savings: AdvisorSavingsData): SavingsConfig {
    return {
      cpuColumnIndex: savings.cpuColumnIndex,
      cpuCoresSaved: savings.cpuCoresSaved,
      cpuCoresRequired: savings.cpuCoresRequired,
      cpuNetChange: savings.cpuNetChange,
      memoryColumnIndex: savings.memoryColumnIndex,
      memoryBytesSaved: savings.memoryBytesSaved,
      memoryBytesRequired: savings.memoryBytesRequired,
      memoryNetChange: savings.memoryNetChange,
    };
  }

  protected getScore(cpuAdvise?: cpuAdviceReturn, memoryAdvise?: memoryAdviceReturn, ioWaitAdvice?): number {
    let score = 0;

    if (cpuAdvise) {
      score += this.status[cpuAdvise.statusEnt]?.score ?? 0;
      score += this.status[cpuAdvise.statusVp]?.score ?? 0;
    }

    if (memoryAdvise) {
      score += this.status[memoryAdvise.statusPgsUtilPeak]?.score ?? 0;
      score += this.status[memoryAdvise.statusPgsAvrg]?.score ?? 0;
      score += this.status[memoryAdvise.statusPgsPeak]?.score ?? 0;
      score += this.status[memoryAdvise.statusMemAvrg]?.score ?? 0;
      score += this.status[memoryAdvise.statusMemPeak]?.score ?? 0;
      score += this.status[memoryAdvise.status]?.score ?? 0;
    }

    if (ioWaitAdvice) {
      score += this.status[ioWaitAdvice.statusIoAvg]?.score ?? 0;
      score += this.status[ioWaitAdvice.statusIoPeak]?.score ?? 0;
    }

    return score;
  }

  /**
   * Generates advisor table data for virtual machines (VMs) including CPU, memory, paging, and IO wait metrics.
   *
   * @param {Array} vms - An array of virtual machine objects
   * @param {number} start - The start timestamp (in epoch format) for fetching performance metrics.
   * @param {number} end - The end timestamp (in epoch format) for fetching performance metrics.
   * @return {Promise<TableHeaderGroup>} A promise that resolves to a `TableHeaderGroup` containing structured advisory data for all provided VMs.
   */
  public async getAdvisorTablePowerPool(vms: Array<any>, interval: TopInterval): Promise<AdvisorTableResult> {
    let vmsids = vms.map(item => item.item_id);

    let rawValues = await Top.exportTopDataByItemIdsMultipleMetrics(vmsids, ["utilizedProcUnits", "utilizedProcUnits_max"], interval);

    let performanceBuilder = new PerformanceBuilder(["assignedProcUnits", "configuredProcUnits"], vmsids);

    let lastValue = await performanceBuilder.getLastValues(LastValueInterval.LAST_VALUE);

    let hasData = false;
    let perfData = {};
    for (let vmId in rawValues) {
      perfData[vmId] = {};
      perfData[vmId].cpuAvg = rawValues?.[vmId]?.utilizedProcUnits?.avg ?? null;
      perfData[vmId].cpuMax = rawValues?.[vmId]?.utilizedProcUnits_max?.max ?? null;
      perfData[vmId].virtualProcessor = lastValue?.[vmId]?.assignedProcUnits ?? null;
      perfData[vmId].entitlement = lastValue?.[vmId]?.configuredProcUnits ?? null;
      hasData = this.checkAndRemoveEmptyVmData(perfData, vmId, hasData);
    }
    if (!hasData) {
      throw new errorNoAvailablePerfData(
        "The required data for the calculation has not yet been processed. It will be available the following day."
      );
    }

    //Transform data to simple hash
    const vmsData = vms
      .filter(vm => perfData[vm.item_id])
      .map(item => {
        return {
          item_id: item.item_id,
          server_id: item.parents[0].parent,
          server_name: item.parents[0]._parent.label,
          label: item.label,
          ...perfData[item.item_id],
        };
      });

    let vmTable = new TableHeaderGroup()
      .addHeader({ value: "Pool", trim: true, trimLength: 15 })
      .addHeader({ value: "Server", trim: true, trimLength: 15 })
      .addHeader({ value: "Avg", group: "cpuPhys" })
      .addHeader({ value: "Max", group: "cpuPhys" })
      .addHeader({ value: "CPU", number: true, decimal: 0 })
      .addHeader({ value: "CPU Ent", number: true, decimal: 2 })
      .addHeader({ value: "Ent", decimal: 2, group: "cpuAdvice" })
      .addHeader({ value: "Virtual", group: "cpuAdvice", decimal: 0 })
      .addHeader({ value: "CPU Diff", group: "cpuAdvice", decimal: 0 });
    vmTable.addGroup({
      id: "cpuPhys",
      group: "CPU Phys",
      number: true,
      decimal: 1,
      trim: false,
      shortcut: "Core",
    });

    vmTable.addGroup({
      id: "cpuAdvice",
      group: "CPU Advice",
      number: true,
      decimal: 0,
      trim: false,
    });

    let rows = [];
    let cpuColumnIndex = -1; let memoryColumnIndex = -1;
    vmsData.forEach(vm => {
      if (vm.virtualProcessor !== undefined) {
        const cpuAdvice = this.getAdviseCpu(
          vm.cpuAvg,
          vm.cpuMax,
          vm.virtualProcessor,
          vm.entitlement
        );
        vm.entitlement = this.roundTo(vm.entitlement, 2);
        this.roundCpuValues(vm, cpuAdvice);
        let order = 0;
        let row = [];

        row = [
          {
            order: order++,
            value: vm.label ?? null,
            url: vm ? URL.generate(this.hwType, "pool", vm.item_id) : undefined,
          },
          {
            order: order++,
            value: vm.server_name ?? null,
            url: vm.server_name ? URL.generate(this.hwType, "server", vm.server_id) : undefined,
          },
        ];
        row.push(this.getTableCell(order++, vm.cpuAvg));
        row.push(this.getTableCell(order++, vm.cpuMax));
        row.push(this.getTableCell(order++, vm.virtualProcessor));
        row.push(this.getTableCell(order++, vm.entitlement));
        row.push(this.getTableCell(order++, cpuAdvice.entitlement, cpuAdvice.statusEnt, cpuAdvice.tooltipEnt));
        row.push(this.getTableCell(order++, cpuAdvice.virtualProcessor, cpuAdvice.statusVp, cpuAdvice.tooltipVp));
        if (cpuColumnIndex < 0) cpuColumnIndex = order;
        row.push(this.getTableCell(order++, cpuAdvice.VPDiff));
        let scoreRow = this.getScore(cpuAdvice);
        this.pushMachine(rows, vm, row, scoreRow, cpuAdvice);
      }
    });

    return this.finalizeTableWithSavings(rows, vmTable, cpuColumnIndex, memoryColumnIndex);
  }
}
