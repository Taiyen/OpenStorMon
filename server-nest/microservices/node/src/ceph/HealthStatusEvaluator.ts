import { Metric } from './Metric';
import {
  DEFAULT_BASELINE_CHECKS,
  DEFAULT_IGNORED_HEALTH_CHECKS,
  HS_CONFIG,
} from './metricsConfig';
import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';

export interface CephHealthConfigProps {
  health_extra_checks?: string;
  health_ignore_checks?: string;
  health_alert_checks?: string;
}

export interface HealthOverviewEntry {
  name: string;
  status: Status;
  countsTowardAlert?: boolean;
  detail?: string;
}

export interface HealthEvaluationResult {
  overview: Record<string, HealthOverviewEntry>;
  calculatedStatus: Status;
  errorMessages: string[];
}

export interface MonitorSetBuildResult {
  monitorSet: Set<string>;
  configWarnings: string[];
}

const SEVERITY_RANK: Record<string, number> = {
  [STATUS.OK]: 0,
  [STATUS.WARNING]: 1,
  [STATUS.CRITICAL]: 2,
  [STATUS.UNKNOWN]: 0,
};

// Ceph health check names are expected as uppercase tokens with underscores.
const CHECK_NAME_PATTERN = /^[A-Z0-9_]+$/;

function maxStatus(current: Status, next: Status): Status {
  return (SEVERITY_RANK[next] ?? 0) > (SEVERITY_RANK[current] ?? 0) ? next : current;
}

export function parseCheckList(value?: string): string[] {
  if (!value || typeof value !== 'string') {
    return [];
  }
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseAndValidateCheckList(value: string | undefined, keyName: string): { valid: string[]; warnings: string[] } {
  const raw = parseCheckList(value);
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const item of raw) {
    if (CHECK_NAME_PATTERN.test(item)) {
      valid.push(item);
    } else {
      invalid.push(item);
    }
  }

  const warnings: string[] = [];
  if (invalid.length > 0) {
    warnings.push(
      `Invalid ${keyName} values ignored: ${invalid.join(', ')} (expected UPPERCASE names like CEPHADM_FAILED_DAEMON)`
    );
  }

  return { valid, warnings };
}

export function buildMonitorSet(config: CephHealthConfigProps): MonitorSetBuildResult {
  const configWarnings: string[] = [];
  const replaceListResult = parseAndValidateCheckList(config.health_alert_checks, 'health_alert_checks');
  configWarnings.push(...replaceListResult.warnings);

  const replaceList = replaceListResult.valid;
  if (replaceList.length > 0) {
    return {
      monitorSet: new Set(replaceList),
      configWarnings,
    };
  }

  if (parseCheckList(config.health_alert_checks).length > 0) {
    configWarnings.push(
      'health_alert_checks contains no valid values, fallback to baseline mode'
    );
  }

  const monitorSet = new Set(DEFAULT_BASELINE_CHECKS);
  const extraResult = parseAndValidateCheckList(config.health_extra_checks, 'health_extra_checks');
  const ignoreResult = parseAndValidateCheckList(config.health_ignore_checks, 'health_ignore_checks');
  configWarnings.push(...extraResult.warnings, ...ignoreResult.warnings);

  const overlap = extraResult.valid.filter((item) => ignoreResult.valid.includes(item));
  if (overlap.length > 0) {
    configWarnings.push(
      `Checks present in both health_extra_checks and health_ignore_checks: ${overlap.join(', ')} (ignore wins)`
    );
  }

  for (const name of extraResult.valid) {
    monitorSet.add(name);
  }
  for (const name of ignoreResult.valid) {
    monitorSet.delete(name);
  }
  for (const name of DEFAULT_IGNORED_HEALTH_CHECKS) {
    monitorSet.delete(name);
  }
  return {
    monitorSet,
    configWarnings,
  };
}

export function mapClusterHealthStatusValue(value: number): Status {
  if (value === 2) {
    return STATUS.CRITICAL;
  }
  if (value === 1) {
    return STATUS.WARNING;
  }
  return STATUS.OK;
}

export function mapHealthDetailSeverity(severity: string | undefined): Status {
  if (severity === 'HEALTH_ERR') {
    return STATUS.CRITICAL;
  }
  if (severity === 'HEALTH_WARN') {
    return STATUS.WARNING;
  }
  return STATUS.WARNING;
}

function extractLabels(metricName: string): Record<string, string> {
  const labels: Record<string, string> = {};
  const labelRegex = /(\w+)="([^"]+)"/g;
  let match;
  while ((match = labelRegex.exec(metricName)) !== null) {
    labels[match[1]] = match[2];
  }
  return labels;
}

function baseMetricName(metricName: string): string {
  return metricName.replace(/{.*}/, '');
}

function mapLegacyHsMetric(baseName: string, value: number): Status {
  if (baseName === 'ceph_health_status') {
    return mapClusterHealthStatusValue(value);
  }
  if (baseName.startsWith('ceph_osd_flag_')) {
    return value === 1 ? STATUS.WARNING : STATUS.OK;
  }
  // MGR metrics are informational config/role state, not faults:
  // - module_status: 0=disabled, 1=enabled, 2=auto-enabled
  // - module_can_run: dependency flag (noise when module is disabled)
  // - mgr_status: 0=standby, 1=active
  // Real problems come via ceph_health_detail / baseline checks.
  if (
    baseName === 'ceph_mgr_module_status' ||
    baseName === 'ceph_mgr_module_can_run' ||
    baseName === 'ceph_mgr_status'
  ) {
    return STATUS.OK;
  }
  return value === 2 ? STATUS.CRITICAL : STATUS.OK;
}

function overviewKey(name: string, suffix?: string): string {
  return suffix ? `${name} (${suffix})` : name;
}

export function evaluateHealthStatus(
  metrics: Metric[],
  config: CephHealthConfigProps,
  options: { timeGapTooLarge?: boolean } = {}
): HealthEvaluationResult {
  const overview: Record<string, HealthOverviewEntry> = {};
  let calculatedStatus: Status = STATUS.OK;
  const errorMessages: string[] = [];
  const monitorSetResult = buildMonitorSet(config);
  const monitorSet = monitorSetResult.monitorSet;
  errorMessages.push(...monitorSetResult.configWarnings);

  if (options.timeGapTooLarge) {
    calculatedStatus = STATUS.WARNING;
    errorMessages.push('Time gap between metrics samples exceeds maximum allowed interval');
  }

  const hsConfig = HS_CONFIG.healthStatus;
  const renameMap = hsConfig.renameMap as Record<string, string> | undefined;

  for (const metric of metrics) {
    const baseName = baseMetricName(metric.name);

    if (baseName === 'ceph_health_detail' && metric.value === 1) {
      const labels = extractLabels(metric.name);
      const checkName = labels['name'] || 'unknown';
      const severity = labels['severity'];
      const entryStatus = mapHealthDetailSeverity(severity);
      const countsTowardAlert = monitorSet.has(checkName);

      overview[overviewKey(checkName)] = {
        name: checkName,
        status: entryStatus,
        countsTowardAlert,
        detail: severity,
      };

      if (countsTowardAlert) {
        calculatedStatus = maxStatus(calculatedStatus, entryStatus);
        errorMessages.push(`${checkName} (${severity || 'active'})`);
      }
      continue;
    }

    if (baseName === 'cephadm_daemon_status' && metric.value === 2) {
      const labels = extractLabels(metric.name);
      const daemonName = labels['daemon_name'] || labels['ceph_daemon'] || 'daemon';
      const hostname = labels['hostname'] || '';
      const key = overviewKey('cephadm_daemon', `${daemonName}${hostname ? `@${hostname}` : ''}`);
      const entryStatus = STATUS.WARNING;

      overview[key] = {
        name: key,
        status: entryStatus,
        countsTowardAlert: true,
        detail: 'errored',
      };
      calculatedStatus = maxStatus(calculatedStatus, entryStatus);
      errorMessages.push(`cephadm daemon ${daemonName} errored`);
      continue;
    }

    if (baseName === 'ceph_health_status') {
      const entryStatus = mapClusterHealthStatusValue(metric.value);
      overview['Cluster health status'] = {
        name: 'Cluster health status',
        status: entryStatus,
        countsTowardAlert: false,
        detail: `summary=${metric.value}`,
      };
      continue;
    }

    if (hsConfig.metricPattern.test(metric.name)) {
      const displayName = renameMap?.[baseName];
      if (!displayName) {
        continue;
      }
      overview[displayName] = {
        name: displayName,
        status: mapLegacyHsMetric(baseName, metric.value),
        countsTowardAlert: false,
      };
    }
  }

  return {
    overview,
    calculatedStatus,
    errorMessages,
  };
}
