import { MenuFolder, MenuItem, MenuLink } from "@xormon/common/menuResponse.dto";
import { Request } from "express";
import { tapeGroupQuery } from "../../tapelibrary/utils/tapeGroupId";
import { CYBERNETICS_VTL } from "../constants";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";

/**
 * Physical Disk Storage is a single appliance layer with two non-overlapping
 * inventories. A disk's RAID membership is shown in topology, not as another
 * menu parent, so a member never duplicates in the tree.
 */
export class CyberneticsvtlDiskstorageFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuFolder(
        "CYRAID Arrays",
        `${this.hwType}/raids?ids=${this.itemId}${gq}`,
        this.hwType,
        "raid",
        this.itemId,
        CyberneticsvtlRaidsFolder
      ),
      new MenuFolder(
        "Disks",
        `${this.hwType}/storage-disks?ids=${this.itemId}${gq}`,
        this.hwType,
        "storage_disk",
        this.itemId,
        CyberneticsvtlStoragedisksFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlRaidsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Configuration", `${this.hwType}/raids-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Capacity", `${this.hwType}/raids-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuLink("Totals", `${this.hwType}/raids-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuFolder(
        "Items",
        `${this.hwType}/raid-items?ids=${this.itemId}${gq}`,
        this.hwType,
        "raid",
        this.itemId,
        CyberneticsvtlRaiditemsFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlRaiditemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const raids = await this.repository.findBySubsystem("raid", this.itemId || "", this.hwType);
      raids.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = raids.map(
        raid =>
          new MenuFolder(
            raid.label || raid.item_id,
            `${this.hwType}/raid?ids=${raid.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "raid",
            raid.item_id,
            CyberneticsvtlRaidFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlRaiditemsFolder] Error loading CYRAID arrays:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlRaidFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Capacity", `${this.hwType}/raid-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuLink("Totals", `${this.hwType}/raid-totals?item_id=${this.itemId}${gq}`, "totals"),
    ];
    return this.children;
  }
}
export class CyberneticsvtlStoragedisksFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Configuration", `${this.hwType}/storage-disks-configuration?item_id=${this.itemId}${gq}`, "configuration"),
      new MenuLink("Capacity", `${this.hwType}/storage-disks-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuLink("Totals", `${this.hwType}/storage-disks-totals?item_id=${this.itemId}${gq}`, "totals"),
      new MenuFolder(
        "Items",
        `${this.hwType}/storage-disk-items?ids=${this.itemId}${gq}`,
        this.hwType,
        "storage_disk",
        this.itemId,
        CyberneticsvtlStoragediskitemsFolder
      ),
    ];
    return this.children;
  }
}
export class CyberneticsvtlStoragediskitemsFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    try {
      const disks = await this.repository.findBySubsystem("storage_disk", this.itemId || "", this.hwType);
      disks.sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
      this.children = disks.map(
        disk =>
          new MenuFolder(
            disk.label || disk.item_id,
            `${this.hwType}/storage-disk?ids=${disk.item_id}&parent_id=${this.itemId}${gq}`,
            this.hwType,
            "storage_disk",
            disk.item_id,
            CyberneticsvtlStoragediskFolder
          )
      );
    } catch (error) {
      console.error("[CyberneticsvtlStoragediskitemsFolder] Error loading physical storage disks:", error);
      this.children = [];
    }
    return this.children;
  }
}
export class CyberneticsvtlStoragediskFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getChildren(): Promise<MenuItem[]> {
    const gq = tapeGroupQuery(this.group_id);
    this.children = [
      new MenuLink("Capacity", `${this.hwType}/storage-disk-capacity?item_id=${this.itemId}${gq}`, "capacity"),
      new MenuLink("Totals", `${this.hwType}/storage-disk-totals?item_id=${this.itemId}${gq}`, "totals"),
    ];
    return this.children;
  }
}
