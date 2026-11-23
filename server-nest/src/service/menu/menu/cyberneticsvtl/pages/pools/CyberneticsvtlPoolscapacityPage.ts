import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addPoolCapacityTabs } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlPoolscapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Virtual Tape Pools Capacity - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const repository = new TapeLibraryRepository();
    const pools = await repository.findBySubsystem("pool", this.itemId, CYBERNETICS_VTL);
    const poolIds = pools.map(pool => pool.item_id);
    if (poolIds.length === 0) {
      return [];
    }

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "pool", poolIds);
    tabFactory.addContentSubtab("Capacity", "vtl-pool-capacity-usage", "Usage", [await this.createUsageTable(poolIds)]);
    addPoolCapacityTabs(tabFactory, true);

    return tabFactory.getTabs();
  }

  private async createUsageTable(poolIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-pools-capacity", "pool", this.request)
      .setItemLabel("Virtual Tape Pool")
      .addItems(poolIds)
      .addMetric("capacity_total", "Total")
      .addMetric("capacity_used", "Used")
      .addMetric("capacity_free", "Free")
      .addMetric("capacity_used_percent", "Usage", true)
      .addMetric("capacity_preallocated", "Preallocated")
      .addMetric("tapes_total", "Tapes");

    table.setSortIndex(4);
    return table.generateBox();
  }
}
