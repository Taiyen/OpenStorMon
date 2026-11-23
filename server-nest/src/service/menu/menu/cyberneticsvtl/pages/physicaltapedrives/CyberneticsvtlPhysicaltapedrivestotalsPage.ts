import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { TabFactory } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { mappedVirtualDriveItemIds } from "../../helpers/CyberneticsVtlMenuHelpers";
import { addPhysicalTapeDrivePerformanceTabs, addMappedVirtualDrivePerformanceTabs } from "../../helpers/CyberneticsVtlChartHelpers";
import { CyberneticsVtlPhysicalTapeHardwareListPage } from "../base/CyberneticsVtlPhysicalTapeHardwareListPage";

export class CyberneticsvtlPhysicaltapedrivestotalsPage extends CyberneticsVtlPhysicalTapeHardwareListPage {
  public readonly hwType = CYBERNETICS_VTL;
  protected readonly subsystem = "physical_tape_drive" as const;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Physical Tape Drive Totals";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const ids = await this.getItemIds();
    if (ids.length === 0) return [];
    const repository = new TapeLibraryRepository();
    const physicalDriveTabs = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "physical_tape_drive", ids);
    addPhysicalTapeDrivePerformanceTabs(physicalDriveTabs, true);

    const virtualDriveIds = await mappedVirtualDriveItemIds(repository, ids);
    if (virtualDriveIds.length === 0) return physicalDriveTabs.getTabs();

    const virtualDriveTabs = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "drive", virtualDriveIds);
    addMappedVirtualDrivePerformanceTabs(virtualDriveTabs, true);
    return [...virtualDriveTabs.getTabs(), ...physicalDriveTabs.getTabs()];
  }
}
