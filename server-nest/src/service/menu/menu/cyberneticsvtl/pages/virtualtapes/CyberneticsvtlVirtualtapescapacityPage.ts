import { ClassKey } from "@xormon/common/constants/class.constants";
import { METRIC_AGGREGATE } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { CapacityTableBuilder } from "../../../CapacityTableBuilder";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { queryValue } from "../../helpers/CyberneticsVtlMenuHelpers";
import { CyberneticsVtlMembershipResolver } from "../../resolvers/CyberneticsVtlMembershipResolver";
import { addVirtualTapeCapacityTab } from "../../helpers/CyberneticsVtlChartHelpers";

export class CyberneticsvtlVirtualtapescapacityPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    return "Cybernetics VTL Virtual Tapes Capacity";
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const logicalLibraryItemId = queryValue(this.request, "logical_library_id");
    const poolItemId = queryValue(this.request, "pool_id");
    const repository = new TapeLibraryRepository();
    const resolver = new CyberneticsVtlMembershipResolver(repository);
    const tapes =
      queryValue(this.request, "unresolved") === "1"
        ? (await resolver.unresolvedVirtualTapeItems(this.itemId)).items
        : queryValue(this.request, "unassigned") === "1"
          ? (await resolver.unassignedVirtualTapeItems(this.itemId)).items
          : logicalLibraryItemId
            ? (await resolver.virtualTapeItems(logicalLibraryItemId)).items
            : poolItemId
              ? (await resolver.virtualTapePoolItems(poolItemId)).items
              : await repository.findBySubsystem("data_cartridge", this.itemId, CYBERNETICS_VTL);
    const tapeIds = tapes.map(tape => tape.item_id);
    if (tapeIds.length === 0) return [];

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "data_cartridge", tapeIds);
    tabFactory.addContentSubtab("Capacity", "vtl-virtual-tape-capacity-usage", "Usage", [await this.createUsageTable(tapeIds)]);
    addVirtualTapeCapacityTab(tabFactory, true);
    // The Usage table is the scalable per-tape percentage view. A graph here
    // would create one historical line per cartridge and has no valid sum.
    tabFactory.addSubtab(
      "Capacity",
      "vtl-virtual-tape-capacity-preallocated",
      "Preallocated",
      {
        metric: "capacity_preallocated",
        default: MPDefault.LINE,
        aggregate: METRIC_AGGREGATE.sum,
      },
      { label: "Virtual Tapes Capacity", setAggregated: true }
    );
    tabFactory.addSubtab(
      "Data Efficiency",
      "vtl-virtual-tape-compression-ratio",
      "Compression Ratio",
      {
        metric: "compression_ratio",
        default: MPDefault.LINE,
      },
      { label: "Virtual Tapes", setAggregated: true }
    );
    tabFactory.addSubtab(
      "Data Efficiency",
      "vtl-virtual-tape-dedupe-ratio",
      "Dedupe Ratio",
      {
        metric: "dedupe_ratio",
        default: MPDefault.LINE,
      },
      { label: "Virtual Tapes", setAggregated: true }
    );
    // Missing per-drive samples must not be presented as a complete total.
    tabFactory.addTab(
      "Data",
      [
        {
          metric: "mounted_drive_read",
          color: Color.metric.read,
          default: MPDefault.READ_LINE,
          label: "Read",
          aggregate: METRIC_AGGREGATE.sum,
        },
        {
          metric: "mounted_drive_write",
          color: Color.metric.write,
          default: MPDefault.WRITE_LINE,
          label: "Write",
          aggregate: METRIC_AGGREGATE.sum,
        },
      ],
      { label: "Mounted Virtual Tapes - Available Measurements", setAggregated: true }
    );
    return tabFactory.getTabs();
  }

  /**
   * This is intentionally a table rather than a topology. A VTL can contain
   * thousands of virtual tapes, so capacity stays a searchable/sortable list
   * of the tape and its capacity gauges only. Library, pool, mount and status
   * belong to Configuration; they are deliberately not mixed into this view.
   */
  private async createUsageTable(tapeIds: string[]): Promise<Box> {
    const table = new CapacityTableBuilder("cyberneticsvtl-virtual-tapes-capacity", "data_cartridge", this.request)
      .setItemLabel("Virtual Tape")
      .addItems(tapeIds)
      .addMetric("capacity_total", "Total")
      .addMetric("capacity_used", "Used")
      .addMetric("capacity_free", "Free")
      .addMetric("capacity_used_percent", "Usage", true);

    table.setSortIndex(4);
    return table.generateBox();
  }
}
