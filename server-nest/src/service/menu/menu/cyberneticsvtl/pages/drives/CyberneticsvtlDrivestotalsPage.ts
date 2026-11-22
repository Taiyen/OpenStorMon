import { ClassKey } from "@xormon/common/constants/class.constants";
import { BOX_TYPE } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { CyberneticsVtlMembershipResolver } from "../../resolvers/CyberneticsVtlMembershipResolver";

export class CyberneticsvtlDrivestotalsPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Virtual Tape Drives Totals";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const repository = new TapeLibraryRepository();
    const scopeItem = await repository.getItemInfo(this.itemId);
    const drives =
      scopeItem?.subsystem === "logicallibrary"
        ? (await new CyberneticsVtlMembershipResolver(repository).virtualDriveItems(this.itemId)).items
        : await repository.findBySubsystem("drive", this.itemId, CYBERNETICS_VTL);
    const driveIds = drives.map(drive => drive.item_id);
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "drive", driveIds);
    const totalFactory = new TabFactory(
      ClassKey.TAPE,
      CYBERNETICS_VTL,
      scopeItem?.subsystem === "logicallibrary" ? "logicallibrary" : "device",
      [this.itemId]
    );
    tabFactory.addContentSubtab("Data", "vtl-drive-data-total", "Total", [
      totalFactory.buildBox(
        [
          {
            metric: "read",
            color: Color.metric.read,
            default: MPDefault.READ_LINE,
            label: "Read",
          },
          {
            metric: "write",
            color: Color.metric.write,
            default: MPDefault.WRITE_LINE,
            label: "Write",
          },
        ],
        BOX_TYPE.FourGraphBox,
        undefined,
        { label: "All Drives" }
      ),
    ]);
    if (driveIds.length === 0) return tabFactory.getTabs();
    tabFactory.addSubtab(
      "Data",
      "vtl-drive-data-read",
      "Read",
      {
        metric: "read",
        color: Color.metric.read,
        default: MPDefault.LINE,
      },
      { label: "Drives", setAggregated: true }
    );
    tabFactory.addSubtab(
      "Data",
      "vtl-drive-data-write",
      "Write",
      {
        metric: "write",
        color: Color.metric.write,
        default: MPDefault.LINE,
      },
      { label: "Drives", setAggregated: true }
    );
    return tabFactory.getTabs();
  }
}
