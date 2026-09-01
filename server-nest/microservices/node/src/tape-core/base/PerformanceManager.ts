/**
 * Base Performance Manager for Tape Libraries
 * Provides common performance generation functionality
 */

import {
  TapeLibraryData,
  TapePerformanceManager,
  TapeComponentType,
  TapeComponentHandler,
  TapeLibraryConfig
} from '../interfaces/TapeTypes';

/**
 * Abstract base class for tape library performance management
 */
export abstract class BasePerformanceManager implements TapePerformanceManager {
  protected config: TapeLibraryConfig;
  protected componentHandlers: Map<TapeComponentType, TapeComponentHandler> = new Map();
  protected additionalData: any = {};
  protected lifetimeMetrics: any = {};

  constructor(config: TapeLibraryConfig) {
    this.config = config;
    this.initializeHandlers();
  }

  /**
   * Initialize component handlers - to be implemented by concrete classes
   */
  protected abstract initializeHandlers(): void;

  /**
   * Register a component handler
   */
  protected registerHandler(handler: TapeComponentHandler): void {
    this.componentHandlers.set(handler.componentType, handler);
  }

  /**
   * Generate performance metrics for all components
   */
  public generatePerformance(data: TapeLibraryData): Record<string, any> {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const result = this.initializeResultStructure();

    // Generate component performance metrics
    for (const [componentType, handler] of this.componentHandlers) {
      try {
        if (handler.validateData(data) && handler.generatePerformance) {
          const componentPerformance = handler.generatePerformance(data, this.config.hostcfg_id, timestamp);
          const sectionName = this.getSectionName(componentType);

          if (componentPerformance && Object.keys(componentPerformance).length > 0) {
            result[this.getResultKey()][sectionName] = componentPerformance;
          }
        }
      } catch (error) {
        //console.error(`Error processing performance for component ${componentType}:`, error);
      }
    }

    return result;
  }

  /**
   * Generate performance metrics for specific component type
   */
  public generateComponentPerformance(
    type: TapeComponentType,
    data: TapeLibraryData,
    timestamp: string
  ): Record<string, any> {
    const handler = this.componentHandlers.get(type);
    if (!handler) {
      throw new Error(`No handler registered for component type: ${type}`);
    }

    if (!handler.validateData(data)) {
      throw new Error(`Invalid data for component type: ${type}`);
    }

    if (!handler.generatePerformance) {
      throw new Error(`Performance generation not supported for component type: ${type}`);
    }

    return handler.generatePerformance(data, this.config.hostcfg_id, timestamp);
  }

  /**
   * Get supported performance components
   */
  public getSupportedPerformanceComponents(): readonly TapeComponentType[] {
    return Array.from(this.componentHandlers.keys()).filter(
      type => this.componentHandlers.get(type)?.generatePerformance
    );
  }

  /**
   * Initialize the result structure - to be implemented by concrete classes
   */
  protected abstract initializeResultStructure(): Record<string, any>;

  /**
   * Get the main result key - to be implemented by concrete classes
   */
  protected abstract getResultKey(): string;

  /**
   * Map component type to section name - to be implemented by concrete classes
   */
  protected abstract getSectionName(componentType: TapeComponentType): string;

  /**
   * Get handler for specific component type
   */
  protected getHandler(componentType: TapeComponentType): TapeComponentHandler | undefined {
    return this.componentHandlers.get(componentType);
  }

  /**
   * Set additional data for handlers
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
    this.componentHandlers.forEach(handler => {
      if ('setAdditionalData' in handler && typeof handler.setAdditionalData === 'function') {
        (handler as any).setAdditionalData(additionalData);
      }
    });
  }

  /**
   * Set lifetime metrics for handlers
   */
  public setLifetimeMetrics(lifetimeMetrics: any): void {
    this.lifetimeMetrics = lifetimeMetrics;
    this.componentHandlers.forEach(handler => {
      if ('setLifetimeMetrics' in handler && typeof handler.setLifetimeMetrics === 'function') {
        (handler as any).setLifetimeMetrics(lifetimeMetrics);
      }
    });
  }

  /**
   * Set report data status for handlers
   */
  public setReportDataStatus(reportDataStatus: any): void {
    this.componentHandlers.forEach(handler => {
      if ('setReportDataStatus' in handler && typeof handler.setReportDataStatus === 'function') {
        (handler as any).setReportDataStatus(reportDataStatus);
      }
    });
  }
}