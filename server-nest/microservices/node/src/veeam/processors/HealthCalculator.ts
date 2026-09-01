import { AlarmStatus, ITapeServerInfo, ITriggeredAlarmInfo } from "../Types";

export enum HealthState {
  HEALTHY = "ok",
  WARNING = "warning",
  ERROR = "error",
  UNKNOWN = "unknown"
}

export class HealthCalculator {

  static calculateServerHealth(server: any) {
    if (!server?.connectionState) return HealthState.UNKNOWN;
    if (server.connectionState === "Connected") return HealthState.HEALTHY;
    return HealthState.ERROR;
  }

  static calculateProxiesHealth(proxies: any[]) {
    if (!proxies?.length) return HealthState.UNKNOWN;

    const states = proxies.map(proxy => {
      if (!proxy.state) return HealthState.UNKNOWN;
      if (proxy.state === "Ok") return HealthState.HEALTHY;
      if (proxy.state === "Warning") return HealthState.WARNING;
      return HealthState.ERROR;
    });

    if (states.some(s => s === HealthState.ERROR)) return HealthState.ERROR;
    if (states.some(s => s === HealthState.WARNING)) return HealthState.WARNING;
    if (states.every(s => s === HealthState.HEALTHY)) return HealthState.HEALTHY;
    return HealthState.UNKNOWN;
  }

  static calculateRepositoriesHealth(repositories: any[]) {
    if (!repositories?.length) return HealthState.UNKNOWN;

    const states = repositories.map(repo => {
      if (!repo.state) return HealthState.UNKNOWN;
      if (repo.state === "Ok") return HealthState.HEALTHY;
      if (repo.state === "Warning") return HealthState.WARNING;

      return HealthState.ERROR;
    });


    if (states.some(s => s === HealthState.ERROR)) return HealthState.ERROR;
    if (states.some(s => s === HealthState.WARNING)) return HealthState.WARNING;
    if (states.every(s => s === HealthState.HEALTHY)) return HealthState.HEALTHY;
    return HealthState.UNKNOWN;
  }

  static calculateJobsHealth(jobs: any[]) {
    if (!jobs?.length) return HealthState.UNKNOWN;

    const totalJobs = jobs.length;
    const failedCount = jobs.filter(job => job.status === "Failed").length;
    const warningCount = jobs.filter(job => job.status === "Warning").length;

    // Error if more than 20% of jobs are failed
    if ((failedCount / totalJobs) > 0.2) {
      return HealthState.ERROR;
    }

    // Warning if there are any failed jobs or more than 30% of jobs are warning
    if (failedCount > 0 || (warningCount / totalJobs) > 0.3) {
      return HealthState.WARNING;
    }

    // Healthy if all other jobs are successful
    if (jobs.every(job => job.status === "Success")) {
      return HealthState.HEALTHY;
    }

    return HealthState.UNKNOWN;
  }

  static calculateTapeServersHealth(tapeServers: ITapeServerInfo[]): HealthState {
    if (!tapeServers || tapeServers.length === 0) {
      return HealthState.HEALTHY;
    }

    // Check if any server must be upgraded
    const needUpgrades = tapeServers.some(tape => tape.upgradeRequired);
    if (needUpgrades)
      return HealthState.WARNING;

    return HealthState.HEALTHY;
  }

  /**
   * Filters out old alarms (older than 15 minutes)
   * @param alarms List of triggered alarms
   * @returns Filtered list of recent alarms
   */
  private static filterRecentAlarms(alarms: ITriggeredAlarmInfo[]): ITriggeredAlarmInfo[] {
    if (!alarms || alarms.length === 0) {
      return [];
    }

    const now = new Date();
    const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);

    return alarms.filter(alarm => {
      if (!alarm.triggeredTime) return false;

      const triggeredTime = new Date(alarm.triggeredTime);
      return triggeredTime >= fifteenMinutesAgo;
    });
  }

  static calculateAlarmsHealth(alarms: ITriggeredAlarmInfo[]): HealthState {
    if (!alarms || alarms.length === 0) {
      return HealthState.HEALTHY;
    }

    // Filter out old alarms (older than 15 minutes)
    const recentAlarms = this.filterRecentAlarms(alarms);

    // Check if there are any recent Error status alarms
    // NOTE: Maybe not needed, because we already filter errors via url
    const hasErrorAlarms = recentAlarms.some(alarm =>
      alarm.status === AlarmStatus.Error); 

    if (hasErrorAlarms) {
      return HealthState.ERROR;
    }

    return HealthState.HEALTHY;
  }

  /**
   * Get detailed information about critical alarms for error messaging
   * @param alarms List of triggered alarms
   * @returns Object with alarm details for error messages
   */
  static getCriticalAlarmsDetails(alarms: ITriggeredAlarmInfo[]): {
    hasError: boolean;
    errorDetails: string[];
    errorAlarms: ITriggeredAlarmInfo[];
  } {
    if (!alarms || alarms.length === 0) {
      return {
        hasError: false,
        errorDetails: [],
        errorAlarms: []
      };
    }

    // Filter out old alarms (older than 15 minutes) using shared method
    const recentAlarms = this.filterRecentAlarms(alarms);

    const errorAlarms = recentAlarms.filter(alarm =>
      alarm.status === AlarmStatus.Error
    );

    if (errorAlarms.length === 0) {
      return {
        hasError: false,
        errorDetails: [],
        errorAlarms: []
      };
    }

    const errorDetails = errorAlarms.map(alarm => {
      const objectInfo = alarm.alarmAssignment?.objectName || 'Unknown object';
      const alarmName = alarm.name || 'Unknown alarm';
      return `${alarmName} on ${objectInfo}`;
    });

    return {
      hasError: true,
      errorDetails,
      errorAlarms
    };
  }

  static calculateOverallHealth(components: {
    server: HealthState;
    proxies: HealthState;
    repositories: HealthState;
    jobs: HealthState;
    alarms: HealthState;
  }): { state: HealthState; details: string } {
    // Server has the highest priority
    if (components.server !== HealthState.HEALTHY) {
      return {
        state: components.server,
        details: "Backup server is not healthy"
      };
    }

    const componentStates = [
      components.proxies,
      components.repositories,
      components.jobs
    ];

    // if (components.alarms) {
    //   componentStates.push(components.alarms);
    // }

    if (componentStates.some(s => s === HealthState.ERROR)) {
      return {
        state: HealthState.ERROR,
        details: "One or more components are in error state"
      };
    }

    if (componentStates.some(s => s === HealthState.WARNING)) {
      return {
        state: HealthState.WARNING,
        details: "One or more components have warnings"
      };
    }

    return {
      state: HealthState.HEALTHY,
      details: "All systems operational"
    };
  }
}