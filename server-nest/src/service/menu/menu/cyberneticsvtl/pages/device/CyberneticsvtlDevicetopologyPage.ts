import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { Topology } from "../../../Topology";
import { TapeLibraryMenuType, TapeLibrarySectionPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlDevicetopologyPage extends TapeLibrarySectionPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.TOPOLOGY, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  protected async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Device Topology - ${this.itemId}`;
  }

  async getContent(): Promise<Tab<Box>[]> {
    const topologyTab = await Topology.getTopologyRequestTab(this.hwType, undefined, this.itemId, "Topology");
    return [topologyTab];
  }
}
