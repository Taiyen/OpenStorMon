import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addPhysicalTapeUsageTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalTapeHardwareListPage } from "../base/CyberneticsVtlPhysicalTapeHardwareListPage";

export class CyberneticsvtlPhysicaltapestotalsPage extends CyberneticsVtlPhysicalTapeHardwareListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "physical_tape" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Tape Lifetime Loads";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_tape", ids);
    addPhysicalTapeUsageTabs(tabFactory, true);
    return tabFactory.getTabs();
  }
}
