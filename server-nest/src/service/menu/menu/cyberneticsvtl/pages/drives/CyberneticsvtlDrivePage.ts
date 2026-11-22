import { ClassKey } from "@xormon/common/constants/class.constants";
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab, TextBox } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryDriveChartGanttPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlDrivePage extends TapeLibraryDriveChartGanttPage {
  public readonly hwType: string = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getContent(): Promise<Tab<Box>[]> {
    try {
      const tabs: Tab<Box>[] = [];
      const ganttTab = await this.createGanttTab();
      if (ganttTab) tabs.push(ganttTab);

      const dataTab = await this.createDataTab();
      if (dataTab) tabs.push(dataTab);

      return tabs;
    } catch (error) {
      return [
        {
          title: "Error",
          content: [
            {
              type: BOX_TYPE.TextBox,
              text: `Error loading drive data: ${error.message}`,
            } as TextBox,
          ],
        },
      ];
    }
  }

  private async createGanttTab(): Promise<Tab<Box> | null> {
    const ganttDiagram = await this.createDriveGanttDiagram();
    return {
      title: "Drive Usage",
      content: [
        {
          type: BOX_TYPE.TextBox,
          text: "Drive Operational Timeline",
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

  private async createDataTab(): Promise<Tab<Box> | null> {
    const tabFactory = new TabFactory(ClassKey.TAPE, this.hwType as any, "drive", [this.itemId]);
    tabFactory.addTab("Data", [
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
    ]);

    const tabs = tabFactory.getTabs();
    return tabs.length > 0 ? (tabs[0] as Tab<Box>) : null;
  }

  protected async getDriveInfo(): Promise<any> {
    const itemInfo = await this.repository.getItemInfo(this.itemId);
    if (!itemInfo) return null;
    return {
      id: itemInfo.item_id,
      location: itemInfo.label,
      driveName: itemInfo.label,
      ...itemInfo,
    };
  }
}
