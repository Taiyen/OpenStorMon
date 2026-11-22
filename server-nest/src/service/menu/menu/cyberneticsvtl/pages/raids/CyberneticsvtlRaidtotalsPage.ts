import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addCyraidPerformanceTabs } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlRaidtotalsPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL CYRAID Totals - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "raid", [this.itemId]);
    addCyraidPerformanceTabs(tabFactory);
    return tabFactory.getTabs();
  }
}
