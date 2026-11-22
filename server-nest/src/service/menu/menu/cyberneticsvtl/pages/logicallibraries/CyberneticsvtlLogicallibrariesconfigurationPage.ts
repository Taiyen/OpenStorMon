import { Request } from "express";
import { URL } from "../../../URL";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlLogicallibrariesconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "logicallibrary";
  protected readonly viewNames = ["overview"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    return this.dataLoader.loadBySubsystem(this.itemId, "logicallibrary");
  }

  protected getRowUrl(item: any): string | null {
    return item?.item_id
      ? URL.generate(this.hwType, "logical-library-configuration", item.item_id, undefined, undefined, this.group_id)
      : null;
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Logical Libraries Configuration";
  }

  protected getTabTitle(): string {
    return "Logical Libraries";
  }
}
