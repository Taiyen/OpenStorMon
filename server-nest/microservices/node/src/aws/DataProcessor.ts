import { Instance, Volume } from "@aws-sdk/client-ec2";
import { DBInstance } from "@aws-sdk/client-rds";
import { RestApi } from "@aws-sdk/client-api-gateway";
import { FunctionConfiguration } from "@aws-sdk/client-lambda";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { MetricPoint, MetricSpec } from "./MetricQueryBatcher";
import { InstanceTypeSpec } from "./Aws";

const GIB_TO_BYTES = 1024 * 1024 * 1024;
const MIB_TO_BYTES = 1024 * 1024;

export interface ArchitectureData {
  item_id: string;
  label: string;
  hw_type: string;
  subsystem: string;
  parents?: string[];
  hostcfg_id: string;
}

export interface ConfigurationData {
  [itemId: string]: {
    [key: string]: string | number;
  };
}

export interface PerformanceData {
  [subsystem: string]: {
    [itemId: string]: {
      [time: number]: {
        [metric: string]: number;
      };
    };
  };
}

export interface MetricResource {
  itemId: string;
  dimensionValue: string;
}

export const EC2_METRICS: MetricSpec[] = [
  { metricName: "NetworkIn", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
  { metricName: "NetworkOut", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
  { metricName: "CPUUtilization", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Average" },
  { metricName: "DiskReadBytes", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
  { metricName: "DiskWriteBytes", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
  { metricName: "DiskWriteOps", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
  { metricName: "DiskReadOps", namespace: "AWS/EC2", dimensionName: "InstanceId", stat: "Sum", perSecond: true },
];

export const EBS_METRICS: MetricSpec[] = ["VolumeReadBytes", "VolumeWriteBytes", "VolumeReadOps", "VolumeWriteOps"].map(
  (metricName) => ({ metricName, namespace: "AWS/EBS", dimensionName: "VolumeId", stat: "Sum" as const, perSecond: true })
);

export const RDS_METRICS: MetricSpec[] = [
  "CPUUtilization",
  "BurstBalance",
  "DatabaseConnections",
  "DiskQueueDepth",
  "FreeableMemory",
  "FreeStorageSpace",
  "NetworkReceiveThroughput",
  "NetworkTransmitThroughput",
  "ReadIOPS",
  "ReadLatency",
  "ReadThroughput",
  "WriteIOPS",
  "WriteLatency",
  "WriteThroughput",
].map((metricName) => ({ metricName, namespace: "AWS/RDS", dimensionName: "DBInstanceIdentifier", stat: "Average" as const }));

export const API_GATEWAY_METRICS: MetricSpec[] = ["Count", "Latency", "5XXError", "4XXError", "IntegrationLatency"].map(
  (metricName) => ({ metricName, namespace: "AWS/ApiGateway", dimensionName: "ApiName", stat: "Sum" as const })
);

export const LAMBDA_METRICS: MetricSpec[] = [
  "Invocations",
  "Errors",
  "Throttles",
  "Duration",
  "ConcurrentExecutions",
].map((metricName) => ({ metricName, namespace: "AWS/Lambda", dimensionName: "FunctionName", stat: "Sum" as const }));

export class DataProcessor {
  constructor(private readonly hostcfgId: string) { }

  private architecture: ArchitectureData[] = [];
  private configuration: ConfigurationData = {};
  private performance: PerformanceData = { ec2: {}, ebs: {}, rds: {}, api: {}, lambda: {} };
  private ec2CpuCounts: Record<string, number> = {};

  public getArchitecture(): ArchitectureData[] {
    return this.architecture;
  }

  public getConfiguration(): ConfigurationData {
    return this.configuration;
  }

  public getPerformanceData(): PerformanceData {
    return this.performance;
  }

  /** Registers a region node and returns its item_id (md5 of the region name, as in Perl). */
  public region(regionName: string): string {
    const regionId = UtilityFunctions.createHashKeyLong(regionName);
    this.architecture.push({
      item_id: regionId,
      label: regionName,
      hw_type: "aws",
      subsystem: "region",
      hostcfg_id: this.hostcfgId,
    });
    this.configuration[regionId] = { running: 0, stopped: 0 };
    return regionId;
  }

  public ec2(instances: Instance[], regionId: string, instanceTypeSpecs?: Map<string, InstanceTypeSpec>): MetricResource[] {
    const resources: MetricResource[] = [];
    for (const instance of instances) {
      const instanceId = instance.InstanceId;
      if (!instanceId) {
        continue;
      }

      const coreCount = (instance.CpuOptions?.CoreCount ?? 0) * (instance.CpuOptions?.ThreadsPerCore ?? 0);
      this.ec2CpuCounts[instanceId] = coreCount;

      const nameTag = instance.Tags?.find((tag) => tag.Key === "Name")?.Value;
      const cleanName = nameTag?.replace(/[^\x00-\x7f]/g, "");
      const label = cleanName || instanceId;

      // Nominal specs of the instance type: default vCPUs/memory, and whether DiskRead*/
      const typeSpec = instance.InstanceType ? instanceTypeSpecs?.get(instance.InstanceType) : undefined;

      this.configuration[instanceId] = {
        InstanceType: instance.InstanceType ?? "",
        ip_address: instance.PrivateIpAddress ?? "",
        CoreCount: coreCount,
        Zone: instance.Placement?.AvailabilityZone ?? "",
        State: instance.State?.Name ?? "",
        StateReason: instance.StateReason?.Message ?? "",
        power_state: instance.State?.Name === "stopped" || instance.State?.Name === "terminated" ? "off" : "on",
        Hypervisor: instance.Hypervisor ?? "",
        LaunchTime: instance.LaunchTime ? instance.LaunchTime.toISOString() : "",
        VirtualizationType: instance.VirtualizationType ?? "",
        PublicDnsName: instance.PublicDnsName ?? "",
        hostcfg_uuid: this.hostcfgId,
        hasInstanceStore: typeSpec?.hasInstanceStore ? 1 : 0,
        ...(typeSpec?.vCpus !== undefined ? { VCpus: typeSpec.vCpus } : {}),
        ...(typeSpec?.memoryBytes !== undefined ? { MemoryBytes: typeSpec.memoryBytes } : {}),
        ...(nameTag ? { Name: nameTag } : {}),
      };

      const regionConf = this.configuration[regionId];
      if (instance.State?.Name === "running") {
        regionConf.running = (regionConf.running as number) + 1;
      } else {
        regionConf.stopped = (regionConf.stopped as number) + 1;
      }

      this.architecture.push({
        item_id: instanceId,
        label: `${label} [${instanceId}]`,
        hw_type: "aws",
        subsystem: "ec2",
        parents: [regionId],
        hostcfg_id: this.hostcfgId,
      });

      resources.push({ itemId: instanceId, dimensionValue: instanceId });
    }
    return resources;
  }

  public ebs(volumes: Volume[], regionId: string): MetricResource[] {
    const resources: MetricResource[] = [];
    for (const volume of volumes) {
      const volumeId = volume.VolumeId;
      if (!volumeId) {
        continue;
      }

      this.configuration[volumeId] = {
        VolumeType: volume.VolumeType ?? "",
        Size: (volume.Size ?? 0) * GIB_TO_BYTES,
        State: volume.State ?? "",
        Zone: volume.AvailabilityZone ?? "",
        hostcfg_uuid: this.hostcfgId,
      };

      this.architecture.push({
        item_id: volumeId,
        label: volumeId,
        hw_type: "aws",
        subsystem: "ebs",
        parents: this.ebsParents(volume, regionId),
        hostcfg_id: this.hostcfgId,
      });

      resources.push({ itemId: volumeId, dimensionValue: volumeId });
    }
    return resources;
  }

  /**
   * `Volume.Attachments[].InstanceId` only ever references an EC2 instance — RDS manages its
   * own storage internally and never exposes it as an attachable EBS volume via this API.
   */
  private ebsParents(volume: Volume, regionId: string): string[] {
    const attachedInstanceId = volume.Attachments?.find((a) => a.InstanceId)?.InstanceId;
    return attachedInstanceId ? [regionId, attachedInstanceId] : [regionId];
  }

  public rds(instances: DBInstance[], regionId: string): MetricResource[] {
    const resources: MetricResource[] = [];
    for (const db of instances) {
      const resourceId = db.DbiResourceId;
      if (!resourceId) {
        continue;
      }

      this.configuration[resourceId] = {
        status: db.DBInstanceStatus ?? "",
        zone: db.AvailabilityZone ?? "",
        class: db.DBInstanceClass ?? "",
        storage: (db.AllocatedStorage ?? 0) * GIB_TO_BYTES,
        storageType: db.StorageType ?? "",
        engine: db.Engine ?? "",
        name: db.DBInstanceIdentifier ?? "",
        instance_id: resourceId,
        hostcfg_uuid: this.hostcfgId,
      };

      this.architecture.push({
        item_id: resourceId,
        label: db.DBInstanceIdentifier ?? resourceId,
        hw_type: "aws",
        subsystem: "rds",
        parents: [regionId],
        hostcfg_id: this.hostcfgId,
      });

      // CloudWatch's "AWS/RDS" namespace dimensions on DBInstanceIdentifier (the friendly name), not the resource id.
      if (db.DBInstanceIdentifier) {
        resources.push({ itemId: resourceId, dimensionValue: db.DBInstanceIdentifier });
      }
    }
    return resources;
  }

  public apiGateway(apis: RestApi[], regionId: string, region: string): MetricResource[] {
    const resources: MetricResource[] = [];
    for (const api of apis) {
      const apiId = api.id;
      if (!apiId) {
        continue;
      }

      this.configuration[apiId] = {
        name: api.name ?? "",
        created: api.createdDate ? api.createdDate.toISOString() : "",
        sourceKey: api.apiKeySource ?? "",
        description: api.description ?? "",
        region,
        hostcfg_uuid: this.hostcfgId,
      };

      this.architecture.push({
        item_id: apiId,
        label: api.name ?? apiId,
        hw_type: "aws",
        subsystem: "api",
        parents: [regionId],
        hostcfg_id: this.hostcfgId,
      });

      // CloudWatch's "AWS/ApiGateway" namespace dimensions on ApiName, not the REST API id.
      if (api.name) {
        resources.push({ itemId: apiId, dimensionValue: api.name });
      }
    }
    return resources;
  }

  public lambda(functions: FunctionConfiguration[], regionId: string, region: string): MetricResource[] {
    const resources: MetricResource[] = [];
    for (const fn of functions) {
      // Perl keyed lambdas by RevisionId, which changes on every config update — not a stable
      // identity. Use FunctionArn instead, which is stable for the life of the function.
      const functionId = fn.FunctionArn;
      if (!functionId || !fn.FunctionName) {
        continue;
      }

      this.configuration[functionId] = {
        name: fn.FunctionName,
        handler: fn.Handler ?? "",
        memory: (fn.MemorySize ?? 0) * MIB_TO_BYTES,
        runtime: fn.Runtime ?? "",
        region,
        lambda_id: functionId,
        hostcfg_uuid: this.hostcfgId,
      };

      this.architecture.push({
        item_id: functionId,
        label: fn.FunctionName,
        hw_type: "aws",
        subsystem: "lambda",
        parents: [regionId],
        hostcfg_id: this.hostcfgId,
      });

      resources.push({ itemId: functionId, dimensionValue: fn.FunctionName });
    }
    return resources;
  }

  /** Folds CloudWatch datapoints into `performance[subsystem]`; re-derives CpuCoresUtilization for EC2. */
  public recordMetrics(subsystem: keyof PerformanceData, points: MetricPoint[]): void {
    for (const point of points) {
      const bucket = (this.performance[subsystem][point.itemId] ??= {});
      const row = (bucket[point.timestamp] ??= {});
      row[point.metricName] = point.value;
    }
    if (subsystem === "ec2") {
      this.deriveCpuCoresUtilization();
    }
  }

  private deriveCpuCoresUtilization(): void {
    for (const instanceId of Object.keys(this.performance.ec2)) {
      const cpuCount = this.ec2CpuCounts[instanceId] ?? 0;
      for (const row of Object.values(this.performance.ec2[instanceId])) {
        row.CpuCount = cpuCount;
        row.CpuCoresUtilization = row.CPUUtilization ? cpuCount * (row.CPUUtilization / 100) : 0;
      }
    }
  }
}
