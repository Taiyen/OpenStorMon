import { HealthStatusItem } from "@dto/healthStatus.dto";
import { PrometheusResponse, VirtualMachinesResponse } from "../openshift/types/Api";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { Technology } from "./FetchTask";
import { parsePrometheusText } from "./PrometheusParser";
import { CronJobsResponse, DaemonSetsResponse, DeploymentsResponse, EventsResponse, JobsResponse, NamespacesResponse, NodesResponse, PersistentVolumeClaimsResponse, PersistentVolumesResponse, PodsResponse, ReplicaSetsResponse, StatefulSetsResponse, StorageClassesResponse } from "./types/Api";

interface ConfigurationData {
  [itemId: string]: {
    [key: string]: string | number;
  };
}

interface ArchitectureData {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  parents: string[];
  hostcfg_id: string;
  interfaces?: ArchItemInterface[];
  mapping_value?: string; // for agent mapping
}

interface ArchItemInterface {
  item_id: string;
  interface_name: string;
  interface_item_id?: string;
  mac: string;
  ips: string[];
}

interface PerformanceData {
  [subsystem: string]: {
    [itemId: string]: {
      [time: number]: {
        [metric: string]: number;
      };
    };
  };
}

interface StaticPerformanceData {
  [subsystem: string]: {
    [itemId: string]: {
      [metric: string]: number;
    };
  };
}

interface CounterData {
  [subsystem: string]: {
    [itemId: string]: {
      [metric: string]: number;
      timestamp: number;
    };
  };
}

interface EventData {
  item_id: string;
  time: string;
  data: string[];
  type: string;
}

export class DataProcessor {
  constructor(
    private technology: Technology,
    private hostcfgId: string,
    private clusterName: string,
    private onlyPerformance: boolean = false,
    private namespaces: string[] = undefined,
    private skipContainers: boolean = false,
    private monitorAllNamespaces: boolean = false,
  ) { }

  private healthStatus: any[] = []; // problem with HealthStatusItem type
  private events: EventData[] = [];
  private configuration: ConfigurationData = {};
  private architecture: ArchitectureData[] = [];
  private performance: PerformanceData = {
    cluster: {},
    container: {},
    pod: {},
    node: {},
    replicaset: {},
    deployment: {},
    statefulset: {},
    job: {},
    cronjob: {},
    daemonset: {}
  };
  private counter: CounterData = {
    container: {},
    pod: {},
    node: {},
    vm: {},
  };
  private staticPerformance: StaticPerformanceData = {
    container: {},
    pod: {},
    node: {},
    vm: {},
  };
  private labelToIdMap: { [type: string]: { [label: string]: string; }; } = {
    pod: {},
    node: {},
    namespace: {},
    container: {},
    vm: {},
  };
  private valuesCheck: { [subsystem: string]: { [itemId: string]: { [metric: string]: number; }; }; } = {
    pod: {},
    node: {},
    container: {},
  };

  private nodePods: { [nodeId: string]: number; } = {};
  private ownerIds: string[] = [];
  private nodeMetadata: { [nodeName: string]: { cpu: number; memory: number; }; } = {};

  // mappings
  private podToReplicaSetMap: { [podId: string]: string; } = {};
  private replicaSetToDeploymentMap: { [replicaSetId: string]: string; } = {};
  private podToStatefulSetMap: { [podId: string]: string; } = {};
  private podToJobMap: { [podId: string]: string; } = {};
  private podToDaemonSetMap: { [podId: string]: string; } = {};
  private jobToCronJobMap: { [jobId: string]: string; } = {};
  private storageClassMap: { [storageClassName: string]: string; } = {};
  private persistentVolumeClaimMap: { [pvcId: string]: string; } = {};
  private pvcNameToPodMap: { [namespaceAndName: string]: string[]; } = {};

  getConfiguration(): ConfigurationData {
    return this.configuration;
  }

  getArchitecture(): ArchitectureData[] {
    return this.architecture;
  }

  getHealthStatus(): any[] { // problem with HealthStatusItem type
    return this.healthStatus;
  }

  getMapping(): { [type: string]: { [label: string]: string; }; } {
    return this.labelToIdMap;
  }

  getCounterData(): CounterData {
    return this.counter;
  }

  getPerformanceData(): PerformanceData {
    return this.performance;
  }

  getEvents(): EventData[] {
    return this.events;
  }

  cluster(): void {
    if (!this.onlyPerformance) {
      this.architecture.push({
        item_id: this.hostcfgId,
        label: this.clusterName,
        hw_type: this.technology,
        subsystem: "cluster",
        parents: [],
        hostcfg_id: this.hostcfgId,
      });
    }
  }

  async namespace(data: Promise<NamespacesResponse>): Promise<void> {
    const resolvedData = await data;

    for (const namespace of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(namespace.metadata.name)) {
        continue;
      }

      if (!this.onlyPerformance) {
        this.architecture.push({
          item_id: namespace.metadata.uid,
          label: namespace.metadata.name,
          hw_type: this.technology,
          subsystem: this.technology === "openshift" ? "project" : "namespace",
          parents: [this.hostcfgId],
          hostcfg_id: this.hostcfgId,
        });
      }

      this.labelToIdMap.namespace[namespace.metadata.name] = namespace.metadata.uid;
    }
  }

  async node(data: Promise<NodesResponse>): Promise<void> {
    const resolvedData = await data;

    for (const node of resolvedData.items) {
      if (!this.onlyPerformance) {
        this.architecture.push({
          item_id: node.metadata.uid,
          label: node.metadata.name,
          hw_type: this.technology,
          subsystem: "node",
          parents: [this.hostcfgId],
          hostcfg_id: this.hostcfgId,
          mapping_value: node.status.nodeInfo.systemUUID
        });

        let ips = node.status.addresses
          .filter(addr => addr.type === "InternalIP" || addr.type === "ExternalIP")
          .map(addr => addr.address)
          .sort()
          .join(", ");

        // configuration
        this.configuration[node.metadata.uid] = {
          name: node.metadata.name,
          cluster: this.clusterName,
          capacity: JSON.stringify(node.status.capacity),
          allocatable: JSON.stringify(node.status.allocatable),
          osImage: node.status.nodeInfo.osImage,
          architecture: node.status.nodeInfo.architecture,
          kubeletVersion: node.status.nodeInfo.kubeletVersion,
          containerRuntimeVersion: node.status.nodeInfo.containerRuntimeVersion,
          ip_address: ips,
          uuid: node.status.nodeInfo.systemUUID
        };

        // health status
        let overallStatus = "ok";
        let messages: string[] = [];
        let conditionRules = [
          { type: "Ready", healthy: "True" },
          { type: "MemoryPressure", healthy: "False" },
          { type: "DiskPressure", healthy: "False" },
          { type: "PIDPressure", healthy: "False" },
          { type: "NetworkUnavailable", healthy: "False" },
        ];
        for (const condition of node.status.conditions) {
          if (conditionRules.find(rule => rule.type === condition.type && rule.healthy !== condition.status)) {
            overallStatus = "error";
            messages.push(`Condition ${condition.type} is ${condition.status}, message: ${condition.message}`);
          }
        }
        this.healthStatus.push({
          item_id: node.metadata.uid,
          status: overallStatus,
          data: messages.join("\n"),
          type: 'health'
        });
      } else {
        this.staticPerformance["node"][node.metadata.uid] = {
          cpu_allocatable: this.k8sToBytes(node.status.allocatable.cpu),
          cpu_capacity: this.k8sToBytes(node.status.capacity.cpu),
          memory_allocatable: this.k8sToBytes(node.status.allocatable.memory),
          memory_capacity: this.k8sToBytes(node.status.capacity.memory),
          pods_allocatable: this.k8sToBytes(node.status.allocatable.pods),
          pods_capacity: this.k8sToBytes(node.status.capacity.pods),
          ephemeral_storage_capacity: this.k8sToBytes(node.status.capacity["ephemeral-storage"])
        };
      }

      this.labelToIdMap.node[node.metadata.name] = node.metadata.uid;
    }
  }

  async statefulset(data: Promise<StatefulSetsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const ss of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(ss.metadata.namespace)) {
        continue;
      }

      this.ownerIds.push(ss.metadata.uid);

      if (!this.onlyPerformance) {

        const architecture = {
          item_id: ss.metadata.uid,
          label: ss.metadata.name,
          hw_type: this.technology,
          subsystem: "statefulset",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[ss.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        this.architecture.push(architecture);
      }
    }
  }

  async replicaset(data: Promise<ReplicaSetsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const rs of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(rs.metadata.namespace)) {
        continue;
      }

      const deploymentId = rs.metadata.ownerReferences?.find(ref => ref.kind === "Deployment")?.uid;
      if (!deploymentId) {
        continue;
      }

      this.ownerIds.push(rs.metadata.uid);
      this.replicaSetToDeploymentMap[rs.metadata.uid] = deploymentId;

      if (!this.onlyPerformance) {

        const architecture = {
          item_id: rs.metadata.uid,
          label: rs.metadata.name,
          hw_type: this.technology,
          subsystem: "replicaset",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[rs.metadata.namespace], deploymentId],
          hostcfg_id: this.hostcfgId,
        };

        this.architecture.push(architecture);
      }
    }
  }

  async deployment(data: Promise<DeploymentsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const deployment of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(deployment.metadata.namespace)) {
        continue;
      }

      this.ownerIds.push(deployment.metadata.uid);

      if (!this.onlyPerformance) {

        const architecture = {
          item_id: deployment.metadata.uid,
          label: deployment.metadata.name,
          hw_type: this.technology,
          subsystem: "deployment",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[deployment.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        this.architecture.push(architecture);
      }
    }
  }

  async job(data: Promise<JobsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const job of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(job.metadata.namespace)) {
        continue;
      }

      this.ownerIds.push(job.metadata.uid);

      if (!this.onlyPerformance) {

        const architecture = {
          item_id: job.metadata.uid,
          label: job.metadata.name,
          hw_type: this.technology,
          subsystem: "job",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[job.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        if (job.metadata.ownerReferences) {
          for (const ownerRef of job.metadata.ownerReferences) {
            if (this.ownerIds.includes(ownerRef.uid)) {
              if (ownerRef.kind === "CronJob") {
                architecture.parents.push(ownerRef.uid);
              }
            }
          }
        } else {
          this.configuration[job.metadata.uid] = {
            standalone: 1
          };
        }

        this.architecture.push(architecture);
      }

      if (job.metadata.ownerReferences) {
        for (const ownerRef of job.metadata.ownerReferences) {
          if (this.ownerIds.includes(ownerRef.uid)) {
            if (ownerRef.kind === "CronJob") {
              this.jobToCronJobMap[job.metadata.uid] = ownerRef.uid;
            }
          }
        }
      }
    }
  }

  async cronjob(data: Promise<CronJobsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const cronjob of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(cronjob.metadata.namespace)) {
        continue;
      }

      this.ownerIds.push(cronjob.metadata.uid);

      if (!this.onlyPerformance) {
        const architecture = {
          item_id: cronjob.metadata.uid,
          label: cronjob.metadata.name,
          hw_type: this.technology,
          subsystem: "cronjob",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[cronjob.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        this.architecture.push(architecture);
      }
    }
  }

  async daemonset(data: Promise<DaemonSetsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const daemonset of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(daemonset.metadata.namespace)) {
        continue;
      }

      this.ownerIds.push(daemonset.metadata.uid);

      if (!this.onlyPerformance) {
        const architecture = {
          item_id: daemonset.metadata.uid,
          label: daemonset.metadata.name,
          hw_type: this.technology,
          subsystem: "daemonset",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[daemonset.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        this.architecture.push(architecture);
      }
    }
  }

  async pod(data: Promise<PodsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const pod of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(pod.metadata.namespace)) {
        continue;
      }

      // skip pods that are in Succeeded or Failed phase and have very short duration
      if (pod.status.phase === "Succeeded" || pod.status.phase === "Failed") {
        const terminated = pod.status.containerStatuses?.[0]?.state?.terminated;
        if (terminated?.startedAt && terminated?.finishedAt) {
          const duration = new Date(terminated.finishedAt).getTime() - new Date(terminated.startedAt).getTime();
          if (duration <= 60000) {
            continue;
          }
        }
      }

      if (!this.onlyPerformance) {
        const architecture = {
          item_id: pod.metadata.uid,
          label: pod.metadata.name,
          hw_type: this.technology,
          subsystem: "pod",
          parents: [this.hostcfgId, this.labelToIdMap.namespace[pod.metadata.namespace]],
          hostcfg_id: this.hostcfgId,
        };

        if (this.labelToIdMap.node[pod.spec.nodeName]) {
          architecture.parents.push(this.labelToIdMap.node[pod.spec.nodeName]);
        }

        if (pod.metadata.ownerReferences) {
          for (const ownerRef of pod.metadata.ownerReferences) {
            if (this.ownerIds.includes(ownerRef.uid)) {
              architecture.parents.push(ownerRef.uid);

              // if owner is replicaset, also add deployment as parent
              if (ownerRef.kind === "ReplicaSet" && this.replicaSetToDeploymentMap[ownerRef.uid] !== undefined) {
                architecture.parents.push(this.replicaSetToDeploymentMap[ownerRef.uid]);
              }
            }
          }
        }

        this.architecture.push(architecture);

        let standalone = false;
        if (pod.metadata.ownerReferences === undefined) {
          standalone = true; // pod without ownerReferences is considered standalone
        } else if (pod.metadata.ownerReferences.length === 1 && pod.metadata.ownerReferences[0].kind === "VirtualMachineInstance") {
          standalone = true; // pod with a single VirtualMachineInstance ownerReference is considered standalone
        }

        this.configuration[pod.metadata.uid] = {
          name: pod.metadata.name,
          namespace: pod.metadata.namespace,
          cluster: this.clusterName,
          status: pod.status.phase,
          hostIP: pod.status.hostIP,
          podIP: pod.status.podIP,
          startTime: pod.status.startTime,
          restartPolicy: pod.spec.restartPolicy,
          standalone: standalone ? 1 : undefined,
          nodeName: pod.spec.nodeName,
        };
      } else {
        if (this.labelToIdMap.node[pod.spec.nodeName]) {
          if (!this.nodePods[this.labelToIdMap.node[pod.spec.nodeName]]) {
            this.nodePods[this.labelToIdMap.node[pod.spec.nodeName]] = 0;
          }
          this.nodePods[this.labelToIdMap.node[pod.spec.nodeName]] += 1;
        }
        this.staticPerformance["pod"][pod.metadata.uid] = {
          cpu_request: 0,
          cpu_limit: 0,
          memory_request: 0,
          memory_limit: 0,
        };

        if (pod.metadata.ownerReferences) {
          for (const ownerRef of pod.metadata.ownerReferences) {
            if (this.ownerIds.includes(ownerRef.uid)) {
              if (ownerRef.kind === "ReplicaSet") {
                this.podToReplicaSetMap[pod.metadata.uid] = ownerRef.uid;
              } else if (ownerRef.kind === "StatefulSet") {
                this.podToStatefulSetMap[pod.metadata.uid] = ownerRef.uid;
              } else if (ownerRef.kind === "Job") {
                this.podToJobMap[pod.metadata.uid] = ownerRef.uid;
              } else if (ownerRef.kind === "DaemonSet") {
                this.podToDaemonSetMap[pod.metadata.uid] = ownerRef.uid;
              }
            }
          }
        }
      }
      this.labelToIdMap.pod[pod.metadata.name] = pod.metadata.uid;

      if (pod.spec.volumes) {
        for (const volume of pod.spec.volumes) {
          if (volume.persistentVolumeClaim?.claimName) {
            const key = `${pod.metadata.namespace}/${volume.persistentVolumeClaim.claimName}`;
            if (!this.pvcNameToPodMap[key]) {
              this.pvcNameToPodMap[key] = [];
            }
            this.pvcNameToPodMap[key].push(pod.metadata.uid);
          }
        }
      }

      if (1 == 1) {
        for (const container of pod.spec.containers) {
          const containerId = UtilityFunctions.createHashKeyLong(`${pod.metadata.uid}::${container.name}`);
          if (!this.onlyPerformance) {
            if (!this.skipContainers) {
              const containerArchitecture = {
                item_id: containerId,
                label: container.name,
                hw_type: this.technology,
                subsystem: "container",
                parents: [
                  this.hostcfgId,
                  this.labelToIdMap.namespace[pod.metadata.namespace],
                  pod.metadata.uid,
                ],
                hostcfg_id: this.hostcfgId,
              };

              if (this.labelToIdMap.node[pod.spec.nodeName]) {
                containerArchitecture.parents.push(this.labelToIdMap.node[pod.spec.nodeName]);
              }

              this.architecture.push(containerArchitecture);
            }
          } else {
            if (!this.skipContainers) {
              this.staticPerformance["container"][containerId] = {
                cpu_request: container.resources.requests?.cpu ? this.k8sToBytes(container.resources.requests.cpu) : 0,
                cpu_limit: container.resources.limits?.cpu ? this.k8sToBytes(container.resources.limits.cpu) : 0,
                memory_request: container.resources.requests?.memory ? this.k8sToBytes(container.resources.requests.memory) : 0,
                memory_limit: container.resources.limits?.memory ? this.k8sToBytes(container.resources.limits.memory) : 0,
              };
            }
            this.staticPerformance["pod"][pod.metadata.uid] = {
              cpu_request:
                this.staticPerformance["pod"][pod.metadata.uid].cpu_request +
                (container.resources.requests?.cpu ? this.k8sToBytes(container.resources.requests.cpu) : 0),
              cpu_limit:
                this.staticPerformance["pod"][pod.metadata.uid].cpu_limit +
                (container.resources.limits?.cpu ? this.k8sToBytes(container.resources.limits.cpu) : 0),
              memory_request:
                this.staticPerformance["pod"][pod.metadata.uid].memory_request +
                (container.resources.requests?.memory ? this.k8sToBytes(container.resources.requests.memory) : 0),
              memory_limit:
                this.staticPerformance["pod"][pod.metadata.uid].memory_limit +
                (container.resources.limits?.memory ? this.k8sToBytes(container.resources.limits.memory) : 0),
            };
          }
          if (!this.skipContainers) {
            this.labelToIdMap["container"][`${pod.metadata.name}::${container.name}`] = containerId;
          }
        }
      }
    }

    if (this.onlyPerformance) {
      for (const nodeId in this.nodePods) {
        if (this.staticPerformance["node"]?.[nodeId]) {
          this.staticPerformance["node"][nodeId]["pods"] = this.nodePods[nodeId];
        } else {
          this.staticPerformance["node"][nodeId] = {
            pods: this.nodePods[nodeId],
          };
        }
      }
    }
  }

  // OpenShift Virtual Machines
  async virtualMachine(data: Promise<VirtualMachinesResponse> | VirtualMachinesResponse): Promise<void> {
    const resolvedData = await data;

    this.performance["vm"] = {};

    for (const vm of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(vm.metadata.namespace)) {
        continue;
      }

      const itemId = vm.spec.domain?.firmware?.uuid ?? vm.metadata.uid;

      if (!this.onlyPerformance) {

        let interfaces: ArchItemInterface[] = [];

        for (const intf of vm.status?.interfaces) {
          interfaces.push({
            item_id: itemId,
            interface_name: intf.interfaceName,
            ips: intf.ipAddresses,
            mac: intf.mac,
          });
        }

        let parents: string[] = [this.hostcfgId, this.labelToIdMap.namespace[vm.metadata.namespace]];

        let nodeId: string;
        if (vm.status.nodeName && this.labelToIdMap.node[vm.status.nodeName]) {
          nodeId = this.labelToIdMap.node[vm.status.nodeName];
          parents.push(nodeId);
        }

        this.architecture.push({
          item_id: itemId,
          label: vm.metadata.name,
          hw_type: this.technology,
          subsystem: "vm",
          parents: parents,
          hostcfg_id: this.hostcfgId,
          interfaces: interfaces.length > 0 ? interfaces : undefined,
        });

        this.configuration[itemId] = {
          namespace: vm.metadata.namespace,
          cluster: this.clusterName,
          architecture: vm.spec.architecture,
          os: vm.status?.guestOSInfo?.prettyName || "N/A",
          machine: vm.status?.machine?.type || "N/A",
          status: vm.status?.phase || "N/A",
          memory: vm.status?.memory?.guestCurrent ? this.k8sToBytes(vm.status?.memory?.guestCurrent) : 0,
          cpu: (vm.status?.currentCPUTopology?.sockets ?? 0) * (vm.status?.currentCPUTopology?.cores ?? 0),
        };
      } else {
        this.labelToIdMap.vm[vm.metadata.name] = itemId;

        this.staticPerformance["vm"][itemId] = {
          memory: vm.status?.memory?.guestCurrent ? this.k8sToBytes(vm.status?.memory?.guestCurrent) : 0,
          cpu: (vm.status?.currentCPUTopology?.sockets ?? 0) * (vm.status?.currentCPUTopology?.cores ?? 0),
        };
      }
    }
  }

  async event(data: Promise<EventsResponse>): Promise<void> {
    const resolvedData = await data;

    if (this.onlyPerformance) {
      this.performance['cluster'][this.hostcfgId] = {
        [Date.now() / 1000]: {
          events: resolvedData.items.length,
        }
      };
    } else {
      const cutoff = new Date(Date.now() - 20 * 60 * 1000); // 20 minutes - fetch interval
      const deduped = new Map<string, typeof resolvedData.items[0]>();

      for (const event of resolvedData.items) {
        if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(event.metadata.namespace)) {
          continue;
        }

        if (event.type === 'Normal') {
          continue;
        }

        const eventTime = new Date(event.lastTimestamp || event.metadata.creationTimestamp);
        if (eventTime < cutoff) {
          continue;
        }

        const key = `${event.reason}::${event.involvedObject.name}`;
        const existing = deduped.get(key);
        if (!existing || eventTime > new Date(existing.lastTimestamp || existing.metadata.creationTimestamp)) {
          deduped.set(key, event);
        }
      }

      for (const event of deduped.values()) {
        const date = event.lastTimestamp || event.metadata.creationTimestamp;
        this.events.push({
          item_id: this.hostcfgId,
          time: date,
          type: this.technology === "openshift" ? "ocp_event" : "kube_event",
          data: [
            event.reason,
            event.message,
            event.type,
            event.involvedObject.name
          ],
        });
      }
    }
  }

  async storageclass(data: Promise<StorageClassesResponse>): Promise<void> {
    const resolvedData = await data;

    for (const sc of resolvedData.items) {
      if (!this.onlyPerformance) {
        this.architecture.push({
          item_id: sc.metadata.uid,
          label: sc.metadata.name,
          hw_type: this.technology,
          subsystem: "storageclass",
          parents: [this.hostcfgId],
          hostcfg_id: this.hostcfgId,
        });

        this.configuration[sc.metadata.uid] = {
          provisioner: sc.provisioner,
          reclaimPolicy: sc.reclaimPolicy,
          allowVolumeExpansion: sc.allowVolumeExpansion ? 1 : 0,
          volumeBindingMode: sc.volumeBindingMode,
        };

        this.storageClassMap[sc.metadata.name] = sc.metadata.uid;
      }
    }
  }

  async persistentvolume(data: Promise<PersistentVolumesResponse>): Promise<void> {
    const resolvedData = await data;

    for (const pv of resolvedData.items) {
      if (!this.onlyPerformance) {
        const parents = [this.hostcfgId];

        if (pv.spec.claimRef && this.persistentVolumeClaimMap[pv.spec.claimRef.uid]) {
          parents.push(pv.spec.claimRef.uid);
        }

        if (this.storageClassMap[pv.spec.storageClassName]) {
          parents.push(this.storageClassMap[pv.spec.storageClassName]);
        }

        this.architecture.push({
          item_id: pv.metadata.uid,
          label: pv.metadata.name,
          hw_type: this.technology,
          subsystem: "persistentvolume",
          parents: parents,
          hostcfg_id: this.hostcfgId,
        });

        this.configuration[pv.metadata.uid] = {
          capacity: pv.spec.capacity.storage,
          volumeMode: pv.spec.volumeMode,
          storageClassName: pv.spec.storageClassName,
          persistentVolumeReclaimPolicy: pv.spec.persistentVolumeReclaimPolicy,
          status: pv.status.phase,
        };
      }
    }
  }

  async persistentvolumeclaim(data: Promise<PersistentVolumeClaimsResponse>): Promise<void> {
    const resolvedData = await data;

    for (const pvc of resolvedData.items) {
      if (!this.monitorAllNamespaces && this.namespaces && !this.namespaces.includes(pvc.metadata.namespace)) {
        continue;
      }

      if (!this.onlyPerformance) {
        const parents = [this.hostcfgId, this.labelToIdMap.namespace[pvc.metadata.namespace]];

        // no need to check ownerReferences for PVCs, link PVCs to pods based on pod.spec.volumes instead
        //if (pvc.metadata.ownerReferences !== undefined) {
        //  for (const owner of pvc.metadata.ownerReferences) {
        //    if (['Pod', 'StatefulSet', 'ReplicaSet', 'Deployment', 'Job', 'CronJob'].includes(owner.kind) && this.ownerIds.includes(owner.uid)) {
        //      parents.push(owner.uid);
        //    }
        //  }
        //}

        const pvcKey = `${pvc.metadata.namespace}/${pvc.metadata.name}`;
        if (this.pvcNameToPodMap[pvcKey]) {
          for (const podId of this.pvcNameToPodMap[pvcKey]) {
            if (!parents.includes(podId)) {
              parents.push(podId);
            }
          }
        }

        if (this.storageClassMap[pvc.spec.storageClassName]) {
          parents.push(this.storageClassMap[pvc.spec.storageClassName]);
        }

        this.persistentVolumeClaimMap[pvc.metadata.uid] = pvc.metadata.name;

        this.architecture.push({
          item_id: pvc.metadata.uid,
          label: pvc.metadata.name,
          hw_type: this.technology,
          subsystem: "persistentvolumeclaim",
          parents: parents,
          hostcfg_id: this.hostcfgId,
        });

        this.configuration[pvc.metadata.uid] = {
          namespace: pvc.metadata.namespace,
          cluster: this.clusterName,
          volumeName: pvc.spec.volumeName || "N/A",
          storageClassName: pvc.spec.storageClassName || "N/A",
          accessModes: pvc.spec.accessModes ? pvc.spec.accessModes.join(", ") : "N/A",
          resourcesRequestsStorage: pvc.spec.resources.requests?.storage || "N/A",
          requestedStorage: pvc.spec.resources.requests?.storage || "N/A",
          status: pvc.status.phase,
        };
      }
    }
  }

  async cadvisor(data: Promise<string>, nodeName: string, counterData: CounterData): Promise<void> {
    const resolvedData = await data;

    const metrics = parsePrometheusText(resolvedData);

    let memory = metrics.find(m => m.name === "machine_memory_bytes")?.value;
    let cpuCores = metrics.find(m => m.name === "machine_cpu_cores")?.value;

    this.nodeMetadata[nodeName] = {
      cpu: cpuCores ?? 0,
      memory: memory ?? 0,
    };

    const namespaceSubsystem = this.technology === "openshift" ? "project" : "namespace";
    if (!this.counter[namespaceSubsystem]) {
      this.counter[namespaceSubsystem] = {};
      this.performance[namespaceSubsystem] = {};
    }

    for (const metric of metrics) {
      // container
      if (
        metric.labels.container &&
        metric.labels.container !== "POD" &&
        this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]
      ) {
        if (this.skipContainers) {
          continue;
        }

        // only openshift provides these metrics for pods and containers, skip
        if (["container_fs_read_seconds_total", "container_fs_write_seconds_total", "container_fs_usage_bytes"].includes(metric.name)) {
          continue;
        }

        // checking duplicate prometheus records from different devices
        const valCheckItem =
          this.valuesCheck["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]];
        if (valCheckItem) {
          if (valCheckItem[metric.name]) {
            if (metric.value <= valCheckItem[metric.name]) {
              continue;
            }
          } else {
            valCheckItem[metric.name] = metric.value;
          }
        } else {
          this.valuesCheck["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]] = {
            [metric.name]: metric.value,
          };
        }

        if (!this.counter["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]]) {
          this.counter["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]] = {
            timestamp: Math.floor(metric.timestamp / 1000),
          };
        }

        if (this.counter["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]][metric.name]) {
          this.counter["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]][metric.name] +=
            metric.value;
        } else {
          this.counter["container"][this.labelToIdMap["container"][`${metric.labels.pod}::${metric.labels.container}`]][metric.name] =
            metric.value;
        }
      }
      // pods & namespaces
      else if (
        (!metric.labels.container || metric.labels.container === "POD") &&
        metric.labels.pod &&
        this.labelToIdMap["pod"][metric.labels.pod]
      ) {
        // only openshift provides these metrics for pods and containers, skip
        if (["container_fs_read_seconds_total", "container_fs_write_seconds_total", "container_fs_usage_bytes"].includes(metric.name)) {
          continue;
        }

        // checking duplicate prometheus records from different devices
        const valCheckItem = this.valuesCheck["pod"][this.labelToIdMap["pod"][metric.labels.pod]];
        if (valCheckItem) {
          if (valCheckItem[metric.name]) {
            if (metric.value <= valCheckItem[metric.name]) {
              continue;
            }
          } else {
            valCheckItem[metric.name] = metric.value;
          }
        } else {
          this.valuesCheck["pod"][this.labelToIdMap["pod"][metric.labels.pod]] = {
            [metric.name]: metric.value,
          };
        }

        if (this.labelToIdMap["namespace"][metric.labels.namespace]) {
          if (!this.counter[namespaceSubsystem][this.labelToIdMap["namespace"][metric.labels.namespace]]) {
            this.counter[namespaceSubsystem][this.labelToIdMap["namespace"][metric.labels.namespace]] = {
              timestamp: Math.floor(metric.timestamp / 1000),
            };
          }

          if (this.counter[namespaceSubsystem][this.labelToIdMap["namespace"][metric.labels.namespace]][metric.name]) {
            this.counter[namespaceSubsystem][this.labelToIdMap["namespace"][metric.labels.namespace]][metric.name] += metric.value;
          } else {
            this.counter[namespaceSubsystem][this.labelToIdMap["namespace"][metric.labels.namespace]][metric.name] = metric.value;
          }
        }

        if (!this.counter["pod"][this.labelToIdMap["pod"][metric.labels.pod]]) {
          this.counter["pod"][this.labelToIdMap["pod"][metric.labels.pod]] = {
            timestamp: Math.floor(metric.timestamp / 1000),
          };
        }

        if (this.counter["pod"][this.labelToIdMap["pod"][metric.labels.pod]][metric.name]) {
          this.counter["pod"][this.labelToIdMap["pod"][metric.labels.pod]][metric.name] += metric.value;
        } else {
          this.counter["pod"][this.labelToIdMap["pod"][metric.labels.pod]][metric.name] = metric.value;
        }
      }
      // nodes
      else if (!metric.labels.container && !metric.labels.pod && this.labelToIdMap["node"][nodeName]) {
        if (
          (metric.name === "container_cpu_usage_seconds_total" || metric.name === "container_memory_working_set_bytes") &&
          metric.labels.id !== "/"
        ) {
          continue;
        }

        // filtering disk metrics to only root device
        if (
          (metric.labels.device && metric.labels.id && metric.labels.id !== "/") ||
          (["container_fs_reads_bytes_total"].includes(metric.name) && !metric.labels.device && metric.labels.id !== "/")
        ) {
          continue;
        }

        // container_fs_usage_bytes: only real block devices (/dev/...) are relevant.
        // overlay_0-*, composefs_*, tmpfs, /run, /var/lib/kubelet/pods/... all report
        // the size of the underlying device and must be excluded to avoid inflated totals.
        if (metric.name === 'container_fs_usage_bytes' && !metric.labels.device?.startsWith('/dev/')) {
          continue;
        }

        // checking duplicate prometheus records from different devices
        if (metric.labels.device && metric.labels.id) {
          const valCheckItem = this.valuesCheck["node"][metric.labels.id];
          if (valCheckItem) {
            if (valCheckItem[metric.name]) {
              if (metric.value === valCheckItem[metric.name]) {
                continue;
              }
            } else {
              valCheckItem[metric.name] = metric.value;
            }
          } else {
            this.valuesCheck["node"][metric.labels.id] = {
              [metric.name]: metric.value,
            };
          }
        }

        if (!this.counter["node"][this.labelToIdMap["node"][nodeName]]) {
          this.counter["node"][this.labelToIdMap["node"][nodeName]] = {
            timestamp: Math.floor(metric.timestamp / 1000),
          };
        }

        if (this.counter["node"][this.labelToIdMap["node"][nodeName]][metric.name] !== undefined) {
          // container_fs_usage_bytes is reported per /dev/ partition; take the max so that
          // separate partitions on the same disk don't inflate the total beyond disk capacity.
          if (metric.name === 'container_fs_usage_bytes') {
            this.counter["node"][this.labelToIdMap["node"][nodeName]][metric.name] = Math.max(
              this.counter["node"][this.labelToIdMap["node"][nodeName]][metric.name],
              metric.value
            );
          } else {
            this.counter["node"][this.labelToIdMap["node"][nodeName]][metric.name] += metric.value;
          }
        } else {
          this.counter["node"][this.labelToIdMap["node"][nodeName]][metric.name] = metric.value;
        }
      }
    }

    if (!counterData || !counterData.node) {
      return;
    }

    for (const subsystem in this.counter) {
      if (subsystem === "vm") {
        continue;
      }

      for (const itemId in this.counter[subsystem]) {
        const timestamp = this.counter[subsystem][itemId]["timestamp"];

        if (!this.performance[subsystem][itemId]) {
          if (this.staticPerformance[subsystem]?.[itemId]) {
            this.performance[subsystem][itemId] = {
              [timestamp]: { ...this.staticPerformance[subsystem][itemId] },
            };
          } else {
            this.performance[subsystem][itemId] = {
              [timestamp]: {},
            };
          }
        }

        for (const metric in this.counter[subsystem][itemId]) {
          if (metric === "timestamp") continue;

          const value = this.counter[subsystem][itemId][metric];

          if (metric === "container_cpu_usage_seconds_total" && cpuCores) {
            if (counterData[subsystem]?.[itemId]?.[metric] !== undefined) {
              const lastValue = counterData[subsystem][itemId][metric];
              const lastTimestamp = counterData[subsystem][itemId]["timestamp"];

              if (timestamp <= lastTimestamp) {
                // skip older data
                continue;
              }

              const deltaCpu = value - lastValue;
              const deltaTime = timestamp - lastTimestamp;
              const percentage = ((deltaCpu / deltaTime) * 100) / cpuCores;
              const coresUsage = (percentage / 100) * cpuCores;

              if (!this.skipMetrics[subsystem]?.includes("cpu_usage")) {
                this.performance[subsystem][itemId][timestamp]["cpu_usage"] = percentage >= 0 ? percentage : 0;
              }

              this.performance[subsystem][itemId][timestamp]["cpu"] = coresUsage >= 0 ? coresUsage : 0;
            }
          } else if (metric === "container_memory_working_set_bytes" && memory) {
            const usage = value;
            this.performance[subsystem][itemId][timestamp]["memory"] = usage >= 0 ? usage : 0;
          } else if (metric.endsWith("_total")) {
            if (this.skipMetrics[subsystem]?.includes(metric.replace("_total", ""))) {
              continue;
            }

            if (
              subsystem === "node" &&
              (metric.includes("reads_total") ||
                metric.includes("writes_total") ||
                metric.includes("read_seconds") ||
                metric.includes("write_seconds"))
            ) {
              if (counterData[subsystem]?.[itemId]?.[metric] !== undefined) {
                this.performance[subsystem][itemId][timestamp][metric] = value - counterData[subsystem][itemId][metric];
              }
            }

            let metricName = metric.replace("_total", "");
            if (this.metricRename[subsystem]?.[metricName]) {
              metricName = this.metricRename[subsystem][metricName];
            }

            if (counterData[subsystem]?.[itemId]?.[metric] !== undefined) {
              const lastTimestamp = counterData[subsystem][itemId]["timestamp"];
              if (timestamp <= lastTimestamp) {
                // skip older data
                continue;
              }

              const delta = value - counterData[subsystem][itemId][metric];
              this.performance[subsystem][itemId][timestamp][metricName] =
                delta >= 0
                  ? delta / (timestamp - lastTimestamp || 1) // avoid division by zero
                  : 0;
            }
          } else {
            if (this.skipMetrics[subsystem]?.includes(metric)) {
              continue;
            }
            this.performance[subsystem][itemId][timestamp][metric] = value;
          }
        }
      }
    }

    // process latency metrics
    for (const itemId in this.performance["node"]) {
      for (const timestamp in this.performance["node"][itemId]) {
        const datapoint = this.performance["node"][itemId][timestamp];
        if (datapoint["container_fs_read_seconds_total"] !== undefined && datapoint["container_fs_reads_total"] !== undefined) {
          datapoint["container_fs_read_latency"] =
            datapoint["container_fs_reads_total"] > 0
              ? (datapoint["container_fs_read_seconds_total"] / datapoint["container_fs_reads_total"]) * 1000
              : 0;
          this.performance["node"][itemId][timestamp]["container_fs_read_seconds_total"] = undefined;
          this.performance["node"][itemId][timestamp]["container_fs_read_seconds"] = undefined;
          this.performance["node"][itemId][timestamp]["container_fs_reads_total"] = undefined;
        }
        if (datapoint["container_fs_write_seconds_total"] !== undefined && datapoint["container_fs_writes_total"] !== undefined) {
          datapoint["container_fs_write_latency"] =
            datapoint["container_fs_writes_total"] > 0
              ? (datapoint["container_fs_write_seconds_total"] / datapoint["container_fs_writes_total"]) * 1000
              : 0;
          this.performance["node"][itemId][timestamp]["container_fs_write_seconds_total"] = undefined;
          this.performance["node"][itemId][timestamp]["container_fs_write_seconds"] = undefined;
          this.performance["node"][itemId][timestamp]["container_fs_writes_total"] = undefined;
        }
      }
    }

    //console.log(JSON.stringify(this.performance, null, 2));
  }

  async calculateData(): Promise<void> {

    // aggregate data to higher levels
    const toCalculate = [
      { map: this.podToReplicaSetMap, target: 'replicaset', source: 'pod' },
      { map: this.replicaSetToDeploymentMap, target: 'deployment', source: 'replicaset' },
      { map: this.podToStatefulSetMap, target: 'statefulset', source: 'pod' },
      { map: this.podToJobMap, target: 'job', source: 'pod' },
      { map: this.jobToCronJobMap, target: 'cronjob', source: 'job' },
      { map: this.podToDaemonSetMap, target: 'daemonset', source: 'pod' },
    ];
    const metrics = ['cpu', 'memory'];

    for (const { map, target, source } of toCalculate) {
      for (const id in this.performance[source]) {
        const ownerId = map[id];
        if (ownerId) {
          if (!this.performance[target][ownerId]) {
            this.performance[target][ownerId] = {};
          }

          for (const timestamp in this.performance[source][id]) {
            if (!this.performance[target][ownerId][timestamp]) {
              this.performance[target][ownerId][timestamp] = {};
            }

            for (const metric in this.performance[source][id][timestamp]) {
              if (!metrics.includes(metric)) continue;
              if (this.performance[target][ownerId][timestamp][metric]) {
                this.performance[target][ownerId][timestamp][metric] +=
                  this.performance[source][id][timestamp][metric];
              } else {
                this.performance[target][ownerId][timestamp][metric] =
                  this.performance[source][id][timestamp][metric];
              }
            }
          }
        }
      }
    }

    // calucate new metrics
    for (const nodeId in this.performance['node']) {
      for (const timestamp in this.performance['node'][nodeId]) {
        const datapoint = this.performance['node'][nodeId][timestamp];
        if (datapoint['container_fs_usage_bytes'] !== undefined && datapoint['ephemeral_storage_capacity'] !== undefined) {
          datapoint['ephemeral_storage_capacity_usage'] =
            datapoint['ephemeral_storage_capacity'] > 0
              ? (datapoint['container_fs_usage_bytes'] / datapoint['ephemeral_storage_capacity']) * 100
              : 0;
        }
        if (datapoint['memory'] !== undefined && datapoint['memory_capacity'] !== undefined && datapoint['memory_capacity'] > 0) {
          datapoint['memory_usage'] = (datapoint['memory'] / datapoint['memory_capacity']) * 100;
        }
      }
    }
  }

  async prometheus(data: Promise<PrometheusResponse>, counterData: CounterData): Promise<void> {
    const resolvedData = await data;

    let vmNode: { [vmId: string]: string; } = {};

    const metrics = ["kubevirt_vmi_cpu_usage_seconds_total", "kubevirt_vmi_memory_usage_bytes", "kubevirt_vmi_memory_unused_bytes"];
    const counterMetrics = [
      "kubevirt_vmi_network_receive_bytes_total",
      "kubevirt_vmi_network_transmit_bytes_total",
      "kubevirt_vmi_storage_iops_read_total",
      "kubevirt_vmi_storage_iops_write_total",
      "kubevirt_vmi_storage_read_traffic_bytes_total",
      "kubevirt_vmi_storage_write_traffic_bytes_total",
      "kubevirt_vmi_storage_read_times_seconds_total",
      "kubevirt_vmi_storage_write_times_seconds_total",
    ];

    const metricLabels = {
      "kubevirt_vmi_network_receive_bytes_total": "network_receive_bytes",
      "kubevirt_vmi_network_transmit_bytes_total": "network_transmit_bytes",
      "kubevirt_vmi_storage_iops_read_total": "read_io",
      "kubevirt_vmi_storage_iops_write_total": "write_io",
      "kubevirt_vmi_storage_read_traffic_bytes_total": "read",
      "kubevirt_vmi_storage_write_traffic_bytes_total": "write",
      "kubevirt_vmi_storage_read_times_seconds_total": "read_latency",
      "kubevirt_vmi_storage_write_times_seconds_total": "write_latency",
    };

    for (const result of resolvedData.data.result) {
      const metricName = result.metric.__name__;
      if ((metrics.includes(metricName) || counterMetrics.includes(metricName)) && this.labelToIdMap["vm"][result.metric.name]) {

        if (!this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]]) {
          this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]] = {
            timestamp: result.value[0],
          };
        }

        if (counterMetrics.includes(metricName)) {
          // get sum

          if (this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]][metricName]) {
            this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]][metricName] += +result.value[1];
          } else {
            this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]][metricName] = +result.value[1];
          }

        } else {
          this.counter["vm"][this.labelToIdMap["vm"][result.metric.name]][metricName] = +result.value[1];

          if (!vmNode[this.labelToIdMap["vm"][result.metric.name]]) {
            vmNode[this.labelToIdMap["vm"][result.metric.name]] = result.metric.node;
          }
        }
      }
    }

    for (const id in this.counter["vm"]) {
      const timestamp = this.counter["vm"][id]["timestamp"];

      if (!this.performance["vm"][id]) {
        this.performance["vm"][id] = {
          [timestamp]: {},
        };
      }

      for (const metric in this.counter["vm"][id]) {
        if (metric === "timestamp") continue;

        const value = this.counter["vm"][id][metric];

        if (metric === "kubevirt_vmi_cpu_usage_seconds_total") {
          if (counterData["vm"]?.[id]?.[metric] !== undefined && this.nodeMetadata[vmNode[id]]) {
            const lastValue = counterData["vm"][id][metric];
            const lastTimestamp = counterData["vm"][id]["timestamp"];

            if (timestamp <= lastTimestamp) {
              // skip older data
              continue;
            }

            // find host node cpu cores
            let cpuCores = this.staticPerformance["vm"]?.[id]?.["cpu"];
            if (cpuCores === undefined) {
              continue;
            }

            const deltaCpu = value - lastValue;
            const deltaTime = timestamp - lastTimestamp;
            const percentage = ((deltaCpu / deltaTime) * 100) / cpuCores;
            const coresUsage = (percentage / 100) * cpuCores;

            this.performance["vm"][id][timestamp]["cpu_utilization_percent"] = percentage >= 0 ? percentage : 0;
            this.performance["vm"][id][timestamp]["cpu_utilization_cores"] = coresUsage >= 0 ? coresUsage : 0;
            this.performance["vm"][id][timestamp]["cpu"] = this.staticPerformance["vm"][id]["cpu"];
          }
        } else if (metric === "kubevirt_vmi_memory_usage_bytes") {
          this.performance["vm"][id][timestamp]["memory"] = value >= 0 ? value : 0;
        } else if (metric === "kubevirt_vmi_memory_unused_bytes") {
          const memoryFree = value >= 0 ? value : 0;
          this.performance["vm"][id][timestamp]["memory_free"] = memoryFree;
          if (this.staticPerformance["vm"]?.[id]?.["memory"] !== undefined) {
            const memoryTotal = this.staticPerformance["vm"][id]["memory"];
            this.performance["vm"][id][timestamp]["memory_total"] = memoryTotal;
            const memoryUsed = memoryTotal - memoryFree;
            this.performance["vm"][id][timestamp]["memory_used"] = memoryUsed >= 0 ? memoryUsed : 0;
            const usagePercent = (memoryUsed / memoryTotal) * 100;
            this.performance["vm"][id][timestamp]["memory_usage"] = usagePercent >= 0 ? usagePercent : 0;
          }
        } else if (counterMetrics.includes(metric)) {
          if (counterData["vm"]?.[id]?.[metric] !== undefined) {
            const lastTimestamp = counterData["vm"][id]["timestamp"];
            if (timestamp <= lastTimestamp) {
              // skip older data
              continue;
            }

            if (["kubevirt_vmi_storage_read_times_seconds_total", "kubevirt_vmi_storage_write_times_seconds_total"].includes(metric)) {
              const deltaTime = value - counterData["vm"][id][metric];
              const deltaIops =
                metric === "kubevirt_vmi_storage_read_times_seconds_total"
                  ? this.counter["vm"][id]["kubevirt_vmi_storage_iops_read_total"] - counterData["vm"][id]["kubevirt_vmi_storage_iops_read_total"]
                  : this.counter["vm"][id]["kubevirt_vmi_storage_iops_write_total"] - counterData["vm"][id]["kubevirt_vmi_storage_iops_write_total"];

              this.performance["vm"][id][timestamp][metricLabels[metric]] =
                deltaIops > 0 ? (deltaTime / deltaIops) * 1000 : 0; // in milliseconds
            } else {
              const delta = value - counterData["vm"][id][metric];
              this.performance["vm"][id][timestamp][metricLabels[metric]] =
                delta >= 0
                  ? delta / (timestamp - lastTimestamp || 1) // avoid division by zero
                  : 0;
            }
          }
        }
      }
    }
  }

  private metricRename = {
    // node: {
    //  container_fs_read_seconds: "container_fs_read_latency",
    //  container_fs_write_seconds: "container_fs_write_latency",
    // },
  };

  private skipMetrics = {
    node: ["container_processes", "machine_cpu_cores", "machine_memory_bytes"],
    pod: ["cpu_usage", "memory_usage", "container_network_receive_packets", "container_network_transmit_packets"],
    container: ["cpu_usage", "memory_usage", "container_processes"],
    namespace: [
      "cpu_usage",
      "memory_usage",
      "container_network_receive_packets",
      "container_network_transmit_packets",
      "container_processes",
    ],
    project: [
      "cpu_usage",
      "memory_usage",
      "container_network_receive_packets",
      "container_network_transmit_packets",
      "container_processes",
    ],
  };

  private k8sToBytes(value: string): number {
    const regex = /^(\d+(?:\.\d+)?)([KMGTP]i?|Ei?)?$/i;
    const match = value.trim().match(regex);

    if (!match) {
      console.log(`Unable to parse k8s resource value: ${value}, storing as string.`);
      return 0;
    }

    const num = parseFloat(match[1]);
    //const unit = match[2]?.toUpperCase() || "";
    const unit = match[2] || "";

    const multipliers: Record<string, number> = {
      n: 0.000000001,
      u: 0.000001,
      m: 0.001,
      "": 1,
      K: 1e3,
      k: 1e3,
      M: 1e6,
      G: 1e9,
      T: 1e12,
      P: 1e15,
      E: 1e18,
      Ki: 1024,
      Mi: 1024 ** 2,
      Gi: 1024 ** 3,
      Ti: 1024 ** 4,
      Pi: 1024 ** 5,
      Ei: 1024 ** 6,
    };

    const multiplier = multipliers[unit];
    if (multiplier === undefined) {
      console.error(`Unknown unit encountered in k8sToBytes: "${unit}"`);
      return 0;
    }

    return num * multiplier;
  }
}
