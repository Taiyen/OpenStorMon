import { Request } from "express";
import { URL } from "../../../URL";
import { TapeLibraryMenuType } from "../../../tapelibrary";
import { queryValue } from "../../helpers/CyberneticsVtlMenuHelpers";
import { CyberneticsVtlMembershipResolver } from "../../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlSchemaConfigurationPage } from "../base/CyberneticsVtlSchemaConfigurationPage";
import { virtualTapeSnapshotRows } from "../../helpers/CyberneticsVtlFreshness";

export class CyberneticsvtlVirtualtapesconfigurationPage extends CyberneticsVtlSchemaConfigurationPage {
  protected readonly subsystem = "data_cartridge";
  protected readonly viewNames = ["overview"];

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, TapeLibraryMenuType.CONFIGURATION, group_id);
  }

  protected async loadConfigurationData(): Promise<any> {
    const unresolvedDeviceId = queryValue(this.request, "unresolved_device_id");
    if (unresolvedDeviceId) {
      return (await new CyberneticsVtlMembershipResolver(this.repository).unresolvedVirtualTapeScope(unresolvedDeviceId)).rows;
    }
    const unassignedDeviceId = queryValue(this.request, "unassigned_device_id");
    if (unassignedDeviceId) {
      return (await new CyberneticsVtlMembershipResolver(this.repository).unassignedVirtualTapeScope(unassignedDeviceId)).rows;
    }
    const logicalLibraryItemId = queryValue(this.request, "logical_library_id");
    if (logicalLibraryItemId) {
      return (await new CyberneticsVtlMembershipResolver(this.repository).virtualTapeScope(logicalLibraryItemId)).rows;
    }

    const poolItemId = queryValue(this.request, "pool_id");
    if (poolItemId) {
      return (await new CyberneticsVtlMembershipResolver(this.repository).virtualTapePoolScope(poolItemId)).rows;
    }

    const props = await this.repository.getPropertiesForItem(this.itemId);
    return virtualTapeSnapshotRows(props);
  }

  protected getRowUrl(item: any): string | null {
    return item?.item_id ? URL.generate(this.hwType, "data_cartridge", item.item_id, undefined, undefined, this.group_id) : null;
  }

  protected getSectionTitle(): string {
    return "Cybernetics VTL Virtual Tapes Configuration";
  }

  protected getTabTitle(): string {
    return "Virtual Tapes";
  }
}
