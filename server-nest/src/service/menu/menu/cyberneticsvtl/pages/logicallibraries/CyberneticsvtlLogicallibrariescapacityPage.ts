import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addLogicalLibraryCapacityTab } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlLogicallibrariescapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Logical Libraries Capacity";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const libraries = await new TapeLibraryRepository().findBySubsystem("logicallibrary", this.itemId, CYBERNETICS_VTL);
    const libraryIds = libraries.map(library => library.item_id);
    if (libraryIds.length === 0) return [];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "logicallibrary", libraryIds);
    tabFactory.addContentSubtab("Capacity", "vtl-logical-capacity-usage", "Usage", [await this.createUsageTable(libraryIds)]);
    addLogicalLibraryCapacityTab(tabFactory, true);
    tabFactory.addSubtab(
      "Capacity",
      "vtl-logical-capacity-used-percent",
      "Used %",
      {
        metric: "capacity_used_percent",
        default: MPDefault.LINE,
      },
      { label: "Logical Libraries", setAggregated: true }
    );
    tabFactory.addSubtab(
      "Capacity",
      "vtl-logical-capacity-preallocated",
      "Preallocated",
      {
        metric: "capacity_preallocated",
        default: MPDefault.LINE,
      },
      { label: "Logical Libraries", setAggregated: true }
    );
    tabFactory.addTab(
      "Tapes",
      {
        metric: "tapes_total",
        default: MPDefault.LINE,
      },
      { label: "Logical Libraries", setAggregated: true }
    );
    return tabFactory.getTabs();
  }

  private async createUsageTable(libraryIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-logical-libraries-capacity", "logicallibrary", this.request)
      .setItemLabel("Logical Library")
      .addItems(libraryIds)
      .addMetric("capacity_total", "Total")
      .addMetric("capacity_used", "Used")
      .addMetric("capacity_free", "Free")
      .addMetric("capacity_used_percent", "Usage", true)
      .addMetric("tapes_total", "Virtual Tapes");

    table.setSortIndex(4);
    return table.generateBox();
  }
}
