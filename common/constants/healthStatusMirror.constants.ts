import { Color } from './color.constants';


export enum Severity {
  OK = 'ok',
  WARNING = 'warning',
  ERROR = 'error',
  UNKNOWN = 'unknown',
}

export const SeverityValues = {
  "ok": 1,
  "warning": 2,
  "error": 3,
  "unknown": 4
}

export const MIRROR_COLORS = {
  [Severity.OK]: Color.health.mirror.ok,
  [Severity.ERROR]: Color.health.mirror.error,
  [Severity.WARNING]: Color.health.mirror.warning,
  [Severity.UNKNOWN]: Color.health.mirror.unknown,
  [SeverityValues[Severity.OK]]: Color.health.mirror.ok,
  [SeverityValues[Severity.ERROR]]: Color.health.mirror.error,
  [SeverityValues[Severity.WARNING]]: Color.health.mirror.warning,
  [SeverityValues[Severity.UNKNOWN]]: Color.health.mirror.unknown,
} as const;

export type RelDirection = "left" | "right";

export enum RelDirectionEnum {
    LEFT = "left",
    RIGHT = "right"
}

export const HSMSateSeverity = {
  consistent_copying: Severity.OK,
  consistent_synchronized: Severity.OK,
  inconsistent_copying: Severity.WARNING,
  consistent_disconnected: Severity.ERROR,
  inconsistent_disconnected: Severity.ERROR,
  consistent_stopped: Severity.ERROR,
  inconsistent_stopped: Severity.ERROR,
  idling_disconnected: Severity.ERROR,
  idling: Severity.ERROR,
  "Copy Pending": Severity.OK,
  "Target Copy Pending": Severity.OK,
  "Full Duplex": Severity.OK,
  "Target Full Duplex": Severity.OK,
  "Suspended": Severity.WARNING,
  "Target Suspended": Severity.WARNING,
  "Validation Required": Severity.WARNING,
  "Invalid State": Severity.ERROR,
  "Volume Inaccessible": Severity.ERROR,
  "PAIR": Severity.OK,
  "PSUS": Severity.ERROR,
  "PSUE": Severity.ERROR,
  "PausedDisconnected": Severity.ERROR,
  "ResumingConnected": Severity.OK,
  "ResumingRRSync": Severity.OK,
  "ResumingLocalSync": Severity.OK,
  "ResumingDataTransfer": Severity.OK,
  "Active": Severity.OK,
  "Idle": Severity.OK,
  "Paused Cluster Full": Severity.ERROR,
  "PausedExceededMaxSnapshotCount": Severity.ERROR,
  "PausedManual": Severity.WARNING,
  "PausedManualRemote": Severity.WARNING,
  "PausedQoS": Severity.WARNING,
  "PausedSlowLink": Severity.WARNING,
  "PausedVolumeSizeMismatch": Severity.WARNING,
  "PausedXCopy": Severity.WARNING,
  "StoppedMisconfigured": Severity.ERROR,
  "PausedMisconfigured": Severity.WARNING,
  "New": Severity.OK,
  "New-SyncFromSnap": Severity.OK,
  "New-PreSynced": Severity.OK,
  "Syncing": Severity.OK,
  "Synced": Severity.OK,
  "NotSynced": Severity.ERROR,
  "Failsafe": Severity.ERROR,
  "Stale": Severity.WARNING,
  "Logging": Severity.ERROR,
  "Starting": Severity.OK,
  "Started": Severity.OK,
  "Stopped": Severity.ERROR,
  "Stopped(Grow_Failed)": Severity.ERROR,
  "Backup": Severity.OK,
  "Restart": Severity.OK
}