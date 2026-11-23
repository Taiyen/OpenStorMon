import { ApiService } from '../ApiService';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { DestinationService } from './DestinationService';
import { ServiceLogger } from '../../ServiceLogger';

export class ConfigurationService {
  private apiService: ApiService;
  private destinationService: DestinationService;
  /**
   * Creates an instance of ConfigurationService.
   * @param baseUrl - The base URL for the API.
   * @param props - Properties containing data needed for API access.
   * @param logger - Instance of logger
   */
  constructor(baseUrl: string, private props: MicroserviceTaskDataDTO, private logger: ServiceLogger) {
    this.apiService = new ApiService(baseUrl, props.jwt);
    this.destinationService = new DestinationService(logger);
  }

  /**
   * Saves the architecture data to the server.
   * @param data - An object containing the architecture data to be saved.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveArchitecture(data: Record<string, any>): Promise<BasicResponseDTO> {
    try {
      const hostcfgObject = {
        label: this.props.data.hostalias,
        hostcfg_id: this.props.data.hostcfg_id,
        hw_type: this.props.data.microservice,
        data: {
          ...this.props.data
        },
        target: true,
        disabled: false,
        ignore_health_status: false,
      };
      delete hostcfgObject.data.hostalias;
      delete hostcfgObject.data.hostcfg_id;
      delete hostcfgObject.data.microservice;
      await this.destinationService.registerDestination(this.props.destinations, hostcfgObject);
    } catch (error) {

    }
    try {

      const response = await this.apiService.post('/api/configuration/v1/architecture', data);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/configuration/v1/architecture', data);
      }

      return new BasicResponseDTO(response.statusCode);
    } catch (error) {
      console.error('Error saving architecture:', error.message);
      return new BasicResponseDTO(error?.statusCode || 500, error?.message || 'Unknown error');
    }
  }

  /**
   * Saves configuration JSON data to the server.
   * @param data - An object containing configuration properties to be saved.
   * @param hwType - HW type of the items in `data`; sent with `subsystem` as a query so the server can run configuration change detection.
   * @param subsystem - Subsystem of the items in `data`.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveConfJSON(data: Record<string, any>, hwType?: string, subsystem?: string): Promise<BasicResponseDTO> {
    const query = hwType && subsystem
      ? `?hw_type=${encodeURIComponent(hwType)}&subsystem=${encodeURIComponent(subsystem.toLowerCase())}`
      : '';
    return this.postAndForward(`/api/configuration/v1/properties${query}`, data, 'saving configuration JSON');
  }

  /**
   * Saves events data to the server.
   * @param data - An object containing events data to be saved.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveEvents(data: any[]): Promise<BasicResponseDTO> {
    return this.postAndForward('/api/event/', data, 'saving events');
  }

  /**
   * Saves logs to the metrics-server (`POST /api/log/`).
   * @param logs - Log records to be saved.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveLog(logs: any[]): Promise<BasicResponseDTO> {
    return this.postAndForward('/api/log/', logs, 'saving logs');
  }

  /**
   * POSTs a payload to the metrics-server and mirrors it to configured destinations.
   * @param endpoint - API path, e.g. `/api/log/`.
   * @param data - Request body.
   * @param errorContext - Label used in the error log, e.g. `saving logs`.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  private async postAndForward(
    endpoint: string,
    data: unknown,
    errorContext: string
  ): Promise<BasicResponseDTO> {
    try {
      const response = await this.apiService.post(endpoint, data);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(
          this.props.destinations,
          endpoint,
          data as Record<string, any>
        );
      }

      return new BasicResponseDTO(response.statusCode);
    } catch (error: any) {
      const statusCode = error?.statusCode ?? 500;
      const message = error?.message ?? 'Unknown error';

      this.logger.error(`Error ${errorContext}: ${message}`);
      return new BasicResponseDTO(statusCode, message);
    }
  }
}
