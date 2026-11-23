import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { Task } from "../ts-modules/MicroServiceCore/tasks/Task";
import { ServiceClient } from "../ts-modules/ServiceClient";
import { TestManager } from "../ts-modules/TestManager";
import { TestSectionDTO } from "@dto/testSection.dto";
import { JOB_STATUS } from "@dto/constants/microserviceJob.constants";
import { AwsBaseProps, AwsCredentials, TaskInfo } from "./types/Common";
import { Aws } from "./Aws";
import { limitConcurrency } from "./ConcurrencyLimiter";

export class TestTask extends Task {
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
      const testManager = new TestManager((section: TestSectionDTO) => {
        this.client.sendResponse(section);
      });

      const credentials: AwsCredentials = {
        accessKeyId: taskInfo.data.aws_access_key_id,
        secretAccessKey: taskInfo.data.aws_secret_access_key,
      };
      const regions = taskInfo.data.regions ?? [];
      const sampleRegion = regions[0] ?? "us-east-1";

      const aws = new Aws(sampleRegion, credentials);
      try {
        const identity = await aws.verifyCredentials();
        testManager.addSection(
          "AWS credentials",
          true,
          `Successfully authenticated as ${identity.arn ?? identity.accountId ?? "unknown identity"}.`
        );
      } catch (error) {
        testManager.addSection("AWS credentials", false, `Authentication failed: ${error.message}`);
        status = JOB_STATUS.error;
        this.serviceClient.hasData(false);
        return;
      }

      // Permission + data test: describe EC2 instances in every configured region and report
      const limitRegions = limitConcurrency(5);
      const regionResults = await Promise.all(
        regions.map((region) =>
          limitRegions(async () => {
            const regionAws = region === sampleRegion ? aws : new Aws(region, credentials);
            try {
              const instances = await regionAws.describeInstances();
              return { region, count: instances.length, error: null as string | null };
            } catch (error) {
              return { region, count: 0, error: (error.message as string) ?? "Unknown error" };
            } finally {
              if (region !== sampleRegion) {
                regionAws.destroy();
              }
            }
          })
        )
      );

      const totalInstances = regionResults.reduce((sum, r) => sum + r.count, 0);
      const failedRegions = regionResults.filter((r) => r.error);
      const anyNotAcceptable = failedRegions.some((r) => !/AccessDenied|UnauthorizedOperation/.test(r.error ?? ""));
      const breakdown = regionResults
        .map((r) => (r.error ? `${r.region}: failed (${r.error})` : `${r.region}: ${r.count} instance(s)`))
        .join("\n");

      testManager.addSection(
        "EC2 permissions & instance count",
        failedRegions.length === 0,
        `Total EC2 instances found: ${totalInstances}\n${breakdown}`,
        !anyNotAcceptable
      );
      if (anyNotAcceptable) {
        status = JOB_STATUS.error;
      }

      // Optional resource types: a missing permission here shouldn't fail the whole test.
      const optionalChecks: { label: string; run: () => Promise<number>; }[] = [
        { label: "EBS permissions", run: async () => (await aws.describeVolumes()).length },
        { label: "RDS permissions", run: async () => (await aws.describeDBInstances()).length },
        { label: "API Gateway permissions", run: async () => (await aws.getRestApis()).length },
        { label: "Lambda permissions", run: async () => (await aws.listFunctions()).length },
      ];
      for (const check of optionalChecks) {
        try {
          const count = await check.run();
          testManager.addSection(check.label, true, `Found ${count} resource(s) in ${sampleRegion}.`);
        } catch (error) {
          testManager.addSection(check.label, false, `Failed: ${error.message}`, true);
        }
      }

      this.serviceClient.isConnected(true, "Successfully authenticated with AWS");
      this.serviceClient.hasData(totalInstances > 0);
      aws.destroy();
    } catch (error) {
      status = JOB_STATUS.error;
      logger.error(`Error: ${error.message}`);
    } finally {
      this.serviceClient.endJob(status);
      this.log(`Task '${taskInfo.task}' for ${taskInfo.data.hostalias} is done.`);
      this.client.shutdown();
    }
  }
}
