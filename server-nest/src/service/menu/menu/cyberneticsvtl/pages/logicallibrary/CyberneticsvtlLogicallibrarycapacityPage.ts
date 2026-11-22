import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addLogicalLibraryCapacityTab } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlLogicallibrarycapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Logical Library Capacity - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "logicallibrary", [this.itemId]);
    addLogicalLibraryCapacityTab(tabFactory);
    tabFactory.addTab(
      "Used %",
      {
        metric: "capacity_used_percent",
        default: MPDefault.LINE,
      },
      { label: "Capacity Used %" }
    );
    tabFactory.addTab(
      "Preallocated",
      {
        metric: "capacity_preallocated",
        default: MPDefault.LINE,
      },
      { label: "Capacity Preallocated" }
    );
    tabFactory.addTab(
      "Tapes",
      {
        metric: "tapes_total",
        default: MPDefault.LINE,
      },
      { label: "Virtual Tapes" }
    );
    return tabFactory.getTabs();
  }
}
