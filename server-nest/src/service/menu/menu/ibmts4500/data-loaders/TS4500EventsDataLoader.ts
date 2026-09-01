import { TapeLibraryRepository } from '../../tapelibrary/repositories/TapeLibraryRepository';

export class TS4500EventsDataLoader {
  private repository: TapeLibraryRepository;

  constructor(repository: TapeLibraryRepository) {
    this.repository = repository;
  }

  /**
   * Load flat events under device using subsystem 'event'
   */
  async loadAllByDevice(deviceId: string): Promise<any[]> {
    const itemIds = await this.repository.getItemIdsBySubsystem(deviceId, 'event');
    if (!itemIds || itemIds.length === 0) return [];
    const propsById = await this.repository.getPropertiesForItems(itemIds);
    const events: any[] = [];
    Object.entries(propsById).forEach(([id, props]) => {
      events.push(this.parseEvent(id, props));
    });
    return events;
  }

  private parseEvent(itemId: string, props: Record<string, string>): any {
    const get = (k: string) => props[k];
    const toBool = (v?: string) => (v === 'true' || v === '1' || v === 'yes');
    return {
      itemId,
      timestamp: get('timestamp') || get('time'),
      time: get('time') || get('timestamp'),
      type: get('type') || 'event',
      eventId: get('eventId') || get('id') || itemId,
      errorCode: get('errorCode'),
      errorCodeDescription: get('errorCodeDescription'),
      errorCodeCategory: get('errorCodeCategory'),
      errorCodeSeverity: get('errorCodeSeverity'),
      isKnownErrorCode: toBool(get('isKnownErrorCode')),
      description: get('description') || 'No description',
      user: get('user') || 'System',
      location: get('location'),
      displayName: get('displayName') || get('location'),
      severity: get('severity'),
      normalizedSeverity: get('normalizedSeverity') || get('severity'),
      severityDescription: get('severityDescription'),
      requiresAttention: toBool(get('requiresAttention')),
      state: get('state'),
      stateDescription: get('stateDescription'),
      category: get('category'),
      relatedComponent: get('relatedComponent'),
      source: get('source'),
      resolved: toBool(get('resolved'))
    };
  }
}


