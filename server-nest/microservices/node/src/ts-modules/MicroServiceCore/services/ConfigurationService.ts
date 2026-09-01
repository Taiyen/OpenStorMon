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
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveConfJSON(data: Record<string, any>): Promise<BasicResponseDTO> {
    try {
      const response = await this.apiService.post('/api/configuration/v1/properties', data);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/configuration/v1/properties', data);
      }

      return new BasicResponseDTO(response.statusCode);
    } catch (error: any) {
      const statusCode = error?.statusCode ?? 500;
      const message = error?.message ?? 'Unknown error';

      console.error('Error saving configuration JSON:', message);
      return new BasicResponseDTO(statusCode, message);
    }
  }

  /**
   * Saves events data to the server.
   * @param data - An object containing events data to be saved.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if the data was saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveEvents(data: any[]): Promise<BasicResponseDTO> {
    try {
      const response = await this.apiService.post('/api/event/', data);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/event/', data);
      }

      return new BasicResponseDTO(response.statusCode);
    } catch (error: any) {
      const statusCode = error?.statusCode ?? 500;
      const message = error?.message ?? 'Unknown error';

      console.error('Error saving events:', message);
      return new BasicResponseDTO(statusCode, message);
    }
  }
}
