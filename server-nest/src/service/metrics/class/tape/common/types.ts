export interface TapeGlobalOverviewColumn {
  key: string;
  label: string;
  /** Field names tried in order on the merged device record (first non-empty wins). */
  sources: string[];
  number?: boolean;
  format?: 'timestamp';
  link?: boolean;
}

export interface TapeGlobalConfigurationSource {
  load?: 'properties' | 'jsonProperty';
  jsonPropertyKey?: string;
}
