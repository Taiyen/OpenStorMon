import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addCyraidCapacityTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalStorageListPage } from "../base/CyberneticsVtlPhysicalStorageListPage";

export class CyberneticsvtlRaidscapacityPage extends CyberneticsVtlPhysicalStorageListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "raid" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL CYRAID Capacity";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "raid", ids);
    tabFactory.addContentSubtab("Capacity", "vtl-raid-capacity-usage", "Usage", [await this.createUsageTable(ids)]);
    addCyraidCapacityTabs(tabFactory, true);
    return tabFactory.getTabs();
  }

  private async createUsageTable(itemIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-raids-capacity", "raid", this.request)
      .setItemLabel("CYRAID Array")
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
