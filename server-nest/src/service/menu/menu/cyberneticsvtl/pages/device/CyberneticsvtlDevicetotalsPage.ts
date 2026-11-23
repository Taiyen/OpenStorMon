import { ClassKey } from "@xormon/common/constants/class.constants";
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { Box, Tab, TextBox } from "@xormon/common/pageResponse.dto";
import { Color } from "@const/color.constants";
import { Request } from "express";
import { Summary } from "../../../Summary";
import { TabFactory, MPDefault } from "../../../TabFactory";
import { TapeLibraryDrivesChartGanttPage } from "../../../tapelibrary";
import { CYBERNETICS_VTL } from "../../constants";

export class CyberneticsvtlDevicetotalsPage extends TapeLibraryDrivesChartGanttPage {
  public readonly hwType = CYBERNETICS_VTL;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPageTitle(): Promise<string> {
    return `Cybernetics VTL Device Summary - ${this.itemId}`;
  }

  protected getRefreshPageType(): string {
    return "device-totals";
  }

  protected async getDrivesForLogicalLibrary(): Promise<any[]> {
    return this.repository.getDrives(this.itemId, this.hwType);
  }

  protected async getLogicalLibraryInfo(): Promise<any> {
    const device = await this.repository.getItemInfo(this.itemId);
    return { id: this.itemId, name: device?.label || this.itemId };
  }

  async getContent(): Promise<Tab<Box>[]> {
    // The timeline refresh API must return only its own tab.  A new range is
    // requested by Drive Usage, not by Summary or any ordinary totals graph.
    if (this.customStartEnd) {
      return [await this.createDriveUsageTab()];
    }

    const tabs: Tab<Box>[] = [];
    const summaryTab = await this.createSummaryTab();
    if (summaryTab) tabs.push(summaryTab);
    tabs.push(await this.createDriveUsageTab());
    tabs.push(this.createDriveTotalsTab());

    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "device", [this.itemId]);

    tabFactory.addTabWithInterval(
      "Data",
      [
        {
          metric: "read_max",
          color: Color.metric.read,
          default: MPDefault.READ_LINE,
          label: "Read",
        },
        { metric: "write_max", color: Color.metric.write, default: MPDefault.WRITE_LINE, label: "Write" },
      ],
      60,
      { label: "Data" }
    );
    tabFactory.addTabWithInterval("Compression Ratio", { metric: "compression_ratio", default: MPDefault.LINE }, 60, {
      label: "Compression Ratio",
    });
    tabFactory.addTabWithInterval("Dedupe Ratio", { metric: "dedupe_ratio", default: MPDefault.LINE }, 60, { label: "Dedupe Ratio" });

    return [...tabs, ...(tabFactory.getTabs() as Tab<Box>[])];
  }

  private async createSummaryTab(): Promise<Tab<Box> | null> {
    try {
      const summary = await new Summary(this.itemId, this.request, undefined, this.group_id).gen();
      return summary ? { title: "Summary", content: [...summary.content] } : null;
    } catch {
      // Keep Totals usable even if an optional Summary definition is absent.
      return null;
    }
  }

  private async createDriveUsageTab(): Promise<Tab<Box>> {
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

  private createDriveTotalsTab(): Tab<Box> {
    const tabFactory = new TabFactory(ClassKey.TAPE, CYBERNETICS_VTL, "device", [this.itemId]);
    tabFactory.addTab(
      "Drive Statistics",
      [
        { metric: "drives_total", default: MPDefault.LINE, label: "Total Drives" },
        { metric: "drives_with_cartridge", default: MPDefault.LINE, label: "Used Drives" },
      ],
      { label: "Drive Count Statistics" }
    );
    const graph = tabFactory.getTabs()[0];
    return {
      title: "Drives",
      content: [
        {
          type: BOX_TYPE.TextBox,
          text: "Drive Count Statistics",
          styleClass: TEXT_STYLE_CLASS.h2,
        } as TextBox,
        ...(graph?.content || []),
      ],
    };
  }
}
