import { ClassKey } from "@xormon/common/constants/class.constants";
import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryMenuType, TapeLibraryRepository, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { addVirtualTapeCapacityTab } from "../../helpers/CyberneticsVtlChartHelpers";

/**
 * A tape's capacity is native VTL data.  Its throughput is only shown while
 * mounted: the API reports it on the drive, so the collector preserves this
 * as explicit point-in-time attribution rather than pretending it is a
 * lifetime per-tape counter.
 */
export class CyberneticsvtlVirtualtapePage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CAPACITY, group_id);
  }

  protected async getPageTitle(): Promise<string> {
    const tape = await new TapeLibraryRepository().getItemInfo(this.itemId);
    return `Cybernetics VTL Virtual Tape - ${tape?.label || this.itemId}`;
  }

  protected async getContent(): Promise<Tab<Box>[]> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "data_cartridge", [this.itemId]);
    addVirtualTapeCapacityTab(tabFactory);
    tabFactory.addTab(
      "Used %",
      {
        metric: "capacity_used_percent",
        default: MPDefault.LINE,
      },
      { label: "Capacity Used %" }
    );
    tabFactory.addTab(
      "Preallocated",
      {
        metric: "capacity_preallocated",
        default: MPDefault.LINE,
      },
      { label: "Capacity Preallocated" }
    );
    tabFactory.addTab(
      "Data Efficiency",
      [
        { metric: "compression_ratio", default: MPDefault.LINE, label: "Compression" },
        { metric: "dedupe_ratio", default: MPDefault.LINE, label: "Dedupe" },
      ],
      { label: "Data Efficiency" }
    );
    tabFactory.addTab(
      "Data",
      [
        {
          metric: "mounted_drive_read",
          color: Color.metric.read,
          default: MPDefault.READ_LINE,
          label: "Read",
        },
        { metric: "mounted_drive_write", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write" },
      ],
      { label: "Mounted Drive Data" }
    );
    return tabFactory.getTabs();
  }
}
