import { ApiService } from '../ApiService';
import { JobStatus, MicroserviceJobDTO, MicroserviceJobsResponseDTO } from '@xormon/common/microserviceJob.dto';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceLogger } from '../../ServiceLogger';

export class JobService {
  private apiService: ApiService;

  /**
   * Creates an instance of JobService.
   * @param baseUrl - The base URL for the API.
   * @param props - Properties containing data needed for API access.
   * @param logger - Instance of logger
   */
  constructor(baseUrl: string, private props: MicroserviceTaskDataDTO, private logger: ServiceLogger) {
    this.apiService = new ApiService(baseUrl, props.jwt);
  }

  /**
   * Saves the job status with details like start/end time and status.
   * @param timestamp - An object containing the start and/or end time of the job.
   * @param status - The current status of the job (e.g., in progress, completed).
   * @param existingUniquePid - Optional. A pre-generated unique PID to use instead of creating a new one.
   * @returns A promise that resolves to a MicroserviceJobsResponseDTO:
   *   - status 200 if the job was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveJob(timestamp: { start?: number; end?: number }, status: JobStatus, existingUniquePid?: number): Promise<MicroserviceJobsResponseDTO> {
    // Generate a unique pid value by combining the actual process.pid with a timestamp
    // This ensures each job execution creates a new record in the database
    // We need this because our microservice is a persistent server process (same PID for all client requests),
    // not a new process created for each job. The database has a primary key constraint on (microservice, job, identification, pid),
    // so we need to make sure each job execution has a unique "pid" value to avoid overwriting previous job records.
    const uniquePid = existingUniquePid || process.pid + Math.floor(Date.now() / 1000) % 100000;

    const jobData: MicroserviceJobDTO = {
      microservice: this.props.data.microservice,
      job: this.props.task,
      identification: this.props.data.hostcfg_id,
      hostcfg_id: this.props.data.hostcfg_id,
      pid: uniquePid,
      status: status,
      ...timestamp
    };

    try {
      const response = await this.apiService.post('/api/configuration/v1/microservices/job/status', jobData);
      return new MicroserviceJobsResponseDTO(response.statusCode, response.message, response.data);
    } catch (error) {
      this.logger.error(`Error saving Job: ${error.message}`);
      return new MicroserviceJobsResponseDTO(
        error?.statusCode || 500,
        error?.message || 'Unknown error while saving Job',
        error?.error,
        []
      );
    }
  }
}
