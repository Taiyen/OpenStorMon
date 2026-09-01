export interface VirtualMachinesResponse {
  items: VirtualMachine[];
}

export interface VirtualMachine {
  metadata: {
    name: string;
    uid: string;
    namespace: string;
  };
  spec: {
    architecture: string;
    domain: {
      firmware: {
        uuid: string;
      };
    }
  };
  status: {
    nodeName: string;
    conditions: Array<{
      type: string;
      status: string;
      lastTransitionTime: string;
      reason?: string;
      message?: string;
    }>;
    guestOSInfo: {
      id: string;
      kernelRelease: string;
      kernelVersion: string;
      machine: string;
      name: string;
      prettyName: string;
      version: string;
      versionId: string;
    };
    interfaces: Array<{
      interfaceName: string;
      ipAddress: string;
      ipAddresses: string[];
      linkState: string;
      mac: string;
      name: string;
      podInterfaceName: string;
    }>;
    machine: {
      type: string;
    };
    memory: {
      guestAtBoot: string;
      guestCurrent: string;
      guestRequested: string;
    };
    currentCPUTopology: {
      cores: number;
      sockets: number;
    };
    phase: string;
  };
}

export interface PrometheusResponse {
  status: string;
  data: {
    resultType: string;
    result: PrometheusResult[];
  };
}

export interface PrometheusResult {
  metric: PrometheusMetric;
  value: [number, string];
}

export interface PrometheusMetric {
  __name__: string;
  instance: string;
  name: string;
  namespace: string;
  node: string;
}

