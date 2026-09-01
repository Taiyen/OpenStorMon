import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { CronJobsResponse, DaemonSetsResponse, DeploymentsResponse, EventsResponse, JobsResponse, NamespacesResponse, NodesResponse, PersistentVolumeClaimsResponse, PersistentVolumesResponse, PodsResponse, ReplicaSetsResponse, StatefulSetsResponse, StorageClassesResponse } from "./types/Api";
import { PrometheusResponse, VirtualMachinesResponse } from "../openshift/types/Api";

export class Kubernetes {
  constructor(
    private protocol: string,
    private endpoint: string,
    private token: string,
    private prometheusEndpoint?: string
  ) { }

  PATH_NODES = "api/v1/nodes";
  PATH_PODS = "api/v1/pods";
  PATH_NAMESPACES = "api/v1/namespaces";
  PATH_DEPLOYMENTS = "apis/apps/v1/deployments";
  PATH_REPLICA_SETS = "apis/apps/v1/replicasets";
  PATH_STATEFUL_SETS = "apis/apps/v1/statefulsets";
  PATH_JOBS = "apis/batch/v1/jobs";
  PATH_CRONJOBS = "apis/batch/v1/cronjobs";
  PATH_VIRTUAL_MACHINES = "apis/kubevirt.io/v1/virtualmachineinstances";
  PATH_EVENTS = "api/v1/events";
  PATH_STORAGE_CLASSES = "apis/storage.k8s.io/v1/storageclasses";
  PATH_PVS = "api/v1/persistentvolumes";
  PATH_PVCS = "api/v1/persistentvolumeclaims";
  PATH_DAEMONSETS = "apis/apps/v1/daemonsets";

  DEFAULT_TIMEOUT = 30000;

  public async getNodes(): Promise<NodesResponse> {
    return await this.#makeRequest<NodesResponse>(RequestMethod.GET, this.PATH_NODES);
  }

  public async getPods(): Promise<PodsResponse> {
    return await this.#makeRequest<PodsResponse>(RequestMethod.GET, this.PATH_PODS);
  }

  public async getNamespaces(): Promise<NamespacesResponse> {
    return await this.#makeRequest<NamespacesResponse>(RequestMethod.GET, this.PATH_NAMESPACES);
  }

  public async getDeployments(): Promise<DeploymentsResponse> {
    return await this.#makeRequest<DeploymentsResponse>(RequestMethod.GET, this.PATH_DEPLOYMENTS);
  }

  public async getReplicaSets(): Promise<ReplicaSetsResponse> {
    return await this.#makeRequest<ReplicaSetsResponse>(RequestMethod.GET, this.PATH_REPLICA_SETS);
  }

  public async getStatefulSets(): Promise<StatefulSetsResponse> {
    return await this.#makeRequest<StatefulSetsResponse>(RequestMethod.GET, this.PATH_STATEFUL_SETS);
  }

  public async getJobs(): Promise<JobsResponse> {
    return await this.#makeRequest<JobsResponse>(RequestMethod.GET, this.PATH_JOBS);
  }

  public async getCronJobs(): Promise<CronJobsResponse> {
    return await this.#makeRequest<CronJobsResponse>(RequestMethod.GET, this.PATH_CRONJOBS);
  }

  public async getEvents(): Promise<EventsResponse> {
    return await this.#makeRequest<EventsResponse>(RequestMethod.GET, this.PATH_EVENTS);
  }

  public async getStorageClasses(): Promise<StorageClassesResponse> {
    return await this.#makeRequest<StorageClassesResponse>(RequestMethod.GET, this.PATH_STORAGE_CLASSES);
  }

  public async getPersistentVolumes(): Promise<PersistentVolumesResponse> {
    return await this.#makeRequest<PersistentVolumesResponse>(RequestMethod.GET, this.PATH_PVS);
  }

  public async getPersistentVolumeClaims(): Promise<PersistentVolumeClaimsResponse> {
    return await this.#makeRequest<PersistentVolumeClaimsResponse>(RequestMethod.GET, this.PATH_PVCS);
  }

  public async getDaemonSets(): Promise<DaemonSetsResponse> {
    return await this.#makeRequest<DaemonSetsResponse>(RequestMethod.GET, this.PATH_DAEMONSETS);
  }

  // Openshift specific
  public async getVirtualMachines(): Promise<VirtualMachinesResponse> {
    return await this.#makeRequest<VirtualMachinesResponse>(RequestMethod.GET, this.PATH_VIRTUAL_MACHINES, undefined, true);
  }

  public async getPrometheusMetrics(): Promise<PrometheusResponse> {
    if (!this.prometheusEndpoint) {
      throw new Error("Prometheus endpoint is not defined.");
    }
    const path = `${this.prometheusEndpoint}/api/v1/query?query={__name__=~"kubevirt_vmi_.*"}`;
    return await this.#makeRequest<PrometheusResponse>(RequestMethod.GET, path);
  }

  public async getNodeCAdvisorData(nodeName: string): Promise<string> {
    const path = `api/v1/nodes/${nodeName}/proxy/metrics/cadvisor`;
    return await this.#makeRequest<string>(RequestMethod.GET, path, false);
  }

  #makeUrl(path: string): string {
    return `${this.protocol}://${this.endpoint}/${path}`;
  }

  async #makeRequest<T>(method: RequestMethod, path: string, parse: boolean = true, skip404: boolean = false): Promise<T> {
    const url = path.startsWith("http") ? path : this.#makeUrl(path);

    const response = await RequestBuilder.simpleRequest(
      {
        protocol: url.includes("https") ? PROTO.HTTPS : PROTO.HTTP,
        url: url,
        timeout: this.DEFAULT_TIMEOUT,
        method: method,
        headers: {
          authorization: `Bearer ${this.token}`,
        },
      },
      true,
      undefined,
      undefined,
      1
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (skip404 && response.statusCode === 404) {
        return null;
      }
      throw new Error(`Request to ${url} failed with status code ${response.statusCode}`);
    }

    return parse ? (JSON.parse(response.body) as T) : (response.body as T);
  }
}
