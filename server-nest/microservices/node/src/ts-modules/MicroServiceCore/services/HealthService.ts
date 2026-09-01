import { ApiService } from '../ApiService';
import { BasicResponseDTO } from '@xormon/common/basicResponse.dto';
import { MicroserviceTaskDataDTO } from "@dto/microserviceTaskData.dto";
import { ServiceLogger } from '../../ServiceLogger';
import { DestinationService } from './DestinationService';
import { ConnectionStatusDTO } from '@xormon/common/connectionStatus.dto';
import { DataStatusDTO } from '@xormon/common/dataStatus.dto';
import { UtilityFunctions } from '../../UtilityFunctions';

export class HealthStatusService {
  private apiService: ApiService;
  private destinationService: DestinationService;

  /**
   * Creates an instance of HealthStatusService.
   * @param baseUrl - The base URL for the API.
   * @param props - Properties containing data needed for API access.
   * @param logger - Instance of logger
   */
  constructor(private baseUrl: string, private props: MicroserviceTaskDataDTO, private logger: ServiceLogger) {
    this.apiService = new ApiService(baseUrl, props.jwt);
    this.destinationService = new DestinationService(logger);
  }

  /**
   * Saves the health status data to the server.
   * @param data - The health status data to be saved.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if saved successfully,
   *   - status 500 if there was an error.
   */
  public async saveStatus(data: any): Promise<BasicResponseDTO> {
    try {
      const response = await this.apiService.post('/api/health_status/v1/store', data);

      if (!UtilityFunctions.isSuccessStatusCode(response.statusCode)) {
        throw response.body ?? { statusCode: response.statusCode, message: response.body };
      }

      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/health_status/v1/store', data);
      }

      // Normalize to 200 — saveDataWithBackup treats only 200 as success.
      return new BasicResponseDTO(200, 'Health Status saved successfully');
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.error ?? error.message);
    }
  }

  /**
   * Checks if the service is connected and saves the connection status.
   * @param status - Boolean indicating if the connection is active.
   * @param message - Additional message to describe the connection status.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if saved successfully,
   *   - status 500 if there was an error.
   */
  public async isConnected(status: boolean, message: string): Promise<BasicResponseDTO> {
    const connectionStatus: ConnectionStatusDTO = {
      hostcfg_id: this.props.data.hostcfg_id,
      connection: status,
      message: message || '',
    };

    try {
      const response = await this.apiService.post('/api/health_status/v1/conntest', connectionStatus);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/health_status/v1/conntest', connectionStatus);
      }

      return new BasicResponseDTO(response.statusCode, 'Connection status saved successfully');
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.message);
    }
  }

  /**
   * Checks if there is data available and saves the data status.
   * @param status - Numeric value indicating data availability state:
   *                 - -1: Unknown state
   *                 - 0: No data available
   *                 - 1: Data available
   * @param message - Additional message to describe the data status.
   * @returns A promise that resolves to a BasicResponseDTO:
   *   - status 200 if saved successfully,
   *   - status 500 if there was an error.
   */
  public async hasData(status: number, message?: string): Promise<BasicResponseDTO> {
    const dataStatus: DataStatusDTO = {
      hostcfg_id: this.props.data.hostcfg_id,
      data: status,
      message: message || '',
    };

    try {
      const response = await this.apiService.post('/api/health_status/v1/datatest', dataStatus);
      if (this.props.destinations) {
        await this.destinationService.sendToDestinations(this.props.destinations, '/api/health_status/v1/datatest', dataStatus);
      }

      return new BasicResponseDTO(response.statusCode, 'Data status saved successfully');
    } catch (error) {
      return new BasicResponseDTO(error.statusCode || 500, error.message);
    }
  }
}
