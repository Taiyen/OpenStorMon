import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addPoolCapacityTabs } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlPoolcapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Virtual Tape Pool Capacity - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "pool", [this.itemId]);
    addPoolCapacityTabs(tabFactory);
    return tabFactory.getTabs();
  }
}
