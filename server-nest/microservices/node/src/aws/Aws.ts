import {
  DescribeRegionsCommand,
  EC2Client,
  Instance,
  _InstanceType,
  paginateDescribeInstances,
  paginateDescribeInstanceTypes,
  paginateDescribeVolumes,
  Volume,
} from "@aws-sdk/client-ec2";
import { CloudWatchClient, MetricDataQuery, MetricDataResult, paginateGetMetricData } from "@aws-sdk/client-cloudwatch";
import { DBInstance, paginateDescribeDBInstances, RDSClient } from "@aws-sdk/client-rds";
import { FunctionConfiguration, LambdaClient, paginateListFunctions } from "@aws-sdk/client-lambda";
import { APIGatewayClient, paginateGetRestApis, RestApi } from "@aws-sdk/client-api-gateway";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { AwsCredentials } from "./types/Common";

const CLIENT_CONFIG = {
  maxAttempts: 5,
  retryMode: "adaptive" as const,
};

export interface InstanceTypeSpec {
  hasInstanceStore: boolean;
  vCpus?: number;
  memoryBytes?: number;
}

export class Aws {
  private readonly ec2: EC2Client;
  private readonly cloudwatch: CloudWatchClient;
  private readonly rds: RDSClient;
  private readonly lambda: LambdaClient;
  private readonly apiGateway: APIGatewayClient;
  private readonly sts: STSClient;

  constructor(private readonly region: string, credentials: AwsCredentials) {
    const clientOptions = { region, credentials, ...CLIENT_CONFIG };
    this.ec2 = new EC2Client(clientOptions);
    this.cloudwatch = new CloudWatchClient(clientOptions);
    this.rds = new RDSClient(clientOptions);
    this.lambda = new LambdaClient(clientOptions);
    this.apiGateway = new APIGatewayClient(clientOptions);
    this.sts = new STSClient(clientOptions);
  }

  public static async getAllRegions(credentials: AwsCredentials): Promise<string[]> {
    const client = new EC2Client({ region: "us-east-1", credentials, ...CLIENT_CONFIG });
    try {
      const response = await client.send(new DescribeRegionsCommand({}));
      return (response.Regions ?? [])
        .map((r) => r.RegionName)
        .filter((name): name is string => !!name)
        .sort();
    } finally {
      client.destroy();
    }
  }

  /** Validates credentials by asking STS who they belong to; replaces Perl's `aws --version` check. */
  public async verifyCredentials(): Promise<{ accountId?: string; arn?: string; }> {
    const response = await this.sts.send(new GetCallerIdentityCommand({}));
    return { accountId: response.Account, arn: response.Arn };
  }

  public async describeInstances(): Promise<Instance[]> {
    const instances: Instance[] = [];
    for await (const page of paginateDescribeInstances({ client: this.ec2 }, {})) {
      for (const reservation of page.Reservations ?? []) {
        instances.push(...(reservation.Instances ?? []));
      }
    }
    return instances;
  }

  /**
   * Maps each given instance type to its nominal specs: default vCPU count, default memory, and
   * whether it supports instance store (local ephemeral disks — the `AWS/EC2` `DiskRead*`/
   */
  public async describeInstanceTypes(instanceTypes: _InstanceType[]): Promise<Map<string, InstanceTypeSpec>> {
    const result = new Map<string, InstanceTypeSpec>();
    const uniqueTypes = [...new Set(instanceTypes)];
    for (let i = 0; i < uniqueTypes.length; i += 100) {
      const chunk = uniqueTypes.slice(i, i + 100);
      for await (const page of paginateDescribeInstanceTypes({ client: this.ec2 }, { InstanceTypes: chunk })) {
        for (const type of page.InstanceTypes ?? []) {
          if (type.InstanceType) {
            result.set(type.InstanceType, {
              hasInstanceStore: !!type.InstanceStorageSupported,
              vCpus: type.VCpuInfo?.DefaultVCpus,
              memoryBytes: type.MemoryInfo?.SizeInMiB ? type.MemoryInfo.SizeInMiB * 1024 * 1024 : undefined,
            });
          }
        }
      }
    }
    return result;
  }

  public async describeVolumes(): Promise<Volume[]> {
    const volumes: Volume[] = [];
    for await (const page of paginateDescribeVolumes({ client: this.ec2 }, {})) {
      volumes.push(...(page.Volumes ?? []));
    }
    return volumes;
  }

  public async describeDBInstances(): Promise<DBInstance[]> {
    const instances: DBInstance[] = [];
    for await (const page of paginateDescribeDBInstances({ client: this.rds }, {})) {
      instances.push(...(page.DBInstances ?? []));
    }
    return instances;
  }

  public async getRestApis(): Promise<RestApi[]> {
    const apis: RestApi[] = [];
    for await (const page of paginateGetRestApis({ client: this.apiGateway }, {})) {
      apis.push(...(page.items ?? []));
    }
    return apis;
  }

  public async listFunctions(): Promise<FunctionConfiguration[]> {
    const functions: FunctionConfiguration[] = [];
    for await (const page of paginateListFunctions({ client: this.lambda }, {})) {
      functions.push(...(page.Functions ?? []));
    }
    return functions;
  }

  /** A single `GetMetricData` batch; caller (`MetricQueryBatcher`) keeps each call within the 500-query limit. */
  public async getMetricData(queries: MetricDataQuery[], startTime: Date, endTime: Date): Promise<MetricDataResult[]> {
    const results: MetricDataResult[] = [];
    for await (const page of paginateGetMetricData(
      { client: this.cloudwatch },
      { MetricDataQueries: queries, StartTime: startTime, EndTime: endTime }
    )) {
      results.push(...(page.MetricDataResults ?? []));
    }
    return results;
  }

  public destroy(): void {
    this.ec2.destroy();
    this.cloudwatch.destroy();
    this.rds.destroy();
    this.lambda.destroy();
    this.apiGateway.destroy();
    this.sts.destroy();
  }
}
