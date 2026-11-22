import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { createPhysicalLibraryInventoryTable } from "../../helpers/CyberneticsVtlMenuHelpers";
import { addPhysicalLibraryInventoryTabs } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlPhysicallibrarytotalsPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Physical Tape Library Inventory - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const repository = new TapeLibraryRepository();
    const inventoryTable: Tab<Box> = {
      title: "Current Inventory",
      content: [await createPhysicalLibraryInventoryTable(repository, [this.itemId], this.group_id)],
    };
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_library", [this.itemId]);
    addPhysicalLibraryInventoryTabs(tabFactory);
    return [inventoryTable, ...tabFactory.getTabs()];
  }
}
