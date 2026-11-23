import { MenuItem } from "@xormon/common/menuResponse.dto";
import { Request } from "express";
import { TapeLibraryRootFolder } from "../../tapelibrary";
import { CYBERNETICS_VTL } from "../constants";
import { CyberneticsVtlMembershipResolver } from "../resolvers/CyberneticsVtlMembershipResolver";
import { CyberneticsVtlFolder } from "./CyberneticsVtlFolder";
import { CyberneticsvtlDrivesFolder, CyberneticsvtlLogicallibrariesFolder } from "./CyberneticsVtlLogicalFolders";
import { CyberneticsvtlPoolsFolder } from "./CyberneticsVtlPoolFolders";
import { CyberneticsvtlDiskstorageFolder } from "./CyberneticsVtlStorageFolders";
import {
  CyberneticsvtlUnassignedvirtualtapesFolder,
  CyberneticsvtlUnresolvedvirtualtapesFolder,
} from "./CyberneticsVtlUnassignedTapeFolders";
import { CyberneticsvtlPhysicallibrariesFolder, CyberneticsvtlStandalonephysicaltapedrivesFolder } from "./CyberneticsVtlPhysicalFolders";

export class CyberneticsvtlRootFolder extends TapeLibraryRootFolder {
  constructor(hwType?: string, subsystem?: string, itemId?: string, request?: any) {
    super(CYBERNETICS_VTL, subsystem, itemId, request);
  }

  async getChildrenAcl(): Promise<MenuItem[]> {
    return this.getChildren();
  }
}
export class CyberneticsvtlLibraryFolder extends CyberneticsVtlFolder {
  public hwType: string = CYBERNETICS_VTL;

  constructor(itemId?: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  protected getCommonDeviceMenuItems(): MenuItem[] {
    return [
      this.createMenuLink("Summary", "device-totals", "totals"),
      this.createMenuLink("Configuration", "device-configuration", "configuration"),
      this.createMenuLink("Health Status", "device-health-status", "healthstatus"),
      this.createMenuLink("Capacity", "device-capacity", "capacity"),
      this.createMenuLink("Topology", "device-topology", "topology"),
    ];
  }

  async getChildren(): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = this.getCommonDeviceMenuItems();

    menuItems.push(
      this.createMenuFolder("Logical Libraries", "logical-libraries", "logicallibrary", this.itemId, CyberneticsvtlLogicallibrariesFolder),
      this.createMenuFolder("Virtual Tape Drives", "drives", "drive", this.itemId, CyberneticsvtlDrivesFolder),
      this.createMenuFolder("Virtual Tape Pools", "pools", "pool", this.itemId, CyberneticsvtlPoolsFolder),
      this.createMenuFolder("Physical Disk Storage", "disk-storage", "storage_disks", this.itemId, CyberneticsvtlDiskstorageFolder)
    );

    try {
      const resolver = new CyberneticsVtlMembershipResolver(this.repository);
      const { unassigned: unassignedTapes, unresolved: unresolvedTapes } = await resolver.virtualTapeMembershipScopes(this.itemId || "");
      if (unassignedTapes.itemIds.length > 0) {
        menuItems.push(
          this.createMenuFolder(
            "Unassigned Virtual Tapes",
            "unassigned-virtual-tapes",
            "data_cartridge",
            this.itemId,
            CyberneticsvtlUnassignedvirtualtapesFolder
          )
        );
      }

      if (unresolvedTapes.itemIds.length > 0) {
        menuItems.push(
          this.createMenuFolder(
            "Virtual Tapes - Membership Unavailable",
            "unresolved-virtual-tapes",
            "data_cartridge",
            this.itemId,
            CyberneticsvtlUnresolvedvirtualtapesFolder
          )
        );
      }
    } catch (error) {
      console.error("[CyberneticsvtlLibraryFolder] Error checking virtual tape membership:", error);
    }

    // A purely virtual appliance has no physical tape layer. Do not expose an
    // empty category that looks like missing data or a configuration error.
    let hasPhysicalLibraries = true;
    try {
      hasPhysicalLibraries = (await this.repository.findBySubsystem("physical_library", this.itemId || "", this.hwType)).length > 0;
    } catch (error) {
      // Keep the category reachable when the inventory lookup itself fails.
      console.error("[CyberneticsvtlLibraryFolder] Error checking physical libraries:", error);
    }
    if (hasPhysicalLibraries) {
      menuItems.push(
        this.createMenuFolder(
          "Physical Tape Libraries",
          "physical-libraries",
          "physical_library",
          this.itemId,
          CyberneticsvtlPhysicallibrariesFolder
        )
      );
    }

    // A standalone physical drive is explicitly outside a physical tape
    // library according to the VTL API. Show that disjoint inventory only
    // when it exists; ordinary library drives remain reachable solely through
    // their Physical Tape Library and are not duplicated at the root.
    let hasStandalonePhysicalDrives = false;
    try {
      hasStandalonePhysicalDrives =
        (await new CyberneticsVtlMembershipResolver(this.repository).standalonePhysicalTapeDriveItems(this.itemId || "")).items.length > 0;
    } catch (error) {
      console.error("[CyberneticsvtlLibraryFolder] Error checking standalone physical tape drives:", error);
    }
    if (hasStandalonePhysicalDrives) {
      menuItems.push(
        this.createMenuFolder(
          "Standalone Physical Tape Drives",
          "standalone-physical-tape-drives",
          "physical_tape_drive",
          this.itemId,
          CyberneticsvtlStandalonephysicaltapedrivesFolder
        )
      );
    }

    this.children = menuItems;
    return menuItems;
  }
}
