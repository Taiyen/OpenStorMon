import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { tapeGroupQuery } from "../../tapelibrary/utils/tapeGroupId";
import { CYBERNETICS_VTL } from "../constants";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";

export class CyberneticsvtlUnassignedvirtualtapesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;
  protected readonly membership: "unassigned" | "unresolved" = "unassigned";

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink(
        "Configuration",
        `${this.hwType}/virtual-tapes-configuration?item_id=data_cartridges_${this.itemId}_id&${this.membership}_device_id=${encodeURIComponent(this.itemId)}${gq}`,
        "configuration"
      ),
      new MenuLink("Capacity", `${this.hwType}/virtual-tapes-capacity?item_id=${this.itemId}&${this.membership}=1${gq}`, "capacity"),
      new MenuFolder(
        "Items",
        `${this.hwType}/${this.membership}-virtual-tape-items?ids=${this.itemId}${gq}`,
        this.hwType,
        "data_cartridge",
        this.itemId,
        this.membership === "unresolved" ? CyberneticsvtlUnresolvedvirtualtapeitemsFolder : CyberneticsvtlUnassignedvirtualtapeitemsFolder
      ),
    ];
    return this.children;
  }
}

export class CyberneticsvtlUnassignedvirtualtapeitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;
  protected readonly membership: "unassigned" | "unresolved" = "unassigned";

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const resolver = new CyberneticsVtlMembershipResolver(this.repository);
      const scope =
        this.membership === "unresolved"
          ? await resolver.unresolvedVirtualTapeItems(this.itemId)
          : await resolver.unassignedVirtualTapeItems(this.itemId);
      this.children = scope.items
        .sort((a, b) => String(a.label || a.item_id).localeCompare(String(b.label || b.item_id), undefined, { numeric: true }))
        .map(
          tape =>
            new MenuLink(
              tape.label || tape.item_id,
              `${this.hwType}/virtual-tape?item_id=${tape.item_id}${gq}`,
              "data_cartridge",
              tape.item_id
            )
        );
    } catch (error) {
      console.error("[CyberneticsvtlUnassignedvirtualtapeitemsFolder] Error loading virtual tape membership items:", error);
      this.children = [];
    }
    return this.children;
  }
}

export class CyberneticsvtlUnresolvedvirtualtapesFolder extends CyberneticsvtlUnassignedvirtualtapesFolder {
  protected readonly membership = "unresolved" as const;
}

export class CyberneticsvtlUnresolvedvirtualtapeitemsFolder extends CyberneticsvtlUnassignedvirtualtapeitemsFolder {
  protected readonly membership = "unresolved" as const;
}
