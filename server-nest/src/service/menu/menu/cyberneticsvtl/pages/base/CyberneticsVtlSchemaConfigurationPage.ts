import { Box, Tab } from "@xormon/common/pageResponse.dto";
import { Table } from "../../../Table";
import { TapeLibraryConfigurationBasePage } from "../../../tapelibrary";
import { TapeSubsystemConfigurationHelper } from "../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper";
import type { SchemaColumn } from "../../../tapelibrary/helpers/TapeSubsystemConfigurationHelper";
import { CYBERNETICS_VTL } from "../../constants";

/** Keep the metric-schema display unit local to Cybernetics VTL. */
function withCyberneticsVtlConfigurationPrefixes(columns: SchemaColumn[]): SchemaColumn[] {
  return columns.map(column => ({
    ...column,
    prefix: column.prefix ?? column.defaultPrefix,
  }));
}

export abstract class CyberneticsVtlSchemaConfigurationPage extends TapeLibraryConfigurationBasePage {
  public readonly hwType = CYBERNETICS_VTL;
  protected abstract readonly subsystem: string;
  protected abstract readonly viewNames: string[];

  protected async createConfigurationTabs(configData: any): Promise<Tab<Box>[]> {
    const items = this.normalizeItems(configData);
    if (items.length === 0) return [this.createNoDataTab("No configuration data available")];

    const tabs: Tab<Box>[] = [];
    for (const viewName of this.getAvailableViews()) {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, this.subsystem, viewName);
      if (!view?.keys?.length) continue;

      const columns = withCyberneticsVtlConfigurationPrefixes(
        TapeSubsystemConfigurationHelper.getColumnsByKeys(this.hwType, this.subsystem, view.keys)
      );
      if (columns.length === 0) continue;

      const table = new Table();
      table.setLabel(view.title);
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      items.forEach(item => {
        const row = this.buildRow(item, columns);
        const rowUrl = this.getRowUrl(item);
        if (rowUrl && row[0]) row[0].url = rowUrl;
        table.addRow(row);
      });
      tabs.push({ title: view.title, content: [table.generateBox()] });
    }

    if (tabs.length === 0) {
      const columns = withCyberneticsVtlConfigurationPrefixes(TapeSubsystemConfigurationHelper.getColumns(this.hwType, this.subsystem));
      const table = new Table();
      table.setLabel(this.getTabTitle());
      TapeSubsystemConfigurationHelper.addHeaders(table, columns);
      items.forEach(item => table.addRow(this.buildRow(item, columns)));
      tabs.push({ title: this.getTabTitle(), content: [table.generateBox()] });
    }
    return tabs;
  }

  protected async createConfigurationTable(): Promise<Table> {
    const items = this.normalizeItems(await this.loadConfigurationData());
    const table = this.createStandardTable(this.getTabTitle());
    const columns = withCyberneticsVtlConfigurationPrefixes(TapeSubsystemConfigurationHelper.getColumns(this.hwType, this.subsystem));
    TapeSubsystemConfigurationHelper.addHeaders(table, columns);
    items.forEach(item => table.addRow(this.buildRow(item, columns)));
    return table;
  }

  private buildRow(item: Record<string, any>, columns: SchemaColumn[]) {
    const row = TapeSubsystemConfigurationHelper.buildRow(item, columns);
    columns.forEach((column, index) => {
      const value = TapeSubsystemConfigurationHelper.resolveValue(item, column.source || column.key);
      if (column.number && (value === undefined || value === null || value === "" || !Number.isFinite(Number(value)))) {
        row[index].value = "N/A";
        row[index].bgColor = undefined;
      }
    });
    return row;
  }

  protected getAvailableViews(): string[] {
    return this.viewNames.filter(viewName => {
      const view = TapeSubsystemConfigurationHelper.getView(this.hwType, this.subsystem, viewName);
      return !!view?.keys?.length;
    });
  }

  protected normalizeItems(configData: any): Record<string, any>[] {
    if (!configData) return [];
    if (Array.isArray(configData)) return configData;
    if (typeof configData === "object") return [configData];
    return [];
  }

  protected getRowUrl(_item: any): string | null {
    return null;
  }
}
