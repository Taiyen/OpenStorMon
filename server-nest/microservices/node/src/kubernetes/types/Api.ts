export interface NodesResponse {
  items: Node[];
}

export interface NamespacesResponse {
  items: Namespace[];
}

export interface PodsResponse {
  items: Pod[];
}

export interface DeploymentsResponse {
  items: Deployment[];
}

export interface ReplicaSetsResponse {
  items: ReplicaSet[];
}

export interface StatefulSetsResponse {
  items: StatefulSet[];
}

export interface JobsResponse {
  items: Job[];
}

export interface CronJobsResponse {
  items: CronJob[];
}

export interface EventsResponse {
  items: Event[];
}

export interface StorageClassesResponse {
  items: StorageClass[];
}

export interface PersistentVolumesResponse {
  items: PersistentVolume[];
}

export interface PersistentVolumeClaimsResponse {
  items: PersistentVolumeClaim[];
}

export interface DaemonSetsResponse {
  items: DaemonSet[];
}

export interface Node {
  metadata: {
    name: string;
    uid: string;
    labels: {
      [key: string]: string;
    };
    annotations: {
      [key: string]: string;
    };
  };
  status: {
    capacity: {
      cpu: string;
      memory: string;
      pods: string;
    };
    allocatable: {
      cpu: string;
      memory: string;
      pods: string;
    };
    conditions: Array<{
      type: string;
      status: string;
      lastHeartbeatTime: string;
      lastTransitionTime: string;
      reason?: string;
      message?: string;
    }>;
    addresses: Array<{
      type: string;
      address: string;
    }>;
    nodeInfo: {
      machineID: string;
      systemUUID: string;
      bootID: string;
      kernelVersion: string;
      osImage: string;
      containerRuntimeVersion: string;
      kubeletVersion: string;
      kubeProxyVersion: string;
      operatingSystem: string;
      architecture: string;
    };
  };
}

export interface Namespace {
  metadata: {
    name: string;
    uid: string;
  };
}

export interface Pod {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
    labels: {
      [key: string]: string;
    };
    annotations: {
      [key: string]: string;
    };
    ownerReferences: Array<{
      apiVersion: string;
      kind: string;
      name: string;
      uid: string;
    }>;
  };
  status: {
    phase: string;
    hostIP: string;
    podIP: string;
    startTime: string;
    containerStatuses: Array<{
      name: string;
      state: {
        waiting?: {
          reason: string;
          message: string;
        };
        running?: {
          startedAt: string;
        };
        terminated?: {
          exitCode: number;
          reason: string;
          startedAt: string;
          finishedAt: string;
          message?: string;
        };
      };
      ready: boolean;
      restartCount: number;
      image: string;
      imageID: string;
      containerID?: string;
    }>;
  };
  spec: {
    nodeName: string;
    restartPolicy: string;
    containers: Array<{
      name: string;
      image: string;
      resources: {
        requests?: {
          cpu: string;
          memory: string;
        };
        limits?: {
          cpu: string;
          memory: string;
        };
      };
    }>;
    volumes?: Array<{
      name: string;
      persistentVolumeClaim?: {
        claimName: string;
      };
    }>;
  };
}

export interface Deployment {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
  };
  spec: {
    selector: {
      matchLabels: {
        [key: string]: string;
      };
    };
  };
}

export interface ReplicaSet {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
    ownerReferences: Array<{
      apiVersion: string;
      kind: string;
      name: string;
      uid: string;
    }>;
  };
  spec: {
    replicas: number;
    selector: {
      matchLabels: {
        [key: string]: string;
      };
    };
  };
}

export interface StatefulSet {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
  };
  spec: {
    replicas: number;
    selector: {
      matchLabels: {
        [key: string]: string;
      };
    };
  };
}

export interface Job {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
    ownerReferences: Array<{
      apiVersion: string;
      kind: string;
      name: string;
      uid: string;
    }>;
  };
  spec: {
    completions: number;
    parallelism: number;
    selector: {
      matchLabels: {
        [key: string]: string;
      };
    };
  };
}

export interface CronJob {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
  };
  spec: {
    schedule: string;
    concurrencyPolicy: string;
    jobTemplate: {
      spec: {
        completions: number;
        parallelism: number;
        selector: {
          matchLabels: {
            [key: string]: string;
          };
        };
      };
    };
  };
}

export interface Event {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
    creationTimestamp: string;
  };
  involvedObject: {
    kind: string;
    namespace: string;
    name: string;
    uid: string;
    apiVersion: string;
    resourceVersion: string;
  };
  reason: string;
  message: string;
  source: {
    component: string;
    host?: string;
  };
  firstTimestamp: string;
  lastTimestamp: string;
  count: number;
  type: string;
}

export interface StorageClass {
  metadata: {
    name: string;
    uid: string;
  };
  provisioner: string;
  parameters: {
    [key: string]: string;
  };
  reclaimPolicy: string;
  volumeBindingMode: string;
  allowVolumeExpansion: boolean;
}

export class PersistentVolume {
  metadata: {
    name: string;
    uid: string;
  };
  spec: {
    capacity: {
      storage: string;
    };
    accessModes: string[];
    persistentVolumeReclaimPolicy: string;
    storageClassName: string;
    volumeMode: string;
    claimRef?: {
      name: string;
      namespace: string;
      uid: string;
    };
  };
  status: {
    phase: string;
    message?: string;
    reason?: string;
  };
}

export class PersistentVolumeClaim {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
    ownerReferences: Array<{
      apiVersion: string;
      kind: string;
      name: string;
      uid: string;
    }>;
  };
  spec: {
    accessModes: string[];
    resources: {
      requests: {
        storage: string;
      };
    };
    storageClassName?: string;
    volumeName?: string;
  };
  status: {
    phase: string;
    accessModes: string[];
    capacity?: {
      storage: string;
    };
    message?: string;
    reason?: string;
  };
}

export interface DaemonSet {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
  };
  spec: {
    selector: {
      matchLabels: {
        [key: string]: string;
      };
    };
  };
}