import { TapeComponentHandler, TapeComponentType, TapeLibraryData } from "../../tape-core/interfaces/TapeTypes";
import { HealthStatusItem } from "../../tape-core/base/ComponentHandler";
import { ConfigurationItem, MetricItems } from "../helpers/CyberneticsVtlDataContext";

// VTL-specific families stay local; tape-core has no pool or storage handlers.
export type CyberneticsVtlComponentType =
  | Extract<TapeComponentType, "library" | "logicallibraries" | "drives" | "data_cartridges">
  | "raids"
  | "storage_disks"
  | "physical_libraries"
  | "physical_tape_drives"
  | "physical_tapes"
  | "pools"
  | "replication"
  | "virtual_tape_quota";

export type CyberneticsVtlPerformanceSubsystem =
  | "device"
  | "logicallibrary"
  | "drive"
  | "pool"
  | "data_cartridge"
  | "raid"
  | "storage_disk"
  | "physical_library"
  | "physical_tape_drive"
  | "physical_tape";

export type CyberneticsVtlHealthStatus = Omit<HealthStatusItem, "status"> & { status: string };

export interface CyberneticsVtlComponentHandler extends Omit<TapeComponentHandler<ConfigurationItem>, "componentType"> {
  readonly componentType: CyberneticsVtlComponentType;
  readonly performanceSubsystem?: CyberneticsVtlPerformanceSubsystem;
  generatePerformance?(data: TapeLibraryData, hostcfgId: string, timestamp: string): MetricItems;
  generateHealthStatus(data: TapeLibraryData, hostcfgId: string): CyberneticsVtlHealthStatus[];
}
