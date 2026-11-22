import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { Request } from "express";
import { tapeGroupQuery } from "../../tapelibrary/utils/tapeGroupId";
import { CYBERNETICS_VTL } from "../constants";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";

export class CyberneticsvtlPoolsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Configuration", `${this.hwType}/pools-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Capacity", `${this.hwType}/pools-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuFolder(
        "Items",
        `${this.hwType}/pool-items?ids=${this.itemId}${gq}`,
        this.hwType,
        "pool",
        this.itemId,
        CyberneticsvtlPoolitemsFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlPoolitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const pools = await this.repository.findBySubsystem("pool", this.itemId || "", this.hwType);
      pools.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = pools.map(
        pool =>
          new MenuFolder(
            pool.label || pool.item_id,
            `${this.hwType}/pool?ids=${pool.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "pool",
            pool.item_id,
            CyberneticsvtlPoolFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlPoolitemsFolder] Error loading VTL pools:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPoolFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    const menuItems: MenuItem[] = [new MenuLink("Capacity", `${this.hwType}/pool-capacity?item_id=${this.itemId}${gq}`, "capacity")];

    // A tape's pool is current configuration, not an architecture parent.
    // Expose this alternate drill-down only when the pool actually contains
    // tapes; it complements, rather than duplicates, the Library hierarchy.
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).virtualTapePoolScope(this.itemId);
      if (scope.deviceId && scope.itemIds.length > 0) {
        menuItems.push(
          new MenuFolder(
            "Virtual Tapes",
            `${this.hwType}/pool-virtual-tapes?ids=${this.itemId}${gq}`,
            this.hwType,
            "data_cartridge",
            this.itemId,
            CyberneticsvtlPoolvirtualtapesFolder
          )
        );
      }
    } catch (error) {
      console.error("[CyberneticsvtlPoolFolder] Error loading virtual tapes for pool:", error);
    }

    this.children = menuItems;
    return menuItems;
  }
}
export class CyberneticsvtlPoolvirtualtapesFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const scope = await new CyberneticsVtlMembershipResolver(this.repository).virtualTapePoolScope(this.itemId);
      if (!scope.deviceId) {
        this.children = [];
        return this.children;
      }

      const poolQuery = `&pool_id=${encodeURIComponent(this.itemId)}`;
      const dataCartridgesId = `data_cartridges_${scope.deviceId}_id`;
      this.children = [
        new MenuLink(
          "Configuration",
          `${this.hwType}/virtual-tapes-configuration?item_id=${dataCartridgesId}${poolQuery}${gq}`,
          "configuration"
        ),
        new MenuLink("Capacity", `${this.hwType}/virtual-tapes-capacity?item_id=${scope.deviceId}${poolQuery}${gq}`, "capacity"),
        new MenuFolder(
          "Items",
          `${this.hwType}/pool-virtual-tape-items?ids=${this.itemId}${gq}`,
          this.hwType,
          "data_cartridge",
          this.itemId,
          CyberneticsvtlPoolvirtualtapeitemsFolder
        ),
      ];
    } catch (error) {
      console.error("[CyberneticsvtlPoolvirtualtapesFolder] Error loading pool virtual tape folder structure:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlPoolvirtualtapeitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const tapes = (await new CyberneticsVtlMembershipResolver(this.repository).virtualTapePoolItems(this.itemId)).items;
      tapes.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = tapes.map(
        tape =>
          new MenuLink(
            tape.label || tape.item_id,
            `${this.hwType}/virtual-tape?item_id=${tape.item_id}${gq}`,
            "data_cartridge",
            tape.item_id
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlPoolvirtualtapeitemsFolder] Error loading virtual tapes:", error);
      this.children = [];
    }
    return this.children;
  }
}
