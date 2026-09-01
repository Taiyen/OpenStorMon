// DestinationService.ts
import { ApiService } from '../ApiService';
import { ServiceLogger } from '../../ServiceLogger';
import { HostCfgDTO } from '@xormon/common/hostCfgResponse.dto';

interface Destination {
  destination: string;
  port: number;
  token: string;
}

export class DestinationService {
  constructor(private logger: ServiceLogger) { }

  public static REGISTER_DESTINATION_ENDPOINT = '/api/configuration/v1/hostcfg';

  /**
   * Sends data to multiple destinations.
   * @param destinations - Array of destination objects.
   * @param endpoint - The endpoint path for each destination.
   * @param data - The data to send.
   */
  public async sendToDestinations(
    destinations: Destination[],
    endpoint: string,
    data: Record<string, any>
  ): Promise<void> {
    for (const destination of destinations) {
      const destUrl = `https://${destination.destination}:${destination.port}${endpoint}`;
      try {
        const apiService = new ApiService(destUrl, destination.token);
        await apiService.post('', data);
        this.logger.info(`[DestinationTarget] Data sent to ${destUrl}`);
      } catch (error) {
        this.logger.error(`[DestinationTarget] Failed to send data to ${destUrl}: ${error.message}`);
      }
    }
  }

  /**
   * Sends data to multiple destinations.
   * @param destinations - Array of destination objects.
   * @param endpoint - The endpoint path for each destination.
   * @param data - The data to send.
   */
  public async registerDestination(
    destinations: Destination[],
    data: HostCfgDTO
  ): Promise<void> {
    for (const destination of destinations) {
      const destUrl = `https://${destination.destination}:${destination.port}${DestinationService.REGISTER_DESTINATION_ENDPOINT}`;
      try {
        const apiService = new ApiService(destUrl, destination.token);
        await apiService.post('', data);
        this.logger.info(`[RegisterDestination] Data sent to ${destUrl}`);
      } catch (error) {
        this.logger.error(`[RegisterDestination] Failed to send data to ${destUrl}: ${error.message}`);
      }
    }
  }
}
