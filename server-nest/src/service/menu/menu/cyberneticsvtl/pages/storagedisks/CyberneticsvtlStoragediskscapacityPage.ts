import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addPhysicalStorageCapacityTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalStorageListPage } from "../base/CyberneticsVtlPhysicalStorageListPage";

export class CyberneticsvtlStoragediskscapacityPage extends CyberneticsVtlPhysicalStorageListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "storage_disk" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Disk Storage Capacity";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "storage_disk", ids);
    tabFactory.addContentSubtab("Capacity", "vtl-storage-disk-capacity-usage", "Usage", [await this.createUsageTable(ids)]);
    addPhysicalStorageCapacityTabs(tabFactory, true);
    return tabFactory.getTabs();
  }

  private async createUsageTable(itemIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-storage-disks-capacity", "storage_disk", this.request)
      .setItemLabel("Disk")
      .addItems(itemIds)
      .addMetric("capacity_total", "Total")
      .addMetric("capacity_used", "Used")
      .addMetric("capacity_free", "Free")
      .addMetric("capacity_used_percent", "Usage", true)
      .addMetric("raw_capacity_total", "Raw")
      .addMetric("capacity_reclaimable", "Reclaimable");

    table.setSortIndex(4);
    return table.generateBox();
  }
}
