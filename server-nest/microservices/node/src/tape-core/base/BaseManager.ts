/**
 * Base Manager for Tape Library Components
 * Provides common handler management functionality for Configuration, Architecture, and Performance managers
 */

import { TapeComponentType, TapeComponentHandler } from '../interfaces/TapeTypes';

export abstract class BaseManager<T extends TapeComponentHandler = TapeComponentHandler> {
  protected componentHandlers: Map<TapeComponentType, T> = new Map();
  protected additionalData: any = {};
  protected lifetimeMetrics: any = {};

  constructor(additionalData?: any, lifetimeMetrics?: any) {
    this.additionalData = additionalData || {};
    this.lifetimeMetrics = lifetimeMetrics || {};
  }

  public registerHandler(handler: T): void {
    this.componentHandlers.set(handler.componentType, handler);
  }

  public getHandler(componentType: TapeComponentType): T | undefined {
    return this.componentHandlers.get(componentType);
  }

  public getAllHandlers(): T[] {
    return Array.from(this.componentHandlers.values());
  }

  public getRegisteredComponentTypes(): TapeComponentType[] {
    return Array.from(this.componentHandlers.keys());
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
    this.updateHandlersWithData('setAdditionalData', additionalData);
  }

  public setLifetimeMetrics(lifetimeMetrics: any): void {
    this.lifetimeMetrics = lifetimeMetrics;
    this.updateHandlersWithData('setLifetimeMetrics', lifetimeMetrics);
  }

  private updateHandlersWithData(methodName: string, data: any): void {
    this.componentHandlers.forEach(handler => {
      if (methodName in handler && typeof (handler as any)[methodName] === 'function') {
        (handler as any)[methodName](data);
      }
    });
  }

  protected abstract initializeHandlers(): void;
}
