import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { createPhysicalLibraryInventoryTable } from "../../helpers/CyberneticsVtlMenuHelpers";
import { addPhysicalLibraryInventoryTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalTapeHardwareListPage } from "../base/CyberneticsVtlPhysicalTapeHardwareListPage";

export class CyberneticsvtlPhysicallibrariestotalsPage extends CyberneticsVtlPhysicalTapeHardwareListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "physical_library" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Tape Library Inventory";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];
    const repository = new TapeLibraryRepository();
    const inventoryTable: Tab<Box> = {
      title: "Current Inventory",
      content: [await createPhysicalLibraryInventoryTable(repository, ids, this.group_id)],
    };
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_library", ids);
    addPhysicalLibraryInventoryTabs(tabFactory, true);
    return [inventoryTable, ...tabFactory.getTabs()];
  }
}
