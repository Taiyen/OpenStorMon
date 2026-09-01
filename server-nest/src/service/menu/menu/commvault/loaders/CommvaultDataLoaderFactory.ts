import { BaseDataLoader } from './BaseDataLoader';
import { CommvaultRepository } from '../repositories/CommvaultRepository';
import { Backup } from '@xormon/service/metrics/class/Backup';

/**
 * Factory for creating data loaders for individual subsystems automatically from Backup.ts
 */
export class CommvaultDataLoaderFactory {
  private repository: CommvaultRepository;
  private loaderCache: Map<string, BaseDataLoader<any>> = new Map();

  constructor(repository: CommvaultRepository) {
    this.repository = repository;
  }

  /**
   * Get or create data loader for subsystem
   * @param subsystem - Subsystem name (e.g., 'alert', 'mediaagent', 'diskstorage')
   * @returns BaseDataLoader instance
   */
  getLoader<T = any>(subsystem: string): BaseDataLoader<T> {
    // Check cache first
    if (this.loaderCache.has(subsystem)) {
      return this.loaderCache.get(subsystem) as BaseDataLoader<T>;
    }

    // Get configuration from Backup.ts
    const commvaultTech = (Backup.technology as any).commvault;
    const subsystemConfig = commvaultTech?.subsystems?.[subsystem];

    if (!subsystemConfig || !subsystemConfig.configuration) {
      throw new Error(`No configuration found for subsystem: ${subsystem}`);
    }

    // Create loader with configuration
    const loader = new BaseDataLoader<T>(this.repository, {
      configSchema: subsystemConfig.configuration
    });

    // Cache it
    this.loaderCache.set(subsystem, loader);

    return loader;
  }

  /**
   * Create loader with custom transform function
   */
  createCustomLoader<T>(
    subsystem: string,
    transform: (itemId: string, props: Record<string, string>) => T
  ): BaseDataLoader<T> {
    const commvaultTech = (Backup.technology as any).commvault;
    const subsystemConfig = commvaultTech?.subsystems?.[subsystem];

    return new BaseDataLoader<T>(this.repository, {
      configSchema: subsystemConfig?.configuration || {},
      transform
    });
  }

  /**
   * Clear loader cache (useful for testing or reloading config)
   */
  clearCache(): void {
    this.loaderCache.clear();
  }
}

