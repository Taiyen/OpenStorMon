import { ClassKey } from "@xormon/common/constants/class.constants";
import { METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlLogicallibrariestotalsPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOTALS, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Logical Libraries Totals";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const libraries = await new TapeLibraryRepository().findBySubsystem("logicallibrary", this.itemId, CYBERNETICS_VTL);
    const libraryIds = libraries.map(library => library.item_id);
    if (libraryIds.length === 0) return [];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "logicallibrary", libraryIds);
    tabFactory.addTab(
      "Data",
      [
        // The shared Tape chart convention is Read below zero and Write above
        // zero.  Aggregate each direction separately; data_rate would hide
        // their ratio and duplicate these two lines.
        {
          metric: "read",
          color: Color.metric.read,
          default: MPDefault.READ_LINE,
          aggregate: METRIC_AGGREGATE.sum,
          label: "Read",
        },
        {
          metric: "write",
          color: Color.metric.write,
          default: MPDefault.WRITE_LINE,
          aggregate: METRIC_AGGREGATE.sum,
          label: "Write",
        },
      ],
      { label: "Data", setAggregated: true }
    );
    tabFactory.addTab(
      "Drives",
      [
        { metric: "drives_total", default: MPDefault.LINE },
        { metric: "drives_with_cartridge", default: MPDefault.LINE },
      ],
      { label: "Logical Libraries", setAggregated: true }
    );

    return tabFactory.getTabs();
  }
}
