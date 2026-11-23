import { ClassKey } from "@xormon/common/constants/class.constants";
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab, TextBox } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryDrivesChartGanttPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";
import { CyberneticsVtlMembershipResolver } from "../../resolvers/CyberneticsVtlMembershipResolver";

export class CyberneticsvtlLogicallibrarytotalsPage extends TapeLibraryDrivesChartGanttPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Logical Library Totals - ${this.itemId}`;
  }

  protected async getDrivesForLogicalLibrary(): Promise<any[]> {
    // This inherited method name is generic TapeCore terminology. VTL drive
    // membership is resolved from its canonical Logical Library property so
    // a reassigned drive cannot remain in the former library's chart.
    return (await new CyberneticsVtlMembershipResolver(this.repository).virtualDriveItems(this.itemId)).items;
  }

  protected async getLogicalLibraryInfo(): Promise<any> {
    const logicalLibrary = await this.repository.getItemInfo(this.itemId);
    return {
      id: this.itemId,
      name: logicalLibrary?.label || this.itemId,
    };
  }

  protected getRefreshPageType(): string {
    return "logical-library-totals";
  }

  async getContent(): Promise<Tab<Box>[]> {
    const tabs: Tab<Box>[] = [];
    const ganttTab = await this.createGanttTab();
    if (ganttTab) tabs.push(ganttTab);

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "logicallibrary", [this.itemId]);
    tabFactory.addTab(
      "Data",
      [
        { metric: "read", color: Color.metric.read, default: MPDefault.READ_LINE, label: "Read" },
        { metric: "write", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write" },
      ],
      { label: "Data" }
    );
    return [...tabs, ...(tabFactory.getTabs() as Tab<Box>[])];
  }

  private async createGanttTab(): Promise<Tab<Box>> {
    const ganttDiagram = await this.createDriveGanttDiagram();
    return {
      title: "Drive Usage",
      content: [
        {
          type: BOX_TYPE.TextBox,
          text: "Drives Operational Timeline",
          styleClass: TEXT_STYLE_CLASS.h2,
        } as TextBox,
        ganttDiagram ||
          ({
            type: BOX_TYPE.TextBox,
            text: "No drive activity data available",
          } as TextBox),
      ],
    };
  }
}
