import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Request } from "express";
import { AbstractDeviceHealthStatusPage } from "../../../tapelibrary/base/AbstractDeviceHealthStatusPage";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlDevicehealthstatusPage extends AbstractDeviceHealthStatusPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getHwType(): string {
    return this.hwType;
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    try {
      const healthData = await this.loadDeviceHealthStatusData();
      if (healthData) {
        tabs.push(await this.createHealthStatusTab(healthData));
      } else {
        tabs.push(this.createNoDataTab("No health status data available"));
      }
    } catch (error) {
      tabs.push(this.createErrorTab(error));
    }
    return tabs;
  }
}
