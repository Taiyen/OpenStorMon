import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addStoragePerformanceTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalStorageListPage } from "../base/CyberneticsVtlPhysicalStorageListPage";

export class CyberneticsvtlStoragediskstotalsPage extends CyberneticsVtlPhysicalStorageListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "storage_disk" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Disk Storage Totals";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "storage_disk", ids);
    addStoragePerformanceTabs(tabFactory, { temperature: true }, true);
    return tabFactory.getTabs();
  }
}
