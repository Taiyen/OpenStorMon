import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addPhysicalTapeCapacityTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalTapeHardwareListPage } from "../base/CyberneticsVtlPhysicalTapeHardwareListPage";

export class CyberneticsvtlPhysicaltapescapacityPage extends CyberneticsVtlPhysicalTapeHardwareListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "physical_tape" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Tape Capacity";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];

    const tabs: Tab<Box>[] = [
      {
        title: "Usage",
        content: [await this.createUsageTable(ids)],
      },
    ];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_tape", ids);
    addPhysicalTapeCapacityTabs(tabFactory, true);
    return [...tabs, ...tabFactory.getTabs()];
  }

  private async createUsageTable(itemIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-physical-tapes-capacity", "physical_tape", this.request)
      .setItemLabel("Physical Tape")
      .addItems(itemIds)
      .addMetric("capacity_total", "Total")
      .addMetric("capacity_used", "Used")
      .addMetric("capacity_free", "Free")
      .addMetric("capacity_used_percent", "Usage", true);

    table.setSortIndex(4);
    return table.generateBox();
  }
}
