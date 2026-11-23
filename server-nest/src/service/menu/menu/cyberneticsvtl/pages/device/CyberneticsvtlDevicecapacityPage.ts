import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addStandardCapacityTab } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlDevicecapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Virtual Tape Capacity - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "device", [this.itemId]);
    addStandardCapacityTab(tabFactory, { label: "Virtual Tape Capacity" });
    tabFactory.addTab("Used %", { metric: "capacity_used_percent", default: MPDefault.LINE }, { label: "Capacity Used %" });

    return tabFactory.getTabs();
  }
}
