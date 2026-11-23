import { CyberneticsVtlDataContext } from "../helpers/CyberneticsVtlDataContext";
import { CyberneticsVtlComponentHandler, CyberneticsVtlComponentType } from "./CyberneticsVtlComponentHandler";
import { CyberneticsVtlDeviceHandler } from "./CyberneticsVtlDeviceHandler";
import { CyberneticsVtlLogicalLibraryHandler } from "./CyberneticsVtlLogicalLibraryHandler";
import { CyberneticsVtlDriveHandler } from "./CyberneticsVtlDriveHandler";
import { CyberneticsVtlRaidHandler } from "./CyberneticsVtlRaidHandler";
import { CyberneticsVtlStorageDiskHandler } from "./CyberneticsVtlStorageDiskHandler";
import { CyberneticsVtlPhysicalLibraryHandler } from "./CyberneticsVtlPhysicalLibraryHandler";
import { CyberneticsVtlPhysicalTapeDriveHandler } from "./CyberneticsVtlPhysicalTapeDriveHandler";
import { CyberneticsVtlPhysicalTapeHandler } from "./CyberneticsVtlPhysicalTapeHandler";
import { CyberneticsVtlPoolHandler } from "./CyberneticsVtlPoolHandler";
import { CyberneticsVtlReplicationHandler } from "./CyberneticsVtlReplicationHandler";
import { CyberneticsVtlVirtualTapeQuotaHandler } from "./CyberneticsVtlVirtualTapeQuotaHandler";
import { CyberneticsVtlDataCartridgeHandler } from "./CyberneticsVtlDataCartridgeHandler";

export function createCyberneticsVtlComponentHandlers(
  context: CyberneticsVtlDataContext
): Map<CyberneticsVtlComponentType, CyberneticsVtlComponentHandler> {
  const handlers: CyberneticsVtlComponentHandler[] = [
    new CyberneticsVtlDeviceHandler(context),
    new CyberneticsVtlLogicalLibraryHandler(context),
    new CyberneticsVtlDriveHandler(context),
    new CyberneticsVtlRaidHandler(context),
    new CyberneticsVtlStorageDiskHandler(context),
    new CyberneticsVtlPhysicalLibraryHandler(context),
    new CyberneticsVtlPhysicalTapeDriveHandler(context),
    new CyberneticsVtlPhysicalTapeHandler(context),
    new CyberneticsVtlPoolHandler(context),
    new CyberneticsVtlReplicationHandler(context),
    new CyberneticsVtlVirtualTapeQuotaHandler(context),
    new CyberneticsVtlDataCartridgeHandler(context),
  ];
  return new Map(handlers.map(handler => [handler.componentType, handler]));
}
