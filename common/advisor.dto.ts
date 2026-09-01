export class AdvisorPerfData {
  cpuAvg: number;
  cpuMax: number;
  virtualProcessor: number;
  pagingRateMax?: number;
  pagingRateAvg?: number
  pagingSpaceAvg?: number;
  pagingSpaceMax?: number;
  memoryUsage?: number
  cpuWaitAvg?: number;
  cpuWaitMax?: number;
  memoryTotal: number;
  memoryUsageMax: number;
  memoryUsageAvg: number;
  memoryUsedAvg?: number ;
  memoryUsedMax?: number ;
}

export class NutanixAdvisorPerfData extends AdvisorPerfData { }

export class ProxmoxAdvisorPerfData extends AdvisorPerfData { }

export class WindowsAdvisorPerfData extends AdvisorPerfData { }
