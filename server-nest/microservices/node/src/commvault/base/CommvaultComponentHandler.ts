/**
 * Base component handler for Commvault
 * Extends functionality for Commvault-specific components
 */

export interface CommvaultArchitectureItem {
  hostcfg_id: string;
  hw_type: string;
  item_id: string;
  label: string;
  parents: string[];
  subsystem: string;
}

export interface CommvaultHealthStatusItem {
  name: string;
  item_id: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  data: string;
}

export type CommvaultComponentType =
  | 'device'
  | 'commcell'
  | 'storagepool'
  | 'mediaagent'
  | 'library'
  | 'client'
  | 'agent'
  | 'instance'
  | 'job'
  | 'alert'
  | 'event';

export interface CommvaultData {
  commServ?: any;
  storagePools?: any;
  storagePoolDetails?: any[];
  mediaAgents?: any;
  libraries?: any;
  libraryDetails?: any[];
  clients?: any;
  clientDetails?: any[];
  jobs?: any;
  alerts?: any;
  events?: any;
  instances?: any[];
}

/**
 * Base handler for Commvault components
 */
export abstract class CommvaultComponentHandler {
  public abstract readonly componentType: CommvaultComponentType;
  protected additionalData: any = {};

  constructor(additionalData?: any) {
    this.additionalData = additionalData || {};
  }

  /**
   * Set additional data
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  /**
   * Validate data for this component
   */
  public abstract validateData(data: CommvaultData): boolean;

  /**
   * Process component and generate configuration
   */
  public abstract processComponent(
    data: CommvaultData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any>;

  /**
   * Get architecture items for this component
   */
  public abstract getArchitectureItems(
    data: CommvaultData,
    hostcfgId: string,
    hwType: string
  ): CommvaultArchitectureItem[];

  /**
   * Generate health status for this component
   */
  public abstract generateHealthStatus(
    data: CommvaultData,
    hostcfgId: string
  ): CommvaultHealthStatusItem[];

  /**
   * Generate performance metrics for this component
   */
  public generatePerformance(
    data: CommvaultData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    // Default implementation - override if needed
    return {};
  }
}

