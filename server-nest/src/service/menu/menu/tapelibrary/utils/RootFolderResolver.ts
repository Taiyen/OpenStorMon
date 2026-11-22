import { HwTypeKey } from '@const/hwTypeKey.constants';
import { Newable } from "@dto/menuResponse.dto";
import { AbstractFolder } from "../../AbstractMenu";
import { TapeLibraryRootFolder } from '../folders/TapeLibraryRootFolder';

/**
 * Utility class for resolving the correct rootFolder based on hwType
 * Centralizes the logic that was duplicated across multiple tape library classes
 */
export class RootFolderResolver {

  /**
   * Resolves the appropriate rootFolder class based on hwType
   * @param hwType The hardware type key
   * @param fallbackFolder Default folder to use if hwType is invalid or unknown
   * @returns The appropriate rootFolder class constructor
   */
  static resolveRootFolder(
    hwType: string | undefined,
    fallbackFolder: Newable<AbstractFolder> = TapeLibraryRootFolder
  ): Newable<AbstractFolder> {

    if (!hwType || typeof hwType !== 'string') {
      return fallbackFolder;
    }

    try {
      switch (hwType) {
        case HwTypeKey.IBMTS2900:
          // Use require to avoid circular import issues
          const { Ibmts2900RootFolder } = require('../../Ibmts2900');
          return Ibmts2900RootFolder;

        case HwTypeKey.IBMTS3500:
          const { Ibmts3500RootFolder } = require('../../Ibmts3500');
          return Ibmts3500RootFolder;

        case HwTypeKey.IBMTS4300:
          const { Ibmts4300RootFolder } = require('../../Ibmts4300');
          return Ibmts4300RootFolder;

        case HwTypeKey.IBMTS4500:
          const { Ibmts4500RootFolder } = require('../../Ibmts4500');
          return Ibmts4500RootFolder;

        case HwTypeKey.QUANTUMSCALAR:
          const { QuantumscalarRootFolder } = require('../../QuantumScalar');
          return QuantumscalarRootFolder;

        case HwTypeKey.CYBERNETICSVTL:
          const { CyberneticsvtlRootFolder } = require('../../CyberneticsVtl');
          return CyberneticsvtlRootFolder;

        default:
          return fallbackFolder;
      }
    } catch (error) {
      // Log error and return fallback
      console.error(`[RootFolderResolver] Error resolving rootFolder for hwType ${hwType}:`, error);
      return fallbackFolder;
    }
  }

  /**
   * Sets the rootFolder on a target object based on hwType
   * @param target The object to set rootFolder on
   * @param hwType The hardware type key
   * @param fallbackFolder Default folder to use if hwType is invalid or unknown
   */
  static setRootFolder(
    target: { rootFolder: Newable<AbstractFolder> },
    hwType: string | undefined,
    fallbackFolder: Newable<AbstractFolder> = TapeLibraryRootFolder
  ): void {
    target.rootFolder = this.resolveRootFolder(hwType, fallbackFolder);
  }
}
