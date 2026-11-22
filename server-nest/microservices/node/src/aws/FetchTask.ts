import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { AwsBaseProps, AwsCredentials, TaskInfo } from "./types/Common";
import { Aws, InstanceTypeSpec } from "./Aws";
import { buildMetricRequests, MetricQueryBatcher } from "./MetricQueryBatcher";
import { DataProcessor, EBS_METRICS, EC2_METRICS, API_GATEWAY_METRICS, LAMBDA_METRICS, RDS_METRICS } from "./DataProcessor";
import { limitConcurrency } from "./ConcurrencyLimiter";

const REGION_CONCURRENCY = 5;
/** Safety margin so CloudWatch datapoints that haven't been published yet aren't requested. */
const CLOUDWATCH_PUBLISH_DELAY_SECONDS = 30;
const MAX_LOOKBACK_SECONDS = 1800;
const DEFAULT_LOOKBACK_SECONDS = 1200;

export function handleStatus(rc: number, status: keyof typeof JOB_STATUS): keyof typeof JOB_STATUS {
  if (UtilityFunctions.isSuccessStatusCode(rc) && status !== JOB_STATUS.unauthorized && status !== JOB_STATUS.error) {
    return JOB_STATUS.successful;
  }
  if (rc === 401 && status !== JOB_STATUS.error) {
    return JOB_STATUS.unauthorized;
  }
  return JOB_STATUS.error;
}

export class FetchTask extends Task {
  private serviceClient: ServiceClient;

  constructor(data: any, client: any) {
    super(data, client);
  }

  public async execute(): Promise<void> {
    const taskInfo: TaskInfo = {
      jwt: this.data.jwt,
      task: this.data.task,
      data: this.data.data as AwsBaseProps,
    };

    let status: keyof typeof JOB_STATUS = JOB_STATUS.successful;

    const logger = new ServiceLogger(
      taskInfo.data.microservice,
      taskInfo.data.hostcfg_id,
      taskInfo.data.hostalias,
      true // colored output
    );

    this.serviceClient = new ServiceClient(this.client.getClientAddress(), taskInfo, logger);
    this.serviceClient.startJob();
    this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} successfully started.`);

    try {
      const credentials: AwsCredentials = {
        accessKeyId: taskInfo.data.aws_access_key_id,
        secretAccessKey: taskInfo.data.aws_secret_access_key,
      };
      const period = taskInfo.data.interval || 300;
      const regions = taskInfo.data.regions ?? [];

      await this.verifyCredentials(credentials, regions[0]);

      const nowSeconds = Math.floor(Date.now() / 1000);
      const serviceData = await this.serviceClient.getData();
      const lastTimestamp: number = serviceData?.timestamp ?? nowSeconds - DEFAULT_LOOKBACK_SECONDS;
      const timeFrom = new Date(Math.max(lastTimestamp, nowSeconds - MAX_LOOKBACK_SECONDS) * 1000);
      const timeTo = new Date((nowSeconds - CLOUDWATCH_PUBLISH_DELAY_SECONDS) * 1000);

      const dataProcessor = new DataProcessor(taskInfo.data.hostcfg_id);
      let instancesFound = false;

      const limitRegions = limitConcurrency(REGION_CONCURRENCY);
      await Promise.all(
        regions.map((region) =>
          limitRegions(async () => {
            const found = await this.processRegion(region, credentials, period, timeFrom, timeTo, dataProcessor, logger);
            instancesFound = instancesFound || found;
          })
        )
      );

      this.serviceClient.hasData(
        instancesFound,
        instancesFound ? "Successfully fetched EC2 instances" : "No EC2 instances found"
      );

      await this.serviceClient.saveData({ timestamp: nowSeconds - 300 });

      const archSaveResult = await this.serviceClient.saveArchitecture(dataProcessor.getArchitecture());
      logger.debug(`Architecture was saved with status: ${archSaveResult.statusCode}`, 1);
      status = handleStatus(archSaveResult.statusCode, status);

      const confSaveResult = await this.serviceClient.saveConfJSON(dataProcessor.getConfiguration());
      logger.debug(`Configuration was saved with status: ${confSaveResult.statusCode}`, 1);
      status = handleStatus(confSaveResult.statusCode, status);

      const perfSaveResult = await this.serviceClient.saveJSON2({ aws: dataProcessor.getPerformanceData() });
      logger.debug(`Performance was saved with status: ${perfSaveResult.statusCode}`, 1);
      status = handleStatus(perfSaveResult.statusCode, status);
    } catch (error) {
      status = JOB_STATUS.error;
      logger.error(`Error: ${error.message}`);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }

  /** Validates credentials via STS, replacing Perl's `aws --version` CLI-presence check. */
  private async verifyCredentials(credentials: AwsCredentials, sampleRegion: string | undefined): Promise<void> {
    const aws = new Aws(sampleRegion ?? "us-east-1", credentials);
    try {
      await aws.verifyCredentials();
      this.serviceClient.isConnected(true, "Successfully authenticated with AWS");
    } catch (error) {
      this.serviceClient.isConnected(false, `AWS authentication failed: ${error.message}`);
      this.serviceClient.hasData(false);
      throw error;
    } finally {
      aws.destroy();
    }
  }

  private async processRegion(
    region: string,
    credentials: AwsCredentials,
    period: number,
    timeFrom: Date,
    timeTo: Date,
    dataProcessor: DataProcessor,
    logger: ServiceLogger
  ): Promise<boolean> {
    const aws = new Aws(region, credentials);
    try {
      const regionId = dataProcessor.region(region);

      const [instances, volumes, dbInstances, restApis, functions] = await Promise.all([
        aws.describeInstances().catch((e) => {
          logger.error(`Failed to describe EC2 instances in ${region}: ${e.message}`);
          return [];
        }),
        aws.describeVolumes().catch((e) => {
          logger.error(`Failed to describe EBS volumes in ${region}: ${e.message}`);
          return [];
        }),
        aws.describeDBInstances().catch((e) => {
          logger.error(`Failed to describe RDS instances in ${region}: ${e.message}`);
          return [];
        }),
        aws.getRestApis().catch((e) => {
          logger.error(`Failed to get API Gateway APIs in ${region}: ${e.message}`);
          return [];
        }),
        aws.listFunctions().catch((e) => {
          logger.error(`Failed to list Lambda functions in ${region}: ${e.message}`);
          return [];
        }),
      ]);

      const instanceTypes = instances.map((i) => i.InstanceType).filter((t): t is NonNullable<typeof t> => !!t);
      const instanceTypeSpecs = await aws.describeInstanceTypes(instanceTypes).catch((e) => {
        logger.error(`Failed to describe instance types in ${region}: ${e.message}`);
        return new Map<string, InstanceTypeSpec>();
      });

      const ec2Resources = dataProcessor.ec2(instances, regionId, instanceTypeSpecs);
      const ebsResources = dataProcessor.ebs(volumes, regionId);
      const rdsResources = dataProcessor.rds(dbInstances, regionId);
      const apiResources = dataProcessor.apiGateway(restApis, regionId, region);
      const lambdaResources = dataProcessor.lambda(functions, regionId, region);

      const batcher = new MetricQueryBatcher((queries, start, end) => aws.getMetricData(queries, start, end), period);

      const [ec2Points, ebsPoints, rdsPoints, apiPoints, lambdaPoints] = await Promise.all([
        batcher.fetch(buildMetricRequests(ec2Resources, EC2_METRICS), timeFrom, timeTo).catch((e) => {
          logger.error(`Failed to fetch EC2 metrics in ${region}: ${e.message}`);
          return [];
        }),
        batcher.fetch(buildMetricRequests(ebsResources, EBS_METRICS), timeFrom, timeTo).catch((e) => {
          logger.error(`Failed to fetch EBS metrics in ${region}: ${e.message}`);
          return [];
        }),
        batcher.fetch(buildMetricRequests(rdsResources, RDS_METRICS), timeFrom, timeTo).catch((e) => {
          logger.error(`Failed to fetch RDS metrics in ${region}: ${e.message}`);
          return [];
        }),
        batcher.fetch(buildMetricRequests(apiResources, API_GATEWAY_METRICS), timeFrom, timeTo).catch((e) => {
          logger.error(`Failed to fetch API Gateway metrics in ${region}: ${e.message}`);
          return [];
        }),
        batcher.fetch(buildMetricRequests(lambdaResources, LAMBDA_METRICS), timeFrom, timeTo).catch((e) => {
          logger.error(`Failed to fetch Lambda metrics in ${region}: ${e.message}`);
          return [];
        }),
      ]);

      dataProcessor.recordMetrics("ec2", ec2Points);
      dataProcessor.recordMetrics("ebs", ebsPoints);
      dataProcessor.recordMetrics("rds", rdsPoints);
      dataProcessor.recordMetrics("api", apiPoints);
      dataProcessor.recordMetrics("lambda", lambdaPoints);

      return instances.length > 0;
    } catch (error) {
      logger.error(`Failed to process region ${region}: ${error.message}`);
      return false;
    } finally {
      aws.destroy();
    }
  }
}
