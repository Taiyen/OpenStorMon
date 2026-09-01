import { IObjectRelation, VbrObjectType } from "../Types";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";

/**
 * Helper class for working with Veeam object hierarchy
 */
export class ObjectHierarchyHelper {
  private static logger: ServiceLogger;

  /**
   * Sets the logger instance for this helper class
   * @param logger The logger instance to use
   */
  public static setLogger(logger: ServiceLogger) {
    ObjectHierarchyHelper.logger = logger;
  }

  /**
   * Maps objects to backup servers based on hierarchical structure
   * @param objectRelations Object relationships
   * @returns Mapping of objectId -> backupServerId
   */
  public static createObjectToServerMapping(objectRelations: IObjectRelation[]): Map<number, number> {
    this.logger.debug(`Creating object to server mapping for ${objectRelations.length} objects`, 1);

    // Map of objectID -> serverID
    const objectToServerMap = new Map<number, number>();

    // Map of objects by ID for fast lookup
    const objectMap = new Map<number, IObjectRelation>();
    objectRelations.forEach(obj => objectMap.set(obj.objectId, obj));

    // Map of servers (serverID -> serverID)
    const backupServers = new Map<number, number>();
    objectRelations.forEach(obj => {
      if (obj.objectType === VbrObjectType.BackupServer) {
        backupServers.set(obj.objectId, obj.objectId);
        objectToServerMap.set(obj.objectId, obj.objectId); // Server maps to itself
      }
    });

    this.logger.debug(`Found ${backupServers.size} backup servers`, 1);

    // Process all objects and find their servers
    objectRelations.forEach(obj => {
      if (!objectToServerMap.has(obj.objectId)) {
        this.findBackupServer(obj.objectId, objectMap, objectToServerMap);
      }
    });

    this.logger.debug(`Created mapping for ${objectToServerMap.size} objects`, 1);
    return objectToServerMap;
  }

  /**
   * Recursively finds backup server for given object
   * @param objId Object ID
   * @param objectMap Map of all objects
   * @param objectToServerMap Map of objects to servers (will be updated)
   * @param depth Current recursion depth
   * @returns Backup server ID or undefined
   */
  private static findBackupServer(
    objId: number,
    objectMap: Map<number, IObjectRelation>,
    objectToServerMap: Map<number, number>,
    depth: number = 0
  ): number | undefined {
    // Limit recursion depth
    if (depth > 10) {
      this.logger.debug(`Maximum recursion depth reached for object ${objId}`, 1);
      return undefined;
    }

    // Check if we already know the mapping
    if (objectToServerMap.has(objId)) {
      return objectToServerMap.get(objId);
    }

    // Get the object
    const obj = objectMap.get(objId);
    if (!obj) {
      return undefined;
    }

    // If it's a server, return its ID
    if (obj.objectType === VbrObjectType.BackupServer) {
      objectToServerMap.set(objId, obj.objectId);
      return obj.objectId;
    }

    // Otherwise look for parent's server
    if (obj.parentId && objectMap.has(obj.parentId)) {
      const serverID = this.findBackupServer(obj.parentId, objectMap, objectToServerMap, depth + 1);
      if (serverID) {
        objectToServerMap.set(objId, serverID);
      }
      return serverID;
    }

    return undefined;
  }

  /**
   * Filters alarms based on their association with a given backup server
   * @param alarms List of all alarms
   * @param backupServerId Backup server ID
   * @param objectToServerMap Mapping between objects and servers
   * @returns Filtered list of alarms for the given server
   */
  public static filterAlarmsForServer(alarms: any[], backupServerId: number, objectToServerMap: Map<number, number>): any[] {
    return alarms.filter(alarm => {
      // If alarm is directly assigned to server
      if (alarm.alarmAssignment?.objectType === VbrObjectType.BackupServer &&
        alarm.alarmAssignment?.objectId === backupServerId) {
        return true;
      }

      // If alarm is assigned to an object belonging to this server
      if (alarm.alarmAssignment?.objectId &&
        objectToServerMap.has(alarm.alarmAssignment.objectId) &&
        objectToServerMap.get(alarm.alarmAssignment.objectId) === backupServerId) {
        return true;
      }

      // If alarm is assigned to the entire infrastructure
      if (alarm.alarmAssignment?.objectType === VbrObjectType.VbrInfrastructure) {
        return true;
      }

      return false;
    });
  }

  /**
   * Finds all parents in hierarchy for given object ID that match allowed types
   * @param objectId Object ID to find parents for
   * @param objectRelations Array of all object relations
   * @param allowedTypes Array of allowed parent types
   * @returns Array of parent IDs that match allowed types, ordered from closest to furthest parent
   */
  public static findAllParentsInHierarchy(
    objectId: number,
    objectRelations: IObjectRelation[],
    allowedTypes: VbrObjectType[]
  ): number[] {
    const parents: number[] = [];
    const objectMap = new Map<number, IObjectRelation>();

    // Build object map for fast lookup
    objectRelations.forEach(obj => objectMap.set(obj.objectId, obj));

    // Start from the current object
    let currentId = objectId;
    let depth = 0;
    const maxDepth = 10; // Prevent infinite loops

    // Traverse up the hierarchy
    while (currentId && depth < maxDepth) {
      const obj = objectMap.get(currentId);
      if (!obj?.parentId) break;

      // Get parent object
      const parentObj = objectMap.get(obj.parentId);
      if (parentObj?.objectType && allowedTypes.includes(parentObj.objectType)) {
        parents.push(parentObj.objectId);
      }

      // Move up to parent
      currentId = obj.parentId;
      depth++;
    }

    return parents;
  }
}