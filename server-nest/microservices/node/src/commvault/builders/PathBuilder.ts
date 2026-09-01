/**
 * PathBuilder - Converts logical path segments to valid item_ids
 *
 * Example:
 *   buildPath(['jobs', 'vmbackup', 'items'])
 *   => ['hostcfg_id', 'hostcfg_id_jobs', 'hostcfg_id_jobs_vmbackup', 'hostcfg_id_jobs_vmbackup_items']
 */
export class PathBuilderImpl implements PathBuilder {
  constructor(private readonly hostcfgId: string) { }

  /**
   * Build complete path from logical segments
   */
  buildPath(segments: string[]): string[] {
    const ids: string[] = [];
    let current = this.hostcfgId;

    // Always start with root
    ids.push(current);

    // Build each segment
    for (const segment of segments) {
      // Skip 'root' if explicitly provided
      if (segment === 'root') continue;

      // Append segment to current path
      current = `${current}_${segment}`;
      ids.push(current);
    }

    return ids;
  }

  /**
   * Build path for entity with dynamic ID
   * Example: buildEntityPath(['clients', 'items'], 'client_5')
   *   => ['hostcfg_id', 'hostcfg_id_clients', 'hostcfg_id_clients_items', 'hostcfg_id_clients_items_client_5']
   */
  buildEntityPath(segments: string[], entityId: string): string[] {
    return this.buildPath([...segments, entityId]);
  }

  /**
   * Get the root hostcfg_id
   */
  getHostcfgId(): string {
    return this.hostcfgId;
  }

  /**
   * Validate if a path exists in registry
   */
  validatePath(path: string[], registry: Set<string>): boolean {
    return path.every(itemId => registry.has(itemId));
  }
}

/**
 * Type export for interface
 */
export interface PathBuilder {
  buildPath(segments: string[]): string[];
  getHostcfgId(): string;
}

