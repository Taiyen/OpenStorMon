import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addCyraidPerformanceTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalStorageListPage } from "../base/CyberneticsVtlPhysicalStorageListPage";

export class CyberneticsvtlRaidstotalsPage extends CyberneticsVtlPhysicalStorageListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "raid" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL CYRAID Totals";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "raid", ids);
    addCyraidPerformanceTabs(tabFactory, true);
    return tabFactory.getTabs();
  }
}
