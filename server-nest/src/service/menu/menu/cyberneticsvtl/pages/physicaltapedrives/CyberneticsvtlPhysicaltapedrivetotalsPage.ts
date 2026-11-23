import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { mappedVirtualDriveItemIds } from "../../helpers/CyberneticsVtlMenuHelpers";
import { addPhysicalTapeDrivePerformanceTabs, addMappedVirtualDrivePerformanceTabs } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlPhysicaltapedrivetotalsPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Physical Tape Drive Totals - ${this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const repository = new TapeLibraryRepository();
    const physicalDriveTabs = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_tape_drive", [this.itemId]);
    addPhysicalTapeDrivePerformanceTabs(physicalDriveTabs);

    const virtualDriveIds = await mappedVirtualDriveItemIds(repository, [this.itemId]);
    if (virtualDriveIds.length === 0) return physicalDriveTabs.getTabs();

    const virtualDriveTabs = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "drive", virtualDriveIds);
    addMappedVirtualDrivePerformanceTabs(virtualDriveTabs);
    return [...virtualDriveTabs.getTabs(), ...physicalDriveTabs.getTabs()];
  }
}
