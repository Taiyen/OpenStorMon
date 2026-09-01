import { MIGRATION_MODE, TargetMetric } from "./constants/estimator.constants";

export interface EstimatorData {
  licensed: boolean
  sources: EstimatorSourceServer[]
  destination: {
    existing: EstimatorDestinationExistingServer[]
    newModel: EstimatorDestinationNewMachineGroup[];
  }
}

type DestinationType = {
  type: typeof MIGRATION_MODE.newModel,
  source: EstimatorDestinationNewMachine
} | {
  type: typeof MIGRATION_MODE.existing,
  source: EstimatorRequestDestinationExistingServer
};

export class EstimatorBaseRequest {
  sizingMetric: TargetMetric;
  destination: DestinationType;
  source: {
    items: EstimatorSourceServer[];
  };
  dateRange: {
    start: number;
    end: number;
  };
}

/**
 * Currently existing server that will be migrated
 */
export class EstimatorSourceServer {
  disabled?: boolean;
  item_id: string;
  label: string;
  estimatorId: string; // this might be unnecessary
  children: ChildItem[]; // lpars
}

export class ChildItem {
  item_id: string;
  label: string;
}

/**
 * Existing server+pool as migration target
 */
export class EstimatorDestinationExistingServer {
  item_id: string;
  estimatorId: string;
  label: string;
  children: ChildItem[]; // pools
}

/**
 * Existing server+pool as migration target
 */
export class EstimatorRequestDestinationExistingServer {
  item_id: string;
  estimatorId: string;
  label: string;
  children: ChildItem; // pool
}

export class EstimatorDestinationNewMachineGroup {
  powerVersion: string;
  serverGroup: EstimatorDestinationNewMachine[];
}

/**
  * Nonexistent server, use MTMS to estimate sizing
  */
export class EstimatorDestinationNewMachine {
  serverPlatformModel: string;
  serverType: string;
  processorType: string; // PowerXY / SMT
  processorFreq: string;
  versionFix: string;
}
