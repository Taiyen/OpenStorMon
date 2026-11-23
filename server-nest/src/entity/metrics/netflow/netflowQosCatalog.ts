// Fixed, known-in-advance DSCP marking list for the "QoS" tab — DSCP is
// technically 0-63, but only a small, well-known subset is ever actually
// used (RFC 4594 class selectors/assured forwarding/expedited forwarding).
// Same "fixed catalog + fallback" shape as APPLICATION_CATALOG
// (netflowApplicationCatalog.ts) — deliberately NOT a dynamic top-N
// ranking, so it can back a fixed item_ids list the generic metrics system
// requires. Shared between the collector (classifies each flow) and the
// menu (lists all ids for TabFactory) so the two can't drift apart.
export interface QosCatalogEntry {
  dscp: number;
  id: string;
  label: string;
}

export const QOS_CATALOG: QosCatalogEntry[] = [
  { dscp: 0,  id: 'netflow_qos_cs0',  label: 'CS0 (Best Effort)' },
  { dscp: 8,  id: 'netflow_qos_cs1',  label: 'CS1' },
  { dscp: 10, id: 'netflow_qos_af11', label: 'AF11' },
  { dscp: 12, id: 'netflow_qos_af12', label: 'AF12' },
  { dscp: 14, id: 'netflow_qos_af13', label: 'AF13' },
  { dscp: 16, id: 'netflow_qos_cs2',  label: 'CS2' },
  { dscp: 18, id: 'netflow_qos_af21', label: 'AF21' },
  { dscp: 20, id: 'netflow_qos_af22', label: 'AF22' },
  { dscp: 22, id: 'netflow_qos_af23', label: 'AF23' },
  { dscp: 24, id: 'netflow_qos_cs3',  label: 'CS3' },
  { dscp: 26, id: 'netflow_qos_af31', label: 'AF31' },
  { dscp: 28, id: 'netflow_qos_af32', label: 'AF32' },
  { dscp: 30, id: 'netflow_qos_af33', label: 'AF33' },
  { dscp: 32, id: 'netflow_qos_cs4',  label: 'CS4' },
  { dscp: 34, id: 'netflow_qos_af41', label: 'AF41' },
  { dscp: 36, id: 'netflow_qos_af42', label: 'AF42' },
  { dscp: 38, id: 'netflow_qos_af43', label: 'AF43' },
  { dscp: 40, id: 'netflow_qos_cs5',  label: 'CS5' },
  { dscp: 46, id: 'netflow_qos_ef',   label: 'EF' },
  { dscp: 48, id: 'netflow_qos_cs6',  label: 'CS6' },
  { dscp: 56, id: 'netflow_qos_cs7',  label: 'CS7' },
];

// Catch-all for any DSCP value not in QOS_CATALOG — never a
// dynamically-created per-value bucket, so cardinality stays fixed.
export const QOS_FALLBACK_ID = 'netflow_qos_other';
export const QOS_FALLBACK_LABEL = 'Other';
