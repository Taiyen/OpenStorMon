import { Request } from "express";
import { URL } from "../../../URL";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { CyberneticsVtlFlatDataLoader } from "../../data-loaders";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";

export class CyberneticsvtlStoragedisksconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "storage_disk";
  protected readonly viewNames = ["overview", "hardware", "smart"];
  private readonly dataLoader: CyberneticsVtlFlatDataLoader;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
    this.dataLoader = new CyberneticsVtlFlatDataLoader(this.repository);
  }

  protected async loadConfigurationData(): Promise<any> {
    return this.dataLoader.loadBySubsystem(this.itemId, "storage_disk");
  }

  protected getRowUrl(item: any): string | null {
    return item?.item_id ? URL.generate(this.hwType, "storage_disk", item.item_id, undefined, undefined, this.group_id) : null;
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Physical Disk Storage Configuration";
  }

  protected getTabTitle(): string {
    return "Disks";
  }
}
